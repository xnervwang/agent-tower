// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's questions as Codex's own page draws them (media/codex-timeline.js): one question at a time,
 * its one button, an option that answers on its own, the seconds left and the ×, Recommended and Type here, the line
 * in the log while it waits; Implement this plan?'s button and its dismissal; a proposed plan's Open and its fold.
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

test("a question Codex asks is shown one at a time, with 1 of 3 and its arrows, and one button that says Skip, Next or Submit, as Codex's page shows it", (t) => {
  assert.deepEqual([CT.questionAction({ answered: false, last: false }), CT.questionAction({ answered: true, last: false }), CT.questionAction({ answered: true, last: true })], ['Skip', 'Next', 'Submit']);
  const item = asked();
  const { entry } = card(item);
  const posted = [];
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const pg = page([entry], { api: { postMessage: (m) => posted.push(m) } });
    pg.paintRequest(entry, item);
    assert.deepEqual(visible(entry), ['Which colour should the chart use?'], 'the first question alone');
    const head = findIn(entry.el, /\bcx-q-head\b/);
    assert.deepEqual([findIn(head, /cx-q-title/).textContent, findIn(head, /cx-q-of/).textContent], ['Which colour should the chart use?', '1 of 3'], 'its words at the top, 1 of 3 at the right');
    assert.deepEqual(findAll(head, /\bcx-q-page\b/).map((b) => b.getAttribute('aria-label')), ['Previous question', 'Next question']);
    const act = findIn(entry.actions, /\bcx-q-act\b/);
    assert.deepEqual([act.textContent, act.classList.contains('secondary'), entry.submit.hidden, entry.cancel.hidden], ['Skip', true, true, true], "Skip, in an outline, in the place of chat.js's two");
    assert.equal(findAll(entry.actions, /\bcx-key\b/).length, 0, 'no Esc on it');
    /* Words typed in its own box: Next. */
    const other = entry.inputs.find((i) => i.classList.contains('q-other'));
    other.value = 'Green';
    fire(entry.form, 'input');
    assert.deepEqual([act.textContent, act.classList.contains('primary')], ['Next', true]);
    other.value = '';
    fire(entry.form, 'input');
    assert.equal(act.textContent, 'Skip');
    /* An option picked: 180 ms later the next question comes. */
    const red = entry.inputs.find((i) => i.value === 'Red');
    red.checked = true;
    fire(entry.form, 'change', { target: red });
    assert.equal(act.textContent, 'Skip', 'an option picked of one does not change the button');
    t.mock.timers.tick(179);
    assert.deepEqual(visible(entry), ['Which colour should the chart use?']);
    t.mock.timers.tick(1);
    assert.deepEqual(visible(entry), ['How big?'], 'then the next question');
    assert.equal(findIn(head, /cx-q-of/).textContent, '2 of 3');
    /* Skip on the second: it is emptied, the third comes. */
    fire(act, 'click');
    assert.deepEqual(visible(entry), ['Why this chart?']);
    const why = entry.inputs.find((i) => i.classList.contains('q-text'));
    why.value = 'For the report';
    fire(entry.form, 'input');
    assert.equal(act.textContent, 'Submit', 'on the last, Submit');
    fire(act, 'click');
    assert.deepEqual(posted.pop(), { type: 'question', requestId: 'q1', action: 'accept', values: { color: 'Red', color_custom: '', size: '', why: 'For the report' } }, 'the answers given');
  } finally { t.mock.timers.reset(); }
  /* Nothing answered at all: the answers go as nothing to send. */
  const two = asked();
  const second = card(two);
  const sent = [];
  const pg2 = page([second.entry], { api: { postMessage: (m) => sent.push(m) } });
  pg2.paintRequest(second.entry, two);
  for (let n = 0; n < 3; n++) fire(findIn(second.entry.actions, /\bcx-q-act\b/), 'click');
  assert.deepEqual(sent.filter((m) => m.type === 'question'), [{ type: 'question', requestId: 'q1', action: 'decline', values: {} }]);
  assert.match(CSS, /body\.cx-tl \.question\.cx-ask \.q-field\.cx-q-off,/);
});

