import type { LiveEvent } from '../backend/live.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import type { Ground, VoicedLine } from './resident-voice.ts';

export interface PlayerHearing {
  voicesOn(): boolean;
  muted(name: string): boolean;
}

export const HEAR_NO_PLAYERS: PlayerHearing = {
  voicesOn: (): boolean => false,
  muted: (): boolean => true,
};

export function playerHeard(line: ChatLine, hearing: PlayerHearing): boolean {
  if (line.resident === true) return true;
  if (!hearing.voicesOn()) return false;
  return line.own === true || !hearing.muted(line.name);
}

export function playerLineToVoice(event: LiveEvent, standsAt: (line: ChatLine) => Ground | null, hearing: PlayerHearing): VoicedLine | null {
  if (event.type !== 'voice' || event.frame.type !== 'voiced') return null;
  const { line, voice } = event.frame;
  if (line.resident === true || !playerHeard(line, hearing)) return null;
  return standsAt(line) === null ? null : { line, voice, meant: false };
}
