// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Parts of a Codex page that match Codex's own page:
 *
 *   the message box's cards     the × on every card (paste, selection, whole file) is Codex's 12px cross, on a
 *                               16px disc in the colour of descriptions, the cross in the editor's drop-down background
 *                               colour (media/codex-messages.js REMOVE_SVG, media/codex-messages.css)
 *                               a selection's card and a whole file's square open their file on a click, and under the
 *                               pointer take Codex's shade: the list's hover colour at 30% over a selection's card, the
 *                               text colour at 5% over the square, with the line inside its edge at 12% instead of 8%
 *   the goal bar                its target at 70% of the description colour, its buttons' icons in the full description
 *                               colour, as bright as the objective; a button pressed while the extension answers turns
 *                               Codex's spinner, 12px, one turn every 2 s in 60 steps, even where motion is reduced;
 *                               the Goal achieved icon is Codex's check in a ring, 16px (media/goal-bar.js)
 *   Hook feedback               its link opens the Codex settings at the layer of the hooks that gave the feedback: the
 *                               page sends their sources (media/codex-timeline.js), the host the one layer they are in
 *                               (src/host/codex-hooks.js, codex-commands.js, codex-settings-panel.js), and the Hooks
 *                               section opens that layer's lists and folds the others (media/codex-settings.js)
 *
 * Each icon is stored as Codex's viewBox, the number of its paths and a digest of them
 * (test/vscode/chat/lib/cx-icons.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../../media/codex-messages.js');
const GB = require('../../media/goal-bar.js');
const CT = require('../../media/codex-timeline.js');
const S = require('../../media/codex-settings.js');
const { el, icon, findIn, fire } = require('./codex-fake-page');
const { Doc } = require('./home-dom');
const fake = require('../host/fake-vscode');
const { createCodexHooks } = require('../../src/host/codex-hooks.js');
const { createCodexCommands, COMMANDS } = require('../../src/host/codex-commands.js');
const { createCodexSettings } = require('../../src/host/codex-settings-panel.js');
const { OFFICIAL, drawing, digest, maskSvg, against } = require('../../../test/vscode/chat/lib/cx-icons.js');

const ROOT = path.join(__dirname, '..', '..');
const MSG_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-messages.css'), 'utf8');

function isOfficial(svg, key, what) {
  const d = drawing(svg);
  const want = OFFICIAL[key];
  assert.ok(want, `${key} is one of Codex's icons`);
  assert.equal(d.viewBox, want.viewBox, `${what}: Codex's frame`);
  assert.equal(d.paths.length, want.paths, `${what}: Codex's paths`);
  assert.ok(d.paths.every(([p]) => typeof p === 'string' && p.length > 20), `${what}: each path has its data`);
  assert.equal(digest(d.paths), want.digest, `${what}: the paths Codex's page draws`);
  assert.equal(against(svg, key).same, true);
  return d;
}

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of the rule whose selector list is `sel`, in a stylesheet with one rule per block, or null. */
function rule(css, sel) {
  const m = new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n?([^}]*)\\}`).exec(String(css || ''));
  return m ? m[1] : null;
}
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;{])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
/* The goal bar's style as it goes into a page (ensureStyle). */
function goalCss() {
  let style = null;
  GB.ensureStyle({ getElementById: () => null, createElement: () => ({}), head: { appendChild: (x) => { style = x; } } });
  assert.ok(style && typeof style.textContent === 'string');
  return style.textContent;
}

/* ---- the message box's cards ---- */

const B = 'body[data-agent="Codex"] #attachments';

function cards() {
  const posted = [];
  const cm = M.create({ el, icon, render: () => {}, api: { postMessage: (m) => posted.push(m) } });
  cm.takeRanges([{ token: '@budget.py#L12-14', path: '/w/budget.py', rel: 'budget.py', name: 'budget.py', startLine: 12, endLine: 14 },
    { token: '@notes.md', path: '/w/notes.md', rel: 'notes.md', name: 'notes.md' }]);
  const [range, whole] = cm.rangeChips();
  return { cm, posted, range, whole };
}

test("the × on every card (paste, selection, whole file) is Codex's 12px cross", () => {
  isOfficial(M.REMOVE_SVG, 'remove', 'the cross');
  assert.deepEqual([drawing(M.REMOVE_SVG).width, drawing(M.REMOVE_SVG).height], ['12', '12'], 'drawn at 12px');
  const { range, whole } = cards();
  for (const [name, card] of [['a selection\'s', range], ['a whole file\'s', whole]]) {
    const x = card.children.find((c) => c.className === 'cx-res-remove');
    assert.ok(x, `${name} ×`);
    assert.equal(x.innerHTML, M.REMOVE_SVG, `${name} × is Codex's cross`);
    assert.equal(x.children.length, 0, `${name} × has no codicon in it`);
  }
  const src = fs.readFileSync(path.join(ROOT, 'media', 'codex-messages.js'), 'utf8');
  const paste = /function pasteCard\(p\) \{([\s\S]*?)\n    \}\n/.exec(src)[1];
  assert.match(paste, /const x = el\('button', 'att-remove'\);\n\s+x\.type = 'button';\n\s+x\.innerHTML = REMOVE_SVG;/, 'a paste\'s × is the same cross');
  assert.doesNotMatch(paste, /'×'|\\u00d7/, 'not the letter ×');
  assert.doesNotMatch(src, /x\.append\(icon\('close'\)\)/, 'no codicon close left on a card');
});

