import type { Fields } from '../../sim/content/read.ts';
import type { ChatLine } from './live-protocol.ts';

export const VOICES_VERSION: number = 1;

export const VOICE_KEY: RegExp = /^[0-9a-f]{64}$/;

export type UnvoicedReason = 'guest' | 'level' | 'daily' | 'budget';

export const UNVOICED_REASONS: readonly UnvoicedReason[] = ['guest', 'level', 'daily', 'budget'];

export type VoiceFrame = { readonly type: 'voiced'; readonly line: ChatLine; readonly voice: string } | { readonly type: 'unvoiced'; readonly reason: UnvoicedReason };

export type LineReader = (value: unknown) => ChatLine | null;

export function readVoiceKey(value: unknown): string | null {
  return typeof value === 'string' && VOICE_KEY.test(value) ? value : null;
}

export function readVoiceFrame(source: Fields, readLine: LineReader): VoiceFrame | null {
  switch (source['type']) {
    case 'voiced': {
      const line: ChatLine | null = readLine(source['line']);
      const voice: string | null = readVoiceKey(source['voice']);
      return line === null || voice === null || line.resident === true ? null : { type: 'voiced', line, voice };
    }
    case 'unvoiced': {
      const reason: UnvoicedReason | undefined = UNVOICED_REASONS.find((known: UnvoicedReason): boolean => known === source['reason']);
      return reason === undefined ? null : { type: 'unvoiced', reason };
    }
  }
  return null;
}
