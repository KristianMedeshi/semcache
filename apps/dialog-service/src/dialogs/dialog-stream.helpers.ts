import { BadGatewayException, type Logger } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import type {
  DialogMessageResponseDto,
  DialogMessageStreamEventDto,
  LlmChatCompletionRequestDto,
  LlmChatCompletionResponseDto,
  LlmChatMessageDto,
  LlmChatStreamEventDto,
  SemanticCacheTurnMetadataDto,
} from '@semcache/shared-dtos';
import { SERVICE_TCP_PATTERNS } from '@semcache/shared-types';
import type { Subscriber, Subscription } from 'rxjs';
import { translateLlmRpcError } from './dialog-downstream.client';
import type { DialogTurnInput, DialogTurnStateType } from './dialog-turn.helpers';

export interface StreamLlmCompletionParams {
  llmClient: ClientProxy;
  logger: Logger;
  input: DialogTurnInput;
  messagesForLlm: LlmChatMessageDto[];
  baseState: DialogTurnStateType;
  userMessage: DialogMessageResponseDto;
  cacheMeta?: SemanticCacheTurnMetadataDto;
  subscriber: Subscriber<DialogMessageStreamEventDto>;
  isUnsubscribed: () => boolean;
  onComplete: (fullState: DialogTurnStateType) => Promise<void>;
}

/**
 * Streams LLM completion tokens over TCP, forwards deltas to the SSE subscriber,
 * and invokes `onComplete` with the final assembled completion payload.
 */
export function streamLlmCompletionTurn(params: StreamLlmCompletionParams): Subscription {
  let accumulatedContent = '';
  let finalCompletion: LlmChatCompletionResponseDto | null = null;

  return params.llmClient
    .send<LlmChatStreamEventDto, LlmChatCompletionRequestDto>(
      SERVICE_TCP_PATTERNS.LLM_CHAT_STREAM,
      {
        messages: params.messagesForLlm,
        ...(params.input.model ? { model: params.input.model } : {}),
      },
    )
    .subscribe({
      next: (event) => {
        if (params.isUnsubscribed()) {
          return;
        }
        if (event.type === 'delta') {
          accumulatedContent += event.delta;
          params.subscriber.next({ type: 'delta', delta: event.delta });
        } else if (event.type === 'done') {
          finalCompletion = event.completion;
        }
      },
      error: (error: unknown) => {
        if (!params.isUnsubscribed()) {
          params.subscriber.error(
            translateLlmRpcError(error, params.input.dialog.id, params.logger),
          );
        }
      },
      complete: () => {
        if (params.isUnsubscribed()) {
          return;
        }
        if (!finalCompletion) {
          params.subscriber.error(new BadGatewayException('Missing LLM completion payload'));
          return;
        }

        const fullState: DialogTurnStateType = {
          ...params.baseState,
          llmCompletion: {
            ...finalCompletion,
            content: finalCompletion.content || accumulatedContent,
          },
        };

        void params.onComplete(fullState).catch((err: unknown) => {
          if (!params.isUnsubscribed()) {
            params.subscriber.error(err);
          }
        });
      },
    });
}
