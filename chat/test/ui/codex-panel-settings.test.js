// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex Settings tab against Codex's own settings page: General's Speed row and the host that reads and writes it,
 * Personalization's Codex instructions box, the Skills tab of MCP servers and Plugins, the Servers list when only
 * plugins bring servers, and the load issues a source of hooks counts. The page (media/codex-settings.js) runs on the
 * stand-in DOM of home-dom.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Doc } = require('./home-dom');
const S = require('../../media/codex-settings.js');
const fake = require('../host/fake-vscode');
const { createCodexSettings } = require('../../src/host/codex-settings-panel');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.css'), 'utf8');

/* The page on a stand-in DOM: what it posted, and a way to give it a message from the host. */
function page() {
  const doc = new Doc();
  for (const id of ['nav', 'main']) { const e = doc.createElement(id === 'nav' ? 'nav' : 'main'); e.id = id; doc.body.append(e); }
  const listeners = [];
  const posted = [];
  const win = {
    document: doc,
    navigator: { platform: 'Linux x86_64' },
    Node: { [Symbol.hasInstance]: (x) => !!x && (x.nodeType === 1 || x.nodeType === 3) },
    acquireVsCodeApi: () => ({ postMessage: (m) => posted.push(m) }),
    addEventListener: (type, fn) => listeners.push({ type, fn }),
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
  };
  doc.defaultView = win;
  S.run(win);
  const say = (data) => { for (const l of listeners.filter((x) => x.type === 'message')) l.fn({ data }); };
  const main = doc.getElementById('main');
  const rowOf = (title) => main.querySelectorAll('.row').find((r) => { const t = r.querySelector('.row-title'); return t && t.textContent === title; }) || null;
  return { doc, main, posted, say, rowOf };
}

const GENERAL = { reviewDelivery: 'inline', followUp: 'queue', contextMeter: true, send: 'enter', threeSends: true, language: 'auto', platform: 'linux' };

test('General has Codex\'s Speed row under Review delivery while Codex offers a speed besides standard', () => {
  const p = page();
  p.say({ type: 'section', section: 'general', data: { ...GENERAL, speed: { tiers: [{ id: 'priority', name: 'Fast', description: '1.5x speed, increased usage', kind: 'fast' }], selected: null } } });
  const speed = p.rowOf('Speed');
  assert.ok(speed, 'a Speed row');
  assert.equal(speed.querySelector('.row-desc').textContent, 'Choose how quickly Codex runs across chats, subagents, and compaction', 'Codex\'s words, the agent named Codex as everywhere on the page');
  const titles = p.main.querySelectorAll('.row-title').map((t) => t.textContent);
  assert.deepEqual(titles.slice(0, 3), ['App language', 'Review delivery', 'Speed'], 'after Review delivery, before the Composer group');
  const pick = speed.querySelector('button.pick');
  assert.deepEqual([pick.textContent, pick.getAttribute('aria-label'), pick.getAttribute('aria-haspopup')], ['Standard', 'Speed: Standard', 'menu'], 'a small button with the speed in use');
  pick.click();
  const items = () => p.main.querySelectorAll('.menu .choice');
  assert.deepEqual(items().map((i) => [i.querySelector('.choice-name').textContent, (i.querySelector('.choice-desc') || { textContent: '' }).textContent, i.getAttribute('aria-checked')]),
    [['Standard', 'Default speed', 'true'], ['Fast', 'faster speed, increased usage', 'false']], 'Standard first, then each speed with the words Codex\'s Speed menu gives it');
  assert.equal(pick.getAttribute('aria-expanded'), 'true');
  items()[1].click();
  assert.deepEqual(p.posted.filter((m) => m.type === 'setGeneral').pop(), { type: 'setGeneral', key: 'speed', value: 'priority' });
  assert.equal(p.main.querySelector('.menu'), null, 'the list closes on a pick');

  p.say({ type: 'section', section: 'general', data: { ...GENERAL, speed: { tiers: [{ id: 'priority', name: 'Fast', kind: 'fast' }, { id: 'ultrafast', name: 'Ultrafast', description: 'The fastest', kind: 'ultrafast' }], selected: 'ultrafast' } } });
  const again = p.rowOf('Speed').querySelector('button.pick');
  assert.equal(again.textContent, 'Ultrafast');
  again.click();
  assert.deepEqual(items().map((i) => i.getAttribute('aria-checked')), ['false', 'false', 'true']);
  p.main.querySelector('.menu').dispatchEvent(p.doc.event('keydown', { key: 'Escape' }));
  assert.equal(p.main.querySelector('.menu'), null, 'Escape closes the list');
  const send = p.rowOf('Send message').querySelector('button.pick');
  assert.equal(send.textContent, 'Enter', 'Send message too is a small button with the way in use');
  for (const speedless of [null, { tiers: [], selected: null }, undefined]) {
    p.say({ type: 'section', section: 'general', data: { ...GENERAL, ...(speedless === undefined ? {} : { speed: speedless }) } });
    assert.equal(p.rowOf('Speed'), null, `no Speed row for ${JSON.stringify(speedless)}`);
  }
});

