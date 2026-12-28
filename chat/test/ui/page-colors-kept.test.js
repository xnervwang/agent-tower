// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours each agent's page and the pages beside it are drawn in, worked out from the style sheets each page loads
 * as the browser cascades them (css-cascade.js), against the record of them in page-colors-kept.json. Whatever sheet
 * the rules that give them move to, and whatever variable they take a colour from, a page in each theme comes out in
 * the same colours: the Claude Code, Codex, OpenCode and Antigravity pages in a dark, a light, a high contrast and a
 * light high contrast theme; the session list; the sidebar's home page in either look; the plan preview tab; and the label the
 * plan bar draws for a supervisor of each kind. And an Antigravity page draws in its magenta each part an OpenCode
 * page draws in OpenCode's blue, the others alike: with palette.css's magentas given OpenCode's blues, the two pages
 * come out the same.
 *
 * Each page's sheets are the ones it loads, read from the code that writes the page (src/ui/page-files.js STYLES and
 * the plan bar's own sheet, src/session-list-view.js, src/host/chat-sidebar.js with src/host/history-list.js, and
 * src/host/plan-preview.js), so a sheet a page comes to load is read too. VS Code's theme colours, which it sets on the
 * page's root, stand for themselves, by name.
 *
 * A change that is meant to change these colours writes the record again:
 *   PAGE_COLORS_WRITE=1 node --test chat/test/ui/page-colors-kept.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { rulesOf, el, pseudo, cascade, colours } = require('./css-cascade');

const CHAT = path.join(__dirname, '..', '..');
const ROOT = path.join(CHAT, '..');
const RECORD = path.join(__dirname, 'page-colors-kept.json');
const outside = (name) => (name.startsWith('--vscode-') ? `{${name}}` : undefined);

const THEMES = Object.freeze({ dark: ['vscode-dark'], light: ['vscode-light'], hc: ['vscode-high-contrast'], 'hc-light': ['vscode-high-contrast', 'vscode-high-contrast-light'] });
const AGENTS = Object.freeze({ 'Claude Code': 'panel', Codex: 'codex', OpenCode: 'panel', Antigravity: 'panel' });

/* The page variables each agent's colours are given in, on the body. */
const BODY_VARS = ['--at-page-mark', '--at-page-logo', '--at-page-fill', '--at-main-button-fill', '--at-main-button-hover',
  '--at-main-button-text', '--at-slider-fill', '--at-accent', '--cc-orange', '--cc-mark', '--cc-clay', '--cc-ivory', '--cc-edge',
  '--cc-tint', '--oc-blue', '--oc-deep', '--ag-magenta', '--ag-deep', '--cx-green', '--cx-green-deep', '--cx-accent', '--cx-accent-fill', '--cx-on-accent',
  '--cx-accent-hover', '--cc-working-mark', '--cu-orange', '--context-messages', '--context-prompt', '--context-tools',
  '--context-servers', '--context-server-text', '--context-agents', '--context-memory', '--context-skills',
  '--vscode-focusBorder', '--vscode-button-background', '--vscode-button-foreground', '--vscode-button-hoverBackground',
  '--vscode-progressBar-background'];
const PAINT = ['background', 'background-color', 'color', 'border', 'border-color', 'border-top-color', 'box-shadow', 'outline', 'fill', 'stroke', 'opacity'];

/* The files a page links as style sheets in `html`, whose addresses are 'webview:' and the file's path. */
const linked = (html) => [...html.matchAll(/<link rel="stylesheet" href="webview:([^"?]+)[^"]*">/g)].map((m) => m[1]);
const sheetRules = (file) => rulesOf(fs.readFileSync(file, 'utf8'), path.relative(ROOT, file));
const fakeVscode = () => ({ Uri: { joinPath: (u, ...p) => ({ path: path.join(u.path, ...p), fsPath: path.join(u.fsPath, ...p) }), file: (p) => ({ path: p, fsPath: p }) } });
const fakeWebview = () => ({ options: {}, html: '', cspSource: 'csp', asWebviewUri: (u) => `webview:${u.fsPath}`, postMessage: async () => true, onDidReceiveMessage: () => ({ dispose() {} }) });

