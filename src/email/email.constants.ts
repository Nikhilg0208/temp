import type { Options } from 'amqplib';

export const EMAIL_EXCHANGE = 'notifications.email.exchange';
export const EMAIL_QUEUE = 'notifications.email.send';
export const EMAIL_ROUTING_KEY = 'email.send';

export const EMAIL_DLX_EXCHANGE = 'notifications.email.dlx';
export const EMAIL_DLQ_QUEUE = 'notifications.email.dlq';
export const EMAIL_DLQ_ROUTING_KEY = 'email.send.failed';

export const EMAIL_QUEUE_PREFETCH = 5;

export const EMAIL_QUEUE_OPTIONS: Options.AssertQueue = {
  durable: true,
  deadLetterExchange: EMAIL_DLX_EXCHANGE,
  deadLetterRoutingKey: EMAIL_DLQ_ROUTING_KEY,
};
