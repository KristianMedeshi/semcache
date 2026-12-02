import { applyDecorators } from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiProduces,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiErrorSwaggerDto } from '../dto/swagger-common.dto';

export interface StandardErrorOptions {
  badRequest?: boolean;
  auth?: boolean;
  forbidden?: boolean;
  notFound?: boolean;
  conflict?: boolean;
  tooManyRequests?: boolean;
  badGateway?: boolean;
}

export function ApiStandardErrors(options: StandardErrorOptions = {}): MethodDecorator {
  const decorators: Array<MethodDecorator | undefined> = [
    options.badRequest
      ? ApiBadRequestResponse({
          description: 'Validation failed or malformed request parameters',
          type: ApiErrorSwaggerDto,
        })
      : undefined,
    options.auth
      ? ApiUnauthorizedResponse({
          description: 'Missing, invalid, or expired session cookie',
          type: ApiErrorSwaggerDto,
        })
      : undefined,
    options.forbidden
      ? ApiForbiddenResponse({
          description: 'Insufficient permissions or blocked cross-origin request',
          type: ApiErrorSwaggerDto,
        })
      : undefined,
    options.notFound
      ? ApiNotFoundResponse({
          description: 'Requested resource was not found',
          type: ApiErrorSwaggerDto,
        })
      : undefined,
    options.conflict
      ? ApiConflictResponse({
          description: 'Resource conflict (e.g. duplicate email)',
          type: ApiErrorSwaggerDto,
        })
      : undefined,
    options.tooManyRequests
      ? ApiTooManyRequestsResponse({
          description: 'Rate limit exceeded',
          type: ApiErrorSwaggerDto,
        })
      : undefined,
    options.badGateway !== false
      ? ApiBadGatewayResponse({
          description: 'Downstream microservice unavailable or returned an upstream error',
          type: ApiErrorSwaggerDto,
        })
      : undefined,
  ];

  return applyDecorators(...decorators.filter((d): d is MethodDecorator => d !== undefined));
}

export function ApiUuidParam(name: string, description: string): MethodDecorator {
  return ApiParam({ name, format: 'uuid', description });
}

export function ApiSseStreamResponse(description: string): MethodDecorator {
  return applyDecorators(
    ApiProduces('text/event-stream'),
    ApiOkResponse({
      description,
      schema: {
        type: 'string',
        description:
          'Newline-delimited SSE frames (`data: {"type":"user_message"|"delta"|"done"|"error",...}\\n\\n`)',
      },
    }),
  );
}
