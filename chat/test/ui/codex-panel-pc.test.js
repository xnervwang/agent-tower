// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Usage & billing of the Codex Settings tab against Codex's own page with a ChatGPT sign-in: its subtitle, the words
 * under Plan limits, each window as a box row (its name, then when it resets on the left and what is left on the right,
 * then its bar), and the count of the resets on hand above them. The page (media/codex-settings.js) runs on the
 * stand-in DOM of home-dom.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Doc } = require('./home-dom');
const S = require('../../media/codex-settings.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.css'), 'utf8');

function page() {
  const doc = new Doc();
  for (const id of ['nav', 'main']) { const e = doc.createElement(id === 'nav' ? 'nav' : 'main'); e.id = id; doc.body.append(e); }
  const listeners = [];
  const win = {
    document: doc,
    navigator: { platform: 'Win32' },
    Node: { [Symbol.hasInstance]: (x) => !!x && (x.nodeType === 1 || x.nodeType === 3) },
    acquireVsCodeApi: () => ({ postMessage: () => {} }),
    addEventListener: (type, fn) => listeners.push({ type, fn }),
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
  };
  doc.defaultView = win;
  S.run(win);
  const say = (data) => { for (const l of listeners.filter((x) => x.type === 'message')) l.fn({ data }); };
  say({ type: 'nav', usage: true });
  say({ type: 'show', section: 'usage' });
  return { doc, main: doc.getElementById('main'), say };
}

const H = 3600e3;
const usage = (links = []) => ({
  signIn: { kind: 'chatgpt', plan: 'business', planName: 'Business' },
  links,
  limits: [{ limitId: 'codex', limitName: null, windowMins: 300, remainingPercent: 100, resetsAt: Date.now() + 4 * H + 42 * 60e3 + 30e3 },
    { limitId: 'codex', limitName: null, windowMins: 10080, remainingPercent: 100, resetsAt: Date.now() + 161 * H + 30e3 }],
  resets: { available: 1, credits: [{ id: 'rc-1', status: 'available', title: 'Full reset (Weekly + 5 hr)', expiresAt: Date.UTC(2026, 11, 26, 6, 17) }] },
});

test('Usage & billing says what Codex\'s page says under its title and under Plan limits', () => {
  assert.equal(S.SECTIONS.find((s) => s.id === 'usage').subtitle, 'Track your usage and check your limits');
  const p = page();
  p.say({ type: 'section', section: 'usage', data: usage() });
  const words = p.main.querySelectorAll('.group-desc').map((e) => e.textContent);
  assert.ok(words.includes('Shared across Codex, Work, Workspace Agents, and ChatGPT for Excel. Chat conversations are not included.'), JSON.stringify(words));
  const q = page();
  q.say({ type: 'section', section: 'usage', data: usage([{ id: 'plans', url: 'https://chatgpt.com/pricing/' }]) });
  const withLink = q.main.querySelectorAll('.group-desc').map((e) => e.textContent);
  assert.ok(withLink.includes('Shared across Codex, Work, Workspace Agents, and ChatGPT for Excel. Chat conversations are not included. To increase usage, upgrade your plan'),
    JSON.stringify(withLink));
});

test('each window of Plan limits is a row of one box: its name, when it resets on the left and what is left on the right, then its bar', () => {
  const p = page();
  p.say({ type: 'section', section: 'usage', data: usage() });
  const box = p.main.querySelector('.limit-card');
  assert.ok(box, 'the windows share one box');
  const rows = box.querySelectorAll('.limit');
  assert.deepEqual(rows.map((r) => r.querySelector('.limit-title').textContent), ['5-hour limit', 'Weekly limit']);
  const first = rows[0];
  const line = first.querySelector('.limit-line').childNodes.filter((n) => n.nodeType === 1).map((n) => n.textContent);
  assert.match(line[0], /^Resets in 4h 4[23]m$/, 'when it resets, on the left');
  assert.equal(line[1], '100% left', 'what is left, on the right');
  const kids = first.childNodes.filter((n) => n.nodeType === 1).map((n) => n.className.split(' ')[0]);
  assert.deepEqual(kids, ['limit-title', 'limit-line', 'bar'], 'the bar under the line');
  assert.match(CSS, /\.limit-line\s*\{[^}]*justify-content:\s*space-between/);
});

test('Usage limit resets shows how many are on hand, as Codex\'s Available tab does', () => {
  const p = page();
  p.say({ type: 'section', section: 'usage', data: usage() });
  const tab = p.main.querySelector('.reset-count');
  assert.ok(tab, 'the count above the resets');
  assert.equal(tab.textContent, 'Available 1');
  assert.match(CSS, /\.reset-count\s*\{[^}]*width:\s*fit-content/, 'as wide as its words, a tab rather than a bar');
});
