// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The coloured dot before a Codex sub-agent's name (media/codex-dots.js): picked by the sub-agent's thread id with the
 * hash Codex's page uses, one of its 28 entries in ten colour families, and drawn in the head of the sub-agent's page
 * and on its line in the conversation that started it; the agent map's card has none, as on Codex's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const D = require('../../media/codex-dots.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

/* Codex's hash, written out apart from the file under test. */
function codexIndex(seed, n = 28) {
  let h = 0;
  for (const ch of String(seed)) h = (31 * h + ch.charCodeAt(0)) % 2147483647;
  return h % n;
}

test('a sub-agent\'s dot is the entry Codex\'s hash of its thread id picks, the same id always the same', () => {
  assert.equal(D.ENTRIES.length, 28);
  assert.equal(Object.keys(D.FAMILIES).length, 10);
  for (const id of ['01a271b7-9cbe-7291-93ed-a1e40a41be2c', '01a27403-6e0c-7e30-8b62-de5d6c511706', 'x', '']) assert.equal(D.dotIndex(id), codexIndex(id), id);
  const d = D.dotOf('01a271b7-9cbe-7291-93ed-a1e40a41be2c');
  assert.deepEqual(d, { index: 1, family: 'bloom', from: '#F886B7', to: '#EE569F', ring: '#A92F66' }, 'the sub-agent Codex draws in bloom');
  assert.deepEqual([D.ENTRIES[0], D.ENTRIES[16], D.ENTRIES[19]], ['apricot', 'seafoam', 'apricot'], 'entries drawn in another family\'s colours keep them');
});

test('the dot is a span in its entry\'s colours', () => {
  const made = [];
  const doc = { createElement: (tag) => { const e = { tag, className: '', dataset: {}, attrs: {}, style: { props: {}, setProperty(k, v) { this.props[k] = v; } }, setAttribute(k, v) { this.attrs[k] = v; } }; made.push(e); return e; } };
  const e = D.dotEl(doc, '01a271b7-9cbe-7291-93ed-a1e40a41be2c', 14);
  assert.equal(e.className, 'cx-dot');
  assert.equal(e.attrs['aria-hidden'], 'true');
  assert.deepEqual(e.style.props, { '--cx-dot-from': '#F886B7', '--cx-dot-to': '#EE569F', '--cx-dot-ring': '#A92F66', '--cx-dot-size': '14px' });
});

test('the page draws it in the sub-agent\'s head and on its line, and not on its agent map card', () => {
  const panel = read('src', 'ui', 'chat-panel.js');
  assert.ok(panel.indexOf("media('codex-dots.js')") > 0 && panel.indexOf("media('codex-dots.js')") < panel.indexOf("media('codex-chrome.js')"), 'the page loads it before codex-chrome.js');
  assert.match(read('media', 'codex-timeline.js'), /entry\.cxChildIcon\.append\(D && child && child\.childId \? D\.dotEl\(document, child\.childId, 14\) : icon\('hubot'\)\);/, 'the line of the conversation that started it');
  assert.ok(!/CodexDots|cx-dot/.test(read('media', 'chat.js')), 'the agent map draws no dot');
  assert.match(read('media', 'codex-chrome.css'), /\.cx-dot \{[\s\S]*?border-radius: 50%;[\s\S]*?background: linear-gradient\(180deg, var\(--cx-dot-from\), var\(--cx-dot-to\)\);/);
});
