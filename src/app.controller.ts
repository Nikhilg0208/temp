import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { AppService } from './app.service';

@Controller('health')
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHealth() {
    const health = this.appService.getHealth();
    if (!health.rabbitmq.connected) {
      throw new ServiceUnavailableException(health);
    }
    return health;
  }
}
