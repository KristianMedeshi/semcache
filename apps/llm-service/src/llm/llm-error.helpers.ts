/**
 * Redacts any sensitive secret values and URL `key=` query parameters from error text.
 */
export function sanitizeSecretText(text: string, secrets: readonly string[] = []): string {
  let sanitized = text.replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]');
  for (const secret of secrets) {
    const trimmed = secret.trim();
    if (trimmed.length > 0) {
      sanitized = sanitized.split(trimmed).join('[REDACTED]');
    }
  }
  return sanitized;
}

/**
 * Extracts a concise, secret-redacted error message for upstream provider failures.
 */
export function sanitizeProviderErrorMessage(
  error: unknown,
  secrets: readonly string[] = [],
): string {
  const rawMessage = error instanceof Error ? error.message : 'Unknown LLM provider error';
  const causeObj =
    error instanceof Error && error.cause && typeof error.cause === 'object'
      ? (error.cause as { statusCode?: unknown; message?: unknown })
      : undefined;

  const statusCode =
    typeof (error as { statusCode?: unknown })?.statusCode === 'number'
      ? (error as { statusCode: number }).statusCode
      : typeof causeObj?.statusCode === 'number'
        ? causeObj.statusCode
        : undefined;

  const sanitized = sanitizeSecretText(rawMessage, secrets);
  if (statusCode === 401 || statusCode === 403) {
    return `Authentication failed (${statusCode}): ${sanitized}`;
  }
  if (statusCode === 429) {
    return `Rate limit exceeded (429): ${sanitized}`;
  }
  return sanitized;
}

export function formatProviderErrorLog(
  error: unknown,
  targetModel: string,
  secrets: readonly string[] = [],
): string {
  const causeObj =
    error instanceof Error && error.cause && typeof error.cause === 'object'
      ? (error.cause as { responseBody?: unknown; message?: unknown })
      : undefined;

  const rawResponseBody =
    causeObj?.responseBody !== undefined
      ? typeof causeObj.responseBody === 'string'
        ? causeObj.responseBody
        : JSON.stringify(causeObj.responseBody)
      : undefined;

  return JSON.stringify({
    event: 'llm.chat.provider_error',
    model: targetModel,
    error: sanitizeProviderErrorMessage(error, secrets),
    ...(rawResponseBody !== undefined
      ? { responseBody: sanitizeSecretText(rawResponseBody, secrets) }
      : typeof causeObj?.message === 'string'
        ? { cause: sanitizeSecretText(causeObj.message, secrets) }
        : {}),
  });
}
