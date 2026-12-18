// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat page's right-click menu as VS Code builds it from package.json's webview/context and its own Cut, Copy and
 * Paste (group 5_cutcopypaste, left out where the page's context sets preventDefaultContextMenuItems), in VS Code's
 * order: groups by name, navigation first and those with none last, each group by its order. A Claude Code page has
 * the conversation's items after Cut, Copy and Paste, Mark Session as Unread, Rename Session Tab and Add Session Tab to
 * Group in the order and with the titles of Claude Code's panel, then Fork Conversation, which the panel's menu does
 * not have; words selected in a reply add Quote Reply Text and Ask Side Question About Reply Text between the two, as
 * the panel does; a link's menu has only
 * the link's items, as the panel's has; a Codex page's menu is as it was. The tab of the terminal Open Claude Code in
 * Terminal opens has Claude Code's logo, as the panel's terminal has.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { createClaudeTerminal, ICON } = require('../../src/host/claude-terminal');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const MENU = PKG.contributes.menus['webview/context'];
const TITLES = Object.fromEntries(PKG.contributes.commands.map((c) => [c.command, c.title]));
/* VS Code's own items of a webview's menu (src/vs/workbench/contrib/webview/browser/webview.contribution.ts). */
const CLIPBOARD = [['Cut', 1], ['Copy', 2], ['Paste', 3]].map(([title, order]) => ({ title, group: '5_cutcopypaste', order, when: '!preventDefaultContextMenuItems' }));

/*
 * VS Code menu conditions test keys set in `ctx` with expressions such as `!key`, `key == 'value'`, `key != 'value'`
 * and `key =~ /pattern/`; `&&` binds before `||` unless parentheses change the grouping.
 */
function when(text, ctx) {
  const tokens = text.match(/\/(?:\\.|[^/])+\/[a-z]*|\(|\)|&&|\|\||!=|==|=~|!|'[^']*'|[\w.]+/g);
  let at = 0;
  const peek = () => tokens[at];
  const take = (t) => { assert.equal(tokens[at], t, `${t} at ${at} of ${text}`); at += 1; };
  const primary = () => {
    if (peek() === '(') { take('('); const v = or(); take(')'); return v; }
    const key = tokens[at++];
    if (peek() === '=~') {
      take('=~');
      const raw = tokens[at++];
      const re = new RegExp(raw.slice(1, raw.lastIndexOf('/')), raw.slice(raw.lastIndexOf('/') + 1));
      return typeof ctx[key] === 'string' && re.test(ctx[key]);
    }
    if (peek() === '==' || peek() === '!=') {
      const op = tokens[at++];
      const raw = tokens[at++];
      const value = raw.startsWith("'") ? raw.slice(1, -1) : raw;
      return op === '==' ? ctx[key] === value : ctx[key] !== value;
    }
    return !!ctx[key];
  };
  const unary = () => { if (peek() === '!') { take('!'); return !unary(); } return primary(); };
  const and = () => { let v = unary(); while (peek() === '&&') { take('&&'); v = unary() && v; } return v; };
  const or = () => { let v = and(); while (peek() === '||') { take('||'); v = and() || v; } return v; };
  const v = or();
  assert.equal(at, tokens.length, `the whole of ${text} is read`);
  return v;
}

/* The menu for context `ctx`: its groups in VS Code's order, each a list of its item titles. */
function menuFor(ctx) {
  const all = [...MENU.map((m) => {
    const [group, order] = String(m.group || '').split('@');
    return { title: TITLES[m.command], group, order: Number(order) || 0, when: m.when };
  }), ...CLIPBOARD].filter((m) => !m.when || when(m.when, ctx));
  const rank = (a, b) => (a === b ? 0 : !a ? 1 : !b ? -1 : a === 'navigation' ? -1 : b === 'navigation' ? 1 : a.localeCompare(b));
  return [...new Set(all.map((m) => m.group))].sort(rank).map((g) => all.filter((m) => m.group === g).sort((a, b) => a.order - b.order).map((m) => m.title));
}

/* The context keys of a chat tab's page: the window's keys plus those the page sends as the menu opens
   (chat.js menuContext). */
const WINDOW = { webviewId: 'agentTower.chat.chat', 'agentTower.chat.canRename': true, 'agentTower.chat.canFork': true };
const on = (page, extra = {}) => ({ ...WINDOW, ...extra, ...P.menuContext({ session: 'ses_menu', ...page }) });
const SESSION = ['Mark Session as Unread', 'Rename Session Tab', 'Add Session Tab to Group', 'Fork Conversation'];

test('the condition parser handles =~, && before ||, and parentheses', () => {
  assert.equal(when("w =~ /^a\\.b\\./ && !c", { w: 'a.b.c' }), true);
  assert.equal(when("w =~ /^a\\.b\\./", { w: 'axb.c' }), false);
  assert.equal(when("(w == 'x' || w == 'y') && z", { w: 'y', z: true }), true);
  assert.equal(when('a && b || c', { c: true }), true);
});

test('a Claude Code page\'s menu has Cut, Copy and Paste, then Mark as Unread, Rename, Add to Group and Fork, as Claude Code\'s panel has its session items under them', () => {
  assert.deepEqual(menuFor(on({})), [['Cut', 'Copy', 'Paste'], SESSION]);
  assert.deepEqual(TITLES['agentTower.chat.markUnread'], 'Mark as Unread', 'the command keeps its title in the Command Palette and on a Codex page');
  /* Words selected in a reply add their own group between Cut, Copy and Paste and the conversation's, as Claude Code's
     panel has its 6_claude group. */
  assert.deepEqual(menuFor(on({ selected: 'simple habit' })), [['Cut', 'Copy', 'Paste'], ['Quote Reply Text'], SESSION]);
  assert.deepEqual(menuFor(on({ selected: 'simple habit', aside: true })),
    [['Cut', 'Copy', 'Paste'], ['Quote Reply Text', 'Ask Side Question About Reply Text'], SESSION]);
  /* What the engine cannot do is left out, the others keep their order. */
  assert.deepEqual(menuFor({ ...on({}), 'agentTower.chat.canFork': false, 'agentTower.chat.canRename': false }), [['Cut', 'Copy', 'Paste'], ['Mark Session as Unread', 'Add Session Tab to Group']]);
  /* An OpenCode page has the same menu: it is not a Codex page. */
  assert.deepEqual(menuFor(on({})), menuFor({ ...on({}), 'agentTower.chat.codexInFront': false }));
});

test('the group is named after VS Code\'s Cut, Copy and Paste, with Mark as Unread first, as Claude Code\'s 7_session', () => {
  const groupOf = (command, codex) => MENU.filter((m) => m.command === `agentTower.chat.${command}`)
    .find((m) => (codex ? /(^|&& )agentTower(ChatCodex|\.chat\.codexInFront)( |$)/ : /!agentTower(ChatCodex|\.chat\.codexInFront)/).test(m.when)).group;
  /* The page's own commands, titled as in the panel, each running the matching conversation command (index.js). */
  assert.deepEqual(['markSessionUnread', 'renameSessionTab', 'addSessionTabToGroup'].map((c) => TITLES[`agentTower.chat.${c}`]),
    ['Mark Session as Unread', 'Rename Session Tab', 'Add Session Tab to Group']);
  assert.match(fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8'),
    /\[\['markSessionUnread', 'markUnread'\], \['renameSessionTab', 'renameConversation'\], \['addSessionTabToGroup', 'addToGroup'\]\]\.map\(\(\[as, to\]\) =>\n\s*vscode\.commands\.registerCommand\(`\$\{brand\.prefix\}\.\$\{as\}`, \(\.\.\.args\) => vscode\.commands\.executeCommand\(`\$\{brand\.prefix\}\.\$\{to\}`, \.\.\.args\)\)\)/);
  for (const c of ['markSessionUnread', 'renameSessionTab', 'addSessionTabToGroup']) {
    assert.equal(PKG.contributes.menus.commandPalette.find((m) => m.command === `agentTower.chat.${c}`).when, 'false', `${c} only on the page's menu`);
  }
  assert.deepEqual(['markSessionUnread', 'renameSessionTab', 'addSessionTabToGroup', 'forkConversation'].map((c) => groupOf(c, false)),
    ['7_agentTower.session@1', '7_agentTower.session@2', '7_agentTower.session@3', '7_agentTower.session@4']);
  assert.ok('5_cutcopypaste'.localeCompare('7_agentTower.session') < 0 && '7_agentTower.session'.localeCompare('agentTower.codex') < 0,
    'after VS Code\'s Cut, Copy and Paste and before a Codex page\'s group');
  assert.deepEqual(['markUnread', 'renameConversation', 'addToGroup', 'forkConversation'].map((c) => groupOf(c, true)),
    ['agentTower.codex@1', 'agentTower.codex@2', '1_agentTower.chat@4', '1_agentTower.chat@1'], 'a Codex page\'s menu keeps its own items');
});

test('the items for words selected in a reply are a group between Cut, Copy and Paste and the conversation\'s, as Claude Code\'s 6_claude', () => {
  const groupsOf = (command) => MENU.filter((m) => m.command === `agentTower.chat.${command}`).map((m) => [/!agentTowerChatCodex/.test(m.when) ? 'other' : 'codex', m.group]);
  assert.deepEqual(groupsOf('quoteSelection'), [['other', '6_agentTower.reply@1'], ['codex', '2_reply@1']]);
  assert.deepEqual(groupsOf('askAboutSelection'), [['other', '6_agentTower.reply@2'], ['codex', '2_reply@2']]);
  for (const m of MENU.filter((x) => /^agentTower\.chat\.(quoteSelection|askAboutSelection)$/.test(x.command))) {
    assert.match(m.when, /&& agentTowerChatReplySelected( |$)/);
    assert.match(m.when, /&& !?agentTowerChatCodex$/, 'a Codex page\'s and the others\', never both');
  }
  assert.ok('5_cutcopypaste'.localeCompare('6_agentTower.reply') < 0 && '6_agentTower.reply'.localeCompare('7_agentTower.session') < 0);
});

test('a link\'s menu has only its two items, on a web link and on a link to a file, as Claude Code\'s panel has it', () => {
  assert.deepEqual(menuFor(on({ link: 'https://example.com/notes' })), [['Open in Integrated Browser', 'Copy Link']]);
  assert.deepEqual(menuFor(on({ file: 'src/a.js', link: 'src/a.js#L3' })), [['Reveal in Explorer View', 'Copy Link']]);
  assert.equal(P.menuContext({ link: 'https://example.com/notes' }).preventDefaultContextMenuItems, true);
  for (const m of MENU.filter((x) => x.command === 'agentTower.chat.forkConversation')) assert.match(m.when, /&& !agentTowerChatLink( |$)/, 'no Fork on a link');
  /* Selecting text together with the link does not bring back Cut, Copy and Paste. */
  assert.deepEqual(menuFor(on({ link: 'https://example.com/notes', selected: 'notes' })).flat().filter((t) => /^(Cut|Copy|Paste)$/.test(t)), []);
});

test('a Codex page\'s menu is as it was: Cut, Copy and Paste on a link too, Fork and Add to Group at the top, Mark as Unread and Rename at the foot', () => {
  const codex = (page) => ({ ...on({ ...page, codex: true }), 'agentTower.chat.codexInFront': true });
  assert.equal(P.menuContext({ codex: true }).agentTowerChatCodex, true);
  assert.equal('agentTowerChatCodex' in P.menuContext({}), false);
  assert.deepEqual(menuFor(codex({})), [['Fork Conversation', 'Add to Group...'], ['Cut', 'Copy', 'Paste'], ['Mark as Unread', 'Rename Conversation']]);
  assert.deepEqual(menuFor(codex({ link: 'https://example.com/notes' })), [['Open in Integrated Browser', 'Copy Link'], ['Cut', 'Copy', 'Paste']]);
  assert.deepEqual(menuFor(codex({ selected: 'simple habit' })),
    [['Fork Conversation', 'Add to Group...'], ['Quote Reply Text'], ['Cut', 'Copy', 'Paste'], ['Mark as Unread', 'Rename Conversation']], 'Quote Reply Text above Cut, Copy and Paste');
  assert.equal('preventDefaultContextMenuItems' in P.menuContext({ codex: true, link: 'https://example.com/notes' }), false);
});

test('as the menu opens, the page tells it whether the conversation is a Codex one', () => {
  const page = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  assert.match(page, /JSON\.stringify\(P\.menuContext\(\{ file, link: fileEl \? file : href, selected, session: menuSession, aside: asksAside\(\),\n\s*codex: document\.body\.dataset\.agent === 'Codex' \}\)\)/);
  assert.match(page, /const AGENT = document\.body\.dataset\.agent \|\| 'OpenCode';/, 'the agent the page names itself by');
});

test('the terminal that Open Claude Code in Terminal opens shows Claude Code\'s logo on its tab, from the file copied from the official extension', async () => {
  const made = [];
  const vscode = {
    ViewColumn: { Beside: -2 },
    TerminalLocation: { Panel: 1 },
    Uri: { file: (f) => ({ scheme: 'file', fsPath: f }) },
    window: { createTerminal: (o) => { made.push(o); return { show() {} }; }, showWarningMessage: async () => {} },
  };
  const engine = () => ({ id: 'claude', program: async () => '/opt/claude/bin/claude', channels: () => [{ name: 'Default', program: '', args: [], env: {} }] });
  const t = createClaudeTerminal({ vscode, engine, extensionPath: ROOT, isFolder: () => true });
  assert.equal(await t.open({ cwd: '/w/project', location: 'bottom' }), true);
  assert.deepEqual(made[0].iconPath, { scheme: 'file', fsPath: path.join(ROOT, 'images', 'logos', 'claude.svg') });
  assert.deepEqual(ICON, ['images', 'logos', 'claude.svg']);
  const logo = fs.readFileSync(path.join(ROOT, ...ICON), 'utf8');
  assert.match(logo, /^<svg [^>]*viewBox="0 0 24 24"[^>]*><title>Claude<\/title><path d="M4\.709 15\.955l4\.72-2\.647/, 'Claude Code\'s resources/claude-logo.svg, unchanged');
  assert.match(logo, /fill="#D97757"/);
  const notices = fs.readFileSync(path.join(ROOT, '..', 'ThirdPartyNotices.txt'), 'utf8');
  assert.match(notices, /chat\/images\/logos\/claude\.svg[\s\S]{0,200}is resources\/claude-logo\.svg from the Claude Code extension for VS Code \(anthropic\.claude-code\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8'), /createClaudeTerminal\(\{ vscode, engine: [^\n]*\n\s*extensionPath: context\.extensionPath, log \}\)/, 'the chat pages give it their folder');

  made.length = 0;
  await createClaudeTerminal({ vscode, engine, isFolder: () => true }).open({ location: 'bottom' });
  assert.equal('iconPath' in made[0], false, 'without the folder VS Code\'s own terminal icon');
});
