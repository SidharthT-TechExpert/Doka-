import { Controller, Get, Post, Body, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { HistoryService } from './history.service';

class LogHistoryDto {
  youtubeId: string;
  duration?: number;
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
