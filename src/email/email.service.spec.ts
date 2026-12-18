import { BadRequestException, NotFoundException } from '@nestjs/common';
import { NotificationChannel } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database';
import type { NotificationJobsService } from '../notification-jobs';
import type { RabbitMqProducerService } from '../rabbitmq';
import { EMAIL_QUEUE } from './email.constants';
import { EmailService } from './email.service';

describe('EmailService', () => {
  it('saves a QUEUED NotificationJob and enqueues onto email.send.queue', async () => {
    const sendToQueue = vi.fn().mockResolvedValue(undefined);
    const createQueued = vi.fn().mockResolvedValue({});
    const markFailed = vi.fn().mockResolvedValue({});

    const producer = { sendToQueue } as unknown as RabbitMqProducerService;
    const prisma = {} as PrismaService;
    const jobs = { createQueued, markFailed } as unknown as NotificationJobsService;

    const service = new EmailService(producer, prisma, jobs);
    const result = await service.enqueueEmail({
      to: ['user@example.com'],
      subject: 'Welcome',
      htmlBody: '<p>Hello</p>',
    });

    expect(result.status).toBe('QUEUED');
    expect(result.queue).toBe(EMAIL_QUEUE);
    expect(createQueued).toHaveBeenCalledWith(
      expect.objectContaining({
        id: result.jobId,
        channel: NotificationChannel.EMAIL,
        provider: 'microsoft-graph',
        recipient: 'user@example.com',
      }),
    );
    expect(sendToQueue).toHaveBeenCalledTimes(1);
    expect(sendToQueue.mock.calls[0][0]).toBe(EMAIL_QUEUE);
    expect(markFailed).not.toHaveBeenCalled();
  });

  it('marks NotificationJob as FAILED if queue publishing fails', async () => {
    const sendToQueue = vi.fn().mockRejectedValue(new Error('Broker down'));
    const createQueued = vi.fn().mockResolvedValue({});
    const markFailed = vi.fn().mockResolvedValue({});

    const service = new EmailService(
      { sendToQueue } as unknown as RabbitMqProducerService,
      {} as PrismaService,
      { createQueued, markFailed } as unknown as NotificationJobsService,
    );

    await expect(
      service.enqueueEmail({
        to: ['user@example.com'],
        subject: 'Welcome',
        textBody: 'Hi',
      }),
    ).rejects.toThrow('Broker down');

    expect(markFailed).toHaveBeenCalledWith(
      expect.any(String),
      'Queue publish failed: Broker down',
    );
  });

  it('throws BadRequestException when neither template nor content is provided', async () => {
    const service = new EmailService(
      {} as RabbitMqProducerService,
      {} as PrismaService,
      {} as NotificationJobsService,
    );

    await expect(
      service.enqueueEmail({ to: ['user@example.com'] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when templateSlug is missing or inactive', async () => {
    const prisma = {
      emailTemplate: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    const service = new EmailService(
      {} as RabbitMqProducerService,
      prisma,
      {} as NotificationJobsService,
    );

    await expect(
      service.enqueueEmail({
        to: ['user@example.com'],
        templateSlug: 'missing-template',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('interpolates template subject, htmlBody, and textBody variables', async () => {
    const prisma = {
      emailTemplate: {
        findFirst: vi.fn().mockResolvedValue({
          slug: 'lab-report',
          subject: 'Report ready for {{patientName}}',
          htmlBody: '<p>Hi {{patientName}}, ID: {{reportId}}</p>',
          textBody: 'Hi {{patientName}}, ID: {{reportId}}',
          isActive: true,
        }),
      },
    } as unknown as PrismaService;

    const service = new EmailService(
      {} as RabbitMqProducerService,
      prisma,
      {} as NotificationJobsService,
    );
    const resolved = await service.resolveEmailContent({
      jobId: 'job-1',
      to: ['patient@example.com'],
      templateSlug: 'lab-report',
      variables: { patientName: 'Asha', reportId: 'R-42' },
      queuedAt: new Date().toISOString(),
    });

    expect(resolved.subject).toBe('Report ready for Asha');
    expect(resolved.htmlBody).toBe('<p>Hi Asha, ID: R-42</p>');
    expect(resolved.textBody).toBe('Hi Asha, ID: R-42');
  });
});