test("the × is a disc in the description colour over the drop-downs' background colour, with a 12px cross in the drop-downs' background colour", () => {
  const disc = 'linear-gradient(var(--vscode-descriptionForeground, var(--muted)), var(--vscode-descriptionForeground, var(--muted))),\n    var(--vscode-dropdown-background, var(--vscode-editor-background, var(--page-bg)))';
  for (const sel of [`${B} .cx-res-remove`, `${B} .att-paste .att-remove`]) {
    const r = rule(MSG_CSS, sel);
    assert.ok(r, sel);
    assert.ok(r.includes(`background: ${disc};`), `${sel}: the disc is the description colour over the drop-downs' colour`);
    assert.equal(value(r, 'color'), 'var(--vscode-dropdown-background, var(--vscode-editor-background, var(--page-bg)))', `${sel}: the cross in the drop-downs' colour`);
    assert.equal(value(r, 'box-shadow'), '0 1px 2px -1px rgb(0 0 0 / 8%)', `${sel}: Codex's small shadow`);
    assert.deepEqual([value(r, 'width'), value(r, 'height'), value(r, 'border-radius')], ['16px', '16px', '50%'], `${sel}: 16px round`);
  }
  const svg = rule(MSG_CSS, `${B} .cx-res-remove svg,\n${B} .att-paste .att-remove svg`);
  assert.ok(svg, 'a rule for the cross in each kind of card');
  assert.deepEqual([value(svg, 'display'), value(svg, 'width'), value(svg, 'height')], ['block', '12px', '12px']);
  assert.ok(!rule(MSG_CSS, `${B} .cx-res-remove .codicon`), 'no rule left for a codicon in it');
});

test("a selection's card and a whole file's square open their file on a click, not on their ×", () => {
  const { posted, range, whole } = cards();
  fire(range, 'click', { target: range });
  fire(whole, 'click', { target: whole });
  assert.deepEqual(posted, [{ type: 'openFile', path: '/w/budget.py', line: 12, col: 0 }, { type: 'openFile', path: '/w/notes.md', line: 0, col: 0 }],
    'the selection at its first line, the whole file at its top');
  const x = range.children.find((c) => c.className === 'cx-res-remove');
  fire(range, 'click', { target: x });
  assert.equal(posted.length, 2, 'a click on the × opens nothing');
});

