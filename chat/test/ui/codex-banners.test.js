// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex page draws over and around its message box as Codex's own page does (media/codex-composer.js): the
 * banners of a retiring model, of the account's usage and of a turn stopped for a safety reason; the rows of the
 * suggestion of Approve for me and of a reply Codex holds back for a safety check; the suggestion card; the Status
 * dialog of /status, /approve's list while one is approved, Persistent mode's list, the Chat memories box, which keeps
 * the focus while it is open as Codex's dialog does, and the box the Share feedback dialog turns into once sent.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CX = require('../../media/codex-composer.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.css'), 'utf8');

/* A small stand-in for the elements the part makes: children, classes, attributes, listeners and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
    title: '', type: '', _text: '', style: {}, focused: 0,
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    set innerHTML(t) { this._html = String(t); },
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
    prepend(...kids) { for (const k of kids.reverse()) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.unshift(k); } },
    replaceChildren(...kids) { for (const k of this.children) if (k && typeof k === 'object') k.parent = null; this.children = []; this._text = ''; this.append(...kids); },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    before(k) { if (this.parent) this.parent.insertBefore(k, this); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    get lastChild() { return this.children[this.children.length - 1] || null; },
    get firstChild() { return this.children[0] || null; },
    get isConnected() { let p = this; while (p.parent) p = p.parent; return p === BODY || !!p.root; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { if (!this.disabled) for (const fn of this.listeners.click || []) fn({ target: this, preventDefault() {}, stopPropagation() {} }); },
    /* focus() also fires the document's focusin listeners, as a browser does. */
    focus() {
      this.focused++;
      const d = global.document;
      if (!d) return;
      d.activeElement = this;
      for (const fn of [...((d.listeners && d.listeners.focusin) || [])]) fn({ type: 'focusin', target: this });
    },
    contains(x) { for (let p = x; p; p = p.parent) if (p === this) return true; return false; },
    /* The dialogs' key handling only ever queries FOCUSABLE (codex-chrome.js focusables). */
    querySelectorAll() { return this.all((c) => ['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT'].includes(c.tagName)); },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
    all(pred, out = []) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) out.push(c); c.all(pred, out); } return out; },
  };
  return e;
}
const BODY = fakeEl('body');
global.document = { body: BODY, createElement: (tag) => fakeEl(tag), addEventListener() {}, removeEventListener() {} };
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);
const byText = (root, t) => root.find((c) => c._text === t);
const byClass = (root, c) => root.find((x) => x.classList.contains(c));
const settle = () => new Promise((r) => setTimeout(r, 5));

/* The part as chat.js makes it, with what it posts, the notes and toasts it shows and the menus it opens. */
function makePart(more = {}) {
  const posted = [];
  const notes = [];
  const toasts = [];
  const menus = [];
  let state = {};
  const dock = el('div', 'dock');
  dock.root = true;
  const form = el('form', 'form');
  dock.append(form);
  const api = { postMessage: (m) => posted.push(m), getState: () => state, setState: (s) => { state = s; } };
  const input = el('textarea');
  self.CodexMcpReauth = { create: () => ({ onMessage: () => false, toast: (text, level) => toasts.push([level, text]) }) };
  const part = CX.create({ api, input, dock, form, el, icon, matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote: (t) => notes.push(t),
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, openMenu: (m) => menus.push(m), ...more });
  delete self.CodexMcpReauth;
  return { part, posted, notes, toasts, menus, dock, form, input, state: () => state };
}
global.self = global;

test('a retiring model\'s banner says the day without the year, its icon the warning one in the warning colour', () => {
  const now = new Date(2026, 11, 13).getTime();
  assert.equal(CX.upgradeTitle({ modelName: 'GPT Test', retirementAt: new Date(2026, 11, 15).getTime() }, now), 'GPT Test retires on December 15');
  assert.match(CSS, /\.cx-upgrade-visual \{[^}]*color: var\(--vscode-editorWarning-foreground\);/);
  const { part, dock } = makePart();
  part.onMessage({ type: 'codexUpgrade', upgrade: { model: 'gpt-test', modelName: 'GPT Test', replacement: { model: 'gpt-next', displayName: 'GPT Next' }, retirementAt: null } });
  assert.ok(byClass(dock, 'codicon-warning'), 'the warning icon');
});

test('the retiring model\'s × and Switch now are kept by the host, which shows that pair\'s banner no more', () => {
  const { part, dock, posted, state } = makePart();
  const up = { model: 'gpt-test', modelName: 'GPT Test', replacement: { model: 'gpt-next', displayName: 'GPT Next' }, retirementAt: null };
  part.onMessage({ type: 'codexUpgrade', upgrade: up });
  const x = dock.find((c) => c.getAttribute && c.getAttribute('aria-label') === 'Dismiss model upgrade banner');
  x.click();
  assert.deepEqual(posted.filter((m) => m.type === 'codexUpgradeDecided'), [{ type: 'codexUpgradeDecided', model: 'gpt-test', replacement: 'gpt-next' }]);
  assert.equal(byClass(dock, 'cx-upgrade-wrap'), null, 'gone');
  assert.equal(state().cxUpgradeDismissed, undefined, 'not kept by this page alone');
  part.onMessage({ type: 'codexUpgrade', upgrade: up });
  byText(dock, 'Switch now').click();
  assert.deepEqual(posted.filter((m) => m.type === 'setModel' || m.type === 'codexUpgradeDecided').slice(1).map((m) => m.type), ['setModel', 'codexUpgradeDecided']);
});

