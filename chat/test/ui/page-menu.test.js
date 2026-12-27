// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page's right-click menu on a link and on words selected in a reply: the data-vscode-context the page gives
 * (chat.js menuContext), the menu's items in package.json, the quote Quote Reply Text puts in the message box, and what
 * the panel does for Reveal in Explorer View and Quote Reply Text.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const PAGE = chatText.script();

test('the context names the conversation, a web link or a link to a file, and words selected in a reply', () => {
  assert.deepEqual(P.menuContext({ session: 'ses_1' }), { agentTowerChatSession: 'ses_1' });
  assert.deepEqual(P.menuContext({ link: 'https://example.com/a', session: 's' }),
    { agentTowerChatSession: 's', agentTowerChatLink: true, agentTowerChatPage: true, link: 'https://example.com/a', preventDefaultContextMenuItems: true });
  assert.deepEqual(P.menuContext({ file: 'src/a.js', link: 'src/a.js#L3', session: 's' }),
    { agentTowerChatSession: 's', agentTowerChatLink: true, agentTowerChatFile: true, link: 'src/a.js#L3', path: 'src/a.js', preventDefaultContextMenuItems: true });
  assert.deepEqual(P.menuContext({ link: 'command:workbench.action.reloadWindow' }), { agentTowerChatSession: '' }, 'no item for a link that is neither');
  assert.deepEqual(P.menuContext({ selected: 'simple habit' }), { agentTowerChatSession: '', agentTowerChatReplySelected: true, text: 'simple habit' });
  assert.deepEqual(P.menuContext({ selected: '  \n ' }), { agentTowerChatSession: '' });
  assert.equal(P.menuContext({ selected: 'x'.repeat(30000) }).text.length, 20000);
  assert.match(PAGE, /document\.addEventListener\('contextmenu', \(e\) => \{[\s\S]{0,1200}document\.body\.dataset\.vscodeContext = JSON\.stringify\(P\.menuContext\(/,
    'the page puts it on its body as the menu opens, before VS Code reads it');
  assert.match(PAGE, /at && at\.closest\('\.msg\.reply'\) \? String\(sel\) : ''/, 'only words selected in a reply count');
});

test('the menu offers each item only where it applies, and none in the Command Palette', () => {
  const menu = PKG.contributes.menus['webview/context'];
  const page = "webviewId =~ /^agentTower\\.chat\\./";
  const whenOf = (c) => (menu.find((e) => e.command === `agentTower.chat.${c}`) || {}).when;
  assert.deepEqual(['openLinkInBrowser', 'revealLink', 'copyLink', 'quoteSelection'].map(whenOf),
    [`${page} && agentTowerChatPage`, `${page} && agentTowerChatFile`, `${page} && agentTowerChatLink`, `${page} && agentTowerChatReplySelected && !agentTowerChatCodex`]);
  /* On a Claude Code or OpenCode page the Add to Group entry is Add Session Tab to Group, the Claude Code panel's name
     for it (claude-session-menu.test.js). */
  assert.deepEqual(menu.filter((e) => e.command === 'agentTower.chat.addSessionTabToGroup' || e.command === 'agentTower.chat.addToGroup').map((e) => [e.command, e.when]),
    [['agentTower.chat.addSessionTabToGroup', `${page} && !agentTowerChatLink && !agentTowerChatCodex && !agentTower.alone`],
      ['agentTower.chat.addToGroup', `${page} && !agentTowerChatLink && agentTowerChatCodex && !agentTower.alone`]],
    'Add to Group on the page itself, while the Conversations list is there: the others\' and a Codex page\'s');
  const titles = Object.fromEntries(PKG.contributes.commands.map((c) => [c.command, c.title]));
  assert.deepEqual(['copyLink', 'openLinkInBrowser', 'revealLink', 'quoteSelection'].map((c) => titles[`agentTower.chat.${c}`]),
    ['Copy Link', 'Open in Integrated Browser', 'Reveal in Explorer View', 'Quote Reply Text']);
  const hidden = PKG.contributes.menus.commandPalette.filter((e) => e.when === 'false').map((e) => e.command);
  for (const c of ['copyLink', 'openLinkInBrowser', 'revealLink', 'quoteSelection']) assert.ok(hidden.includes(`agentTower.chat.${c}`), c);
});

test('a quote is each line after "> ", with blank lines kept and nothing for blank words', () => {
  assert.equal(P.quoteText('simple habit'), '> simple habit');
  assert.equal(P.quoteText('one\r\n\r\ntwo\n\n'), '> one\n>\n> two');
  assert.equal(P.quoteText(' \n '), '');
  assert.equal(P.quoteText(null), '');
});

test('the panel names its conversation to the page, quotes words into it, and reveals a link\'s file in the Explorer', async () => {
  const vscode = createFakeVscode();
  const ran = [];
  vscode.commands.executeCommand = async (...a) => { ran.push(a); };
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { id: 'ses_menu' });
  const cp = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
    view: { focus: () => false, pin: () => true } });
  try {
    panel.fromPage({ type: 'ready' });
    cp.postView();
    assert.deepEqual(panel.posted.filter((m) => m.type === 'menuOf').map(({ now, ...m }) => m).pop(), { type: 'menuOf', id: 'ses_menu' });
    cp.quote('simple habit');
    cp.quote('   ');
    assert.deepEqual(panel.posted.filter((m) => m.type === 'quote').map(({ now, ...m }) => m), [{ type: 'quote', text: 'simple habit' }]);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-menu-'));
    const file = path.join(dir, 'a.txt');
    fs.writeFileSync(file, 'a');
    assert.equal(await cp.revealFile(file), true);
    assert.deepEqual(ran.filter(([c]) => c === 'revealInExplorer').map(([, u]) => u.fsPath), [file]);
    /* A file that is gone, as the Claude Code panel says it: a warning naming it, the Explorer left as it was. */
    assert.equal(await cp.revealFile(path.join(dir, 'gone.txt')), false);
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(vscode.rec.warnings.map(([m]) => m), ['Couldn’t find gone.txt. It may have been moved or deleted.']);
    assert.deepEqual(ran.filter(([c]) => c === 'revealInExplorer').map(([, u]) => u.fsPath), [file], 'the Explorer is not asked to show it');
    fs.rmSync(dir, { recursive: true, force: true });
  } finally { panel.dispose(); }
});

test('words selected in a reply as the right button went down are in the context even where the selection is gone by the contextmenu event, as on Windows once the page took the focus back', () => {
  const from = PAGE.indexOf("  /* The words selected in a reply, or ''. */");
  const to = PAGE.indexOf('  /* Words put into the message box as a quote', from);
  assert.ok(from > 0 && to > from, 'the page has its menu block');
  class Element { closest() { return null; } }
  const listeners = {};
  const document = { body: { dataset: {} }, addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); } };
  const fire = (type, ev) => { for (const fn of listeners[type] || []) fn({ type, ...ev }); };
  const reply = { nodeType: 1, closest: (s) => (s === '.msg.reply' ? {} : null) };
  let words = '';
  const window = { getSelection: () => ({ rangeCount: words ? 1 : 0, getRangeAt: () => ({ commonAncestorContainer: reply }), toString: () => words }) };
  new Function('document', 'window', 'P', 'Element', 'menuSession', 'asksAside', 'LOOK', PAGE.slice(from, to))(document, window, P, Element, 's', () => false, 'panel');
  const context = () => JSON.parse(document.body.dataset.vscodeContext);
  words = 'describes the project';
  fire('pointerdown', { button: 2 });
  words = '';
  fire('contextmenu', { target: new Element() });
  assert.deepEqual(context(), P.menuContext({ selected: 'describes the project', session: 's' }), 'the words the right button went down on');
  fire('contextmenu', { target: new Element() });
  assert.equal(context().agentTowerChatReplySelected, undefined, 'a menu opened after, with nothing selected, has none');
  words = 'describes the project';
  fire('pointerdown', { button: 0 });
  words = '';
  fire('contextmenu', { target: new Element() });
  assert.equal(context().agentTowerChatReplySelected, undefined, 'nor one opened after a left press that dropped them');
  words = 'holds notes';
  fire('pointerdown', { button: 2 });
  fire('contextmenu', { target: new Element() });
  assert.equal(context().text, 'holds notes', 'words still selected are read as they are');
});