test("under the pointer a selection's card takes the list's hover colour at 30%, and a whole file's square 5% of the text colour with a 12% line", () => {
  const card = rule(MSG_CSS, `${B} .att-card.cx-res:hover`);
  assert.ok(card, 'a hover rule of the selection\'s card');
  const shade = 'color-mix(in oklab, var(--vscode-list-hoverBackground) 30%, transparent)';
  assert.ok(card.includes(`background: linear-gradient(${shade}, ${shade}),\n    color-mix(in oklab, var(--vscode-foreground) 6%, transparent);`),
    'the list\'s hover colour at 30% over the card\'s own fill');
  assert.equal(value(rule(MSG_CSS, `${B} .att-card.cx-res`), 'cursor'), 'pointer');
  const tile = rule(MSG_CSS, `${B} .att-card.cx-file-tile:hover::after`);
  assert.ok(tile, 'a hover rule of the square');
  assert.equal(value(tile, 'background'), 'color-mix(in oklab, var(--vscode-foreground) 5%, transparent)');
  assert.equal(value(tile, 'box-shadow'), 'inset 0 0 0 1px color-mix(in oklab, var(--vscode-foreground) 12%, transparent)');
  assert.equal(value(rule(MSG_CSS, `${B} .att-card.cx-file-tile::after`), 'box-shadow'), 'inset 0 0 0 1px color-mix(in oklab, var(--vscode-foreground) 8%, transparent)', 'its 8% line at rest');
  assert.equal(value(rule(MSG_CSS, `${B} .att-card.cx-file-tile .cx-res-remove`), 'z-index'), '1', 'the × stays over the tint');
  assert.equal(value(rule(MSG_CSS, `${B} .att-card.cx-file-tile`), 'cursor'), 'pointer');
});

/* ---- the goal bar ---- */

test("the goal's target is at 70% of the colour of descriptions, its buttons' icons in that colour, as bright as the objective", () => {
  const css = goalCss();
  assert.equal(value(rule(css, '.goal-bar .goal-icon'), 'color'), 'color-mix(in oklab, var(--vscode-descriptionForeground) 70%, transparent)');
  assert.equal(value(rule(css, '.goal-bar button'), 'color'), 'var(--vscode-descriptionForeground)');
  assert.equal(value(rule(css, '.goal-bar .goal-objective, .goal-bar .goal-figure'), 'color'), 'var(--vscode-descriptionForeground)', 'the objective\'s colour');
});

test("a button pressed while the extension answers shows Codex's 12px spinner, one turn every 2 s in 60 steps, even where motion is reduced", () => {
  isOfficial(GB.SPINNER, 'spinner', 'the spinner');
  const css = goalCss();
  const turn = rule(css, '.goal-bar button.codicon-loading::before');
  assert.ok(turn, 'the turning button\'s icon');
  assert.deepEqual([value(turn, 'content'), value(turn, 'width'), value(turn, 'height'), value(turn, 'background-color')], ["''", '12px', '12px', 'currentColor']);
  for (const prop of ['mask', '-webkit-mask']) {
    const v = value(turn, prop);
    assert.match(v || '', /center \/ 12px 12px no-repeat$/, `${prop} at 12px`);
    isOfficial(maskSvg(v), 'spinner', prop);
  }
  assert.equal(value(turn, 'animation'), 'codicon-spin 2s steps(60, end) infinite', 'one turn every 2 s in 60 steps, as Codex\'s spinner turns');
  assert.equal(value(rule(css, '.goal-bar button.codicon-loading.codicon-modifier-spin'), 'animation'), 'none !important', 'the button itself stands still');
  assert.equal(value(rule(css, '.goal-bar button.codicon-loading'), 'display'), 'inline-flex', 'the spinner in the button\'s middle');
  assert.equal(value(rule(css, 'body.vscode-reduce-motion .goal-bar button.codicon-loading::before'), 'animation'), 'none');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.goal-bar button\.codicon-loading::before \{ animation: none; \} \}/);
});

test("the Goal achieved icon is Codex's check in a ring, 16px, over the codicon the page puts there", () => {
  isOfficial(GB.ACHIEVED, 'achieved', 'the check');
  const css = goalCss();
  const mark = rule(css, '.goal-achieved .codicon-pass::before');
  assert.ok(mark, 'Goal achieved\'s icon');
  assert.deepEqual([value(mark, 'content'), value(mark, 'width'), value(mark, 'height'), value(mark, 'background-color')], ["''", '16px', '16px', 'currentColor']);
  for (const prop of ['mask', '-webkit-mask']) {
    const v = value(mark, prop);
    assert.match(v || '', /center \/ 16px 16px no-repeat$/, `${prop} at 16px`);
    isOfficial(maskSvg(v), 'achieved', prop);
  }
  assert.deepEqual([value(rule(css, '.goal-achieved .codicon-pass'), 'width'), value(rule(css, '.goal-achieved .codicon-pass'), 'height')], ['16px', '16px']);
  assert.ok(!rule(css, '.goal-achieved .codicon'), 'no 12px codicon left');
  const page = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  assert.match(page, /entry\.achieved\.append\(el\('span', 'goal-achieved-rule'\), icon\('pass'\), el\('span', 'goal-achieved-text'\)\);/, 'the page puts codicon pass there');
});