/* The host's tab with an engine that offers `tiers`, recording the speed it is asked to write. */
function host(tiers, { available = true, selected = null, fail = '' } = {}) {
  const { vscode } = fake.create();
  const posts = [];
  vscode.window.createWebviewPanel = () => ({
    webview: { html: '', postMessage: async (m) => { posts.push(m); return true; }, onDidReceiveMessage: () => ({ dispose() {} }), asWebviewUri: (u) => u, cspSource: 'x' },
    onDidDispose: () => ({ dispose() {} }), reveal() {}, dispose() {},
  });
  const written = [];
  const asked = [];
  const engine = {
    serviceTiers: async (o) => { asked.push(o); return { available, model: 'm', tiers, selected, saved: null, defaultTier: null, profile: null }; },
    setServiceTier: async (o) => { if (fail) throw new Error(fail); written.push(o.tier); },
  };
  const s = createCodexSettings({ vscode, extensionUri: vscode.Uri.file('/x'), engine: () => engine, channels: () => [], conversation: () => null, folder: () => '/w',
    openConfig: async () => {} });
  s.open({});
  const general = () => posts.filter((m) => m.type === 'section' && m.section === 'general').pop();
  return { s, posts, written, asked, general, notice: () => posts.filter((m) => m.type === 'notice').pop() };
}

test('the sections are listed with their names, as Codex\'s page lists them, and the button above folds them to their icons', () => {
  const p = page();
  const nav = p.doc.getElementById('nav');
  const fold = () => nav.querySelector('.nav-fold');
  const names = () => nav.querySelectorAll('.nav-item').map((b) => b.textContent);
  assert.deepEqual(names(), ['General', 'Configuration', 'Personalization', 'MCP servers', 'Hooks', 'Plugins']);
  assert.deepEqual([fold().getAttribute('aria-label'), fold().title], ['Collapse settings navigation', 'Collapse settings navigation']);
  assert.equal(nav.querySelectorAll('.nav-item')[0].title, '', 'no tooltip while the name shows');
  fold().click();
  assert.deepEqual(names(), ['', '', '', '', '', ''], 'folded: only the icons');
  assert.deepEqual([fold().getAttribute('aria-label'), nav.classList.contains('folded'), nav.querySelectorAll('.nav-item')[2].title], ['Expand settings navigation', true, 'Personalization']);
  fold().click();
  assert.equal(names()[0], 'General');
});

