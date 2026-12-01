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
import { queryKeys, useInvalidatingMutation } from '@/shared/api/query-client';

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
  return useInvalidatingMutation(
    (dto: CreateLlmProviderRequestDto) => createLlmProvider(dto),
    queryKeys.llmProviders.all,
  );
}

export function useUpdateLlmProviderMutation() {
  return useInvalidatingMutation(
    ({ providerId, dto }: { providerId: string; dto: UpdateLlmProviderRequestDto }) =>
      updateLlmProvider(providerId, dto),
    queryKeys.llmProviders.all,
  );
}

export function useDeleteLlmProviderMutation() {
  return useInvalidatingMutation(
    (providerId: string) => deleteLlmProvider(providerId),
    queryKeys.llmProviders.all,
  );
}

export function useReplaceLlmProviderApiKeyMutation() {
  return useInvalidatingMutation(
    ({ providerId, dto }: { providerId: string; dto: ReplaceLlmProviderApiKeyRequestDto }) =>
      replaceLlmProviderApiKey(providerId, dto),
    queryKeys.llmProviders.list(),
  );
}

export function useTestLlmProviderMutation() {
  return useMutation({
    mutationFn: ({ providerId, dto }: { providerId: string; dto?: TestLlmProviderRequestDto }) =>
      testLlmProviderConnectivity(providerId, dto),
  });
}

export function useCreateLlmModelMutation() {
  return useInvalidatingMutation(
    ({ providerId, dto }: { providerId: string; dto: CreateLlmModelInputDto }) =>
      createLlmModel(providerId, dto),
    queryKeys.llmProviders.all,
  );
}

export function useUpdateLlmModelMutation() {
  return useInvalidatingMutation(
    ({
      providerId,
      modelId,
      dto,
    }: {
      providerId: string;
      modelId: string;
      dto: UpdateLlmModelRequestDto;
    }) => updateLlmModel(providerId, modelId, dto),
    queryKeys.llmProviders.all,
  );
}

export function useDeleteLlmModelMutation() {
  return useInvalidatingMutation(
    ({ providerId, modelId }: { providerId: string; modelId: string }) =>
      deleteLlmModel(providerId, modelId),
    queryKeys.llmProviders.all,
  );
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
