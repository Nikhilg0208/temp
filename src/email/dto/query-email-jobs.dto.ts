import { EmailStatus } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';

export class QueryEmailJobsDto {
  @IsOptional()
  @IsEnum(EmailStatus)
  status?: EmailStatus;
}
