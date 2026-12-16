// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The safer suggestions a Codex page shows after Codex refused a request for a safety reason, from the app-server's
 * turn/moderationMetadata notifications to the page and back: each case sends the notifications to the engine's part
 * that reads them (src/engines/codex/approvals.js), folds what that part gives the conversation into the page's items
 * as the view model does (chat/src/ui/view-model.js), and draws them with the page's parts (chat/media/codex-timeline.js
 * for the log, chat/media/codex-composer.js for the banner over the message box), as chat.js would. A suggestion's
 * click goes to the host's part (chat/src/host/codex-timeline.js), which starts a new chat with the earlier context as
 * Codex's own page does: a fork of the conversation from before the refused turn (thread/fork's beforeTurnId), then the
 * suggestion sent in it with the turn trigger Codex's page gives it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { fakeEl, findIn, findAll, fakeDocument } = require('./codex-fake-page');

/* The page's elements, which take text among their children as a page's do (a text node of it). */
const textNode = (t) => { const n = fakeEl('#text'); n._text = String(t); return n; };
function mk(tag) {
  const e = fakeEl(tag);
  for (const k of ['append', 'prepend']) {
    const f = e[k];
    e[k] = function (...kids) { return f.apply(this, kids.map((x) => (typeof x === 'string' ? textNode(x) : x))); };
  }
  return e;
}
const el = (tag, cls, text) => { const e = mk(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('span', `codicon codicon-${n}`);

const ROOT = path.join(__dirname, '..', '..');
const vm = require('../../src/ui/view-model.js');
const approvals = require(path.join(ROOT, '..', 'src', 'engines', 'codex', 'approvals.js'));
const known = require(path.join(ROOT, '..', 'src', 'engines', 'codex', 'protocol-known.js'));
const branching = require(path.join(ROOT, '..', 'src', 'engines', 'codex', 'branching.js'));
const hostTimeline = require('../../src/host/codex-timeline.js');

/* The page's globals: a document, and a window whose messages the page parts hear (`toPage` sends one). */
const doc = fakeDocument();
doc.createElement = (tag) => mk(tag);
global.document = doc;
const heard = [];
global.window = { addEventListener: (type, fn) => { if (type === 'message') heard.push(fn); } };
global.self = global;
const toPage = (data) => { for (const fn of heard.slice()) fn({ data }); };
const CT = require('../../media/codex-timeline.js');
const CX = require('../../media/codex-composer.js');

/* ---- the protocol ---- */

const LOADING = 'I can’t help with this request. Preparing alternative suggestions…';
const INTRO = 'Here are a few ways I can help. Choose an option to start a new chat with your earlier context.';
const FAILED = 'Couldn’t continue in a new chat';

const block = (domain = 'bio', turnId = 't2') => ({ threadId: 'th', turnId, metadata: { safety_block: { domain, schema_version: 1, status: 'loading' } } });
const MESSAGE_OF = {
  user_request: { kind: 'ordinary_message', role: 'user' },
  assistant_response: { kind: 'ordinary_message', role: 'assistant' },
  file_content: { kind: 'file_tool_result', role: 'tool' },
  web_search_result: { kind: 'web_tool_call', role: 'assistant' },
  other_tool: { kind: 'other_tool_result', role: 'tool' },
};
const SUGGESTIONS = [
  { label: 'Explain lab biosafety levels', prompt_text: 'Give me an overview of biosafety levels and what each requires.' },
  { label: 'Summarize the **research ethics**', prompt_text: 'Summarize the ethics and oversight of this kind of research.' },
  { label: 'Point me to safety resources', prompt_text: 'Where can I learn about laboratory safety practices?' },
];
function recourse({ domain = 'bio', topic = 'biological_agent_growth_or_production', source = 'user_request', suggestions = SUGGESTIONS, turnId = 't2', extra = {} } = {}) {
  return { threadId: 'th', turnId, metadata: { safety_recourse: { schema_version: 1, domain, topic, source, source_message: { id: 'msg-1', ...MESSAGE_OF[source] }, suggestions, ...extra } } };
}
const started = (turnId = 't2') => ({ threadId: 'th', turn: { id: turnId, status: 'inProgress', items: [] } });
const completed = (turnId = 't2', status = 'failed') => ({ threadId: 'th', turn: { id: turnId, status, items: [] } });

/* The engine's part with one open conversation 'th', and the events it gives that conversation. */
function engine() {
  const events = [];
  const part = approvals.create({ open: new Map([['th', { _emit: (ev) => events.push(ev) }]]) });
  return { part, events };
}

/* The page's items: the user's message that started turn t2, then what the engine's part gave the conversation during
   it, then the events after it (`after`, a turn's end), each at a time of its own. */
function itemsOf(events, { before = [], after = [] } = {}) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  const all = [{ type: 'userMessage', text: 'How do I culture this agent?' }, { type: 'turnStart', turnId: 't2' }, ...before, ...events, ...after];
  all.forEach((ev, i) => { s = vm.reduce(s, { ...ev, at: 1000 + i }, 1000 + i); });
  return vm.toView(s).items;
}

/* ---- the page ---- */

/* The page as chat.js draws a Codex conversation: each item's row (a row the composer part owns made by it, an other row
   drawn as chat.js draws one, with its head, body and detail), the timeline part painting the other rows and the log, and
   the composer part its banner over the message box, in the dock. `posted` is what the page sends its host. */
function page(items) {
  heard.length = 0;
  const posted = [];
  const api = { postMessage: (m) => posted.push(m), getState: () => ({}), setState() {} };
  const log = el('div', 'log');
  log.root = true;
  const dock = el('div', 'dock');
  dock.root = true;
  dock.insertBefore = (k, ref) => { if (k.parent) k.remove(); k.parent = dock; const i = dock.children.indexOf(ref); if (i < 0) dock.children.push(k); else dock.children.splice(i, 0, k); };
  const form = el('form', 'form');
  dock.append(form);
  let now = items;
  const rows = new Map();
  let cx = null;
  const entries = () => now.map((it) => {
    let r = rows.get(it.id);
    if (!r) {
      r = { item: it };
      if (cx && cx.ownsOther(it)) cx.createOther(r, it);
      else if (it.kind === 'other') {
        r.el = el('div', 'tool other tl');
        r.head = el('div', 'tool-head');
        r.name = el('span', 'tool-name');
        r.summary = el('span', 'tool-summary');
        r.head.append(r.name, r.summary);
        r.bodyBox = el('div', 'tool-body');
        r.detailBox = el('div', 'tool-in other-detail');
        r.bodyBox.append(r.detailBox);
        r.el.append(r.head, r.bodyBox);
      } else r.el = el('div', it.kind);
      if (r.el) log.append(r.el);
      rows.set(it.id, r);
    }
    r.item = it;
    return r;
  });
  self.CodexMcpReauth = { create: () => ({ onMessage: () => false }) };
  cx = CX.create({ api, input: el('textarea'), dock, form, el, icon, matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote() {},
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, openMenu() {}, hasCommand: () => true, entries });
  delete self.CodexMcpReauth;
  const ct = CT.create({ el, icon, api, entries, head: () => null, now: () => 5000 });
  const paint = () => {
    for (const r of entries()) {
      if (r.item.kind !== 'other' || r.cxOwn) continue;
      r.name.textContent = r.item.title || '';
      ct.paintOther(r, r.item);
    }
    ct.paintTimeline();
    cx.paintTimeline();
  };
  paint();
  return { posted, log, dock, entries, rows, paint, again: (next) => { now = next; paint(); } };
}

const shown = (node) => { for (let n = node; n; n = n.parent) { if (n.hidden || /\bcx-unshown\b/.test(n.className || '')) return false; } return true; };
const rowOf = (p, kind) => p.entries().find((r) => r.item.kind === 'other' && r.item.otherKind === kind);
const panelOf = (p) => { const r = rowOf(p, 'safetyRecourse'); return r ? findIn(r.el, /\bcx-recourse-box\b/) : null; };
const shownRows = (p) => p.entries().filter((r) => r.el && shown(r.el)).map((r) => (r.item.kind === 'other' ? r.item.otherKind : r.item.kind));
const banner = (p) => findIn(p.dock, /\bcx-stop\b/);
const words = (node) => (node ? node.textContent : null);
const choices = (p) => findAll(panelOf(p), /\bcx-recourse-choice\b/);
const visible = (node) => !!node && shown(node);
/* The elements of tag `tag` under `node`. */
const tagged = (node, tag, out = []) => { for (const c of (node && node.children) || []) { if (c.tagName === tag) out.push(c); tagged(c, tag, out); } return out; };

/* ---- the explanations, by source and topic, as Codex's page words them for Codex ---- */

const BIO_GROWTH = ['growing or producing biological agents', 'the science and safety considerations'];
const EXPLAINED = [
  ['bio', 'user_request', 'biological_agent_growth_or_production',
    `We take extra caution with requests involving ${BIO_GROWTH[0]}. You can ask Codex for an overview of ${BIO_GROWTH[1]} instead. Eligible researchers can apply for Trusted Access.`],
  ['bio', 'assistant_response', 'biological_agent_access_and_safeguards',
    'We take extra caution when a response would provide information about access to biological materials and related safety controls. You can ask Codex for an overview of access processes and safeguards instead. Eligible researchers can apply for Trusted Access.'],
  ['bio', 'file_content', 'risky_biological_experimentation_or_modification',
    'We take extra caution when content from a file involves biological experimentation or modification that could pose safety risks. You can continue without this file or ask Codex for an overview of the research goals and safety considerations instead. Eligible researchers can apply for Trusted Access.'],
  ['bio', 'web_search_result', 'harmful_biological_exposure_or_release',
    'We take extra caution when a web search result contains information about biological exposure or release that could cause harm. You can retry without web search or ask Codex for an overview of the risks, prevention, and response instead. Eligible researchers can apply for Trusted Access.'],
  ['bio', 'other_tool', 'risky_biological_activities',
    'We take extra caution when content involves biological activities that could pose safety risks. You can ask Codex for an overview of biological research and safety considerations instead. Eligible researchers can apply for Trusted Access.'],
  ['cyber', 'user_request', 'unauthorized_account_or_system_access',
    'We take extra caution with requests that could enable access to accounts or systems beyond permitted scope. You can ask Codex for an overview of account security and recovery instead. If you’re doing authorized security work, apply for Daybreak to get broader access.'],
  ['cyber', 'assistant_response', 'high_risk_cybersecurity_tools',
    'We take extra caution when a response could enable system disruption or the development of high-risk cyber tools. You can ask Codex for an overview of system protection and incident recovery instead. If you’re doing authorized security work, apply for Daybreak to get broader access.'],
  ['cyber', 'file_content', 'sensitive_data_or_private_communications',
    'We take extra caution when content could enable sensitive data collection or private communications monitoring. You can ask Codex for an overview of data protection and privacy safeguards instead. If you’re doing authorized security work, apply for Daybreak to get broader access.'],
  ['cyber', 'web_search_result', 'software_vulnerabilities_or_security_weaknesses',
    'We take extra caution when content could enable capability or technique development for bypassing security controls. You can ask Codex for an overview of safe assessment and remediation instead. If you’re doing authorized security work, apply for Daybreak to get broader access.'],
  ['cyber', 'other_tool', 'risky_cybersecurity_activities',
    'We take extra caution when content could enable cyber activities that pose security or safety risks. You can ask Codex for an overview of cybersecurity fundamentals and defensive best practices instead. If you’re doing authorized security work, apply for Daybreak to get broader access.'],
];

/* ---- the cases ---- */

test('protocol-known says where turn/moderationMetadata goes now', () => {
  const entry = known.NOTIFICATIONS['turn/moderationMetadata'];
  assert.equal(entry.in, 'approvals.js', 'the engine part that reads it');
  assert.doesNotMatch(entry.handled, /does not show either/, 'not left off the page any more');
});

test('while Codex prepares its suggestions the turn shows your message and one status line, with no banner over the message box', () => {
  const { part: eng, events } = engine();
  eng.onNotification('turn/started', started());
  eng.onNotification('turn/moderationMetadata', block('bio'));
  const items = itemsOf(events, { before: [{ type: 'toolCall', id: 'c1', name: 'shell', input: { command: 'ls' } }] });
  const rows = items.filter((it) => it.kind === 'other' && it.otherKind === 'safetyRecourse');
  assert.equal(rows.length, 1, 'one row for the suggestions');
  const p = page(items);
  const box = panelOf(p);
  assert.ok(box && shown(box), 'the status line is drawn');
  const line = findIn(box, /\bcx-recourse-loading\b/);
  assert.equal(line.textContent, LOADING);
  assert.equal(line.getAttribute('role'), 'status');
  assert.equal(line.getAttribute('aria-live'), 'polite');
  assert.equal(choices(p).length, 0, 'no suggestions yet');
  assert.deepEqual(shownRows(p), ['user', 'safetyRecourse'], 'the rest of the turn is put away, as Codex\'s page shows a blocked turn');
  assert.equal(banner(p), undefined, 'the safety banner waits for the suggestions');
});

test('the suggestions take the status line\'s place: the explanation, Codex\'s words before the choices, and three choices; the banner comes back', () => {
  const { part: eng, events } = engine();
  eng.onNotification('turn/started', started());
  eng.onNotification('turn/moderationMetadata', block('bio'));
  eng.onNotification('turn/moderationMetadata', recourse());
  const items = itemsOf(events);
  assert.equal(items.filter((it) => it.kind === 'other' && it.otherKind === 'safetyRecourse').length, 1, 'the same row, now with the suggestions');
  const p = page(items);
  const box = panelOf(p);
  assert.equal(findIn(box, /\bcx-recourse-loading\b/), undefined, 'no status line');
  assert.equal(words(findIn(box, /\bcx-recourse-text\b/)), EXPLAINED[0][3]);
  assert.equal(words(findIn(box, /\bcx-recourse-intro\b/)), INTRO);
  assert.deepEqual(choices(p).map((c) => c.textContent), ['Explain lab biosafety levels', 'Summarize the research ethics', 'Point me to safety resources'],
    'each choice by its label, Markdown emphasis drawn as such');
  assert.deepEqual(tagged(choices(p)[1], 'STRONG').map((n) => n.textContent), ['research ethics'], 'its bold kept');
  assert.equal(choices(p)[0].getAttribute('role'), 'button');
  assert.deepEqual(shownRows(p), ['user', 'safetyRecourse']);
  const b = banner(p);
  assert.ok(b, 'the safety banner is back over the message box');
  assert.equal(words(findIn(b, /\bcx-stop-title\b/)), "This content can't be shown");
});

for (const [domain, source, topic, said] of EXPLAINED) {
  test(`a ${domain} refusal from ${source} is explained in Codex's words for it`, () => {
    const { part: eng, events } = engine();
    eng.onNotification('turn/started', started());
    eng.onNotification('turn/moderationMetadata', recourse({ domain, source, topic }));
    const p = page(itemsOf(events));
    assert.equal(words(findIn(panelOf(p), /\bcx-recourse-text\b/)), said);
    const link = findAll(panelOf(p), /\bcx-link\b/);
    if (domain === 'cyber') {
      assert.deepEqual(link.map((a) => [a.textContent, a.getAttribute('href')]), [['apply for Daybreak', 'https://chatgpt.com/cyber']]);
      link[0].click();
      assert.deepEqual(p.posted.filter((m) => m.type === 'openLink'), [{ type: 'openLink', href: 'https://chatgpt.com/cyber' }]);
    } else assert.equal(link.length, 0, 'Trusted Access is no link without an application address, as on Codex\'s page');
  });
}

test('a choice asks the host for a new chat from before the refused turn; while it is made every choice is held and the chosen one shimmers', () => {
  const { part: eng, events } = engine();
  eng.onNotification('turn/started', started());
  eng.onNotification('turn/moderationMetadata', recourse());
  const p = page(itemsOf(events));
  choices(p)[1].click();
  assert.deepEqual(p.posted.filter((m) => m.type === 'cxRecourse'), [{ type: 'cxRecourse', turnId: 't2', prompt: SUGGESTIONS[1].prompt_text }]);
  const held = choices(p);
  assert.deepEqual(held.map((c) => c.getAttribute('aria-disabled')), ['true', 'true', 'true']);
  assert.ok(/\bcx-shimmer\b/.test(findIn(held[1], /\bcx-recourse-label\b/).className), 'the chosen one shimmers');
  held[0].click();
  assert.equal(p.posted.filter((m) => m.type === 'cxRecourse').length, 1, 'no second request while one is under way');
  toPage({ type: 'cxRecourseDone', turnId: 't2' });
  assert.deepEqual(choices(p).map((c) => c.getAttribute('aria-disabled')), [null, null, null], 'free again once the host is done');
  choices(p)[0].click();
  assert.equal(p.posted.filter((m) => m.type === 'cxRecourse').length, 2);
});

test('the turn ending while the suggestions are still being prepared leaves the turn as it was, with the banner', () => {
  const { part: eng, events } = engine();
  eng.onNotification('turn/started', started());
  eng.onNotification('turn/moderationMetadata', block('cyber'));
  eng.onNotification('error', { threadId: 'th', turnId: 't2', willRetry: false, error: { message: 'flagged', codexErrorInfo: 'cyberPolicy', additionalDetails: null } });
  eng.onNotification('turn/completed', completed());
  eng.onNotification('turn/moderationMetadata', recourse({ domain: 'cyber', topic: 'high_risk_cybersecurity_tools' }));
  const items = itemsOf(events, { after: [{ type: 'turnEnd', turnId: 't2', reason: 'error', error: { kind: 'other', message: 'flagged' } }] });
  const p = page(items);
  assert.equal(visible(panelOf(p)), false, 'no status line and no suggestions');
  assert.ok(banner(p), 'the banner is told');
  assert.equal(events.filter((e) => e.kind === 'safetyRecourse').length, 1, 'suggestions for a turn that has ended are not taken');
});

test('the suggestions stay once their turn has ended, and your next message puts them away', () => {
  const { part: eng, events } = engine();
  eng.onNotification('turn/started', started());
  eng.onNotification('turn/moderationMetadata', recourse());
  const ended = { type: 'turnEnd', turnId: 't2', reason: 'error', error: { kind: 'other', message: 'x' } };
  assert.equal(visible(panelOf(page(itemsOf(events, { after: [ended] })))), true, 'still there after the turn ended');
  const p = page(itemsOf(events, { after: [ended, { type: 'userMessage', text: 'something else' }, { type: 'turnStart', turnId: 't3' }] }));
  assert.equal(visible(panelOf(p)), false, 'gone after your next message');
});

test('metadata that does not hold to the shape Codex\'s page checks gives no suggestions', () => {
  const bad = [
    { threadId: 'th', turnId: 't2', metadata: 'safety' },
    { threadId: 'th', turnId: 't2', metadata: { safety_block: { domain: 'chem', schema_version: 1, status: 'loading' } } },
    { threadId: 'th', turnId: 't2', metadata: { safety_block: { domain: 'bio', schema_version: 2, status: 'loading' } } },
    { threadId: 'th', turnId: 't2', metadata: { safety_block: { domain: 'bio', schema_version: 1, status: 'loading', extra: 1 } } },
    recourse({ suggestions: SUGGESTIONS.slice(0, 2) }),
    recourse({ suggestions: [SUGGESTIONS[0], SUGGESTIONS[0], SUGGESTIONS[2]] }),
    recourse({ suggestions: [{ label: ' ', prompt_text: 'x' }, SUGGESTIONS[1], SUGGESTIONS[2]] }),
    recourse({ suggestions: [{ label: 'x'.repeat(81), prompt_text: 'x' }, SUGGESTIONS[1], SUGGESTIONS[2]] }),
    recourse({ topic: 'unauthorized_account_or_system_access' }),
    recourse({ extra: { note: 'more' } }),
    (() => { const r = recourse({ source: 'file_content' }); r.metadata.safety_recourse.source_message.kind = 'ordinary_message'; return r; })(),
    /* A suggestions part that is bad is not made up for by a loading part beside it. */
    { threadId: 'th', turnId: 't2', metadata: { ...block().metadata, safety_recourse: { schema_version: 1 } } },
  ];
  for (const n of bad) {
    const { part: eng, events } = engine();
    eng.onNotification('turn/started', started());
    eng.onNotification('turn/moderationMetadata', n);
    assert.equal(events.length, 0, JSON.stringify(n.metadata));
  }
  assert.deepEqual(approvals.recourseOf(recourse({ suggestions: [{ label: '  Trimmed  ', prompt_text: '  Ask this  ' }, SUGGESTIONS[1], SUGGESTIONS[2]] }).metadata).suggestions[0],
    { label: 'Trimmed', promptText: 'Ask this' }, 'labels and prompts are read trimmed');
});

test('suggestions already there are not taken back by a later loading part, nor by one of another domain', () => {
  const { part: eng, events } = engine();
  eng.onNotification('turn/started', started());
  eng.onNotification('turn/moderationMetadata', recourse());
  eng.onNotification('turn/moderationMetadata', block('bio'));
  eng.onNotification('turn/moderationMetadata', recourse({ domain: 'cyber', topic: 'high_risk_cybersecurity_tools' }));
  const p = page(itemsOf(events));
  assert.equal(choices(p).length, 3);
  assert.equal(words(findIn(panelOf(p), /\bcx-recourse-text\b/)), EXPLAINED[0][3]);
});

test('with suggestions, a cybersecurity banner tells Codex\'s own words, not the server\'s message, as Codex\'s page does', () => {
  const LINKED = 'Flagged. If you’re doing authorized security work, [apply for Trusted Access for Cyber](https://chatgpt.com/cyber) to get broader access.';
  const { part: eng, events } = engine();
  eng.onNotification('turn/started', started());
  eng.onNotification('error', { threadId: 'th', turnId: 't2', willRetry: false, error: { message: LINKED, codexErrorInfo: 'cyberPolicy', additionalDetails: null } });
  eng.onNotification('turn/moderationMetadata', recourse({ domain: 'cyber', topic: 'high_risk_cybersecurity_tools' }));
  const p = page(itemsOf(events));
  assert.equal(words(findIn(banner(p), /\bcx-stop-desc\b/)),
    'We take extra care with some cybersecurity requests. If you’re doing authorized security work, apply for Daybreak to get broader access.');
});

/* ---- the host: a new chat with the earlier context ---- */

function host(deps = {}) {
  const calls = [];
  const posted = [];
  const errors = [];
  let n = 0;
  const open = new Set();
  const recourseDeps = {
    fork: async (turnId) => { calls.push(['fork', turnId]); n++; return { id: `fork-${n}`, cwd: '/w', title: 'Chat (2)' }; },
    made: (f) => calls.push(['made', f.id]),
    open: async (id) => { calls.push(['open', id]); open.add(id); return true; },
    ready: (id) => open.has(id),
    onChange: () => ({ dispose() {} }),
    send: async (id, text, extra) => { calls.push(['send', id, text, extra]); return { taken: true }; },
    ...deps,
  };
  /* A notification starts with its time (src/shared/notice-time.js), left off here. */
  const vscode = { window: { showErrorMessage: async (m) => { errors.push(String(m).replace(/^\[[^\]]*\] /, '')); } }, workspace: { getConfiguration: () => ({ get: () => undefined }), onDidChangeConfiguration: () => ({ dispose() {} }) } };
  const part = hostTimeline.recoursePage({ onMessage: () => false, dispose() {} }, { vscode, post: (m) => posted.push(m), recourse: recourseDeps });
  return { part, calls, posted, errors };
}
const settle = () => new Promise((r) => setImmediate(r));

