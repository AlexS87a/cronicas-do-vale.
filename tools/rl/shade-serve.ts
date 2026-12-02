import { createInterface } from 'node:readline';
import type { Interface } from 'node:readline';
import { loadContent } from '../../sim/content/content.ts';
import type { ShadeReply, ShadeSession } from './shade-session.ts';
import { createShadeSession, handleShade, readShadeRequest } from './shade-session.ts';

const session: ShadeSession = createShadeSession(loadContent());
const lines: Interface = createInterface({ input: process.stdin, terminal: false });

function answer(line: string): ShadeReply {
  try {
    return handleShade(session, readShadeRequest(JSON.parse(line)));
  }
  catch (error: unknown) {
    return { op: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

lines.on('line', (line: string): void => {
  if (line.trim() === '') return;
  process.stdout.write(`${JSON.stringify(answer(line))}\n`);
});
