import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CompaniesService } from './companies.service';
import { CreateCompanyDto, toCompanyDto } from './dtos/company.dto';

@Controller('companies')
export class CompaniesController {
  constructor(private readonly service: CompaniesService) {}

  @Post()
  @HttpCode(201)
  create(@Body() dto: CreateCompanyDto) {
    return this.service.create(dto);
  }

  @Get()
  list() {
    return this.service.list();
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return toCompanyDto(await this.service.findOne(id));
  }
}
