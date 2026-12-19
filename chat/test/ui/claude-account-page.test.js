// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code page shows of its account, as Claude Code's panel does (media/claude-extras.js): the Account and
 * usage dialog with the panel's figures and words, the Report a problem box, and the sign-in page over the conversation
 * while Claude Code has no sign-in.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../../media/claude-extras.js');

/* ---------- a document just large enough for the part ---------- */

function makeDocument() {
  const docListeners = { capture: {}, bubble: {} };
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.dataset = {};
      this.listeners = {};
      this.className = '';
      this.hidden = false;
      this.title = '';
      this.disabled = false;
      this.value = '';
      this.style = {};
      this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
    all(t, out = []) { for (const c of this.childNodes) { if (t(c)) out.push(c); c.all(t, out); } return out; }
    querySelectorAll(sel) { return this.all(sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase()); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    fire(type, extra = {}) {
      const ev = Object.assign({ type, target: this, stopped: false, defaultPrevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.defaultPrevented = true; } }, extra);
      for (const fn of docListeners.capture[type] || []) fn(ev);
      for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(ev);
      if (!ev.stopped) for (const fn of docListeners.bubble[type] || []) fn(ev);
      return ev;
    }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; (m[k] = m[k] || []).push(fn); },
    removeEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; m[k] = (m[k] || []).filter((x) => x !== fn); },
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}

function page({ now = () => Date.parse('2026-12-15T12:00:00Z') } = {}) {
  const doc = makeDocument();
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const tools = el('div');
  const spacer = el('span', 'spacer');
  tools.append(spacer);
  const dock = el('div');
  const form = el('form');
  dock.append(form);
  doc.body.append(dock);
  const input = el('textarea');
  const posted = [];
  const links = [];
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input, modelBtn: el('button'), now,
    mode: () => 'default', openLink: (u) => links.push(u), notice: () => {} });
  return { doc, cl, dock, form, input, posted, links };
}
const byClass = (root, cls) => root.querySelector(`.${cls}`);
const texts = (root, cls) => root.querySelectorAll(`.${cls}`).map((n) => n.textContent);
const NOW = Date.parse('2026-12-15T12:00:00Z');

/* ---------- the panel's figures ---------- */

test('times, amounts and counts are written as Claude Code\'s panel writes them', () => {
  assert.deepEqual([0, 42000, 185000, 3723000, 2 * 86400000 + 4 * 3600000 + 5 * 60000].map(X.durationText), ['0s', '42s', '3m 5s', '1h 2m 3s', '2d 4h 5m']);
  assert.deepEqual([X.costText(0.1234), X.costText(1.234), X.costText(0.5, 2), X.costText(0)], ['$0.1234', '$1.23', '$0.50', '$0.0000']);
  assert.deepEqual([999, 1000, 1234, 99999, 1234567].map(X.countText), ['999', '1.0k', '1.2k', '100.0k', '1.2m']);
  assert.equal(X.tokensLine({ inputTokens: 12345, outputTokens: 340, cacheReadInputTokens: 0, cacheCreationInputTokens: 1000, webSearchRequests: 2 }),
    '12.3k input, 340 output, 0 cache read, 1.0k cache write, 2 web search');
  assert.deepEqual([X.planName('max_5x'), X.planName('Claude Max'), X.planName('pro')], ['Max 5x', 'Claude Max', 'Pro']);
  assert.equal(X.resetText(NOW + 30000, false, NOW), 'soon');
  assert.match(X.resetText(NOW + 3 * 3600000, false, NOW), /^at \d{1,2}:\d{2} [AP]M$/);
  assert.match(X.resetText(NOW + 3 * 3600000, true, NOW), /^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2} at \d{1,2}:\d{2} [AP]M$/, 'a weekly window names its day');
});