const CYBER = { id: 'cyberPolicy:t2', kind: 'other', otherKind: 'cyberPolicy', title: 'This content can’t be shown',
  text: 'We take extra care with some cybersecurity requests. If you’re doing authorized security work, apply for Daybreak to get broader access.' };
const BIO = { id: 'bioPolicy:t3', kind: 'other', otherKind: 'bioPolicy', title: 'This content can’t be shown',
  text: "We've limited access to this content for safety reasons. This type of information may be used to benefit or to harm people. We are continuously refining our work in this area, and you can read more about our approach in our blog post and Model Spec." };
const entryOf = (item) => ({ item, el: el('div', 'row') });

test('a turn stopped for a biology request is told in a banner with Codex\'s title, its two links, Give feedback and Learn more', () => {
  const entries = [entryOf({ id: 'u1', kind: 'user' }), entryOf(BIO)];
  const { part, dock, posted } = makePart({ entries: () => entries, hasCommand: () => true });
  part.paintTimeline();
  const box = byClass(dock, 'cx-stop');
  assert.ok(box, 'a banner over the message box');
  assert.ok(byText(box, "This content can't be shown"), 'with the straight apostrophe of Codex\'s biology banner');
  assert.equal(byText(box, 'blog post').getAttribute('href'), 'https://openai.com/index/preparing-for-future-ai-capabilities-in-biology/');
  assert.equal(byText(box, 'Model Spec').getAttribute('href'), 'https://openai.com/index/introducing-the-model-spec/');
  assert.ok(byText(box, 'Give feedback'));
  byText(box, 'Learn more').click();
  assert.deepEqual(posted.filter((m) => m.type === 'openLink'), [{ type: 'openLink', href: 'https://help.openai.com/en/articles/20001326' }]);
  assert.equal(entries[1].el.classList.contains('cx-in-banner'), true, 'its row folds away');
});

test('a cybersecurity or biology banner has × (Dismiss safety banner), which puts it away for that turn', () => {
  for (const stop of [CYBER, BIO]) {
    const entries = [entryOf({ id: 'u1', kind: 'user' }), entryOf(stop)];
    const { part, dock } = makePart({ entries: () => entries, hasCommand: () => true });
    part.paintTimeline();
    const x = dock.find((c) => c.getAttribute && c.getAttribute('aria-label') === 'Dismiss safety banner');
    assert.ok(x, stop.otherKind);
    x.click();
    assert.equal(byClass(dock, 'cx-stop'), null, `${stop.otherKind}: gone`);
    part.paintTimeline();
    assert.equal(byClass(dock, 'cx-stop'), null, `${stop.otherKind}: and stays gone`);
    assert.equal(entries[1].el.classList.contains('cx-in-banner'), true, `${stop.otherKind}: its row takes no room in the log after it either`);
  }
  const precaution = { id: 'misalignmentPolicyViolation:t4', kind: 'other', otherKind: 'misalignmentPolicyViolation', title: 'Chat ended as a precaution', text: 'x' };
  const { part, dock } = makePart({ entries: () => [entryOf(precaution)], hasCommand: () => true });
  part.paintTimeline();
  assert.equal(dock.find((c) => c.getAttribute && c.getAttribute('aria-label') === 'Dismiss safety banner'), null, 'a precaution keeps its own banner, with no ×');
});

const NUDGE = { id: 'o1', kind: 'other', otherKind: 'autoReviewNudge', at: 1000, title: 'Want fewer approval prompts?',
  text: 'Codex can automatically approve eligible actions while it works. This may use more credits. Approve for me is in the approval mode menu.' };

test('the suggestion of Approve for me ends with Learn more., Approve for me shows ⏎ and takes the focus as the card appears', async () => {
  const { part, posted, dock } = makePart({ now: () => 1500 });
  const entry = {};
  part.createOther(entry, NUDGE);
  const card = byClass(dock, 'cx-nudge-card');
  const learn = byText(card, 'Learn more.');
  assert.ok(learn, 'Learn more. after the words');
  assert.equal(learn.getAttribute('href'), CX.NUDGE_LEARN);
  learn.listeners.click[0]({ preventDefault() {} });
  assert.deepEqual(posted.filter((m) => m.type === 'openLink'), [{ type: 'openLink', href: 'https://developers.openai.com/codex/concepts/sandboxing/auto-review' }]);
  const approve = byText(card, 'Approve for me');
  assert.equal(approve.textContent, 'Approve for me⏎', 'its key');
  await settle();
  assert.equal(approve.focused, 1, 'it takes the focus, so Enter chooses it');
  const again = {};
  const late = makePart({ now: () => 99999 });
  late.part.createOther(again, NUDGE);
  await settle();
  assert.equal(byText(byClass(late.dock, 'cx-nudge-card'), 'Approve for me').focused, 0, 'not when the card is drawn again from the log');
  byText(card, 'Keep manual approvals').click();
  assert.equal(byClass(dock, 'cx-nudge-card'), null, 'once one is chosen the card is gone');
});

