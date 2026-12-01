import type {
  CreateLlmModelInputDto,
  CreateLlmProviderRequestDto,
  ReplaceLlmProviderApiKeyRequestDto,
  TestLlmProviderRequestDto,
  UpdateLlmModelRequestDto,
  UpdateLlmProviderRequestDto,
  UpdateLlmRoutingConfigRequestDto,
} from '@semcache/shared-dtos';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createLlmModel,
  createLlmProvider,
  deleteLlmModel,
  deleteLlmProvider,
  getLlmRoutingConfig,
  listLlmProviders,
  replaceLlmProviderApiKey,
  testLlmProviderConnectivity,
  updateLlmModel,
  updateLlmProvider,
  updateLlmRoutingConfig,
} from '@/features/llm-providers/api/llm-providers.client';
import { queryKeys } from '@/shared/api/query-client';

export function useLlmProvidersQuery() {
  return useQuery({
    queryKey: queryKeys.llmProviders.list(),
    queryFn: listLlmProviders,
  });
}

export function useLlmRoutingConfigQuery() {
  return useQuery({
    queryKey: queryKeys.llmProviders.settings(),
    queryFn: getLlmRoutingConfig,
  });
}

export function useCreateLlmProviderMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateLlmProviderRequestDto) => createLlmProvider(dto),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.llmProviders.all });
    },
  });
}

export function useUpdateLlmProviderMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ providerId, dto }: { providerId: string; dto: UpdateLlmProviderRequestDto }) =>
      updateLlmProvider(providerId, dto),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.llmProviders.all });
    },
  });
}

export function useDeleteLlmProviderMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (providerId: string) => deleteLlmProvider(providerId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.llmProviders.all });
    },
  });
}

export function useReplaceLlmProviderApiKeyMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      providerId,
      dto,
    }: {
      providerId: string;
      dto: ReplaceLlmProviderApiKeyRequestDto;
    }) => replaceLlmProviderApiKey(providerId, dto),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.llmProviders.list() });
    },
  });
}

export function useTestLlmProviderMutation() {
  return useMutation({
    mutationFn: ({ providerId, dto }: { providerId: string; dto?: TestLlmProviderRequestDto }) =>
      testLlmProviderConnectivity(providerId, dto),
  });
}

export function useCreateLlmModelMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ providerId, dto }: { providerId: string; dto: CreateLlmModelInputDto }) =>
      createLlmModel(providerId, dto),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.llmProviders.all });
    },
  });
}

export function useUpdateLlmModelMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      providerId,
      modelId,
      dto,
    }: {
      providerId: string;
      modelId: string;
      dto: UpdateLlmModelRequestDto;
    }) => updateLlmModel(providerId, modelId, dto),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.llmProviders.all });
    },
  });
}

export function useDeleteLlmModelMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ providerId, modelId }: { providerId: string; modelId: string }) =>
      deleteLlmModel(providerId, modelId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.llmProviders.all });
    },
  });
}

export function useUpdateLlmRoutingConfigMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (dto: UpdateLlmRoutingConfigRequestDto) => updateLlmRoutingConfig(dto),
    onSuccess: (updated) => {
      client.setQueryData(queryKeys.llmProviders.settings(), updated);
      void client.invalidateQueries({ queryKey: queryKeys.llmProviders.list() });
    },
  });
}
