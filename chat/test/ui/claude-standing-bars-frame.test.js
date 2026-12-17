// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The body's data-standing-bars on a Claude Code page put on in the frame after the probe's box changes
 * (media/claude-standing-bars.js follow() with a frame): the observer's callback changes nothing on the page, so that the
 * log, whose bar the attribute changes, is not resized while the browser hands out the sizes it has seen, which it
 * reports as a ResizeObserver loop; changes that come before the frame are put on once, as the probe reads then. The
 * page passes requestAnimationFrame as that frame.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const S = require('../../media/claude-standing-bars.js');

/* An element of a fake page: its attributes, its children, and the widths a test gives it. */
class Node {
  constructor(tag) { this.tag = tag; this.style = { cssText: '' }; this.attrs = new Map(); this.children = []; this.clientWidth = 0; this.offsetWidth = 0; this.toggles = 0; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  hasAttribute(k) { return this.attrs.has(k); }
  toggleAttribute(k, on) { this.toggles++; if (on) this.attrs.set(k, ''); else this.attrs.delete(k); return on; }
  appendChild(c) { this.children.push(c); return c; }
  append(...cs) { this.children.push(...cs); }
}

/* A Claude Code page whose probe has the widths `outer` and `inner`, with a ResizeObserver that keeps its callbacks,
   and a frame that runs what it is given only when the test says. */
function page(outer, inner) {
  const body = new Node('body');
  body.dataset = { agent: 'Claude Code' };
  const probe = new Node('div');
  probe.offsetWidth = outer;
  probe.clientWidth = inner;
  let made = 0;
  const doc = { body, createElement: (tag) => (tag === 'div' && made++ === 0 ? probe : new Node(tag)) };
  const observers = [];
  class Observer {
    constructor(cb) { this.cb = cb; observers.push(this); }
    observe() {}
  }
  const frames = [];
  const frame = (f) => { frames.push(f); return frames.length; };
  return { body, probe, doc, observers, Observer, frames, frame };
}

test('with a frame, the probe\'s change is put on the body in the next frame and not in the observer\'s callback', () => {
  const p = page(50, 42);
  S.follow(p.doc, p.Observer, p.frame);
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'set at once as it starts, where the bar takes room');
  const before = p.body.toggles;
  p.probe.clientWidth = 50;
  p.observers[0].cb([]);
  assert.equal(p.body.toggles, before, 'the callback changes nothing on the page');
  assert.equal(p.body.hasAttribute(S.ATTR), true);
  assert.equal(p.frames.length, 1, 'it asks for the next frame');
  p.frames.shift()();
  assert.equal(p.body.hasAttribute(S.ATTR), false, 'gone in that frame, the bar floating');
});

test('changes before the frame are put on once, as the probe reads in that frame', () => {
  const p = page(50, 42);
  S.follow(p.doc, p.Observer, p.frame);
  const before = p.body.toggles;
  p.probe.clientWidth = 50;
  p.observers[0].cb([]);
  p.probe.clientWidth = 35;
  p.observers[0].cb([]);
  assert.equal(p.frames.length, 1, 'one frame asked for two changes');
  p.frames.shift()();
  assert.equal(p.body.toggles, before + 1, 'put on once');
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'as the probe reads then: the bar taking room again');
  p.probe.clientWidth = 50;
  p.observers[0].cb([]);
  assert.equal(p.frames.length, 1, 'a change after the frame asks for another');
  p.frames.shift()();
  assert.equal(p.body.hasAttribute(S.ATTR), false);
});

test('loaded on a Claude Code page, it starts itself with the window\'s requestAnimationFrame as the frame', () => {
  const p = page(50, 42);
  const win = { document: p.doc, ResizeObserver: p.Observer, requestAnimationFrame(f) { assert.equal(this, win); return p.frame(f); } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-standing-bars.js'), 'utf8'), { self: win });
  assert.ok(win.ClaudeStandingBars, 'the page has window.ClaudeStandingBars');
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'set as it starts');
  p.probe.clientWidth = 50;
  p.observers[0].cb([]);
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'not in the callback');
  assert.equal(p.frames.length, 1, 'in the window\'s next frame');
  p.frames.shift()();
  assert.equal(p.body.hasAttribute(S.ATTR), false);
});
