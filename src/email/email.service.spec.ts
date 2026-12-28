import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailService } from './email.service';

function mockConfig(values: Record<string, string | undefined>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe('EmailService (Microsoft Graph)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('throws a clear error when Azure credentials are missing', async () => {
    const service = new EmailService(mockConfig({}));
    expect(service.isConnected()).toBe(false);

    await expect(
      service.sendEmail({
        to: 'user@example.com',
        subject: 'Test',
        text: 'Hello',
      }),
    ).rejects.toThrow(/Missing required Azure Graph email environment variables/);
  });

  it('acquires an OAuth token, caches it, and sends via Microsoft Graph sendMail', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'token-123', expires_in: 3600 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'request-id': 'graph-req-1' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'request-id': 'graph-req-2' }),
      });

    vi.stubGlobal('fetch', fetchMock);

    const service = new EmailService(
      mockConfig({
        AZURE_CLIENT_ID: 'client-id',
        AZURE_TENANT_ID: 'tenant-id',
        AZURE_CLIENT_SECRET: 'secret',
        EMAIL_FROM: 'noreply@nuvo.ai',
        AZURE_SENDER_USER_PRINCIPAL_NAME: 'noreply@nuvo.ai',
      }),
    );

    expect(service.isConnected()).toBe(true);

    const res1 = await service.sendEmail({
      to: ['one@example.com'],
      subject: 'Hello 1',
      html: '<b>Hi</b>',
    });
    const res2 = await service.sendEmail({
      to: 'two@example.com',
      subject: 'Hello 2',
      text: 'Plain text',
    });

    expect(res1).toEqual({
      messageId: 'graph-req-1',
      accepted: ['one@example.com'],
      rejected: [],
    });
    expect(res2).toEqual({
      messageId: 'graph-req-2',
      accepted: ['two@example.com'],
      rejected: [],
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://login.microsoftonline.com/tenant-id/oauth2/v2.0/token',
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://graph.microsoft.com/v1.0/users/noreply%40nuvo.ai/sendMail',
    );
  });
});
