import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { PublishTestMessageDto } from './dto/test-rabbitmq.dto';
import { TestService } from './test.service';

@Controller('test/rabbitmq')
export class TestController {
  constructor(private readonly testService: TestService) {}

  @Post('publish')
  @HttpCode(HttpStatus.ACCEPTED)
  async publish(@Body() dto: PublishTestMessageDto) {
    return this.testService.publishTestMessage(dto);
  }

  @Get('messages')
  getMessages() {
    return this.testService.getReceivedMessages();
  }

  @Delete('messages')
  clearMessages() {
    return this.testService.clearReceivedMessages();
  }
}
