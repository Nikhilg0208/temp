import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { QueryEmailJobsDto } from './dto/query-email-jobs.dto';
import { SendEmailDto } from './dto/send-email.dto';
import { EmailQueueService } from './email-queue.service';

@Controller(['email', 'emails'])
export class EmailController {
  constructor(private readonly emailQueueService: EmailQueueService) {}

  @Post('send')
  @HttpCode(HttpStatus.ACCEPTED)
  sendEmail(@Body() dto: SendEmailDto) {
    return this.emailQueueService.enqueueEmail(dto);
  }

  @Get('jobs')
  listJobs(@Query() query: QueryEmailJobsDto) {
    return this.emailQueueService.listJobs(query);
  }

  @Get('jobs/:id')
  getJob(@Param('id', ParseUUIDPipe) id: string) {
    return this.emailQueueService.getJob(id);
  }
}
