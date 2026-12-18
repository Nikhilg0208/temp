import type { ConfigService } from '@nestjs/config';

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export function resolveEmailQueueName(configService: ConfigService): string {
  const queueName = configService
    .getOrThrow<string>('RABBITMQ_EMAIL_QUEUE')
    .trim();

  if (!queueName) {
    throw new Error('RABBITMQ_EMAIL_QUEUE environment variable cannot be empty');
  }

  return queueName;
}
