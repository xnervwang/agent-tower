// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests lib/focus-back.js awayAndBack against VS Code dropping its hand-off of the focus into a webview's page (the
 * focus left on the webview's outer frame, the page with none): the editor group is focused a second time then, and
 * only then, and only once. The window is stood in for by a page frame and its outer frame whose focus each command
 * moves as a scene says; until() asks its question a few times with no wait.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('./lib/focus-back');

/* A window where the Explorer takes the focus out of the page and each focus of the editor group does what `scene`
   says in turn: 'page' gives the page the focus, 'outer' leaves it on the outer frame, 'elsewhere' on neither. */
function windowOf(scene) {
  const s = { page: true, outer: true, backs: 0, groups: 0 };
  const outer = { evaluate: async (fn) => { assert.match(String(fn), /document\.hasFocus\(\)/); return s.outer; } };
  const frame = {
    parentFrame: () => outer,
    evaluate: async (fn) => {
      if (fn === FB.counter) return undefined;
      if (fn === FB.where) return { at: s.page ? 'message box' : 'body', hasFocus: s.page, lit: '' };
      const src = String(fn);
      if (/__focusBacks/.test(src)) return s.backs;
      if (/document\.hasFocus\(\)/.test(src)) return s.page;
      throw new Error(`unexpected evaluate ${src}`);
    },
  };
  const call = async (body) => {
    if (/workbench\.view\.explorer/.test(body)) { s.page = false; s.outer = false; return true; }
    if (/workbench\.action\.focusActiveEditorGroup/.test(body)) {
      const how = scene[s.groups++] || 'elsewhere';
      s.page = how === 'page';
      s.outer = how === 'page' || how === 'outer';
      if (how === 'page') s.backs++;
      return true;
    }
    throw new Error(`unexpected call ${body}`);
  };
  const until = async (fn) => { for (let i = 0; i < 3; i++) { const v = await fn(); if (v) return v; } return null; };
  return { s, frame, call, until };
}

/* awayAndBack in the window of `scene`, with the notes it prints. */
async function run(scene) {
  const w = windowOf(scene);
  const notes = [];
  const log = console.log;
  console.log = (...a) => { notes.push(a.join(' ')); };
  try {
    const got = await FB.awayAndBack({ call: w.call, until: w.until }, w.frame);
    return { got, groups: w.s.groups, notes };
  } finally {
    console.log = log;
  }
}

test('the page has the focus back from the first focus of the editor group: no second one, no note', async () => {
  const r = await run(['page']);
  assert.deepEqual(r.got, { left: true, back: true, at: 'message box', hasFocus: true, lit: '' });
  assert.equal(r.groups, 1);
  assert.deepEqual(r.notes, []);
});

test('the focus left on the outer frame: the editor group is focused once more, with a note, and the page has it back', async () => {
  const r = await run(['outer', 'page']);
  assert.equal(r.got.back, true);
  assert.equal(r.got.at, 'message box');
  assert.equal(r.groups, 2);
  assert.equal(r.notes.length, 1);
  assert.match(r.notes[0], /^ {2}note {2}focus back: VS Code kept the focus on the webview's outer frame/);
});

test('the focus left on the outer frame twice: one more focus of the editor group only, and back is false', async () => {
  const r = await run(['outer', 'outer', 'page']);
  assert.equal(r.got.back, false);
  assert.equal(r.got.hasFocus, false);
  assert.equal(r.groups, 2);
  assert.equal(r.notes.length, 1);
});

test('the focus neither on the page nor on its outer frame: no second focus of the editor group, and back is false', async () => {
  const r = await run(['elsewhere', 'page']);
  assert.equal(r.got.back, false);
  assert.equal(r.groups, 1);
  assert.deepEqual(r.notes, []);
});

test('handOffDropped: only the outer frame with the focus and the page without it is a dropped hand-off', async () => {
  const frameWith = (page, outer) => ({ parentFrame: () => (outer === null ? null : { evaluate: async () => outer }), evaluate: async () => page });
  assert.equal(await FB.handOffDropped(frameWith(false, true)), true);
  assert.equal(await FB.handOffDropped(frameWith(true, true)), false);
  assert.equal(await FB.handOffDropped(frameWith(false, false)), false);
  assert.equal(await FB.handOffDropped(frameWith(false, null)), false);
});
