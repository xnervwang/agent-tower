// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's questions, which chat.js asks on the card the other agents' pages ask theirs on, the Claude
 * Code panel's new look (media/codex-timeline.js adds Codex's own keys), the line that counts down to the answer Codex
 * gives by itself; Implement this plan? as that panel's request about a plan; a proposed plan as a row of the turn that
 * opens it rendered.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn, findAll, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const itemsOf = (events, at = 1000) => vm.reduceAll(events, codex(), at).items;

/* Codex's request_user_input as the engine sends it (src/engines/codex/native.js userInputFormOf): each question a
   choice with a box of one's own, or words alone. */
const SCHEMA = { type: 'object', required: ['color', 'size', 'why'], properties: {
  color: { type: 'string', title: 'Colour', description: 'Which colour should the chart use?', oneOf: [{ const: 'Red', title: 'Red' }, { const: 'Blue (Recommended)', title: 'Blue (Recommended)' }] },
  color_custom: { type: 'string', title: 'Colour', description: 'No, and tell Codex what to do differently' },
  size: { type: 'string', title: 'Size', description: 'How big?', oneOf: [{ const: 'Small', title: 'Small' }, { const: 'Large', title: 'Large' }] },
  why: { type: 'string', title: 'Why', description: 'Why this chart?' } } };
