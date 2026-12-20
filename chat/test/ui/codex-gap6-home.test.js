// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Four things of Codex's composer and page, on the sidebar's home page and a Codex conversation's page:
 *   the home page's "/"   Codex's home page's rows in its order and words: Feedback, Goal, IDE context, Init where the
 *                         folder takes one and no goal is set, MCP with a list of its own, Plan mode, Status; what MCP,
 *                         Status and the Share feedback dialog draw, and the note a host's answer gives
 *   Persistent            apart from the effort slider's track, a round button that goes to Persistent and back again,
 *                         the arrow keys stopping at the track's end, on both pages
 *   the home toolbar      its buttons 28px high and round, side by side, their words in 12px, as in Codex's composer
 *   the page's background the editor's in a tab and the side bar's in the sidebar, as Codex's own page takes it
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const HOME = require('../../media/codex-home.js');
const CMDS = require('../../media/codex-cmds.js');
const sidebarMod = require('../../src/host/chat-sidebar');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

test('the home page\'s "/" has Codex\'s home page\'s rows, in its order and words', () => {
  const rows = (o) => HOME.slashRows('', o).map((r) => r.name);
  assert.deepEqual(rows({ init: true }), ['Feedback', 'Goal', 'IDE context', 'Init', 'MCP', 'Plan mode', 'Status']);
  assert.deepEqual(HOME.slashRows('', { init: true }).filter((r) => ['feedback', 'init', 'mcp', 'status'].includes(r.id)).map((r) => [r.name, r.description]), [
    ['Feedback', 'Send feedback about this chat'], ['Init', 'Create an AGENTS.md file with instructions for Codex'], ['MCP', 'Show MCP server status'],
    ['Status', 'Show chat ID, context usage, and rate limits']]);
  assert.ok(!rows({}).includes('Init'), 'Init only where the folder takes one');
  assert.ok(!rows({ init: true, goal: true }).includes('Init'), 'nor with a goal set');
  assert.deepEqual(HOME.slashRows('', {}).filter((r) => r.submenu).map((r) => r.id), ['mcp'], 'MCP opens a list of its own');
  assert.deepEqual(HOME.slashRows('st', {}).map((r) => r.name), ['Status']);
  const own = read('media', 'codex-home.js');
  assert.match(own, /const items = slashRows\(token\.query, \{ ide: H\.ide === true, plan: H\.plan, goal: H\.goal, init: !!\(H\.codex && H\.codex\.init\), whole: box\.value, sketch: sketchRow\(\) \}\);/);
  assert.match(own, /init: m\.init === true, modelState: \['loading', 'failed'\]\.includes\(m\.modelState\) \? m\.modelState : '' \} : null;/, 'the host says whether the folder takes Init');
});