/* The engine's details for a Bedrock conversation after a turn (src/engines/claude/account.js detailsOf). */
const BEDROCK = { sessionId: 's1', title: 'Fix the build', signIn: { method: 'bedrock', label: 'Amazon Bedrock', plan: '' },
  account: { email: '', organization: '', subscriptionType: '' }, figures: { costUsd: 1.5, apiMs: 65000, wallMs: 3723000, added: 1200, removed: 3 },
  models: [{ model: 'claude-opus-4-7', inputTokens: 1234, outputTokens: 50, cacheReadInputTokens: 100000, cacheCreationInputTokens: 0, webSearchRequests: 0, costUsd: 1.4 },
    { model: 'claude-haiku-4-5', inputTokens: 10, outputTokens: 2, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, webSearchRequests: 0, costUsd: 0.001 }],
  subscription: '', limits: [], at: NOW - 1000 };

test('a sign-in that pays by use shows the session\'s cost, times, lines and models', () => {
  const v = X.usageView(BEDROCK, NOW);
  assert.deepEqual(v.account, [['Sign-in', 'Amazon Bedrock']]);
  assert.equal(v.usage.kind, 'session');
  assert.deepEqual(v.usage.rows, [['Estimated cost', '$1.50'], ['API time', '1m 5s'], ['Elapsed time', '1h 2m 3s'], ['Lines changed', '1,200 added, 3 removed']]);
  assert.deepEqual(v.usage.models.map((m) => [m.label, m.cost]), [['Opus 4.7', '$1.40'], ['Haiku 4.5', '$0.0010']], 'the panel\'s model names; two decimals over half a dollar in all, else four');
  assert.equal(v.manage, false);
});

test('Usage by model names a model as the panel does, and adds up the ids of one name', () => {
  const name = X.usageModelName;
  assert.equal(name('claude-opus-5-5'), 'Opus 5.5');
  assert.equal(name('global.anthropic.claude-opus-5-5[1m]'), 'Opus 5.5 (1M)');
  assert.equal(name('claude-haiku-4-5-20251001'), 'Haiku 4.5');
  assert.equal(name('us.anthropic.claude-sonnet-4-20250514-v1:0'), 'Sonnet 4');
  assert.equal(name('claude-opus-4-6-fast'), 'Opus 4.6 Fast');
  assert.equal(name('claude-fable-5-2'), 'Fable 5.2');
  assert.equal(name('claude-3-5-sonnet-20241022'), 'claude-3-5-sonnet-20241022', 'the version before the family is shown as reported');
  assert.equal(name('claude-opus-5-5-preview'), 'claude-opus-5-5-preview', 'more after the version than the panel reads');
  assert.equal(name('gpt-6'), 'gpt-6');
  const two = { ...BEDROCK, models: [BEDROCK.models[0], { ...BEDROCK.models[0], model: 'global.anthropic.claude-opus-4-7', inputTokens: 6, costUsd: 0.1 }, BEDROCK.models[1]] };
  const v = X.usageView(two, NOW);
  assert.deepEqual(v.usage.models.map((m) => [m.label, m.cost]), [['Opus 4.7', '$1.50'], ['Haiku 4.5', '$0.0010']]);
  assert.equal(v.usage.models[0].tokens, '1.2k input, 100 output, 200.0k cache read, 0 cache write', 'the tokens of both ids');
});

test('a claude.ai sign-in shows its plan and its usage bars, with Manage usage on claude.ai', () => {
  const v = X.usageView({ ...BEDROCK, signIn: { method: 'claudeAi', label: 'claude.ai', plan: 'max' }, account: { email: 'a@example.com', organization: 'Org', subscriptionType: '' },
    figures: { ...BEDROCK.figures, costUsd: null }, subscription: 'max', limits: [{ label: '5-hour limit', window: 'five_hour', percent: 42.7, resetsAt: NOW + 3600000, level: 'normal' },
      { label: 'Weekly limit', window: 'seven_day', percent: 100, resetsAt: NOW + 3 * 86400000, level: 'full' }] }, NOW);
  assert.deepEqual(v.account, [['Email', 'a@example.com'], ['Plan', 'Claude Max']], 'no Organization for a Max plan');
  assert.equal(v.usage.kind, 'limits');
  assert.deepEqual(v.usage.bars.map((b) => [b.label, b.percent, b.level]), [['5-hour limit', 42.7, ''], ['Weekly limit', 100, 'full']]);
  assert.match(v.usage.bars[0].reset, /^at /, 'the 5-hour window, by its key, says no day');
  assert.match(v.usage.bars[1].reset, / at /);
  assert.deepEqual(v.usage.bars.map((b) => b.left), ['1h', '3d'], 'and how long until each resets, as the panel\'s new look writes it');
  assert.equal(v.manage, true);
  const none = X.usageView({ ...BEDROCK, signIn: { method: 'claudeAi', label: 'claude.ai', plan: '' }, figures: null, limits: [] }, NOW);
  assert.deepEqual(none.usage, { kind: 'none', text: 'Plan limits aren’t available for this sign-in method.' });
  assert.equal(X.usageView({ ...BEDROCK, figures: null, at: 0 }, NOW).usage.kind, 'notYet', 'before the program reported any usage');
});

