import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Euler } from 'three';
import { Object3D, Quaternion, Vector3 } from 'three';
import { turnInWorld, turnRoot } from './root-turn.ts';
import type { TurnSpare } from './root-turn.ts';

function counted(root: Object3D): { readonly changes: () => number } {
  let changes: number = 0;
  const quaternion: Quaternion = root.quaternion;
  const rebuild: (euler: Euler, update?: boolean) => Quaternion = quaternion.setFromEuler.bind(quaternion);
  quaternion.setFromEuler = (euler: Euler, update?: boolean): Quaternion => {
    changes += 1;
    return rebuild(euler, update);
  };
  return { changes: (): number => changes };
}

void test('a root turned to where it already faces is left alone, so its rotation is not rebuilt', (): void => {
  const root: Object3D = new Object3D();
  root.rotation.set(0.1, 1.2, -0.3);
  const seen: { readonly changes: () => number } = counted(root);
  turnRoot(root, 0.1, 1.2, -0.3);
  assert.equal(seen.changes(), 0);
});

void test('a root turned somewhere new takes all three angles in one rebuild, the same as setting them one by one', (): void => {
  const root: Object3D = new Object3D();
  const seen: { readonly changes: () => number } = counted(root);
  turnRoot(root, 0.2, -0.7, 0.05);
  assert.equal(seen.changes(), 1);
  const stepwise: Object3D = new Object3D();
  stepwise.rotation.x = 0.2;
  stepwise.rotation.y = -0.7;
  stepwise.rotation.z = 0.05;
  assert.deepEqual(root.quaternion.toArray(), stepwise.quaternion.toArray());
});

void test('negative zero counts as a change, so the stored angle is exactly the one asked for', (): void => {
  const root: Object3D = new Object3D();
  turnRoot(root, -0, 0, 0);
  assert.ok(Object.is(root.rotation.x, -0));
});

void test('a bone turned in world space turns about the world axis however its parent is turned', (): void => {
  const parent: Object3D = new Object3D();
  parent.rotation.set(0, 0, Math.PI / 2);
  const bone: Object3D = new Object3D();
  parent.add(bone);
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  turnInWorld(bone, new Vector3(0, 1, 0), Math.PI / 2, spare);
  parent.updateMatrixWorld(true);
  const facing: Vector3 = new Vector3(0, 0, 1).applyQuaternion(bone.getWorldQuaternion(new Quaternion()));
  const expected: Vector3 = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2));
  assert.ok(facing.distanceTo(expected) < 1e-9);
});

void test('a bone with no parent or no angle is not turned', (): void => {
  const loose: Object3D = new Object3D();
  const spare: TurnSpare = { q: new Quaternion(), turn: new Quaternion(), v: new Vector3() };
  turnInWorld(loose, new Vector3(0, 1, 0), 1, spare);
  assert.deepEqual(loose.quaternion.toArray(), [0, 0, 0, 1]);
});
