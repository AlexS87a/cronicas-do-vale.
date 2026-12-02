import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LiveEvent } from '../backend/live.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import type { SpeechHeard } from '../audio/speech-mix.ts';
import { createResidentVoice, lineToVoice, meantFor, RESIDENT_VOICE } from './resident-voice.ts';
import type { Ground, ResidentVoiceOptions } from './resident-voice.ts';

const KEY: string = 'd'.repeat(64);
const LINE: ChatLine = { id: 7, from: 'h1', name: 'Wayfarer', text: 'you made it back', at: null, own: false, resident: true, voice: KEY, to: 'Mira' };
const HERE: Ground = { x: 1, z: 2 };
const away = (): Ground | null => null;

function said(line: ChatLine): LiveEvent {
  return { type: 'said', line };
}

function settle(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

function listening(spoken: SpeechHeard[], options: Partial<ResidentVoiceOptions>): ReturnType<typeof createResidentVoice> {
  return createResidentVoice({
    serverUrl: 'https://example.test',
    fetch: (): Promise<Response> => Promise.resolve(new Response(new Uint8Array([1, 2]))),
    standsAt: (): Ground | null => null,
    selfName: (): string | null => 'Mira',
    speak: (_audio: ArrayBuffer, heard: SpeechHeard): Promise<void> => {
      spoken.push(heard);
      return Promise.resolve();
    },
    ...options,
  });
}

void test('a line is meant for the hearer when it is whispered to them or names them as its addressee', (): void => {
  assert.equal(meantFor(said(LINE), 'Mira'), true);
  assert.equal(meantFor(said(LINE), ' mira '), true);
  assert.equal(meantFor(said(LINE), 'Oren'), false);
  assert.equal(meantFor(said(LINE), null), false);
  const { to: _to, ...open } = LINE;
  assert.equal(_to, 'Mira');
  assert.equal(meantFor(said(open), 'Mira'), false);
  assert.equal(meantFor({ type: 'whisper', dir: 'from', with: 'Wayfarer', line: open }, null), true);
  assert.equal(meantFor({ type: 'whisper', dir: 'to', with: 'Wayfarer', line: open }, 'Mira'), false);
});

void test('a line meant for the hearer is voiced even when he stands in another place, other lines only where he stands', (): void => {
  assert.deepEqual(lineToVoice(said(LINE), away, 'Mira'), { line: LINE, voice: KEY, meant: true });
  assert.equal(lineToVoice(said(LINE), away, 'Oren'), null);
  assert.deepEqual(lineToVoice(said(LINE), (): Ground | null => HERE, 'Oren'), { line: LINE, voice: KEY, meant: false });
});

void test('a line meant for the hearer is played where he stands, or from afar when he is elsewhere', async (): Promise<void> => {
  const spoken: SpeechHeard[] = [];
  let present: boolean = true;
  const voice = listening(spoken, { standsAt: (): Ground | null => (present ? HERE : null) });
  voice.handle(said(LINE));
  await settle();
  present = false;
  voice.handle(said({ ...LINE, id: 8 }));
  await settle();
  voice.handle(said({ ...LINE, id: 9, to: 'Oren' }));
  await settle();
  assert.deepEqual(spoken, [{ kind: 'there', at: HERE, meant: true }, { kind: 'afar' }]);
});

void test('the name the hearer last spoke under decides who a line is meant for', async (): Promise<void> => {
  const spoken: SpeechHeard[] = [];
  const voice = listening(spoken, { selfName: (): string | null => 'Old Name' });
  voice.handle(said(LINE));
  await settle();
  assert.deepEqual(spoken, []);
  voice.handle(said({ id: 1, from: 'me', name: 'Mira', text: 'Wayfarer?', at: null, own: true }));
  voice.handle(said({ ...LINE, id: 10 }));
  await settle();
  assert.deepEqual(spoken, [{ kind: 'afar' }]);
});

void test('a clip that is slow or comes back empty is asked for once more, a missing one is not', async (): Promise<void> => {
  const spoken: SpeechHeard[] = [];
  let asked: number = 0;
  const flaky = listening(spoken, {
    fetch: (): Promise<Response> => {
      asked += 1;
      return asked === 1 ? Promise.reject(new Error('timed out')) : Promise.resolve(new Response(new Uint8Array([1])));
    },
  });
  flaky.handle(said(LINE));
  await settle();
  await settle();
  assert.equal(asked, 2);
  assert.deepEqual(spoken, [{ kind: 'afar' }]);
  let empty: number = 0;
  const hollow = listening(spoken, {
    fetch: (): Promise<Response> => {
      empty += 1;
      return Promise.resolve(new Response(new Uint8Array([])));
    },
  });
  hollow.handle(said(LINE));
  await settle();
  await settle();
  assert.equal(empty, RESIDENT_VOICE.tries);
  let missing: number = 0;
  const gone = listening(spoken, {
    fetch: (): Promise<Response> => {
      missing += 1;
      return Promise.resolve(new Response(null, { status: 404 }));
    },
  });
  gone.handle(said(LINE));
  await settle();
  assert.equal(missing, 1);
  assert.equal(spoken.length, 1);
});

void test('the hearer’s own whisper also tells the name they speak under', async (): Promise<void> => {
  const spoken: SpeechHeard[] = [];
  const voice = listening(spoken, { selfName: (): string | null => null });
  voice.handle({ type: 'whisper', dir: 'to', with: 'Wayfarer', line: { id: 2, from: 'me', name: 'Mira', text: 'hello', at: null, own: true } });
  voice.handle(said({ ...LINE, id: 11 }));
  await settle();
  assert.deepEqual(spoken, [{ kind: 'afar' }]);
});
