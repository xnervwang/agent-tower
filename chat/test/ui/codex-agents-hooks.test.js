// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's sub-agents and Review hooks, as Codex's own page has them: the background agents panel over the
 * message box and the "@" menu's Agents (media/codex-agents.js, src/host/codex-agents.js), and the Review hooks button
 * with its dialog (media/codex-hooks.js, src/host/codex-hooks.js); how the page loads them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const AG = require('../../media/codex-agents.js');
const HK = require('../../media/codex-hooks.js');
const CX = require('../../media/codex-composer.js');
const { createCodexAgents, agentsForPage } = require('../../src/host/codex-agents');
const { createCodexHooks, hooksForPage } = require('../../src/host/codex-hooks');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const settle = () => new Promise((r) => setTimeout(r, 10));

/* A small stand-in for the elements the parts make: children, classes, attributes, listeners and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
    title: '', type: '', _text: '', style: {}, checked: false,
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get parentNode() { return this.parent; },
    get firstChild() { return this.children[0] || null; },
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
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    replaceWith(k) { const p = this.parent; if (!p) return; const i = p.children.indexOf(this); if (k.parent) k.remove(); k.parent = p; p.children.splice(i, 1, k); this.parent = null; },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    fire(t, ev = {}) { for (const fn of this.listeners[t] || []) fn({ target: this, preventDefault() {}, stopPropagation() {}, ...ev }); },
    click() { if (!this.disabled) this.fire('click'); },
    focus() {},
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
    all(pred, out = []) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) out.push(c); c.all(pred, out); } return out; },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);
const has = (c) => (x) => x.classList.contains(c);

function pagePart(make) {
  const posted = [];
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  const tools = el('div', 'tools');
  dock.append(form);
  const part = make({ api: { postMessage: (m) => posted.push(m) }, el, icon, dock, form, tools, input: { focus() {} } });
  return { part, posted, dock, form, tools };
}

/* A turn of the log: the call that started each sub-agent of `ids`, in turn `turn`. */
const spawned = (turn, ids) => ids.map((id, i) => ({ item: { id: `call-${turn}-${i}`, kind: 'tool', turn, child: { childId: id, status: 'running' } } }));
const AGENTS = [
  { id: 'th-a', name: 'Avicenna', role: 'explorer', model: 'gpt-5.5', status: 'active', linesAdded: 3, linesRemoved: 1 },
  { id: 'th-b', name: 'Banneker', role: null, model: null, status: 'done' },
  { id: 'th-c', name: 'Curie', role: 'worker', status: 'done' },
];

test('the background agents panel: how many, the rows of the latest turn\'s sub-agents with what each is doing, Stop all', () => {
  const { part, posted, dock, form } = pagePart(AG.create);
  part.onMessage({ type: 'codexAgents', agents: AGENTS, canStop: true });
  part.paint([...spawned('t1', ['th-c']), ...spawned('t2', ['th-a', 'th-b'])]);
  const box = dock.children.find(has('cx-agents'));
  assert.ok(box, 'over the message box');
  assert.equal(dock.children.indexOf(box), dock.children.indexOf(form) - 1);
  const toggle = box.find(has('cx-agents-toggle'));
  assert.deepEqual([toggle.textContent, toggle.getAttribute('aria-expanded'), toggle.getAttribute('aria-label')], ['2 background agents', 'false', 'Expand background agent details']);
  assert.equal(box.find(has('cx-agents-list')).hidden, true, 'closed at first');
  toggle.click();
  const open = dock.children.find(has('cx-agents'));
  assert.equal(open.find(has('cx-agents-toggle')).textContent, '2 background agents (@ to tag agents)');
  const rows = open.all(has('cx-agents-row'));
  assert.deepEqual(rows.map((r) => [r.find(has('cx-agents-name')).textContent, r.find(has('cx-agents-state')).textContent]), [['Avicenna', 'is working'], ['Banneker', 'is done']],
    'the sub-agents the latest turn started, in what Codex lists, each with what it is doing');
  assert.equal(rows[0].find(has('cx-agents-state')).classList.contains('working'), true, 'one at work shimmers');
  assert.equal(rows[0].title, 'explorer\nUses gpt-5.5', 'its role and model on hover');
  rows[0].click();
  assert.deepEqual(posted.pop(), { type: 'openConversation', sourceId: 'codex', sessionId: 'th-a' }, 'a row opens its sub-agent');
  const stop = open.find(has('cx-agents-stop'));
  assert.deepEqual([stop.getAttribute('aria-label'), stop.title], ['Stop all', 'Stop all subagents in this chat']);
  stop.click();
  assert.deepEqual(posted.pop(), { type: 'codexStopAgents' });
  assert.equal(dock.children.find(has('cx-agents')).find(has('cx-agents-stop')).disabled, true, 'busy while they stop');
  part.onMessage({ type: 'codexStopAgentsDone', ok: true });
  assert.equal(dock.children.find(has('cx-agents')).find(has('cx-agents-stop')).disabled, false);
});

