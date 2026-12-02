import { Injectable, Optional } from '@nestjs/common';
import { AuthenticationRegistry } from '@nestjs/authentication';
import {
  BaseInternalIdentityAuth,
  ConfigService,
  createValidatedConfigService,
} from '@semcache/shared-config';
import { type BenchmarkEnv, benchmarkEnvSchema } from '../config/benchmark.env';

@Injectable()
export class InternalIdentityAuth extends BaseInternalIdentityAuth {
  constructor(
    registry: AuthenticationRegistry,
    @Optional()
    configService: ConfigService<BenchmarkEnv, true> = createValidatedConfigService(
      benchmarkEnvSchema,
    ),
  ) {
    super(configService, registry, InternalIdentityAuth.name);
  }
}
