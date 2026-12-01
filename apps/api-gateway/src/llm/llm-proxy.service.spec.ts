import { BadGatewayException, UnauthorizedException } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { SERVICE_TCP_PATTERNS, UserRole } from '@semcache/shared-types';
import { of, throwError } from 'rxjs';
import {
  createGatewayAuthProxyMock,
  createTestGatewayUser,
  expectSignedInternalHeaders,
  useTestGatewayEnv,
} from '../common/proxy-test-helpers';
import { LlmProxyService } from './llm-proxy.service';

const TEST_ADMIN = createTestGatewayUser(UserRole.ADMIN);

function createProxyHarness(options?: {
  user?: typeof TEST_ADMIN | null;
  llmSendMock?: jest.Mock;
}) {
  const authProxy = createGatewayAuthProxyMock(
    options?.user === undefined ? TEST_ADMIN : options.user,
  );
  const llmSendMock = options?.llmSendMock ?? jest.fn();
  const llmClient = { send: llmSendMock } as unknown as ClientProxy;
  const proxy = new LlmProxyService(authProxy, llmClient);
  return { proxy, llmSendMock };
}

describe('LlmProxyService', () => {
  useTestGatewayEnv();

  it('rejects unauthenticated requests before forwarding to llm-service', async () => {
    const { proxy } = createProxyHarness({ user: null });

    await expect(
      proxy.forwardLlmAdminRequest(undefined, SERVICE_TCP_PATTERNS.LLM_PROVIDERS_LIST),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('forwards authenticated admin requests with signed internal identity headers', async () => {
    const llmSendMock = jest.fn(() => of([]));
    const { proxy } = createProxyHarness({ llmSendMock });

    const result = await proxy.forwardLlmAdminRequest(
      'semcache_sid=abc',
      SERVICE_TCP_PATTERNS.LLM_PROVIDERS_LIST,
    );

    expectSignedInternalHeaders(
      llmSendMock,
      SERVICE_TCP_PATTERNS.LLM_PROVIDERS_LIST,
      TEST_ADMIN.id,
    );
    expect(result).toEqual([]);
  });

  it('maps TCP transport errors to 502 BadGatewayException', async () => {
    const llmSendMock = jest.fn(() => throwError(() => new Error('ECONNREFUSED')));
    const { proxy } = createProxyHarness({ llmSendMock });

    await expect(
      proxy.forwardLlmAdminRequest('semcache_sid=abc', SERVICE_TCP_PATTERNS.LLM_SETTINGS_GET),
    ).rejects.toThrow(BadGatewayException);
  });
});