test('the panel shows while the latest turn started a named sub-agent or one still runs, and not while a request waits', () => {
  assert.equal(AG.panelOf(AGENTS, [], false).shown, false, 'no sub-agent of the latest turn, none to stop');
  assert.deepEqual([AG.panelOf(AGENTS, [], true).shown, AG.panelOf(AGENTS, [], true).count], [true, 1], 'one still runs and can be stopped');
  const items = spawned('t1', ['th-b']).map((e) => e.item);
  assert.equal(AG.panelOf(AGENTS, items, false).shown, true);
  assert.equal(AG.panelOf(AGENTS, [...items, { kind: 'permission', decision: null }], false).shown, false, 'hidden while an approval waits');
  assert.equal(AG.summary(1, false), '1 background agent');
  assert.deepEqual([...AG.startedInLatest([{ turn: 't1', child: { childId: 'x' } }, { turn: 't2', kind: 'subagent', childId: 'y' }])], ['y']);
});

test('the "@" menu has an Agents section: the sub-agents by name and role, at most five without words, a pick tagged as @<name>', () => {
  const many = Array.from({ length: 7 }, (_, i) => ({ id: `t${i}`, name: `Agent${i}`, role: i === 3 ? 'reviewer' : 'worker', status: 'done' }));
  assert.equal(CX.agentItems(many, '').length, CX.AGENTS_SHOWN, 'five without words');
  assert.deepEqual(CX.agentItems(many, 'review').map((a) => [a.group, a.name, a.description]), [['Agents', 'Agent3', 'reviewer']], 'by its role');
  assert.deepEqual(CX.agentItems(many, '@agent6').map((a) => a.name), ['Agent6'], 'by @<name>');
  assert.deepEqual(CX.agentItems([{ id: 'a', name: 'Avicenna', status: 'active' }, { id: 'b', name: 'Bose', status: 'done' }], 'thinking').map((a) => a.name), ['Avicenna'], 'by what it is doing');
  const items = CX.atItems(CX.plusItems({ adds: { files: true } }), '', null, { agents: many.slice(0, 2) });
  assert.deepEqual(items.map((i) => [i.group, i.name]), [['Add', 'Files and folders'], ['Agents', 'Agent0'], ['Agents', 'Agent1']]);

  const posted = [];
  const part = CX.create({ api: { postMessage: (m) => posted.push(m) }, el, icon, images: () => false, input: { dispatchEvent() {} }, refresh() {} });
  const put = part.accept({ kind: 'at', token: { start: 4, end: 7, query: 'Av' } }, { kind: 'agent', name: 'Avicenna', agent: { id: 'th-a', name: 'Avicenna' } }, 'Ask @Av');
  assert.deepEqual(put, { text: 'Ask @Avicenna ', caret: 14 });
  assert.deepEqual(part.take('Ask @Avicenna to check'), [], 'it stays in the words alone');
});

test('the host sends the conversation\'s sub-agents, again as they change, and stops them for Stop all', async () => {
  let list = [{ id: 'th-a', title: 'Avicenna', dot: 'working', role: 'explorer', model: 'gpt-5.5' }, { id: 'th-b', title: 'Banneker', dot: 'stopped' }];
  const said = [];
  let stopped = 0;
  const fns = [];
  const conversation = { id: 'c1', subagents: async () => list, stopSubagents: async () => { stopped++; }, on: (fn) => { fns.push(fn); return () => {}; } };
  const subs = [];
  const engine = { onDidChangeSubagents: (fn) => { subs.push(fn); return { dispose() {} }; } };
  const h = createCodexAgents({ conversation, engine: () => engine, post: (m) => said.push(m) });
  await h.ready();
  assert.deepEqual(said.pop(), { type: 'codexAgents', canStop: true, agents: [
    { id: 'th-a', name: 'Avicenna', role: 'explorer', model: 'gpt-5.5', status: 'active', linesAdded: 0, linesRemoved: 0 },
    { id: 'th-b', name: 'Banneker', role: null, model: null, status: 'done', linesAdded: 0, linesRemoved: 0 }] });
  list = [{ id: 'th-a', title: 'Avicenna', dot: 'stopped' }];
  subs[0]({ sessionId: 'other' });
  await settle();
  assert.equal(said.length, 0, 'another conversation\'s change is not this one\'s');
  subs[0]({ sessionId: 'c1' });
  await settle();
  assert.deepEqual(said.pop().agents.map((a) => a.status), ['done']);
  fns[0]({ type: 'subagent', childId: 'th-a' });
  await settle();
  assert.equal(said.pop().type, 'codexAgents', 'and on a subagent event of its own');
  assert.equal(h.onMessage({ type: 'codexStopAgents' }), true);
  await settle();
  assert.deepEqual([stopped, said.find((m) => m.type === 'codexStopAgentsDone')], [1, { type: 'codexStopAgentsDone', ok: true }]);
  const none = createCodexAgents({ conversation: { id: 'c2', subagents: async () => [] }, engine: () => null, post: (m) => said.push(m) });
  await none.ready();
  assert.equal(said.pop().canStop, false, 'Stop all only where the conversation can stop its sub-agents');
  assert.deepEqual(agentsForPage([{ title: 'no id' }, { id: 'x', title: '@Named\nmore', dot: 'waiting' }]).map((a) => [a.name, a.status]), [['Named', 'active']]);
  h.dispose();
});

