import { Module } from '@nestjs/common';
import { EMAIL_PROVIDER } from './email.constants';
import { EmailConsumer } from './email.consumer';
import { EmailController } from './email.controller';
import { EmailService } from './email.service';
import { MicrosoftGraphEmailProvider } from './providers/microsoft-graph-email.provider';

@Module({
  controllers: [EmailController],
  providers: [
    EmailService,
    EmailConsumer,
    {
      provide: EMAIL_PROVIDER,
      useClass: MicrosoftGraphEmailProvider,
    },
  ],
  exports: [EmailService],
})
export class EmailModule {}
