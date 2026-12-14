import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { ConfigService } from '@nestjs/config';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.enableShutdownHooks();

  const configService = app.get(ConfigService);

  if (configService.get<string>('TRUST_AZURE_PROXY') === 'true') {
    app.set('trust proxy', 1);
  }

  const port = configService.getOrThrow<number>('PORT');

  await app.listen(port);
}

await bootstrap();