test('/usage opens the Account and usage dialog, which asks for the details and draws them', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'usage' });
  const cover = byClass(p.doc.body, 'cl-cover');
  assert.equal(byClass(cover, 'cl-dialog-title').textContent, 'Account and usage');
  assert.equal(byClass(cover, 'cl-usage-loading').textContent, 'Loading usage data…');
  assert.deepEqual(p.posted.find((m) => m.type === 'claudeDialog'), { type: 'claudeDialog', kind: 'usage', seq: 1 });
  p.cl.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 1, state: 'ready', data: BEDROCK });
  assert.deepEqual(texts(cover, 'cl-section-title'), ['Account', 'Usage']);
  assert.deepEqual(cover.querySelectorAll('.cl-section-title').map((h) => h.classList.contains('cl-spoken')), [true, true], 'Account and Usage for a screen reader alone, as the panel\'s new look');
  assert.ok(byClass(cover, 'cl-usage-account').classList.contains('cl-rows'));
  assert.deepEqual(texts(byClass(cover, 'cl-usage-session'), 'cl-label'), ['Estimated cost', 'API time', 'Elapsed time', 'Lines changed']);
  const byModel = byClass(cover, 'cl-usage-models-title');
  assert.deepEqual([byModel.textContent, byModel.getAttribute('role'), byModel.getAttribute('aria-level')], ['Usage by model', 'heading', '6']);
  assert.deepEqual(cover.querySelectorAll('.cl-usage-model').map((r) => r.childNodes[0].textContent), ['Opus 4.7', 'Haiku 4.5']);
  assert.deepEqual(texts(cover, 'cl-label').slice(0, 5), ['Sign-in', 'Estimated cost', 'API time', 'Elapsed time', 'Lines changed']);
  assert.equal(byClass(cover, 'cl-usage-sub').textContent, 'Session');
  assert.equal(cover.querySelectorAll('.cl-usage-model').length, 2);
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'usage' });
  p.cl.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 2, state: 'ready', data: null, error: 'Claude Code has not started yet.' });
  assert.equal(byClass(p.doc.body, 'cl-dialog-message').textContent, 'Couldn’t load usage data: Claude Code has not started yet.');
});