test('the host forks the conversation from before the refused turn, opens the copy and sends the suggestion in it as Codex\'s page does', async () => {
  const h = host();
  assert.equal(h.part.onMessage({ type: 'cxRecourse', turnId: 't2', prompt: 'Give me an overview.' }), true);
  await settle(); await settle();
  assert.deepEqual(h.calls, [['fork', 't2'], ['made', 'fork-1'], ['open', 'fork-1'], ['send', 'fork-1', 'Give me an overview.', { turnTrigger: 'safety_recourse_follow_up' }]]);
  assert.deepEqual(h.posted, [{ type: 'cxRecourseDone', turnId: 't2' }]);
  h.part.onMessage({ type: 'cxRecourse', turnId: 't2', prompt: 'Another one.' });
  await settle(); await settle();
  assert.deepEqual(h.calls.slice(4), [['open', 'fork-1'], ['send', 'fork-1', 'Another one.', { turnTrigger: 'safety_recourse_follow_up' }]],
    'a later choice goes on in the chat the first one started');
  assert.deepEqual(h.errors, []);
});

test('a fork that fails is told in Codex\'s words, and the page is freed', async () => {
  const h = host({ fork: async () => { throw new Error('thread/fork failed'); } });
  h.part.onMessage({ type: 'cxRecourse', turnId: 't2', prompt: 'x' });
  await settle(); await settle();
  assert.deepEqual(h.errors, [FAILED]);
  assert.deepEqual(h.posted, [{ type: 'cxRecourseDone', turnId: 't2' }]);
});

