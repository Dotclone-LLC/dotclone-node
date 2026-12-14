import { type APIClient, clean, seg } from '../core.js';
import type { Agent, DotcloneObject } from '../types.js';

export interface AgentCreateParams {
  agent_name: string;
  /** `voice` (default), `chat` or `voice_chat`. */
  agent_type?: 'voice' | 'chat' | 'voice_chat' | (string & {});
  /** `conversation_flow` (default) or `single_prompt`. */
  workflow_type?: 'conversation_flow' | 'single_prompt' | (string & {});
  system_prompt?: string;
  global_settings?: DotcloneObject;
  [extra: string]: unknown;
}

export interface AgentUpdateParams {
  agent_name?: string;
  system_prompt?: string;
  global_settings?: DotcloneObject;
  [extra: string]: unknown;
}

export interface AgentPublishParams {
  phone_number_id: string;
  enable_incoming_calls?: boolean;
  enable_sms?: boolean;
}

/** Your AI agents (called workflows inside the app). */
export class Agents {
  constructor(private readonly c: APIClient) {}

  /** All your agents. */
  list(params: { agent_type?: string; workflow_type?: string } = {}): Promise<Agent[]> {
    return this.c.request('GET', '/v1/agents', { query: params });
  }

  get(agentId: string): Promise<Agent> {
    return this.c.request('GET', `/v1/agents/${seg(agentId)}`);
  }

  create(params: AgentCreateParams): Promise<Agent> {
    return this.c.request('POST', '/v1/agents', { body: clean(params) });
  }

  /** Change an agent. Only the fields you pass are sent. */
  update(agentId: string, params: AgentUpdateParams): Promise<Agent> {
    return this.c.request('PUT', `/v1/agents/${seg(agentId)}`, { body: clean(params) });
  }

  delete(agentId: string): Promise<DotcloneObject | null> {
    return this.c.request('DELETE', `/v1/agents/${seg(agentId)}`);
  }

  /** Put the agent live on one of your phone numbers. */
  publish(agentId: string, params: AgentPublishParams): Promise<DotcloneObject> {
    return this.c.request('POST', `/v1/agents/${seg(agentId)}/publish`, { body: clean({ ...params }) });
  }
}
