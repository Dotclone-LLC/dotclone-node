/**
 * Response types. The API may add fields at any time, so every object also
 * allows unknown keys: new fields never break your code.
 */
export type DotcloneObject = Record<string, any>;

/** One page of a paged list (calls, chats). */
export interface Page<T> extends DotcloneObject {
  count: number;
  page: number;
  page_size: number;
  total_pages: number;
  results: T[];
}

export interface Agent extends DotcloneObject {
  id: string;
  agent_name: string;
}

export interface Call extends DotcloneObject {
  id: string;
  status?: string;
}

export interface Campaign extends DotcloneObject {
  id: string;
  name?: string;
  status?: string;
}

export interface CampaignList extends DotcloneObject {
  campaigns: Campaign[];
  total?: number;
}

export interface Chat extends DotcloneObject {
  session_id: string;
}

export interface ChatReply extends DotcloneObject {
  response?: string;
}

export interface PhoneNumber extends DotcloneObject {
  id: string;
}

export interface TTSResult extends DotcloneObject {
  audio_url?: string;
  tts_id?: number | string;
  credits_used?: number;
}

export interface Voice extends DotcloneObject {
  id?: string;
  voice_id?: string;
}

export type DateInput = string | Date;

export type CallStatus = 'completed' | 'in_progress' | 'failed' | 'no_answer' | 'busy' | (string & {});
export type DateRange = 'today' | 'yesterday' | 'last_7_days' | 'last_30_days' | 'this_month' | (string & {});