const HOOKS = [
  { key: 'b', eventName: 'preToolUse', trustStatus: 'untrusted', source: 'project', command: 'echo b', matcher: 'Bash', statusMessage: 'Check commands' },
  { key: 'a', eventName: 'stop', trustStatus: 'modified', source: 'plugin', pluginId: 'wp@m', command: 'echo a' },
];

test('Review hooks: a button with a yellow dot while hooks wait for trust, saying how many', () => {
  const { part, tools } = pagePart(HK.create);
  part.onMessage({ type: 'codexHooks', hooks: [] });
  assert.equal(tools.children.length, 0, 'none without such hooks');
  part.onMessage({ type: 'codexHooks', hooks: HOOKS.slice(0, 1) });
  const btn = tools.find(has('cx-hooks-btn'));
  assert.deepEqual([btn.getAttribute('aria-label'), btn.title, !!btn.find(has('cx-hooks-dot'))], ['Review hooks', 'Review hooks · 1 needs approval', true]);
  part.onMessage({ type: 'codexHooks', hooks: HOOKS });
  assert.equal(btn.title, 'Review hooks · 2 need approval');
  assert.deepEqual([HK.hookTitle(HOOKS[0], 0), HK.hookTitle(HOOKS[1], 1)], ['1 - Check commands', 'Hook 2']);
});

test('the Review hooks dialog: each hook with New or Modified and Details, then Not now, Allow all and Allow selected', () => {
  const was = global.document;
  const body = el('body');
  global.document = { body, createElement: (t) => fakeEl(t) };
  try {
    const { part, posted } = pagePart(HK.create);
    part.onMessage({ type: 'codexHooks', hooks: HOOKS });
    part.open();
    const cover = body.children[0];
    const box = cover.find(has('cx-hk'));
    assert.deepEqual([box.getAttribute('role'), box.getAttribute('aria-label'), box.find(has('cx-hk-title')).textContent], ['dialog', 'Review hooks', 'Review hooks']);
    const rows = box.all(has('cx-hk-row'));
    assert.deepEqual(rows.map((r) => [r.find(has('cx-hk-words')).textContent, r.find(has('cx-hk-badge')).textContent]), [['1 - Check commands', 'New'], ['Hook 2', 'Modified']]);
    const buttons = box.find(has('cx-hk-foot')).children.filter((c) => c.tagName === 'BUTTON').map((b) => [b.textContent, b.disabled]);
    assert.deepEqual(buttons, [['Not now', false], ['Allow all', false], ['Allow selected', true]], 'Allow selected waits for a pick');
    assert.equal(box.find(has('cx-hk-later')).textContent, 'You can change this later in settings');
    const detail = rows[0].find(has('cx-hk-detail'));
    assert.equal(detail.hidden, true);
    rows[0].find(has('cx-hk-more')).click();
    assert.deepEqual([detail.hidden, detail.all(has('cx-hk-value')).map((v) => v.textContent)], [false, ['This project', 'PreToolUse', 'Bash', 'echo b']], 'Details: where it comes from, its event, matcher and command');
    rows[0].fire('click', { target: rows[0] });
    const allow = box.find(has('cx-hk-foot')).children.find((c) => c.textContent === 'Allow selected');
    assert.equal(allow.disabled, false, 'a click on the row picks it');
    allow.click();
    assert.deepEqual(posted.pop(), { type: 'codexTrustHooks', keys: ['b'] });
    part.onMessage({ type: 'codexHooksDone', ok: false, error: 'failed' });
    assert.equal(box.find(has('cx-hk-error')).textContent, 'Could not allow hooks');
    box.find(has('cx-hk-foot')).children.find((c) => c.textContent === 'Allow all').click();
    assert.deepEqual(posted.pop(), { type: 'codexTrustHooks', keys: ['b', 'a'] });
    part.onMessage({ type: 'codexHooksDone', ok: false, error: 'overridden' });
    assert.match(box.find(has('cx-hk-error')).textContent, /^Another config layer overrides these hook settings/);
    allow.click();
    part.onMessage({ type: 'codexHooksDone', ok: true });
    assert.equal(body.children.length, 0, 'closed once they are allowed');
    part.open();
    body.children[0].find(has('cx-hk-settings')).click();
    assert.deepEqual([posted.pop(), body.children.length], [{ type: 'codexHooksSettings' }, 0], 'settings opens Codex Settings at its Hooks');
  } finally { global.document = was; }
});

