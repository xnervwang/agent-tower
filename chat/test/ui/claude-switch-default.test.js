// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line across a Claude Code page's log on a switch of model names the Default as the Claude Code panel's line does:
 * by the model the program says it set ("Set model to `claude-opus-5-5`"), so picking Default from the model menu reads
 * "Switched to Opus 5.5", the name the model button gives it, and not "Switched to Default". Any other model keeps the
 * name its row in the model list gives it (media/claude-model-name.js switchName, chat.js fillOther). And the model
 * menu stands where the panel's popup stands: its foot 8px over the inside of the message box's edge, the inside as
 * high as it is, or as the whole pixels it is laid out at where those are more, as the browser takes the panel's 100%
 * of it: 7px or 7.5px over the box's top at a zoom of 100% (chat.js floatH).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const N = require('../../media/claude-model-name.js');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const DEFAULT = { id: 'claude/default', name: 'Default (recommended)', description: 'Opus 5.5 · Most capable for complex work', resolvedModel: 'claude-opus-5-5' };
const SONNET = { id: 'claude/sonnet', name: 'Sonnet', description: 'Sonnet 5.5 · Best for everyday tasks', resolvedModel: 'claude-sonnet-5-5' };

test('the Default is named by the model the program says it set, with or without its code marks', () => {
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to claude-opus-5-5'), 'Opus 5.5');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to `claude-opus-5-5`'), 'Opus 5.5');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to claude-opus-5-5 for this session only'), 'Opus 5.5', 'words after the model');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to claude-opus-5-5[1m]'), 'Opus 5.5 (1M)');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to global.anthropic.claude-sonnet-5-5'), 'Sonnet 5.5',
    'the model the program set, which may not be the one the list resolved the Default to when it was read');
});

test('a Default the program names no Claude model for is named by the model the list resolves it to', () => {
  assert.equal(N.switchName(DEFAULT, 'default', ''), 'Opus 5.5', 'no line of the program');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to Default (recommended)'), 'Opus 5.5');
  assert.equal(N.switchName(DEFAULT, 'default', 'Set model to claude-stand-in-1'), 'Opus 5.5', 'a model of no known family');
  assert.equal(N.switchName({ ...DEFAULT, resolvedModel: undefined }, 'default', 'Set model to Default'), '',
    'nothing to name it by: the line keeps the name the list gives it');
});

test('a switch to Default before the model list names it takes the name the program said', () => {
  assert.equal(N.switchName(undefined, 'default', 'Set model to `claude-opus-5-5`'), 'Opus 5.5');
  assert.equal(N.switchName(undefined, 'claude/default', 'Set model to claude-opus-5-5'), 'Opus 5.5');
  assert.equal(N.switchName(undefined, 'default', ''), '');
});

test('any other model keeps the name its row gives it', () => {
  assert.equal(N.switchName(SONNET, 'sonnet', 'Set model to `sonnet (claude-sonnet-5-5)`'), '');
  assert.equal(N.switchName(SONNET, 'sonnet', 'Set model to claude-sonnet-5-5'), '');
  assert.equal(N.switchName(undefined, 'claude-opus-5-5', 'Set model to claude-opus-5-5'), '', 'a model id the list does not hold');
  assert.equal(N.switchName(undefined, '', 'Set model to claude-opus-5-5'), '');
});

/* The part of chat.js floatH that places a Claude Code or OpenCode page's model menu, run on a box `box` ({ top,
   height, inner, edge }: its top, its height, the whole pixels the page lays its inside out at, and the width of its
   edge, 1px where not given) in a dock whose foot is the box's: the menu's foot, 8px of margin under what it sets, or
   null when it sets nothing. */