/* The plan bar's own sheet, which media/plan-bar.js adds to the page's head when it first draws a bar. */
function planBarCss() {
  const box = { console };
  vm.createContext(box);
  vm.runInContext(fs.readFileSync(path.join(CHAT, 'media', 'plan-bar.js'), 'utf8'), box);
  const bar = vm.runInContext('agentTowerPlanBar', box);
  let css = '';
  const node = () => ({ style: {}, setAttribute() {}, getAttribute() { return null; }, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} } });
  const doc = { head: { appendChild: (e) => { if (typeof e.textContent === 'string') css += e.textContent; } }, createElement: node, createElementNS: node, defaultView: null };
  try { bar.create(doc, {}); } catch (_) { /* only its sheet is wanted */ }
  assert.ok(css.includes('.apb-sup[data-lead]'), 'the plan bar\'s sheet was read');
  return css;
}

/* ---------- a conversation's page ---------- */

const PAGE_RULES = (() => {
  const pf = require('../../src/ui/page-files');
  const own = pf.STYLES.filter((e) => pf.OWN.has(e[0])).map((e) => path.join(ROOT, pf.inExtension(e[0], e[1])));
  return [...own.flatMap(sheetRules), ...rulesOf(planBarCss(), 'plan-bar.js')];
})();

/* A conversation's page of `agent` in `theme`: what it draws in its colours, each a target and the properties read. */
function chatPage(agent, theme) {
  const p = {};
  const k = (name, tag, opts = {}, kids = []) => (p[name] = el(tag, opts, kids));
  const running = k('running row', 'div', { classes: ['tool', 'tl', 'state-running'] });
  const bgRow = k('background command row', 'div', { classes: ['tool', 'tl', 'bg-runs'] });
  const agentRow = k('running subagent row', 'div', { classes: ['tool', 'tl', 'agent-runs'] });
  const focusSub = k('focus subagent row', 'div', { classes: ['focus-sub'] });
  const status = k('working status', 'div', { id: 'status', classes: ['working'] });
  const log = el('main', { id: 'log' }, [running, bgRow, agentRow, focusSub, status]);
  const send = k('send', 'button', { id: 'send', classes: ['send-btn'] });
  const sendEmpty = k('send, nothing to send', 'button', { id: 'send', classes: ['send-btn', 'empty'] });
  const sendHover = k('send under the pointer', 'button', { id: 'send', classes: ['send-btn'], states: ['hover'] });
  const stop = k('stop', 'button', { id: 'stop', classes: ['send-btn'] });
  const ringFill = k('context ring arc', 'circle', { classes: ['fill'] });
  const ring = k('context ring', 'button', { id: 'ring', classes: ['ring', 'tool-btn'] }, [el('svg', {}, [el('circle', { classes: ['track'] }), ringFill])]);
  const perchShade = k('perch shade', 'path', { classes: ['cc-perch-shade'] });
  const perchSvg = k('perch on the box', 'svg', {}, [perchShade]);
  const composer = el('form', { id: 'composer' }, [send, sendEmpty, sendHover, stop, ring, el('div', { classes: ['cc-perch-box'] }, [perchSvg])]);
  const toBottom = k('jump to the latest', 'button', { id: 'toBottom', classes: ['has-new'] });
  const dock = el('div', { id: 'dock' }, [toBottom, composer]);
  const mapDot = k('map working dot', 'span', { classes: ['map-dot', 'dot-working'] });
  const mapTool = k('map running call dot', 'span', { classes: ['map-tool-dot'] });
  const map = k('agent map', 'div', { classes: ['map-dialog'] }, [
    el('div', { classes: ['map-tree'] }, [el('div', { classes: ['map-line'] }, [mapDot])]),
    el('div', { classes: ['map-calls'] }, [el('div', { attrs: { 'data-end': '' } }, [mapTool])]),
  ]);
  const signMain = k('sign-in main way', 'button', { classes: ['signin-method', 'main'] });
  const signin = k('sign-in page', 'div', { classes: ['signin-root', 'cl-signin'] }, [signMain]);
  const usageLoading = k('usage loading', 'div', { classes: ['cl-usage-loading'] });
  const working = k('dialog working mark', 'span', { attrs: { 'data-working': '' } });
  const pluginDot = k('plugin busy dot', 'span', { classes: ['cl-plugin-dot'], attrs: { 'data-busy': '' } });
  const dialog = el('div', { attrs: { role: 'dialog' } }, [el('div', { classes: ['cl-usage-box'] }, [usageLoading]), working, el('div', { classes: ['cl-plugin-name'] }, [pluginDot])]);
  const perchStageSvg = k('perch on the empty page', 'svg');
  const perch = el('div', { classes: ['cc-perch'] }, [el('div', { classes: ['cc-perch-stage'] }, [perchStageSvg])]);
  const mcpSend = k('MCP form send', 'button', { classes: ['primary'] });
  const card = el('div', { classes: ['permission', 'cl-mcp-form-card'] }, [el('div', { classes: ['perm-actions'] }, [mcpSend])]);
  const leads = ['claude-code', 'codex', 'opencode', 'antigravity'].map((kind) => k(`supervisor label, ${kind} lead`, 'span', { classes: ['apb-sup'], attrs: { 'data-lead': kind, role: 'button' } }));
  const bar = el('div', { attrs: { 'data-agent-tower-plan-bar': '1' } }, leads);
  const body = k('body', 'body', { classes: THEMES[theme], attrs: { 'data-agent': agent, 'data-look': AGENTS[agent] } },
    [log, dock, map, signin, dialog, perch, card, bar]);
  el('html', {}, [body]);
  const targets = [['body', body, BODY_VARS]];
  for (const [name, e] of Object.entries(p)) if (e !== body) targets.push([name, e, ['--st-dots', '--map-working-mark', '--ring-mark', '--signin-working-mark', '--cl-usage-ring-ink', '--cl-working-ink', '--apb-lead', '--bg-ring', '--cc-clay', '--oc-deep', '--ag-deep', ...PAINT]]);
  for (const [name, e] of [['running row', running], ['background command row', bgRow], ['running subagent row', agentRow], ['focus subagent row', focusSub],
    ['usage loading', usageLoading], ['dialog working mark', working]]) targets.push([`${name} ::before`, pseudo(e, 'before'), ['--bg-ring', ...PAINT]]);
  targets.push(['jump to the latest ::after', pseudo(toBottom, 'after'), PAINT]);
  return targets;
}

