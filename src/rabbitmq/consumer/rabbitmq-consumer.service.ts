import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { ChannelWrapper } from 'amqp-connection-manager';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { RabbitMqConnectionService } from '../rabbitmq-connection.service';
import {
  RabbitMqConsumeOptions,
  RabbitMqMessageHandler,
} from '../rabbitmq.types';

@Injectable()
export class RabbitMqConsumerService implements OnModuleDestroy {
  private readonly logger = new Logger(RabbitMqConsumerService.name);
  private readonly consumerChannels: ChannelWrapper[] = [];

  constructor(private readonly connectionService: RabbitMqConnectionService) {}

  async consume<T = unknown>(
    queue: string,
    handler: RabbitMqMessageHandler<T>,
    options: RabbitMqConsumeOptions = {},
  ): Promise<void> {
    const prefetch = Math.max(1, Number(options.prefetch ?? 10));
    const requeueOnError = options.requeueOnError ?? false;

    const consumerChannel = this.connectionService.createChannel({
      setup: async (ch: ConfirmChannel) => {
        await ch.assertQueue(queue, options.queueOptions ?? { durable: true });
        await ch.prefetch(prefetch);
        await ch.consume(
          queue,
          (msg) => {
            if (msg) {
              void this.handleMessage(ch, queue, msg, handler, requeueOnError);
            }
          },
          { noAck: false },
        );
        this.logger.log(`Consuming queue "${queue}" (prefetch=${prefetch})`);
      },
    });

    this.consumerChannels.push(consumerChannel);
    await consumerChannel.waitForConnect();
  }

  private async handleMessage<T>(
    ch: ConfirmChannel,
    queue: string,
    msg: ConsumeMessage,
    handler: RabbitMqMessageHandler<T>,
    requeueOnError: boolean,
  ): Promise<void> {
    const messageId = (msg.properties.messageId as string | undefined) ?? 'none';

    try {
      const raw = msg.content.toString('utf8');
      const payload = (raw ? JSON.parse(raw) : null) as T;

      this.logger.log(
        `[CONSUMER <- RECEIVED] queue="${queue}" routingKey="${msg.fields.routingKey}" messageId="${messageId}" payload=${raw}`,
      );

      await handler(payload, msg);
      ch.ack(msg);

      this.logger.log(
        `[CONSUMER <- ACK] queue="${queue}" messageId="${messageId}"`,
      );
    } catch (err) {
      this.logger.error(
        `[CONSUMER <- NACK] queue="${queue}" messageId="${messageId}" requeue=${requeueOnError}`,
        err instanceof Error ? err.stack : String(err),
      );
      ch.nack(msg, false, requeueOnError);
    }
  }

  getActiveChannelCount(): number {
    return this.consumerChannels.length;
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled(
      this.consumerChannels.map((channel) => channel.close()),
    );
  }
}
