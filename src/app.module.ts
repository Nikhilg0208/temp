import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './database';
import { EmailModule } from './email';
import { EmailTemplatesModule } from './email-templates';
import { NotificationJobsModule } from './notification-jobs';
import { RabbitMqModule } from './rabbitmq';
import { TestModule } from './test';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const isProduction =
          configService.get<string>('NODE_ENV') === 'production';

        return {
          pinoHttp: {
            level: configService.get<string>(
              'LOG_LEVEL',
              isProduction ? 'info' : 'debug',
            ),
            transport: isProduction
              ? undefined
              : {
                  target: 'pino-pretty',
                  options: {
                    colorize: true,
                    singleLine: true,
                    translateTime: 'SYS:yyyy-mm-dd HH:MM:ss.l',
                    ignore: 'pid,hostname',
                  },
                },
            redact: ['req.headers.authorization', 'req.headers.cookie'],
          },
        };
      },
    }),
    PrismaModule,
    RabbitMqModule,
    NotificationJobsModule,
    EmailTemplatesModule,
    EmailModule,
    TestModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
