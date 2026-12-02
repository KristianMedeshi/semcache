import { createHash } from 'node:crypto';
import {
  BadGatewayException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ConfigService,
  extractRpcErrorPayload,
  resolveSecretFromConfig,
} from '@semcache/shared-config';
import type { AuthTcpRequestDto, AuthTcpResponseDto, UserResponseDto } from '@semcache/shared-dtos';
import { type AuthenticatedUser, SERVICE_TCP_PATTERNS } from '@semcache/shared-types';
import { firstValueFrom } from 'rxjs';
import type { GatewayEnv } from '../config/gateway.env';
import { createSignedInternalHeaders, stripForgedInternalHeaders } from './internal-identity.util';

export const AUTH_SERVICE_CLIENT = Symbol('AUTH_SERVICE_CLIENT');

export interface AuthForwardContext {
  headers: Record<string, string | string[] | undefined>;
  method: string;
  ip?: string;
}

export interface AuthProxyResult<T = unknown> {
  data: T;
  setCookie?: string;
}

const FORWARDED_HEADERS = [
  'cookie',
  'origin',
  'referer',
  'sec-fetch-site',
  'user-agent',
  'x-forwarded-for',
] as const;

function isAuthTcpResponse(value: unknown): value is AuthTcpResponseDto<unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && 'data' in value;
}

const SESSION_CACHE_TTL_MS = 15_000;
const SESSION_CACHE_MAX_ENTRIES = 1_000;

interface CachedSessionEntry {
  user: UserResponseDto;
  expiresAt: number;
}

@Injectable()
export class AuthProxyService {
  private readonly logger = new Logger(AuthProxyService.name);
  private readonly internalServiceSecret: string;
  private readonly sessionCache = new Map<string, CachedSessionEntry>();
  private readonly inFlightSessionLookups = new Map<string, Promise<UserResponseDto | null>>();

  constructor(
    config: ConfigService<GatewayEnv, true>,
    @Inject(AUTH_SERVICE_CLIENT) private readonly authClient: ClientProxy,
  ) {
    this.internalServiceSecret = resolveSecretFromConfig(
      config,
      'INTERNAL_SERVICE_SECRET',
      config.getOrThrow('NODE_ENV'),
      (msg: string) => this.logger.warn(msg),
    );
  }

  async forwardRequest<T = unknown>(
    ctx: AuthForwardContext,
    pattern: string,
    options?: { id?: string; body?: unknown },
  ): Promise<AuthProxyResult<T>> {
    const sanitizedIncoming = stripForgedInternalHeaders(ctx.headers);
    const forwardHeaders: Record<string, string> = {};

    for (const headerName of FORWARDED_HEADERS) {
      const value = sanitizedIncoming[headerName];
      if (typeof value === 'string' && value.length > 0) {
        forwardHeaders[headerName] = value;
      } else if (Array.isArray(value) && value.length > 0) {
        forwardHeaders[headerName] = value.join('; ');
      }
    }

    const requestPayload: AuthTcpRequestDto<unknown> = {
      headers: forwardHeaders,
      method: ctx.method,
      ...(ctx.ip ? { ip: ctx.ip } : {}),
      ...options,
    };

    let result: unknown;
    try {
      result = await firstValueFrom(this.authClient.send<unknown>(pattern, requestPayload));
    } catch (error) {
      const rpcError = extractRpcErrorPayload(error);
      if (rpcError?.statusCode) {
        throw new HttpException(rpcError, rpcError.statusCode);
      }

      this.logger.error(
        JSON.stringify({
          event: 'gateway.auth_proxy.network_error',
          pattern,
          error: error instanceof Error ? error.message : 'Unknown TCP error',
        }),
      );
      throw new BadGatewayException('Authentication service unavailable');
    }

    if (
      pattern === SERVICE_TCP_PATTERNS.AUTH_LOGOUT ||
      pattern === SERVICE_TCP_PATTERNS.ADMIN_USERS_REVOKE_SESSIONS ||
      pattern === SERVICE_TCP_PATTERNS.USERS_UPDATE
    ) {
      this.invalidateSessionCache(ctx.headers.cookie, options?.id);
    }

    if (isAuthTcpResponse(result)) {
      return {
        data: result.data as T,
        ...(result.setCookie ? { setCookie: result.setCookie } : {}),
      };
    }

    return { data: result as T };
  }

  async resolveCurrentUser(cookieHeader?: string): Promise<UserResponseDto | null> {
    if (!cookieHeader) {
      return null;
    }

    const cacheKey = this.hashCookie(cookieHeader);
    const cached = this.sessionCache.get(cacheKey);
    const now = Date.now();
    if (cached && cached.expiresAt > now) {
      return cached.user;
    }
    if (cached) {
      this.sessionCache.delete(cacheKey);
    }

    const existingLookup = this.inFlightSessionLookups.get(cacheKey);
    if (existingLookup) {
      return existingLookup;
    }

    const lookupPromise = this.fetchCurrentUserFromAuthService(cookieHeader, cacheKey).finally(
      () => {
        this.inFlightSessionLookups.delete(cacheKey);
      },
    );
    this.inFlightSessionLookups.set(cacheKey, lookupPromise);
    return lookupPromise;
  }

  private async fetchCurrentUserFromAuthService(
    cookieHeader: string,
    cacheKey: string,
  ): Promise<UserResponseDto | null> {
    try {
      const payload: AuthTcpRequestDto = {
        headers: { cookie: cookieHeader },
        method: 'GET',
      };
      const user = await firstValueFrom(
        this.authClient.send<UserResponseDto, AuthTcpRequestDto>(
          SERVICE_TCP_PATTERNS.AUTH_ME,
          payload,
        ),
      );
      if (user) {
        this.storeCachedSession(cacheKey, user);
      }
      return user;
    } catch (error) {
      const rpcError = extractRpcErrorPayload(error);
      if (rpcError?.statusCode === 401 || rpcError?.statusCode === 403) {
        return null;
      }
      if (rpcError?.statusCode) {
        throw new HttpException(rpcError, rpcError.statusCode);
      }
      throw new ServiceUnavailableException('Authentication service temporarily unavailable');
    }
  }

  private storeCachedSession(cacheKey: string, user: UserResponseDto): void {
    if (this.sessionCache.size >= SESSION_CACHE_MAX_ENTRIES) {
      const oldestKey = this.sessionCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.sessionCache.delete(oldestKey);
      }
    }
    this.sessionCache.set(cacheKey, {
      user,
      expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
    });
  }

  private invalidateSessionCache(cookieHeader: string | string[] | undefined, userId?: string): void {
    const rawCookie = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader;
    if (rawCookie) {
      this.sessionCache.delete(this.hashCookie(rawCookie));
    }
    if (userId) {
      for (const [key, entry] of this.sessionCache.entries()) {
        if (entry.user.id === userId) {
          this.sessionCache.delete(key);
        }
      }
    }
  }

  private hashCookie(cookieHeader: string): string {
    return createHash('sha256').update(cookieHeader).digest('hex');
  }

  buildDownstreamIdentityHeaders(user: AuthenticatedUser): Record<string, string> {
    return createSignedInternalHeaders(user, this.internalServiceSecret);
  }
}
