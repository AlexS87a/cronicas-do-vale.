import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../../test/support.ts';
import { SKILL_ART, artPicture, skillArt } from './index.ts';

const PREFIX: string = 'data:image/svg+xml,';

void test('a painted icon is one shared picture, never live filter markup in the page', (): void => {
  for (const id of SKILL_ART.keys()) {
    const markup: string = must(skillArt(id), id);
    assert.ok(markup.startsWith('<img class="skill-art" '), id);
    assert.ok(!markup.includes('<svg'), id);
    assert.ok(!markup.includes('<filter'), id);
    assert.equal(skillArt(id), markup, id);
  }
});

void test('the picture is the painted art itself', (): void => {
  for (const [id, art] of SKILL_ART) {
    const picture: string = must(artPicture(id), id);
    assert.ok(picture.startsWith(PREFIX), id);
    assert.equal(decodeURIComponent(picture.slice(PREFIX.length)), art, id);
    assert.ok(must(skillArt(id), id).includes(`src="${picture}"`), id);
  }
});

void test('an id with no painted art has no picture', (): void => {
  assert.equal(artPicture('no-such-skill'), null);
  assert.equal(skillArt('no-such-skill'), null);
});