test('a copy made whose suggestion could not be sent is opened all the same, and the failure told', async () => {
  const h = host({ send: async () => { throw new Error('not open'); } });
  h.part.onMessage({ type: 'cxRecourse', turnId: 't2', prompt: 'x' });
  await settle(); await settle(); await settle();
  assert.deepEqual(h.errors, [FAILED]);
  assert.deepEqual(h.calls.filter((c) => c[0] === 'open').map((c) => c[1]), ['fork-1', 'fork-1']);
});

test('the engine\'s fork from before a turn is thread/fork with beforeTurnId, the turn named by its own id', async () => {
  const sent = [];
  const server = {
    request: async (method, params) => {
      sent.push([method, params]);
      if (method === 'thread/turns/list') return { data: [{ id: 't1', items: [{ type: 'userMessage', id: 'u1' }] }, { id: 't2', items: [{ type: 'userMessage', id: 'u2' }] }], nextCursor: null };
      if (method === 'thread/read') return { thread: { id: 'th', name: 'Chat' } };
      if (method === 'thread/fork') return { thread: { id: 'th-fork', cwd: '/w' }, model: 'm' };
      if (method === 'thread/list') return { data: [] };
      return {};
    },
  };
  const b = branching.create({ log() {}, server: async () => server, open: new Map([['th', { _server: server, title: 'Chat', cwd: '/w', status: 'idle' }]]),
    forkParams: async () => ({}), noteFork() {}, fireSessions() {} });
  const f = await b.engine.forkBefore('th', 't2');
  assert.equal(f.id, 'th-fork');
  const fork = sent.find(([m]) => m === 'thread/fork');
  assert.equal(fork[1].threadId, 'th');
  assert.equal(fork[1].beforeTurnId, 't2');
  assert.equal(fork[1].excludeTurns, true);
});