test("a question's × and Esc dismiss it, with the seconds left beside the × once a minute or less is left of a question Codex answers by itself, as Codex's page has them", () => {
  const blocking = asked();
  assert.deepEqual(CT.countdownWords(blocking, 50000), { shown: false, seconds: 0, label: 'Dismiss' }, 'one that waits for the user has no countdown');
  const auto = asked([], { blocking: false, autoResolveMs: 90000 });
  assert.deepEqual([auto.blocking, auto.autoResolveMs, auto.at], [false, 90000, 1000]);
  assert.equal(CT.countdownWords(auto, 20000).shown, false, 'more than a minute left: not yet');
  assert.deepEqual(CT.countdownWords(auto, 40000), { shown: true, seconds: 51, label: 'Dismiss, 51 seconds remaining' });
  assert.deepEqual(CT.countdownWords(auto, 90000).label, 'Dismiss, 1 second remaining');
  const { entry } = card(auto);
  const posted = [];
  let now = 40000;
  const pg = page([entry], { now: () => now, api: { postMessage: (m) => posted.push(m) } });
  pg.paintRequest(entry, auto);
  const count = findIn(entry.el, /\bcx-q-count\b/);
  const close = findIn(entry.el, /\bcx-q-close\b/);
  assert.deepEqual([count.hidden, count.textContent, close.getAttribute('aria-label')], [false, '51s', 'Dismiss, 51 seconds remaining']);
  now = 41000;
  pg.tick();
  assert.equal(count.textContent, '50s', 'counting down each second');
  fire(close, 'click');
  assert.deepEqual(posted.pop(), { type: 'question', requestId: 'q1', action: 'cancel', values: {} }, 'the × dismisses it: a cancel, which the engine turns into what Codex takes');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /if \(k === 'Escape'\) \{ dismissQuestion\(entry\); return true; \}/, 'Esc as the ×');
});

test("an option whose words end with (Recommended) has a Recommended badge, and a question with only a box says Type here, as Codex's page writes them", () => {
  assert.deepEqual(CT.recommendedOption('Blue (Recommended)'), { text: 'Blue', badge: true });
  assert.deepEqual(CT.recommendedOption('Red'), { text: 'Red', badge: false });
  assert.equal(CT.TYPE_HERE, 'Type here');
  const item = asked();
  const { entry } = card(item);
  page([entry]).paintRequest(entry, item);
  const blue = entry.inputs.find((i) => i.value === 'Blue (Recommended)').parent;
  assert.deepEqual(blue.children.map((c) => [c.className, c.textContent]), [['', ''], ['', 'Blue'], ['cx-q-rec', 'Recommended']], 'the words without it, the badge after them');
  assert.equal(entry.inputs.find((i) => i.value === 'Blue (Recommended)').value, 'Blue (Recommended)', 'the answer sent is the option as Codex gave it');
  assert.equal(entry.inputs.find((i) => i.classList.contains('q-text')).placeholder, 'Type here');
  assert.match(CSS, /\.cx-q-rec \{\n  flex: none;/);
});

test("while a question waits the log says Asking questions where its row will be, and once answered Asked N questions, as Codex's page writes them", () => {
  assert.deepEqual([CT.askingWords(1), CT.askingWords(3)], ['Asking question', 'Asking questions']);
  const item = asked();
  const { log, entry } = card(item);
  const pg = page([entry]);
  pg.paintRequest(entry, item);
  const line = log.children[log.children.indexOf(entry.el) - 1];
  assert.ok(line && /\bcx-asking-line\b/.test(line.className), 'a line right over the question');
  const label = findIn(line, /cx-line-label/);
  assert.deepEqual([label.textContent, label.classList.contains('cx-shimmer')], ['Asking questions', true], 'shimmering');
  const answered = { ...item, decision: 'answered', action: 'accept', answer: { color: 'Red' } };
  entry.item = answered;
  pg.paintRequest(entry, answered);
  assert.equal(line.parent, null, 'gone once answered');
  assert.equal(findIn(findIn(entry.el, /\bcx-asked-row\b/), /cx-line-label/).textContent, 'Asked 3 questions');
});

test("Implement this plan?'s button says Submit once its box has words, which it sends; its × and Esc leave plan mode, Skip does not, as Codex's page answers", () => {
  assert.deepEqual([CT.implementAction(''), CT.implementAction('  '), CT.implementAction('Do it smaller')], ['Skip', 'Skip', 'Submit']);
  const box = el('div', 'implement-ask');
  const q = el('div', 'implement-q');
  const yesOld = el('button', 'implement-yes');
  const noOld = el('button', 'implement-no');
  let no = 0;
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
    const skip = findIn(box, /\bcx-impl-skip\b/);
    const words = findIn(box, /\bcx-impl-words\b/);
    assert.equal(skip.textContent, 'Skip');
    words.value = 'Do it smaller';
    fire(words, 'input');
    assert.deepEqual([skip.textContent, skip.classList.contains('primary')], ['Submit', true]);
    fire(skip, 'click');
    assert.deepEqual([no, typed, submitted, toggled], [1, 'Do it smaller', 1, 0], 'Submit sends the words, as Enter does, and stays in plan mode');
    assert.equal(skip.textContent, 'Skip');
    fire(skip, 'click');
    assert.deepEqual([no, toggled], [2, 0], 'Skip dismisses it and stays in plan mode');
    fire(findIn(box, /\bcx-impl-close\b/), 'click');
    assert.deepEqual([no, toggled, plan.classList.contains('on')], [3, 1, false], 'the × leaves plan mode as well');
    plan.classList.add('on');
    fire(findIn(box, /\bcx-impl\b/), 'keydown', { key: 'Escape' });
    assert.deepEqual([no, toggled], [4, 2], 'as Esc does, anywhere on the card');
    fire(findIn(box, /\bcx-impl\b/), 'keydown', { key: 'Escape' });
    assert.equal(toggled, 2, 'plan mode already off stays off');
  } finally { global.document = saved; }
});