function menuFoot(agent, box) {
  const at = PAGE.indexOf("    if (f.height && LOOK === 'panel') {");
  assert.ok(at > 0, 'floatH places the model menu');
  const code = PAGE.slice(at, PAGE.indexOf('\n    }\n', at) + 6);
  const f = { height: box.height, bottom: box.top + box.height };
  const set = {};
  const edge = `${box.edge || 1}px`;
  const run = new Function('f', 'AGENT', 'form', 'dock', 'modelMenu', 'putVar', 'getComputedStyle', 'mid', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n` + code);
  run(f, agent, { clientHeight: box.inner }, { getBoundingClientRect: () => ({ bottom: f.bottom }) }, 'menu', (e, name, value) => { set[`${e} ${name}`] = value; },
    () => ({ borderTopWidth: edge, borderBottomWidth: edge }), null);
  const over = set['menu --over-box'];
  return over === undefined ? null : f.bottom - parseFloat(over) - 8;
}

test("a Claude Code page's model menu stands on the inside of the box's edge, as the panel's popup does over its box's padding box", () => {
  /* The box and the popup of the Claude Code panel's new look at one to six lines, in a page 1242px by 899px at a
     zoom of 100%: the box's top, its height, its inside's height in whole pixels (clientHeight), and the popup's foot. */
  const panel = [[807.5, 75.5, 74, 800], [788, 95, 93, 781], [768.5, 114.5, 113, 761], [749, 134, 132, 742], [729.5, 153.5, 152, 722], [710, 173, 171, 703],
    /* The box given a height of its own: an inside of 73.25px is taken as it is, one of 73.75px as its 74 whole pixels. */
    [707.75, 75.25, 73, 700.75], [707.25, 75.75, 74, 700], [707, 76, 74, 700], [700.703125, 82.296875, 80, 693.703125]];
  for (const [top, height, inner, foot] of panel) {
    assert.equal(menuFoot('Claude Code', { top, height, inner }), foot, `a box ${height}px high at ${top}: the popup's foot at ${foot}, ${top - foot}px over the box`);
  }
  /* The same at zooms of 120%, 144% and 83%, where the box's 1px edge is a whole device pixel: its inside taken as it is. */
  const zoomed = [[558.0338134765625, 75.14322662353516, 73, 0.833333, 550.8723907470703], [538.5416259765625, 94.63541412353516, 93, 0.833333, 531.3541641235352],
    [433.4526672363281, 74.85894012451172, 73, 0.694444, 426.150146484375], [880.1250610351562, 75.88125610351562, 73, 1.2, 873.3375549316406]];
  for (const [top, height, inner, edge, foot] of zoomed) {
    const got = menuFoot('Claude Code', { top, height, inner, edge });
    assert.ok(Math.abs(got - foot) <= 0.02, `a box ${height.toFixed(2)}px high with an edge of ${edge}px: the popup's foot at ${foot.toFixed(2)}, not ${got.toFixed(2)}`);
  }
  assert.equal(menuFoot('OpenCode', { top: 807.5, height: 75.5, inner: 74 }), 800, 'an OpenCode page the same, which has the same menu');
  assert.equal(menuFoot('Codex', { top: 807.5, height: 75.5, inner: 74 }), null, "a Codex page's menu keeps the dock's, over the top of its box's panel");
  assert.match(PAGE, /if \(f\.height\) putVar\(dock, '--over-box', `\$\{dock\.getBoundingClientRect\(\)\.bottom - boxPanelTop\(form\)\.getBoundingClientRect\(\)\.top\}px`\);/,
    'and the / and @ lists keep standing on the top of the box');
});

test("the line takes the program's words on the switch, on a Claude Code page only, before the row's name", () => {
  const item = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2 },
    { type: 'other', kind: 'localCommand', id: 'local:u-default', title: 'Set model to claude-opus-5-5', text: 'Set model to `claude-opus-5-5`',
      detail: { command: 'model', args: 'default' }, status: 'done', at: 5 }], vm.initialState(), 5).items.find((it) => it.kind === 'other');
  assert.equal(item.switchedTo, 'default');
  assert.equal(N.switchName(DEFAULT, item.switchedTo, item.title || item.text), 'Opus 5.5', 'what the page names it by');
  const fill = PAGE.slice(PAGE.indexOf("if (entry.line === 'switch') {"), PAGE.indexOf("if (entry.line === 'line') {"));
  assert.match(fill, /const named = MN \? MN\.switchName\(known, id, item\.title \|\| item\.text\) : '';/);
  assert.match(fill, /put\(entry\.lineFull \|\| entry\.lineLabel, `Switched to \$\{named \|\| \(known && listedName\(known\)\) \|\| said \|\| P\.modelLabel\(id\)\}`\);/);
  assert.match(PAGE, /const MN = AGENT === 'Claude Code' && window\.ClaudeModelName \? window\.ClaudeModelName : null;/, 'an OpenCode or Codex page keeps its names');
});