test('while Claude Code is asked for the figures, the dialog shows the account at once and Loading usage data… in place of the figures, as the panel\'s chat dialog does', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'usage' });
  const cover = byClass(p.doc.body, 'cl-cover');
  assert.deepEqual([texts(cover, 'cl-usage-loading'), texts(cover, 'cl-label')], [['Loading usage data…'], []], 'before the host has said the account, Loading usage data… alone');
  const known = [{ label: '5-hour limit', window: 'five_hour', percent: 30, resetsAt: NOW + 3600000, level: 'normal' }];
  const kept = { ...BEDROCK, signIn: { method: 'claudeAi', label: 'claude.ai', plan: '' }, account: { email: 'a@example.com', organization: 'Org', subscriptionType: '' }, figures: null,
    subscription: 'max', limits: [], known };
  p.cl.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 1, state: 'loading', data: kept });
  const account = byClass(cover, 'cl-usage-account');
  assert.deepEqual([texts(account, 'cl-label'), texts(account, 'cl-value')], [['Email', 'Plan'], ['a@example.com', 'Claude Max']], 'the account the engine already knows');
  assert.deepEqual([texts(cover, 'cl-usage-loading'), cover.querySelectorAll('.cl-usage-bar').length, cover.querySelectorAll('.cl-dialog-message').length], [['Loading usage data…'], 0, 0],
    'and Loading usage data… in place of the figures, with none of the windows the meter holds, as the panel gives its chat dialog none');
  const use = cover.querySelectorAll('.cl-section')[1];
  assert.deepEqual(use.childNodes.map((n) => n.className), ['cl-section-title cl-spoken', 'cl-help cl-usage-loading', 'cl-link'], 'then Manage usage on claude.ai, as the panel has it under the words');
  p.cl.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 1, state: 'ready', again: true, data: { ...kept, limits: known } });
  assert.deepEqual([texts(cover, 'cl-usage-loading'), cover.querySelectorAll('.cl-usage-bar').length], [['Loading usage data…'], 0], 'a window an event moves meanwhile does not end the wait');
  p.cl.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 1, state: 'ready', data: { ...kept, limits: [{ ...known[0], percent: 40 }] } });
  assert.deepEqual([texts(cover, 'cl-usage-loading'), texts(cover, 'cl-usage-pct'), texts(byClass(cover, 'cl-usage-account'), 'cl-value')], [[], ['40%'], ['a@example.com', 'Claude Max']],
    'the answer takes its place');
  p.cl.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 1, state: 'loading', data: kept });
  assert.deepEqual([texts(cover, 'cl-usage-loading'), texts(cover, 'cl-usage-pct')], [[], ['40%']], 'what the host knew before is not shown again once the answer came');
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'usage' });
  p.cl.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 2, state: 'loading', data: { ...BEDROCK, figures: null } });
  assert.deepEqual([texts(byClass(p.doc.body, 'cl-usage-account'), 'cl-label'), texts(p.doc.body, 'cl-usage-loading'), texts(p.doc.body, 'cl-link')], [['Sign-in'], ['Loading usage data…'], []],
    'a sign-in that pays by use: its Sign-in row, and no Manage usage');
});

test('a claude.ai sign-in\'s bars show the percent used and when they reset, and Manage usage opens claude.ai', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'usage' });
  p.cl.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 1, state: 'ready', data: { ...BEDROCK, signIn: { method: 'claudeAi', label: 'claude.ai', plan: '' },
    subscription: 'pro', limits: [{ label: '5-hour limit', window: 'five_hour', percent: 42.7, resetsAt: NOW + 3600000 + 30 * 60000, level: 'normal' },
      { label: 'Weekly limit', window: 'seven_day', percent: 86, resetsAt: 0, level: 'high' }] } });
  const cover = byClass(p.doc.body, 'cl-cover');
  assert.deepEqual([texts(cover, 'cl-usage-label'), texts(cover, 'cl-usage-pct')], [['5-hour limit', 'Weekly limit'], ['42%', '86%']]);
  assert.equal(byClass(cover, 'cl-usage-fill').style.width, '42.7%');
  assert.match(byClass(cover, 'cl-usage-reset').textContent, /^Resets at \d{1,2}:\d{2} [AP]M in 1h 30m$/, 'when it resets, then how long until then');
  assert.deepEqual(texts(cover, 'cl-usage-left'), [' in 1h 30m'], 'the time left in a part of its own, which the page sets after a dot; none for a bar with no reset time');
  assert.deepEqual(cover.querySelectorAll('.cl-usage-bar').map((b) => b.dataset.level || ''), ['', 'high'], 'a bar the engine grades near its limit carries its level');
  const manage = cover.querySelectorAll('.cl-link').find((a) => a.textContent === 'Manage usage on claude.ai');
  manage.fire('click');
  assert.deepEqual(p.links, ['https://claude.ai/settings/usage']);
});

/* On a Claude Code page, media/claude-look.css gives the dialog the same layout as the current Claude Code panel.
   The dialog is 426px wide. The page visually clips the Account and Usage headings and places the sign-in value
   6.5em from its label. It aligns the session figures to the right and uses "Usage by model" as a heading. */
