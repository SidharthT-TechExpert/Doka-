import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { RedisModule } from './redis/redis.module';
import { YoutubeModule } from './youtube/youtube.module';
import { TracksModule } from './tracks/tracks.module';
import { PlaylistsModule } from './playlists/playlists.module';
import { HistoryModule } from './history/history.module';
import { SecuritySanitizerMiddleware } from './common/middleware/security-sanitizer.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        uri: configService.get<string>('MONGODB_URI') || 'mongodb://127.0.0.1:27017/spotify_app',
      }),
      inject: [ConfigService],
    }),
    // Rate Limiting (Throttling) Protection
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60000, // 60 seconds window
        limit: 120, // 120 requests max per window per client IP
      },
    ]),
    RedisModule,
    YoutubeModule,
    TracksModule,
    PlaylistsModule,
    HistoryModule,
  ],
  controllers: [AppController],
  providers: [
    // Apply ThrottlerGuard globally
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Apply NoSQL/SQL Injection & XSS Sanitizer on all incoming routes
    consumer.apply(SecuritySanitizerMiddleware).forRoutes('*');
  }
}
