import { randomUUID } from 'node:crypto';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConsumeMessage } from 'amqplib';
import {
  RabbitMqConsumerService,
  RabbitMqProducerService,
} from '../rabbitmq';
import { PublishTestMessageDto } from './dto/test-rabbitmq.dto';

export const DEFAULT_TEST_QUEUE = 'test.rabbitmq.queue';

export interface ReceivedTestMessage {
  messageId?: string;
  routingKey: string;
  payload: unknown;
  receivedAt: string;
}

@Injectable()
export class TestService implements OnModuleInit {
  private readonly logger = new Logger(TestService.name);
  private readonly receivedMessages: ReceivedTestMessage[] = [];

  constructor(
    private readonly producer: RabbitMqProducerService,
    private readonly consumer: RabbitMqConsumerService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.consumer.consume<Record<string, unknown>>(
      DEFAULT_TEST_QUEUE,
      async (payload, rawMessage: ConsumeMessage) => {
        if (payload?.fail === true) {
          throw new Error('Simulated consumer failure for RabbitMQ test');
        }

        const record: ReceivedTestMessage = {
          messageId: rawMessage.properties.messageId as string | undefined,
          routingKey: rawMessage.fields.routingKey,
          payload,
          receivedAt: new Date().toISOString(),
        };

        this.receivedMessages.unshift(record);
        if (this.receivedMessages.length > 50) {
          this.receivedMessages.pop();
        }

        this.logger.log(
          `Consumed test message from "${DEFAULT_TEST_QUEUE}": ${JSON.stringify(payload)}`,
        );
      },
      { prefetch: 5, requeueOnError: false },
    );
  }

  async publishTestMessage(dto: PublishTestMessageDto) {
    const queue = dto.queue?.trim() || DEFAULT_TEST_QUEUE;
    const messageId = randomUUID();
    const payload = {
      message: dto.message ?? 'Hello from RabbitMQ test API',
      data: dto.data ?? {},
      fail: dto.fail ?? false,
      sentAt: new Date().toISOString(),
    };

    await this.producer.sendToQueue(queue, payload, { messageId });
    this.logger.log(`Published test message ${messageId} to "${queue}"`);

    return {
      status: 'published',
      queue,
      messageId,
      payload,
    };
  }

  getReceivedMessages() {
    return {
      queue: DEFAULT_TEST_QUEUE,
      count: this.receivedMessages.length,
      messages: this.receivedMessages,
    };
  }

  clearReceivedMessages() {
    const cleared = this.receivedMessages.length;
    this.receivedMessages.length = 0;
    return { cleared };
  }
}
