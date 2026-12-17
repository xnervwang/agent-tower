// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A write's row while it writes with no request waiting, on a Claude Code or OpenCode page, as the Claude Code panel's
 * new look draws it (media/claude-ended-fold.js counts, wired in media/chat.js): its count of lines and the caret after
 * it one button ("3 lines, diff"), as while its request waits with its card folded; and any change's row that runs
 * with no request waiting opens on its own once 3.2 seconds go by without its result, as the panel's row of an edit
 * or a write does, unless the user opened or shut it by then. A plan file's row stays shut. A Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const NEW = Object.freeze({ kind: 'write', path: '/w/notes.txt', added: 3, removed: 0, rows: Object.freeze([{ k: '+', t: 'alpha' }, { k: '+', t: 'beta' }, { k: '+', t: 'gamma' }]) });

test("a write's count of its lines folds its change while no request waits, as while its folded card frees the row", () => {
  assert.equal(EF.counts({ lines: true, freed: false, waiting: false, change: NEW }), true, 'no request waiting');
  assert.equal(EF.counts({ lines: true, freed: true, waiting: true, change: NEW }), true, 'its request waiting, its card folded');
  assert.equal(EF.counts({ lines: true, freed: false, waiting: true, change: NEW }), false, 'its request waiting, its card open: the row is held');
  assert.equal(EF.counts({ lines: true, freed: false, waiting: false, change: { ...NEW, rows: [] } }), false, 'nor with no lines to show');
});

test('the page opens a change\'s row that runs with no request waiting once 3.2 seconds go by without its result', () => {
  assert.match(PAGE, /const CHANGE_OPENS_AFTER = 3200;/, "the panel's 3200ms");
  const at = PAGE.indexOf('        if (EFOLD && change && item.state === \'running\' && !waiting && !entry.shownOnce && !entry.opensLater && !(own && own.planFile)) {');
  assert.ok(at > 0, 'for a change\'s row that runs, on a Claude Code or OpenCode page, with no request waiting, once, but for a plan file');
  const block = PAGE.slice(at, PAGE.indexOf('        }\n', at));
  assert.match(block, /entry\.opensLater = setTimeout\(\(\) => \{/);
  assert.match(block, /if \(entry\.shownOnce \|\| entry\.touched \|\| !entry\.item \|\| entry\.item\.state !== 'running'\) return;/,
    'not once it has been opened, the user has opened or shut it, or its result has come');
  assert.match(block, /entry\.shownOnce = true;\n\s+setOpen\(entry, true\);\n\s+fill\(entry, entry\.item\);/);
  assert.match(block, /\}, CHANGE_OPENS_AFTER\);/);
  const caseAt = PAGE.lastIndexOf("      case 'tool': {", at);
  for (const name of ['        const waiting = ', '        const change = ']) {
    const def = PAGE.indexOf(name, caseAt);
    assert.ok(def > caseAt && def < at, `${name.trim()} is set before, in the call's part of fill`);
  }
});

test("a row the user opens or shuts is marked, so that it is left as the user left it", () => {
  assert.ok(PAGE.includes("(!HR || HR.opens(entry))) { entry.touched = true; setOpen(entry, !entry.open); fill(entry, entry.item); }"));
});
