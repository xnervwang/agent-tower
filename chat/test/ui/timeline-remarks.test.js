// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the line of text a reply says before its calls on a Claude Code or OpenCode page, drawn as the Claude Code
 * panel's new look draws such a remark: a grey dot at its time, its words where a call's are, on the line that joins the
 * calls; and the model with its effort after the time of each row of text.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const vm = require('../../src/ui/view-model.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

function rule(selector) {
  const at = CSS.indexOf(`\n${selector} {\n`);
  assert.ok(at >= 0, `a rule for ${selector}`);
  const start = CSS.indexOf('{', at) + 1;
  return CSS.slice(start, CSS.indexOf('}', start));
}

test('a remark is one line of at most 240 characters that starts no block, as the panel reads one', () => {
  assert.equal(P.remarkShape('Checking the samples folder now.'), true);
  assert.equal(P.remarkShape('Checking the samples folder now.\n'), true, 'a line break at the end is no second line');
  assert.equal(P.remarkShape('x'.repeat(240)), true);
  assert.equal(P.remarkShape('x'.repeat(241)), false, 'longer');
  assert.equal(P.remarkShape('First this.\nThen that.'), false, 'two lines');
  for (const lead of ['# Plan', '> quoted', '| a | b |', '<div>', '$$x$$', '```js', '~~~', '---', '- item', '* item', '+ item', '1. step', '2) step'])
    assert.equal(P.remarkShape(lead), false, lead);
  assert.equal(P.remarkShape('3 files to read.'), true, 'a number that is not a list');
  assert.equal(P.remarkShape(''), false);
  assert.equal(P.remarkShape('   '), false);
  assert.equal(P.remarkShape(null), false);
});

test("remarkRows() makes a reply's text a remark once a call of its turn follows it, as the panel does, on a Claude Code page alone", () => {
  const fn = PAGE.slice(PAGE.indexOf('function remarkRows('), PAGE.indexOf('function remarkRows(') + 2000);
  assert.ok(fn.startsWith('function remarkRows('), 'the page finds them');
  assert.match(fn, /call: n\.matches\('\.tool, \.question'\), reply: \(item && item\.replyId\) \|\| '', turn: item \? item\.turn : undefined,/, 'calls and questions, with their reply and turn');
  assert.match(fn, /!streaming\(e\) && P\.remarkShape\(item\.text\)/, 'written out, and of the shape');
  assert.match(fn, /return new Set\(P\.remarkPicks\(rows\)\.map\(\(i\) => list\[i\]\)\);/, 'picked as P.remarkPicks reads them');
  assert.deepEqual(P.remarkPicks([{ remark: true, turn: 't1' }, { call: true, turn: 't1' }]), [0], 'a call of its turn right after it');
  assert.deepEqual(P.remarkPicks([{ remark: true, turn: 't1' }, { call: true, turn: 't2' }]), [], 'a call of another turn');
  assert.match(PAGE, /const remarks = AGENT === 'Claude Code' \? remarkRows\(shown\) : new Set\(\);/,
    "a Claude Code page makes a reply's text a remark as the panel does; the other pages keep it a reply");
  assert.equal((PAGE.match(/remarkRows\(/g) || []).length, 2, 'remarkRows runs once, where the lines are drawn');
  assert.match(PAGE, /if \(n\.classList\.contains\('reply'\)\) n\.classList\.toggle\('remark-step', remark\);/);
  assert.match(PAGE, /if \(row && !n\.classList\.contains\('reply'\)\) steps\.push\(n\);\n\s*else if \(remark \|\| \(row && n\.classList\.contains\('narration'\)\)\) steps\.push\(n\);\n[^\n]*\n\s*else if \(steps\.length && bridges\(n\)\) \{ passed\.push\(n\); continue; \}\n\s*else \{ closeSteps\(\);/,
    'it joins the steps the line runs through, as a narration does, where any other reply ends them');
});

test("a remark has a grey dot at its time and its words where a call's are, on the line down to the next call", () => {
  const row = rule('body .msg.reply.tl.remark');
  assert.match(row, /padding: 15px 0 16px 20px;/, "the panel's room above and below it, its words in the calls' column");
  const dot = rule('body .msg.reply.tl.remark::before');
  assert.match(dot, /display: block;/);
  assert.match(dot, /top: 21px;/, 'in the middle of its first line');
  assert.match(rule('body .msg.reply.tl.remark[data-steps]::after'), /display: block;/);
  assert.match(rule('body .msg.reply.tl.remark[data-steps]::after'), /--dot-mid: 24\.5px;/, "its dot's middle, for the line");
  assert.match(rule('body .msg.reply.tl.remark[data-steps="first"]::after'), /top: calc\(var\(--dot-mid\) \+ 7px\);/, 'from 7px under its dot');
  assert.match(rule('body .msg.reply.tl::before,\nbody .msg.reply.tl::after'), /display: none;/, 'any other reply stays at the edge without one');
});

test("a row of text has the turn's model with its effort, the row right after the turn's thinking row too", () => {
  const start = [{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/claude-opus-5-5', effort: 'medium' }];
  let st = vm.reduceAll([...start, { type: 'text', delta: 'Checking the samples folder now.', at: 1100 }], vm.initialState(), 1200);
  assert.equal(st.items.find((it) => it.kind === 'text').rowModel, 'opus-5-5 medium');
  st = vm.reduceAll([...start, { type: 'text', delta: 'Checking', at: 1100 }, { type: 'text', delta: ' now.', at: 1150 }], vm.initialState(), 1200);
  assert.equal(st.items.find((it) => it.kind === 'text').rowModel, 'opus-5-5 medium', 'taken once');
  st = vm.reduceAll([...start, { type: 'reasoning', delta: 'Let me see.', at: 1050 }, { type: 'text', delta: 'Done.', at: 1100 }], vm.initialState(), 1200);
  assert.equal(st.items.find((it) => it.kind === 'text').rowModel, 'opus-5-5 medium', 'on each row');
  const oc = [{ type: 'ui.agent', engine: 'opencode' }, { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'amazon-bedrock/us.anthropic.claude-haiku-4-5-20251001-v1:0', effort: 'high' }];
  const said = vm.reduceAll([...oc, { type: 'text', delta: 'Reading it.', at: 1100 }], vm.initialState(), 1200).items.find((it) => it.kind === 'text');
  const thought = vm.reduceAll([...oc, { type: 'reasoning', delta: 'Hm.', at: 1100 }], vm.initialState(), 1200).items.find((it) => it.kind === 'reasoning');
  assert.ok(/ high$/.test(said.rowModel), 'with its effort');
  assert.equal(said.rowModel, thought.rowModel, 'as an OpenCode thinking row writes it');
});

test('the page writes it after the delay, except over the reply that carries the turn\'s figures, which name the model', () => {
  assert.match(PAGE, /const textFigures = hook\('textFigures'\);\n\s*if \(textFigures\) textFigures\(entry, item\);/);
  assert.match(PAGE, /function textFigures\(entry, item\) \{\n\s*if \(item\.kind === 'text' \|\| entry\.narration === true\) callFiguresInto\(entry, item\);/);
  assert.match(PAGE, /const says = !!item && \(item\.kind === 'text' \|\| narrationSaid\(item\)\);\n\s*const text = String\(\(item && \(says \? item\.rowModel : item\.callFigures\)\) \|\| ''\);/);
  assert.match(rule('.with-figures > .call-figures'), /display: none;/);
});