/* ---------- the pages beside it ---------- */

function sessionListRules() {
  const V = require('../../../src/session-list-view');
  const view = { visible: false, webview: fakeWebview(), onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }) };
  const list = { model: () => ({ sections: [], counts: {}, sources: [] }), counts: () => ({}), onDidChange: () => ({ dispose() {} }), schedule() {} };
  new V.SessionListView(fakeVscode(), { list, extensionUri: { path: ROOT, fsPath: ROOT } }).resolveWebviewView(view);
  const files = linked(view.webview.html);
  assert.ok(files.length >= 2, 'the session list links its sheets');
  return files.flatMap(sheetRules);
}
function sessionListPage(theme) {
  const fill = el('div', { classes: ['sl-fill', 'sl-high'] });
  const envelope = el('svg', { classes: ['sl-icon'] });
  const loading = el('div', { classes: ['sl-usage-loading'] });
  const body = el('body', { classes: THEMES[theme] }, [el('div', { id: 'root', classes: ['sl-root'] }, [fill, el('span', { classes: ['sl-unread'] }, [envelope]), loading])]);
  el('html', {}, [body]);
  return [['usage bar at its high share', fill, PAINT], ['unread envelope', envelope, PAINT], ['usage loading', loading, ['--sl-usage-ring-ink']],
    ['usage loading ::before', pseudo(loading, 'before'), PAINT]];
}

function homeRules() {
  const sidebar = require('../../src/host/chat-sidebar');
  const history = require('../../src/host/history-list');
  const html = sidebar.emptyPage('n0nce', history.pageParts(fakeVscode(), fakeWebview(), { path: CHAT, fsPath: CHAT }));
  const style = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));
  return [...rulesOf(style, 'home page'), ...linked(html).flatMap(sheetRules)];
}
function homePage(look, theme) {
  const envelope = el('svg', { classes: ['sl-icon'] });
  const list = el('div', { classes: ['hl-root'] }, [el('span', { classes: ['sl-unread'] }, [envelope])]);
  const body = el('body', { classes: THEMES[theme], attrs: { 'data-look': look } }, [el('div', { id: 'recent' }, [list])]);
  el('html', {}, [body]);
  return [['body', body, BODY_VARS], ['history unread envelope', envelope, PAINT]];
}

function previewRules() {
  const { PlanPreview } = require('../../src/host/plan-preview');
  const html = PlanPreview.prototype.html.call({ vscode: fakeVscode(), extensionUri: { path: CHAT, fsPath: CHAT }, dirs: {}, look: '' }, fakeWebview());
  return linked(html).flatMap(sheetRules);
}
function previewPage(theme) {
  const body = el('body', { classes: ['plan-preview', ...THEMES[theme]], attrs: { 'data-look': 'panel' } });
  el('html', {}, [body]);
  return [['body', body, BODY_VARS]];
}

/* What `targets` come out in under `rules`: { '<target>': { property: value } }, a value with its colours written as
   rgba(). */
