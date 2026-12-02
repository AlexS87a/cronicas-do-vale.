import type { KeyValueStore } from '../backend/backend.ts';

export const VOICES_KEY: string = 'the-lost-storm.player-voices.v1';

const OFF: string = 'off';

export interface VoicesSetting {
  on(): boolean;
  set(on: boolean): void;
}

export function createVoicesSetting(store: KeyValueStore): VoicesSetting {
  return {
    on: (): boolean => store.read(VOICES_KEY) !== OFF,
    set(on: boolean): void {
      if (on) store.remove(VOICES_KEY);
      else store.write(VOICES_KEY, OFF);
    },
  };
}