test("a proposed plan's Open says Open in new window, shows only once the plan is written and opens it rendered, as Codex's page does", async () => {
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
  const entry = { plan: true, el: el('div', 'plan-card tl'), copyBtn: el('button', 'plan-act plan-copy'), foldBtn: el('button', 'plan-act plan-fold'), saveBtn: el('button', 'plan-act plan-save'),
    moreBtn: el('button', 'plan-more'), body: el('div', 'md plan-md') };
  const top = el('div', 'plan-head');
  top.append(entry.saveBtn, entry.copyBtn, entry.foldBtn);
  entry.el.append(top, entry.body, entry.moreBtn);
  entry.item = { id: 'pl1', kind: 'other', otherKind: 'plan', text: '# Plan', state: 'running' };
  const posted = [];
  const pg = page([entry], { api: { postMessage: (m) => posted.push(m) } });
  pg.paintTimeline();
  const open = findIn(entry.el, /\bcx-plan-open\b/);
  assert.deepEqual([open.hidden, open.dataset.tip], [true, 'Open in new window'], 'not while it is written');
  entry.item = { ...entry.item, state: 'done' };
  pg.paintTimeline();
  assert.equal(open.hidden, false);
  fire(open, 'click');
  assert.deepEqual(posted.filter((m) => m.type === 'cxShowPlan'), [{ type: 'cxShowPlan', text: '# Plan' }]);
});

