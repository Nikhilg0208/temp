import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import type {
  RabbitMqConnectionService,
  RabbitMqConsumerService,
} from './rabbitmq';

describe('AppController', () => {
  it('returns ok when RabbitMQ is connected', () => {
    const mockConnection = {
      isConnected: () => true,
    } as unknown as RabbitMqConnectionService;
    const mockConsumer = {
      getActiveChannelCount: () => 0,
    } as unknown as RabbitMqConsumerService;

    const controller = new AppController(
      new AppService(mockConnection, mockConsumer),
    );
    const result = controller.getHealth();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('notification-api');
    expect(result.rabbitmq).toEqual({
      connected: true,
      activeConsumerChannels: 0,
    });
  });

  it('throws 503 when RabbitMQ is disconnected', () => {
    const mockConnection = {
      isConnected: () => false,
    } as unknown as RabbitMqConnectionService;
    const mockConsumer = {
      getActiveChannelCount: () => 0,
    } as unknown as RabbitMqConsumerService;

    const controller = new AppController(
      new AppService(mockConnection, mockConsumer),
    );
    expect(() => controller.getHealth()).toThrow(ServiceUnavailableException);
  });
});
