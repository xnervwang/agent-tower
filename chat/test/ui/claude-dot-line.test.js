// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the dot of a Claude Code page's call and answered question sits (media/chat.css): on the line of the row's
 * name, as the Claude Code panel's new look puts a row's dot half a line below the row's top padding, so below the line
 * of the row's time and figures that Claude Code Plus writes over the name, and on the row's first line where the
 * settings leave that line nothing to show; the gaps the line down the rows leaves around the dot follow it. Other
 * pages, a subagent's row and the other rows keep their dot where it was.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const RULES = rulesOf(fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8'));

const CC = 'body[data-agent="Claude Code"]';
const ROWS = ':is(.tool:not(.subagent), .question.settled).tl';
const ROW = `${CC} ${ROWS}`;
const BEFORE = `${ROW}::before`;
const AFTER = `${ROW}::after`;
const NO_LINE = [`${CC}[data-off~="timestamps"][data-off~="turnFigures"] :is(.tool, .question.settled).tl`,
  `${CC}[data-off~="timestamps"] :is(.tool, .question.settled).tl:not(:has(> .meta > .call-figures:not(:empty)))`];

const px = (v) => { const m = /^(-?[\d.]+)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : NaN; };
/* The selectors whose rule sets `prop` among the rules of the sheet. */
const setting = (prop) => RULES.filter((r) => prop in r.decl).map((r) => r.selector);
/* The value of a calc() of px, lh and var() terms added and subtracted, the variables from `vars` and lh `lh` px. */
function evaluate(expr, vars, lh) {
  let s = String(expr);
  for (let i = 0; i < 5 && /var\(/.test(s); i++) s = s.replace(/var\((--[\w-]+)\)/g, (_, n) => { assert.ok(n in vars, `a value for ${n}`); return `(${vars[n]})`; });
  s = s.replace(/calc\(/g, '(').replace(/(-?[\d.]+)lh\b/g, (_, n) => String(Number(n) * lh)).replace(/(-?[\d.]+)px\b/g, '$1');
  assert.match(s, /^[\d.+\-*/() ]+$/, `only numbers are left of ${expr}`);
  return Function(`return (${s});`)();
}

test('a Claude Code call\'s and answered question\'s dot is half a line below the row\'s top padding and its time line', () => {
  const row = of(RULES, ROW);
  const before = of(RULES, BEFORE);
  const after = of(RULES, AFTER);
  assert.equal(row['--stamp-line'], '16px', 'the time line counts 16px');
  assert.equal(before['--dot-mid'], 'calc(5px + var(--stamp-line) + 0.5lh)', 'the dot\'s middle: the row\'s top padding, the time line, half a line');
  assert.equal(after['--dot-mid'], before['--dot-mid'], 'the line down the rows has its gap around that middle');
  assert.equal(before.top, 'calc(var(--dot-mid) - 3.5px)', 'the dot\'s top is half its height above its middle');
  /* The lengths those stand for, as the rows' own rules give them. */
  assert.equal(of(RULES, 'body .tl').padding, '5px 0 5px 20px', 'a row has 5px over its first line');
  assert.equal(px(of(RULES, '.tl::before').height), 7, 'the dot is 7px high');
  assert.equal(of(RULES, '.tool > .meta')['line-height'], row['--stamp-line'], 'a call\'s time line is as high as the dot counts it');
  assert.equal(of(RULES, '.question.settled > .meta')['line-height'], row['--stamp-line'], 'an answered question\'s time line too');
});

test('the dot\'s middle is the middle of the name\'s line, with the time line over it and without it', () => {
  const before = of(RULES, BEFORE);
  /* A 13px page: its rows' lines are 19.5px high, the name's line starts under the 5px padding and the time line. */
  for (const lh of [19.5, 24, 30]) {
    const mid = (stamp) => evaluate(before.top, { '--dot-mid': before['--dot-mid'], '--stamp-line': stamp }, lh) + 3.5;
    assert.equal(mid('16px'), 5 + 16 + lh / 2, `with the time line, lines ${lh}px high`);
    assert.equal(mid('0px'), 5 + lh / 2, `without it, lines ${lh}px high`);
  }
});

test('where the settings leave the time line nothing to show, it counts nothing', () => {
  for (const sel of NO_LINE) assert.equal(of(RULES, sel)['--stamp-line'], '0px', sel);
  /* Each wins over the rule that counts the line. */
  for (const sel of NO_LINE) assert.ok(compare(specificity(sel), specificity(ROW)) > 0, `${sel} wins over ${ROW}`);
  /* The time and its delay go with agentTower.chat.timestamps, the figures with agentTower.chat.turnFigures and go
     empty when the settings of their parts are all off (chat.js figuresInto), an empty one not drawn. */
  const hidden = (sel) => RULES.filter((r) => r.selector === sel && r.decl.display === 'none').length > 0;
  assert.ok(hidden('body[data-off~="timestamps"] .meta .time') && hidden('body[data-off~="timestamps"] .elapsed'), 'the time and delay go with the timestamps setting');
  assert.ok(hidden('body[data-off~="turnFigures"] .call-figures'), 'the figures go with the turn figures setting');
  assert.ok(hidden('.call-figures:empty'), 'empty figures are not drawn');
});

test('the dot and its gaps are placed so on a Claude Code page only, and win over the rows\' own places', () => {
  for (const prop of ['--stamp-line']) {
    for (const sel of setting(prop)) assert.ok(sel.startsWith(`${CC} `) || sel.startsWith(`${CC}[`), `${sel} sets ${prop} on a Claude Code page only`);
  }
  /* The rules of every page keep the dot and the gaps where they were. */
  assert.equal(of(RULES, 'body .tl::before').top, '11px');
  assert.equal(of(RULES, 'body .tl::after')['--dot-mid'], '14.5px');
  assert.ok(compare(specificity(BEFORE), specificity('body .tl::before')) > 0, 'the dot\'s place wins over every row\'s');
  assert.ok(compare(specificity(AFTER), specificity('body .tl::after')) > 0, 'the gaps\' place wins over every row\'s');
  /* The steps' lines take the gap from --dot-mid. */
  assert.equal(of(RULES, 'body .tl[data-steps="first"]::after').top, 'calc(var(--dot-mid) + 7px)');
  assert.equal(of(RULES, 'body .tl[data-steps="last"]::after').height, 'calc(var(--dot-mid) - 7px)');
  assert.match(of(RULES, 'body .tl[data-steps="mid"]::after').background, /calc\(var\(--dot-mid\) - 7px\).*calc\(var\(--dot-mid\) \+ 7px\)/);
  /* A subagent's row has no time line over a name: it keeps its dot. */
  assert.ok(ROWS.startsWith(':is(.tool:not(.subagent), '), 'a subagent\'s row is left out');
  /* No other rule moves a Claude Code call's dot. */
  const moves = RULES.filter((r) => 'top' in r.decl && /::before$/.test(r.selector) && /\.tool(?![\w-])/.test(r.selector) && !/data-agent="Codex"|cx-tl/.test(r.selector)).map((r) => r.selector);
  assert.deepEqual(moves, [BEFORE], 'one rule places a call\'s dot');
});
