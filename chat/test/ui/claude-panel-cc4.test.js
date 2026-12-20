// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for four things a Claude Code conversation's page draws as the Claude Code panel does (media/chat.js,
 * media/agent-own.js, media/chat.css): a command of the program's own picked from the / menu is sent at once; an MCP
 * call's row is named "<server> MCP · <the tool's words>" and shows its result once the call has ended; a reply's table
 * is in a box that carries its edge; and the Copy under a reply has the panel's words and shows when the panel's does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const O = require('../../media/agent-own.js');
const C = require('../../media/composer.js');
const X = require('../../media/page-extras.js');
const { el, icon } = require('./codex-fake-page.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
/* The page's function `name`, up to the closing brace at its own indent. */
const fnSrc = (name) => {
  const m = new RegExp(`\\n( *)function ${name}\\([^)]*\\) \\{\\n[\\s\\S]*?\\n\\1\\}\\n`).exec(PAGE);
  assert.ok(m, `function ${name} in chat.js`);
  return m[0];
};
const line = (re) => { const m = re.exec(PAGE); assert.ok(m, String(re)); return m[0]; };

/* The page's accept and sendPicked, run on a box holding `box` with the / menu open on its first slash, `item` its
   only row: { box, sent, log, images, picked } once the row is taken, with Tab when `tab`. `submit` is the page's
   sending, which empties the box, or keeps it when `refuse` (a conversation that takes no message). */
function pickFromMenu(agent, { box, item, tab = false, refuse = false, attachments = false }) {
  const at = box.indexOf('/');
  const space = box.indexOf(' ', at);
  const end = space < 0 ? box.length : space;
  const input = { value: box, setSelectionRange() {}, focus() {} };
  const sent = [];
  const env = {
    input, images: attachments ? [{ name: 'chart.png' }] : [], documents: [], selections: [], picked: attachments ? [{ path: '/w/app/a.ts', rel: 'a.ts', name: 'a.ts' }] : [],
    menu: { kind: 'slash', items: [item], index: 0, token: { start: at, end, query: box.slice(at + 1, end) } },
    log: [],
  };
  const make = new Function('AGENT', 'env', 'C', 'X', 'sent', 'refuse', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n
    let menu = env.menu;
    let picked = env.picked;
    let keepSlashOpen = false;
    const { input, images, documents, selections } = env;
    const CX = null, CH = null, CR = null, EX = null, caps = {}, hostCommands = [];
    const api = { postMessage: (m) => env.log.push(m.type) };
    const closeMenu = () => { menu = null; env.log.push('closeMenu'); };
    const submit = () => {
      if (refuse) return;
      sent.push({ text: input.value, images: images.length, documents: documents.length, selections: selections.length, picked: picked.length });
      input.value = '';
    };
    const saveDraft = () => env.log.push('saveDraft');
    const paintSend = () => {};
    const renderAttachments = () => env.log.push('renderAttachments');
    const acceptReview = () => {}, startMention = () => {}, setGoalMode = () => {}, openReviewMenu = () => env.log.push('review');
    /* The page's putBox puts the words in through the browser's editing; here it sets them directly. */
    const putBox = (next, caret) => { input.value = next; input.setSelectionRange(typeof caret === 'number' ? caret : next.length, typeof caret === 'number' ? caret : next.length); return false; };
    ${fnSrc('sendPicked')}${line(/\n {2}\/\* Whether the row accept takes[^\n]*\n {2}let pickByTab = false;\n/)}${fnSrc('accept')}
    return { pick: (viaTab) => { pickByTab = viaTab; accept(0); }, picked: () => picked, menu: () => menu };`);
  const page = make(agent, env, C, X, sent, refuse);
  page.pick(tab);
  return { box: input.value, sent, log: env.log, images: env.images, picked: page.picked(), menu: page.menu() };
}
const compact = { name: 'compact', description: 'Clear conversation history but keep a summary in context' };

test('on a Claude Code page a command of the program\'s own picked from the / menu is sent at once, bare, as the Claude Code panel sends it', () => {
  const r = pickFromMenu('Claude Code', { box: '/comp', item: compact });
  assert.deepEqual(r.sent.map((s) => s.text), ['/compact'], 'clicked or taken with Enter, it goes at once');
  assert.equal(r.box, '', 'the box is empty after');
  assert.equal(r.menu, null, 'the menu is closed');
  const loop = pickFromMenu('Claude Code', { box: '/lo', item: { name: 'loop', description: 'Run a prompt on an interval' } });
  assert.deepEqual(loop.sent.map((s) => s.text), ['/loop'], 'one that takes words goes without them, as the panel submits it');
  const after = pickFromMenu('Claude Code', { box: '/comp and keep the plan', item: compact });
  assert.deepEqual(after.sent.map((s) => s.text), ['/compact']);
  assert.equal(after.box, 'and keep the plan', 'the words after it stay in the box');
});

test('on a Claude Code page Tab, or words before the slash, put the command in the box for words to follow, as in the Claude Code panel', () => {
  const tab = pickFromMenu('Claude Code', { box: '/comp', item: compact, tab: true });
  assert.deepEqual(tab.sent, [], 'Tab does not send it');
  assert.equal(tab.box, '/compact ', 'Tab completes it in the box');
  const words = pickFromMenu('Claude Code', { box: 'first this /comp', item: compact });
  assert.deepEqual(words.sent, [], 'with words before the slash nothing is sent');
  assert.equal(words.box, 'first this /compact ');
});

test('a command picked on a Claude Code page goes alone: what waits for the next message stays in the box, and a box that takes no message keeps its words', () => {
  const r = pickFromMenu('Claude Code', { box: '/comp see @a.ts', item: compact, attachments: true });
  assert.deepEqual(r.sent, [{ text: '/compact', images: 0, documents: 0, selections: 0, picked: 0 }], 'sent without the picture or the file');
  assert.equal(r.images.length, 1, 'the picture is still there');
  assert.equal(r.picked.length, 1, 'so is the file the words name');
  assert.ok(r.log.includes('renderAttachments'), 'and drawn again');
  assert.equal(r.box, 'see @a.ts');
  const refused = pickFromMenu('Claude Code', { box: '/comp now', item: compact, refuse: true });
  assert.equal(refused.box, '/comp now', 'a refused message leaves the box as it was');
});

test('a Codex page still sends its command on Tab and with words before the slash, with what waits in the box', () => {
  const tab = pickFromMenu('Codex', { box: '/ini', item: { name: 'init', description: 'Create an AGENTS.md file' }, tab: true });
  assert.deepEqual(tab.sent.map((s) => s.text), ['/init']);
  const words = pickFromMenu('Codex', { box: 'first /comp', item: compact, attachments: true });
  assert.deepEqual(words.sent, [{ text: '/compact', images: 1, documents: 0, selections: 0, picked: 1 }]);
  assert.equal(words.box, 'first');
  assert.equal(pickFromMenu('Codex', { box: '/comp', item: compact, refuse: true }).box, '/compact', 'a refused one stays in the box as before');
});

test('the page\'s own commands are not sent by the Claude Code pick, and an OpenCode page puts the agent\'s in the box', () => {
  let ran = 0;
  const own = pickFromMenu('Claude Code', { box: '/con', item: { name: 'context', page: true, over: true, run: () => { ran++; } } });
  assert.deepEqual(own.sent, [], '/context opens its own box');
  assert.equal(ran, 1);
  const oc = pickFromMenu('OpenCode', { box: '/comp', item: compact });
  assert.deepEqual(oc.sent, []);
  assert.equal(oc.box, '/compact ');
  const pick = fnSrc('accept');
  assert.ok(pick.indexOf("it.name === 'review' && caps.reviewBranches") < pick.indexOf('const sendsPick'), '/review still opens its two ways first');
  assert.ok(pick.indexOf('const sendsPick') < pick.indexOf("r = C.insertToken(input.value, menu.token, `/${it.name}`)"), 'before the command would be put in the box');
  assert.match(PAGE, /pickByTab = e\.key === 'Tab';\n\s*accept\(menu\.index >= 0 \?/, 'the keys tell accept a Tab');
});

test('an MCP call is named as the Claude Code panel names its row: the server\'s name and MCP, then the tool\'s words', () => {
  assert.deepEqual(O.mcpHead('mcp__importer__import_details', '{}'), { name: 'Importer MCP', summary: 'import details', tool: 'import details', about: '' });
  assert.equal(O.mcpHead('mcp__ide__getDiagnostics', {}).name, 'Ide MCP', 'the editor server this extension gives the program');
  assert.equal(O.mcpHead('mcp__ide__getDiagnostics', {}).tool, 'get diagnostics');
  assert.equal(O.mcpHead('mcp__claude-vscode__getDiagnostics', {}).name, 'Claude-vscode MCP');
  assert.equal(O.mcpHead('mcp__github__create_pull_request', {}).name, 'GitHub MCP');
  assert.equal(O.mcpHead('mcp__my_ai_tools__run', {}).name, 'My AI Tools MCP');
  assert.equal(O.mcpHead('mcp__claude-in-chrome__navigate', {}).name, 'Claude in Chrome MCP');
  assert.equal(O.mcpHead('mcp__claude_ai_Gmail__search_threads', {}).name, 'claude.ai Gmail MCP');
  assert.equal(O.mcpHead('mcp__plugin_notes_notes__list', {}).name, 'Notes plugin MCP', 'a plugin\'s server');
  assert.equal(O.mcpHead('mcp__plugin_ide_ide__list', {}).name, 'Plugin Ide Ide MCP', 'unless the plugin\'s name is one of Claude\'s own');
  assert.equal(O.mcpHead('mcp__docs__searchHTMLPages', {}).tool, 'search HTML pages');
  assert.equal(O.mcpHead('mcp__docs__read-file', {}).tool, 'read file');
  assert.equal(O.mcpHead('mcp__docs__a__b', {}).tool, 'a b', 'a tool name with __ in it');
  assert.equal(O.mcpHead('Bash', {}), null);
  assert.equal(O.mcpHead('mcp____x', {}), null, 'no server');
});

test('an MCP call\'s row says what it works on after the tool\'s words where its input says it, as the Claude Code panel does', () => {
  assert.equal(O.mcpAbout({ query: 'open bugs' }), 'open bugs');
  assert.equal(O.mcpAbout('{"channel":"general","text":"hi"}'), '#general');
  assert.equal(O.mcpAbout({ url: 'https://example.com/a/b' }), 'example.com');
  assert.equal(O.mcpAbout({ message: 'x'.repeat(50) }), `${'x'.repeat(40)}…`);
  assert.equal(O.mcpAbout({ file_path: `/w/${'d/'.repeat(50)}f.ts` }).startsWith('…'), true, 'a long path keeps its end');
  assert.equal(O.mcpAbout({ uri: 'file:///w/app/src/a%20b.ts' }), '/w/app/src/a b.ts');
  assert.equal(O.mcpAbout({ repo: 'acme/app', pullNumber: 12 }), 'acme/app#12');
  assert.equal(O.mcpAbout({ issue_number: 7 }), '#7');
  assert.equal(O.mcpAbout({ issueKey: 'ABC-12' }), 'ABC-12');
  assert.equal(O.mcpAbout({ key: 'not-a-key' }), '', 'a key field only for an issue\'s key');
  assert.equal(O.mcpAbout({ description: 'two\nlines' }), '', 'not words over several lines');
  assert.equal(O.mcpAbout({ limit: 3 }), '');
  assert.equal(O.mcpAbout('not json'), '');
  assert.equal(O.mcpHead('mcp__tracker__search', { query: 'open bugs' }).summary, 'search open bugs');
});

test('on a Claude Code page an MCP call\'s row has the panel\'s name after a dot, its tool\'s own name as its hover, and shows its result once the call has ended', () => {
  const rows = new Function('O', 'CLOUD', 'PLAN_FILE', 'planRow', 'HD', 'CSAY', 'TN', `${fnSrc('ownRow')}${fnSrc('mcpRow')} return ownRow;`)(O, null, /\.claude\/plans\/[^/]+\.md$/, () => null, {}, null, null);
  assert.deepEqual(rows({ name: 'mcp__importer__import_details', input: '{"statement":"oct"}' }),
    { name: 'Importer MCP', summary: 'import details', tool: 'import details', about: '', mcp: true }, 'its row named by ownRow, marked');
  assert.equal(rows({ name: 'mcp__ide__getDiagnostics', input: '{}' }), null, 'the editor\'s problems keep their own row (O.diagnosticsView)');
  assert.equal(rows({ name: 'Bash', input: '{}' }), null);
  assert.equal(rows({ name: 'WebFetch', summary: 'https://example.com' }).name, 'Web fetch');
  assert.match(PAGE, /const ownOf = hook\('ownCallRow'\);\n\s*const own = NEW_LOOK && ownOf \? ownOf\(item\) : null;\n(?:[^\n]*\n){2}\s*const mcp = !!own && own\.mcp === true && !asking;\n\s*entry\.el\.classList\.toggle\('mcp-row', mcp\);\n\s*if \(mcp\) entry\.name\.title = item\.name; else entry\.name\.removeAttribute\('title'\);/);
  assert.match(PAGE, /if \(mcp && item\.state !== 'running' && !entry\.shownOnce && prompt == null\) \{ entry\.shownOnce = true; setOpen\(entry, true\); \}/,
    'opened once when it ends; closed by the user it stays closed');
  assert.match(PAGE, /const cxMcp = hook\('showsMcpResult'\);\n\s*if \(\(cxMcp \? cxMcp\(\) : false\) && item\.mcp && item\.state !== 'running' && !entry\.shownOnce && prompt == null && !asking\) \{ entry\.shownOnce = true; setOpen\(entry, true\); \}/, 'a Codex page\'s as before');
  assert.match(CSS, /body \.tool\.mcp-row > \.tool-head:has\(> \.tool-lead > \.tool-summary:not\(:empty\)\) \.tool-name::after \{\n  content: '\\00a0\\00b7\\0020' \/ ': ';\n  color: var\(--at-ink-quiet, var\(--muted\)\);\n  font-weight: 400;\n\}/);
});

/* The page's wrapTables run on a reply holding one table on the page of `agent`: the box that took the table's place. */
function wrapOne(agent, cells = []) {
  const table = el('table');
  let put = null;
  table.replaceWith = (b) => { put = b; };
  table.querySelectorAll = (sel) => (sel === 'td' ? cells : []);
  const make = new Function('AGENT', 'el', 'requestAnimationFrame', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${fnSrc('wrapTables')}${line(/\n {2}const TABLE_STEP = 40;\n/)}${line(/\n {2}const LONG_WORD = [^\n]*\n/)} return wrapTables;`);
  const mk = (tag, cls, text) => { const e = el(tag, cls, text); e.appendChild = (k) => e.append(k); return e; };
  make(agent, mk, () => {})({ querySelectorAll: (sel) => (sel === 'table' ? [table] : []) });
  return { box: put, table };
}

test('on a Claude Code or OpenCode page a reply\'s table is in the Claude Code panel\'s box: the edge, corners and fill on it, a scrolling group named Table inside', () => {
  assert.match(PAGE, /\n    wrapTables\(target\);\n/);
  const { box, table } = wrapOne('Claude Code');
  assert.equal(box.className, 'md-table boxed');
  assert.equal(box.children.length, 1);
  const scroll = box.children[0];
  assert.equal(scroll.className, 'table-scroll');
  assert.equal(scroll.getAttribute('role'), 'group');
  assert.equal(scroll.getAttribute('aria-label'), 'Table');
  assert.equal(scroll.tabIndex, 0);
  assert.deepEqual(scroll.children, [table]);
  assert.equal(wrapOne('OpenCode').box.className, 'md-table boxed', 'an OpenCode page\'s as a Claude Code one\'s');
  assert.equal(wrapOne('Codex').box.className, 'md-table', 'a Codex page\'s as before');
  /* A cell with an unbroken word of 25 or more characters may wrap inside that word and keeps a 12ch minimum width,
     as the panel's data-long-word cells do (chat.css). */
  const cells = () => ['src/engines/claude/history-reader.js', 'short words only', 'a'.repeat(24)].map((t) => ({ textContent: t, dataset: {} }));
  for (const agent of ['Claude Code', 'OpenCode']) {
    const c = cells();
    wrapOne(agent, c);
    assert.deepEqual(c.map((x) => x.dataset.longWord), ['unbroken', undefined, undefined], agent);
  }
  const cx = cells();
  wrapOne('Codex', cx);
  assert.deepEqual(cx.map((x) => x.dataset.longWord), [undefined, undefined, undefined], 'no cell of a Codex page is marked');
  assert.match(CSS, /\nbody\[data-look="panel"\] \.md \.md-table td\[data-long-word\] \{\n {2}min-width: 12ch;\n\}\nbody\[data-look="panel"\] \.md \.md-table td\[data-long-word="unbroken"\] \{\n {2}overflow-wrap: anywhere;\n\}/);
  const rule = (sel) => { const at = CSS.indexOf(`\n${sel} {\n`); assert.ok(at >= 0, sel); return CSS.slice(at, CSS.indexOf('\n}', at)); };
  const boxed = rule('body .md .md-table.boxed');
  for (const want of ['width: fit-content;', 'max-width: 100%;', 'border-radius: 8px;', 'background: var(--at-well);', 'margin: 0.85em 0 4px;']) assert.ok(boxed.includes(want), want);
  assert.match(boxed, /border: 1px solid oklab\(from var\(--at-bg\) 0\.32 a b \/ clamp\(0, \(0\.2 - l\) \* 99, 1\)\);/, 'the edge a table had');
  assert.ok(rule(':root[data-place="tab"] body:not(.vscode-high-contrast) .md .md-table.boxed').includes('background: var(--tab-well);'));
  assert.ok(rule('body.vscode-light .md .md-table.boxed').includes('border-color: var(--at-hairline);'));
  assert.ok(rule('body.vscode-high-contrast .md .md-table.boxed').includes('border-color: var(--vscode-contrastBorder);'));
  const inner = rule(':root .md .md-table.boxed > .table-scroll > table');
  for (const want of ['display: table;', 'border: none;', 'background: none;', 'margin: 0;', 'border-radius: 0;']) assert.ok(inner.includes(want), want);
});

/* The Copy button's words on the page of `agent`, as the page's lines declare them with the hook that page has. */
function copyWords(agent) {
  return new Function('AGENT', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${copyLines()} return [REPLY_COPY, REPLY_COPY_NAME];`)(agent, pageHook({ AGENT: agent }));
}
/* The page's lines that declare the Copy button's words, the hook they take first. */
function copyLines() {
  return line(/\n {2}const replyCopy = hook\('replyCopy'\);\n {2}const REPLY_COPY = [^\n]*\n/);
}

test('the Copy under a reply on a Claude Code page is the Claude Code panel\'s: Copy response, Copy response to clipboard for a screen reader, a check for two seconds', () => {
  assert.deepEqual(copyWords('Claude Code'), ['Copy response', 'Copy response to clipboard']);
  assert.deepEqual(copyWords('Codex'), ['Copy response', 'Copy response to clipboard']);
  assert.deepEqual(copyWords('OpenCode'), ['Copy the reply', 'Copy the reply'], 'an OpenCode page keeps its words');
  const host = { el: el('div', 'msg reply tl'), item: { id: 'r-1' } };
  host.el.appendChild = (k) => host.el.append(k);
  const make = new Function('AGENT', 'el', 'icon', 'addBranchButton', 'MP', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\nlet marked = new Set(); const MARK_TIP = 'Bookmark the reply';
    ${copyLines()}${fnSrc('actButton')}${fnSrc('replyActions')}${fnSrc('paintMark')} return replyActions;`);
  make('Claude Code', el, icon, () => {}, null, pageHook({ AGENT: 'Claude Code' }))(host);
  assert.equal(host.copyBtn.title, 'Copy response');
  assert.equal(host.copyBtn.getAttribute('aria-label'), 'Copy response to clipboard');
  assert.match(PAGE, /act\.replaceChildren\(icon\('check'\)\);\n\s*if \(AGENT === 'OpenCode'\) \{ act\.title = 'Copied'; act\.setAttribute\('aria-label', 'Copied'\); \}/, 'its words stay while it shows the check');
  assert.match(PAGE, /if \(AGENT !== 'OpenCode'\) sayToReader\('Copied to clipboard'\);/, 'a screen reader hears it copied');
  assert.match(PAGE, /act\.title = act\.dataset\.words \|\| REPLY_COPY; act\.setAttribute\('aria-label', act\.dataset\.name \|\| REPLY_COPY_NAME\); \}, AGENT === 'OpenCode' \? 1500 : 2000\);/, 'two seconds');
});