test('what each new row does: Feedback\'s dialog, Status\'s box, MCP\'s list with the "/" kept, Init with what was picked', () => {
  const own = read('media', 'codex-home.js');
  assert.match(own, /box\.addEventListener\('keyup', \(e\) => \{ if \(\['ArrowLeft', 'ArrowRight', 'Home', 'End'\]\.includes\(e\.key\)\) onInput\(\); \}\);/, 'the caret moved into a "/" by the keys opens its menu');
  assert.match(own, /else if \(it\.id === 'feedback'\) api\.postMessage\(\{ type: 'homeFeedback', open: true \}\);/);
  assert.match(own, /else if \(it\.id === 'status'\) api\.postMessage\(\{ type: 'homeStatus', model: H\.model \}\);/, 'with the model picked, whose limit Codex\'s /status shows');
  assert.match(own, /else if \(it\.id === 'mcp'\) \{ openMcp\(null\); api\.postMessage\(\{ type: 'homeMcp', seq: \+\+mcpSeq \}\); return; \}/);
  assert.match(own, /put\(it\.id === 'mcp' \? \{ text: `\/\$\{text\.slice\(m\.token\.end\)\}`, caret: 1 \} :/, 'MCP keeps the "/" in the box, as Codex\'s does');
  assert.match(own, /else if \(it\.id === 'init'\) \{ const \{ goal, \.\.\.picked \} = picksOf\(H, box\.value\); api\.postMessage\(\{ type: 'homeInit', \.\.\.picked \}\); \}/);
  assert.deepEqual(HOME.mcpRows(null), [{ id: 'loading', label: 'Loading MCP status…' }]);
  assert.deepEqual(HOME.mcpRows({ error: 'x' }), [{ id: 'error', label: 'Unable to load MCP status' }]);
  assert.deepEqual(HOME.mcpRows({ servers: [] }), [{ id: 'empty', label: 'No MCP servers configured' }]);
  assert.deepEqual(HOME.mcpRows({ servers: [{ name: 'notes', state: 'Enabled', how: 'Auth unsupported' }] }), [{ id: 'mcp-server:notes', label: 'notes', description: 'Enabled', secondary: 'Auth unsupported' }]);
  const rows = HOME.homeStatusRows({ sessionId: '', threadIds: [], context: null, limits: [], why: 'no plan' }, Date.now());
  assert.deepEqual(rows.map((r) => [r.label, r.value]), [['Rate limit:', 'Unavailable']], 'no conversation, so no session row');
  assert.deepEqual(HOME.FEEDBACK_WORDS, { title: 'Share feedback', details: 'Share details (required)', logs: 'Include ChatGPT diagnostic logs',
    fine: 'Your feedback can be used to improve ChatGPT.', learn: 'Learn more', submit: 'Submit', close: 'Close dialog' });
  assert.equal(HOME.TOAST_MS, 5000);
  assert.match(own, /if \(m\.type === 'homeToast' && typeof m\.text === 'string'\) \{ toast\(m\.text\); return true; \}/);
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  for (const name of ['feedback', 'doc', 'server', 'status', 'info', 'close', 'plus', 'check']) assert.ok(html.includes(`"${name}":"<svg`), `the ${name} icon`);
  assert.match(html, /\.home-status \{ position: absolute; left: 13px; right: 13px; bottom: 100%;[^}]*border-bottom: none;/, 'Status\'s box over the message box, its foot on the box\'s edge');
  assert.match(html, /\.cx-fb \{[^}]*border-radius: 20px;/, 'the Share feedback dialog, styled as on a conversation\'s page');
  assert.match(html, /\.home-toast \{ position: fixed; top: 8px; left: 8px; right: 8px;/);
});

test('Persistent is apart from the track, and a second click goes back to the effort it came from', () => {
  const s = CH.sliderOf({ model: 'codex/gpt-6.3-astra', effort: 'high', picked: true, efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'] });
  const a = CH.persistentApart(s, 'high');
  assert.deepEqual([a.track.map((x) => x.effort), a.persistent && a.persistent.effort, a.on, a.at], [['low', 'medium', 'high', 'xhigh', 'ultra'], 'persistent', false, 2]);
  const on = CH.persistentApart(CH.sliderOf({ model: 'codex/gpt-6.3-astra', effort: 'persistent', picked: true, efforts: ['low', 'medium', 'high', 'xhigh', 'ultra', 'persistent'] }), 'persistent');
  assert.deepEqual([on.on, on.at], [true, 4], 'the track full while Persistent is the effort');
  assert.equal(CH.persistentBack(a.track, 'medium').effort, 'medium');
  assert.equal(CH.persistentBack(a.track, '').effort, 'ultra', 'else the track\'s last stop');
  const plain = CH.persistentApart(CH.sliderOf({ model: 'codex/gpt-5.5', effort: 'high', picked: true, efforts: ['low', 'medium', 'high', 'xhigh'] }), 'high');
  assert.equal(plain.persistent, null);
  const def = CH.persistentApart({ kind: 'default', stops: [{ model: 'm', effort: 'persistent' }], at: 0 }, 'persistent');
  assert.equal(def.persistent, null, 'Codex\'s default slider has none');
  const home = read('media', 'codex-home.js');
  assert.ok(home.includes("`home-effort-persistent${apart.on ? ' current' : ''}`"), 'the home page: the button');
  assert.ok(home.includes("`home-effort-row${apart.on ? ' orbit' : ''}`"), 'the home page: one band with the track');
  assert.match(home, /if \(apart\.on\) \{ pick\(CH\.persistentBack\(stops, [\w.]+\)\); refocus\(\); return; \}/, 'the home page: back again');
  assert.match(home, /\(apart\.on && k\.key === 'ArrowRight'\)/, 'the home page: the arrow keys stop at the track\'s end');
  assert.match(home, /const refocus = \(\) => \{ const t = pop\.querySelector\('\.home-effort-track'\); if \(t\) t\.focus\(\); \};/);
  /* A conversation's page has Persistent apart after the steps of its efforts' row (codex-shared-menus.test.js). */
  const own = read('media', 'codex-chrome.js');
  assert.ok(own.includes("el('button', `cx-effort-persistent${apart.on ? ' current' : ''}`)"), "a conversation's page: the button");
  assert.match(own, /if \(apart\.on\) \{ const back = persistentBack\(apart\.track, persistentFrom\); if \(back\) pickEffort\(back\.effort\); return; \}/, "a conversation's page: back again");
  assert.match(read('media', 'codex-chrome.css'), /\.cx-effort-persistent \{[^}]*width: 18px;[^}]*height: 18px;[^}]*border-radius: 50%;[^}]*background: #fff;/);
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.match(html, /\.home-effort-row \{ display: flex; align-items: center; gap: 8px; \}/);
  assert.match(html, /\.home-effort-persistent \{[^}]*width: 28px; height: 28px;[^}]*border-radius: 50%; background: #fff;/);
});

test('the home toolbar\'s buttons are Codex\'s: 28px high and round, with no room between them, their words in 12px', () => {
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.match(html, /#homeTools \{ position: absolute; left: 8px; bottom: 8px; display: flex; gap: 0; align-items: center; \}/);
  assert.match(html, /\.home-tool \{ height: 28px; min-width: 28px; border: 1px solid transparent; border-radius: 9999px; padding: 0 6px;[^}]*font-size: 12px; line-height: 18px;/);
  assert.match(html, /#homeAdd \{ width: 28px; padding: 0; \}/);
  assert.match(html, /#homeModel, #homeIde \{ padding: 0 8px; \}/);
  assert.match(html, /#homeInfo, #homeSound \{ flex: 0 0 auto; width: 28px;/);
  assert.match(html, /#homeToolsLine \{ display: flex; gap: 5px;/);
  assert.match(html, /#homeMode \{ flex: none; width: 30px; padding: 0 6px; \}/, 'the approval mode\'s icon alone 30px wide');
  assert.match(html, /#homeTools #homeSound \{ margin-left: 5px; \}/, 'the information and chime buttons 5px apart in the row too');
  assert.equal(HOME.TOOLS_GAP, 5);
  assert.match(read('media', 'codex-home.js'), /let n = gapEl\.getBoundingClientRect\(\)\.width \+ \(soundBtn\.parentElement === tools && !infoBtn\.hidden && !soundBtn\.hidden \? TOOLS_GAP : 0\);/,
    'that room not counted against the row, so the two come back to it where Codex\'s composer brings them back');
  assert.match(html, /\.home-fit-size \{[^}]*padding: 0 9px; font-size: 12px; line-height: 18px; \}/, 'the words\' hidden copies as wide as the buttons with them');
});

test('a Codex page takes the background of where it is: the editor\'s in a tab, the side bar\'s in the sidebar', () => {
  const css = read('media', 'codex-chrome.css');
  assert.match(css, /body\[data-look="codex"\] \{\n\s+background: transparent;\n\}/);
  assert.match(css, /body\[data-look="codex"\]\[data-cx-place="tab"\] \{\n\s+--page-bg: var\(--vscode-editor-background, var\(--vscode-sideBar-background\)\);\n\}/);
  assert.deepEqual([CMDS.placeOf('sidebar'), CMDS.placeOf('tab'), CMDS.placeOf(undefined)], ['sidebar', 'tab', 'tab']);
  assert.match(read('media', 'codex-cmds.js'), /if \(m && m\.type === 'codexPlace' && typeof document === 'object' && document && document\.body\) document\.body\.dataset\.cxPlace = placeOf\(m\.where\);/);
  assert.ok(!/data-cx-place/.test(chatText.style()), 'Claude\'s and OpenCode\'s pages keep theirs');
});