/* ---- Hook feedback ---- */

function timeline(entries) {
  const posted = [];
  const log = el('div', 'log');
  log.root = true;
  for (const e of entries) if (e.el) log.append(e.el);
  const p = CT.create({ el, icon, entries: () => entries, head: () => null, now: () => 5000, api: { postMessage: (m) => posted.push(m) } });
  return { p, posted };
}
const feedback = (id, text, turn) => {
  const body = el('div', 'aside-text', text);
  const entry = { el: el('details', 'reasoning aside tl'), body, item: { kind: 'aside', id, label: 'Hook feedback', text, turn } };
  entry.el.append(el('summary'), body);
  return entry;
};
const figures = (turn, hookRuns) => ({ el: el('div', 'figures'), item: { kind: 'figures', id: `f-${turn}`, turn, hookRuns } });
const run = (eventName, source, entries) => ({ id: `${source}-${eventName}`, eventName, source, status: 'completed', statusMessage: null, entries, durationMs: 5 });
const clickHook = (t, entry) => {
  const link = findIn(entry.el, /\bcx-hook-link\b/);
  assert.ok(link, 'Hook feedback');
  const before = t.posted.length;
  fire(link, 'click');
  return t.posted.slice(before);
};

test("Hook feedback's link sends the sources of the Stop hooks that gave the feedback, taken from the runs at the end of its turn", () => {
  const words = 'The plan still has open rows. Carry on.';
  const fb = feedback('a1', words, 't1');
  const t = timeline([fb, figures('t1', [
    run('stop', 'user', [{ kind: 'feedback', text: `  ${words}\n` }]),
    run('stop', 'project', [{ kind: 'warning', text: words }]),
    run('preToolUse', 'plugin', [{ kind: 'feedback', text: words }]),
    run('stop', 'mdm', [{ kind: 'feedback', text: 'Something else.' }]),
  ])]);
  t.p.paintTimeline();
  assert.deepEqual(clickHook(t, fb), [{ type: 'codexHooksSettings', sources: ['user'] }], 'a Stop hook\'s feedback with the same text as the clicked entry; not a warning, another event\'s or other words');

  const two = feedback('a2', words, 't2');
  const t2 = timeline([two, figures('t2', [run('stop', 'plugin', [{ kind: 'feedback', text: words }]), run('stop', 'plugin', [{ kind: 'feedback', text: words }]),
    run('stop', 'system', [{ kind: 'feedback', text: words }])])]);
  t2.p.paintTimeline();
  assert.deepEqual(clickHook(t2, two), [{ type: 'codexHooksSettings', sources: ['plugin', 'system'] }], 'each source once, in the runs\' order');
});

test('feedback between turns uses the runs of the turn before it; with no runs known the link sends no sources', () => {
  const words = 'Stop hook: the lint still fails.';
  const loose = feedback('a1', words, null);
  const t = timeline([figures('t0', [run('stop', 'admin', [{ kind: 'feedback', text: words }])]), figures('t1', [run('stop', 'user', [{ kind: 'feedback', text: words }])]), loose]);
  t.p.paintTimeline();
  assert.deepEqual(clickHook(t, loose), [{ type: 'codexHooksSettings', sources: ['user'] }], 'the nearest turn before it');
  const early = feedback('a2', words, 't9');
  const t2 = timeline([early]);
  t2.p.paintTimeline();
  assert.deepEqual(clickHook(t2, early), [{ type: 'codexHooksSettings' }], 'its turn has not ended: no sources');
});

