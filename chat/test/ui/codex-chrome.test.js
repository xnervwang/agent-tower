// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's page has around its log and message box, as Codex's own page has it (media/codex-chrome.js
 * and its host side, src/host/codex-chrome.js): the meter's box and its click, the header's menus, a reply's … menu,
 * the placeholder, the model pill's words, the approval mode's menu, the slash menu's words; how chat.js and the panel take the file in; and the Recent chats form of the history list.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const L = require('../../media/history-list');
const host = require('../../src/host/codex-chrome');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
const COMPOSER_HOST = fs.readFileSync(path.join(ROOT, 'src', 'host', 'codex-composer.js'), 'utf8');

const HEAD = {
  status: 'idle', model: { id: 'openai.gpt-6.1-sol', name: 'openai.gpt-6.1-sol', short: 'openai.gpt-6.1-sol' },
  contextUsed: 57733, contextWindow: 475000, compactAt: 450000, compactSource: 'window',
  windowFrom: { kind: 'default', value: 500000 },
  totals: { input: 22645134, cacheRead: 22448322, output: 71704, reasoning: 31396, total: 22716838 },
};

test('the meter\'s box is Codex\'s: the model and share, a bar with the compaction mark, a row per figure, the work plan, Click to compact now', () => {
  const m = CH.meterModel(HEAD, { effort: 'ultra', plan: 'injected 6 times since the conversation began: 28554 characters', compact: true });
  assert.equal(m.who, 'openai.gpt-6.1-sol ultra');
  assert.equal(m.figures, '57.7k / 475.0k tokens (12%)');
  assert.equal(Math.round(m.share * 10) / 10, 12.2);
  assert.equal(Math.round(m.mark * 10) / 10, 94.7, 'the mark where Codex compacts');
  const words = m.rows.map((r) => (r.kind === 'row' ? `${r.name}|${r.value}|${r.share || ''}${r.dim ? '|dim' : ''}` : `${r.kind}:${r.text}`));
  assert.deepEqual(words, [
    'Context window|475.0k|',
    "note:95% of 500.0k · Codex's default for openai.gpt-6.1-sol",
    'In context|57.7k|12.2%',
    'Free|417.3k|87.8%|dim',
    'Auto-compact at|450.0k|94.7%',
    "note:392.3k to go · 90% of the model's full window",
    'head:This conversation',
    'Input|22.6M|', 'Cached input|22.4M||dim', 'Output|71.7k|', 'Reasoning|31.4k||dim', 'Total|22.7M|',
    'plan:Work plan: injected 6 times since the conversation began: 28554 characters',
    'foot:Click to compact now.',
  ]);
  const plain = CH.meterModel({ ...HEAD, totals: null, windowFrom: null }, {});
  assert.deepEqual(plain.rows.map((r) => r.kind), ['row', 'row', 'row', 'row', 'note'], 'no source, totals, plan or click line without them');
  assert.equal(CH.meterModel({ ...HEAD, compactAt: 0 }, {}), null, 'without a compaction point the page keeps its own box');
  assert.equal(CH.meterModel({ ...HEAD, contextWindow: 0 }, {}), null);
});

