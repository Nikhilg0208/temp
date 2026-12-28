import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

const toEmailArray = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? [value] : value;

export class SendEmailDto {
  @Transform(toEmailArray)
  @IsArray()
  @ArrayNotEmpty()
  @IsEmail({}, { each: true })
  to!: string[];

  @IsOptional()
  @Transform(toEmailArray)
  @IsArray()
  @IsEmail({}, { each: true })
  cc?: string[];

  @IsOptional()
  @Transform(toEmailArray)
  @IsArray()
  @IsEmail({}, { each: true })
  bcc?: string[];

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  templateSlug?: string;

  @IsOptional()
  @IsObject()
  variables?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  subject?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  html?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  htmlBody?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  text?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  textBody?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  from?: string;

  @IsOptional()
  @IsEmail()
  replyTo?: string;

  @IsOptional()
  @IsBoolean()
  saveToSentItems?: boolean;
}
