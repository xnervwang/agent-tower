// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's log bar where the system's scroll bars float over the page, as the Claude Code panel's new look
 * has it: media/claude-standing-bars.js sets data-standing-bars on the body while a probe that always shows a thin bar
 * loses some of its width to it, and media/claude-standing-bars.css gives the log the system's thin bar in the thumb's
 * colour over no track, and the list of files no reach on its bar, while the body is without it. An OpenCode or a Codex
 * page is not touched.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const S = require('../../media/claude-standing-bars.js');
const { rulesOf, of, specificity, compare, topLevel } = require('./css-rules');
const { at } = require('./page-order');
const { STYLES, FOLDERS } = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const read = (folder, file) => fs.readFileSync(path.join(ROOT, ...FOLDERS[folder], file), 'utf8');
const SCRIPT_FILE = path.join(ROOT, 'media', 'claude-standing-bars.js');
const SHEET = read('media', 'claude-standing-bars.css');
const RULES = rulesOf(SHEET);

const FLOAT = 'body[data-agent="Claude Code"]:not([data-standing-bars])';
const LOG = `${FLOAT} #log`;
const FILES = `${FLOAT} #menu[data-kind="at"]`;

/* An element of a fake page: its attributes, its children, and the widths a test gives it. */
class Node {
  constructor(tag) { this.tag = tag; this.style = { cssText: '' }; this.attrs = new Map(); this.children = []; this.clientWidth = 0; this.offsetWidth = 0; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  hasAttribute(k) { return this.attrs.has(k); }
  toggleAttribute(k, on) { if (on) this.attrs.set(k, ''); else this.attrs.delete(k); return on; }
  appendChild(c) { this.children.push(c); return c; }
  append(...cs) { this.children.push(...cs); }
}
/* A page whose body is for `agent`, with a ResizeObserver that keeps its callbacks and targets. */
function fakePage(agent = 'Claude Code') {
  const body = new Node('body');
  body.dataset = { agent };
  const observers = [];
  const doc = { body, createElement: (tag) => new Node(tag) };
  class Observer {
    constructor(cb) { this.cb = cb; this.targets = []; observers.push(this); }
    observe(t) { this.targets.push(t); }
  }
  return { doc, body, observers, Observer };
}
/* The probe's declarations, from the cssText it is given. */
const declsOf = (cssText) => Object.fromEntries(cssText.split(';').filter(Boolean).map((d) => d.split(':').map((s) => s.trim())));

test('the probe is the panel\'s: a hidden block without height that always shows a thin bar', () => {
  const p = fakePage();
  const probe = S.follow(p.doc, p.Observer);
  assert.ok(p.body.children.includes(probe), 'the probe is on the body');
  assert.deepEqual(declsOf(probe.style.cssText), {
    position: 'absolute', top: '0', width: '50px', height: '0', 'overflow-y': 'scroll', 'scrollbar-width': 'thin', visibility: 'hidden',
  });
  assert.equal(probe.attrs.get('aria-hidden'), 'true');
  assert.equal(probe.children.length, 1);
  assert.equal(p.observers.length, 1);
  assert.deepEqual(p.observers[0].targets, [probe.children[0]], 'the observer watches the probe\'s inner block');
});

test('the body has data-standing-bars while the bar takes some of the probe\'s width, and not while it floats', () => {
  const p = fakePage();
  const probe = p.doc.createElement('div');
  p.doc.createElement = (tag) => (tag === 'div' && !probe.used ? (probe.used = true, probe) : new Node(tag));
  probe.offsetWidth = 50; probe.clientWidth = 42;
  S.follow(p.doc, p.Observer);
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'set at once where the bar takes room');
  probe.clientWidth = 50;
  p.observers[0].cb([]);
  assert.equal(p.body.hasAttribute(S.ATTR), false, 'gone once the bar floats');
  probe.clientWidth = 35;
  p.observers[0].cb([]);
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'back when the system\'s setting is changed again');
  assert.equal(S.ATTR, 'data-standing-bars');
  assert.equal(S.standing({ clientWidth: 50, offsetWidth: 50 }), false);
  assert.equal(S.standing({ clientWidth: 42, offsetWidth: 50 }), true);
});

