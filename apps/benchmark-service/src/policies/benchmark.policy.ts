import { Policy } from '@nestjs/authorization';
import { type AuthenticatedUser, UserRole } from '@semcache/shared-types';

@Policy()
export class BenchmarkPolicy {
  manageBenchmarks(user: AuthenticatedUser | null): boolean {
    return user !== null && user.role === UserRole.ADMIN;
  }
}
