import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  SERVICE_TCP_ENV_KEYS,
  createProductionLoggerOptions,
  resolveServiceTcpEndpoint,
} from '@semcache/shared-config';
import { ServiceName } from '@semcache/shared-types';
import { configureGatewayApp } from './app.bootstrap';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    createProductionLoggerOptions(),
  );
  app.enableShutdownHooks();
  configureGatewayApp(app);

  const server = app.getHttpServer();
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const configService = app.get(ConfigService);
  const { host, port } = resolveServiceTcpEndpoint(configService, ServiceName.API_GATEWAY, {
    ...SERVICE_TCP_ENV_KEYS[ServiceName.API_GATEWAY],
    fallbackToPortEnv: true,
  });
  await app.listen(port, host);
}
void bootstrap();
