import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EmailProviderPort,
  EmailSendResult,
  SendEmailInput,
} from './email-provider.port';

interface AzureTokenResponse {
  access_token: string;
  expires_in: number;
}

@Injectable()
export class MicrosoftGraphEmailProvider implements EmailProviderPort {
  private readonly logger = new Logger(MicrosoftGraphEmailProvider.name);
  private cachedToken?: { value: string; expiresAtMs: number };

  constructor(private readonly configService: ConfigService) {}

  async send(input: SendEmailInput): Promise<EmailSendResult> {
    const { senderUpn, emailFrom } = this.getRequiredConfig();
    const accessToken = await this.getAccessToken();

    const content = input.htmlBody ?? input.textBody ?? '';
    const contentType = input.htmlBody ? 'HTML' : 'Text';

    const toAddressObjects = (addresses?: string[]) =>
      (addresses ?? []).map((address) => ({ emailAddress: { address } }));

    const payload = {
      message: {
        subject: input.subject,
        from: { emailAddress: { address: emailFrom } },
        body: { contentType, content },
        toRecipients: toAddressObjects(input.to),
        ...(input.cc?.length ? { ccRecipients: toAddressObjects(input.cc) } : {}),
        ...(input.bcc?.length ? { bccRecipients: toAddressObjects(input.bcc) } : {}),
        ...(input.replyTo
          ? { replyTo: [{ emailAddress: { address: input.replyTo } }] }
          : {}),
      },
      saveToSentItems: input.saveToSentItems ?? true,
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

    this.logger.log(
      `Sent email via Microsoft Graph from="${emailFrom}" to=${JSON.stringify(input.to)} subject="${input.subject}"`,
    );

    return {
      provider: 'microsoft-graph',
      accepted: true,
    };
  }

  private getRequiredConfig() {
    const clientId = this.configService.get<string>('AZURE_CLIENT_ID')?.trim();
    const tenantId = this.configService.get<string>('AZURE_TENANT_ID')?.trim();
    const clientSecret = this.configService
      .get<string>('AZURE_CLIENT_SECRET')
      ?.trim();
    const emailFrom = this.configService.get<string>('EMAIL_FROM')?.trim();
    const senderUpn = this.configService
      .get<string>('AZURE_SENDER_USER_PRINCIPAL_NAME')
      ?.trim();

    const missing = [
      !clientId && 'AZURE_CLIENT_ID',
      !tenantId && 'AZURE_TENANT_ID',
      !clientSecret && 'AZURE_CLIENT_SECRET',
      !emailFrom && 'EMAIL_FROM',
      !senderUpn && 'AZURE_SENDER_USER_PRINCIPAL_NAME',
    ].filter(Boolean);

    if (missing.length > 0) {
      throw new Error(
        `Missing required Azure Graph email environment variables: ${missing.join(', ')}`,
      );
    }

    return {
      clientId: clientId!,
      tenantId: tenantId!,
      clientSecret: clientSecret!,
      emailFrom: emailFrom!,
      senderUpn: senderUpn!,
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
