// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the chat sidebar's home page draws what Codex's own home page draws (src/host/chat-sidebar.js): the toolbar's
 * "+" and Goal, the effort slider's stops and knob, the hover boxes, the Status tray, and the Chats it lists.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const sidebarMod = require('../../src/host/chat-sidebar');

const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
const markup = html.replace(/<script[\s\S]*?<\/script>/g, '');
const rule = (sel) => {
  const i = html.indexOf(`${sel} {`);
  return i < 0 ? '' : html.slice(i, html.indexOf('}', i) + 1);
};

test('the home page\'s "+" has no title of the browser\'s own, its hover being the page\'s', () => {
  const add = markup.match(/<button id="homeAdd"[^>]*>/)[0];
  assert.ok(!/ title=/.test(add), add);
  assert.match(add, /aria-label="Add files and more"/);
});

test('Goal in the home toolbar is a pill with its icon and the word, the icon a cross under the pointer, and no title', () => {
  const goal = markup.match(/<button id="homeGoal"[\s\S]*?<\/button>/)[0];
  assert.ok(!/ title=/.test(goal), 'no title');
  assert.match(goal, /aria-label="Clear goal"/);
  assert.match(goal, /<span class="home-goal-icon" aria-hidden="true"><svg[\s\S]*<span class="home-goal-x" aria-hidden="true"><svg[\s\S]*<span class="home-goal-word">Goal<\/span>/);
  assert.ok(!/#homeAdd, #homeGoal \{ width: 28px/.test(html), 'not a 28px square');
  assert.equal(rule('#homeGoal'), '#homeGoal { gap: 4px; padding: 0 8px; }');
  assert.match(html, /#homeGoal \.home-goal-x, #homeGoal:hover \.home-goal-icon \{ display: none; \}/);
  assert.match(html, /#homeGoal:hover \.home-goal-x \{ display: inline-flex; \}/);
});

test('a stop of the effort slider under the pointer grows twice and darkens, not while the track is pressed; the knob\'s edge is half a pixel', () => {
  assert.match(html, /\.home-effort-track:not\(\[data-pointer-down="true"\]\) \.home-effort-stop:not\(\.current\):hover \{ transform: translate\(-50%, -50%\) scale\(2\); filter: brightness\(\.85\); \}/);
  assert.match(rule('.home-effort-stop.current'), /border: 0\.5px solid color-mix\(in oklab, var\(--vscode-foreground\) 12%, transparent\);/);
});

test('a hover box can be centred, and a key in it drawn as a small button', () => {
  assert.equal(rule('.home-tip.home-tip-center'), '.home-tip.home-tip-center { text-align: center; }');
  assert.match(rule('.home-tip-key'), /display: inline-block;[^}]*border: 1px solid [^;]+;[^}]*border-radius: 4px;/);
});

test('Status\'s rows are 1.625 high, and in two columns once the tray is 384px wide inside', () => {
  assert.match(rule('.home-status'), /container-type: inline-size;/);
  assert.match(rule('.home-status-rows'), /grid-template-columns: 1fr;[^}]*line-height: 1\.625;/);
  assert.match(html, /@container \(min-width: 384px\) \{ \.home-status-rows \{ grid-template-columns: max-content minmax\(0, 1fr\); column-gap: 16px; \} \.home-status-section, \.home-status-rows > \.home-status-value:only-child \{ grid-column: 1 \/ -1; \} \}/);
});

const row = (key, s, o = {}) => ({ key, s, id: key, title: key, time: 't-' + key, hover: 'h-' + key, ...o });
const ROWS = [
  row('c1', 'codex', { createdAt: 1000 }),
  row('a1', 'claude-code', { runs: true }),
  row('c2', 'codex', { createdAt: 2000 }),
  row('o1', 'opencode', {}),
  row('c3', 'codex', { createdAt: 3000, unread: true }),
  row('c4', 'codex', { createdAt: 4000, runs: true }),
  row('c5', 'codex', { createdAt: 5000, needs: true }),
  row('c6', 'codex', { createdAt: 6000 }),
];
const age = (ms, now) => `${(now - ms) / 1000}s`;

