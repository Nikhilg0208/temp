import { Logger, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { HttpAdapterHost, NestFactory } from "@nestjs/core";
import { Logger as PinoLogger, LoggerErrorInterceptor } from "nestjs-pino";
import { AppModule } from "./app.module";
import { PrismaExceptionFilter } from "./database";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));
  app.useGlobalInterceptors(new LoggerErrorInterceptor());

  const { httpAdapter } = app.get(HttpAdapterHost);
  app.useGlobalFilters(new PrismaExceptionFilter(httpAdapter));

  const logger = new Logger("ApiBootstrap");

  app.setGlobalPrefix("api/v1");
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.enableShutdownHooks();

  const configService = app.get(ConfigService);
  const port = Number(configService.get("API_PORT", 3000));

  await app.listen(port);
  logger.log(
    `Notification API listening on http://localhost:${port}/api/v1/health`,
  );
}

void bootstrap();
