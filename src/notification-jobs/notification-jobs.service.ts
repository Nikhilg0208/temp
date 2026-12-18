import { Injectable } from '@nestjs/common';
import {
  NotificationChannel,
  NotificationStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../database';
import { QueryNotificationJobsDto } from './dto/query-notification-jobs.dto';

export interface CreateNotificationJobInput {
  id?: string;
  channel: NotificationChannel;
  provider?: string;
  recipient: string;
  payload: Prisma.InputJsonValue;
}

@Injectable()
export class NotificationJobsService {
  constructor(private readonly prisma: PrismaService) {}

  createQueued(input: CreateNotificationJobInput) {
    return this.prisma.notificationJob.create({
      data: {
        id: input.id,
        channel: input.channel,
        provider: input.provider,
        status: NotificationStatus.QUEUED,
        recipient: input.recipient,
        payload: input.payload,
      },
    });
  }

  markProcessing(id: string) {
    return this.prisma.notificationJob.update({
      where: { id },
      data: { status: NotificationStatus.PROCESSING },
    });
  }

  markSent(id: string) {
    return this.prisma.notificationJob.update({
      where: { id },
      data: {
        status: NotificationStatus.SENT,
        errorMessage: null,
      },
    });
  }

  markFailed(id: string, errorMessage: string) {
    return this.prisma.notificationJob.update({
      where: { id },
      data: {
        status: NotificationStatus.FAILED,
        errorMessage,
      },
    });
  }

  findAll(query: QueryNotificationJobsDto) {
    return this.prisma.notificationJob.findMany({
      where: {
        ...(query.channel ? { channel: query.channel } : {}),
        ...(query.provider ? { provider: query.provider } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: query.limit ?? 50,
    });
  }

  findOne(id: string) {
    return this.prisma.notificationJob.findUniqueOrThrow({
      where: { id },
    });
  }
}
