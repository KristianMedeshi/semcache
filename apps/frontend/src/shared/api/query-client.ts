import { QueryClient, type QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/api-client';

export const queryKeys = {
  auth: {
    all: ['auth'] as const,
    me: () => [...queryKeys.auth.all, 'me'] as const,
  },
  users: {
    all: ['users'] as const,
    detail: (userId: string) => [...queryKeys.users.all, 'detail', userId] as const,
    list: () => [...queryKeys.users.all, 'list'] as const,
  },
  dialogs: {
    all: ['dialogs'] as const,
    list: () => [...queryKeys.dialogs.all, 'list'] as const,
    messages: (dialogId: string) => [...queryKeys.dialogs.all, 'messages', dialogId] as const,
    stats: () => [...queryKeys.dialogs.all, 'stats'] as const,
  },
  knowledgeBase: {
    all: ['knowledge-base'] as const,
    list: (filters?: { category?: string; status?: string }) =>
      [...queryKeys.knowledgeBase.all, 'list', filters ?? {}] as const,
    detail: (documentId: string) => [...queryKeys.knowledgeBase.all, 'detail', documentId] as const,
  },
  semanticCache: {
    all: ['semantic-cache'] as const,
    settings: () => [...queryKeys.semanticCache.all, 'settings'] as const,
    stats: () => [...queryKeys.semanticCache.all, 'stats'] as const,
  },
  llmProviders: {
    all: ['llm-providers'] as const,
    list: () => [...queryKeys.llmProviders.all, 'list'] as const,
    settings: () => [...queryKeys.llmProviders.all, 'settings'] as const,
  },
  benchmarks: {
    all: ['benchmarks'] as const,
    dataset: () => [...queryKeys.benchmarks.all, 'dataset'] as const,
    list: () => [...queryKeys.benchmarks.all, 'list'] as const,
    detail: (runId: string) => [...queryKeys.benchmarks.all, 'detail', runId] as const,
  },
} as const;

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (
            error instanceof ApiError &&
            (error.isUnauthorized || error.isForbidden || error.isNotFound)
          ) {
            return false;
          }
          return failureCount < 2;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export const queryClient = createAppQueryClient();

export function useInvalidatingMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidateKey: QueryKey,
) {
  const client = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: invalidateKey });
    },
  });
}
