// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code page's model and mode buttons say before the conversation's program has said what it runs
 * (media/claude-start-pills.js and .css, chat.js paintModelBtn, applyOptions and paintModePill), as the Claude Code
 * panel's new look draws them while its folder's trust is asked: the model the conversation's pick names, its Default
 * by the model the program's list resolves it to, else a quiet "Model" with no effort, and while the engine's effort
 * option is pending the effort the button last showed for that model, as the panel keeps its pill's words; and, while
 * the engine's mode option is pending, "Mode" in the quiet ink with Manual's icon hidden in its room, shown only after
 * 3 seconds, the menu's rows none of them checked.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SP = require('../../media/claude-start-pills.js');
const MN = require('../../media/claude-model-name.js');
const pageFiles = require('../../src/ui/page-files');
const { at } = require('./page-order');
const css = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGE = chatText.script();
const RULES = css.rulesOf(read('media', 'claude-start-pills.css'));
const of = (selector) => css.of(RULES, selector);

/* The program's list as Claude Code lists it on Bedrock, with made-up profiles. */
const LISTED = [
  { id: 'claude/default', name: 'Default', resolvedModel: 'us.anthropic.claude-opus-5-5' },
  { id: 'claude/us.anthropic.claude-sonnet-5-5', name: 'Sonnet 5.5' },
  { id: 'claude/sonnet', name: 'Sonnet', resolvedModel: 'us.anthropic.claude-sonnet-5-5' },
];
/* The engine's list before any program has given one (src/engines/claude/index.js ALIASES). */
const ALIASES = [
  { id: 'claude/default', name: 'Default', description: 'The model the program picks' },
  { id: 'claude/opus', name: 'Opus' },
  { id: 'claude/sonnet', name: 'Sonnet' },
  { id: 'claude/haiku', name: 'Haiku' },
];
/* The naming functions chat.js passes to unsetName. A model missing from the list is named from its id, or "Model"
   when the id names no Claude model, as on the panel's button. */
const unlisted = (id) => MN.fromId(id, SP.UNKNOWN);
const names = { pill: MN.pillName, listed: (m) => m.name, unlisted };

test('before the conversation runs a model, the button names the one its pick names, as it will once it runs', () => {
  assert.deepEqual(SP.unsetName(LISTED, 'claude/default', names), { name: 'Opus 5.5', unknown: false },
    'with no model picked, the Default by the model the program\'s list resolves it to');
  assert.deepEqual(SP.unsetName(LISTED, 'claude/sonnet', names), { name: 'Sonnet 5.5', unknown: false },
    'a model named by its family by the model it resolves to');
  assert.deepEqual(SP.unsetName(LISTED, 'claude/us.anthropic.claude-sonnet-5-5', names), { name: 'Sonnet 5.5', unknown: false },
    'a model of a name of its own by that name');
  assert.deepEqual(SP.unsetName(LISTED, 'claude/default[1m]', names), { name: 'Opus 5.5', unknown: false },
    'a pick with the [1m] mark by the row without it');
});

test('a Default the list cannot resolve to a model is not named: "Model", as the panel\'s button reads then', () => {
  assert.deepEqual(SP.unsetName(ALIASES, 'claude/default', names), { name: 'Model', unknown: true }, 'the aliases\' Default names no model');
  assert.deepEqual(SP.unsetName([], 'claude/default', names), { name: 'Model', unknown: true }, 'nor does an empty list');
  assert.deepEqual(SP.unsetName(ALIASES, 'claude/sonnet', names), { name: 'Sonnet', unknown: false }, 'a model the settings name keeps its row\'s name');
  assert.deepEqual(SP.unsetName([{ id: 'claude/default', name: 'Default', resolvedModel: 'claude-stand-in-1' }], 'claude/default', names), { name: 'Default', unknown: false },
    'a Default the program resolved to a model of no known family keeps its row\'s name, as the button names it once it runs');
  assert.equal(SP.unsetName(ALIASES, '', names), null, 'without a pick the page keeps its own words');
  assert.deepEqual(SP.unsetName(ALIASES, 'claude/global.anthropic.claude-opus-5-5[1m]', names), { name: 'Opus 5.5 (1M)', unknown: false },
    'a model the settings name that the list has no row of by its id, as the button names it once it runs');
  assert.deepEqual(SP.unsetName(ALIASES, 'claude/made-up-model', names), { name: 'Model', unknown: false }, 'one whose id names no Claude model, as the panel\'s button names it');
  assert.equal(SP.unsetName(ALIASES, 'claude/made-up-model', { ...names, unlisted: () => '' }), null, 'unsetName returns null when the page has no name for an unlisted model');
});

