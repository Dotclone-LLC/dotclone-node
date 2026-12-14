import { type APIClient, clean, paginate, seg } from '../core.js';
import type { Chat, ChatReply, DateRange, DotcloneObject, Page } from '../types.js';

export interface ChatStartParams {
  workflow_id: string;
  /** `api` (default), `web`, `whatsapp`, `telegram` or `messenger`. */
  channel?: string;
  customer_id?: string;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  initial_message?: string;
  session_vars?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  [extra: string]: unknown;
}

export interface ChatListParams {
  page?: number;
  page_size?: number;
  status?: string;
  channel?: string;
  workflow_id?: string;
  sentiment?: string;
  date_range?: DateRange;
  date_from?: string;
  date_to?: string;
  search?: string;
  sort_by?: string;
  sort_order?: 'asc' | 'desc' | (string & {});
}

/** Text conversations with your chat agents. */
export class Chats {
  constructor(private readonly c: APIClient) {}

  /** Start a chat. The result holds the `session_id` and the agent's first reply. Agent replies use credit. */
  start(params: ChatStartParams): Promise<Chat> {
    return this.c.request('POST', '/v1/chats/start', { body: clean(params) });
  }

  /** Send the customer's message; the result holds the agent's reply. */
  sendMessage(sessionId: string, message: string): Promise<ChatReply> {
    return this.c.request('POST', `/v1/chats/${seg(sessionId)}/message`, { body: { message } });
  }

  /** A chat with all its messages. */
  get(sessionId: string): Promise<Chat> {
    return this.c.request('GET', `/v1/chats/${seg(sessionId)}`);
  }

  /** `reason`: `completed`, `user_ended`, `agent_ended` or `timeout`. */
  end(sessionId: string, params: { reason?: string } = {}): Promise<DotcloneObject> {
    return this.c.request('POST', `/v1/chats/${seg(sessionId)}/end`, { body: clean({ ...params }) });
  }

  /** One page of chats. */
  list(params: ChatListParams = {}): Promise<Page<Chat>> {
    return this.c.request('GET', '/v1/chats', { query: { ...params } });
  }

  /** Every matching chat; more pages are fetched as you loop (`for await`). */
  listAll(params: Omit<ChatListParams, 'page' | 'page_size'> & { pageSize?: number } = {}): AsyncGenerator<Chat> {
    const { pageSize = 100, ...filters } = params;
    return paginate<Chat>((page) => this.list({ ...filters, page, page_size: pageSize }), 'results', pageSize);
  }

  stats(params: { date_range?: DateRange; date_from?: string; date_to?: string } = {}): Promise<DotcloneObject> {
    return this.c.request('GET', '/v1/chats/stats', { query: { ...params } });
  }
}
