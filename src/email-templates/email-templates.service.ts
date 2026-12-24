import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database';
import { CreateEmailTemplateDto } from './dto/create-email-template.dto';
import { QueryEmailTemplateDto } from './dto/query-email-template.dto';
import { UpdateEmailTemplateDto } from './dto/update-email-template.dto';

@Injectable()
export class EmailTemplatesService {
  private readonly logger = new Logger(EmailTemplatesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateEmailTemplateDto) {
    const template = await this.prisma.emailTemplate.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        subject: dto.subject,
        htmlBody: dto.htmlBody,
        textBody: dto.textBody,
        variables: dto.variables ?? [],
        isActive: dto.isActive ?? true,
      },
    });
    this.logger.log(
      `Created email template "${template.slug}" (${template.id})`,
    );
    return template;
  }

  async findAll(query: QueryEmailTemplateDto) {
    const search = query.search?.trim();

    return this.prisma.emailTemplate.findMany({
      where: {
        ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { slug: { contains: search, mode: 'insensitive' } },
                { subject: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    return this.prisma.emailTemplate.findUniqueOrThrow({
      where: { id },
    });
  }

  async findBySlug(slug: string) {
    return this.prisma.emailTemplate.findUniqueOrThrow({
      where: { slug },
    });
  }

  async update(id: string, dto: UpdateEmailTemplateDto) {
    const template = await this.prisma.emailTemplate.update({
      where: { id },
      data: dto,
    });
    this.logger.log(
      `Updated email template "${template.slug}" (${template.id})`,
    );
    return template;
  }

  async remove(id: string) {
    await this.prisma.emailTemplate.delete({ where: { id } });
    this.logger.log(`Deleted email template (${id})`);

    return { deleted: true, id };
  }
}
