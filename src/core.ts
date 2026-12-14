import { APIConnectionError, APITimeoutError, makeStatusError, retryAfter } from './errors.js';
import { VERSION } from './version.js';

export const DEFAULT_BASE_URL = 'https://api.dotclone.com';
export const DEFAULT_TIMEOUT = 60_000;
export const DEFAULT_MAX_RETRIES = 2;

const RETRY_STATUS = new Set([408, 429, 500, 502, 503, 504]);
// Requests that are safe to send twice. A POST (create a call, start a chat,
// generate speech) is only retried when the server says "too many requests",
// because a repeat could place a second call or charge twice.
const IDEMPOTENT = new Set(['GET', 'HEAD', 'PUT', 'DELETE', 'OPTIONS']);

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface ClientOptions {
  /** Secret key (`sk_live_...`). Defaults to the `DOTCLONE_API_KEY` environment variable. */
  apiKey?: string;
  /** Defaults to `DOTCLONE_BASE_URL` or `https://api.dotclone.com`. */
  baseURL?: string;
  /** Milliseconds per request attempt (default 60 000). */
  timeout?: number;
  /** Retries for busy / failed requests (default 2). */
  maxRetries?: number;
  /** Extra headers sent with every request. */
  defaultHeaders?: Record<string, string>;
  /** Your own `fetch` (proxies, tests, ...). Defaults to the global `fetch`. */
  fetch?: Fetch;
  /**
   * The secret key must never reach a web page: anyone could read it and spend
   * your credit. The client refuses to run in a browser unless you set this.
   */
  dangerouslyAllowBrowser?: boolean;
}

export type Query = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions {
  query?: Query;
  body?: unknown;
  form?: FormData;
  /** Per-request override, in milliseconds. */
  timeout?: number;
  signal?: AbortSignal;
}

function env(name: string): string | undefined {
  const p = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return p?.env?.[name];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Drop unset (undefined / null) values so the API applies its own defaults. */
export function clean<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null) out[k] = v;
  return out as Partial<T>;
}

/** One path segment, URL-escaped (ids never break the URL). */
export function seg(value: string | number): string {
  if (value === undefined || value === null || String(value) === '') throw new TypeError('An id is required.');
  return encodeURIComponent(String(value));
}

/** Dates are sent as ISO 8601 strings. */
export function iso(value: string | Date | undefined): string | undefined {
  return value instanceof Date ? value.toISOString() : value;
}

