import type { ConsumeMessage, Options } from 'amqplib';

export interface RabbitMqPublishOptions {
  persistent?: boolean;
  contentType?: string;
  correlationId?: string;
  messageId?: string;
  expiration?: string | number;
  headers?: Record<string, unknown>;
}

export interface RabbitMqConsumeOptions {
  prefetch?: number;
  requeueOnError?: boolean;
  queueOptions?: Options.AssertQueue;
}

export type RabbitMqMessageHandler<T = unknown> = (
  payload: T,
  rawMessage: ConsumeMessage,
) => Promise<void> | void;

export interface RabbitMqHealth {
  connected: boolean;
  activeConsumerChannels: number;
}
