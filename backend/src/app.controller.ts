import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';

@ApiTags('API Status')
@Controller()
export class AppController {
  @Get()
  @ApiOperation({ summary: 'Doka Music API Root' })
  getRoot() {
    return {
      name: 'Doka Music Streaming Engine API',
      version: '1.0.0',
      status: 'online',
      documentation: '/api/docs',
      frontend: 'https://doga.sidhartht.online',
      endpoints: {
        search: '/api/youtube/search?q={query}',
        stream: '/api/youtube/stream/{videoId}',
        proxy: '/api/youtube/proxy/{videoId}',
        playlists: '/api/playlists',
        importPlaylist: '/api/playlists/import',
        lyrics: '/api/youtube/lyrics/{videoId}',
        cover: '/api/youtube/cover/{videoId}',
        history: '/api/history',
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Get('api')
  @ApiOperation({ summary: 'Doka Music API Root Alias' })
  getRootApi() {
    return this.getRoot();
  }

  @Get('health')
  @ApiOperation({ summary: 'Healthcheck Endpoint' })
  getHealth() {
    return {
      status: 'healthy',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('api/health')
  @ApiOperation({ summary: 'Healthcheck Endpoint Alias' })
  getHealthApi() {
    return this.getHealth();
  }
}