test('Codex\'s home page lists Codex\'s conversations alone, those running, waiting or unread first, at least three', () => {
  const c = sidebarMod.homeChats({ rows: ROWS, total: 8 }, { codex: true, recent: 3, now: 10000, age });
  assert.deepEqual(c.rows.map((r) => r.key), ['c3', 'c4', 'c5'], 'the marked ones first, all of them even past three');
  assert.deepEqual(c.rows.map((r) => [r.time, r.mark]), [['', 'unread'], ['', 'running'], ['', 'running']], 'a mark in place of the time');
  assert.deepEqual([c.total, c.more], [6, true], 'View all counts Codex\'s, and shows while more are left');
  const fewer = sidebarMod.homeChats({ rows: ROWS.map((r) => ({ ...r, runs: false, needs: false, unread: false })) }, { codex: true, recent: 3, now: 10000, age });
  assert.deepEqual(fewer.rows.map((r) => [r.key, r.time, r.mark]), [['c1', '9s', ''], ['c2', '8s', ''], ['c3', '7s', '']],
    'with none marked, those active last, each with when it was started');
  const all = sidebarMod.homeChats({ rows: ROWS.filter((r) => r.key === 'c1' || r.key === 'c2') }, { codex: true, recent: 3, now: 10000, age });
  assert.deepEqual([all.rows.length, all.total, all.more], [2, 2, false], 'no View all when every one is listed');
  const unknown = sidebarMod.homeChats({ rows: [row('cx', 'codex')] }, { codex: true, now: 10000, age });
  assert.equal(unknown.rows[0].time, '', 'no time for one whose start is not known');
});

test('another agent\'s home page lists the three conversations of every agent active last, with when each was', () => {
  const c = sidebarMod.homeChats({ rows: ROWS, total: 8 }, { codex: false, recent: 3, now: 10000, age });
  assert.deepEqual(c.rows.map((r) => [r.key, r.time, r.mark]), [['c1', 't-c1', ''], ['a1', 't-a1', ''], ['c2', 't-c2', '']]);
  assert.deepEqual([c.total, c.more], [8, true]);
});

