// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * In media/chat.css, dot placement for calls and answered questions depends on which agent the page uses. The Claude
 * Code page follows the Claude Code panel by centring the dot .5lh from the top of the first line (the time and
 * figures above the name, or the name itself when settings hide those details) and leaving 7px between the dot's centre
 * and the vertical line above and below it (--dot-mid). On the OpenCode page, the row's name anchors both the dot and
 * the vertical line connecting the rows. These placement rules apply only to those rows on Claude Code and OpenCode
 * pages and exclude subagent rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = chatText.style();
const RULES = rulesOf(SHEET);
/* The rules inside the sheet's @supports (anchor-scope: all) blocks, where a name every row has is given
   (page-anchor-scope.test.js). */
const SCOPED = rulesOf((() => {
  const text = SHEET.replace(/\/\*[\s\S]*?\*\//g, '');
  let out = '';
  for (let i = text.indexOf('@supports (anchor-scope: all)'); i >= 0; i = text.indexOf('@supports (anchor-scope: all)', i + 1)) {
    const open = text.indexOf('{', i);
    let depth = 1, j = open + 1;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    out += text.slice(open + 1, j - 1) + '\n';
  }
  return out;
})());

/* An OpenCode page; not a Codex page, whose timeline is Codex's own, nor a Claude Code page, whose dot is on the row's
   first line. */
const CC = 'body:not([data-look="codex"], [data-agent="Claude Code"])';
const ROW = `${CC} :is(.tool:not(.subagent), .question.settled).tl`;
/* A call and an answered question on a Claude Code page. */
const CLAUDE = 'body[data-agent="Claude Code"] :is(.tool:not(.subagent), .question.settled).tl';
/* The call's name and the answered question's label, in one rule. */
const NAMES = [`${CC} :is(.tool.tl:not(.subagent) > .tool-head .tool-name, .question.settled.tl > .perm-title > .perm-label)`];
const ANCHOR = '--cc-row-name';
/* Where anchor-scope is not supported and the rows name no anchors: the middle of the row's first line under its time
   line, whose height the page sets on the row (claude-dot-meta.js). */
const META = 'var(--cc-meta-h, 0px)';
const MID = `anchor(${ANCHOR} center, calc(${META} + 14.5px))`;

/* The selectors of the rules that set `prop` to a value that has `word` in it. */
const setting = (rules, prop, word) => rules.filter((r) => prop in r.decl && r.decl[prop].includes(word)).map((r) => r.selector);
const px = (v) => { const m = /^(-?[\d.]+)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : NaN; };

test('a Claude Code call\'s and answered question\'s dot is on the middle of the row\'s first line, and the line down the rows 7px clear of it', () => {
  assert.equal(of(RULES, `${CLAUDE}::before`).top, 'calc(5px + .5lh - 3.5px)', 'half the line\'s height under the row\'s top padding, less half the dot');
  assert.equal(px(of(RULES, 'body .tl').padding.split(' ')[0]), 5, 'which is the row\'s top padding');
  assert.equal(of(RULES, `${CLAUDE}::after`)['--dot-mid'], 'calc(5px + .5lh)', 'the line starts from that middle, by the line rules every page shares');
  const mid = of(RULES, `${CLAUDE}[data-steps="mid"]::after`);
  const low = of(RULES, `${CLAUDE}[data-steps="mid"] > .meta::after`);
  assert.deepEqual({ top: mid.top, bottom: mid.bottom, height: mid.height, background: mid.background },
    { top: '0', bottom: 'auto', height: 'calc(var(--dot-mid) - 7px)', background: 'var(--step-rail, var(--line))' }, 'on a step between two others down to 7px over the dot, with no gradient');
  assert.deepEqual({ content: low.content, position: low.position, left: low.left, top: low.top, bottom: low.bottom, width: low.width, background: low.background },
    { content: "''", position: 'absolute', left: '6px', top: 'calc(5px + .5lh + 7px)', bottom: '0', width: '1px', background: 'var(--step-rail, var(--line))' }, 'and on from 7px under it, drawn by the time line\'s box');
  assert.ok(compare(specificity(`${CLAUDE}[data-steps="mid"]::after`), specificity('body .tl[data-steps="mid"]::after')) > 0, 'over every page\'s gradient');
  assert.ok(compare(specificity(`${CLAUDE}::before`), specificity('body .tl::before')) > 0, 'and wins over every page\'s dot');
  assert.ok(compare(specificity(`${CLAUDE}::after`), specificity('body .tl::after')) > 0, 'and over every page\'s line');
  for (const sel of [...setting([...RULES, ...SCOPED], 'anchor-scope', ANCHOR), ...setting([...RULES, ...SCOPED], 'top', ANCHOR)]) {
    assert.ok(!sel.startsWith('body[data-agent="Claude Code"]') && sel.startsWith(CC), `${sel} is not on a Claude Code page`);
  }
});

test('an OpenCode call\'s and answered question\'s dot is placed by the row\'s own name', () => {
  assert.equal(of(SCOPED, ROW)['anchor-scope'], ANCHOR, 'each row keeps the name to itself');
  for (const sel of NAMES) assert.equal(of(SCOPED, sel)['anchor-name'], ANCHOR, sel);
  assert.deepEqual(setting(SCOPED, 'anchor-name', ANCHOR), NAMES, 'nothing else is that name');
  assert.deepEqual(setting(RULES, 'anchor-name', ANCHOR), [], 'and the name is given only where it is kept to the row');
  assert.equal(of(RULES, `${ROW}::before`).top, `calc(${MID} - 3.5px)`, 'the dot\'s middle is level with the name\'s middle');
  assert.equal(px(of(RULES, '.tl::before').height), 7, 'which is half the dot\'s 7px above its top');
  /* Without a name to go by it stays where every page's dot is. */
  assert.equal(px(of(RULES, 'body .tl::before').top) + 3.5, 14.5, 'the fallback is the middle of every page\'s dot');
  assert.ok(compare(specificity(`${ROW}::before`), specificity('body .tl::before')) > 0, 'and wins over it');
});

test('the line down the rows stays 7px clear of the dot\'s middle, on a step between two others in two parts', () => {
  const first = of(RULES, `${ROW}[data-steps="first"]::after`);
  const rest = of(RULES, `${ROW}:is([data-steps="mid"], [data-steps="last"])::after`);
  const low = of(RULES, `${ROW}[data-steps="mid"] > .meta::after`);
  assert.equal(first.top, `calc(${MID} + 7px)`, 'from 7px under the first step\'s dot');
  assert.deepEqual({ top: rest.top, bottom: rest.bottom, height: rest.height, background: rest.background },
    { top: '0', bottom: `calc(anchor(${ANCHOR} center, calc(100% - ${META} - 14.5px)) + 7px)`, height: 'auto', background: 'var(--step-rail, var(--line))' },
    'down to 7px over the dot of the others, in one piece');
  assert.deepEqual({ content: low.content, position: low.position, top: low.top, bottom: low.bottom },
    { content: "''", position: 'absolute', top: `calc(${MID} + 7px)`, bottom: '0' }, 'and on from 7px under the dot of a step between two');
  /* That part is drawn as the line is: where it is, as wide, in its colour, and 7px is the line's own gap. */
  const line = of(RULES, '.tl::after');
  assert.equal(low.left, of(RULES, 'body .tl::after').left, 'at the line\'s place');
  assert.equal(low.width, line.width, 'as wide as the line');
  assert.equal(low.background, line.background, 'in the line\'s colour');
  assert.equal(of(RULES, 'body .tl[data-steps="first"]::after').top, 'calc(var(--dot-mid) + 7px)', 'the line\'s gap is 7px');
  /* The time line's box is the row's child and puts nothing in the way: its part is placed in the row as the line is. */
  assert.equal(of(RULES, '.tl').position, 'relative', 'the row is the box the line is placed in');
  for (const r of RULES.filter((x) => /\.meta$/.test(x.selector) && 'position' in x.decl)) assert.fail(`${r.selector} places the time line's box`);
  assert.deepEqual(RULES.filter((r) => /\.meta::(before|after)$/.test(r.selector)).map((r) => r.selector), [`${CLAUDE}[data-steps="mid"] > .meta::after`, `${ROW}[data-steps="mid"] > .meta::after`], 'nothing else draws there');
  for (const [mine, theirs] of [[`${ROW}[data-steps="first"]::after`, 'body .tl[data-steps="first"]::after'],
    [`${ROW}:is([data-steps="mid"], [data-steps="last"])::after`, 'body .tl[data-steps="mid"]::after'],
    [`${ROW}:is([data-steps="mid"], [data-steps="last"])::after`, 'body .tl[data-steps="last"]::after']]) {
    assert.ok(compare(specificity(mine), specificity(theirs)) > 0, `${mine} wins over ${theirs}`);
  }
});

test('an OpenCode page places the dot this way and a Codex page does not; no other rule moves a call\'s dot', () => {
  const all = [...RULES, ...SCOPED];
  for (const sel of [...setting(all, 'anchor-scope', ANCHOR), ...setting(all, 'anchor-name', ANCHOR), ...setting(all, 'top', ANCHOR), ...setting(all, 'bottom', ANCHOR)]) {
    assert.ok(sel.startsWith(`${CC} `), `${sel} is on an OpenCode page, not a Codex or Claude Code page`);
  }
  /* Every page's rules keep the dot and the line where they were. */
  assert.equal(of(RULES, 'body .tl::before').top, '11px');
  assert.equal(of(RULES, 'body .tl::after')['--dot-mid'], '14.5px');
  /* A subagent's row has no name over its box: it keeps its dot. */
  assert.ok(ROW.includes('.tool:not(.subagent)') && NAMES[0].includes('.tool.tl:not(.subagent)'), 'a subagent\'s row is left out');
  const moves = RULES.filter((r) => 'top' in r.decl && /::before$/.test(r.selector) && /\.tool(?![\w-])/.test(r.selector) && !/body\[data-look="codex"\]|cx-tl/.test(r.selector)).map((r) => r.selector);
  assert.deepEqual(moves, [`${CLAUDE}::before`, `${ROW}::before`], 'one rule places a call\'s dot on each of those pages');
});
