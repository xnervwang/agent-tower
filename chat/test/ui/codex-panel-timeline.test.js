// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two rows of a Codex conversation's log as Codex's own page draws them (media/codex-timeline.js and its styles): a
 * turn's change card, which stands at the log's edge with no dot and ends with Show N more files across the card, and
 * the line a forked conversation starts with, Continued from chat after a branch icon, in the log's words' size and
 * underlined only under the pointer.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn, findAll } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const SHARED_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The style sheet's rules as [context, selectors, declarations]: the context is the @-rule a rule sits in ('' at the top). */
function rules(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const stack = [];
  let buf = '';
  for (const ch of text) {
    if (ch === '{') { stack.push(buf.trim()); buf = ''; continue; }
    if (ch === '}') {
      const head = stack.pop();
      if (head !== undefined && !head.startsWith('@')) {
        const decl = {};
        for (const d of buf.split(';')) {
          const i = d.indexOf(':');
          if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim();
        }
        out.push([stack.filter((s) => s.startsWith('@')).join(' '), head.split(',').map((s) => s.trim().replace(/\s+/g, ' ')), decl]);
      }
      buf = '';
      continue;
    }
    buf += ch;
  }
  return out;
}
/* The declarations every rule for `selector` gives, in `context`, later ones over earlier ones. */
function styleOf(css, selector, context = '') {
  const want = selector.replace(/\s+/g, ' ');
  const all = {};
  for (const [ctx, sels, decl] of rules(css)) if (ctx === context && sels.includes(want)) Object.assign(all, decl);
  return all;
}

test('a turn\'s change card on a Codex page has no dot and starts at the log\'s edge, as on Codex\'s page', () => {
  assert.equal(styleOf(CSS, 'body.cx-tl #log .changes-card::before').display, 'none', 'no dot');
  assert.equal(styleOf(CSS, 'body.cx-tl #log .changes-card::after').display, 'none', 'no line down to a dot');
  assert.equal(styleOf(CSS, 'body.cx-tl #log .changes-card')['padding-left'], '0', 'under the reply\'s words, not in from them');
});