async function parse(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  const ctype = res.headers.get('content-type') ?? '';
  if (ctype.includes('json')) {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  return text;
}

export class APIClient {
  readonly baseURL: string;
  readonly timeout: number;
  readonly maxRetries: number;
  readonly #apiKey: string;
  readonly #headers: Record<string, string>;
  readonly #fetch: Fetch;

  constructor(options: ClientOptions = {}) {
    const apiKey = options.apiKey ?? env('DOTCLONE_API_KEY');
    if (!apiKey) {
      throw new Error(
        'No API key. Pass { apiKey: "..." } or set the DOTCLONE_API_KEY environment variable. ' +
          'Create a key in the Dotclone app under API Keys.',
      );
    }
    if (apiKey.startsWith('pk_')) {
      throw new Error('This is a public key (pk_...). Server SDK calls need the secret key (sk_live_...).');
    }
    const g = globalThis as { window?: unknown; document?: unknown };
    if (typeof g.window !== 'undefined' && typeof g.document !== 'undefined' && !options.dangerouslyAllowBrowser) {
      throw new Error(
        'The Dotclone client is running in a browser. Your secret key would be visible to anyone. ' +
          'Call the API from your server instead (or set dangerouslyAllowBrowser: true if you really mean it).',
      );
    }
    const f = options.fetch ?? (globalThis.fetch?.bind(globalThis) as Fetch | undefined);
    if (!f) throw new Error('No fetch available. Use Node.js 18 or newer, or pass { fetch }.');
    this.#apiKey = apiKey;
    this.#fetch = f;
    this.baseURL = (options.baseURL ?? env('DOTCLONE_BASE_URL') ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeout = options.timeout ?? DEFAULT_TIMEOUT;
    this.maxRetries = Math.max(0, Math.floor(options.maxRetries ?? DEFAULT_MAX_RETRIES));
    this.#headers = {
      Accept: 'application/json',
      'User-Agent': `dotclone-node/${VERSION}`,
      ...(options.defaultHeaders ?? {}),
    };
  }

  /** @internal */
  async request<T = any>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    let url = this.baseURL + path;
    if (opts.query) {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(opts.query)) if (v !== undefined && v !== null) qs.append(k, String(v));
      const s = qs.toString();
      if (s) url += '?' + s;
    }
    const headers: Record<string, string> = { ...this.#headers, Authorization: `Bearer ${this.#apiKey}` };
    let body: BodyInit | undefined;
    if (opts.form) {
      body = opts.form; // fetch sets the multipart boundary itself
    } else if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }

    for (let attempt = 0; ; attempt++) {
      let res: Response | undefined;
      let error: unknown;
      let timedOut = false;
      const ctrl = new AbortController();
      const timer = setTimeout(() => {
        timedOut = true;
        ctrl.abort();
      }, opts.timeout ?? this.timeout);
      const onAbort = () => ctrl.abort();
      opts.signal?.addEventListener('abort', onAbort, { once: true });
      try {
        res = await this.#fetch(url, { method, headers, body, signal: ctrl.signal, redirect: 'manual' });
      } catch (e) {
        error = e;
      } finally {
        clearTimeout(timer);
        opts.signal?.removeEventListener('abort', onAbort);
      }

      if (opts.signal?.aborted) throw opts.signal.reason ?? new Error('Request aborted.');

      if (!this.#shouldRetry(method, attempt, res, error)) {
        if (error !== undefined || !res) {
          if (timedOut) throw new APITimeoutError({ cause: error });
          const msg = error instanceof Error && error.message ? error.message : undefined;
          throw new APIConnectionError(msg, { cause: error });
        }
        const data = await parse(res);
        if (res.status >= 400) throw makeStatusError(res.status, data, res.headers);
        return data as T;
      }
      if (res) await res.body?.cancel().catch(() => {});
      await sleep(this.#delay(attempt, res));
    }
  }

  #shouldRetry(method: string, attempt: number, res: Response | undefined, error: unknown): boolean {
    if (attempt >= this.maxRetries) return false;
    if (error !== undefined || !res) {
      // We can't tell whether a failed POST reached the server, so only
      // requests that are safe to repeat are retried.
      return IDEMPOTENT.has(method);
    }
    if (res.status === 429) return true;
    return IDEMPOTENT.has(method) && RETRY_STATUS.has(res.status);
  }

  #delay(attempt: number, res: Response | undefined): number {
    if (res) {
      const wait = retryAfter(res.headers);
      if (wait !== null && wait <= 60) return wait * 1000;
    }
    return Math.min(8000, 500 * 2 ** attempt) * (0.75 + Math.random() / 2);
  }

  /** @internal Fetch a public file (generated audio). The API key is never sent to it. */
  async download(url: string): Promise<Uint8Array> {
    const res = await this.#fetch(url, { headers: { 'User-Agent': this.#headers['User-Agent']! } });
    if (res.status >= 400) throw makeStatusError(res.status, await parse(res), res.headers);
    return new Uint8Array(await res.arrayBuffer());
  }

  toString(): string {
    return `${this.constructor.name}(baseURL=${this.baseURL})`;
  }
}

/** Walk every page of a paged list. */
export async function* paginate<T>(
  fetchPage: (page: number) => Promise<Record<string, any>>,
  itemsKey: string,
  pageSize: number,
): AsyncGenerator<T> {
  for (let page = 1; ; page++) {
    const data = await fetchPage(page);
    const items: T[] = data?.[itemsKey] ?? [];
    for (const item of items) yield item;
    const totalPages = data?.total_pages;
    if (!items.length) return;
    if (typeof totalPages === 'number' ? page >= totalPages : items.length < pageSize) return;
  }
}