test('the mode button\'s word while the mode is pending sits in a disabled option at the head of the select, selected', () => {
  const made = [];
  const doc = { createElement: (tag) => { const o = { tag }; made.push(o); return o; } };
  const sel = { children: [{ value: 'default' }, { value: 'auto' }], value: 'default',
    get firstChild() { return this.children[0]; }, insertBefore(o, ref) { this.children.splice(this.children.indexOf(ref), 0, o); } };
  const o = SP.placeholder(sel, doc);
  assert.equal(made.length, 1);
  assert.deepEqual([o.tag, o.value, o.textContent, o.disabled, o.hidden, o.className], ['option', '', 'Mode', true, true, 'mode-pending']);
  assert.deepEqual([sel.children[0], sel.value], [o, ''], 'first, and the select shows it');
  assert.equal(SP.PENDING_TIP, 'The mode shows when Claude Code is ready', 'the panel\'s tooltip for the button then');
});

test('the sheet draws the buttons as the panel\'s new look does while the mode is pending', () => {
  const P = 'body[data-agent="Claude Code"]';
  assert.equal(of(`${P} #tools .model-pill #model .model-name[data-model-unknown]`).color, 'var(--cc-quiet)', 'an unknown model in the quiet ink');
  assert.equal(of(`${P} .mode-pick[data-pending] > .mode-icon`).visibility, 'hidden', 'Manual\'s icon hidden, its room kept');
  assert.equal(of(`${P} .mode-pick[data-pending] > select`).translate, '-8px', 'the word moved back by half the 16px icon');
  const quiet = `${P}:not(.vscode-high-contrast) #tools .mode-pick[data-pending][aria-expanded="false"]:not(:hover):not(:focus-within)`;
  assert.equal(of(quiet).color, 'var(--cc-quiet)', 'the word in the quiet text colour at rest, except in a high contrast theme');
  /* claude-mode-pill.css sets the button's text colour with a selector that includes #tools. */
  const ink = 'body[data-look="panel"] #tools .send-group .mode-pick';
  assert.equal(css.of(css.rulesOf(read('media', 'claude-mode-pill.css')), ink).color, 'var(--cc-primary)', 'otherwise the mode button has the text colour');
  assert.ok(css.compare(css.specificity(quiet), css.specificity(ink)) > 0, 'and the quiet colour\'s selector outranks it while the mode is pending');
  assert.equal(of(`${P} .mode-pick[data-pending]`).animation, 'cl-wait-for-mode 0s step-end 3s backwards', 'not shown for its first 3 seconds');
  assert.match(read('media', 'claude-start-pills.css'), /@keyframes cl-wait-for-mode \{\s*0% \{ visibility: hidden; \}\s*\}/, 'hidden while the animation waits');
});

