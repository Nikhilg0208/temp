import { randomUUID } from 'node:crypto';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SendEmailOptions, SendEmailResult } from './email.types';

interface AzureTokenResponse {
  access_token: string;
  expires_in: number;
}

@Injectable()
export class EmailService implements OnModuleInit {
  private readonly logger = new Logger(EmailService.name);
  private cachedToken?: { value: string; expiresAtMs: number };

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    const missing = this.findMissingConfigKeys();
    if (missing.length > 0) {
      this.logger.warn(
        `Microsoft Graph email config incomplete (missing: ${missing.join(', ')})`,
      );
      return;
    }

    this.logger.log(
      `Microsoft Graph email service ready (from=${this.configService.get<string>('EMAIL_FROM')?.trim()})`,
    );
  }

  isConnected(): boolean {
    return this.findMissingConfigKeys().length === 0;
  }

  async sendEmail(options: SendEmailOptions): Promise<SendEmailResult> {
    const { senderUpn, emailFrom } = this.getRequiredConfig();
    const accessToken = await this.getAccessToken();
    const fromAddress = options.from?.trim() || emailFrom;

    const toList = this.normalizeAddresses(options.to);
    const ccList = this.normalizeAddresses(options.cc);
    const bccList = this.normalizeAddresses(options.bcc);

    const content = options.html ?? options.text ?? '';
    const contentType = options.html ? 'HTML' : 'Text';

    const toAddressObjects = (addresses: string[]) =>
      addresses.map((address) => ({ emailAddress: { address } }));

    const payload = {
      message: {
        subject: options.subject,
        from: { emailAddress: { address: fromAddress } },
        body: { contentType, content },
        toRecipients: toAddressObjects(toList),
        ...(ccList.length ? { ccRecipients: toAddressObjects(ccList) } : {}),
        ...(bccList.length ? { bccRecipients: toAddressObjects(bccList) } : {}),
        ...(options.replyTo
          ? { replyTo: [{ emailAddress: { address: options.replyTo } }] }
          : {}),
      },
      saveToSentItems: options.saveToSentItems ?? true,
    };

    const url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(senderUpn)}/sendMail`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Microsoft Graph sendMail failed (${response.status}): ${errorText}`,
      );
    }

    const messageId =
      response.headers?.get?.('request-id') ?? `graph-${randomUUID()}`;

    this.logger.log(
      `Sent email via Microsoft Graph from="${fromAddress}" to=${JSON.stringify(toList)} subject="${options.subject}" messageId="${messageId}"`,
    );

    return {
      messageId,
      accepted: toList,
      rejected: [],
    };
  }

  private normalizeAddresses(value?: string | string[]): string[] {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
  }

  private findMissingConfigKeys(): string[] {
    const keys = [
      'AZURE_CLIENT_ID',
      'AZURE_TENANT_ID',
      'AZURE_CLIENT_SECRET',
      'EMAIL_FROM',
      'AZURE_SENDER_USER_PRINCIPAL_NAME',
    ];
    return keys.filter((key) => !this.configService.get<string>(key)?.trim());
  }

  private getRequiredConfig() {
    const missing = this.findMissingConfigKeys();
    if (missing.length > 0) {
      throw new Error(
        `Missing required Azure Graph email environment variables: ${missing.join(', ')}`,
      );
    }

    return {
      clientId: this.configService.get<string>('AZURE_CLIENT_ID')!.trim(),
      tenantId: this.configService.get<string>('AZURE_TENANT_ID')!.trim(),
      clientSecret: this.configService
        .get<string>('AZURE_CLIENT_SECRET')!
        .trim(),
      emailFrom: this.configService.get<string>('EMAIL_FROM')!.trim(),
      senderUpn: this.configService
        .get<string>('AZURE_SENDER_USER_PRINCIPAL_NAME')!
        .trim(),
    };
  }

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.cachedToken && this.cachedToken.expiresAtMs > now + 60_000) {
      return this.cachedToken.value;
    }

    const { clientId, tenantId, clientSecret } = this.getRequiredConfig();
    const tokenUrl = `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;

    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    });

    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Azure AD token request failed (${response.status}): ${errorText}`,
      );
    }

    const data = (await response.json()) as AzureTokenResponse;
    this.cachedToken = {
      value: data.access_token,
      expiresAtMs: now + (data.expires_in ?? 3600) * 1000,
    };

    return data.access_token;
  }
}