test('a title drawn as Codex\'s tooltip is described by its control while it shows, and goes when the list is drawn again or hidden', () => {
  const p = page();
  const observers = new Set();
  p.doc.defaultView.MutationObserver = class {
    constructor(fn) { this.fn = fn; }
    observe() { observers.add(this); }
    disconnect() { observers.delete(this); }
  };
  const changed = () => { for (const o of [...observers]) o.fn([]); };
  const over = (n) => n.dispatchEvent(p.doc.event('mouseover'));
  const tip = () => p.doc.querySelector('.cs-tip');
  const fold = () => p.doc.querySelector('.nav-fold');
  const first = fold();
  over(first);
  assert.equal(tip().hidden, false, 'the pointer on the list\'s fold shows its title as the tip');
  assert.equal(tip().textContent, 'Collapse settings navigation');
  assert.ok(tip().id, 'the tip has an id');
  assert.equal(first.getAttribute('aria-describedby'), tip().id, 'and the fold refers to it');
  over(p.main);
  assert.equal(tip().hidden, true);
  assert.equal(first.getAttribute('aria-describedby'), null, 'the fold refers to it no more once the pointer leaves');
  assert.equal(first.getAttribute('title'), 'Collapse settings navigation', 'and has its title back');
  over(first);
  p.main.append(p.doc.createElement('div'));
  changed();
  assert.equal(tip().hidden, false, 'a change elsewhere in the page leaves it');
  p.doc.querySelectorAll('.nav-item')[1].click();
  changed();
  assert.notEqual(fold(), first, 'a section picked draws the list again');
  assert.equal(tip().hidden, true, 'which takes away the tip of the fold it drew before');
  over(fold());
  assert.equal(tip().hidden, false);
  p.doc.getElementById('nav').hidden = true;
  changed();
  assert.equal(tip().hidden, true, 'hiding the list takes it away too');
});

test('only Hooks has a reload button in its heading, Codex\'s Reload hooks', () => {
  const p = page();
  const reloads = (section) => { p.say({ type: 'show', section }); return p.main.querySelectorAll('.head .icon-btn').map((b) => b.getAttribute('aria-label')); };
  assert.deepEqual(reloads('hooks'), ['Reload hooks']);
  for (const section of ['configuration', 'personalization', 'mcp', 'plugins']) assert.deepEqual(reloads(section), [], section);
});

test('the host gives General the speeds Codex offers the tab\'s Codex, and Speed writes the one picked through Codex', async () => {
  const t = host([{ id: 'priority', name: 'Fast', description: '1.5x speed, increased usage', kind: 'fast' }]);
  await t.s.onMessage({ type: 'ready' });
  assert.deepEqual(t.general().data.speed, { tiers: [{ id: 'priority', name: 'Fast', description: '1.5x speed, increased usage', kind: 'fast' }], selected: null });
  assert.deepEqual(t.asked.pop(), { cwd: '/w' }, 'for the folder of the tab\'s Codex');
  await t.s.onMessage({ type: 'setGeneral', key: 'speed', value: 'priority' });
  await t.s.onMessage({ type: 'setGeneral', key: 'speed', value: '' });
  await t.s.onMessage({ type: 'setGeneral', key: 'speed', value: 'warp' });
  assert.deepEqual(t.written, ['priority', null], 'a speed Codex offers, or standard; none it does not');

  const none = host([], { available: true });
  await none.s.onMessage({ type: 'ready' });
  assert.equal(none.general().data.speed, null, 'no speed besides standard: no row');
  const off = host([{ id: 'priority', name: 'Fast', kind: 'fast' }], { available: false });
  await off.s.onMessage({ type: 'ready' });
  assert.equal(off.general().data.speed, null, 'a sign-in Codex offers no speeds for');

  const bad = host([{ id: 'priority', name: 'Fast', kind: 'fast' }], { fail: 'config is read-only' });
  await bad.s.onMessage({ type: 'ready' });
  await bad.s.onMessage({ type: 'setGeneral', key: 'speed', value: 'priority' });
  assert.equal(bad.notice().section, 'general');
  assert.match(bad.notice().text, /config is read-only/);
});

