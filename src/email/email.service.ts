import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationChannel, Prisma } from '@prisma/client';
import { PrismaService } from '../database';
import { NotificationJobsService } from '../notification-jobs';
import { RabbitMqProducerService } from '../rabbitmq';
import { SendEmailDto } from './dto/send-email.dto';
import { resolveEmailQueueName } from './email.constants';
import type { SendEmailInput } from './providers/email-provider.port';

export interface EmailQueueJob {
  jobId: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  replyTo?: string;
  templateSlug?: string;
  variables?: Record<string, unknown>;
  subject?: string;
  htmlBody?: string;
  textBody?: string;
  saveToSentItems?: boolean;
  queuedAt: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly emailQueue: string;

  constructor(
    private readonly producer: RabbitMqProducerService,
    private readonly prisma: PrismaService,
    private readonly notificationJobs: NotificationJobsService,
    configService: ConfigService,
  ) {
    this.emailQueue = resolveEmailQueueName(configService);
  }

  async enqueueEmail(dto: SendEmailDto) {
    const hasTemplate = Boolean(dto.templateSlug?.trim());
    const hasDirectContent = Boolean(
      dto.subject?.trim() && (dto.htmlBody?.trim() || dto.textBody?.trim()),
    );

    if (!hasTemplate && !hasDirectContent) {
      throw new BadRequestException(
        'Provide either templateSlug or subject with htmlBody/textBody',
      );
    }

    if (hasTemplate) {
      const template = await this.prisma.emailTemplate.findFirst({
        where: { slug: dto.templateSlug!.trim(), isActive: true },
        select: { id: true },
      });
      if (!template) {
        throw new NotFoundException(
          `Active email template "${dto.templateSlug}" not found`,
        );
      }
    }

    const jobId = randomUUID();
    const job: EmailQueueJob = {
      jobId,
      to: dto.to,
      cc: dto.cc,
      bcc: dto.bcc,
      replyTo: dto.replyTo,
      templateSlug: dto.templateSlug?.trim(),
      variables: dto.variables,
      subject: dto.subject,
      htmlBody: dto.htmlBody,
      textBody: dto.textBody,
      saveToSentItems: dto.saveToSentItems,
      queuedAt: new Date().toISOString(),
    };

    await this.notificationJobs.createQueued({
      id: jobId,
      channel: NotificationChannel.EMAIL,
      provider: 'microsoft-graph',
      recipient: dto.to.join(', '),
      payload: job as unknown as Prisma.InputJsonValue,
    });

    try {
      await this.producer.sendToQueue(this.emailQueue, job, {
        messageId: jobId,
        correlationId: jobId,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.notificationJobs.markFailed(
        jobId,
        `Queue publish failed: ${message}`,
      );
      throw err;
    }

    this.logger.log(
      `Queued email jobId=${jobId} on "${this.emailQueue}" to=${JSON.stringify(job.to)}`,
    );

    return {
      status: 'QUEUED',
      queue: this.emailQueue,
      jobId,
    };
  }

  async resolveEmailContent(job: EmailQueueJob): Promise<SendEmailInput> {
    if (!job.templateSlug) {
      if (!job.subject || (!job.htmlBody && !job.textBody)) {
        throw new Error(
          `Email job ${job.jobId} missing subject or body content`,
        );
      }

      return {
        to: job.to,
        cc: job.cc,
        bcc: job.bcc,
        replyTo: job.replyTo,
        subject: job.subject,
        htmlBody: job.htmlBody,
        textBody: job.textBody,
        saveToSentItems: job.saveToSentItems,
      };
    }

    const template = await this.prisma.emailTemplate.findFirst({
      where: { slug: job.templateSlug, isActive: true },
    });

    if (!template) {
      throw new Error(
        `Active email template "${job.templateSlug}" not found for job ${job.jobId}`,
      );
    }

    const vars = job.variables ?? {};
    return {
      to: job.to,
      cc: job.cc,
      bcc: job.bcc,
      replyTo: job.replyTo,
      subject: job.subject ?? this.interpolate(template.subject, vars),
      htmlBody: this.interpolate(template.htmlBody, vars),
      textBody: template.textBody
        ? this.interpolate(template.textBody, vars)
        : undefined,
      saveToSentItems: job.saveToSentItems,
    };
  }

  private interpolate(
    template: string,
    variables: Record<string, unknown>,
  ): string {
    return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, key: string) => {
      const value = variables[key];
      return value === undefined || value === null ? '' : String(value);
    });
  }
}
