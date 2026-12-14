import { type APIClient, clean, seg } from '../core.js';
import type { DotcloneObject, Voice } from '../types.js';

/**
 * A recording: a file path (Node.js), a `Blob` / `File`, or `{ name, data }`
 * with the bytes.
 */
export type AudioFile = string | Blob | { name: string; data: Uint8Array | ArrayBuffer | Blob };

export interface VoiceCloneParams {
  name: string;
  /** `elevenlabs` or `minimax`. */
  provider: string;
  /** One recording or several (MP3, WAV, M4A, OGG). */
  audio_files: AudioFile | AudioFile[];
  description?: string;
  language?: string;
  gender?: string;
  tags?: string[];
}

const MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  webm: 'audio/webm',
  flac: 'audio/flac',
};

function mimeOf(name: string): string {
  return MIME[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
}

async function toBlob(item: AudioFile, n: number): Promise<[Blob, string]> {
  if (typeof item === 'string') {
    const fs = await import('node:fs/promises');
    const name = item.split(/[\\/]/).pop() || `sample${n}.mp3`;
    const data = await fs.readFile(item);
    return [new Blob([new Uint8Array(data)], { type: mimeOf(name) }), name];
  }
  if (item instanceof Blob) {
    const name = (item as Blob & { name?: string }).name || `sample${n}.mp3`;
    return [item, name];
  }
  const { name, data } = item;
  const blob = data instanceof Blob ? data : new Blob([(data instanceof ArrayBuffer ? new Uint8Array(data) : data) as BlobPart], { type: mimeOf(name) });
  return [blob, name];
}

/** Cloned (custom) voices. */
export class Voices {
  constructor(private readonly c: APIClient) {}

  list(params: { provider?: string; include_inactive?: boolean } = {}): Promise<{ voices: Voice[]; count: number; [k: string]: any }> {
    return this.c.request('GET', '/v1/voices', { query: { ...params } });
  }

  /**
   * Clone a voice from one or more recordings. Needs a plan with voice cloning
   * and uses a voice slot.
   */
  async clone(params: VoiceCloneParams): Promise<Voice> {
    const items = Array.isArray(params.audio_files) ? params.audio_files : [params.audio_files];
    if (!items.length) throw new TypeError('audio_files needs at least one recording.');
    const form = new FormData();
    const fields = clean({
      name: params.name,
      provider: params.provider,
      description: params.description,
      language: params.language,
      gender: params.gender,
      tags: params.tags?.length ? params.tags.join(',') : undefined,
    });
    for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
    for (let i = 0; i < items.length; i++) {
      const [blob, name] = await toBlob(items[i]!, i + 1);
      form.append('audio_files', blob, name);
    }
    return this.c.request('POST', '/v1/voices/clone', { form });
  }

  delete(voiceId: string): Promise<DotcloneObject | null> {
    return this.c.request('DELETE', `/v1/voices/${seg(voiceId)}`);
  }

  preview(params: { voice_id: string; provider?: string; language?: string }): Promise<DotcloneObject> {
    return this.c.request('POST', '/v1/agent/voices/preview', { body: clean({ ...params }) });
  }

  /** Providers that support cloning, with their limits. */
  cloneProviders(): Promise<DotcloneObject> {
    return this.c.request('GET', '/v1/agent/voices/clone-providers');
  }
}
