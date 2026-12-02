import type { UnvoicedReason } from '../backend/voice-protocol.ts';

export const UNVOICED_NOTES: Readonly<Record<UnvoicedReason, string>> = {
  guest: 'Sign in to have your lines spoken aloud in the Hideout.',
  level: 'Your lines are spoken aloud from level 5. Until then they go as text.',
  daily: 'You have spoken your 60 lines aloud today. The rest go as text until tomorrow.',
  budget: 'Spoken lines are resting until next month. Yours go as text.',
};

export interface UnvoicedNotes {
  note(reason: UnvoicedReason): string | null;
}

export function createUnvoicedNotes(): UnvoicedNotes {
  const told: Set<UnvoicedReason> = new Set<UnvoicedReason>();
  return {
    note(reason: UnvoicedReason): string | null {
      if (told.has(reason)) return null;
      told.add(reason);
      return UNVOICED_NOTES[reason];
    },
  };
}
