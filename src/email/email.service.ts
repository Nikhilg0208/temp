import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { Transporter } from 'nodemailer';
import { SendEmailOptions, SendEmailResult } from './email.types';

@Injectable()
export class EmailService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailService.name);
  private transporter!: Transporter;
  private defaultFrom!: string;
  private host!: string;
  private port!: number;
  private connected = false;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    this.initTransporter();
    await this.verifyConnection();
  }

  private initTransporter(): void {
    this.host = this.configService.getOrThrow<string>('EMAIL_HOST');
    this.port = Number(this.configService.get('EMAIL_PORT', 587));
    const user = this.configService.getOrThrow<string>('EMAIL_USER');
    const pass = this.configService.getOrThrow<string>('EMAIL_PASSWORD');
    this.defaultFrom = this.configService.getOrThrow<string>('EMAIL_FROM');

    this.transporter = nodemailer.createTransport({
      host: this.host,
      port: this.port,
      secure: this.port === 465,
      auth: { user, pass },
    });
  }

  async verifyConnection(): Promise<boolean> {
    try {
      await this.transporter.verify();
      this.connected = true;
      this.logger.log(`Connected to SMTP server (${this.host}:${this.port})`);
      return true;
    } catch (error) {
      this.connected = false;
      this.logger.error(
        `SMTP connection failed (${this.host}:${this.port}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    }
  }

  isConnected(): boolean {
    return this.connected;
  }

  async sendEmail(options: SendEmailOptions): Promise<SendEmailResult> {
    const info = await this.transporter.sendMail({
      from: options.from ?? this.defaultFrom,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
      replyTo: options.replyTo,
      cc: options.cc,
      bcc: options.bcc,
    });

    const recipients = Array.isArray(options.to)
      ? options.to.join(', ')
      : options.to;
    this.logger.log(
      `Sent email to "${recipients}" (messageId=${info.messageId})`,
    );

    return {
      messageId: info.messageId,
      accepted: (info.accepted ?? []).map(String),
      rejected: (info.rejected ?? []).map(String),
    };
  }

  onModuleDestroy(): void {
    if (this.transporter) {
      this.transporter.close();
      this.connected = false;
      this.logger.log('Closed SMTP transporter');
    }
  }
}
