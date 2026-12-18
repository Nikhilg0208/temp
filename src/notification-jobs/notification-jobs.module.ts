import { Global, Module } from '@nestjs/common';
import { NotificationJobsController } from './notification-jobs.controller';
import { NotificationJobsService } from './notification-jobs.service';

@Global()
@Module({
  controllers: [NotificationJobsController],
  providers: [NotificationJobsService],
  exports: [NotificationJobsService],
})
export class NotificationJobsModule {}