test("a proposed plan's Copy and Download hover the words their title has now: Copied after a click, Copy again after it, as Codex's page", () => {
  const saved = global.MutationObserver;
  let made = 0;
  /* A stand-in that tells each change of an observed attribute at once, as the page's would by the next microtask. */
  global.MutationObserver = class {
    constructor(fn) { this.fn = fn; made += 1; }
    observe(node, opts) {
      const told = (k) => !opts.attributeFilter || opts.attributeFilter.includes(k);
      const set = node.setAttribute.bind(node), rm = node.removeAttribute.bind(node);
      node.setAttribute = (k, v) => { set(k, v); if (told(k)) this.fn([{ type: 'attributes', attributeName: k }]); };
      node.removeAttribute = (k) => { rm(k); if (told(k)) this.fn([{ type: 'attributes', attributeName: k }]); };
    }
    disconnect() {}
  };
  try {
    const entry = { plan: true, el: el('div', 'plan-card tl'), copyBtn: el('button', 'plan-act plan-copy'), foldBtn: el('button', 'plan-act plan-fold'), saveBtn: el('button', 'plan-act plan-save'),
      moreBtn: el('button', 'plan-more'), body: el('div', 'md plan-md') };
    entry.copyBtn.setAttribute('title', 'Copy');
    entry.saveBtn.setAttribute('title', 'Download plan');
    const top = el('div', 'plan-head');
    top.append(entry.saveBtn, entry.copyBtn, entry.foldBtn);
    entry.el.append(top, entry.body, entry.moreBtn);
    entry.item = { id: 'pl1', kind: 'other', otherKind: 'plan', text: '# Plan', state: 'done' };
    const pg = page([entry]);
    pg.paintTimeline();
    assert.deepEqual([entry.copyBtn.dataset.tip, entry.copyBtn.getAttribute('title'), entry.saveBtn.dataset.tip, entry.saveBtn.getAttribute('title')], ['Copy', null, 'Download plan', null],
      'their words in the page\'s own tips, no native ones');
    entry.copyBtn.setAttribute('title', 'Copied');
    assert.deepEqual([entry.copyBtn.dataset.tip, entry.copyBtn.getAttribute('title')], ['Copied', null], 'Copied as soon as chat.js says so, the timeline not drawn again');
    entry.copyBtn.setAttribute('title', 'Copy');
    assert.deepEqual([entry.copyBtn.dataset.tip, entry.copyBtn.getAttribute('title')], ['Copy', null], 'and Copy once it says that again');
    pg.paintTimeline();
    assert.equal(made, 2, 'one watch for each button, however often it is drawn');
  } finally { global.MutationObserver = saved; }
});

test("a proposed plan starts folded to 320px with Expand plan over a fade, its chevron folding and opening it, as Codex's page draws it", () => {
  const entry = { plan: true, el: el('div', 'plan-card tl'), copyBtn: el('button', 'plan-act plan-copy'), foldBtn: el('button', 'plan-act plan-fold'), saveBtn: el('button', 'plan-act plan-save'),
    moreBtn: el('button', 'plan-more'), body: el('div', 'md plan-md') };
  let chatFolds = 0;
  entry.foldBtn.addEventListener('click', () => { chatFolds += 1; });
  const top = el('div', 'plan-head');
  top.append(entry.saveBtn, entry.copyBtn, entry.foldBtn);
  entry.el.append(top, entry.body, entry.moreBtn);
  entry.item = { id: 'pl1', kind: 'other', otherKind: 'plan', text: '# Plan', state: 'done' };
  const pg = page([entry]);
  pg.paintTimeline();
  assert.ok(entry.el.classList.contains('cx-plan-shut'), 'folded at first');
  assert.deepEqual([entry.foldBtn.getAttribute('aria-label'), entry.foldBtn.dataset.tip, entry.moreBtn.textContent], ['Expand plan summary', 'Expand', 'Expand plan']);
  const fold = entry.foldBtn.listeners.click[1];
  let stopped = false;
  fold({ stopImmediatePropagation() { stopped = true; }, stopPropagation() {} });
  assert.ok(stopped && entry.el.classList.contains('cx-plan-open'), "the chevron opens it, chatJS's fold to the title kept out");
  assert.deepEqual([entry.foldBtn.getAttribute('aria-label'), entry.foldBtn.dataset.tip], ['Collapse plan summary', 'Collapse']);
  fold({ stopImmediatePropagation() {}, stopPropagation() {} });
  assert.ok(entry.el.classList.contains('cx-plan-shut'));
  entry.moreBtn.listeners.click[0]({ stopImmediatePropagation() {}, stopPropagation() {} });
  assert.ok(entry.el.classList.contains('cx-plan-open'), 'Expand plan opens it');
  assert.match(CSS, /body\.cx-tl \.plan-card\.cx-plan-shut \.plan-md \{\n  height: 320px;\n  max-height: 320px;\n  overflow: hidden;/);
  assert.match(CSS, /body\.cx-tl \.plan-card\.cx-plan-shut \.plan-box::after \{\n  content: '';[^}]*height: 160px;/);
  assert.match(CSS, /body\.cx-tl \.plan-card\.cx-plan-open \.plan-more \{\n  display: none !important;/, 'nothing under it once open');
});