test('Personalization has Codex\'s Codex instructions box: AGENTS.md\'s text to edit, with Save, and no source or preview', () => {
  const p = page();
  p.say({ type: 'show', section: 'personalization' });
  p.say({ type: 'section', section: 'personalization', data: { instructions: { path: '/h/AGENTS.md', contents: '# Be brief' }, memories: { available: false } } });
  const head = p.main.querySelector('.instructions-head');
  assert.equal(head.querySelector('h2').textContent, 'Codex instructions');
  assert.deepEqual(head.querySelectorAll('button').map((b) => b.textContent).filter((w) => w !== 'Learn more'), ['Save']);
  const box = p.main.querySelector('textarea.instructions');
  assert.ok(box, 'the text itself, to edit');
  assert.deepEqual([box.value, box.getAttribute('aria-label'), box.rows], ['# Be brief', 'Codex instructions', 7]);
  assert.equal(p.main.querySelector('.preview'), null);
  const src = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  assert.doesNotMatch(src, /View source|View preview|markdownit/);
});

test('the Skills tab counts and lists the skills of the user, not the built-in ones, a project\'s or a plugin\'s', () => {
  const skills = { skills: [
    { name: 'mine', path: '/h/.codex/skills/mine/SKILL.md', scope: 'user' },
    { name: 'plain', path: '/h/.agents/skills/plain/SKILL.md' },
    { name: 'skill-creator', path: '/h/.codex/skills/.system/skill-creator/SKILL.md', scope: 'system' },
    { name: 'agent-work-plan:maintain', path: '/h/.codex/plugins/cache/m/agent-work-plan/1.0.0/skills/maintain/SKILL.md', scope: 'user', pluginId: 'agent-work-plan@m' },
    { name: 'listed', path: '/h/.codex/plugins/cache/m/other/1.0.0/skills/listed/SKILL.md', scope: 'user' },
    { name: 'repo', path: '/w/.codex/skills/repo/SKILL.md', scope: 'repo' },
  ] };
  assert.equal(S.tabCounts(null, null, skills).skills, 2);
  const only = { skills: skills.skills.slice(2) };
  assert.equal(S.tabCounts(null, null, only).skills, 0);
  assert.deepEqual(S.tabsShown({ plugins: 1, apps: 0, mcps: 0, skills: S.tabCounts(null, null, only).skills, marketplace: 1 }).map((t) => t.label), ['Plugins', 'MCPs', 'Marketplace'],
    'built-in and plugin skills only: no Skills tab, as on Codex\'s page');

  const p = page();
  p.say({ type: 'show', section: 'plugins' });
  p.say({ type: 'section', section: 'skills', data: skills });
  p.say({ type: 'section', section: 'plugins', data: { plugins: [{ id: 'wp@m', installed: true, enabled: true, marketplace: 'm' }], featureEnabled: true } });
  const tab = p.main.querySelectorAll('.tab').find((b) => b.textContent.startsWith('Skills'));
  assert.equal(tab.textContent, 'Skills2');
  tab.click();
  assert.deepEqual(p.main.querySelectorAll('.row .row-title').map((t) => t.firstChild.textContent), ['mine', 'plain'], 'the tab lists what it counts');
});

test('the Marketplace tab counts and lists the marketplaces config.toml names, not those Codex brings itself', () => {
  const plugins = { plugins: [{ id: 'wp@agent-tower', installed: true, marketplace: 'agent-tower' }], marketplaces: [
    { name: 'agent-tower', pluginCount: 1, configured: true, git: false, builtIn: false },
    { name: 'openai-api-curated', pluginCount: 54, configured: false, git: false, builtIn: false },
    { name: 'openai-curated', pluginCount: 9, configured: true, git: true, builtIn: true },
  ] };
  assert.equal(S.tabCounts(null, plugins, null).marketplace, 1);
  const p = page();
  p.say({ type: 'show', section: 'plugins' });
  p.say({ type: 'section', section: 'plugins', data: { ...plugins, featureEnabled: true } });
  const tab = p.main.querySelectorAll('.tab').find((b) => b.textContent.startsWith('Marketplace'));
  assert.equal(tab.textContent, 'Marketplace1');
  tab.click();
  assert.deepEqual(p.main.querySelectorAll('.row .row-title').map((t) => t.textContent), ['agent-tower']);
});