test('the host opens the Codex settings at the one layer the sources are in, as Codex\'s link does, and at Hooks alone otherwise', async () => {
  const ask = async (sources) => {
    const ran = [];
    const vscode = { commands: { executeCommand: (...a) => { ran.push(a); return Promise.resolve(); } } };
    const part = createCodexHooks({ conversation: { id: 'thr-1', cwd: '/w' }, engine: () => null, post() {}, vscode });
    assert.equal(part.onMessage({ type: 'codexHooksSettings', ...(sources ? { sources } : {}) }), true);
    await Promise.resolve();
    assert.equal(ran.length, 1);
    assert.match(ran[0][0], /\.openCodexSettings$/);
    return ran[0][1];
  };
  assert.deepEqual(await ask(['user']), { sessionId: 'thr-1', section: 'hooks', source: 'user' });
  assert.deepEqual(await ask(['system', 'mdm', 'cloudRequirements']), { sessionId: 'thr-1', section: 'hooks', source: 'admin' }, 'the managed sources are the admin\'s layer');
  assert.deepEqual(await ask(['plugin']), { sessionId: 'thr-1', section: 'hooks', source: 'plugin' });
  assert.deepEqual(await ask(['user', 'project']), { sessionId: 'thr-1', section: 'hooks' }, 'two layers: Hooks alone');
  assert.deepEqual(await ask(undefined), { sessionId: 'thr-1', section: 'hooks' });
  assert.deepEqual(await ask([42, '']), { sessionId: 'thr-1', section: 'hooks' }, 'nothing that names a source');
  assert.deepEqual(['plugin', 'user', 'project', 'sessionFlags', 'legacyManagedConfigMdm', 'whatever'].map(S.layerOf), ['plugin', 'user', 'project', 'sessionFlags', 'admin', 'unknown']);
});

test('Codex Settings opened with a source sends its page that layer with the Hooks section until the page has the layer', async () => {
  const { vscode, control } = fake.create();
  const posts = [];
  vscode.window.createWebviewPanel = () => ({
    webview: { html: '', postMessage: async (m) => { posts.push(m); return true; }, onDidReceiveMessage: (fn) => { control.page = fn; return { dispose() {} }; }, asWebviewUri: (u) => u, cspSource: 'x' },
    onDidDispose: () => ({ dispose() {} }), reveal() {}, dispose() {},
  });
  const s = createCodexSettings({ vscode, extensionUri: vscode.Uri.file('/x'), engine: () => null, channels: () => [], conversation: () => null, folder: () => '', openConfig: async () => {} });
  s.open({ section: 'hooks', source: 'user' });
  const shows = () => posts.filter((m) => m.type === 'show');
  assert.deepEqual(shows().pop(), { type: 'show', section: 'hooks', source: 'user' }, 'as the tab opens');
  await s.onMessage({ type: 'ready' });
  assert.deepEqual(shows().pop(), { type: 'show', section: 'hooks', source: 'user' }, 'and when its page is ready');
  await s.onMessage({ type: 'ready' });
  assert.deepEqual(shows().pop(), { type: 'show', section: 'hooks' }, 'without the source once the page has been told');
  s.open({ section: 'hooks', source: 'admin' });
  assert.deepEqual(shows().pop(), { type: 'show', section: 'hooks', source: 'admin' }, 'an open tab brought to the front');
  s.open({ section: 'hooks' });
  assert.deepEqual(shows().pop(), { type: 'show', section: 'hooks' });
  s.open({ section: 'hooks', source: 'nowhere' });
  assert.deepEqual(shows().pop(), { type: 'show', section: 'hooks' }, 'a layer Codex does not have');
  s.open({ section: 'general', source: 'user' });
  assert.deepEqual(shows().pop(), { type: 'show', section: 'general' }, 'a layer goes only with the Hooks section');

  const opened = [];
  const backend = { engines: () => [], engine: () => null, engineOf: () => '' };
  const cmds = createCodexCommands({ vscode, backend, conversation: () => null, folder: () => '', front: () => '', extensionUri: vscode.Uri.file('/x') });
  cmds.settings.open = (o) => { opened.push(o); };
  cmds.register();
  await control.state.handlers[COMMANDS.openSettings]({ sessionId: '', section: 'hooks', source: 'project' });
  assert.deepEqual(opened.pop(), { sessionId: '', channel: '', section: 'hooks', source: 'project' }, 'the command gives the tab its source');
});

