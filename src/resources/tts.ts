import { type APIClient, clean, seg } from '../core.js';
import type { DotcloneObject, TTSResult } from '../types.js';

export interface TTSGenerateParams {
  text: string;
  voice_id: string;
  provider?: string;
  model?: string;
  /** Shortcut for `settings.speed`. */
  speed?: number;
  /** Shortcut for `settings.stability`. */
  stability?: number;
  /** Shortcut for `settings.similarity_boost`. */
  similarity_boost?: number;
  settings?: Record<string, unknown>;
  noise_type?: string;
  noise_volume?: number;
}

export interface TTSSegment {
  text: string;
  voice_id: string;
  provider?: string;
  [extra: string]: unknown;
}

function mergeSettings(p: TTSGenerateParams): Record<string, unknown> | undefined {
  const out = { ...(p.settings ?? {}), ...clean({ speed: p.speed, stability: p.stability, similarity_boost: p.similarity_boost }) };
  return Object.keys(out).length ? out : undefined;
}

/** Text to speech. */
export class TTS {
  constructor(private readonly c: APIClient) {}

  /**
   * Turn text into speech. Returns `audio_url`, `tts_id` and `credits_used`;
   * save the audio with `download`. Uses credit.
   */
  generate(params: TTSGenerateParams): Promise<TTSResult> {
    const { speed: _s, stability: _st, similarity_boost: _sb, settings: _se, ...rest } = params;
    return this.c.request('POST', '/v1/tts/generate', { body: clean({ ...rest, settings: mergeSettings(params) }) });
  }

  /** One audio file from several voices. Uses credit. */
  multiVoice(params: { segments: TTSSegment[]; settings?: Record<string, unknown> }): Promise<TTSResult> {
    return this.c.request('POST', '/v1/tts/multi-voice', { body: clean({ ...params }) });
  }

  /** A short sample of a voice. */
  preview(params: { voice_id: string; provider?: string; model?: string; text?: string; settings?: Record<string, unknown> }): Promise<TTSResult> {
    return this.c.request('POST', '/v1/tts/preview', { body: clean({ ...params }) });
  }

  /** Add pauses and emotion tags so the text sounds more natural. */
  enhance(params: { text: string; provider?: string; model?: string }): Promise<DotcloneObject> {
    return this.c.request('POST', '/v1/tts/enhance', { body: clean({ ...params }) });
  }

  status(ttsId: number | string): Promise<DotcloneObject> {
    return this.c.request('GET', `/v1/tts/status/${seg(ttsId)}`);
  }

  voices(params: { provider?: string; model?: string } = {}): Promise<DotcloneObject> {
    return this.c.request('GET', '/v1/tts/voices', { query: { ...params } });
  }

  providers(): Promise<DotcloneObject> {
    return this.c.request('GET', '/v1/tts/providers');
  }

  /** Which settings (speed, stability, ...) a model supports, with their ranges. */
  modelSettings(modelId: string): Promise<DotcloneObject> {
    return this.c.request('GET', `/v1/tts/model-settings/${seg(modelId)}`);
  }

  userSettings(): Promise<DotcloneObject> {
    return this.c.request('GET', '/v1/tts/user-settings');
  }

  /** Save your default provider, model, voice and settings. */
  updateUserSettings(fields: Record<string, unknown>): Promise<DotcloneObject> {
    return this.c.request('POST', '/v1/tts/user-settings', { body: clean(fields) });
  }

  /**
   * Fetch generated audio. `audio` is a result from `generate` / `multiVoice` /
   * `preview`, or an audio URL. Returns the bytes, and also writes them to
   * `path` when given (Node.js only).
   */
  async download(audio: string | DotcloneObject, path?: string): Promise<Uint8Array> {
    const url = typeof audio === 'string' ? audio : (audio.audio_url ?? audio.preview_url ?? audio.url);
    if (!url) throw new TypeError('No audio URL found in this result.');
    const data = await this.c.download(url);
    if (path !== undefined) {
      const fs = await import('node:fs/promises');
      await fs.writeFile(path, data);
    }
    return data;
  }
}