test('Servers is as Codex\'s page has it: no empty line while plugins bring servers, Add server in the line when there are none', () => {
  const p = page();
  p.say({ type: 'show', section: 'mcp' });
  const drawn = (servers) => {
    p.say({ type: 'section', section: 'mcp', data: { servers, can: { writeMcpServer: true } } });
    const heads = p.main.querySelectorAll('.group-head');
    const servedHead = heads.find((h) => h.querySelector('h2').textContent === 'Servers') || null;
    return {
      text: p.main.textContent,
      headAdd: !!(servedHead && servedHead.querySelector('button.add')),
      rowAdd: p.main.querySelectorAll('.row').some((r) => r.textContent.includes('No MCP servers') && r.querySelector('button.add')),
      plugins: heads.some((h) => h.querySelector('h2').textContent === 'From plugins'),
    };
  };
  const plugin = { name: 'work_plan', configured: false, enabled: true, status: 'connected', tools: [] };
  let d = drawn([plugin]);
  assert.ok(!d.text.includes('No MCP servers connected'), 'nothing said of config.toml\'s servers while a plugin brings one');
  assert.deepEqual([d.headAdd, d.plugins], [true, true]);
  d = drawn([]);
  assert.ok(d.text.includes('No MCP servers connected'));
  assert.deepEqual([d.headAdd, d.rowAdd, d.plugins], [false, true, false], 'with no server at all, Add server is in the empty line');
  d = drawn([{ name: 'echo', configured: true, enabled: true, command: 'npx' }, plugin]);
  assert.deepEqual([d.headAdd, d.text.includes('No MCP servers')], [true, false]);
});

test('a source of hooks counts each load problem once, as Codex\'s page does', () => {
  assert.equal(S.loadIssueCount({ warnings: ['clamping a timeout', 'clamping a timeout'], errors: [{ path: '/a', message: 'bad' }, { path: '/a', message: 'bad' }, { path: '/b', message: 'bad' }] }), 3);
  assert.equal(S.loadIssueCount({}), 0);
  const p = page();
  p.say({ type: 'show', section: 'hooks' });
  p.say({ type: 'section', section: 'hooks', data: { hooks: [{ key: 'k', eventName: 'interrupt', source: 'plugin', pluginId: 'wp@m', trustStatus: 'trusted', enabled: true }],
    errors: [], warnings: ['clamping Interrupt hook timeout to 3s', 'clamping Interrupt hook timeout to 3s'], pluginNames: { 'wp@m': 'Work plan' } } });
  assert.equal(p.main.querySelector('.issues').textContent, '1 issue');
});

test('narrow, the tabs wrap under one another and a row keeps room for its words beside a wide choice', () => {
  assert.match(CSS, /\.tabs-row \{[^}]*flex-wrap: wrap;/);
  assert.match(CSS, /@media \(max-width: 1023px\) \{\s*\.tabs-row \.search \{\s*display: none;/, 'no search beside the tabs at 1023px or less, as on Codex\'s page');
  assert.match(CSS, /\.row-ctrl:has\(> \.pick\) \{[^}]*min-width: 0;/, 'only a list choice gives way');
  assert.match(CSS, /\.row-ctrl \{[^}]*flex: none;/, 'switches and segmented choices keep their size');
  assert.match(CSS, /\.pick \{[^}]*min-width: 0;/);
  assert.match(CSS, /\.row-text \{[^}]*flex: 1 1 0;[^}]*min-width: min\(40%, 160px\);/, 'the words give way first, down to their share');
  assert.match(CSS, /\.tabs \{[^}]*flex-wrap: wrap;/);
});