/* The settings page on a stand-in DOM, Hooks shown with the user's hook, a plugin's and a project's. */
function settingsPage() {
  const doc = new Doc();
  for (const id of ['nav', 'main']) { const e = doc.createElement(id === 'nav' ? 'nav' : 'main'); e.id = id; doc.body.append(e); }
  const listeners = [];
  const win = {
    document: doc, navigator: { platform: 'Linux x86_64' }, Node: { [Symbol.hasInstance]: (x) => !!x && (x.nodeType === 1 || x.nodeType === 3) },
    acquireVsCodeApi: () => ({ postMessage() {} }), addEventListener: (type, fn) => listeners.push({ type, fn }), crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
  };
  doc.defaultView = win;
  S.run(win);
  const say = (data) => { for (const l of listeners.filter((x) => x.type === 'message')) l.fn({ data }); };
  const main = doc.getElementById('main');
  const hooks = [
    { key: 'p:1', eventName: 'stop', source: 'plugin', pluginId: 'wp@m', command: 'a', enabled: true, trustStatus: 'trusted' },
    { key: 'u:1', eventName: 'stop', source: 'user', pluginId: null, command: 'b', enabled: true, trustStatus: 'trusted' },
    { key: 'r:1', eventName: 'stop', source: 'project', pluginId: null, command: 'c', enabled: true, trustStatus: 'trusted' },
    { key: 's:1', eventName: 'stop', source: 'mdm', pluginId: null, command: 'd', enabled: true, trustStatus: 'trusted' },
  ];
  const folds = () => main.querySelectorAll('button.fold').map((b) => [b.querySelector('.row-title').textContent, b.getAttribute('aria-expanded')]);
  return { say, folds, data: { hooks, pluginNames: { 'wp@m': 'Work plan' }, warnings: [], errors: [] } };
}

test("the Hooks section shown at a layer opens that layer's lists and folds the others, as Codex's page does", () => {
  const p = settingsPage();
  p.say({ type: 'show', section: 'hooks', source: 'user' });
  p.say({ type: 'section', section: 'hooks', data: p.data });
  assert.deepEqual(p.folds(), [['Work plan', 'false'], ['User config', 'true'], ['Project config', 'false'], ['Other sources', 'false']], 'the user\'s layer open');
  p.say({ type: 'show', section: 'hooks', source: 'admin' });
  assert.deepEqual(p.folds(), [['Work plan', 'false'], ['User config', 'false'], ['Project config', 'false'], ['Other sources', 'true']], 'the admin\'s: the managed hooks');
  p.say({ type: 'show', section: 'hooks', source: 'plugin' });
  p.say({ type: 'section', section: 'hooks', data: p.data });
  assert.deepEqual(p.folds().map((f) => f[1]), ['true', 'false', 'false', 'false'], 'the plugins\' layer still open after the section is read again');
  p.say({ type: 'show', section: 'hooks' });
  assert.deepEqual(p.folds().map((f) => f[1]), ['true', 'false', 'false', 'false'], 'shown with no layer: as the user left it');
});

test('Codex Settings opens at General unless asked for a section, also after Hook feedback has opened it at Hooks', () => {
  const { vscode } = fake.create();
  const posts = [];
  const panels = [];
  vscode.window.createWebviewPanel = () => {
    const gone = [];
    const p = { webview: { html: '', postMessage: async (m) => { posts.push(m); return true; }, onDidReceiveMessage: () => ({ dispose() {} }), asWebviewUri: (u) => u, cspSource: 'x' },
      onDidDispose: (fn) => { gone.push(fn); return { dispose() {} }; }, reveal() {}, dispose() { for (const fn of gone) fn(); } };
    panels.push(p);
    return p;
  };
  const s = createCodexSettings({ vscode, extensionUri: vscode.Uri.file('/x'), engine: () => null, channels: () => [], conversation: () => null, folder: () => '', openConfig: async () => {} });
  const shown = () => posts.filter((m) => m.type === 'show').pop().section;
  s.open({ section: 'hooks', source: 'user' });
  assert.equal(shown(), 'hooks');
  s.open({});
  assert.equal(shown(), 'general', 'the tab in front goes to General, as every Settings entry point of Codex does');
  panels[0].dispose();
  s.open({});
  assert.equal(panels.length, 2);
  assert.equal(shown(), 'general', 'a new tab opens at General');
  panels[1].dispose();
  s.open({ section: 'mcp' });
  assert.equal(shown(), 'mcp', 'or at the section asked for');
});
