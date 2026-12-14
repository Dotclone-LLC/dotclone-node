import { APIClient, type ClientOptions } from './core.js';
import { Agents } from './resources/agents.js';
import { Calls } from './resources/calls.js';
import { Chats } from './resources/chats.js';
import { PhoneNumbers, PhoneProviders } from './resources/phone-numbers.js';
import { TTS } from './resources/tts.js';
import { Voices } from './resources/voices.js';

/**
 * Client for the Dotclone API.
 *
 * ```ts
 * import Dotclone from '@dotclone/node';
 * const client = new Dotclone(); // reads DOTCLONE_API_KEY
 * const call = await client.calls.create({ workflow_id: '...', to_number: '+14155551234' });
 * ```
 */
export class Dotclone extends APIClient {
  readonly agents: Agents;
  readonly calls: Calls;
  readonly chats: Chats;
  readonly phoneNumbers: PhoneNumbers;
  readonly phoneProviders: PhoneProviders;
  readonly tts: TTS;
  readonly voices: Voices;

  constructor(options: ClientOptions = {}) {
    super(options);
    this.agents = new Agents(this);
    this.calls = new Calls(this);
    this.chats = new Chats(this);
    this.phoneNumbers = new PhoneNumbers(this);
    this.phoneProviders = new PhoneProviders(this);
    this.tts = new TTS(this);
    this.voices = new Voices(this);
  }
}

export default Dotclone;

export type { ClientOptions, Fetch } from './core.js';
export * from './errors.js';
export type * from './types.js';
export type { AgentCreateParams, AgentUpdateParams, AgentPublishParams } from './resources/agents.js';
export type {
  CallCreateParams,
  CallListParams,
  CampaignCreateParams,
  CampaignListParams,
  CampaignNumber,
} from './resources/calls.js';
export type { ChatStartParams, ChatListParams } from './resources/chats.js';
export type { ForwardingParams, SipTrunkParams } from './resources/phone-numbers.js';
export type { TTSGenerateParams, TTSSegment } from './resources/tts.js';
export type { AudioFile, VoiceCloneParams } from './resources/voices.js';
export { Agents, Calls, Chats, PhoneNumbers, PhoneProviders, TTS, Voices };
export { VERSION } from './version.js';
