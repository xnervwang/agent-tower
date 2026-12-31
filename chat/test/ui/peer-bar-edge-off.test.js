// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * agentTower.chat.userMessageEdge off takes the bar off the user's own messages only: every rule of the page's style
 * sheets that applies with the setting off, to a message's row or box or to the pinned copy, leaves out a message
 * from another conversation (.peer), so that it keeps its sender's bar in the log and pinned, as a supervisor's
 * message keeps its purple one. Read from every sheet in chat/media, so that a rule added later in any of them is
 * held to this too.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const SHEETS = fs.readdirSync(MEDIA).filter((f) => f.endsWith('.css')).sort();

/* Every selector of a rule with no rule inside it, with the sheet it is in. */
function selectors() {
  const out = [];
  for (const f of SHEETS) {
    const text = fs.readFileSync(path.join(MEDIA, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const re = /([^{}]+)\{[^{}]*\}/g;
    let m;
    while ((m = re.exec(text))) {
      const head = m[1].trim();
      if (head.startsWith('@')) continue;
      for (const s of splitList(head)) out.push({ file: f, sel: s.replace(/\s+/g, ' ').trim() });
    }
  }
  return out;
}

/* A selector list split at its top-level commas, not at those inside :not() or :where(). */
function splitList(head) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of head) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  return parts;
}

const OFF = '[data-off~="userMessageEdge"]';
/* A selector that applies with the setting off: the attribute test itself, not inside a :not(). */
const whenOff = (s) => s.includes(OFF) && !s.includes(`:not(${OFF})`);
/* The compound selector naming a message's row or the pinned copy, with what follows it up to the next space outside
   brackets. */
const target = (s) => {
  const m = s.match(/\.msg\.user|#pinned/);
  if (!m) return null;
  let depth = 0;
  let end = m.index;
  for (; end < s.length; end++) {
    if (s[end] === '(') depth++;
    else if (s[end] === ')') depth--;
    else if (s[end] === ' ' && depth === 0) break;
  }
  return s.slice(m.index, end);
};
const leavesPeer = (compound) => /:not\([^()]*\.peer[^()]*\)/.test(compound);

test('the setting off has rules for your messages and the pinned copy in the sheets', () => {
  const off = selectors().filter((x) => whenOff(x.sel) && target(x.sel));
  assert.ok(off.length >= 8, `the rules for the setting off are found (${off.length})`);
  assert.ok(off.some((x) => target(x.sel).startsWith('#pinned')), 'some are for the pinned copy');
  assert.ok(new Set(off.map((x) => x.file)).size >= 3, 'in more than one sheet');
});

test("every rule for the setting off leaves another conversation's message, in the log and pinned, its sender's bar", () => {
  const bad = selectors().filter((x) => whenOff(x.sel) && target(x.sel) && !leavesPeer(target(x.sel)));
  assert.deepEqual(bad.map((x) => `${x.file}: ${x.sel}`), []);
});
