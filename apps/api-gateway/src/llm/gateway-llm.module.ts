import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { createTcpClientProvider } from '@semcache/shared-config';
import { ServiceName } from '@semcache/shared-types';
import { GatewayAuthModule } from '../auth/gateway-auth.module';
import { GatewayLlmController } from './gateway-llm.controller';
import { LLM_SERVICE_CLIENT, LlmProxyService } from './llm-proxy.service';

@Module({
  imports: [GatewayAuthModule],
  controllers: [GatewayLlmController],
  providers: [
    createTcpClientProvider(LLM_SERVICE_CLIENT, ServiceName.LLM_SERVICE),
    LlmProxyService,
  ],
})
export class GatewayLlmModule implements OnModuleDestroy {
  constructor(@Inject(LLM_SERVICE_CLIENT) private readonly llmClient: ClientProxy) {}

  async onModuleDestroy(): Promise<void> {
    await this.llmClient.close();
  }
}
