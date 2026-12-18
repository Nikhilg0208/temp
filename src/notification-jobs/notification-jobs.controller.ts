import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { QueryNotificationJobsDto } from './dto/query-notification-jobs.dto';
import { NotificationJobsService } from './notification-jobs.service';

@Controller('notification-jobs')
export class NotificationJobsController {
  constructor(
    private readonly notificationJobsService: NotificationJobsService,
  ) {}

  @Get()
  findAll(@Query() query: QueryNotificationJobsDto) {
    return this.notificationJobsService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.notificationJobsService.findOne(id);
  }
}
