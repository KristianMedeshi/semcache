import type { UserResponseDto } from '@semcache/shared-dtos';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getCurrentUser, login, logout, registerCustomer } from '@/features/auth/api/auth.client';
import { queryKeys } from '@/shared/api/query-client';

function resetAuthSessionCache(client: QueryClient, user: UserResponseDto | null): void {
  client.removeQueries({ queryKey: queryKeys.users.all });
  client.removeQueries({ queryKey: queryKeys.dialogs.all });
  client.setQueryData(queryKeys.auth.me(), user);
}

export function useCurrentUserQuery() {
  return useQuery({
    queryKey: queryKeys.auth.me(),
    queryFn: getCurrentUser,
  });
}

export function useSignInMutation() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: login,
    onSuccess: (user) => resetAuthSessionCache(client, user),
  });
}

export function useSignUpMutation() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: registerCustomer,
    onSuccess: (user) => resetAuthSessionCache(client, user),
  });
}

export function useSignOutMutation() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: logout,
    onSuccess: () => resetAuthSessionCache(client, null),
  });
}
