import { ArgumentsHost, Catch, HttpStatus, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

const PRISMA_ERROR_MAP: Record<
  string,
  {
    status: HttpStatus;
    error: string;
    message: (exception: Prisma.PrismaClientKnownRequestError) => string;
  }
> = {
  P2002: {
    status: HttpStatus.CONFLICT,
    error: 'Conflict',
    message: (exception) => {
      const target = Array.isArray(exception.meta?.target)
        ? exception.meta.target.join(', ')
        : 'unique field';
      return `Record with duplicate ${target} already exists`;
    },
  },
  P2003: {
    status: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    message: () => 'Invalid reference: related record does not exist',
  },
  P2025: {
    status: HttpStatus.NOT_FOUND,
    error: 'Not Found',
    message: () => 'Requested record not found',
  },
};

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  override catch(
    exception: Prisma.PrismaClientKnownRequestError,
    host: ArgumentsHost,
  ): void {
    const mapped = PRISMA_ERROR_MAP[exception.code];
    if (!mapped) {
      this.logger.error(
        `Unhandled Prisma error ${exception.code}: ${exception.message}`,
      );
      super.catch(exception, host);
      return;
    }

    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const message = mapped.message(exception);

    this.logger.warn(`Prisma ${exception.code} -> ${mapped.status}: ${message}`);

    response.status(mapped.status).json({
      statusCode: mapped.status,
      message,
      error: mapped.error,
    });
  }
}
