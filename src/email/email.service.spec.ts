import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { NotificationChannel } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database';
import type { NotificationJobsService } from '../notification-jobs';
import type { RabbitMqProducerService } from '../rabbitmq';
import { EmailService } from './email.service';

function mockConfig(queueName?: string): ConfigService {
  return {
    get: (key: string) =>
      key === 'RABBITMQ_EMAIL_QUEUE' ? queueName : undefined,
    getOrThrow: (key: string) => {
      if (key === 'RABBITMQ_EMAIL_QUEUE' && queueName !== undefined) {
        return queueName;
      }
      throw new Error(`Missing env var: ${key}`);
    },
  } as unknown as ConfigService;
}

describe('EmailService', () => {
  it('throws when RABBITMQ_EMAIL_QUEUE is not configured', () => {
    expect(
      () =>
        new EmailService(
          {} as RabbitMqProducerService,
          {} as PrismaService,
          {} as NotificationJobsService,
          mockConfig(),
        ),
    ).toThrow(/RABBITMQ_EMAIL_QUEUE/);
  });

  it('throws when RABBITMQ_EMAIL_QUEUE is empty', () => {
    expect(
      () =>
        new EmailService(
          {} as RabbitMqProducerService,
          {} as PrismaService,
          {} as NotificationJobsService,
          mockConfig('   '),
        ),
    ).toThrow(/cannot be empty/);
  });

  it('saves a QUEUED NotificationJob and enqueues onto RABBITMQ_EMAIL_QUEUE', async () => {
    const sendToQueue = vi.fn().mockResolvedValue(undefined);
    const createQueued = vi.fn().mockResolvedValue({});
    const markFailed = vi.fn().mockResolvedValue({});

    const producer = { sendToQueue } as unknown as RabbitMqProducerService;
    const prisma = {} as PrismaService;
    const jobs = { createQueued, markFailed } as unknown as NotificationJobsService;

    const service = new EmailService(
      producer,
      prisma,
      jobs,
      mockConfig('custom.email.queue'),
    );
    const result = await service.enqueueEmail({
      to: ['user@example.com'],
      subject: 'Welcome',
      htmlBody: '<p>Hello</p>',
    });

    expect(result.status).toBe('QUEUED');
    expect(result.queue).toBe('custom.email.queue');
    expect(createQueued).toHaveBeenCalledWith(
      expect.objectContaining({
        id: result.jobId,
        channel: NotificationChannel.EMAIL,
        provider: 'microsoft-graph',
        recipient: 'user@example.com',
      }),
    );
    expect(sendToQueue).toHaveBeenCalledTimes(1);
    expect(sendToQueue.mock.calls[0][0]).toBe('custom.email.queue');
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
      mockConfig('email.send.queue'),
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
      mockConfig('email.send.queue'),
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
      mockConfig('email.send.queue'),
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
      mockConfig('email.send.queue'),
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