test('the Account and usage dialog is laid out as the panel\'s new look', () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'claude-look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (sel) => {
    const q = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`(?:^|\\})\\s*${q}\\s*\\{([^}]*)\\}`).exec(css);
    assert.ok(m, sel);
    return m[1];
  };
  const P = 'body:not([data-agent="Codex"]) ';
  assert.match(rule(`${P}.cl-cover > .cl-dialog-box.cl-usage-box`), /width: min\(426px, calc\(100vw - 32px\)\);/);
  const spoken = rule(`${P}.cl-usage-box .cl-section-title.cl-spoken`);
  for (const d of ['position: absolute;', 'overflow: hidden;', 'clip-path: inset(50%);', 'width: 1px;', 'height: 1px;']) assert.ok(spoken.includes(d), d);
  assert.match(rule(`${P}.cl-usage-box .cl-rows.cl-usage-account`), /grid-template-columns: min\(40%, 6\.5em\) 1fr;/);
  assert.match(rule(`${P}.cl-usage-box .cl-rows.cl-usage-session`), /grid-template-columns: max-content minmax\(0, 1fr\);/);
  assert.match(rule(`${P}.cl-usage-box .cl-usage-session > .cl-value`), /text-align: end;/);
  assert.match(rule(`${P}.cl-usage-box .cl-usage-models-title`), /font-weight: 600;/);
  const reset = rule(`${P}.cl-usage-box .cl-usage-reset`);
  for (const d of ['display: flex;', 'flex-wrap: wrap;', 'column-gap: 1em;']) assert.ok(reset.includes(d), `a bar's reset line: ${d}`);
  const dot = rule(`${P}.cl-usage-box .cl-usage-left::before`);
  for (const d of ['content: "\\00B7" / "";', 'position: absolute;', 'right: 100%;', 'width: 1em;']) assert.ok(dot.includes(d), `the dot before the time left: ${d}`);
  assert.match(rule(`${P}.cl-usage-box .cl-usage-bar[data-level] .cl-usage-pct`), /color: var\(--cc-meter-ink\);\s*font-weight: 600;/);
  assert.match(rule(`${P}.cl-usage-box .cl-usage-bar[data-level] .cl-usage-fill`), /background: var\(--cc-meter-bar\);/);
  assert.match(rule(`${P}.cl-usage-box .cl-usage-bar[data-level="high"]`), /--cc-meter-bar: var\(--cc-warning-accent\);\s*--cc-meter-ink: var\(--cc-warning-accent\);/,
    'near its limit, the warning colour');
  assert.match(rule(`${P}.cl-usage-box .cl-usage-bar[data-level="full"]`), /--cc-meter-bar: var\(--cc-error-mark\);\s*--cc-meter-ink: var\(--cc-error-text\);/,
    'at its limit, the error colours');
  const extras = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'claude-extras.css'), 'utf8');
  assert.ok(!/\.cl-usage-bar\.full/.test(extras), 'no bar is drawn in the warning colour just for being at 100%');
});

/* ---------- Report a problem ---------- */

const FEEDBACK = { offered: true, savesLocally: true, title: 'Feedback', placeholder: 'Describe a problem or an idea (optional)',
  hint: 'Nothing is sent. Your feedback is saved on this computer as one file.', button: 'Save report' };

