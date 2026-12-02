import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type {
  DeleteLlmModelResponseDto,
  DeleteLlmProviderResponseDto,
  LlmModelResponseDto,
  LlmProviderResponseDto,
  LlmRoutingConfigResponseDto,
  TestLlmProviderResponseDto,
} from '@semcache/shared-dtos';
import { SERVICE_TCP_PATTERNS } from '@semcache/shared-types';
import { GatewayAccessPolicy } from '../auth/policies/gateway-access.policy';
import { ApiStandardErrors } from '../common/swagger/api-responses.decorator';
import { SWAGGER_COOKIE_AUTH_NAME } from '../swagger';
import {
  GatewayCreateLlmModelDto,
  GatewayCreateLlmProviderDto,
  GatewayReplaceLlmProviderApiKeyDto,
  GatewayTestLlmProviderDto,
  GatewayUpdateLlmModelDto,
  GatewayUpdateLlmProviderDto,
  GatewayUpdateLlmRoutingConfigDto,
  LlmModelResponseSwaggerDto,
  LlmProviderResponseSwaggerDto,
  LlmRoutingConfigResponseSwaggerDto,
  TestLlmProviderResponseSwaggerDto,
} from './dto/gateway-llm.dto';
import { LlmProxyService } from './llm-proxy.service';

@ApiTags('LLM Providers')
@ApiCookieAuth(SWAGGER_COOKIE_AUTH_NAME)
@Can(GatewayAccessPolicy, 'manageLlmProviders')
@Controller('llm')
export class GatewayLlmController {
  constructor(private readonly llmProxyService: LlmProxyService) {}

  @Get('providers')
  @ApiOperation({
    summary: 'List configured LLM providers and their models',
    description: 'Authorized roles: ADMIN',
  })
  @ApiOkResponse({ type: [LlmProviderResponseSwaggerDto] })
  @ApiStandardErrors({ auth: true, forbidden: true })
  async listProviders(@Headers('cookie') cookie?: string): Promise<LlmProviderResponseDto[]> {
    return this.llmProxyService.forwardLlmAdminRequest<LlmProviderResponseDto[]>(
      cookie,
      SERVICE_TCP_PATTERNS.LLM_PROVIDERS_LIST,
    );
  }

  @Get('providers/:id')
  @ApiOperation({
    summary: 'Get a single LLM provider configuration',
    description: 'Authorized roles: ADMIN',
  })
  @ApiOkResponse({ type: LlmProviderResponseSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true })
  async getProvider(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('cookie') cookie?: string,
  ): Promise<LlmProviderResponseDto> {
    return this.llmProxyService.forwardLlmAdminRequest<LlmProviderResponseDto>(
      cookie,
      SERVICE_TCP_PATTERNS.LLM_PROVIDERS_GET,
      { providerId: id },
    );
  }

  @Post('providers')
  @ApiOperation({
    summary: 'Create a new LLM provider with encrypted API key',
    description: 'Authorized roles: ADMIN',
  })
  @ApiCreatedResponse({ type: LlmProviderResponseSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true })
  async createProvider(
    @Body() body: GatewayCreateLlmProviderDto,
    @Headers('cookie') cookie?: string,
  ): Promise<LlmProviderResponseDto> {
    return this.llmProxyService.forwardLlmAdminRequest<
      LlmProviderResponseDto,
      GatewayCreateLlmProviderDto
    >(cookie, SERVICE_TCP_PATTERNS.LLM_PROVIDERS_CREATE, { body });
  }

