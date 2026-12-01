import { Policy } from '@nestjs/authorization';
import { type AuthenticatedUser, UserRole } from '@semcache/shared-types';
import { isFreeOpenRouterModel } from '../../config/llm.env';

@Policy()
export class LlmPolicy {
  generateCompletion(_user: unknown): boolean {
    return true;
  }

  streamCompletion(_user: unknown): boolean {
    return true;
  }

  useModel(_user: unknown, model?: string): boolean {
    return model === undefined || model.trim() === '' || isFreeOpenRouterModel(model);
  }

  manageProviders(user: AuthenticatedUser | null): boolean {
    return user !== null && user.role === UserRole.ADMIN;
  }
}
