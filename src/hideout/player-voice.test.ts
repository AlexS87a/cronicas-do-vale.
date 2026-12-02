import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SpeechHeard } from '../audio/speech-mix.ts';
import type { LiveEvent } from '../backend/live.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import type { PlayerHearing } from './player-voice.ts';
import { HEAR_NO_PLAYERS, playerLineToVoice } from './player-voice.ts';
import type { Ground } from './resident-voice.ts';
import { createResidentVoice, voiceUrl } from './resident-voice.ts';

const KEY: string = 'c'.repeat(64);
const LINE: ChatLine = { id: 12, from: 'h4', name: 'Ilse', text: 'well met', at: null, own: false };
const HERE: Ground = { x: 2, z: 9 };
const nearby = (): Ground | null => HERE;
const elsewhere = (): Ground | null => null;

function voiced(line: ChatLine, voice: string = KEY): LiveEvent {
  return { type: 'voice', frame: { type: 'voiced', line, voice } };
}

function hearing(on: boolean, muted: readonly string[] = []): PlayerHearing {
  return { voicesOn: (): boolean => on, muted: (name: string): boolean => muted.includes(name) };
}

void test('a player’s voiced line is heard where they stand in the Hideout', (): void => {
  assert.deepEqual(playerLineToVoice(voiced(LINE), nearby, hearing(true)), { line: LINE, voice: KEY, meant: false });
  assert.equal(playerLineToVoice(voiced(LINE), elsewhere, hearing(true)), null);
});

void test('voices off, a muted player, or an unvoiced line is never heard', (): void => {
  assert.equal(playerLineToVoice(voiced(LINE), nearby, hearing(false)), null);
  assert.equal(playerLineToVoice(voiced(LINE), nearby, hearing(true, ['Ilse'])), null);
  assert.equal(playerLineToVoice(voiced(LINE), nearby, HEAR_NO_PLAYERS), null);
  assert.equal(playerLineToVoice({ type: 'said', line: LINE }, nearby, hearing(true)), null);
  assert.equal(playerLineToVoice({ type: 'voice', frame: { type: 'unvoiced', reason: 'daily' } }, nearby, hearing(true)), null);
});

void test('the speaker hears their own line even with their own name muted, but not with voices off', (): void => {
  const own: ChatLine = { ...LINE, own: true };
  assert.ok(playerLineToVoice(voiced(own), nearby, hearing(true, ['Ilse'])) !== null);
  assert.equal(playerLineToVoice(voiced(own), nearby, hearing(false)), null);
});

void test('a player’s clip is fetched and played in the same queue as the Wayfarer’s', async (): Promise<void> => {
  const asked: string[] = [];
  const spoken: SpeechHeard[] = [];
  const voice = createResidentVoice({
    serverUrl: 'https://example.test',
    fetch: (url: string): Promise<Response> => {
      asked.push(url);
      return Promise.resolve(new Response(new Uint8Array([7, 7])));
    },
    standsAt: nearby,
    selfName: (): string | null => null,
    speak: (_audio: ArrayBuffer, heard: SpeechHeard): Promise<void> => {
      spoken.push(heard);
      return Promise.resolve();
    },
    players: hearing(true),
  });
  voice.handle(voiced(LINE));
  await new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
  await new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
  assert.deepEqual(asked, [voiceUrl('https://example.test', KEY)]);
  assert.deepEqual(spoken, [{ kind: 'there', at: HERE, meant: false }]);
});

function noArrival(): void {
  return undefined;
}

function tick(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

async function settle(): Promise<void> {
  await tick();
  await tick();
  await tick();
  await tick();
}

void test('a clip still on its way stays silent once voices are turned off or its speaker is muted', async (): Promise<void> => {
  let on: boolean = true;
  const muted: string[] = [];
  const spoken: string[] = [];
  const phases: string[] = [];
  let arrive: (response: Response) => void = noArrival;
  const voice = createResidentVoice({
    serverUrl: 'https://example.test',
    fetch: (): Promise<Response> =>
      new Promise<Response>((resolve: (response: Response) => void): void => {
        arrive = resolve;
      }),
    standsAt: nearby,
    selfName: (): string | null => null,
    speak: (): Promise<void> => {
      spoken.push('spoken');
      return Promise.resolve();
    },
    heard: (_line: ChatLine, phase: string): void => {
      phases.push(phase);
    },
    players: { voicesOn: (): boolean => on, muted: (name: string): boolean => muted.includes(name) },
  });
  voice.handle(voiced(LINE));
  on = false;
  arrive(new Response(new Uint8Array([7])));
  await settle();
  on = true;
  voice.handle(voiced(LINE));
  muted.push('Ilse');
  arrive(new Response(new Uint8Array([7])));
  await settle();
  assert.deepEqual(spoken, []);
  assert.deepEqual(phases, ['failed', 'failed']);
});