test('a change the observer is told of is set before the next frame, not in its callback, once for all told of in a frame', () => {
  const p = fakePage();
  const probe = p.doc.createElement('div');
  p.doc.createElement = (tag) => (tag === 'div' && !probe.used ? (probe.used = true, probe) : new Node(tag));
  probe.offsetWidth = 50; probe.clientWidth = 42;
  const frames = [];
  S.follow(p.doc, p.Observer, (fn) => frames.push(fn));
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'set at once as the page starts');
  probe.clientWidth = 50;
  p.observers[0].cb([]);
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'not taken away in the observer\'s callback');
  p.observers[0].cb([]);
  assert.equal(frames.length, 1, 'two changes before a frame ask for one');
  frames.shift()();
  assert.equal(p.body.hasAttribute(S.ATTR), false, 'gone before the next frame once the bar floats');
  probe.clientWidth = 35;
  p.observers[0].cb([]);
  assert.equal(frames.length, 1, 'a later change asks for a frame again');
  frames.shift()();
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'back before the frame after it');
});

test('the page waits for the window\'s next frame where it has one', () => {
  const p = fakePage();
  const frames = [];
  p.doc.defaultView = { requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; } };
  const probe = S.follow(p.doc, p.Observer);
  probe.offsetWidth = 50; probe.clientWidth = 42;
  p.observers[0].cb([]);
  assert.equal(p.body.hasAttribute(S.ATTR), false, 'nothing set in the callback');
  assert.equal(frames.length, 1);
  frames.shift()();
  assert.equal(p.body.hasAttribute(S.ATTR), true, 'set in the frame');
});

test('without a body or a ResizeObserver it does nothing', () => {
  const p = fakePage();
  assert.equal(S.follow({ body: null, createElement: p.doc.createElement }, p.Observer), null);
  assert.equal(S.follow(p.doc, undefined), null);
  assert.equal(p.body.children.length, 0);
});

test('the page starts it on a Claude Code page only', () => {
  const code = fs.readFileSync(SCRIPT_FILE, 'utf8');
  for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
    const p = fakePage(agent);
    const win = { document: p.doc, ResizeObserver: p.Observer };
    win.self = win;
    vm.runInNewContext(code, win);
    assert.equal(typeof win.ClaudeStandingBars.follow, 'function', agent);
    assert.equal(p.observers.length, agent === 'Claude Code' ? 1 : 0, agent);
    assert.equal(p.body.children.length, agent === 'Claude Code' ? 1 : 0, agent);
  }
});

test('the script loads before chat.js, which measures the log\'s bar; the sheet after the ones whose bars it turns off and narrows', () => {
  assert.ok(at('claude-standing-bars.js') >= 0 && at('claude-standing-bars.js') < at('chat.js'));
  assert.ok(at('claude-standing-bars.css') > at('chat.css'));
  assert.ok(at('claude-standing-bars.css') > at('claude-scrollbar-colors.css'));
  assert.ok(at('claude-standing-bars.css') > at('claude-file-rows.css'));
});

test('where the bars float the log has the system\'s thin bar in the thumb\'s colour over no track', () => {
  assert.deepEqual(of(RULES, LOG), {
    'scrollbar-width': 'thin',
    'scrollbar-color': 'var(--vscode-scrollbarSlider-background) transparent',
  });
  /* It wins over chat.css's rule that turns the standard colour off for the drawn bar, and over any other page sheet's
     rule for the log's standard bar. */
  for (const [folder, file] of STYLES.filter((e) => e[0] === 'media' && e[1] !== 'claude-standing-bars.css')) {
    for (const r of rulesOf(read(folder, file))) {
      if (!/#log$/.test(r.selector)) continue;
      if (!('scrollbar-width' in r.decl) && !('scrollbar-color' in r.decl) && !('scrollbar' in r.decl)) continue;
      const later = at(file) > at('claude-standing-bars.css');
      const c = compare(specificity(LOG), specificity(r.selector));
      assert.ok(c > 0 || (c === 0 && !later), `${file}: ${r.selector}`);
    }
  }
});

test('where the bars float the list of files keeps no reach on its bar, over claude-file-rows.css\'s 6px', () => {
  assert.deepEqual(of(RULES, FILES), { '--bar-reach': '0px' });
  const rows = rulesOf(read('media', 'claude-file-rows.css'));
  const base = rows.find((r) => r.decl['--bar-reach'] !== undefined);
  assert.equal(base.decl['--bar-reach'], '6px');
  assert.ok(compare(specificity(FILES), specificity(base.selector)) > 0, base.selector);
});

test('every rule is for a Claude Code page without data-standing-bars: an OpenCode or a Codex page is not touched', () => {
  const heads = [...SHEET.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
  assert.equal(heads.length, 2, heads.join('\n'));
  for (const h of heads) for (const sel of topLevel(h)) assert.ok(sel.trim().startsWith(`${FLOAT} `), sel);
});
