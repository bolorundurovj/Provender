export const REDACTED = '[redacted]';

const KEY_PARAMETERS = /((?:GROCY-API-KEY|BBUDDY-API-KEY|apikey)\s*[=:]\s*)[^\s&"',;]+/gi;
const MIN_SECRET_LENGTH = 8;

export function redact(text: string, secrets: readonly string[]): string {
  let result = text.replace(KEY_PARAMETERS, `$1${REDACTED}`);
  for (const secret of secrets) {
    if (secret.length >= MIN_SECRET_LENGTH) {
      result = result.split(secret).join(REDACTED);
    }
  }
  return result;
}

export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? `${error.name}: ${error.message}`;
  }
  if (typeof error === 'string') {
    return error;
  }
  try {
    const json = JSON.stringify(error) as string | undefined;
    return json ?? String(error);
  } catch {
    return String(error);
  }
}