const HELD = { id: 'buffering:turn-7', kind: 'other', otherKind: 'model/safetyBuffering/updated', turn: 't7', at: 1, state: 'running',
  title: 'Giving this request a little extra thought', text: "If you'd rather not wait, retry with a faster model.\nFaster model: gpt-quick",
  detail: JSON.stringify({ model: 'gpt-test', reasons: [], useCases: [], fasterModel: 'gpt-quick' }, null, 2) };

test('the row of a reply Codex holds back has Learn more, Retry with the faster model, and Dismiss with This time and Don’t show again', () => {
  const { part, posted } = makePart();
  assert.equal(part.ownsOther(HELD), true);
  part.onMessage({ type: 'codexBuffering', retry: true, off: false });
  const entry = {};
  part.createOther(entry, HELD);
  assert.equal(entry.el.hidden, false);
  assert.ok(byText(entry.el, 'Giving this request a little extra thought'));
  assert.match(entry.el.textContent, /If you'd rather not wait, retry with a faster model\. It may be less capable of handling complex requests\. Learn more/);
  assert.equal(byText(entry.el, 'Learn more').getAttribute('href'), CX.BUFFERING_LEARN);
  assert.doesNotMatch(entry.el.textContent, /Faster model:/, 'the faster model is named when Retry asks');
  byText(entry.el, 'Retry').click();
  assert.deepEqual(posted.filter((m) => m.type === 'codexRetryBuffered'), [{ type: 'codexRetryBuffered', turnId: 'turn-7', model: 'gpt-quick' }]);
  const menu = byClass(entry.el, 'cx-pop-menu');
  assert.equal(menu.hidden, true);
  byText(entry.el, 'Dismiss').click();
  assert.equal(menu.hidden, false);
  assert.deepEqual(menu.all((c) => c.classList.contains('menu-item')).map((b) => b.textContent), ['This time', 'Don’t show again']);
  byText(menu, 'This time').click();
  assert.equal(entry.el.hidden, true, 'This time puts this turn\'s row away');
  const other = {};
  part.createOther(other, { ...HELD, id: 'buffering:turn-8' });
  assert.equal(other.el.hidden, false, 'another turn\'s is shown');
  byText(byClass(other.el, 'cx-pop-menu'), 'Don’t show again').click();
  assert.deepEqual(posted.filter((m) => m.type === 'codexBufferingOff'), [{ type: 'codexBufferingOff' }], 'Don’t show again is kept by the host');
  assert.equal(other.el.hidden, true);
});

test('the held reply\'s row offers no Retry without a faster model or a Codex that retries, and is gone once its turn is', () => {
  const { part } = makePart();
  part.onMessage({ type: 'codexBuffering', retry: false, off: false });
  const entry = {};
  part.createOther(entry, HELD);
  assert.equal(byText(entry.el, 'Retry').hidden, true);
  assert.doesNotMatch(entry.el.textContent, /rather not wait/, 'nor why one might retry');
  assert.ok(byText(entry.el, 'Learn more'));
  part.fillOther(entry, { ...HELD, state: 'done' });
  assert.equal(entry.el.hidden, true);
  part.onMessage({ type: 'codexBuffering', retry: true, off: true });
  const off = {};
  part.createOther(off, HELD);
  assert.equal(off.el.hidden, true, 'nor shown at all after Don’t show again');
});

test('a connector Codex suggests is titled by its name, which says what to do next once Connect is pressed', () => {
  const { part, posted } = makePart();
  const entry = {};
  part.createSuggestion(entry, { requestId: 'q1', at: 1, suggestion: { kind: 'connector', action: 'install', name: 'Linear', reason: 'To read the issue', installUrl: 'https://chatgpt.com/apps/linear' } });
  assert.equal(entry.heading.lastChild.textContent, 'Linear');
  const open = byText(entry.el, 'Connect');
  open.click();
  assert.equal(entry.heading.lastChild.textContent, "Click Continue when you're done connecting Linear");
  assert.equal(entry.hint.textContent, '', 'in the title, not under the buttons');
  assert.deepEqual(posted.filter((m) => m.type === 'openLink').map((m) => m.href), ['https://chatgpt.com/apps/linear']);
  const plugin = {};
  part.createSuggestion(plugin, { requestId: 'q2', at: 1, suggestion: { kind: 'plugin', action: 'install', name: 'Figma', installUrl: 'https://chatgpt.com/apps/figma' } });
  assert.ok(byText(plugin.el, 'Connect'), 'a plugin to install says Connect');
  assert.equal(byText(plugin.el, 'Install'), null);
});

test('the /status rows: one subagent under Chat:, more under Chats: with the first five, the window in thousands, no Usage or Spend cap', () => {
  const now = new Date(2026, 11, 13, 9, 0).getTime();
  const one = CX.statusRows({ sessionId: 's', threadIds: ['a'], context: null, limits: [] }, now);
  assert.deepEqual(one[1], { kind: 'ids', label: 'Chat:', ids: ['a'], shown: 5 });
  const seven = CX.statusRows({ sessionId: 's', threadIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], context: null, limits: [] }, now);
  assert.deepEqual([seven[1].label, seven[1].ids.length, seven[1].shown], ['Chats:', 7, 5]);
  assert.equal(CX.kfmt(1050000), '1,050K');
  const wide = CX.statusRows({ sessionId: 's', threadIds: [], context: { used: 100, window: 1050000, percentLeft: 99 }, limits: [] }, now);
  assert.equal(wide[1].detail, '(100 used / 1,050K)');
  const spent = CX.statusRows({ sessionId: 's', threadIds: [], context: null, limits: [{ label: 'Weekly limit', remainingPercent: 0, resetsAt: 0 }], reached: 'Usage limit reached', spendCapReached: true }, now);
  assert.deepEqual(spent.map((r) => r.label), ['Session/Chat:', 'Weekly limit:'], 'Usage: and Spend cap: are not Codex\'s');
});

