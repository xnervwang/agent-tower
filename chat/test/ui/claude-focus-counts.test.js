// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of the lines added and removed on Focus view's line for a turn's folded calls (media/focus-view.js), on
 * a Claude Code or OpenCode page: the "+N" and the "−N" in the green and red the Claude Code panel's new look writes a
 * folded row's counts in, which are those of a call's row (--cc-added-text and --cc-removed-text, claude-look.css),
 * through media/claude-diff-colors.css. A Codex page keeps the theme's colours of added and deleted files (chat.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const FV = require('../../media/focus-view.js');
const { fakeEl, fakeDocument } = require('./codex-fake-page');
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const CHAT_CSS = strip(chatText.style());
const LOOK_CSS = strip(read('claude-look.css'));
const CSS = strip(read('claude-diff-colors.css'));

const P = 'body[data-look="panel"]';
const ADDED = `${P} .focus-line .focus-added`;
const REMOVED = `${P} .focus-line .focus-removed`;

/* The selectors of selector list `head`, split at its commas outside brackets. */
function selectorsOf(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  return [...out, cur.trim()].filter(Boolean);
}
/* The declarations, by property, of the rules in `css` with `selector` in their selector list, outside any @media or
   @supports block, the later over the earlier. */
function setBy(css, selector) {
  const out = {};
  let depth = 0, start = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') {
      if (depth === 0) {
        const head = css.slice(start, i).trim().replace(/\s+/g, ' ');
        const close = css.indexOf('}', i);
        if (selectorsOf(head).includes(selector)) {
          for (const part of css.slice(i + 1, close).split(';')) {
            const k = part.indexOf(':');
            if (k > 0) out[part.slice(0, k).trim()] = part.slice(k + 1).trim().replace(/\s+/g, ' ');
          }
        }
      }
      depth++;
    } else if (css[i] === '}') {
      depth--;
      if (depth === 0) start = i + 1;
    }
  }
  return out;
}
/* The specificity of a compound selector without :is() or :where(), as [ids, classes, elements]; :not() counts its
   argument. Enough for the selectors compared here. */
function specificity(s) {
  const out = [0, 0, 0];
  const rest = s.replace(/:not\(([^()]*)\)/g, ' $1 ')
    .replace(/\[[^\]]*\]/g, () => { out[1]++; return ' '; })
    .replace(/#[\w-]+/g, () => { out[0]++; return ' '; })
    .replace(/[.:][\w-]+/g, () => { out[1]++; return ' '; });
  rest.replace(/(^|[\s>+~])([a-zA-Z][\w-]*)/g, () => { out[2]++; return ''; });
  return out;
}
const beats = (a, b) => { const x = specificity(a), y = specificity(b); return (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) > 0; };

test("Focus view's line writes the lines added and removed in the panel's green and red, those of a call's row", () => {
  assert.deepEqual(setBy(CSS, ADDED), { color: 'var(--cc-added-text)' }, 'the "+N"');
  assert.deepEqual(setBy(CSS, REMOVED), { color: 'var(--cc-removed-text)' }, 'the "−N"');
  assert.equal(setBy(CSS, `${P} .tool-state > .n-add`).color, 'var(--cc-added-text)', "a call's row counts in the same green");
  assert.equal(setBy(CSS, `${P} .tool-state > .n-del`).color, 'var(--cc-removed-text)', 'and the same red');
});

test('the green and red are the ones worked out for a Claude Code or OpenCode page, in every kind of theme', () => {
  const look = setBy(LOOK_CSS, P);
  assert.ok(look['--cc-added-text'] && look['--cc-removed-text'], 'set for the page');
  for (const theme of ['body.vscode-dark', 'body.vscode-light', 'body.vscode-high-contrast:not(.vscode-high-contrast-light)']) {
    const set = setBy(LOOK_CSS, `${theme}[data-look="panel"]`);
    assert.ok(set['--cc-added-text'] || set['--cc-removed-text'], `${theme} has its own`);
  }
});

test("the rules win over the page's own for the counts, and a Codex page keeps the theme's colours", () => {
  assert.ok(beats(ADDED, '.focus-added') && beats(REMOVED, '.focus-removed'), "over chat.css's rules for the same counts");
  assert.ok(pageAt('claude-diff-colors.css') > pageAt('chat.css') && pageAt('chat.css') >= 0, 'loaded after chat.css');
  assert.equal(setBy(CHAT_CSS, '.focus-added').color, 'var(--vscode-gitDecoration-addedResourceForeground, var(--vscode-charts-green))');
  assert.equal(setBy(CHAT_CSS, '.focus-removed').color, 'var(--vscode-gitDecoration-deletedResourceForeground, var(--vscode-errorForeground))');
  assert.ok([ADDED, REMOVED].every((s) => s.startsWith(P)), 'neither reaches a Codex page');
});

test("the counts are drawn inside the turn's line, \"+3\" and \"−1\" with a minus sign, so that the rules reach them", () => {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  const log = fakeEl('div');
  doc.body.append(log);
  const items = {
    u: { id: 'u', kind: 'user', turn: 't1' },
    a: { id: 'a', kind: 'tool', turn: 't1', toolId: 'ta', name: 'Edit', state: 'done', at: 1, doneAt: 2, file: { path: 'x' }, change: { added: 3, removed: 1 } },
    b: { id: 'b', kind: 'tool', turn: 't1', toolId: 'tb', name: 'Read', state: 'done', at: 3, doneAt: 4, file: { path: 'y' } },
  };
  const rows = {};
  for (const id of Object.keys(items)) { rows[id] = { el: fakeEl('div'), item: items[id] }; log.append(rows[id].el); }
  const lines = FV.rows({ doc, entry: (id) => rows[id] || null, isOpen: () => false, toggle() {}, post() {} });
  lines.place(new Map([['t1', { before: 'a', last: 'b', ids: ['a', 'b'] }]]));
  const line = log.children.find((c) => /^focus-line\b/.test(c.className));
  assert.ok(line, "the turn's line");
  const found = [];
  const walk = (n) => { for (const c of n.children || []) { if (/^focus-(added|removed)$/.test(c.className)) found.push([c.className, c.textContent]); walk(c); } };
  walk(line);
  assert.deepEqual(found, [['focus-added', '\u00a0+3'], ['focus-removed', '\u00a0\u22121']], 'each after a no-break space');
});
