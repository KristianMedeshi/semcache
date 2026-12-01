import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { ClientProxy } from '@nestjs/microservices';
import type { LlmAdminTcpRequestDto } from '@semcache/shared-dtos';
import { AuthProxyService } from '../auth/auth-proxy.service';
import { BaseTcpProxyService } from '../common/base-tcp-proxy.service';

export const LLM_SERVICE_CLIENT = Symbol('LLM_SERVICE_CLIENT');

@Injectable()
export class LlmProxyService extends BaseTcpProxyService {
  protected readonly logger = new Logger(LlmProxyService.name);

  constructor(
    authProxyService: AuthProxyService,
    @Inject(LLM_SERVICE_CLIENT) private readonly llmClient: ClientProxy,
    @Optional() authContext?: AuthenticationContext,
  ) {
    super(authProxyService, authContext);
  }

  async forwardLlmAdminRequest<TResult = unknown, TBody = undefined>(
    cookieHeader: string | undefined,
    pattern: string,
    options?: {
      providerId?: string;
      modelId?: string;
      body?: TBody;
    },
  ): Promise<TResult> {
    const identityHeaders = await this.buildIdentityHeaders(
      cookieHeader,
      'gateway-llm-admin-proxy',
    );

    const payload: LlmAdminTcpRequestDto<TBody> = {
      headers: identityHeaders,
      ...(options?.providerId !== undefined ? { providerId: options.providerId } : {}),
      ...(options?.modelId !== undefined ? { modelId: options.modelId } : {}),
      ...(options?.body !== undefined ? { body: options.body } : {}),
    };

    return this.sendTcp<TResult>(
      this.llmClient,
      pattern,
      payload,
      'gateway.llm_proxy.network_error',
      'LLM service unavailable',
    );
  }
}