test('the /status box has an Alert after a gap when Codex warns of a limit and lists no window', () => {
  const now = new Date(2026, 11, 13, 9, 0).getTime();
  const rows = CX.statusRows({ sessionId: 's', threadIds: [], context: null, limits: [], alert: { remainingPercent: 7.4, window: 'Weekly limit' } }, now);
  assert.deepEqual(rows.map((r) => [r.kind, r.label || '', r.value || '']), [['text', 'Session/Chat:', 's'], ['text', 'Rate limit:', 'Unavailable'], ['spacer', '', ''], ['text', 'Alert:', '7% left on Weekly limit']]);
  const listed = CX.statusRows({ sessionId: 's', threadIds: [], limits: [{ label: '5 hour limit', remainingPercent: 7, resetsAt: 0 }], alert: { remainingPercent: 7, window: '5 hour limit' } }, now);
  assert.equal(listed.some((r) => r.label === 'Alert:'), false, 'not with a window listed');
});

/* A model provider's spend as the host hands it to the page, and when it resets. */
const SPEND_RESET = new Date(2026, 11, 31, 16, 0).getTime();
const SPEND_WHEN = `${new Date(SPEND_RESET).toLocaleDateString('en-US', { dateStyle: 'medium' })} at ${new Date(SPEND_RESET).toLocaleTimeString('en-US', { timeStyle: 'short' })}`;
const SPEND = { name: 'Acme gateway', used: '$3.35', limit: '$5.00', unlimited: false, remainingPercent: 33, resetsAt: SPEND_RESET, reached: false };

test('the /status rows of a model provider\'s spend: Monthly spend with its share left and what was spent, when it resets under it, and no rate limit', () => {
  const now = new Date(2026, 11, 13, 9, 0).getTime();
  const rows = CX.statusRows({ sessionId: 's', threadIds: [], context: null, limits: [], spend: SPEND, alert: { remainingPercent: 7, window: 'Weekly limit' } }, now);
  assert.deepEqual(rows.map((r) => [r.kind, r.label || '', r.value || '', r.detail || '']), [['text', 'Session/Chat:', 's', ''],
    ['bar', 'Monthly spend:', '33% left', '$3.35 of $5.00 used'], ['more', '', `Resets ${SPEND_WHEN}`, '']],
  'Monthly spend in place of the rate limits, as on Codex\'s /status, with no Rate limit and no Alert');
  assert.equal((rows.find((r) => r.kind === 'bar') || {}).left, 33);
  const open = CX.statusRows({ sessionId: 's', threadIds: [], limits: [], spend: { ...SPEND, used: '$1.01', limit: '', unlimited: true, remainingPercent: 100 } }, now);
  assert.deepEqual(open.slice(1).map((r) => [r.kind, r.label || '', r.value]), [['text', 'Monthly spend:', '$1.01 used · No limit'], ['more', '', `Resets ${SPEND_WHEN}`]],
    'with no limit: what was spent and No limit, with no bar');
  assert.equal(typeof CX.spendWhen === 'function' && CX.spendWhen(SPEND_RESET), SPEND_WHEN, 'the reset is the day and the time, as Codex writes it');
});

test('the /status card draws when the spend resets as a second line of its row, in the quiet colour', () => {
  const { part, dock } = makePart();
  part.onMessage({ type: 'codexStatus', now: Date.now(), status: { sessionId: 's', threadIds: [], context: null, limits: [], spend: SPEND } });
  const box = dock.find((c) => c.id === 'codexStatus');
  const labels = box.all((c) => c.classList.contains('cx-status-label'));
  assert.deepEqual(labels.map((l) => l.textContent), ['Session/Chat:', 'Monthly spend:', ''], 'the second line has no label of its own');
  assert.equal(labels[2].getAttribute('aria-hidden'), 'true');
  const values = box.all((c) => c.classList.contains('cx-status-value'));
  assert.equal(values[2].children[0].className, 'cx-status-detail');
  assert.equal(values[2].textContent, `Resets ${SPEND_WHEN}`);
  assert.match(values[1].textContent, /^33% left\$3\.35 of \$5\.00 used$/);
});

