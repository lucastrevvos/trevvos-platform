import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule } from '@nestjs/config';
import { parsePort } from './config/port.config.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      validate: (config) => ({
        ...config,
        PORT: parsePort(config.PORT),
      }),
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