test('a right-click on the plan bar or one of its lists offers Archive Closed Rows for the page\'s conversation; a link there keeps its own items', () => {
  assert.deepEqual(P.menuContext({ session: 's', planBar: true }), { agentTowerChatSession: 's', agentTowerChatPlanBar: true });
  assert.equal(P.menuContext({ session: 's', planBar: true, link: 'https://example.com/a' }).agentTowerChatPlanBar, undefined);
  const from = PAGE.indexOf("  /* The words selected in a reply, or ''. */");
  const to = PAGE.indexOf('  /* Words put into the message box as a quote', from);
  assert.ok(from > 0 && to > from, 'the page has its menu block');
  class Element { constructor(on) { this.on = on; } closest(s) { return this.on && s.includes(`[${this.on}]`) ? {} : null; } }
  const listeners = {};
  const document = { body: { dataset: {} }, addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); } };
  const fire = (type, ev) => { for (const fn of listeners[type] || []) fn({ type, ...ev }); };
  const window = { getSelection: () => ({ rangeCount: 0 }) };
  new Function('document', 'window', 'P', 'Element', 'menuSession', 'asksAside', 'LOOK', PAGE.slice(from, to))(document, window, P, Element, 's', () => false, 'panel');
  const context = () => JSON.parse(document.body.dataset.vscodeContext);
  fire('contextmenu', { target: new Element('data-agent-tower-plan-bar') });
  assert.equal(context().agentTowerChatPlanBar, true, 'on the bar');
  fire('contextmenu', { target: new Element('data-agent-tower-plan-bar-list') });
  assert.equal(context().agentTowerChatPlanBar, true, 'on one of its lists');
  fire('contextmenu', { target: new Element('') });
  assert.equal(context().agentTowerChatPlanBar, undefined, 'and not elsewhere on the page');
  const item = PKG.contributes.menus['webview/context'].find((e) => e.command === 'agentTower.chat.archiveClosedRows');
  assert.equal(item && item.when, "webviewId =~ /^agentTower\\.chat\\./ && agentTowerChatPlanBar");
  assert.equal(PKG.contributes.commands.find((c) => c.command === 'agentTower.chat.archiveClosedRows').title, 'Archive Closed Rows');
  assert.ok(PKG.contributes.menus.commandPalette.some((e) => e.command === 'agentTower.chat.archiveClosedRows' && e.when === 'false'),
    'not in the Command Palette, which names no conversation');
});