test('the spend banner at 70% or 85%: the usage icon, Codex\'s title and words, and Dismiss, which the host keeps', () => {
  const { part, dock, posted } = makePart();
  part.onMessage({ type: 'codexSpend', banner: { kind: 'warning', name: 'Acme gateway', resetsAt: SPEND_RESET, threshold: 70, key: '["Test","gateway","$5.00",1]' } });
  const box = byClass(dock, 'cx-spend');
  assert.ok(box, 'a banner over the message box');
  assert.equal(box.getAttribute('role'), 'status');
  assert.equal(box.children[0].className, 'codicon codicon-dashboard', 'the usage icon, as Codex\'s gateway warning has its gauge');
  assert.ok(byText(box, 'You\u2019re approaching the Acme gateway spending limit'));
  assert.ok(byText(box, `You\u2019ve used at least 70% of your monthly limit. It resets on ${SPEND_WHEN}.`));
  const buttons = box.all((c) => c.tagName === 'BUTTON');
  assert.deepEqual(buttons.map((b) => [b.textContent, b.className]), [['Dismiss', 'secondary']]);
  buttons[0].click();
  assert.deepEqual(posted.filter((m) => m.type === 'codexSpendDismiss'), [{ type: 'codexSpendDismiss', key: '["Test","gateway","$5.00",1]', threshold: 70 }]);
  assert.equal(byClass(dock, 'cx-spend'), null, 'and it goes at once');
  part.onMessage({ type: 'codexSpend', banner: null });
  assert.equal(byClass(dock, 'cx-spend'), null);
});

test('the spend banner of a limit reached: no icon, when sending can go on, and Check again, which has the host read it anew; the usage banner waits behind it', () => {
  const { part, dock, posted } = makePart();
  const upsell = { type: 'usage_limit', title: 'You are close to your limit', description: 'Add credits', markdown: '', resetAt: null, dismissible: false, scope: '', model: '', ctas: [] };
  part.onMessage({ type: 'codexUpsell', upsell });
  part.onMessage({ type: 'codexSpend', banner: { kind: 'reached', name: 'Acme gateway', resetsAt: SPEND_RESET } });
  const box = byClass(dock, 'cx-spend');
  assert.ok(box && box.classList.contains('reached'));
  assert.equal(box.children.some((c) => c && c.className && /codicon/.test(c.className)), false, 'no icon, as Codex\'s banner of the limit reached has none');
  assert.ok(byText(box, 'Acme gateway spending limit reached'));
  assert.ok(byText(box, `You can send again when the limit resets on ${SPEND_WHEN}, or ask your administrator to raise it.`));
  assert.equal(byClass(dock, 'cx-upsell-title') && dock.find((c) => c.classList.contains('cx-upsell') && !c.classList.contains('cx-spend')).hidden, true,
    'the backend\'s usage banner is held back while the provider\'s shows');
  byText(box, 'Check again').click();
  assert.deepEqual(posted.filter((m) => m.type === 'codexSpendRead'), [{ type: 'codexSpendRead', fresh: true }]);
  assert.ok(byClass(dock, 'cx-spend'), 'the banner stays until the host says otherwise');
  part.onMessage({ type: 'codexSpend', banner: null });
  assert.equal(byClass(dock, 'cx-spend'), null);
  assert.equal(dock.find((c) => c.classList.contains('cx-upsell')).hidden, false, 'and then the usage banner shows again');
});

test('a limit resets "now" once due, at a time of day within a day, else on a day, as Codex\'s /status says', () => {
  const now = new Date(2026, 11, 13, 9, 0).getTime();
  assert.equal(CX.resetText(now - 1000, now), 'now');
  assert.match(CX.resetText(now + 5 * 3600e3, now), /^2:00\sPM$/);
  assert.equal(CX.resetText(new Date(2026, 11, 16, 9, 0).getTime(), now), 'Dec 16');
});

test('the /status card lists five subagents, +N shows the rest and folds them again; a bar warns at 10% left', () => {
  const { part, dock } = makePart();
  part.onMessage({ type: 'codexStatus', now: Date.now(), status: { sessionId: 's', threadIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], context: null,
    limits: [{ label: '5 hour limit', remainingPercent: 15, resetsAt: 0 }, { label: 'Weekly limit', remainingPercent: 10, resetsAt: 0 }] } });
  const box = dock.find((c) => c.id === 'codexStatus');
  assert.ok(box, 'a card over the message box, as Codex draws its /status');
  const ids = () => box.all((c) => c.classList.contains('cx-status-id')).map((c) => c.textContent);
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd', 'e']);
  const more = byClass(box, 'cx-status-more');
  assert.equal(more.getAttribute('aria-label'), 'Show 2 more chats');
  assert.match(more.textContent, /^\+2/);
  more.click();
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  assert.equal(more.getAttribute('aria-label'), 'Collapse chat list');
  const fills = box.all((c) => c.classList.contains('cx-status-fill')).map((c) => c.classList.contains('low'));
  assert.deepEqual(fills, [false, true], '15% left is not low, 10% is');
});

const DENIALS = [{ reviewId: 'rv-2', action: 'rm -rf /var/tmp/ledger-cache', rationale: 'Not asked for.', riskLevel: 'high' }, { reviewId: 'rv-1', action: 'curl https://example.com', rationale: '' }];