test('the page loads the files in place, and chat.js wires them in', () => {
  assert.ok(at('claude-start-pills.css') > at('claude-model-pill.css') && at('claude-start-pills.css') > at('chat.css') && at('claude-start-pills.css') > at('claude-look.css'),
    'the sheet after those whose rules for the buttons it replaces');
  assert.ok(at('claude-start-pills.js') > -1 && at('claude-start-pills.js') < at('chat.js'), 'the script before chat.js, which reads it');
  assert.ok(pageFiles.SCRIPTS.some((s) => s[1] === 'claude-start-pills.js'));
  assert.match(PAGE, /const SP = AGENT === 'Claude Code' && window\.ClaudeStartPills \? window\.ClaudeStartPills : null;/, 'a Claude Code page only');
  assert.match(PAGE, /SP\.unsetName\(models\.list, models\.selection \|\| 'claude\/default', \{ pill: MN\.pillName, listed: \(m\) => m\.name, unlisted: \(id\) => MN\.fromId\(id, SP\.UNKNOWN\) \}\)/,
    'the model button names the pick, Default while the page has none, before a model runs');
  assert.match(PAGE, /const effort = loading \|\| \(unset && unset\.unknown\) \? null : modelWordsHeld\(effortNow\(\), name, unknown\);/, 'no effort after an unknown model');
  assert.match(PAGE, /if \(opt && opt\.pending === true\) \{[\s\S]{0,200}?const held = SP\.heldEffort\(kept, name\);\n\s*if \(held === null\) return effort;\n\s*return held && effort \? \{ \.\.\.effort, name: held \} : null;/,
    'while the effort is pending the button takes the effort kept for its model');
  assert.match(PAGE, /const words = SP\.keptWords\(name, effort \? effort\.name : ''\);[\s\S]{0,200}?window\.localStorage\.setItem\(SP\.WORDS_KEY, words\);/,
    'and keeps its words once a program has said');
  assert.match(PAGE, /const unknown = !loading && \(\(unset && unset\.unknown\) \|\| \(!!pill && !pill\.name\)\);/, 'an unknown model, also on an empty list');
  assert.match(PAGE, /if \(unknown\) modelSel\.firstChild\.dataset\.modelUnknown = '';/, 'the unknown model marked for the sheet');
  assert.match(PAGE, /if \(id === 'mode' && SP && o\.pending === true\) \{ SP\.placeholder\(sel, document\);/, 'a pending mode shows the placeholder');
  assert.match(PAGE, /modePick\.toggleAttribute\('data-pending', pending\);/, 'the mode button marked while pending');
  assert.match(PAGE, /const drawn = pending \? 'default' : value;/, 'with Manual\'s icon, as the panel keeps it');
});

test('while no program has said the effort, the model button keeps the effort it last showed for that model, as the panel keeps its pill\'s words', () => {
  const kept = SP.keptWords('Opus 5.5', 'High');
  assert.equal(SP.heldEffort(kept, 'Opus 5.5'), 'High', 'the same model: its effort as last shown');
  assert.equal(SP.heldEffort(SP.keptWords('Default', ''), 'Default'), '', 'a model last shown with no effort: none');
  assert.equal(SP.heldEffort(kept, 'Sonnet 5.5'), null, 'another model: the option\'s own effort');
  for (const bad of [null, '', 'not json', '["Opus 5.5"]', '[1, "High"]', '["", "High"]', '{}']) {
    assert.equal(SP.heldEffort(bad, 'Opus 5.5'), null, `nothing usable kept (${bad})`);
  }
  assert.equal(SP.WORDS_KEY, 'agentTower.claude.modelWords');
});

test('the engine says when the mode is pending', () => {
  const conv = fs.readFileSync(path.join(ROOT, '..', 'src', 'engines', 'claude', 'conversation.js'), 'utf8');
  assert.match(conv, /\.\.\.\(named && !modeHeld \? \{\} : \{ pending: true \}\)/);
  const index = fs.readFileSync(path.join(ROOT, '..', 'src', 'engines', 'claude', 'index.js'), 'utf8');
  assert.match(index, /hold\(true\);/);
  assert.match(index, /decide\(\)\.finally\(\(\) => \{ c\.start = start; hold\(false\); \}\)/);
});
