import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import amqp, {
  AmqpConnectionManager,
  ChannelWrapper,
  CreateChannelOpts,
} from 'amqp-connection-manager';

@Injectable()
export class RabbitMqConnectionService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RabbitMqConnectionService.name);
  private connection?: AmqpConnectionManager;
  private connected = false;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    await this.ensureConnection().connect();
  }

  private ensureConnection(): AmqpConnectionManager {
    if (this.connection) {
      return this.connection;
    }

    const url = this.configService.getOrThrow<string>('RABBITMQ_URL');
    const conn = amqp.connect([url], {
      heartbeatIntervalInSeconds: 30,
      reconnectTimeInSeconds: 5,
    });

    conn.on('connect', () => {
      this.connected = true;
      this.logger.log('Connected to RabbitMQ');
    });

    conn.on('disconnect', (params) => {
      this.connected = false;
      this.logger.warn(
        `Disconnected from RabbitMQ: ${params?.err?.message ?? 'unknown reason'}`,
      );
    });

    conn.on('connectFailed', (params) => {
      this.connected = false;
      this.logger.error(
        `RabbitMQ connection failed: ${params?.err?.message ?? 'unknown error'}`,
      );
    });

    this.connection = conn;
    return conn;
  }

  createChannel(options?: CreateChannelOpts): ChannelWrapper {
    return this.ensureConnection().createChannel(options);
  }

  isConnected(): boolean {
    return this.connected;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.connection) {
      this.logger.log('Closing RabbitMQ connection...');
      await this.connection.close();
      this.connection = undefined;
    }
    this.connected = false;
  }
}
