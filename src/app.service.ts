import { Injectable } from '@nestjs/common';
import {
  RabbitMqConnectionService,
  RabbitMqConsumerService,
  RabbitMqHealth,
} from './rabbitmq';

@Injectable()
export class AppService {
  constructor(
    private readonly rabbitMqConnection: RabbitMqConnectionService,
    private readonly rabbitMqConsumer: RabbitMqConsumerService,
  ) {}

  getHealth() {
    const rabbitmq: RabbitMqHealth = {
      connected: this.rabbitMqConnection.isConnected(),
      activeConsumerChannels: this.rabbitMqConsumer.getActiveChannelCount(),
    };

    return {
      status: rabbitmq.connected ? 'ok' : 'degraded',
      service: 'notification-api',
      rabbitmq,
      timestamp: new Date().toISOString(),
    };
  }
}
