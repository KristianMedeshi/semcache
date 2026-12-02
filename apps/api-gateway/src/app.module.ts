import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { SharedConfigModule, createStrictValidationPipe } from '@semcache/shared-config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import './auth/gateway-auth-types';
import { GatewayAuthModule } from './auth/gateway-auth.module';
import { GatewayBenchmarksModule } from './benchmarks/gateway-benchmarks.module';
import { StripInternalHeadersMiddleware } from './auth/strip-internal-headers.middleware';
import { RequestIdMiddleware } from './common/request-id.middleware';
import { gatewayEnvSchema } from './config/gateway.env';
import { GatewayDialogsModule } from './dialogs/gateway-dialogs.module';
import { GatewayKnowledgeBaseModule } from './knowledge-base/gateway-knowledge-base.module';
import { GatewayLlmModule } from './llm/gateway-llm.module';
import { MetricsModule } from './metrics/metrics.module';
import { GatewaySemanticCacheModule } from './semantic-cache/gateway-semantic-cache.module';

@Module({
  imports: [
    SharedConfigModule.forRoot(gatewayEnvSchema),
    AuthenticationModule.forRoot({}),
    AuthorizationModule.forRoot(),
    MetricsModule,
    GatewayAuthModule,
    GatewayDialogsModule,
    GatewayKnowledgeBaseModule,
    GatewayLlmModule,
    GatewaySemanticCacheModule,
    GatewayBenchmarksModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_PIPE,
      useValue: createStrictValidationPipe(),
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware, StripInternalHeadersMiddleware).forRoutes('{*path}');
  }
}
