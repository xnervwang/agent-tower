// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When media/claude-standing-bars.js sets a Claude Code page's data-standing-bars after the system's scroll bars change
 * between floating and taking room: at once as it starts, then, once its probe's box changes size, in the next frame
 * rather than while its ResizeObserver delivers. The attribute changes the log's bar and so the boxes the page's other
 * ResizeObservers watch; changed during the delivery, the browser leaves their notices for the frame after and reports
 * "ResizeObserver loop completed with undelivered notifications" as an error of the page. A page without
 * requestAnimationFrame has it set at once.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../media/claude-standing-bars.js');

/* An element of a fake page: its attributes, its children, and the widths a test gives it. */
class Node {
  constructor(tag) { this.tag = tag; this.style = { cssText: '' }; this.attrs = new Set(); this.children = []; this.clientWidth = 0; this.offsetWidth = 0; }
  setAttribute() {}
  hasAttribute(k) { return this.attrs.has(k); }
  toggleAttribute(k, on) { if (on) this.attrs.add(k); else this.attrs.delete(k); return on; }
  appendChild(c) { this.children.push(c); return c; }
  append(...cs) { this.children.push(...cs); }
}
/* A Claude Code page whose probe is `probe`, with a ResizeObserver that keeps its callback and, unless `frames` is
   false, a requestAnimationFrame whose frames the test runs. */
function fakePage({ frames = true } = {}) {
  const body = new Node('body');
  const probe = new Node('div');
  let made = false;
  const queue = [];
  const view = frames ? { requestAnimationFrame: (fn) => { queue.push(fn); return queue.length; } } : {};
  const doc = { body, defaultView: view, createElement: (tag) => (tag === 'div' && !made ? (made = true, probe) : new Node(tag)) };
  let notify = null;
  class Observer { constructor(cb) { notify = cb; } observe() {} }
  /* Runs the frames asked for so far: how many there were. */
  const frame = () => { const due = queue.splice(0); for (const fn of due) fn(); return due.length; };
  return { doc, body, probe, Observer, notify: () => notify([]), frame };
}

test('as it starts the attribute is set at once', () => {
  const p = fakePage();
  p.probe.offsetWidth = 50;
  p.probe.clientWidth = 42;
  S.follow(p.doc, p.Observer);
  assert.equal(p.body.hasAttribute(S.ATTR), true);
});

test('a change of the probe\'s box sets the attribute in the next frame, not while the observer delivers', () => {
  const p = fakePage();
  p.probe.offsetWidth = 50;
  p.probe.clientWidth = 42;
  S.follow(p.doc, p.Observer);
  p.probe.clientWidth = 50;
  p.notify();
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'still as it was during the delivery');
  assert.equal(p.frame(), 1);
  assert.equal(p.body.hasAttribute(S.ATTR), false, 'gone in the frame after, once the bar floats');
  p.probe.clientWidth = 35;
  p.notify();
  assert.equal(p.body.hasAttribute(S.ATTR), false);
  assert.equal(p.frame(), 1);
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'back in the frame after the bar takes room again');
});

test('several changes before the frame ask for one frame, which sets what the probe has then', () => {
  const p = fakePage();
  p.probe.offsetWidth = 50;
  p.probe.clientWidth = 42;
  S.follow(p.doc, p.Observer);
  p.probe.clientWidth = 50;
  p.notify();
  p.probe.clientWidth = 42;
  p.notify();
  p.probe.clientWidth = 50;
  p.notify();
  assert.equal(p.frame(), 1);
  assert.equal(p.body.hasAttribute(S.ATTR), false);
  assert.equal(p.frame(), 0, 'no frame left asked for');
  p.probe.clientWidth = 42;
  p.notify();
  assert.equal(p.frame(), 1, 'a change after the frame asks for another');
  assert.equal(p.body.hasAttribute(S.ATTR), true);
});

test('a page without requestAnimationFrame has it set at once', () => {
  const p = fakePage({ frames: false });
  p.probe.offsetWidth = 50;
  p.probe.clientWidth = 42;
  S.follow(p.doc, p.Observer);
  p.probe.clientWidth = 50;
  p.notify();
  assert.equal(p.body.hasAttribute(S.ATTR), false);
});
