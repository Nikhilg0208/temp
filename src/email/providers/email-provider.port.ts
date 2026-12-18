export interface SendEmailInput {
  to: string[];
  cc?: string[];
  bcc?: string[];
  replyTo?: string;
  subject: string;
  htmlBody?: string;
  textBody?: string;
  saveToSentItems?: boolean;
}

export interface EmailSendResult {
  provider: string;
  accepted: boolean;
}

export interface EmailProviderPort {
  send(input: SendEmailInput): Promise<EmailSendResult>;
}