const asked = (more = [], ev = {}) => itemsOf([{ type: 'userMessage', text: 'Draw.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 },
  { type: 'question', requestId: 'q1', schema: SCHEMA, message: 'Questions', at: 1000, ...ev }, ...more]).find((it) => it.kind === 'question');

/* chat.js's card of a question (questionForm): a fieldset for each field, its legend, its options and boxes. */
function card(item) {
  const log = el('div', 'log');
  log.root = true;
  const entry = { el: el('div', 'question'), heading: el('div', 'perm-title', 'Question'), form: el('form', 'q-form'), actions: el('div', 'perm-actions'),
    submit: el('button', 'primary q-submit', 'Submit'), cancel: el('button', 'q-cancel', 'Cancel'), inputs: [] };
  const name = (k) => `${item.requestId}:${k}`;
  for (const f of item.fields) {
    const box = el('fieldset', 'q-field');
    box.append(el('legend', null, f.title), el('div', 'q-desc', f.description));
    if (f.type === 'choice') {
      for (const o of f.options) {
        const label = el('label', 'q-option');
        const i = el('input');
        i.type = 'radio';
        i.name = name(f.key);
        i.value = o.value;
        label.append(i, el('span', null, o.label));
        box.append(label);
        entry.inputs.push(i);
      }
      if (f.otherKey) { const o = el('input', 'q-other'); o.type = 'text'; o.name = name(f.otherKey); o.placeholder = f.otherLabel; box.append(o); entry.inputs.push(o); }
    } else { const i = el('input', 'q-text'); i.type = 'text'; i.name = name(f.key); box.append(i); entry.inputs.push(i); }
    entry.form.append(box);
  }
  entry.values = () => {
    const out = {};
    for (const f of item.fields) {
      const own = entry.inputs.filter((i) => i.name === name(f.key));
      out[f.key] = f.type === 'choice' ? (own.find((i) => i.checked) || {}).value || '' : (own[0] || {}).value || '';
      if (f.otherKey) out[f.otherKey] = (entry.inputs.find((i) => i.name === name(f.otherKey)) || {}).value || '';
    }
    return out;
  };
  entry.actions.append(entry.submit, entry.cancel);
  entry.el.append(entry.heading, entry.form, entry.actions);
  log.append(entry.el);
  entry.item = item;
  return { log, entry };
}
const page = (entries, more = {}) => CT.create({ el, icon, entries: () => entries, head: () => null, now: () => 0, ...more });
const visible = (entry) => findAll(entry.form, /\bq-field\b/).filter((b) => !b.classList.contains('cx-q-off')).map((b) => findIn(b, /q-desc/).textContent);

test("a question Codex asks is asked on Claude Code's card, its question over its numbered answers, and Codex's own page's card stands nowhere over it", () => {
  assert.match(PAGE, /if \(AGENT === 'Claude Code' \|\| \(AGENT === 'Codex' && !cxOwn\)\) ccAskCard\(entry\);/, "Codex's card is Claude Code's");
  assert.match(PAGE, /const askedWords = \(f\) => \(AGENT === 'Codex' \? \{ question: f\.description \|\| f\.title \|\| '', header: f\.description \? f\.title \|\| '' : '' \}/,
    "Codex's engine gives the question as a field's description and its header as the title");
  const item = asked();
  assert.deepEqual(item.fields.map((f) => [f.title, f.description]), [['Colour', 'Which colour should the chart use?'], ['Size', 'How big?'], ['Why', 'Why this chart?']]);
  const { entry } = card(item);
  const pg = page([entry]);
  pg.paintRequest(entry, item);
  assert.deepEqual([entry.cxAsk, entry.el.classList.contains('cx-asking'), entry.submit.hidden, entry.cancel.hidden], [true, true, false, false], "marked open, chat.js's own buttons left as they are");
  for (const gone of ['cx-q-head', 'cx-q-act', 'cx-q-rec', 'cx-asking-line', 'cx-asked-row']) assert.equal(findIn(entry.el.parent, new RegExp(`\\b${gone}\\b`)), undefined, gone);
  assert.deepEqual(visible(entry), ['Which colour should the chart use?', 'How big?', 'Why this chart?'], 'chat.js pages them, not this page');
  item.decision = 'answered';
  pg.paintRequest(entry, item);
  assert.equal(entry.el.classList.contains('cx-asking'), false, 'answered, its row is chat.js\'s answered Question row');
});

test("a question Codex answers by itself says how long is left on a line of its own, and Esc on it presses the card's ×, as on Codex's page", () => {
  const A = require('../../media/asks.js');
  const auto = asked([], { blocking: false, autoResolveMs: 90000 });
  assert.deepEqual([auto.blocking, auto.autoResolveMs, auto.at], [false, 90000, 1000]);
  assert.equal(A.selfAnswerLine(auto, 31000, 'Codex'), 'Codex answers this itself in 60s if you do not.');
  assert.equal(A.selfAnswerLine(asked(), 31000, 'Codex'), '', 'one that waits for the user has none');
  assert.doesNotMatch(CSS, /\.cx-asking \.q-self/, 'the line shows on the card');
  assert.match(SRC, /if \(entry\.cxAsk\) \{\n[\s\S]*?const close = childOf\(entry\.el, 'q-card-close'\);\n\s*if \(close && !close\.disabled\) \{ e\.preventDefault\(\); close\.click\(\); \}/, "Esc presses the card's ×, which cancels it");
});

test("Implement this plan? is asked as the Claude Code panel asks about a plan: Yes, implement this plan first, a box to say what to do instead; the × and Esc leave plan mode", () => {
  const box = el('div', 'implement-ask');
  const q = el('div', 'implement-q');
  const yesOld = el('button', 'implement-yes');
  const noOld = el('button', 'implement-no');
  let yes = 0;
  let no = 0;
  yesOld.addEventListener('click', () => { yes += 1; });
  noOld.addEventListener('click', () => { no += 1; });
  box.append(q, yesOld, noOld);
  const plan = el('button', 'on');
  let toggled = 0;
  plan.addEventListener('click', () => { toggled += 1; plan.classList.toggle('on'); });
  const input = el('textarea');
  let typed = null;
  input.dispatchEvent = () => { typed = input.value; return true; };
  const form = el('form');
  let submitted = 0;
  form.requestSubmit = () => { submitted += 1; };
  const saved = global.document;
  global.document = fakeDocument({ implementAsk: box, planToggle: plan, input, composer: form });
  try {
    page([]);
    assert.equal(findIn(box, /\bcx-impl-q\b/).textContent, 'Implement this plan?');
    const first = findIn(box, /\bcx-impl-yes\b/);
    assert.deepEqual([first.textContent, first.dataset.key], ['Yes, implement this plan', '1'], 'the first answer, numbered 1');
    const row = findIn(box, /\bcx-impl-no\b/);
    assert.deepEqual([row.classList.contains('perm-deny-row'), findIn(row, /\bperm-key\b/).textContent], [true, '2'], 'the second the box, numbered 2, as the other agents\' requests have it');
    assert.equal(findIn(box, /\bcx-impl-skip\b/), undefined, 'no button of its own beside it');
    fire(first, 'click');
    assert.equal(yes, 1);
    const words = findIn(box, /\bcx-impl-words\b/);
    words.value = 'Do it smaller';
    fire(words, 'keydown', { key: 'Enter', preventDefault() {} });
    assert.deepEqual([no, typed, submitted, toggled], [1, 'Do it smaller', 1, 0], 'Enter sends the words and stays in plan mode');
    fire(words, 'keydown', { key: 'Enter', preventDefault() {} });
    assert.deepEqual([no, submitted, toggled], [2, 1, 0], 'Enter in the empty box dismisses it and stays in plan mode');
    fire(findIn(box, /\bcx-impl-close\b/), 'click');
    assert.deepEqual([no, toggled, plan.classList.contains('on')], [3, 1, false], 'the × leaves plan mode as well');
    plan.classList.add('on');
    fire(findIn(box, /\bcx-impl\b/), 'keydown', { key: 'Escape', preventDefault() {}, stopPropagation() {} });
    assert.deepEqual([no, toggled], [4, 2], 'as Esc does, anywhere on the card');
  } finally { global.document = saved; }
  assert.match(CSS, /\.cx-impl-q \{\n  font-size: 1\.15em;\n  font-weight: 600;/, 'the question in bold');
});

test("a proposed plan is a row of the turn whose title opens the plan rendered in a tab of its own, as the Claude Code panel opens a plan to review", async () => {
  const H = require('../../src/host/codex-timeline');
  const ran = [];
  const shown = [];
  const fake = { workspace: { openTextDocument: async (o) => ({ ...o, uri: 'untitled:1' }) }, window: { showTextDocument: async (doc) => { shown.push(doc.uri); } },
    commands: { executeCommand: async (...a) => { ran.push(a); } } };
  assert.equal(await H.showPlan(fake, '# Plan\n1. Do it'), true);
  assert.deepEqual([ran, shown], [[['markdown.showPreview', 'untitled:1']], []], 'its Markdown preview');
  const failing = { ...fake, commands: { executeCommand: async () => { throw new Error('no preview'); } } };
  assert.equal(await H.showPlan(failing, '# Plan'), true);
  assert.deepEqual(shown, ['untitled:1'], 'the document itself where there is no preview');
  assert.equal(await H.openPlan(fake, '# Plan'), true);
  assert.deepEqual([ran.length, shown.length], [1, 2], "openPlan, which the other pages' plans open with, opens the document as it is");
  /* The page asks for it by a message of its own, which the Codex page's host part takes. */
  const part = { onMessage: () => false };
  const vs = { ...fake, workspace: { ...fake.workspace, onDidChangeConfiguration: () => ({ dispose() {} }), getConfiguration: () => ({ get: () => undefined }) } };
  H.detailPage(part, { vscode: vs, post: () => {} });
  assert.equal(part.onMessage({ type: 'cxShowPlan', text: '# Plan' }), true);
  await new Promise((r) => setImmediate(r));
  assert.equal(ran.length, 2, 'shown rendered');
  /* The page's row of a proposed plan asks for it by that message: chat.js createPlanRow. */
  assert.match(PAGE, /if \(style === 'plan' && AGENT === 'Codex'\) \{ createPlanRow\(entry\); return; \}/, 'a plan Codex proposes is a row of the turn');
  assert.match(PAGE, /entry\.name = el\('span', 'tool-name', 'Codex\\u2019s plan'\);/);
  assert.match(PAGE, /if \(entry\.item && entry\.item\.text\) api\.postMessage\(\{ type: 'cxShowPlan', text: entry\.item\.text \}\);/, 'its title opens the plan rendered');
  assert.match(PAGE, /const \{ title, whole \} = P\.planRowTitle\(item\.text \|\| ''\);\n\s*put\(entry\.summary, title\);/, "the plan's title, as Claude Code's plan row names its plan");
});
