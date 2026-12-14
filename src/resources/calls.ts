import { type APIClient, clean, iso, paginate, seg } from '../core.js';
import type { Call, CallStatus, Campaign, CampaignList, DateInput, DateRange, DotcloneObject, Page } from '../types.js';

export interface CallCreateParams {
  /** The id of a published agent. */
  workflow_id: string;
  /** E.164 format, for example `+14155551234`. */
  to_number: string;
  max_duration_seconds?: number;
  /** Call later instead of now. */
  scheduled_at?: DateInput;
  [extra: string]: unknown;
}

export interface CallListParams {
  page?: number;
  /** At most 100. */
  page_size?: number;
  status?: CallStatus;
  call_type?: 'inbound' | 'outbound' | (string & {});
  agent_id?: string;
  sentiment?: string;
  date_range?: DateRange;
  date_from?: string;
  date_to?: string;
  search?: string;
  ordering?: string;
}

export type CampaignNumber = string | { phone: string; variables?: Record<string, unknown> };

export interface CampaignCreateParams {
  name: string;
  workflow_id: string;
  /** Numbers (`"+14155551234"`) or `{ phone, variables }` objects. */
  phone_numbers: CampaignNumber[];
  max_concurrent_calls?: number;
  max_duration_seconds?: number;
  scheduled_at?: DateInput;
  retry_enabled?: boolean;
  max_retries?: number;
  retry_interval_minutes?: number;
  retry_on_statuses?: string[];
  [extra: string]: unknown;
}

export interface CampaignListParams {
  status?: string;
  limit?: number;
  offset?: number;
}

/** Bulk call campaigns: one agent calls a list of numbers. */
export class Campaigns {
  constructor(private readonly c: APIClient) {}

  /** One page of campaigns: `{ campaigns: [...], total }`. */
  list(params: CampaignListParams = {}): Promise<CampaignList> {
    return this.c.request('GET', '/v1/calls/campaigns', { query: { ...params } });
  }

  /** Every campaign, fetching more pages as you loop (`for await`). */
  listAll(params: { status?: string; pageSize?: number } = {}): AsyncGenerator<Campaign> {
    const size = params.pageSize ?? 50;
    return paginate<Campaign>(
      async (page) => {
        const d = await this.list({ status: params.status, limit: size, offset: (page - 1) * size });
        const total = d?.total;
        return typeof total === 'number' ? { ...d, total_pages: Math.max(1, Math.ceil(total / size)) } : d;
      },
      'campaigns',
      size,
    );
  }

  get(campaignId: string): Promise<Campaign> {
    return this.c.request('GET', `/v1/calls/campaigns/${seg(campaignId)}`);
  }

  /** Create a campaign. It does not start until you call `start`. */
  create(params: CampaignCreateParams): Promise<Campaign> {
    return this.c.request('POST', '/v1/calls/campaigns', {
      body: clean({ ...params, scheduled_at: iso(params.scheduled_at) }),
    });
  }

  /** Change a campaign that has not finished. Pass only the fields to change. */
  update(campaignId: string, params: Partial<CampaignCreateParams>): Promise<Campaign> {
    const body = 'scheduled_at' in params ? { ...params, scheduled_at: iso(params.scheduled_at) } : params;
    return this.c.request('PATCH', `/v1/calls/campaigns/${seg(campaignId)}`, { body: clean(body) });
  }

  delete(campaignId: string): Promise<DotcloneObject | null> {
    return this.c.request('DELETE', `/v1/calls/campaigns/${seg(campaignId)}`);
  }

  /** Start (or resume) the campaign. This places real calls and uses credit. */
  start(campaignId: string): Promise<DotcloneObject> {
    return this.c.request('POST', `/v1/calls/campaigns/${seg(campaignId)}/start`);
  }

  pause(campaignId: string): Promise<DotcloneObject> {
    return this.c.request('POST', `/v1/calls/campaigns/${seg(campaignId)}/pause`);
  }

  cancel(campaignId: string, params: { reason?: string } = {}): Promise<DotcloneObject> {
    return this.c.request('POST', `/v1/calls/campaigns/${seg(campaignId)}/cancel`, { body: clean({ ...params }) });
  }
}

/** Phone calls made or received by your agents. */
export class Calls {
  readonly campaigns: Campaigns;

  constructor(private readonly c: APIClient) {
    this.campaigns = new Campaigns(c);
  }

  /** Place an outbound call with a published agent. This places a real call and uses credit. */
  create(params: CallCreateParams): Promise<Call> {
    return this.c.request('POST', '/v1/calls/create', {
      body: clean({ ...params, scheduled_at: iso(params.scheduled_at) }),
    });
  }

  /** One page of calls. */
  list(params: CallListParams = {}): Promise<Page<Call>> {
    return this.c.request('GET', '/v1/calls', { query: { ...params } });
  }

  /** Every matching call; more pages are fetched as you loop (`for await`). */
  listAll(params: Omit<CallListParams, 'page' | 'page_size'> & { pageSize?: number } = {}): AsyncGenerator<Call> {
    const { pageSize = 100, ...filters } = params;
    return paginate<Call>((page) => this.list({ ...filters, page, page_size: pageSize }), 'results', pageSize);
  }

  /** A call with its transcript, recording and cost. */
  get(callId: string): Promise<Call> {
    return this.c.request('GET', `/v1/calls/${seg(callId)}`);
  }

  /** Hang up a call that is in progress. */
  end(callId: string, params: { reason?: string } = {}): Promise<DotcloneObject> {
    return this.c.request('POST', `/v1/calls/${seg(callId)}/end`, { body: clean({ ...params }) });
  }

  delete(callId: string): Promise<DotcloneObject | null> {
    return this.c.request('DELETE', `/v1/calls/${seg(callId)}`);
  }

  /** Totals. `date_range` defaults to `last_30_days`. */
  stats(params: { date_range?: DateRange } = {}): Promise<DotcloneObject> {
    return this.c.request('GET', '/v1/calls/stats', { query: { ...params } });
  }
}
