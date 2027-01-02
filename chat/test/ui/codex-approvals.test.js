// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's side of Codex's approvals, questions and stopping (media/codex-composer.js, src/host/codex-composer.js):
 * the address a server asks you to open, which the host opens only over https, and how chat.js hands them to the part.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CX = require('../../media/codex-composer.js');
const X = require('../../src/host/codex-composer');
const VM = require('../../src/ui/view-model.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const settle = () => new Promise((r) => setTimeout(r, 15));

/* A small stand-in for the elements the part makes: children, classes, attributes, listeners and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
    title: '', type: '', _text: '', style: {},
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want && !has) self.classList.add(c); if (!want && has) self.classList.remove(c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    replaceChildren(...kids) { for (const k of this.children) if (k && typeof k === 'object') k.parent = null; this.children = []; this.append(...kids); },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    before(k) { if (this.parent) this.parent.insertBefore(k, this); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    get previousElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return i > 0 ? this.parent.children[i - 1] : null; },
    get isConnected() { return !!this.parent; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { if (!this.disabled) for (const fn of this.listeners.click || []) fn({ target: this, preventDefault() {}, stopPropagation() {} }); },
    focus() {},
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
    all(pred, out = []) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) out.push(c); c.all(pred, out); } return out; },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);
const byText = (root, t) => root.find((c) => c._text === t);

/* The part as chat.js makes it, with what it posts and the notes it shows. */
function makePart(more = {}) {
  const posted = [];
  const notes = [];
  let state = {};
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  dock.append(form);
  const api = { postMessage: (m) => posted.push(m), getState: () => state, setState: (s) => { state = s; } };
  const part = CX.create({ api, input: el('textarea'), dock, form, el, icon, matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote: (t) => notes.push(t),
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, ...more });
  return { part, posted, notes, dock, form, api };
}

test('only an https address is opened from a server\'s card', () => {
  assert.equal(CX.httpsUrl(' https://ledger.example.com/login?session=demo '), 'https://ledger.example.com/login?session=demo');
  for (const bad of ['http://ledger.example.com', 'file:///etc/passwd', 'javascript:alert(1)', 'https://a b', '', null, `https://x/${'a'.repeat(5000)}`]) {
    assert.equal(CX.httpsUrl(bad), '', String(bad).slice(0, 40));
  }
});

test('the host opens only an https page in the browser', async () => {
  const opened = [];
  const vscode = { env: { openExternal: async (u) => { opened.push(String(u)); return true; } }, Uri: { parse: (s) => ({ toString: () => s }) }, window: {} };
  const part = X.createCodexComposer({ conversation: { id: 'c1', on: () => () => {} }, engine: () => null, post: () => {}, vscode });
  assert.equal(part.onMessage({ type: 'codexOpenUrl', url: 'https://ledger.example.com/login' }), true);
  part.onMessage({ type: 'codexOpenUrl', url: 'http://ledger.example.com/login' });
  part.onMessage({ type: 'codexOpenUrl', url: 'file:///etc/passwd' });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(opened, ['https://ledger.example.com/login']);
  part.dispose();
});

/* The suggestion's card, in the message box's place in the dock. */
const nudgeCard = (dock) => dock.find((c) => c.classList.contains('cx-nudge-card'));
const NUDGE = { id: 'o1', kind: 'other', otherKind: 'autoReviewNudge', at: 1, title: 'Want fewer approval prompts?',
  text: 'Codex can automatically approve eligible actions while it works. This may use more credits. Approve for me is in the approval mode menu.' };

test('the suggestion of Approve for me has its two buttons, without the sentence about the mode menu', () => {
  assert.equal(CX.nudgeText(NUDGE.text), 'Codex can automatically approve eligible actions while it works. This may use more credits.');
  const { part, posted, dock, form } = makePart();
  assert.equal(part.ownsOther(NUDGE), true);
  assert.equal(part.ownsOther({ kind: 'other', otherKind: 'autoReviewApproval' }), false);
  const entry = {};
  part.createOther(entry, NUDGE);
  assert.equal(entry.cxOwn, true);
  const card = nudgeCard(dock);
  assert.equal(byText(card, 'Want fewer approval prompts?') != null, true);
  const keep = byText(card, 'Keep manual approvals');
  const approve = byText(card, 'Approve for me');
  assert.ok(keep && approve, 'Keep manual approvals and Approve for me');
  approve.click();
  assert.deepEqual(posted.filter((m) => m.type === 'setOption'), [{ type: 'setOption', id: 'mode', value: 'auto-review' }], 'Approve for me puts the conversation in that mode');
  assert.deepEqual(posted.filter((m) => m.type === 'codexNudgeDismiss'), [{ type: 'codexNudgeDismiss' }], 'and tells the host it was answered');
  assert.deepEqual([nudgeCard(dock), form.hidden], [null, false], 'and the card is gone, the message box back, as Codex\'s card is');
});

test('a suggestion that comes after one was answered shows its own card, as on Codex\'s panel', () => {
  const { part, posted, dock, form } = makePart();
  part.createOther({}, NUDGE);
  byText(nudgeCard(dock), 'Approve for me').click();
  assert.equal(nudgeCard(dock), null, 'the first card is gone once answered');
  part.createOther({}, { ...NUDGE, id: 'o2', at: 2 });
  const card = nudgeCard(dock);
  assert.deepEqual([!!card && byText(card, 'Want fewer approval prompts?') != null, form.hidden], [true, true], 'the next suggestion takes the message box\'s place again');
  byText(card, 'Keep manual approvals').click();
  assert.deepEqual([posted.filter((m) => m.type === 'codexNudgeOff').length, nudgeCard(dock), form.hidden], [1, null, false], 'clicking Keep manual approvals on the new card answers it');
});

test('a suggestion the engine withdraws loses its card and the message box comes back, with no answer sent to the host', () => {
  const { part, posted, dock, form } = makePart();
  const entry = {};
  part.createOther(entry, NUDGE);
  assert.deepEqual([!!nudgeCard(dock), form.hidden], [true, true]);
  /* Its row again with its id, marked withdrawn: as the conversation goes on in another app-server, or once Keep manual
     approvals was chosen in another page. */
  part.fillOther(entry, { ...NUDGE, withdrawn: true });
  assert.deepEqual([nudgeCard(dock), form.hidden], [null, false], 'the card is gone and the message box is back, as on Codex\'s panel');
  assert.deepEqual(posted.filter((m) => /^codexNudge/.test(m.type)), [], 'no answer is sent for it');
});

test('a page redrawn from the log shows no card for a suggestion that was answered or withdrawn', () => {
  /* The page's model, as the host keeps it for each page that loads: the suggestion's row, then that row again marked
     withdrawn once it was answered. */
  const row = { type: 'other', kind: 'autoReviewNudge', id: 'autoReviewNudge:c1:5', title: NUDGE.title, text: NUDGE.text, status: 'done', at: 5 };
  let state = VM.initialState();
  state = VM.reduce(state, row, 5);
  const shown = state.items.find((it) => it.otherKind === 'autoReviewNudge');
  const first = makePart();
  first.part.createOther({}, shown);
  assert.notEqual(nudgeCard(first.dock), null, 'a page drawn before the suggestion is answered shows its card');
  state = VM.reduce(state, { ...row, withdrawn: true, at: 6 }, 6);
  const items = state.items.filter((it) => it.otherKind === 'autoReviewNudge');
  assert.deepEqual(items.map((it) => [it.id, it.withdrawn]), [[shown.id, true]], 'the row stays one item, marked withdrawn');
  const again = makePart();
  again.part.createOther({}, items[0]);
  assert.deepEqual([nudgeCard(again.dock), again.form.hidden], [null, false]);
});

test("the rail is measured again as the suggestion's card comes and goes, as for a request in the message box's place (rail-over.js)", () => {
  const asked = [];
  const RailOver = { create: () => ({ request: (e) => asked.push({ el: e.el, there: !!e.el.parent }) }) };
  const { part, dock } = makePart({ RailOver });
  part.createOther({}, NUDGE);
  const card = nudgeCard(dock);
  assert.ok(card);
  assert.deepEqual(asked, [{ el: card, there: true }], 'once as the card takes the message box\'s place');
  byText(card, 'Approve for me').click();
  assert.deepEqual(asked.slice(1), [{ el: card, there: false }], 'and again as it goes, out of the dock');
});

test('Keep manual approvals is kept by the host, and the suggestion is not shown again', () => {
  const { part, posted, dock } = makePart();
  const a = {};
  part.createOther(a, NUDGE);
  byText(nudgeCard(dock), 'Keep manual approvals').click();
  assert.deepEqual(posted.filter((m) => m.type === 'codexNudgeOff'), [{ type: 'codexNudgeOff' }]);
  part.onMessage({ type: 'codexNudge', off: true });
  assert.equal(nudgeCard(dock), null, 'the card it was chosen on is gone');
  const b = {};
  part.createOther(b, { ...NUDGE, id: 'o2' });
  assert.equal(nudgeCard(dock), null, 'another one is not shown');
});

test('a conversation in Approve for me mode shows no suggestion of it', () => {
  const { part, dock } = makePart();
  const entry = {};
  part.createOther(entry, NUDGE);
  assert.notEqual(nudgeCard(dock), null);
  part.namedOptions([{ id: 'mode', value: 'auto-review', values: [] }]);
  assert.equal(nudgeCard(dock), null);
  part.namedOptions([{ id: 'mode', value: 'ask', values: [] }]);
  assert.notEqual(nudgeCard(dock), null);
});

test('the host keeps Keep manual approvals for every conversation and tells each page', async () => {
  const kept = new Map();
  const memo = { get: (k, d) => (kept.has(k) ? kept.get(k) : d), update: async (k, v) => { kept.set(k, v); } };
  const said = [];
  const part = X.createCodexComposer({ conversation: { id: 'c1', on: () => () => {} }, engine: () => null, post: (m) => said.push(m), vscode: { env: {}, window: {} }, memo });
  part.onMessage({ type: 'codexReady' });
  assert.deepEqual(said.filter((m) => m.type === 'codexNudge'), [{ type: 'codexNudge', off: false }]);
  part.onMessage({ type: 'codexNudgeOff' });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(kept.get(X.NUDGE_OFF_KEY), true);
  const other = [];
  const second = X.createCodexComposer({ conversation: { id: 'c2', on: () => () => {} }, engine: () => null, post: (m) => other.push(m), vscode: { env: {}, window: {} }, memo });
  second.onMessage({ type: 'codexReady' });
  assert.deepEqual(other.filter((m) => m.type === 'codexNudge'), [{ type: 'codexNudge', off: true }]);
  assert.match(X.NUDGE_OFF_KEY, /^agentTower\.chat\./);
  part.dispose();
  second.dispose();
});

test('chat.js gives the part its own rows, and the extension gives the host its global state', () => {
  assert.match(PAGE, /if \(CX && CX\.ownsOther\(item\)\) \{ CX\.createOther\(entry, item\); return; \}/);
  assert.match(PAGE, /if \(entry\.cxOwn\) \{ CX\.fillOther\(entry, item\); return; \}/);
  assert.match(fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8'), /onCommands: \(\) => chat\.postCommands\(\), memo,\n[^]*?\}\) : null;/);
});

const CYBER = { id: 'cyberPolicy:t2', kind: 'other', otherKind: 'cyberPolicy', title: 'This content can’t be shown',
  text: 'We take extra care with some cybersecurity requests. If you’re doing authorized security work, apply for Daybreak to get broader access.' };
const PRECAUTION = { id: 'misalignmentPolicyViolation:t3', kind: 'other', otherKind: 'misalignmentPolicyViolation', title: 'Chat ended as a precaution',
  text: 'Codex couldn’t confirm the agent was interpreting your instructions correctly. To continue, start a new chat.' };
const entryOf = (item) => ({ item, el: el('div', 'row') });

test('a turn stopped for a cybersecurity request or as a precaution is told in a banner until the next message', () => {
  const u1 = { id: 'u1', kind: 'user' };
  const u2 = { id: 'u2', kind: 'user' };
  assert.equal(CX.stopBanner([u1, CYBER]).kind, 'cyberPolicy');
  assert.equal(CX.stopBanner([u1, CYBER, u2]), null, 'the next message of the user\'s ends it');
  assert.equal(CX.stopBanner([CYBER, u2, PRECAUTION]).item, PRECAUTION, 'the latest one');
  assert.equal(CX.stopBanner([u1, { kind: 'other', otherKind: 'tooManyDenials' }]), null, 'the others stay rows');
});

test('the cybersecurity banner has its link, Give feedback and Learn more, and folds its row away', () => {
  const entries = [entryOf({ id: 'u1', kind: 'user' }), entryOf(CYBER)];
  const { part, posted, dock, form } = makePart({ entries: () => entries, hasCommand: (n) => n === 'feedback' });
  part.paintTimeline();
  const box = dock.find((c) => c.classList.contains('cx-stop'));
  assert.ok(box, 'a banner over the message box');
  assert.equal(dock.children.indexOf(box) < dock.children.indexOf(form), true);
  assert.equal(byText(box, 'This content can’t be shown') != null, true);
  const daybreak = byText(box, 'apply for Daybreak');
  assert.equal(daybreak.getAttribute('href'), 'https://chatgpt.com/cyber');
  daybreak.listeners.click[0]({ preventDefault() {} });
  byText(box, 'Give feedback').click();
  byText(box, 'Learn more').click();
  assert.deepEqual(posted.filter((m) => m.type !== 'codexReady'), [{ type: 'openLink', href: 'https://chatgpt.com/cyber' }, { type: 'pageCommand', name: 'feedback' },
    { type: 'openLink', href: CX.STOP_BANNERS.cyberPolicy.learn }]);
  assert.equal(entries[1].el.classList.contains('cx-in-banner'), true, 'its row folds away');
  assert.equal(form.hidden, false, 'the message box stays');
  let feedback = true;
  const late = makePart({ entries: () => entries, hasCommand: () => feedback });
  feedback = false;
  late.part.paintTimeline();
  const fb = () => byText(late.dock.find((c) => c.classList.contains('cx-stop')), 'Give feedback');
  assert.equal(fb().hidden, true, 'no Give feedback while the page has no /feedback');
  feedback = true;
  late.part.paintTimeline();
  assert.equal(fb().hidden, false, 'and it shows once the page has it');
  entries.push(entryOf({ id: 'u2', kind: 'user' }));
  part.paintTimeline();
  assert.equal(dock.find((c) => c.classList.contains('cx-stop')), null, 'gone after the next message');
  assert.equal(entries[1].el.classList.contains('cx-in-banner'), true, 'and its row stays out of the log, as Codex\'s page draws none for it');
});

test('the precaution banner takes the message box\'s place, with Start new chat', () => {
  const entries = [entryOf({ id: 'u1', kind: 'user' }), entryOf(PRECAUTION)];
  const { part, posted, dock, form } = makePart({ entries: () => entries, hasCommand: () => false });
  part.paintTimeline();
  const box = dock.find((c) => c.classList.contains('cx-stop'));
  assert.equal(byText(box, 'Chat ended as a precaution') != null, true);
  assert.equal(byText(box, 'Give feedback'), null, 'a precaution has no Give feedback');
  assert.equal(form.hidden, true, 'no message box');
  byText(box, 'Start new chat').click();
  byText(box, 'Learn more').listeners.click[0]({ preventDefault() {} });
  assert.deepEqual(posted.filter((m) => m.type !== 'codexReady'), [{ type: 'pageCommand', name: 'new' }, { type: 'openLink', href: 'https://help.openai.com/articles/20001509' }]);
  part.paintTimeline();
  assert.equal(dock.all((c) => c.classList.contains('cx-stop')).length, 1, 'drawn once');
});

test('chat.js gives the part its log and asks it to paint it with the log\'s other marks', () => {
  assert.match(PAGE, /entries: \(\) => ordered, hasCommand: \(name\) => hostCommands\.some\(\(c\) => c\.name === name\)/);
  assert.match(PAGE, /if \(CX\) CX\.paintTimeline\(\);\n {4}schedulePin\(\);\n {4}if \(CT\) CT\.paintTimeline\(\);\n(?: {4}\/\*.*\*\/\n)? {4}markLines\(\);\n {2}\}/,
    'the line drawn after the parts put their rows away');
});

const DENIALS = [{ reviewId: 'rv-2', action: "/bin/bash -lc 'rm -rf /var/tmp/ledger-cache'", rationale: 'Deleting files outside the workspace was not asked for.', riskLevel: 'high', at: 2 },
  { reviewId: 'rv-1', action: 'curl https://example.com', rationale: '', riskLevel: 'medium', at: 1 }];

test('/approve lists the denied actions under Codex\'s words, and the one picked is approved', () => {
  let opened = null;
  const { part, posted } = makePart({ openMenu: (m) => { opened = m; } });
  part.onMessage({ type: 'codexDenials', denials: DENIALS });
  assert.equal(opened.kind, 'approve');
  assert.deepEqual(opened.items.map((d) => d.reviewId), ['rv-2', 'rv-1']);
  const rows = part.rows(opened);
  assert.equal(rows[0].textContent, 'Select an auto-review denial to approve one retry. The retry will still go through auto-review.');
  assert.equal(rows[1].textContent, `${DENIALS[0].action}${DENIALS[0].rationale}`);
  assert.equal(rows[2].textContent, 'curl https://example.comAuto-review did not include a rationale', 'Codex\'s words when it gave no reason');
  assert.equal(rows[1].className, 'menu-item approve active');
  assert.equal(part.accept(opened, opened.items[1], '/approve'), null);
  assert.deepEqual(posted.filter((m) => m.type === 'codexApproveDenied'), [{ type: 'codexApproveDenied', reviewId: 'rv-1' }]);
  opened = null;
  part.onMessage({ type: 'codexDenials', denials: [] });
  assert.equal(opened, null, 'an empty list opens nothing');
});

test("each row of /approve's list holds its whole action and reason in its hover, and the message box names the lit one to a screen reader", () => {
  let opened = null;
  const input = el('textarea');
  /* The list the rows are drawn in, as chat.js fills it, for the part to see them go; and a MutationObserver that
     hears it when the test says so. */
  const list = el('div', 'menu');
  list.querySelector = (sel) => { const id = /^\[id="([^"]+)"\]$/.exec(sel); return id ? list.find((c) => c.id === id[1]) : null; };
  const watchers = [];
  const was = global.MutationObserver;
  global.MutationObserver = class { constructor(fn) { this.fn = fn; } observe(target) { watchers.push(this); this.target = target; } disconnect() { watchers.splice(watchers.indexOf(this), 1); } };
  const heard = () => { for (const w of [...watchers]) w.fn([]); };
  try {
    const { part } = makePart({ input, list, openMenu: (m) => { opened = m; } });
    part.onMessage({ type: 'codexDenials', denials: DENIALS });
    const draw = () => { const rows = part.rows(opened); list.replaceChildren(...rows); heard(); return rows.slice(1); };
    let rows = draw();
    /* The hover, as the page's other words cut to one line have theirs: the whole action over the whole reason, in
       Codex's words where it gave none. */
    assert.deepEqual(rows.map((r) => r.title), [`${DENIALS[0].action}\n${DENIALS[0].rationale}`, 'curl https://example.com\nAuto-review did not include a rationale']);
    assert.ok(rows.every((r) => r.id && r.getAttribute('role') === 'option'), 'each row an option of the list, with an id');
    assert.notEqual(rows[0].id, rows[1].id);
    assert.deepEqual(rows.map((r) => r.getAttribute('aria-selected')), ['true', 'false'], 'the lit row is the selected one');
    assert.equal(input.getAttribute('aria-activedescendant'), rows[0].id, 'the message box, which keeps the keyboard, names the lit row');
    assert.equal(input.getAttribute('aria-controls'), 'menu', 'and the list it is in');
    /* Down lights the next row: the box names that one. */
    opened.index = 1;
    rows = draw();
    assert.deepEqual(rows.map((r) => r.getAttribute('aria-selected')), ['false', 'true']);
    assert.equal(input.getAttribute('aria-activedescendant'), rows[1].id);
    /* While one is being approved the row says so, its hover still the denial whole. */
    opened.index = 0;
    opened.recording = 'rv-2';
    rows = draw();
    assert.equal(rows[0].title, `${DENIALS[0].action}\n${DENIALS[0].rationale}`);
    delete opened.recording;
    /* The list closed (chat.js empties it): the box names no row of it. */
    list.replaceChildren();
    heard();
    assert.equal(input.getAttribute('aria-activedescendant'), null, 'no row named once the list is closed');
    assert.equal(input.getAttribute('aria-controls'), null);
    /* Drawn again, and another list of the part's drawn in its place: none of /approve's rows named. */
    draw();
    assert.equal(input.getAttribute('aria-activedescendant'), rows[0].id);
    list.replaceChildren(...part.rows({ kind: 'persistent', items: [{ name: 'GPT-5.5', model: 'gpt-5.5' }], index: 0 }));
    heard();
    assert.equal(input.getAttribute('aria-activedescendant'), null, 'another list drawn in its place');
    assert.equal(input.getAttribute('aria-controls'), null);
    /* Another list's marks on the box are that list's own: the part leaves them. */
    input.setAttribute('aria-controls', 'cl-style-list');
    input.setAttribute('aria-activedescendant', 'cl-style-list-option-0');
    heard();
    assert.equal(input.getAttribute('aria-activedescendant'), 'cl-style-list-option-0');
    assert.equal(input.getAttribute('aria-controls'), 'cl-style-list');
  } finally {
    if (was === undefined) delete global.MutationObserver; else global.MutationObserver = was;
  }
});

function hostWith(conv, more = {}) {
  const said = [];
  let changed = 0;
  const listeners = [];
  const conversation = { id: 'c1', on: (fn) => { listeners.push(fn); return () => {}; }, ...conv };
  const part = X.createCodexComposer({ conversation, engine: () => null, post: (m) => said.push(m), vscode: { env: {}, window: {} }, onCommands: () => { changed++; }, ...more });
  return { part, said, emit: (ev) => listeners.forEach((fn) => fn(ev)), changes: () => changed };
}

test('the host offers /approve while the conversation has denied actions, and approves the one picked', async () => {
  let list = [];
  const approved = [];
  const h = hostWith({ deniedReviews: async () => list, approveDenied: async (id) => { approved.push(id); list = list.filter((d) => d.reviewId !== id); return true; },
    options: () => [{ id: 'mode', value: 'auto-review', values: [] }] });
  h.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.equal(h.part.pageCommands().some((c) => c.name === 'approve'), false, 'none before a denial');
  list = DENIALS.slice();
  h.emit({ type: 'other', kind: 'item/autoApprovalReview/completed', id: 'autoReview:rv-2' });
  await settle();
  assert.deepEqual(h.part.pageCommands().find((c) => c.name === 'approve'), { name: 'approve', description: 'Approve a recent auto-review denial', icon: 'shield' });
  assert.equal(h.changes(), 1, 'the page is told its commands changed');
  assert.equal(h.part.runs('approve'), true);
  await h.part.run('approve');
  assert.deepEqual(h.said.filter((m) => m.type === 'codexDenials').map((m) => m.denials.map((d) => d.reviewId)), [['rv-2', 'rv-1']]);
  h.part.onMessage({ type: 'codexApproveDenied', reviewId: 'rv-2' });
  await settle();
  assert.deepEqual(approved, ['rv-2']);
  list = [];
  h.emit({ type: 'other', kind: 'autoReviewApproval', id: 'autoReviewApproval:rv-1' });
  await settle();
  assert.equal(h.part.pageCommands().some((c) => c.name === 'approve'), false, 'gone once none is left');
  assert.equal(h.changes(), 2);
  h.part.dispose();
});

test('a failed approval is said as Codex\'s panel says it, and /approve with nothing to approve says so', async () => {
  const h = hostWith({ deniedReviews: async () => [], approveDenied: async () => { throw new Error('Codex has no denied action of that review in this conversation.'); } });
  h.part.onMessage({ type: 'codexApproveDenied', reviewId: 'rv-9' });
  await settle();
  assert.deepEqual(h.said.filter((m) => m.type === 'codexApproveDone'), [{ type: 'codexApproveDone', reviewId: 'rv-9', ok: false, text: 'Could not record auto-review approval' }],
    'in Codex\'s words alone, without the reason');
  assert.deepEqual(h.said.filter((m) => m.type === 'note'), []);
  await h.part.run('approve');
  assert.equal(h.said.filter((m) => m.type === 'note')[0].text, 'No recent auto-review denial to approve.');
  h.part.dispose();
});

test('a denied action is listed on one line, its fields clipped', () => {
  assert.deepEqual(X.denialsForPage([{ reviewId: 'a', action: 'ls\n  -la', rationale: ' why ', riskLevel: 'low', at: 'x' }, { action: 'no id' }, null]),
    [{ reviewId: 'a', action: 'ls -la', rationale: 'why', riskLevel: 'low', at: 0 }]);
});

test('chat.js lets the part open /approve\'s list and pick from it', () => {
  assert.match(PAGE, /openMenu: \(m\) => \{ menu = m; renderMenu\(\); \},/);
  assert.match(PAGE, /if \(CX && CX\.owns\(menu\.kind\)\) \{\n {6}const put = CX\.accept\(menu, it, input\.value\);/);
});

const RUN = (id, turn, at, extra = {}) => ({ id, kind: 'tool', turn, at, doneAt: at + 500, state: 'done', ...extra });
const REVIEW = (id, turn, at, extra = {}) => ({ id, kind: 'other', otherKind: 'item/autoApprovalReview/completed', turn, at, doneAt: at + 200, state: 'done', title: 'Auto-review approved', ...extra });

test('a turn\'s rows of automatic review fold into one line in front of the first, which counts what it denied', () => {
  const items = [{ id: 'u1', kind: 'user', turn: 't1', at: 1000 }, RUN('c1', 't1', 1500), REVIEW('r1', 't1', 1600),
    REVIEW('r2', 't1', 2000, { state: 'error', title: "Command declined by auto-review: /bin/bash -lc 'rm -rf /var/tmp/ledger-cache'" }),
    REVIEW('r3', 't1', 2500, { state: 'error', title: 'Auto-review timed out' }), { id: 'x1', kind: 'text', turn: 't1', at: 4000 },
    { id: 'u2', kind: 'user', turn: 't2', at: 9000 }, RUN('c2', 't2', 9100)];
  const folds = CX.reviewFolds(items);
  assert.deepEqual([...folds.keys()], ['t1'], 'only a turn with such rows');
  assert.deepEqual(folds.get('t1'), { turn: 't1', before: 'r1', ids: ['r1', 'r2', 'r3'], denied: 1, startAt: 1000, endAt: 4000 });
  const secs = (ms) => `${Math.round(ms / 1000)}s`;
  assert.deepEqual(CX.foldWords(folds.get('t1'), false, 0, secs), { label: 'Worked for 3s', denied: '1 denied action',
    tip: 'Auto-review denied 1 action. View the action and why it was denied.' });
  assert.equal(CX.foldWords({ ...folds.get('t1'), denied: 2 }, true, 8000, secs).label, 'Working for 7s', 'while the turn runs');
  assert.equal(CX.foldWords({ ...folds.get('t1'), denied: 2 }, false, 0, secs).denied, '2 denied actions');
  assert.equal(CX.foldWords({ ...folds.get('t1'), denied: 0 }, false, 0, secs).denied, '');
});

test('the fold is open while its turn runs, folded once it is over, and a click opens and folds it', () => {
  const log = el('div', 'log');
  const items = [{ id: 'u1', kind: 'user', turn: 't1', at: 1000 }, RUN('c1', 't1', 1500), REVIEW('r1', 't1', 1600, { state: 'running', doneAt: null, title: 'Auto-reviewing' })];
  const entries = items.map((it) => { const e = entryOf(it); log.append(e.el); return e; });
  let busy = true;
  const { part } = makePart({ entries: () => entries, busy: () => busy, now: () => 4000, secs: (ms) => `${Math.round(ms / 1000)}s` });
  part.paintTimeline();
  const line = log.children[2];
  assert.equal(line.classList.contains('cx-worked'), true, 'the line goes in front of the first review row');
  assert.equal(line.textContent.startsWith('Working for 3s'), true);
  assert.equal(entries[2].el.classList.contains('cx-review-out'), false, 'open while the turn runs');
  assert.equal(line.getAttribute('aria-expanded'), 'true');
  items[2] = REVIEW('r1', 't1', 1600);
  entries[2].item = items[2];
  busy = false;
  part.tickTimeline();
  assert.equal(entries[2].el.classList.contains('cx-review-out'), true, 'folded once the turn is over');
  assert.equal(line.textContent.startsWith('Worked for 1s'), true);
  assert.equal(entries[1].el.classList.contains('cx-review-out'), false, 'a call of the turn stays');
  line.click();
  assert.equal(entries[2].el.classList.contains('cx-review-out'), false, 'a click opens it');
  line.click();
  assert.equal(entries[2].el.classList.contains('cx-review-out'), true, 'another folds it');
  part.paintTimeline();
  assert.equal(log.all((c) => c.classList.contains('cx-worked')).length, 1, 'one line per turn');
  entries.splice(2, 1);
  log.children.splice(log.children.indexOf(line), 1);
  part.paintTimeline();
  assert.equal(log.all((c) => c.classList.contains('cx-worked')).length, 0, 'gone with its rows');
});

test('chat.js tells the part whether a turn runs and asks it to tick with the status line', () => {
  assert.match(PAGE, /busy: \(\) => !!head && head\.status !== 'idle', now: \(\) => hostNow\(\), secs: seconds,/);
  assert.match(PAGE, /function renderStatus\(\) \{\n {4}if \(CX\) CX\.tickTimeline\(\);/);
});

/* A card of the agent map as chat.js makes it: the card, then its buttons. */
function mapItem(key) {
  const w = el('div', 'map-item');
  w.dataset.key = key;
  const acts = el('div', 'map-acts');
  acts.append(el('button', 'map-act map-stop', 'Stop'));
  w.append(el('div', 'map-card'), acts);
  return w;
}

test('each background terminal\'s card gets Stop all background terminals, which stops every one of them', () => {
  const { part, posted, notes } = makePart();
  const box = el('div', 'map-body');
  const a = part.withStopAll(mapItem('command:c1'), 'command:c1');
  const b = part.withStopAll(mapItem('command:c2'), 'command:c2');
  box.append(a, b);
  const btn = (w) => w.find((c) => c.classList.contains('cx-stop-all'));
  assert.equal(btn(a).getAttribute('aria-label'), 'Stop all background terminals');
  assert.equal(byText(a, 'Stop') != null, true, 'the card\'s own Stop stays');
  btn(b).click();
  assert.deepEqual(posted.filter((m) => m.type === 'codexStopAll'), [{ type: 'codexStopAll' }]);
  assert.deepEqual([btn(a).disabled, btn(b).disabled, btn(b).classList.contains('busy'), btn(a).classList.contains('busy')], [true, true, true, false],
    'every one is disabled while they stop, the one pressed spinning');
  btn(a).click();
  assert.equal(posted.filter((m) => m.type === 'codexStopAll').length, 1, 'once');
  const c = part.withStopAll(mapItem('command:c1'), 'command:c1');
  assert.equal(btn(c).disabled, true, 'a card drawn again meanwhile is disabled too');
  part.onMessage({ type: 'codexStopAllDone', ok: false, said: 'This Codex cannot stop the commands it left running.' });
  assert.deepEqual(notes, ['Unable to stop background terminals'], 'Codex\'s words alone, as its panel says them; why is in the log');
  assert.equal(btn(a).disabled, false, 'usable again');
  part.onMessage({ type: 'codexStopAllDone', ok: true, said: '' });
  assert.equal(notes.length, 1, 'nothing said when they stopped');
});

test('the host stops them all through the conversation', async () => {
  let asked = 0;
  const h = hostWith({ stopAllBackground: async () => { asked++; return { ok: true, said: '' }; } });
  h.part.onMessage({ type: 'codexStopAll' });
  await settle();
  assert.deepEqual([asked, h.said.filter((m) => m.type === 'codexStopAllDone')], [1, [{ type: 'codexStopAllDone', ok: true, said: '' }]]);
  const logged = [];
  const none = hostWith({}, { log: (l) => logged.push(l) });
  none.part.onMessage({ type: 'codexStopAll' });
  await settle();
  assert.deepEqual(none.said.filter((m) => m.type === 'codexStopAllDone'), [{ type: 'codexStopAllDone', ok: false, said: 'This Codex cannot stop the commands it left running.' }]);
  assert.deepEqual(logged, ['stopping the background terminals of c1: This Codex cannot stop the commands it left running.'], 'why it failed goes into the log');
  h.part.dispose();
  none.part.dispose();
});

test('chat.js lists a Codex conversation\'s background terminals under Background processes, each card with Stop all', () => {
  assert.match(PAGE, /const terminals = CX \? listOf\(m\.background\)\.filter\(\(e\) => e\.kind === 'command'\) : \[\];/);
  assert.match(PAGE, /mapSection\('map-terminals', 'Background processes', terminals\.length, CX\.TERMINALS_NOTE, terminals\.map\(\(e\) => CX\.withStopAll\(workItem\(e\), e\.key\)\)\)/);
  assert.ok(PAGE.indexOf("'map-terminals', 'Background processes'") < PAGE.indexOf("'map-work', 'Work left running'"), 'next to the subagents, as on Codex\'s panel');
});
