import { IsBoolean, IsObject, IsOptional, IsString } from 'class-validator';

export class PublishTestMessageDto {
  @IsOptional()
  @IsString()
  queue?: string;

  @IsOptional()
  @IsString()
  message?: string;

  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  fail?: boolean;
}