  @Patch('providers/:id')
  @ApiOperation({ summary: 'Update LLM provider settings or enabled status (admin only)' })
  @ApiOkResponse({ type: LlmProviderResponseSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true })
  async updateProvider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: GatewayUpdateLlmProviderDto,
    @Headers('cookie') cookie?: string,
  ): Promise<LlmProviderResponseDto> {
    return this.llmProxyService.forwardLlmAdminRequest<
      LlmProviderResponseDto,
      GatewayUpdateLlmProviderDto
    >(cookie, SERVICE_TCP_PATTERNS.LLM_PROVIDERS_UPDATE, { providerId: id, body });
  }

  @Delete('providers/:id')
  @ApiOperation({ summary: 'Remove an LLM provider (admin only)' })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true })
  async deleteProvider(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('cookie') cookie?: string,
  ): Promise<DeleteLlmProviderResponseDto> {
    return this.llmProxyService.forwardLlmAdminRequest<DeleteLlmProviderResponseDto>(
      cookie,
      SERVICE_TCP_PATTERNS.LLM_PROVIDERS_DELETE,
      { providerId: id },
    );
  }

  @Put('providers/:id/api-key')
  @ApiOperation({ summary: 'Replace an LLM provider API key without retrieving it (admin only)' })
  @ApiOkResponse({ type: LlmProviderResponseSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true })
  async replaceApiKey(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: GatewayReplaceLlmProviderApiKeyDto,
    @Headers('cookie') cookie?: string,
  ): Promise<LlmProviderResponseDto> {
    return this.llmProxyService.forwardLlmAdminRequest<
      LlmProviderResponseDto,
      GatewayReplaceLlmProviderApiKeyDto
    >(cookie, SERVICE_TCP_PATTERNS.LLM_PROVIDERS_REPLACE_API_KEY, { providerId: id, body });
  }

  @Post('providers/:id/test')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Test connectivity to an LLM provider (admin only)' })
  @ApiOkResponse({ type: TestLlmProviderResponseSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true })
  async testProvider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: GatewayTestLlmProviderDto,
    @Headers('cookie') cookie?: string,
  ): Promise<TestLlmProviderResponseDto> {
    return this.llmProxyService.forwardLlmAdminRequest<
      TestLlmProviderResponseDto,
      GatewayTestLlmProviderDto
    >(cookie, SERVICE_TCP_PATTERNS.LLM_PROVIDERS_TEST, {
      providerId: id,
      body: body ?? {},
    });
  }

  @Post('providers/:id/models')
  @ApiOperation({ summary: 'Add a model to an LLM provider (admin only)' })
  @ApiCreatedResponse({ type: LlmModelResponseSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true })
  async createModel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: GatewayCreateLlmModelDto,
    @Headers('cookie') cookie?: string,
  ): Promise<LlmModelResponseDto> {
    return this.llmProxyService.forwardLlmAdminRequest<
      LlmModelResponseDto,
      GatewayCreateLlmModelDto
    >(cookie, SERVICE_TCP_PATTERNS.LLM_MODELS_CREATE, { providerId: id, body });
  }

  @Patch('providers/:id/models/:modelId')
  @ApiOperation({ summary: 'Update a model under an LLM provider (admin only)' })
  @ApiOkResponse({ type: LlmModelResponseSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true })
  async updateModel(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('modelId', ParseUUIDPipe) modelId: string,
    @Body() body: GatewayUpdateLlmModelDto,
    @Headers('cookie') cookie?: string,
  ): Promise<LlmModelResponseDto> {
    return this.llmProxyService.forwardLlmAdminRequest<
      LlmModelResponseDto,
      GatewayUpdateLlmModelDto
    >(cookie, SERVICE_TCP_PATTERNS.LLM_MODELS_UPDATE, { providerId: id, modelId, body });
  }

  @Delete('providers/:id/models/:modelId')
  @ApiOperation({ summary: 'Remove a model from an LLM provider (admin only)' })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true, notFound: true })
  async deleteModel(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('modelId', ParseUUIDPipe) modelId: string,
    @Headers('cookie') cookie?: string,
  ): Promise<DeleteLlmModelResponseDto> {
    return this.llmProxyService.forwardLlmAdminRequest<DeleteLlmModelResponseDto>(
      cookie,
      SERVICE_TCP_PATTERNS.LLM_MODELS_DELETE,
      { providerId: id, modelId },
    );
  }

  @Get('settings')
  @ApiOperation({ summary: 'Get active and fallback LLM routing configuration (admin only)' })
  @ApiOkResponse({ type: LlmRoutingConfigResponseSwaggerDto })
  @ApiStandardErrors({ auth: true, forbidden: true })
  async getSettings(@Headers('cookie') cookie?: string): Promise<LlmRoutingConfigResponseDto> {
    return this.llmProxyService.forwardLlmAdminRequest<LlmRoutingConfigResponseDto>(
      cookie,
      SERVICE_TCP_PATTERNS.LLM_SETTINGS_GET,
    );
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Update active and fallback LLM routing configuration (admin only)' })
  @ApiOkResponse({ type: LlmRoutingConfigResponseSwaggerDto })
  @ApiStandardErrors({ badRequest: true, auth: true, forbidden: true })
  async updateSettings(
    @Body() body: GatewayUpdateLlmRoutingConfigDto,
    @Headers('cookie') cookie?: string,
  ): Promise<LlmRoutingConfigResponseDto> {
    return this.llmProxyService.forwardLlmAdminRequest<
      LlmRoutingConfigResponseDto,
      GatewayUpdateLlmRoutingConfigDto
    >(cookie, SERVICE_TCP_PATTERNS.LLM_SETTINGS_UPDATE, { body });
  }
}