test('Show N more files and Collapse files are the card\'s last row, across it, the words at its left in the file rows\' size', () => {
  const more = styleOf(CSS, 'body.cx-tl #log .changes-card .changes-more');
  assert.equal(more.width, '100%');
  assert.equal(more.height, '36px', 'as tall as a file\'s row');
  assert.equal(more['justify-content'], 'flex-start', 'at the left, not in the middle');
  assert.equal(more.margin, '0');
  assert.equal(more.padding, '4px 12px', 'its words where the files\' names start');
  assert.equal(more['font-size'], 'inherit', 'the size of the files\' names, not the small one');
  assert.equal(more.gap, '8px', '8px before the chevron');
  assert.equal(more['border-radius'], '0 0 8px 8px', 'the card\'s bottom corners');
  assert.equal(styleOf(CSS, 'body.cx-tl #log .changes-card .changes-files').padding, '0', 'the rows run from the head\'s line to the card\'s foot');
  assert.ok(styleOf(CSS, 'body.cx-tl #log .changes-card .changes-more:hover').background, 'lit under the pointer as a file row is');
  /* Only a Codex page has the card; the shared button keeps its own look elsewhere. */
  for (const [, sels, decl] of rules(CSS)) {
    for (const s of sels) if (/changes-(more|card|files)/.test(s)) assert.match(s, /^body(?:\.[\w-]+)*\.cx-tl(?:\.[\w-]+)* #log /, `${s} is for a Codex page only`);
    void decl;
  }
  assert.equal(styleOf(SHARED_CSS, '.changes-more').margin, '0 auto 8px', 'the shared rule is left as it is');
});

/* The rows chat.js createForked draws, and the page part of a Codex page. */
function forkedEntry() {
  const entry = { forked: true };
  entry.el = el('div', 'compaction forked-from');
  const row = el('div', 'compaction-line');
  entry.label = el('span', 'compaction-label');
  entry.link = el('a', 'forked-link', 'Continued from chat');
  entry.link.setAttribute('href', '#');
  row.append(entry.label, entry.link);
  entry.el.append(row);
  entry.label.hidden = true;
  entry.link.dataset.session = 'thr_src';
  return entry;
}
const forkedItem = { kind: 'other', id: 'f1', otherKind: 'forkedFrom', title: 'Continued from chat', state: 'done',
  detail: JSON.stringify({ sourceId: 'thr_src', sourceTitle: 'Import bank statements' }) };
function pagePart() {
  return CT.create({ el, icon, entries: () => [], head: () => null, now: () => 5000, api: { postMessage() {} } });
}

test('Continued from chat has a branch icon before it on a Codex page, once, the two together in the middle of the line', () => {
  const p = pagePart();
  const entry = forkedEntry();
  p.paintItem(entry, forkedItem);
  p.paintItem(entry, forkedItem);
  const marks = findAll(entry.el, /codicon-repo-forked/);
  assert.equal(marks.length, 1, 'one icon however often the row is drawn');
  const wrap = findIn(entry.el, /\bcx-fork-label\b/);
  assert.ok(wrap, 'the icon and the link go together');
  const order = findAll(wrap, /codicon-repo-forked|forked-link/).map((n) => (/forked-link/.test(n.className) ? 'link' : 'icon'));
  assert.deepEqual(order, ['icon', 'link'], 'the icon before the words');
  assert.equal(findIn(wrap, /cx-fork-mark/).getAttribute('aria-hidden'), 'true', 'the icon is not read out');
  assert.ok(entry.el.classList.contains('cx-forked'));
  assert.equal(entry.link.textContent, 'Continued from chat');
  assert.equal(entry.link.dataset.session, 'thr_src', 'the link still opens the conversation it came from');
  /* A Claude Code or OpenCode page has no page part of Codex's, so no icon. */
  assert.match(PAGE, /const CT = AGENT === 'Codex' && window\.CodexTimeline \? window\.CodexTimeline\.create\(/);
  assert.match(PAGE, /if \(CT\) CT\.paintItem\(entry, item\);/);
});

test('the forked line on a Codex page: 13px words not underlined until the pointer is on them, 32px from the rules, the icon 16px and 8px before them; narrower than 32rem the rules and the icon go', () => {
  const link = styleOf(CSS, 'body.cx-tl #log .forked-from .forked-link');
  assert.equal(link['text-decoration'], 'none', 'not underlined');
  assert.equal(link['margin-left'], '0');
  assert.equal(styleOf(CSS, 'body.cx-tl #log .forked-from .forked-link:hover')['text-decoration'], 'underline', 'underlined under the pointer');
  const line = styleOf(CSS, 'body.cx-tl #log .forked-from.cx-forked .compaction-line');
  assert.equal(line['font-size'], '13px');
  assert.equal(line['justify-content'], 'center', 'in the middle, with the rules or without them');
  assert.equal(line.gap, '32px');
  assert.equal(styleOf(CSS, 'body.cx-tl #log .forked-from.cx-forked').container, 'cx-fork / inline-size');
  assert.equal(styleOf(CSS, '.cx-fork-label').gap, '8px');
  assert.equal(styleOf(CSS, '.cx-fork-mark .codicon')['font-size'], '16px');
  const narrow = '@container cx-fork (width < 32rem)';
  assert.equal(styleOf(CSS, '.cx-fork-mark', narrow).display, 'none', 'no icon on a narrow line');
  assert.equal(styleOf(CSS, 'body.cx-tl #log .forked-from.cx-forked .compaction-line::before', narrow).display, 'none', 'no rules on a narrow line');
  assert.equal(styleOf(CSS, 'body.cx-tl #log .forked-from.cx-forked .compaction-line::after', narrow).display, 'none');
  assert.equal(styleOf(CSS, '.cx-fork-label', narrow).margin, '0 32px', 'the words keep 32px from either side');
});