test('a pick in /approve\'s list keeps it open, saying Recording approval…, every row waiting, until Codex answers', async () => {
  const { part, posted, menus, toasts } = makePart();
  part.onMessage({ type: 'codexDenials', denials: DENIALS });
  const menu = menus[0];
  let rows = part.rows(menu);
  assert.equal(rows[1].title, 'rm -rf /var/tmp/ledger-cache\nNot asked for.', 'its hover holds the whole action and reason');
  assert.equal(part.accept(menu, menu.items[0], ''), null);
  assert.equal(part.accept(menu, menu.items[1], ''), null, 'a second pick while one is recorded does nothing');
  assert.deepEqual(posted.filter((m) => m.type === 'codexApproveDenied'), [{ type: 'codexApproveDenied', reviewId: 'rv-2' }]);
  await settle();
  assert.equal(menus[menus.length - 1], menu, 'drawn again after chat.js closed it');
  rows = part.rows(menu);
  rows.forEach((r, i) => { if (i) r.parent = BODY; });
  assert.equal(rows[1].textContent, 'rm -rf /var/tmp/ledger-cacheRecording approval…');
  assert.deepEqual(rows.slice(1).map((r) => r.getAttribute('aria-disabled')), ['true', 'true']);
  part.onMessage({ type: 'codexApproveDone', reviewId: 'rv-2', ok: false, text: 'Could not record auto-review approval' });
  assert.deepEqual(toasts, [['danger', 'Could not record auto-review approval']]);
  assert.equal(menus[menus.length - 1], menu, 'a failure leaves the list open');
  rows = part.rows(menu);
  rows.forEach((r, i) => { if (i) r.parent = BODY; });
  assert.equal(rows[1].getAttribute('aria-disabled'), null, 'and usable again');
  part.accept(menu, menu.items[1], '');
  await settle();
  part.rows(menu).forEach((r) => { r.parent = BODY; });
  part.onMessage({ type: 'codexApproveDone', reviewId: 'rv-1', ok: true, text: 'Approval recorded' });
  assert.deepEqual(toasts[1], ['success', 'Approval recorded']);
  assert.equal(menus[menus.length - 1], null, 'a success closes the list');
});

test('Persistent mode\'s list names the models that take its effort, and the one picked is put on', () => {
  const { part, posted, menus } = makePart();
  part.onMessage({ type: 'codexPersistentModels', models: [{ model: 'gpt-next', name: 'GPT Next' }] });
  assert.equal(menus[0].kind, 'persistent');
  assert.equal(part.owns('persistent'), true);
  assert.deepEqual(part.rows(menus[0]).map((r) => r.textContent), ['GPT Next']);
  assert.equal(part.accept(menus[0], menus[0].items[0], '/persistent'), null);
  assert.deepEqual(posted.filter((m) => m.type === 'codexUsePersistent'), [{ type: 'codexUsePersistent', model: 'gpt-next' }]);
});

test('the Chat memories box: Use memories fixed once the chat started, Generate memories set for the chat, Done', () => {
  const { part, posted } = makePart();
  part.onMessage({ type: 'codexMemoriesOpen', use: true, generate: false });
  const box = BODY.find((c) => c.classList.contains('cx-mem'));
  assert.ok(box);
  for (const t of ['Chat memories', 'These switches apply to the current chat', 'Use memories', 'Cannot be changed after conversation has started', 'Generate memories',
    'Allow ChatGPT to use this chat when creating new memories later', 'Done']) assert.ok(byText(box, t), t);
  const [use, gen] = box.all((c) => c.classList.contains('cx-switch'));
  assert.deepEqual([use.disabled, use.getAttribute('aria-checked'), gen.disabled, gen.getAttribute('aria-checked')], [true, 'true', false, 'false']);
  gen.click();
  assert.deepEqual(posted.filter((m) => m.type === 'codexMemoryMode'), [{ type: 'codexMemoryMode', enabled: true }]);
  assert.equal(gen.disabled, true, 'it waits for Codex');
  part.onMessage({ type: 'codexMemoriesDone', use: true, generate: false, started: true });
  assert.deepEqual([gen.disabled, gen.getAttribute('aria-checked'), use.disabled], [false, 'false', true], 'and shows what Codex kept');
  byText(box, 'Done').click();
  assert.equal(BODY.find((c) => c.classList.contains('cx-mem')), null, 'Done closes it');
  part.onMessage({ type: 'codexMemoriesOpen', use: true, generate: true, started: false });
  const fresh = BODY.find((c) => c.classList.contains('cx-mem'));
  for (const t of ['These switches apply to the chat started from this composer', "Let ChatGPT bring existing memories into this chat's context"]) assert.ok(byText(fresh, t), t);
  const first = fresh.all((c) => c.classList.contains('cx-switch'))[0];
  assert.equal(first.disabled, false, 'before the first turn Use memories can change');
  first.click();
  assert.deepEqual(posted.filter((m) => m.type === 'codexMemoryMode').pop(), { type: 'codexMemoryMode', use: false });
  byText(fresh, 'Done').click();
});

