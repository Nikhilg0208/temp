import {
  BadRequestException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database';
import { EmailTemplatesService } from '../email-templates';
import {
  RabbitMqConsumerService,
  RabbitMqProducerService,
} from '../rabbitmq';
import { QueryEmailJobsDto } from './dto/query-email-jobs.dto';
import { SendEmailDto } from './dto/send-email.dto';
import {
  EMAIL_DLQ_QUEUE,
  EMAIL_DLQ_ROUTING_KEY,
  EMAIL_DLX_EXCHANGE,
  EMAIL_EXCHANGE,
  EMAIL_QUEUE_OPTIONS,
  EMAIL_QUEUE_PREFETCH,
  EMAIL_ROUTING_KEY,
  resolveEmailQueueName,
} from './email.constants';
import { EmailService } from './email.service';
import { EmailQueuePayload } from './email.types';

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

@Injectable()
export class EmailQueueService implements OnApplicationBootstrap {
  private readonly logger = new Logger(EmailQueueService.name);
  private readonly emailQueue: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly emailTemplatesService: EmailTemplatesService,
    private readonly producer: RabbitMqProducerService,
    private readonly consumer: RabbitMqConsumerService,
    configService: ConfigService,
  ) {
    this.emailQueue = resolveEmailQueueName(configService);
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.setupTopology();
    await this.consumer.consume<EmailQueuePayload>(
      this.emailQueue,
      (payload) => this.handleEmailJob(payload),
      {
        prefetch: EMAIL_QUEUE_PREFETCH,
        requeueOnError: false,
        queueOptions: EMAIL_QUEUE_OPTIONS,
      },
    );
  }

  private async setupTopology(): Promise<void> {
    await this.producer.assertExchange(EMAIL_DLX_EXCHANGE, 'direct', {
      durable: true,
    });
    await this.producer.assertQueue(EMAIL_DLQ_QUEUE, { durable: true });
    await this.producer.bindQueue(
      EMAIL_DLQ_QUEUE,
      EMAIL_DLX_EXCHANGE,
      EMAIL_DLQ_ROUTING_KEY,
    );

    await this.producer.assertExchange(EMAIL_EXCHANGE, 'direct', {
      durable: true,
    });
    await this.producer.assertQueue(this.emailQueue, EMAIL_QUEUE_OPTIONS);
    await this.producer.bindQueue(
      this.emailQueue,
      EMAIL_EXCHANGE,
      EMAIL_ROUTING_KEY,
    );
  }

  async enqueueEmail(dto: SendEmailDto) {
    const content = await this.resolveEmailContent(dto);

    const log = await this.prisma.emailLog.create({
      data: {
        to: dto.to,
        cc: dto.cc ?? [],
        bcc: dto.bcc ?? [],
        subject: content.subject,
        templateSlug: content.templateSlug,
        status: 'PENDING',
      },
    });

    const payload: EmailQueuePayload = {
      jobId: log.id,
      to: dto.to,
      cc: dto.cc,
      bcc: dto.bcc,
      from: dto.from,
      replyTo: dto.replyTo,
      subject: content.subject,
      html: content.html,
      text: content.text,
      templateSlug: content.templateSlug,
      saveToSentItems: dto.saveToSentItems,
    };

    try {
      await this.producer.publish(EMAIL_EXCHANGE, EMAIL_ROUTING_KEY, payload, {
        messageId: log.id,
        correlationId: log.id,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      await this.prisma.emailLog.update({
        where: { id: log.id },
        data: { status: 'FAILED', error: errorMessage },
      });
      throw error;
    }

    this.logger.log(
      `Queued email job ${log.id} queue="${this.emailQueue}" to ${dto.to.join(', ')} (template=${content.templateSlug ?? 'direct'})`,
    );

    return {
      status: 'queued',
      jobId: log.id,
      queue: this.emailQueue,
    };
  }

  async getJob(id: string) {
    return this.prisma.emailLog.findUniqueOrThrow({ where: { id } });
  }

  async listJobs(query: QueryEmailJobsDto) {
    return this.prisma.emailLog.findMany({
      where: query.status ? { status: query.status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  private async handleEmailJob(payload: EmailQueuePayload): Promise<void> {
    try {
      const result = await this.emailService.sendEmail({
        to: payload.to,
        cc: payload.cc,
        bcc: payload.bcc,
        from: payload.from,
        replyTo: payload.replyTo,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
        saveToSentItems: payload.saveToSentItems,
      });

      await this.prisma.emailLog.update({
        where: { id: payload.jobId },
        data: {
          status: 'SENT',
          messageId: result.messageId,
          sentAt: new Date(),
        },
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      await this.prisma.emailLog.update({
        where: { id: payload.jobId },
        data: {
          status: 'FAILED',
          error: errorMessage,
        },
      });
      this.logger.error(
        `Failed email job ${payload.jobId}: ${errorMessage}`,
      );
      throw error;
    }
  }

  private async resolveEmailContent(dto: SendEmailDto): Promise<{
    subject: string;
    html?: string;
    text?: string;
    templateSlug?: string;
  }> {
    const html = dto.html ?? dto.htmlBody;
    const text = dto.text ?? dto.textBody;

    if (dto.templateSlug) {
      const template = await this.emailTemplatesService.findBySlug(
        dto.templateSlug,
      );
      if (!template.isActive) {
        throw new BadRequestException(
          `Email template "${dto.templateSlug}" is inactive`,
        );
      }

      const vars = dto.variables ?? {};
      const missingVars = template.variables.filter(
        (key) => vars[key] === undefined || vars[key] === null,
      );
      if (missingVars.length > 0) {
        throw new BadRequestException(
          `Missing required template variables: ${missingVars.join(', ')}`,
        );
      }

      return {
        subject: dto.subject ?? this.interpolate(template.subject, vars, false),
        html: this.interpolate(template.htmlBody, vars, true),
        text: template.textBody
          ? this.interpolate(template.textBody, vars, false)
          : undefined,
        templateSlug: template.slug,
      };
    }

    if (!dto.subject || (!html && !text)) {
      throw new BadRequestException(
        'Provide either templateSlug, or subject with html/text content',
      );
    }

    return {
      subject: dto.subject,
      html,
      text,
    };
  }

  private interpolate(
    source: string,
    variables: Record<string, unknown>,
    escapeHtml: boolean,
  ): string {
    return source.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, key) => {
      const rawValue = variables[key];
      if (rawValue === undefined || rawValue === null) {
        return '';
      }
      const str = String(rawValue);
      return escapeHtml
        ? str.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch)
        : str;
    });
  }
}
