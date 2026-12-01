import { toast } from 'sonner';
import { getAuthServerError } from '@/shared/api/api-client';

export async function runWithErrorToast(
  action: () => Promise<void>,
  fallbackMessage: string,
): Promise<void> {
  try {
    await action();
  } catch (error) {
    toast.error(getAuthServerError(error as Error, fallbackMessage));
  }
}