test('the Chat memories box keeps the focus among its switches and Done while it is open, as Codex\'s dialog does, and Esc closes it wherever the focus is', () => {
  const was = global.document;
  const doc = { body: BODY, createElement: (tag) => fakeEl(tag), activeElement: null, listeners: {} };
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  doc.removeEventListener = (type, fn) => { doc.listeners[type] = (doc.listeners[type] || []).filter((f) => f !== fn); };
  global.document = doc;
  /* A key pressed where the focus is, sent to the document's keydown listeners. */
  const press = (key, shiftKey = false) => {
    const ev = { key, shiftKey, target: doc.activeElement, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
    for (const fn of [...(doc.listeners.keydown || [])]) fn(ev);
    return ev;
  };
  try {
    const { part, input } = makePart();
    const had = { keydown: (doc.listeners.keydown || []).length, focusin: (doc.listeners.focusin || []).length };
    part.onMessage({ type: 'codexMemoriesOpen', use: true, generate: false, started: false });
    const box = BODY.find((c) => c.classList.contains('cx-mem'));
    const [use, gen] = box.all((c) => c.classList.contains('cx-switch'));
    const done = byText(box, 'Done');
    const names = new Map([[use, 'Use memories'], [gen, 'Generate memories'], [done, 'Done']]);
    const went = (shift) => { const ev = press('Tab', shift); return [names.get(doc.activeElement) || 'outside', ev.defaultPrevented]; };
    assert.equal(doc.activeElement, done, 'Done has the focus as it opens');
    assert.deepEqual([went(false), went(false), went(false), went(false)], [['Use memories', true], ['Generate memories', true], ['Done', true], ['Use memories', true]],
      'Tab goes round its two switches and Done, from Done back to the first');
    assert.deepEqual([went(true), went(true), went(true), went(true)], [['Done', true], ['Generate memories', true], ['Use memories', true], ['Done', true]], 'and Shift+Tab back round them');
    input.focus();
    assert.equal(doc.activeElement, done, 'focus moved outside it goes back to the control that had it');
    doc.activeElement = BODY;
    press('Escape');
    assert.equal(BODY.find((c) => c.classList.contains('cx-mem')), null, 'Esc closes it with the focus outside it');
    assert.equal(doc.activeElement, input, 'and the message box has the focus');
    assert.deepEqual([(doc.listeners.keydown || []).length, (doc.listeners.focusin || []).length], [had.keydown, had.focusin], 'it lets go of the page\'s keys and focus');
  } finally { global.document = was; }
});

test('the usage banner Codex\'s backend gives: its title with the reset time, its links and buttons, and × when it may be dismissed', () => {
  const { part, dock, posted } = makePart({ now: () => new Date(2026, 11, 13, 9, 0).getTime() });
  const upsell = { type: 'plus_rate_limit_reached', title: 'You hit your limit until {time}', description: '', markdown: 'Upgrade for more, or [see plans](https://chatgpt.com/pricing).',
    resetAt: new Date(2026, 11, 16, 9, 0).getTime(), dismissible: true, scope: 'thread', model: '',
    ctas: [{ action: 'new_chat', label: 'New chat', url: '' }, { action: 'external_link', label: 'Upgrade', url: 'https://chatgpt.com/upgrade' },
      { action: 'external_link', label: 'See plans', url: 'https://chatgpt.com/pricing', placement: 'inline' }],
    dismissal: { key: '["reset","plus_rate_limit_reached"]', resetAt: new Date(2026, 11, 16, 9, 0).getTime() } };
  part.onMessage({ type: 'codexUpsell', upsell });
  const box = byClass(dock, 'cx-upsell');
  const day = new Date(2026, 11, 16, 9, 0).toLocaleString('en-US', { timeStyle: 'short', dateStyle: 'medium' });
  assert.ok(byText(box, `You hit your limit until ${day}`), 'another day\'s reset with its day and time, as Codex writes {time}');
  assert.equal(box.children[0].className, 'codicon codicon-dashboard', 'the usage icon');
  assert.equal(byText(box, 'see plans').getAttribute('href'), 'https://chatgpt.com/pricing');
  assert.deepEqual(box.all((c) => c.tagName === 'BUTTON' && !c.classList.contains('cx-icon-btn')).map((b) => [b.textContent, b.className]), [['New chat', 'secondary'], ['Upgrade', 'primary']],
    'a link in the words is not a button too');
  byText(box, 'Upgrade').click();
  byText(box, 'New chat').click();
  assert.deepEqual(posted.filter((m) => m.type === 'openLink' || m.type === 'pageCommand'), [{ type: 'openLink', href: 'https://chatgpt.com/upgrade' }, { type: 'pageCommand', name: 'new' }]);
  box.find((c) => c.getAttribute && c.getAttribute('aria-label') === 'Dismiss usage banner').click();
  assert.equal(byClass(dock, 'cx-upsell'), null);
  part.onMessage({ type: 'codexUpsell', upsell });
  assert.equal(byClass(dock, 'cx-upsell'), null, 'dismissed for this conversation');
  part.onMessage({ type: 'codexUpsell', upsell: { ...upsell, resetAt: upsell.resetAt + 3000, dismissal: { ...upsell.dismissal, resetAt: upsell.resetAt + 3000 } } });
  assert.equal(byClass(dock, 'cx-upsell'), null, 'a reset a few seconds off is the same one');
  part.onMessage({ type: 'codexUpsell', upsell: { ...upsell, resetAt: upsell.resetAt + 86400e3, dismissal: { ...upsell.dismissal, resetAt: upsell.resetAt + 86400e3 } } });
  assert.ok(byClass(dock, 'cx-upsell'), 'until the backend gives another');
});

test('the usage banner\'s {time} on the day of its reset is the time of day, written in its title and words but not in its markdown', () => {
  const now = new Date(2026, 11, 13, 9, 0).getTime();
  const at = new Date(2026, 11, 13, 17, 30).getTime();
  assert.equal(CX.upsellTime(at, now), new Date(at).toLocaleTimeString('en-US', { timeStyle: 'short' }));
  assert.equal(CX.upsellTime(0, now), '');
  const { part, dock } = makePart({ now: () => now });
  part.onMessage({ type: 'codexUpsell', upsell: { type: 'x', title: 'Back at {time}', description: 'Resets at {time}', markdown: '', resetAt: at, dismissible: false, ctas: [] } });
  const box = byClass(dock, 'cx-upsell');
  const t = CX.upsellTime(at, now);
  assert.ok(byText(box, `Back at ${t}`));
  assert.equal(byClass(box, 'cx-upsell-desc').textContent, `Resets at ${t}`);
  assert.equal(box.find((c) => c.getAttribute && c.getAttribute('aria-label') === 'Dismiss usage banner'), null, 'no × for a banner that may not be dismissed');
  part.onMessage({ type: 'codexUpsell', upsell: { type: 'x', title: 'Limit', description: '', markdown: 'Resets at {time}', resetAt: at, dismissible: false, ctas: [] } });
  assert.equal(byClass(byClass(dock, 'cx-upsell'), 'cx-upsell-desc').textContent, 'Resets at {time}', 'Codex renders the markdown as the backend gives it');
});

test('a usage banner put away under the backend\'s dismissal policy stays away whatever reset it names next', () => {
  const { part, dock } = makePart({ now: () => new Date(2026, 11, 13, 9, 0).getTime() });
  const upsell = { type: 'credits', title: 'Low on credits', description: '', markdown: '', resetAt: new Date(2026, 11, 14).getTime(), dismissible: true, scope: 'thread', policy: true, model: '',
    ctas: [], dismissal: { key: '["policy","credits",null,"thread","conv-1"]', resetAt: null } };
  part.onMessage({ type: 'codexUpsell', upsell });
  byClass(dock, 'cx-upsell').find((c) => c.getAttribute && c.getAttribute('aria-label') === 'Dismiss usage banner').click();
  part.onMessage({ type: 'codexUpsell', upsell: { ...upsell, resetAt: upsell.resetAt + 86400e3 * 7 } });
  assert.equal(byClass(dock, 'cx-upsell'), null);
  part.onMessage({ type: 'codexUpsell', upsell: { ...upsell, dismissal: { ...upsell.dismissal, key: '["policy","credits",null,"thread","conv-2"]' } } });
  assert.ok(byClass(dock, 'cx-upsell'), 'another conversation\'s is its own');
});

test('the Share feedback dialog turns into Codex\'s Feedback submitted box, with the ID and Copy feedback ID', () => {
  const copied = [];
  const opened = [];
  let closed = 0;
  const d = CX.feedbackDialog({ kinds: [{ id: 'bug', label: 'Bug' }], send() {}, learn() {}, closed: () => { closed++; }, copy: (t) => copied.push(t), open: (u) => opened.push(u) });
  BODY.append(d.cover);
  d.done({ ok: true, feedbackId: 'fb-made-up-1' });
  const box = d.cover.children[0];
  assert.ok(byText(box, 'Feedback submitted'));
  assert.equal(box.textContent.includes('Feedback submitted. If the problem persists, please open a GitHub issue or mention this id in an existing open issue:'), true);
  const issue = byText(box, 'open a GitHub issue');
  assert.equal(issue.href, 'https://github.com/openai/codex/issues/new?template=2-extension.yml&steps=Feedback%20ID%3A%20fb-made-up-1');
  issue.listeners.click[0]({ preventDefault() {} });
  assert.deepEqual(opened, [CX.feedbackIssueUrl('fb-made-up-1')]);
  assert.equal(byText(box, 'existing open issue').href, 'https://github.com/openai/codex/issues');
  assert.ok(byText(box, 'Feedback ID'));
  assert.ok(byText(box, 'fb-made-up-1'));
  box.find((c) => c.getAttribute && c.getAttribute('aria-label') === 'Copy feedback ID').click();
  assert.deepEqual(copied, ['fb-made-up-1']);
  byText(box, 'Dismiss').click();
  assert.equal(closed, 1, 'Dismiss closes it');
});

test('the slash menu titles Persistent mode, Approve, Memories and the speeds as Codex\'s composer does', () => {
  const CH = require('../../media/codex-chrome.js');
  assert.deepEqual(['persistent', 'approve', 'memories', 'fast', 'ultrafast'].map((name) => CH.slashTitle({ name })), ['Persistent mode', 'Approve', 'Memories', 'Fast', 'Ultrafast']);
});
