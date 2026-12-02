import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OneOpen } from './one-open.ts';
import { createOneOpen } from './one-open.ts';

interface Panel {
  open: boolean;
  readonly close: () => void;
}

function panel(group: OneOpen): Panel {
  const made: Panel = {
    open: false,
    close: (): void => {
      made.open = false;
      group.closed(made.close);
    },
  };
  return made;
}

function show(group: OneOpen, shown: Panel): void {
  shown.open = true;
  group.opened(shown.close);
}

void test('opening one panel closes the one that was open, and a panel closed by hand is not closed again', (): void => {
  const group: OneOpen = createOneOpen();
  const parties: Panel = panel(group);
  const friends: Panel = panel(group);
  let closes: number = 0;
  const counted: Panel = { open: false, close: (): void => { closes += 1; group.closed(counted.close); } };
  show(group, parties);
  show(group, friends);
  assert.equal(parties.open, false);
  assert.equal(friends.open, true);
  friends.close();
  show(group, parties);
  assert.equal(friends.open, false);
  assert.equal(parties.open, true);
  show(group, parties);
  assert.equal(parties.open, true);
  show(group, counted);
  parties.close();
  show(group, friends);
  assert.equal(closes, 1);
});
