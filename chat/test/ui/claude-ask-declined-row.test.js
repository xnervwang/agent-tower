// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code question cancelled, or left without an answer by a stopped turn, as the Claude Code panel's new look
 * draws its row (media/chat.js marks it `q-declined`, its look in media/claude-row-look.css): Declined at the row's end
 * as a pill, in place of the line under its title; its dot a quiet ring; its box framed with the edge and filled with the
 * fill of a call's box, 8px by 10px inside that edge; only the questions in it, without Show all options. A Codex page
 * keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');

/* The declarations of the rule whose selector list is `selector`, '' when there is none. */
function rule(selector) {
  const at = SHEET.indexOf(`${selector} {`);
  if (at < 0) return '';
  return SHEET.slice(at + selector.length + 2, SHEET.indexOf('}', at));
}

test('a declined question is marked on a Claude Code page in the new look only, and says Declined', () => {
  assert.match(PAGE, /const declinedOf = hook\('askDeclined'\);\n\s*const declined = !!declinedOf && declinedOf\(NEW_LOOK, decided, item\);/);
  assert.match(PAGE, /function askDeclined\(newLook, decided, item\) \{\n\s*return newLook && decided && item\.decision !== 'answered';/);
  assert.equal(pageHook({ AGENT: 'OpenCode' })('askDeclined'), null, 'a Claude Code page\'s hook, not an OpenCode page\'s');
  assert.match(PAGE, /entry\.el\.classList\.toggle\('q-declined', declined\);/);
  assert.match(PAGE, /put\(entry\.askWords, declined \? 'Declined' : 'Answered'\)/);
});

test('its title folds its box as an answered one does', () => {
  assert.match(PAGE, /contains\('decision-answered'\) && !entry\.el\.classList\.contains\('q-declined'\)\) return;/);
});

test('no line under its title, and no Show all options in its box', () => {
  const sel = 'body[data-look="panel"] .question.settled.q-declined > .perm-result,\nbody[data-look="panel"] .question.settled.q-declined .q-box > .q-show-all';
  assert.match(rule(sel), /display: none;/);
});

test('Declined is a pill: the reading ink on 17% of itself, 15% of the strong ink in a light theme, the contrast border in a high contrast one', () => {
  const pill = rule('body[data-look="panel"] .question.settled.q-declined .q-state > span:first-child');
  assert.match(pill, /--cc-outcome-share: 17%;/);
  assert.match(pill, /background: color-mix\(in srgb, var\(--cc-outcome-ink\) var\(--cc-outcome-share\), transparent\);/);
  assert.match(pill, /border-radius: 1em;/);
  assert.match(pill, /font-weight: 500;/);
  assert.match(rule('body[data-look="panel"].vscode-light .question.settled.q-declined .q-state > span:first-child'), /--cc-outcome-share: 15%;/);
  assert.match(rule('body[data-look="panel"].vscode-high-contrast .question.settled.q-declined .q-state > span:first-child'), /outline-color: var\(--vscode-contrastBorder\);/);
  assert.match(rule('body[data-look="panel"] .question.settled.q-declined .q-state'), /margin-left: auto;/);
});

test('its dot is the quiet ring, not the red of a failure', () => {
  const dot = rule('body[data-look="panel"] .question.tl.settled.q-declined::before');
  assert.match(dot, /border: 1\.5px solid var\(--cc-quiet, var\(--at-ink-quiet\)\);/);
  assert.match(dot, /background: transparent;/);
});

test('its box has the edge and the fill of a call\'s box, the fill not in a high contrast theme', () => {
  const box = rule('body[data-look="panel"] .question.settled.q-declined .q-box');
  assert.match(box, /padding: 8px 10px;/);
  assert.match(box, /border: 1px solid var\(--cc-well-border\);/);
  assert.match(rule('body[data-look="panel"]:not(.vscode-high-contrast) .question.settled.q-declined .q-box'), /background: var\(--cc-well\);/);
  assert.match(rule('body[data-look="panel"] .question.settled.q-declined .q-box legend'), /padding-bottom: 0;/);
});

test('no rule of it reaches a Codex page', () => {
  for (const line of SHEET.split('\n').filter((l) => l.includes('q-declined') && /\{\s*$|,\s*$/.test(l))) {
    assert.ok(line.startsWith('body[data-look="panel"]'), line);
  }
});

test('in a high contrast theme the active header among several keeps its 2px underline in its own text colour, with a 1px line just inside it', () => {
  const sel = 'body.vscode-high-contrast[data-look="panel"] .question.cc-ask.cc-tabs .q-tabs:has(.q-tab + .q-tab) .q-tab.active {';
  const at = LOOK.indexOf(sel);
  assert.ok(at >= 0);
  const body = LOOK.slice(at + sel.length, LOOK.indexOf('}', at));
  assert.match(body, /border-bottom-color: currentColor;/);
  assert.match(body, /box-shadow: inset 0 -1px currentColor;/);
  assert.doesNotMatch(body, /border-bottom: 3px/);
});

test('the question card\'s headers are at 0.9 of the chat\'s text where their row is under 283px wide', () => {
  const at = LOOK.indexOf('@container (width < 283px) {');
  assert.ok(at >= 0);
  const body = LOOK.slice(at, LOOK.indexOf('}\n}', at));
  assert.match(body, /body\[data-look="panel"\] \.question\.cc-ask\.cc-tabs \.q-card-head \.q-tab \{\n    font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* \.9\);/);
  const CHAT = chatText.style();
  assert.match(CHAT, /\.question\.cc-ask\.cc-tabs \.q-card-head \{\n  container-type: inline-size;/, 'the row of the headers is the container the query measures');
});

/* media/chat.js's paintAskState(), taken out of the page and run on a stand-in row. */
function askStateOf(declined, shut, fields) {
  const at = PAGE.indexOf('  function paintAskState(entry) {');
  assert.ok(at >= 0, 'chat.js has paintAskState');
  let depth = 0, end = PAGE.indexOf('{', at);
  for (let i = end; i < PAGE.length; i++) {
    if (PAGE[i] === '{') depth++;
    else if (PAGE[i] === '}' && --depth === 0) { end = i + 1; break; }
  }
  const paint = new Function(`${PAGE.slice(at, end)}; return paintAskState;`)();
  const attrs = { title: 'Fold the answer' };
  const button = {
    setAttribute: (k, v) => { attrs[k] = String(v); }, removeAttribute: (k) => { delete attrs[k]; },
    set title(v) { attrs.title = v; }, get title() { return attrs.title; },
  };
  const entry = { askState: button, askShut: shut, item: { fields }, el: { classList: { contains: (c) => c === 'q-declined' && declined } } };
  paint(entry);
  return attrs;
}

test('its button says whether its box is open, as the panel\'s does: folded until pressed, labelled with the number of questions', () => {
  const two = [{ question: 'a' }, { question: 'b' }];
  assert.deepEqual(askStateOf(true, false, two), { 'aria-expanded': 'false', 'aria-label': 'Declined \u00b7 2 questions' }, 'a declined row starts folded, with no tooltip');
  assert.equal(askStateOf(true, true, two)['aria-expanded'], 'true', 'once opened (q-shut on a declined row), aria-expanded is true');
  assert.equal(askStateOf(true, false, [{ question: 'a' }])['aria-label'], 'Declined \u00b7 1 question');
  assert.deepEqual(askStateOf(false, false, two), { 'aria-expanded': 'true', title: 'Fold the answer' }, 'an answered row starts open');
  assert.deepEqual(askStateOf(false, true, two), { 'aria-expanded': 'false', title: 'Show the answer' });
});
