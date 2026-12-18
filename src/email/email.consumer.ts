import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationJobsService } from '../notification-jobs';
import { RabbitMqConsumerService } from '../rabbitmq';
import { EMAIL_PROVIDER, resolveEmailQueueName } from './email.constants';
import { EmailQueueJob, EmailService } from './email.service';
import type { EmailProviderPort } from './providers/email-provider.port';

@Injectable()
export class EmailConsumer implements OnModuleInit {
  private readonly logger = new Logger(EmailConsumer.name);
  private readonly emailQueue: string;

  constructor(
    private readonly consumer: RabbitMqConsumerService,
    private readonly emailService: EmailService,
    private readonly notificationJobs: NotificationJobsService,
    configService: ConfigService,
    @Inject(EMAIL_PROVIDER)
    private readonly emailProvider: EmailProviderPort,
  ) {
    this.emailQueue = resolveEmailQueueName(configService);
  }

  async onModuleInit(): Promise<void> {
    await this.consumer.consume<EmailQueueJob>(
      this.emailQueue,
      async (job) => {
        this.logger.log(
          `Processing email jobId=${job.jobId} to=${JSON.stringify(job.to)}`,
        );

        await this.notificationJobs.markProcessing(job.jobId);

        try {
          const content = await this.emailService.resolveEmailContent(job);
          await this.emailProvider.send(content);
          await this.notificationJobs.markSent(job.jobId);
        } catch (err) {
          const errorMessage =
            err instanceof Error ? err.message : String(err);
          await this.notificationJobs.markFailed(job.jobId, errorMessage);
          throw err;
        }
      },
      { prefetch: 10, requeueOnError: false },
    );
  }
}
