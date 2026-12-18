import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MicrosoftGraphEmailProvider } from './microsoft-graph-email.provider';

function mockConfig(values: Record<string, string | undefined>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe('MicrosoftGraphEmailProvider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('throws a clear error when Azure credentials are missing', async () => {
    const provider = new MicrosoftGraphEmailProvider(mockConfig({}));

    await expect(
      provider.send({
        to: ['user@example.com'],
        subject: 'Test',
        textBody: 'Hello',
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
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true });

    vi.stubGlobal('fetch', fetchMock);

    const provider = new MicrosoftGraphEmailProvider(
      mockConfig({
        AZURE_CLIENT_ID: 'client-id',
        AZURE_TENANT_ID: 'tenant-id',
        AZURE_CLIENT_SECRET: 'secret',
        EMAIL_FROM: 'noreply@nuvo.ai',
        AZURE_SENDER_USER_PRINCIPAL_NAME: 'noreply@nuvo.ai',
      }),
    );

    const res1 = await provider.send({
      to: ['one@example.com'],
      subject: 'Hello 1',
      htmlBody: '<b>Hi</b>',
    });
    const res2 = await provider.send({
      to: ['two@example.com'],
      subject: 'Hello 2',
      textBody: 'Plain text',
    });

    expect(res1).toEqual({ provider: 'microsoft-graph', accepted: true });
    expect(res2).toEqual({ provider: 'microsoft-graph', accepted: true });
    // 1 token call + 2 sendMail calls (cached token reused)
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][0]).toContain(
      'https://login.microsoftonline.com/tenant-id/oauth2/v2.0/token',
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://graph.microsoft.com/v1.0/users/noreply%40nuvo.ai/sendMail',
    );
  });
});
