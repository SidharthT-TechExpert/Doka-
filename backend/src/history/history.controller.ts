import { Controller, Get, Post, Body, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsNumber, IsOptional, IsBoolean } from 'class-validator';
import { HistoryService } from './history.service';

export class LogHistoryDto {
  @ApiProperty({ example: '1YXu98zA544' })
  @IsString()
  @IsNotEmpty()
  youtubeId: string;

  @ApiPropertyOptional({ example: 194 })
  @IsNumber()
  @IsOptional()
  duration?: number;

  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  completed?: boolean;
}

@ApiTags('Listening History')
@Controller('api/history')
export class HistoryController {
  constructor(private readonly historyService: HistoryService) {}

  @Get()
  @ApiOperation({ summary: 'Get recently played songs' })
  async getRecent(@Query('limit') limit?: number) {
    return this.historyService.getRecentHistory(limit ? Number(limit) : 30);
  }

  @Post()
  @ApiOperation({ summary: 'Log a played track session' })
  async logSession(@Body() dto: LogHistoryDto) {
    return this.historyService.logPlay(dto.youtubeId, dto.duration, dto.completed);
  }
}