test('the page draws its Chats with that function, again when the home page becomes Codex\'s or stops being it', () => {
  assert.ok(html.includes(`const homeChats = ${sidebarMod.homeChats.toString()};`), 'embedded by its source');
  assert.match(html, /if \(m && m\.type === 'homeCodex'\) \{ chatsCodex = m\.on === true; drawChats\(\); return; \}/);
  assert.match(html, /all\.hidden = !c\.more;/);
  assert.match(html, /if \(r\.mark\) \{ w\.className = 'home-time home-mark ' \+ r\.mark;/);
  assert.match(html, /\.home-mark\.running \{[^}]*animation: home-turn/);
});

test('Goal\'s cross in the home toolbar is the round one Codex\'s home page draws, so the page has nothing to change in it', () => {
  const HOME = require('../../media/codex-home.js');
  const x = (markup.match(/<span class="home-goal-x" aria-hidden="true">([\s\S]*?)<\/span>/) || [])[1];
  assert.equal(x, HOME.CLEAR_MARK);
});

test('Codex\'s sign-in page over the home page uses the same green as in a tab', () => {
  const CHAT = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  const start = CHAT.indexOf("/* ---------- a Codex page's accent: the green of the extension's icon ---------- */");
  const end = CHAT.indexOf('\nbody[data-agent="Codex"]:not(.vscode-high-contrast) {', start);
  assert.ok(start >= 0 && end > start, 'chat.css has the tokens under that heading, before the rule that sets the theme\'s colours to them');
  const tokens = CHAT.slice(start, end);
  for (const sel of ['body[data-look="codex"]', 'body.vscode-light[data-look="codex"]', 'body.vscode-high-contrast[data-look="codex"]']) {
    assert.ok(tokens.includes(`\n${sel} {\n  --cx-`), `the tokens for ${sel}`);
  }
  assert.match(tokens, /body\[data-look="codex"\] \{\n  --cx-green: #3dd68c;/);
  assert.ok(!/--vscode-(focusBorder|button-background)\s*:/.test(tokens), 'the tokens alone: that block sets none of the theme\'s colours to them');
  assert.ok(html.includes(tokens), 'the home page embeds them');
  assert.match(rule('body[data-look="codex"]:not(.vscode-high-contrast) .cx-signin'), /--vscode-button-background: var\(--cx-accent-fill\);[^}]*--vscode-button-foreground: var\(--cx-on-accent\);[^}]*--vscode-button-hoverBackground: var\(--cx-accent-hover\);/);
  assert.match(html, /if \(m\.on\) document\.body\.dataset\.agent = 'Codex'; else delete document\.body\.dataset\.agent;/, 'the body is marked data-agent="Codex" only while the Codex home page shows');
});

test('on Codex\'s home page the send button, the dialogs\' main buttons and the focused box\'s border are a Codex page\'s green; on another agent\'s home page they are the theme\'s', () => {
  /* The home page's own rules, for every agent, draw them in the theme's colours. */
  assert.equal(rule('#start:hover'), '#start:hover { background: var(--vscode-button-hoverBackground); }');
  assert.match(html, /#start \{[^}]*background: var\(--vscode-button-background\); color: var\(--vscode-button-foreground\); \}/);
  assert.equal(rule('#home:focus-within'), '#home:focus-within { border-color: var(--vscode-focusBorder); }');
  /* Only on Codex's home page are the theme's button colours set to the green tokens: on the send button, the Share
     feedback dialog and the prompt to reconnect an MCP server, as on a Codex conversation's page (chat.css). */
  const CHAT = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  const PAGE = CHAT.slice(CHAT.indexOf('\nbody[data-agent="Codex"]:not(.vscode-high-contrast) {'));
  const page = PAGE.slice(0, PAGE.indexOf('}') + 1);
  const green = rule('body[data-agent="Codex"]:not(.vscode-high-contrast) :is(#start, .cx-fb-cover, .cx-toasts)');
  for (const [name, token] of [['--vscode-button-background', '--cx-accent-fill'], ['--vscode-button-foreground', '--cx-on-accent'], ['--vscode-button-hoverBackground', '--cx-accent-hover']]) {
    assert.ok(green.includes(`${name}: var(${token});`), `${name} on the home page's parts`);
    assert.ok(page.includes(`${name}: var(${token});`), `${name} on a Codex conversation's page`);
  }
  assert.ok(!/--vscode-focusBorder\s*:/.test(green), 'the keyboard\'s focus rings keep the theme\'s colour');
  /* The focused box's border is the page's accent, as on a Codex page's message box (chat.css #composer: --box-mode,
     which is --at-accent there, --cx-accent on a Codex page). */
  assert.equal(rule('body[data-agent="Codex"]:not(.vscode-high-contrast) #home:focus-within'), 'body[data-agent="Codex"]:not(.vscode-high-contrast) #home:focus-within { border-color: var(--cx-accent); }');
  assert.match(CHAT, /body\[data-look="codex"\] \{[^}]*--at-accent: var\(--cx-accent\);/);
  assert.match(CHAT, /#composer \{\n  --box-raised: [^\n]*\n  --box-mode: var\(--cc-edge, var\(--at-accent\)\);/);
  /* Every rule of the page that sets a theme's button colour or its focus colour is under a Codex page's body and on a
     part of it. */
  const pointing = [...html.matchAll(/([^{}]*)\{[^{}]*--vscode-(?:button-[A-Za-z]+|focusBorder)\s*:/g)].map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim());
  assert.ok(pointing.length >= 2, pointing.join(' | '));
  /* The rules embedded from media/'s sheets are on the Codex look (data-look="codex"); the home page's own may still
     name the program. */
  for (const sel of pointing) assert.match(sel, /^body\[data-(?:look="codex"|agent="Codex")\]:not\(\.vscode-high-contrast\) \S/, sel);
});
