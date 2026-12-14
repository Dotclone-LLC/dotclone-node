import { type APIClient, clean, seg } from '../core.js';
import type { DotcloneObject, PhoneNumber } from '../types.js';

export interface ForwardingParams {
  /**
   * `workflow` (this number's agent answers), `forward_workflow` (another agent,
   * `forward_to_workflow_id`), `forward_number` (a person, `forward_to_number`) or `reject`.
   */
  inbound_action: 'workflow' | 'forward_workflow' | 'forward_number' | 'reject' | (string & {});
  forward_to_workflow_id?: string;
  forward_to_number?: string;
  forward_ring_timeout?: number;
}

export interface SipTrunkParams {
  phone_number: string;
  sip_uri: string;
  sip_username?: string;
  sip_password?: string;
  sip_protocol?: string;
  nickname?: string;
}

/** The phone numbers on your account. */
export class PhoneNumbers {
  constructor(private readonly c: APIClient) {}

  /** `{ phone_numbers: [...], count }` */
  list(): Promise<{ phone_numbers: PhoneNumber[]; count: number; [k: string]: any }> {
    return this.c.request('GET', '/v1/phone-numbers');
  }

  /** `{ phone_number: {...} }` */
  get(phoneNumberId: string): Promise<{ phone_number: PhoneNumber; [k: string]: any }> {
    return this.c.request('GET', `/v1/phone-numbers/${seg(phoneNumberId)}`);
  }

  /** Rename the number or attach another agent to it. */
  update(phoneNumberId: string, params: { workflow_id?: string; friendly_name?: string }): Promise<PhoneNumber> {
    return this.c.request('PATCH', `/v1/phone-numbers/${seg(phoneNumberId)}`, { body: clean({ ...params }) });
  }

  /** Release the number. This cannot be undone. */
  delete(phoneNumberId: string): Promise<DotcloneObject | null> {
    return this.c.request('DELETE', `/v1/phone-numbers/${seg(phoneNumberId)}`);
  }

  getForwarding(phoneNumberId: string): Promise<DotcloneObject> {
    return this.c.request('GET', `/v1/phone-numbers/${seg(phoneNumberId)}/forwarding`);
  }

  /** What happens to incoming calls. */
  setForwarding(phoneNumberId: string, params: ForwardingParams): Promise<DotcloneObject> {
    return this.c.request('PUT', `/v1/phone-numbers/${seg(phoneNumberId)}/forwarding`, { body: clean({ ...params }) });
  }

  /** Bring your own number through a SIP trunk. */
  createSipTrunk(params: SipTrunkParams): Promise<PhoneNumber> {
    return this.c.request('POST', '/v1/phone-numbers/sip-trunk', { body: clean({ ...params }) });
  }
}

/** Telephony providers you can buy or connect numbers from. */
export class PhoneProviders {
  constructor(private readonly c: APIClient) {}

  /** `{ providers: [...], count }` */
  list(): Promise<{ providers: DotcloneObject[]; count: number; [k: string]: any }> {
    return this.c.request('GET', '/v1/phone-providers');
  }

  get(provider: string): Promise<DotcloneObject> {
    return this.c.request('GET', `/v1/phone-providers/${seg(provider)}`);
  }
}