test('on a Claude Code or OpenCode page Copy and Bookmark always show under the last reply once its turn has ended, and under another reply only on pointing, focus or a bookmark', () => {
  const at = CSS.indexOf('\nbody[data-agent] .msg.reply > .reply-acts > .reply-act {\n  opacity: 0;\n}');
  assert.ok(at >= 0, 'not shown at rest');
  const shown = CSS.slice(at, CSS.indexOf('\n}', CSS.indexOf('opacity: 1;', at)));
  assert.ok(shown.includes('body[data-agent][data-look="panel"] .msg.reply.last-reply.turn-tail > .reply-acts > .reply-act,'),
    'under the last reply once it ends its turn (chat.js replyActions); a queued message after it does not count (sibling-rules.test.js)');
  assert.ok(shown.includes('body[data-agent] .msg.reply:is(:hover, :focus-within) > .reply-acts > .reply-act,'), 'under a reply that is pointed at or has the focus');
  assert.ok(shown.includes('body[data-agent] .msg.reply > .reply-acts:has(> .reply-mark.on) > .reply-act {\n  opacity: 1;'), 'under a bookmarked reply');
  assert.ok(!/body\[data-agent="(OpenCode|Claude Code)"\] \.msg\.reply > \.reply-acts/.test(CSS), 'an OpenCode page as a Claude Code one');
  assert.deepEqual([...CSS.matchAll(/^\s*body\[data-look="codex"\] \.msg\.reply > \.reply-acts[^{]*\{/gm)].map((m) => m[0].trim()),
    ['body[data-look="codex"] .msg.reply > .reply-acts:has(> [aria-expanded="true"]) > .reply-act {', 'body[data-look="codex"] .msg.reply > .reply-acts > .reply-act {'],
    "a Codex page shows them the same way, and also while its … menu is open or when there is no pointer to hover, as Codex's own page does");
});
