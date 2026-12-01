import type {
  CreateLlmModelInputDto,
  CreateLlmProviderRequestDto,
  DeleteLlmModelResponseDto,
  DeleteLlmProviderResponseDto,
  LlmModelResponseDto,
  LlmProviderResponseDto,
  LlmRoutingConfigResponseDto,
  ReplaceLlmProviderApiKeyRequestDto,
  TestLlmProviderRequestDto,
  TestLlmProviderResponseDto,
  UpdateLlmModelRequestDto,
  UpdateLlmProviderRequestDto,
  UpdateLlmRoutingConfigRequestDto,
} from '@semcache/shared-dtos';
import { apiClient } from '@/shared/api/api-client';

export async function listLlmProviders(): Promise<LlmProviderResponseDto[]> {
  const { data } = await apiClient.get<LlmProviderResponseDto[]>('/admin/llm/providers');
  return data;
}

export async function createLlmProvider(
  dto: CreateLlmProviderRequestDto,
): Promise<LlmProviderResponseDto> {
  const { data } = await apiClient.post<LlmProviderResponseDto>('/admin/llm/providers', dto);
  return data;
}

export async function updateLlmProvider(
  providerId: string,
  dto: UpdateLlmProviderRequestDto,
): Promise<LlmProviderResponseDto> {
  const { data } = await apiClient.patch<LlmProviderResponseDto>(
    `/admin/llm/providers/${encodeURIComponent(providerId)}`,
    dto,
  );
  return data;
}

export async function deleteLlmProvider(providerId: string): Promise<DeleteLlmProviderResponseDto> {
  const { data } = await apiClient.delete<DeleteLlmProviderResponseDto>(
    `/admin/llm/providers/${encodeURIComponent(providerId)}`,
  );
  return data;
}

export async function replaceLlmProviderApiKey(
  providerId: string,
  dto: ReplaceLlmProviderApiKeyRequestDto,
): Promise<LlmProviderResponseDto> {
  const { data } = await apiClient.put<LlmProviderResponseDto>(
    `/admin/llm/providers/${encodeURIComponent(providerId)}/api-key`,
    dto,
  );
  return data;
}

export async function testLlmProviderConnectivity(
  providerId: string,
  dto: TestLlmProviderRequestDto = {},
): Promise<TestLlmProviderResponseDto> {
  const { data } = await apiClient.post<TestLlmProviderResponseDto>(
    `/admin/llm/providers/${encodeURIComponent(providerId)}/test`,
    dto,
  );
  return data;
}

export async function createLlmModel(
  providerId: string,
  dto: CreateLlmModelInputDto,
): Promise<LlmModelResponseDto> {
  const { data } = await apiClient.post<LlmModelResponseDto>(
    `/admin/llm/providers/${encodeURIComponent(providerId)}/models`,
    dto,
  );
  return data;
}

export async function updateLlmModel(
  providerId: string,
  modelId: string,
  dto: UpdateLlmModelRequestDto,
): Promise<LlmModelResponseDto> {
  const { data } = await apiClient.patch<LlmModelResponseDto>(
    `/admin/llm/providers/${encodeURIComponent(providerId)}/models/${encodeURIComponent(modelId)}`,
    dto,
  );
  return data;
}

export async function deleteLlmModel(
  providerId: string,
  modelId: string,
): Promise<DeleteLlmModelResponseDto> {
  const { data } = await apiClient.delete<DeleteLlmModelResponseDto>(
    `/admin/llm/providers/${encodeURIComponent(providerId)}/models/${encodeURIComponent(modelId)}`,
  );
  return data;
}

export async function getLlmRoutingConfig(): Promise<LlmRoutingConfigResponseDto> {
  const { data } = await apiClient.get<LlmRoutingConfigResponseDto>('/admin/llm/settings');
  return data;
}

export async function updateLlmRoutingConfig(
  dto: UpdateLlmRoutingConfigRequestDto,
): Promise<LlmRoutingConfigResponseDto> {
  const { data } = await apiClient.patch<LlmRoutingConfigResponseDto>('/admin/llm/settings', dto);
  return data;
}
