import type { FetchFn } from '../backend/api.ts';
import type { LiveEvent } from '../backend/live.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import type { SpeechHeard } from '../audio/speech-mix.ts';
import type { PlayerHearing } from './player-voice.ts';
import { HEAR_NO_PLAYERS, playerHeard, playerLineToVoice } from './player-voice.ts';

export const RESIDENT_VOICE = {
  path: '/v1/voice/line',
  requestMs: 10000,
  tries: 2,
  maxBytes: 524288,
  waiting: 3,
} as const;

export interface Ground {
  readonly x: number;
  readonly z: number;
}

export interface ResidentVoiceOptions {
  readonly serverUrl: string;
  readonly fetch: FetchFn;
  readonly standsAt: (line: ChatLine) => Ground | null;
  readonly selfName: () => string | null;
  readonly speak: (audio: ArrayBuffer, heard: SpeechHeard) => Promise<void>;
  readonly heard?: (line: ChatLine, phase: VoicePhase) => void;
  readonly players?: PlayerHearing;
}

export type VoicePhase = 'started' | 'ended' | 'failed';

export interface ResidentVoice {
  handle(event: LiveEvent): void;
}

export interface VoicedLine {
  readonly line: ChatLine;
  readonly voice: string;
  readonly meant: boolean;
}

export function spokenLine(event: LiveEvent): ChatLine | null {
  if (event.type === 'said') return event.line;
  if (event.type === 'whisper' && event.dir === 'from') return event.line;
  return null;
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function meantFor(event: LiveEvent, self: string | null): boolean {
  if (event.type === 'whisper') return event.dir === 'from';
  if (event.type !== 'said' || self === null || event.line.to === undefined) return false;
  return sameName(event.line.to, self);
}

export function hearingOf(voiced: VoicedLine, at: Ground | null): SpeechHeard | null {
  if (at !== null) return { kind: 'there', at, meant: voiced.meant };
  return voiced.meant ? { kind: 'afar' } : null;
}

export function lineToVoice(event: LiveEvent, standsAt: (line: ChatLine) => Ground | null, self: string | null = null): VoicedLine | null {
  const line: ChatLine | null = spokenLine(event);
  if (line === null || line.resident !== true || line.voice === undefined || line.own === true) return null;
  const voiced: VoicedLine = { line, voice: line.voice, meant: meantFor(event, self) };
  return hearingOf(voiced, standsAt(line)) === null ? null : voiced;
}

export function voiceUrl(serverUrl: string, voice: string): string {
  return `${serverUrl}${RESIDENT_VOICE.path}/${voice}`;
}

type Fetched = { readonly kind: 'clip'; readonly audio: ArrayBuffer } | { readonly kind: 'missing' } | { readonly kind: 'retry' };

async function fetchOnce(options: ResidentVoiceOptions, voice: string): Promise<Fetched> {
  try {
    const response: Response = await options.fetch(voiceUrl(options.serverUrl, voice), { method: 'GET', signal: AbortSignal.timeout(RESIDENT_VOICE.requestMs) });
    if (!response.ok) return response.status >= 500 ? { kind: 'retry' } : { kind: 'missing' };
    const audio: ArrayBuffer = await response.arrayBuffer();
    if (audio.byteLength === 0) return { kind: 'retry' };
    return audio.byteLength > RESIDENT_VOICE.maxBytes ? { kind: 'missing' } : { kind: 'clip', audio };
  } catch {
    return { kind: 'retry' };
  }
}

async function fetchClip(options: ResidentVoiceOptions, voice: string, tried: number = 1): Promise<ArrayBuffer | null> {
  const fetched: Fetched = await fetchOnce(options, voice);
  switch (fetched.kind) {
    case 'clip':
      return fetched.audio;
    case 'missing':
      return null;
    case 'retry':
      return tried >= RESIDENT_VOICE.tries ? null : fetchClip(options, voice, tried + 1);
  }
  return null;
}

export function createResidentVoice(options: ResidentVoiceOptions): ResidentVoice {
  let queued: number = 0;
  let chain: Promise<void> = Promise.resolve();
  let ownName: string | null = null;

  const play = async (voiced: VoicedLine, clip: Promise<ArrayBuffer | null>): Promise<void> => {
    const audio: ArrayBuffer | null = await clip;
    const heard: SpeechHeard | null = hearingOf(voiced, options.standsAt(voiced.line));
    if (audio === null || heard === null || !playerHeard(voiced.line, options.players ?? HEAR_NO_PLAYERS)) {
      options.heard?.(voiced.line, 'failed');
      return;
    }
    options.heard?.(voiced.line, 'started');
    try {
      await options.speak(audio, heard);
    } finally {
      options.heard?.(voiced.line, 'ended');
    }
  };

  return {
    handle(event: LiveEvent): void {
      const own: ChatLine | null = event.type === 'said' || event.type === 'whisper' ? event.line : null;
      if (own !== null && own.own === true) ownName = own.name;
      const voiced: VoicedLine | null = lineToVoice(event, options.standsAt, ownName ?? options.selfName()) ?? playerLineToVoice(event, options.standsAt, options.players ?? HEAR_NO_PLAYERS);
      if (voiced === null) return;
      if (queued >= RESIDENT_VOICE.waiting) {
        options.heard?.(voiced.line, 'failed');
        return;
      }
      const clip: Promise<ArrayBuffer | null> = fetchClip(options, voiced.voice);
      queued += 1;
      chain = chain
        .then((): Promise<void> => play(voiced, clip))
        .catch((): void => undefined)
        .finally((): void => {
          queued -= 1;
        });
    },
  };
}
