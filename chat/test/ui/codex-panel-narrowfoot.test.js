// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the message box of a Codex page that is a little narrower than a split editor, with plan mode on, IDE
 * context on and the sub-agent filter shown (media/codex-chrome.css over media/chat.css): the information, Focus view
 * and sound buttons and the context ring move to a line under the row when it cannot fit every part whole
 * (codex-panel-cx101bar.test.js). Then Plan and IDE context hide their words first, as Codex's composer footer does
 * for its lesser controls, which get only the room left in the row: Plan shows its icon alone where the row is no
 * wider than 440px, the width at which Codex's footer hides its Plan label, and IDE context where the row is no wider
 * than 325px; narrower still the sub-agent filter's words are cut short. The row's minimum width, worked out from the
 * rules' own figures, then fits the narrowest message box that keeps the model's name in the row, and so does the line
 * under it, so the send button stays in the box and the page does not scroll sideways. The window step cx-tl-plan
 * measures the same row on a page 460px wide.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = chatText.style();
const CHROME = read('media', 'codex-chrome.css');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The body of the at-rule that starts with `head` (such as "@container tools (max-width: 440px)"), or null. */
function atRule(css, head) {
  const i = css.indexOf(`\n${head} {\n`);
  if (i < 0) return null;
  const end = css.indexOf('\n}\n', i);
  return css.slice(i + head.length + 4, end < 0 ? css.length : end + 1);
}
/* The declarations of every rule whose selector list is `sel`, at the top level of `css` or indented inside an
   at-rule's body, one after the other in source order, or null when there is none. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` among the declarations `body`, the last one where it is declared again, or null. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
/* A length in px; a shorthand's `nth` part (from 0). */
const px = (v, nth = 0) => { const parts = String(v || '').split(/\s+/); const m = /^(-?\d+(?:\.\d+)?)px$/.exec(parts[nth] || ''); return m ? Number(m[1]) : NaN; };

const SWITCHES = 'body.cx-chrome #tools #planToggle, body.cx-chrome #tools #ideCtx';
const WORDS = 'body.cx-chrome #tools #planToggle > span:not(.codicon), body.cx-chrome #tools #ideCtx > span:not(.codicon)';

test('Plan and IDE context keep their icons and take for their words only the room the row has left, up to their own width', () => {
  const box = rule(CHROME, SWITCHES);
  assert.ok(box, 'a rule for the two switches on a Codex page');
  /* Their icon alone: the pill's padding on both sides and the switch's 12px icon. */
  const pad = px(value(rule(CSS, '.pill'), 'padding'), 1);
  const ico = px(value(rule(CSS, '#tools .turn-toggle .codicon'), 'font-size'));
  assert.equal(2 * pad + ico, 28, "the pills' padding and the switches' icon");
  assert.equal(value(box, 'box-sizing'), 'border-box');
  assert.equal(value(box, 'flex'), `100 1 ${2 * pad + ico}px`, 'from their icon alone, taking nearly all the room left');
  assert.equal(value(box, 'min-width'), `${2 * pad + ico}px`, 'never narrower than their icon');
  assert.equal(value(box, 'max-width'), 'max-content', 'never wider than their words');
  assert.equal(value(rule(CHROME, 'body.cx-chrome #tools #planToggle > .codicon, body.cx-chrome #tools #ideCtx > .codicon'), 'flex'), 'none', 'the icon does not shrink');
  const words = rule(CHROME, WORDS);
  assert.ok(words, 'a rule for their words');
  assert.deepEqual(['min-width', 'overflow', 'text-overflow', 'white-space'].map((p) => value(words, p)), ['0', 'hidden', 'ellipsis', 'nowrap'],
    'the words shrink to nothing, cut short with an ellipsis on the way');
});

test("Plan shows its icon alone where the row is no wider than 440px, where Codex's footer hides its Plan label, and IDE context at 325px", () => {
  const narrow = atRule(CHROME, '@container tools (max-width: 440px)');
  assert.ok(narrow, 'a rule for a row no wider than 440px');
  assert.equal(value(rule(narrow, 'body.cx-chrome #tools #planToggle > span:not(.codicon)'), 'display'), 'none');
  const narrower = atRule(CHROME, '@container tools (max-width: 325px)');
  assert.ok(narrower, 'a rule for a row no wider than 325px');
  assert.equal(value(rule(narrower, 'body.cx-chrome #tools #ideCtx > span:not(.codicon)'), 'display'), 'none');
  assert.ok(!/\n\s*body\.cx-chrome #tools #(?:planToggle|ideCtx)[^{]*\{[^}]*display:\s*none/.test(CHROME.replace(narrow, '').replace(narrower, '')),
    'and only there: wider, their words take the room left');
});