function coloursOf(rules, targets) {
  const out = {};
  const { computed } = cascade(rules, { outside });
  for (const [name, t, props] of targets) {
    const got = {};
    for (const prop of props) { const v = computed(t, prop); if (v !== undefined) got[prop] = colours(v); }
    if (Object.keys(got).length) out[name] = got;
  }
  return out;
}

/* Every page's colours: { '<page> / <target>': { property: value } }, a value with its colours written as rgba(). */
function pageColours() {
  const out = {};
  const read = (where, rules, targets) => {
    const { computed } = cascade(rules, { outside });
    for (const [name, t, props] of targets) {
      const got = {};
      for (const prop of props) { const v = computed(t, prop); if (v !== undefined) got[prop] = colours(v); }
      if (Object.keys(got).length) out[`${where} / ${name}`] = got;
    }
  };
  for (const agent of Object.keys(AGENTS)) for (const theme of Object.keys(THEMES)) read(`${agent} page, ${theme}`, PAGE_RULES, chatPage(agent, theme));
  const list = sessionListRules();
  for (const theme of Object.keys(THEMES)) read(`session list, ${theme}`, list, sessionListPage(theme));
  const home = homeRules();
  for (const look of ['panel', 'codex']) for (const theme of Object.keys(THEMES)) read(`sidebar home page, ${look} look, ${theme}`, home, homePage(look, theme));
  const preview = previewRules();
  for (const theme of Object.keys(THEMES)) read(`plan preview, ${theme}`, preview, previewPage(theme));
  return out;
}

test('every page comes out in the colours it was drawn in, in every theme', () => {
  const now = pageColours();
  if (process.env.PAGE_COLORS_WRITE === '1') fs.writeFileSync(RECORD, `${JSON.stringify(now, null, 1)}\n`);
  const kept = JSON.parse(fs.readFileSync(RECORD, 'utf8'));
  assert.deepEqual(Object.keys(now).sort(), Object.keys(kept).sort(), 'the same pages and parts have colours');
  for (const where of Object.keys(kept)) assert.deepEqual(now[where], kept[where], where);
});

test("an Antigravity page draws in its magenta each part an OpenCode page draws in OpenCode's blue, and the others alike", () => {
  /* palette.css's magentas given OpenCode's blues, by name. */
  const blue = (name) => PAGE_RULES.find((r) => r.selector === ':root' && r.decl.some((d) => d.name === `--palette-opencode-${name}`))
    .decl.find((d) => d.name === `--palette-opencode-${name}`).value;
  const given = PAGE_RULES.map((r) => (r.selector !== ':root' ? r
    : { ...r, decl: r.decl.map((d) => { const m = /^--palette-antigravity-([a-z]+)$/.exec(d.name); return m ? { ...d, value: blue(m[1]) } : d; }) }));
  assert.notDeepEqual(given, PAGE_RULES, 'palette.css has the magentas to give the blues');
  /* An Antigravity page's own variables by the names of an OpenCode page's. */
  const named = (got) => Object.fromEntries(Object.entries(got).map(([k, v]) => [k, Object.fromEntries(Object.entries(v)
    .map(([p, x]) => [p === '--ag-magenta' ? '--oc-blue' : p === '--ag-deep' ? '--oc-deep' : p, x]))]));
  for (const theme of Object.keys(THEMES)) {
    const ag = named(coloursOf(given, chatPage('Antigravity', theme)));
    const oc = coloursOf(given, chatPage('OpenCode', theme));
    assert.deepEqual(Object.keys(ag).sort(), Object.keys(oc).sort(), `${theme}: the same parts have colours`);
    for (const part of Object.keys(oc)) assert.deepEqual(ag[part], oc[part], `${theme}: ${part}`);
  }
});

test('the record has each agent\'s own colours in it', () => {
  const kept = JSON.parse(fs.readFileSync(RECORD, 'utf8'));
  const marks = Object.keys(AGENTS).map((a) => kept[`${a} page, dark / body`]['--at-page-mark']);
  assert.equal(new Set(marks).size, 4, `four agents, four marks: ${marks.join(', ')}`);
  for (const a of Object.keys(AGENTS)) for (const t of Object.keys(THEMES)) assert.ok(kept[`${a} page, ${t} / body`]['--at-page-mark'], `${a}, ${t}`);
  const label = (kind) => kept[`OpenCode page, dark / supervisor label, ${kind} lead`].color;
  assert.equal(label('antigravity'), kept['Antigravity page, dark / body']['--at-page-mark'], 'a label that opens an Antigravity lead is in its magenta');
  assert.equal(new Set(['claude-code', 'codex', 'opencode', 'antigravity'].map(label)).size, 4, 'each kind of lead its own colour');
});