test('a click on the meter compacts while no turn runs, and says why not while one does', () => {
  assert.equal(CH.meterClick('idle'), 'compact');
  assert.equal(CH.meterClick('busy'), 'busy');
  assert.equal(CH.COMPACT_BUSY, 'Compact is disabled while a chat is in progress');
  assert.match(OWN, /function ringClick\(e\) \{\n\s*if \(deps\.caps\(\)\.compact !== true\) return false;/, 'only where the conversation compacts');
  assert.match(PAGE, /ring\.addEventListener\('click', \(e\) => \{\n\s*if \(CH && CH\.ringClick\(e\)\) return;/, 'chat.js hands a Codex page\'s click to it first');
  assert.match(PAGE, /function fillCtxBox\(\) \{\n\s*if \(CH && CH\.fillCtxBox\(ctxBox, meterPlan\)\) return;/, 'and the box over the meter');
  assert.match(PAGE, /const CH = AGENT === 'Codex' && window\.CodexChrome \?/, 'only a Codex page has it: the others keep the ring as it was');
});

test('a reply\'s … menu holds Branch in new chat and Hook stats; the copies are the header\'s', () => {
  const page = [{ id: 'hooks', label: 'Hook stats' }, { id: 'reply-md' }, { id: 'reply-text' }, { id: 'conv-md' }, { id: 'cwd' }];
  assert.deepEqual(CH.replyRows(page, { branch: true, branchable: true }).map((r) => [r.id, r.label, !!r.disabled]), [['branch', 'Branch in new chat', false], ['hooks', 'Hook stats', false]]);
  assert.equal(CH.replyRows(page, { branch: true, branchable: false })[0].disabled, true, 'greyed while this reply cannot branch');
  assert.deepEqual(CH.replyRows(page.slice(1), { branch: false }), [], 'nothing of the copies');
  assert.match(PAGE, /if \(what === 'branch'\) \{ if \(host\.branchBtn && !host\.branchBtn\.hidden\) host\.branchBtn\.click\(\); return; \}/);
  assert.match(PAGE, /if \(CH\) CH\.replyMenu\(copyMenu, \{ branch: caps\.branch === true, branchable: !!\(host\.branchBtn && !host\.branchBtn\.hidden\) \}\);\n\s*copyMenu\.hidden = false;/);
  assert.match(CSS, /body\.cx-chrome \.reply-branch \{\n\s*display: none;/, 'the branch button is in the menu instead');
});

test('a sub-agent\'s page is headed as Codex\'s: a back button, then its dot and name, or its own title, dot and nickname', () => {
  assert.deepEqual(CH.childHead({ parent: { id: 'p1', title: 'Import bank statements', agentName: ' Verify  totals ', nickname: 'Mill', ownTitle: 'Spawn a sub-agent…' }, open: true }),
    { name: 'Verify totals', nickname: 'Mill', ownTitle: 'Spawn a sub-agent…', open: true });
  assert.equal(CH.childHead({ parent: { id: 'p1', title: 'Import bank statements', nickname: 'Mill' }, open: true }).name, 'Mill', 'with no agent path, its nickname');
  assert.equal(CH.childHead({ parent: { id: 'p1', title: 'Import bank statements' } }).ownTitle, 'Import bank statements', 'its own title falls back on the parent\'s');
  assert.equal(CH.childHead({ parent: null }), null);
  assert.equal(CH.childHead({ parent: { id: 'p1', agentName: 'Mill' } }).open, false, 'the back button opens nothing while the page cannot open conversations');
  assert.match(OWN, /if \(m\.type !== 'parent'\) return;\n\s+child = childHead\(m\);\n\s+document\.body\.classList\.toggle\('cx-child-head', !!child\);/,
    'the page\'s own parent message heads it');
  assert.match(OWN, /const own = document\.body\.dataset\.conversation \|\| '';\n\s+return own && window\.CodexDots \? \[window\.CodexDots\.dotEl\(document, own, 14\)\] : \[\];/,
    'the dot of the page\'s own conversation, the sub-agent\'s thread');
  assert.match(OWN, /backBtn\.addEventListener\('click', \(\) => \{\n\s+closePop\(false\);\n\s+if \(child && child\.open\) api\.postMessage\(\{ type: 'openParent' \}\);/,
    'the back button opens the conversation that started it');
  assert.match(OWN, /titleBtn\.addEventListener\('click', openRecent\);/, 'the title opens Recent chats, on a sub-agent\'s page too');
  assert.match(CSS, /body\.cx-child-head #parentBar \{\n\s+display: none !important;/, 'the line chat.js draws over the log stays hidden, so there is one line');
});

test('the header\'s Chat actions and Settings menus have Codex\'s rows', () => {
  const rows = CH.chatActions({ rename: true, archive: true, cwd: true });
  assert.deepEqual(rows.map((r) => r.label), ['Rename', 'Copy', 'Archive']);
  assert.deepEqual(rows[1].sub.map((r) => r.label), ['Copy deeplink', 'Copy as Markdown', 'Copy working directory']);
  assert.deepEqual(CH.chatActions({}).map((r) => r.label), ['Copy'], 'Rename and Archive only where the page has those commands');
  assert.deepEqual(CH.chatActions({}).find((r) => r.id === 'copy').sub.map((r) => r.id), ['deeplink', 'markdown', 'cwd'], 'the working directory greyed without a folder');
  assert.deepEqual(CH.SETTINGS_ROWS.map((r) => r.label), ['Codex settings', 'Keyboard shortcuts']);
  for (const name of ['Chat actions', 'Recent chats', 'Settings', 'New chat']) assert.ok(OWN.includes(`'${name}'`), name);
});

test('the box reads as Codex\'s composer has it: a new conversation asks for anything, one under way asks for a follow-up, also while a turn runs', () => {
  assert.equal(CH.placeholderOf({ plan: true, started: true }), 'Describe your task to generate a plan...', 'three full stops, as Codex writes it');
  assert.equal(CH.placeholderOf({ goal: true }), 'Describe your goal, define measurable outcomes for best results');
  assert.equal(CH.placeholderOf({ started: true, agents: true }), 'Ask for follow up changes or @ to tag an agent');
  assert.equal(CH.placeholderOf({ started: true }), 'Ask for follow-up changes', 'a conversation under way');
  assert.equal(CH.placeholderOf({ started: true, home: true }), 'Ask for follow-up changes', 'in the sidebar too');
  assert.equal(CH.placeholderOf({}), 'Ask Codex anything. @ to use plugins or mention files', 'a new conversation in a tab');
  assert.equal(CH.placeholderOf({ home: true }), 'Do anything', 'a new conversation in the sidebar, where it is Codex\'s home page');
  assert.equal(CH.placeholderOf({ home: true, plan: true }), 'Describe your task to generate a plan...', 'in plan mode, the plan placeholder wins over the home page\'s');
  assert.match(PAGE, /if \(CH\) \{\n\s*input\.placeholder = CH\.placeholder\(\{ plan: T\.planOn\(lastOptions\), started: userEntries\.length > 0 \|\| welcomeHeld,\n\s*home: document\.documentElement\.dataset\.place === 'sidebar' \}\);\n\s*\}\n\s*if \(goalMode\)/,
    'chat.js puts it in a Codex page\'s box whether or not a turn runs, in place of Ask Codex and Queue another message…');
});

test('the model pill names the model and the effort as Codex does', () => {
  assert.deepEqual(CH.modelWords('gpt-5.5', { id: 'gpt-5.5', name: 'GPT-5.5' }, 'medium'), { model: '5.5', effort: 'Medium' });
  assert.deepEqual(CH.modelWords('openai.gpt-6.1-sol', null, 'ultra'), { model: 'Custom', effort: 'Ultra' }, 'a model Codex does not list is Custom');
  assert.deepEqual(CH.modelWords('o3', { id: 'o3', name: 'o3' }, ''), { model: 'o3', effort: '' });
  assert.deepEqual(['GPT-5.6-Sol', 'GPT-6.1 Terra', 'gpt-5.6-terra', 'GPT-5.5', 'gpt-oss-120b'].map(CH.shortName), ['5.6 Sol', '6.1 Terra', '5.6 Terra', '5.5', 'Oss-120b'],
    'a listed model by its name as Codex\'s composer writes it');
  assert.equal(CH.modelWords('codex/gpt-5.6-sol', { id: 'codex/gpt-5.6-sol', name: 'GPT-5.6-Sol' }, 'low').model, '5.6 Sol');
  assert.deepEqual(['low', 'medium', 'high', 'xhigh', 'minimal', 'none'].map(CH.effortName), ['Light', 'Medium', 'High', 'Extra High', 'Minimal', 'None']);
  assert.match(OWN, /Use Left and Right arrow keys to adjust power/, 'the slider reads out as Codex\'s');
  assert.equal(CH.modelKey({ key: 'M', shiftKey: true, ctrlKey: true }), true, 'Ctrl+Shift+M opens the model popup');
  assert.match(OWN, /window\.addEventListener\('keydown', \(e\) => \{\n\s*if \(modelKey\(e\)\) \{\n\s*const m = \$\('model'\);\n\s*if \(m && !m\.hidden\) \{ e\.preventDefault\(\); e\.stopImmediatePropagation\(\); m\.click\(\); \}/,
    'the key is taken on the window before it bubbles there, where VS Code would also open its Problems panel');
  assert.match(OWN, /openRecentModels\(deps\.form\);\n\s*\}\n\s*\}, true\);/, 'in the capture phase');
  const HOME = fs.readFileSync(path.join(ROOT, 'media', 'codex-home.js'), 'utf8');
  assert.match(HOME, /window\.addEventListener\('keydown', \(e\) => \{\n\s*if \(!H\.codex \|\| modelBtn\.hidden \|\| !CH\.modelKey\(e\)\) return;\n\s*e\.preventDefault\(\);\n\s*e\.stopImmediatePropagation\(\);\n\s*openModel\(\);\n\s*\}, true\);/,
    'and so on the home page');
});

test('the approval mode is a menu under Codex\'s question, Custom for config.toml\'s', () => {
  const rows = CH.approvalRows([{ value: 'ask', name: 'Ask for approval', description: 'Always ask' }, { value: 'full-access', name: 'Full access', description: 'Unrestricted' },
    { value: 'custom', name: 'Custom (config.toml)' }], 'custom');
  assert.deepEqual(rows.map((r) => [r.value, r.current, r.warn]), [['ask', false, false], ['full-access', false, true], ['custom', true, false]]);
  assert.equal(CH.approvalWord('Custom (config.toml)'), 'Custom');
  assert.equal(CH.APPROVAL_TITLE, 'How should Codex actions be approved?');
  assert.match(CH.APPROVAL_LEARN, /^https:\/\/developers\.openai\.com\/codex\//);
  assert.deepEqual(CH.IDE_HOVER, ['Include context from IDE such as selection state and open files', '/ide to toggle']);
});

test('the slash menu says how full the context is under Compact, and Branch chat and MCP open lists of their own', () => {
  assert.equal(CH.compactDescription(12.2), "Compact this chat's context (12% full)");
  assert.equal(CH.compactDescription(null), "Compact this chat's context");
  assert.deepEqual(Object.keys(CH.SUBMENUS), ['fork', 'mcp', 'model', 'reasoning']);
  assert.match(PAGE, /if \(menu\.kind === 'slash' && CH && CH\.slashPick\(it\)\) \{/);
  assert.match(PAGE, /if \(CH\) CH\.slashRow\(it, row\);/);
});

test('the chat page loads the file before chat.js, with its stylesheet', () => {
  assert.ok(pageAt('codex-chrome.js') > 0 && pageAt('chat.js') > pageAt('codex-chrome.js'));
  assert.match(OWN, /looks up\s+their APIs only when it first needs them/, 'it runs before the kit and the ring\'s file, so it looks them up on first use');
  assert.ok(pageAt('codex-chrome.css') > 0);
  assert.match(COMPOSER_HOST, /return chrome\.onMessage\(msg\);/, 'the host hands it the page\'s messages its other parts do not take');
});

test('Recent chats lists only the page\'s own agent\'s conversations', () => {
  const list = { self: 'c1', rows: [{ id: 'c1', key: 'a', s: 'codex', title: 'One' }, { id: 'x', key: 'b', s: 'claude-code', title: 'Two' }, { id: 'c2', key: 'c', s: 'codex', title: 'Three' }], sources: [] };
  assert.deepEqual(L.shown(list, '', true).map((r) => r.key), ['a', 'c']);
  assert.deepEqual(L.shown(list, '', false).map((r) => r.key), ['a', 'b', 'c'], 'the history button keeps every agent');
  assert.deepEqual(L.shown({ ...list, self: 'gone' }, '', true).map((r) => r.key), ['a', 'b', 'c'], 'every row when the page\'s own is not listed');
  const page = fs.readFileSync(path.join(ROOT, 'media', 'history-list.js'), 'utf8');
  assert.match(page, /recent && row\.time === 'now' \? \{ \.\.\.row, time: 'just now' \} : row/, 'a conversation active this minute is "just now"');
  assert.match(page, /input\.placeholder = recent \? 'Search recent chats' : 'Search sessions…';/);
});

test('the host copies codex://threads/<id>, opens the Keyboard Shortcuts, and lists the MCP servers in Codex\'s words', async () => {
  assert.equal(host.deeplinkOf('019a-77ff'), 'codex://threads/019a-77ff');
  assert.equal(host.deeplinkOf('bad id'), '');
  assert.deepEqual(host.serverForPage({ name: 'work_plan', enabled: true, authStatus: 'unsupported' }), { name: 'work_plan', state: 'Enabled', how: 'Auth unsupported' });
  assert.deepEqual(host.serverForPage({ name: 'docs', enabled: false, authStatus: 'oAuth' }), { name: 'docs', state: 'Disabled', how: 'Authenticated (OAuth)' });
  const posts = [], copied = [], commands = [];
  const vscode = { env: { clipboard: { writeText: async (t) => { copied.push(t); } } }, commands: { executeCommand: async (...a) => { commands.push(a); } }, window: {}, Uri: { file: (p) => ({ fsPath: p }) } };
  const engine = { mcpServers: async () => ({ servers: [{ name: 'work_plan', enabled: true, authStatus: 'notLoggedIn' }] }) };
  const c = host.createCodexChrome({ conversation: { id: '019a-77ff', cwd: '/w' }, engine: () => engine, post: (m) => posts.push(m), vscode });
  assert.equal(c.onMessage({ type: 'codexSkills' }), false, 'not its message');
  assert.equal(c.onMessage({ type: 'cxChromeCopyLink' }), true);
  c.onMessage({ type: 'cxChromeShortcuts' });
  c.onMessage({ type: 'cxChromeMcp', seq: 3 });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(copied, ['codex://threads/019a-77ff']);
  assert.deepEqual(commands, [['workbench.action.openGlobalKeybindings', 'agentTower']]);
  assert.deepEqual(posts, [{ type: 'copied', tag: 'deeplink', ok: true }, { type: 'cxChromeMcp', seq: 3, servers: [{ name: 'work_plan', state: 'Enabled', how: 'Not authenticated' }] }]);
});

test('Files and folders sends an image picked back as an image, and the rest as paths', async () => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'cxchrome-'));
  const png = path.join(dir, 'shot.png'), txt = path.join(dir, 'notes.txt');
  fs.writeFileSync(png, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(txt, 'hi');
  const posts = [];
  let asked = null;
  const vscode = { env: {}, commands: {}, Uri: { file: (p) => ({ fsPath: p }) },
    window: { showOpenDialog: async (o) => { asked = o; return [{ fsPath: png }, { fsPath: txt }, { fsPath: dir }]; } } };
  const c = host.createCodexChrome({ conversation: { id: 'a', cwd: dir }, engine: () => null, post: (m) => posts.push(m), vscode });
  c.onMessage({ type: 'cxChromePick' });
  for (let i = 0; i < 20 && !posts.length; i++) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([asked.canSelectFiles, asked.canSelectFolders, asked.canSelectMany], [true, true, true], 'files and folders at once');
  assert.deepEqual(posts[0].paths, [txt, dir]);
  assert.deepEqual(posts[0].images, [{ name: 'shot.png', dataUrl: 'data:image/png;base64,iVBORw==' }]);
});

test("a Codex page's slash menu names the rows Codex's own panel names by their title, IDE context among them; the rest keep their /command", () => {
  const X = require('../../media/codex-chrome.js');
  assert.deepEqual(['ide', 'fork', 'compact', 'feedback', 'goal', 'init', 'mcp', 'plan', 'status', 'new', 'review', 'reasoning', 'history'].map((name) => X.slashTitle({ name })),
    ['IDE context', 'Branch chat', 'Compact', 'Feedback', 'Goal', 'Init', 'MCP', 'Plan mode', 'Status', 'New chat', 'Code review', 'Reasoning', '']);
  assert.equal(X.slashTitle({ name: 'toString' }), '', 'only its own names');
  const PAGE = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(PAGE, /const title = CH \? \(typeof it\.displayTitle === 'string' && it\.displayTitle\) \|\| CH\.slashTitle\(it\) : '';\n\s*row\.append\(matchName\(title \? '' : '\/', title \|\| it\.name, menu\.token\.query\), matchDesc\(title \|\| it\.name, it\.description, menu\.token\.query\)\);/,
    'only on a Codex page, whose chrome is CH');
});
