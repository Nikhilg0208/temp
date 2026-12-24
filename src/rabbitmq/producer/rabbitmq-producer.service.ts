import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { ChannelWrapper } from 'amqp-connection-manager';
import type { ConfirmChannel, Options } from 'amqplib';
import { RabbitMqConnectionService } from '../rabbitmq-connection.service';
import { RabbitMqPublishOptions } from '../rabbitmq.types';

@Injectable()
export class RabbitMqProducerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RabbitMqProducerService.name);
  private publisherChannel?: ChannelWrapper;

  constructor(private readonly connectionService: RabbitMqConnectionService) {}

  async onModuleInit(): Promise<void> {
    await this.ensureChannel().waitForConnect();
    this.logger.log('Producer channel ready');
  }

  private ensureChannel(): ChannelWrapper {
    if (!this.publisherChannel) {
      this.publisherChannel = this.connectionService.createChannel({
        json: false,
      });
    }
    return this.publisherChannel;
  }

  async assertExchange(
    exchange: string,
    type: 'direct' | 'topic' | 'fanout' | 'headers',
    options: Options.AssertExchange = { durable: true },
  ): Promise<void> {
    await this.ensureChannel().addSetup(async (ch: ConfirmChannel) => {
      await ch.assertExchange(exchange, type, options);
    });
  }

  async assertQueue(
    queue: string,
    options: Options.AssertQueue = { durable: true },
  ): Promise<void> {
    await this.ensureChannel().addSetup(async (ch: ConfirmChannel) => {
      await ch.assertQueue(queue, options);
    });
  }

  async bindQueue(
    queue: string,
    exchange: string,
    routingKey: string,
    args?: Record<string, unknown>,
  ): Promise<void> {
    await this.ensureChannel().addSetup(async (ch: ConfirmChannel) => {
      await ch.bindQueue(queue, exchange, routingKey, args);
    });
  }

  async publish(
    exchange: string,
    routingKey: string,
    payload: unknown,
    options: RabbitMqPublishOptions = {},
  ): Promise<void> {
    this.logger.log(
      `[PRODUCER -> PUBLISH] exchange="${exchange}" routingKey="${routingKey}" messageId="${options.messageId ?? 'none'}" payload=${this.formatPayloadForLog(payload)}`,
    );

    await this.ensureChannel().publish(
      exchange,
      routingKey,
      this.serializePayload(payload),
      this.buildPublishProperties(options),
    );
  }

  async sendToQueue(
    queue: string,
    payload: unknown,
    options: RabbitMqPublishOptions = {},
  ): Promise<void> {
    this.logger.log(
      `[PRODUCER -> SEND_TO_QUEUE] queue="${queue}" messageId="${options.messageId ?? 'none'}" payload=${this.formatPayloadForLog(payload)}`,
    );

    await this.ensureChannel().sendToQueue(
      queue,
      this.serializePayload(payload),
      this.buildPublishProperties(options),
    );
  }

  private formatPayloadForLog(payload: unknown): string {
    return Buffer.isBuffer(payload)
      ? `<Buffer ${payload.length} bytes>`
      : JSON.stringify(payload);
  }

  private serializePayload(payload: unknown): Buffer {
    return Buffer.isBuffer(payload)
      ? payload
      : Buffer.from(JSON.stringify(payload), 'utf8');
  }

  private buildPublishProperties(
    options: RabbitMqPublishOptions,
  ): Options.Publish {
    return {
      persistent: options.persistent ?? true,
      contentType: options.contentType ?? 'application/json',
      correlationId: options.correlationId,
      messageId: options.messageId,
      expiration:
        options.expiration !== undefined
          ? String(options.expiration)
          : undefined,
      headers: options.headers,
      timestamp: Date.now(),
    };
  }

  async onModuleDestroy(): Promise<void> {
    if (this.publisherChannel) {
      await this.publisherChannel.close();
    }
  }
}