test("narrower still, the sub-agent filter's words are cut short, and only there", () => {
  const narrower = atRule(CHROME, '@container tools (max-width: 400px)');
  assert.ok(narrower, 'a rule for a row no wider than 400px');
  const sub = rule(narrower, 'body.cx-chrome #tools #subBtn');
  assert.ok(sub, 'for the sub-agent filter');
  assert.deepEqual(['box-sizing', 'flex-shrink', 'min-width'].map((p) => value(sub, p)), ['border-box', '1', '32px']);
  assert.ok(!/(^|\n)body\.cx-chrome #tools #subBtn \{/.test(CHROME), 'wider, it keeps its words as on the other pages');
});

test('the minimum width of the row with plan mode, IDE context and the sub-agent filter, and of the line under it, fits the narrowest message box that keeps the model\'s name in the row', (t) => {
  /* The narrowest message box whose row keeps the model's name on it: one wider than where the model's name takes a
     line of its own on every page. */
  assert.ok(atRule(CSS, '@container composer (max-width: 400px) or style(--fit-lines: 1)'), "the box where the model's name takes a line of its own");
  const tools = rule(CSS, '#tools');
  const room = 401 - 2 * px(value(tools, 'padding'), 1);
  const gap = px(value(tools, 'gap'));
  const button = px(value(rule(CSS, '.tool-btn'), 'width'));
  const margin = 2 * px(value(rule(CSS, '.pill'), 'margin'), 1);
  const modelPad = 2 * px(value(rule(CSS, '.model-pill'), 'padding'), 1);
  const model = px(value(rule(CSS, 'body[data-agent] #tools .model-pill'), 'min-width')) + modelPad + margin;
  const send = px(value(rule(atRule(CHROME, '@container composer (min-width: 401px)'), 'body.cx-chrome #tools .send-group'), 'min-width'));
  /* At its narrowest a switch is its icon alone, once its words are hidden (data-cx-icons); a switch with no rule for
     that keeps its words, and no rule bounds their width. */
  const givenUp = value(rule(CHROME, 'body.cx-chrome #tools[data-cx-icons~="ide"] #ideCtx > span:not(.codicon),\nbody.cx-chrome #tools[data-cx-icons~="plan"] #planToggle > span:not(.codicon),\nbody.cx-chrome #tools[data-cx-icons~="mode"] .cx-mode .cx-mode-words'), 'display') === 'none';
  const sw = givenUp ? px(value(rule(CHROME, SWITCHES), 'min-width')) + margin : Infinity;
  /* With the line under the row (data-cx-line), the model's name starts from its minimum width. */
  const lineModel = value(rule(CHROME, 'body.cx-chrome #tools[data-cx-line] .model-pill'), 'flex');
  const narrower = atRule(CHROME, '@container tools (max-width: 400px)');
  const subRule = narrower ? rule(narrower, 'body.cx-chrome #tools #subBtn') : null;
  const sub = subRule && value(subRule, 'flex-shrink') === '1' && value(subRule, 'box-sizing') === 'border-box' ? px(value(subRule, 'min-width')) + margin : Infinity;
  /* The parts as the window step's page has them: +, /, the model, Plan, IDE context, the spacer, the sub-agent
     filter, and the approval mode with the send button in the row; the information, Focus view and sound buttons and
     the context ring on the line under it. */
  const parts = { attach: button, slash: button, model, plan: sw, ide: sw, spacer: 0, filter: sub, send };
  const under = { info: button, focus: button, sound: button, ring: button };
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0) + gap * (Object.keys(o).length - 1);
  const least = sum(parts), line = sum(under);
  const shown = JSON.stringify(parts, (k, v) => (v === Infinity ? 'no bound' : v));
  t.diagnostic(`least ${least}px of ${room}px: ${shown}, gaps of ${gap}px; the line under it ${line}px`);
  assert.ok(Object.values(parts).every((w) => !Number.isNaN(w)), `every figure read from the rules: ${shown}`);
  assert.equal(String(lineModel).split(/\s+/)[2], `${px(value(rule(CSS, 'body[data-agent] #tools .model-pill'), 'min-width'))}px`, 'the model\'s name starts from its minimum width there');
  assert.ok(least <= room, `the row needs at least ${least}px of the ${room}px it has: ${shown}`);
  assert.ok(line <= room, `the line under it ${line}px of the ${room}px`);
});
