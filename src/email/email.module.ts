import { Global, Module } from '@nestjs/common';
import { EmailTemplatesModule } from '../email-templates';
import { EmailQueueService } from './email-queue.service';
import { EmailController } from './email.controller';
import { EmailService } from './email.service';

@Global()
@Module({
  imports: [EmailTemplatesModule],
  controllers: [EmailController],
  providers: [EmailService, EmailQueueService],
  exports: [EmailService, EmailQueueService],
})
export class EmailModule {}