test('/feedback opens the box with the words typed after it; Ctrl+Enter sends them and closes the box at once', async () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'feedback', text: 'the diff is empty', feedback: FEEDBACK });
  const cover = byClass(p.doc.body, 'cl-cover');
  assert.equal(byClass(cover, 'cl-dialog-title').textContent, 'Feedback');
  const area = byClass(cover, 'cl-feedback-text');
  assert.deepEqual([area.value, area.placeholder], ['the diff is empty', 'Describe a problem or an idea (optional)']);
  assert.equal(p.posted.filter((m) => m.type === 'claudeDialog').length, 0, 'the box needs nothing from the host to open');
  assert.equal(byClass(cover, 'cl-help').textContent, FEEDBACK.hint);
  assert.deepEqual(cover.querySelectorAll('.cl-action').map((b) => b.textContent), ['Cancel', 'Save report']);
  area.value = 'the diff is empty after a rename';
  area.fire('input');
  area.fire('keydown', { key: 'Enter', ctrlKey: true });
  const op = p.posted.find((m) => m.type === 'claudeOp');
  assert.deepEqual([op.kind, op.text], ['feedbackSubmit', 'the diff is empty after a rename']);
  assert.equal(byClass(p.doc.body, 'cl-cover'), null, 'the box closes as soon as they are sent, as the panel\'s does, with no Saving… in it');
  p.cl.onMessage({ type: 'claudeOpDone', seq: op.seq, kind: 'feedbackSubmit', ok: true, data: { feedbackId: 'f1', notice: 'Saved', bundlePath: '/h/.claude/feedback-bundles/f1.zip' } });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'feedback', text: '', feedback: FEEDBACK });
  assert.equal(byClass(p.doc.body, 'cl-feedback-text').value, '', 'what was sent is not kept');
});

test('a report that does not go keeps its words for the next time, with no box opened for it; Esc closes the box and keeps them', async () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'feedback', text: 'slow', feedback: { ...FEEDBACK, learnMoreUrl: 'https://example.com/privacy' } });
  const cover = byClass(p.doc.body, 'cl-cover');
  assert.ok(cover.querySelectorAll('.cl-link').some((a) => a.textContent === 'Learn more'));
  cover.querySelectorAll('.cl-action')[1].fire('click');
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  const op = p.posted.find((m) => m.type === 'claudeOp');
  p.cl.onMessage({ type: 'claudeOpDone', seq: op.seq, kind: 'feedbackSubmit', ok: true, data: { error: 'your organization does not accept feedback' } });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(byClass(p.doc.body, 'cl-cover'), null, 'the host says why in a notification');
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'feedback', text: '', feedback: FEEDBACK });
  const area = byClass(p.doc.body, 'cl-feedback-text');
  assert.equal(area.value, 'slow');
  area.value = 'slow to load';
  area.fire('input');
  p.input.fire('keydown', { key: 'Escape' });
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'feedback', text: '', feedback: FEEDBACK });
  assert.equal(byClass(p.doc.body, 'cl-feedback-text').value, 'slow to load');
});

/* ---------- the sign-in page ---------- */

test('with no sign-in the sign-in page covers the conversation; its Claude.ai subscription goes to the host, and the page goes when the host says so', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeSignIn', needed: true });
  const box = p.doc.body.querySelector('.signin-root');
  assert.ok(box && box.hidden === false, 'the whole page');
  assert.equal(p.dock.inert, true, 'the conversation under it takes no focus');
  assert.equal(byClass(box, 'signin-logo').getAttribute('aria-label'), 'Sign in to Claude Code');
  assert.equal(byClass(box, 'signin-question').textContent, 'How do you want to sign in?');
  p.cl.onMessage({ type: 'claudeSignIn', needed: true, failed: true });
  assert.equal(p.doc.body.querySelectorAll('.signin-root').length, 1, 'one page');
  assert.equal(byClass(box, 'signin-error').textContent, 'The last request was refused.Select Cancel to see why. If your sign-in expired, sign in again.Troubleshooting');
  byClass(box, 'signin-method').querySelector('BUTTON').fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeSignIn'), [{ type: 'claudeSignIn' }]);
  p.cl.onMessage({ type: 'claudeSignIn', needed: false });
  assert.equal(box.hidden, true);
  assert.equal(p.dock.inert, false, 'the conversation is back');
  assert.equal(p.doc.activeElement, p.input, 'with the focus in the message box');
  p.cl.onMessage({ type: 'claudeSignIn', needed: true });
  box.querySelectorAll('BUTTON').find((b) => b.textContent === 'Cancel').fire('click');
  assert.equal(box.hidden, true, 'Cancel puts it away');
  assert.deepEqual(p.posted.pop(), { type: 'claudeSignInClose' });
});