test('the host lists the folder\'s hooks waiting for trust and trusts the ones picked with the hash Codex gave', async () => {
  const listed = [
    { key: 'p', eventName: 'preToolUse', enabled: true, isManaged: false, trustStatus: 'untrusted', currentHash: 'h-p', source: 'project' },
    { key: 'o', eventName: 'stop', enabled: true, isManaged: false, trustStatus: 'trusted', currentHash: 'h-o' },
    { key: 'm', eventName: 'stop', enabled: true, isManaged: true, trustStatus: 'untrusted', currentHash: 'h-m' },
    { key: 'f', eventName: 'stop', enabled: false, isManaged: false, trustStatus: 'modified', currentHash: 'h-f' },
    { key: 'c', eventName: 'stop', enabled: true, isManaged: false, trustStatus: 'modified', currentHash: 'h-c' },
  ];
  assert.deepEqual(hooksForPage(listed).map((h) => h.key), ['c', 'p'], 'on, not managed, new or changed; by key');
  const said = [], writes = [], runs = [];
  let changed = null;
  const engine = {
    hookList: async (o) => ({ hooks: listed, asked: o }),
    setHookState: async (o) => { writes.push(o); return { status: 'ok' }; },
    onDidChangeCodexSettings: (fn) => { changed = fn; return { dispose() {} }; },
  };
  const vscode = { commands: { executeCommand: async (...a) => { runs.push(a); } } };
  const h = createCodexHooks({ conversation: { id: 'c1', cwd: '/w' }, engine: () => engine, post: (m) => said.push(m), vscode });
  await h.ready();
  assert.deepEqual(said.pop().hooks.map((x) => x.key), ['c', 'p']);
  h.onMessage({ type: 'codexTrustHooks', keys: ['p', 'unknown'] });
  await settle();
  assert.deepEqual(writes, [{ sessionId: 'c1', cwd: '/w', hooks: [{ key: 'p', trustedHash: 'h-p' }] }]);
  assert.deepEqual(said.find((m) => m.type === 'codexHooksDone'), { type: 'codexHooksDone', ok: true });
  said.length = 0;
  changed({ what: 'hooks' });
  await settle();
  assert.equal(said.pop().type, 'codexHooks', 'read again when Codex\'s hooks change');
  engine.setHookState = async () => { throw new Error('Another layer of Codex\'s configuration overrides this setting, so writing it to config.toml changes nothing'); };
  h.onMessage({ type: 'codexTrustHooks', keys: ['c'] });
  await settle();
  assert.deepEqual(said.find((m) => m.type === 'codexHooksDone'), { type: 'codexHooksDone', ok: false, error: 'overridden' });
  h.onMessage({ type: 'codexHooksSettings' });
  assert.deepEqual(runs, [['agentTower.chat.openCodexSettings', { sessionId: 'c1', section: 'hooks' }]]);
  h.dispose();
});

test('a Codex page loads both parts before codex-composer.js, which makes them and hands them their messages', () => {
  assert.ok(pageAt('codex-agents.js') > 0 && pageAt('codex-agents.js') < pageAt('codex-composer.js'));
  assert.ok(pageAt('codex-hooks.js') > 0 && pageAt('codex-hooks.js') < pageAt('codex-composer.js'));
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.js'), 'utf8');
  assert.match(page, /self\.CodexAgents \? self\.CodexAgents\.create\(deps\) : null/);
  assert.match(page, /self\.CodexHooks \? self\.CodexHooks\.create\(deps\) : null/);
  const host = fs.readFileSync(path.join(ROOT, 'src', 'host', 'codex-composer.js'), 'utf8');
  assert.match(host, /agents\.ready\(\); hookReview\.ready\(\);/);
});
