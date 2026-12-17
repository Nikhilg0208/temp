import { Global, Module } from '@nestjs/common';
import { RabbitMqConsumerService } from './consumer';
import { RabbitMqProducerService } from './producer';
import { RabbitMqConnectionService } from './rabbitmq-connection.service';

@Global()
@Module({
  providers: [
    RabbitMqConnectionService,
    RabbitMqProducerService,
    RabbitMqConsumerService,
  ],
  exports: [
    RabbitMqConnectionService,
    RabbitMqProducerService,
    RabbitMqConsumerService,
  ],
})
export class RabbitMqModule {}
