/** Base class for every error thrown by this library. */
export class DotcloneError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** The request never got a response (network down, DNS, TLS, ...). */
export class APIConnectionError extends DotcloneError {
  readonly cause?: unknown;
  constructor(message = 'Could not connect to the Dotclone API.', options: { cause?: unknown } = {}) {
    super(message);
    this.cause = options.cause;
  }
}

/** The request timed out. */
export class APITimeoutError extends APIConnectionError {
  constructor(options: { cause?: unknown } = {}) {
    super('The request to the Dotclone API timed out.', options);
  }
}

/**
 * The API answered with a 4xx or 5xx status.
 * `status` is the HTTP status, `body` the parsed JSON (or text) and `message`
 * the API's own error text when it sent one.
 */
export class APIStatusError extends DotcloneError {
  readonly status: number;
  readonly body: unknown;
  readonly headers: Headers;
  readonly requestId: string | null;
  constructor(message: string, status: number, body: unknown, headers: Headers) {
    super(message);
    this.status = status;
    this.body = body;
    this.headers = headers;
    this.requestId = headers.get('x-request-id');
  }
}

/** 400 / 422: a parameter is missing or invalid. `body` may hold per-field errors. */
export class BadRequestError extends APIStatusError {}
/** 401: the API key is missing, wrong or revoked. */
export class AuthenticationError extends APIStatusError {}
/** 402: the account does not have enough credit for this request. */
export class InsufficientCreditsError extends APIStatusError {}
/** 403: the key is valid but may not do this. */
export class PermissionDeniedError extends APIStatusError {}
/** 404: the agent, call, chat, number or voice does not exist (or is not yours). */
export class NotFoundError extends APIStatusError {}
/** 409: the item changed meanwhile, or is in a state that does not allow this. */
export class ConflictError extends APIStatusError {}
/** 429: too many requests. `retryAfter` is the wait in seconds, when known. */
export class RateLimitError extends APIStatusError {
  get retryAfter(): number | null {
    return retryAfter(this.headers);
  }
}
/** 5xx: something failed on Dotclone's side. */
export class InternalServerError extends APIStatusError {}

const BY_STATUS: Record<number, typeof APIStatusError> = {
  400: BadRequestError,
  401: AuthenticationError,
  402: InsufficientCreditsError,
  403: PermissionDeniedError,
  404: NotFoundError,
  409: ConflictError,
  422: BadRequestError,
  429: RateLimitError,
};

function messageFrom(body: unknown, status: number): string {
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const b = body as Record<string, unknown>;
    for (const key of ['error', 'detail', 'message']) {
      const v = b[key];
      if (typeof v === 'string' && v) return v;
      if (v && typeof v === 'object' && typeof (v as Record<string, unknown>).message === 'string') {
        return String((v as Record<string, unknown>).message);
      }
    }
    // serializer errors: {"field": ["msg", ...]}
    const parts: string[] = [];
    for (const [key, v] of Object.entries(b)) {
      if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string')) parts.push(`${key}: ${v.join(' ')}`);
    }
    if (parts.length) return parts.join('; ');
  }
  if (typeof body === 'string') {
    const t = body.trim();
    if (t && t.length < 300 && !t.startsWith('<')) return t;
  }
  return `Dotclone API returned HTTP ${status}.`;
}

function isKeyProblem(message: string): boolean {
  const m = message.toLowerCase();
  return (
    (m.includes('api key') && ['invalid', 'revoked', 'disabled', 'expired'].some((w) => m.includes(w))) ||
    m.includes('authentication credentials were not provided') ||
    m.includes('account is disabled')
  );
}

/** @internal */
export function makeStatusError(status: number, body: unknown, headers: Headers): APIStatusError {
  const message = messageFrom(body, status);
  let Cls = BY_STATUS[status] ?? (status >= 500 ? InternalServerError : APIStatusError);
  // The API currently answers a wrong / revoked key with 403 instead of 401.
  if (status === 403 && isKeyProblem(message)) Cls = AuthenticationError;
  return new Cls(message, status, body, headers);
}

/** @internal */
export function retryAfter(headers: Headers): number | null {
  const v = headers.get('retry-after');
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, n) : null;
}
