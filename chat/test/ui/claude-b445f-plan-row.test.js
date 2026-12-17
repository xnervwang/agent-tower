// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code plan call's row whose title does not fit on one line (media/claude-plan-states.css), and the reading
 * of it by the claude-plan-row-wrap window step (test/vscode/chat/lib/claude-plan-row-wrap.js): the title runs on in the
 * line of "Claude's plan" and wraps to the row's start while nothing ends the row and on a narrow log whatever it
 * ended with, its ending at the row's right end; and the plan bar keeps its own focus-coloured border under the
 * pointer, no page rule holding its resting border there.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { runsOn } = require('../../../test/vscode/chat/lib/claude-plan-row-wrap.js');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const css = fs.readFileSync(path.join(MEDIA, 'claude-plan-states.css'), 'utf8');
const ROW = 'body:not([data-agent="Codex"]) .tool[data-tool="ExitPlanMode"] > .tool-head';

/* The declarations of the rule whose selector is `sel` in `text`, as one string. */
function rule(text, sel) {
  const i = text.indexOf(`${sel} {`);
  assert.ok(i >= 0, `no rule for ${sel}`);
  return text.slice(text.indexOf('{', i) + 1, text.indexOf('}', i));
}
/* The text of the @container block whose condition is `cond`. */
function container(cond) {
  const i = css.indexOf(`@container ${cond} {`);
  assert.ok(i >= 0, `no @container ${cond}`);
  let depth = 0;
  for (let j = css.indexOf('{', i); j < css.length; j++) {
    if (css[j] === '{') depth++;
    else if (css[j] === '}' && --depth === 0) return css.slice(i, j + 1);
  }
  return '';
}

test('a plan row with no ending runs its title on in the line of "Claude\'s plan" at every width', () => {
  const head = `${ROW}:has(> .tool-state:empty)`;
  assert.match(rule(css, head), /display:\s*flow-root;/);
  assert.match(rule(css, `${head} > .tool-lead > .tool-name`), /display:\s*inline;\s*margin-inline-end:\s*6px;/);
  assert.match(rule(css, `${head} > .tool-lead > .tool-summary`), /display:\s*inline;/);
});

test('on a log narrower than 33 of its letters every plan row runs on, its ending floated to the right end', () => {
  const narrow = container('(width < 33em)');
  assert.match(rule(narrow, ROW), /display:\s*flow-root;/);
  assert.match(rule(narrow, `${ROW} > .tool-lead > .tool-name`), /display:\s*inline;\s*margin-inline-end:\s*6px;/);
  assert.match(rule(narrow, `${ROW} > .tool-lead > .tool-summary`), /display:\s*inline;/);
  assert.match(rule(narrow, ROW), /--cc-plan-row-line:\s*1lh;/);
  assert.match(rule(narrow, `${ROW} > .tool-state:not(:empty)`),
    /float:\s*right;\s*margin-inline-start:\s*6px;\s*margin-block-start:\s*calc\(\(var\(--cc-plan-row-line\) - 1lh\) \/ 2\);/);
  assert.match(css, /@property --cc-plan-row-line \{\s*syntax: "<length>";\s*inherits: true;\s*initial-value: 0px;\s*\}/);
});

test('the row\'s lead takes no box of its own, so the name and the title are words of the row\'s line', () => {
  const lead = fs.readFileSync(path.join(MEDIA, 'tool-file-row.css'), 'utf8');
  assert.match(rule(lead, 'body:not([data-agent="Codex"]) .tool-lead'), /display:\s*contents;/);
});

test('the title still wraps rather than being cut, as before', () => {
  assert.match(rule(css, 'body:not([data-agent="Codex"]) .tool > .tool-head .tool-summary.plan-link,\nbody:not([data-agent="Codex"]) .ask-plan-line > [role="link"]'),
    /white-space:\s*normal;\s*overflow:\s*visible;\s*overflow-wrap:\s*anywhere;/);
});

test('the window step reads a row as running on only when its title starts on the name\'s line and wraps to the row\'s start', () => {
  const name = { left: 20, top: 100, bottom: 119.5 };
  const on = { name, lines: [{ left: 105, top: 100, width: 140 }, { left: 20, top: 119.5, width: 220 }, { left: 20.4, top: 139, width: 90 }] };
  assert.equal(runsOn(on), true);
  assert.equal(runsOn({ name, lines: [{ left: 105, top: 100, width: 140 }, { left: 105, top: 119.5, width: 120 }] }), false, 'lines under the title');
  assert.equal(runsOn({ name, lines: [{ left: 20, top: 119.5, width: 200 }, { left: 20, top: 139, width: 90 }] }), false, 'title starting on the next line');
  assert.equal(runsOn({ name, lines: [{ left: 105, top: 100, width: 140 }] }), false, 'a title that fits on one line');
  assert.equal(runsOn(null), false);
});
