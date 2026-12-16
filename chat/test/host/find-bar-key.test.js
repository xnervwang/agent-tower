// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Ctrl+F (Cmd+F on macOS) in a Claude Code or OpenCode chat tab with the keyboard outside its page, as on
 * the tab's title: Find in Conversation opens the page's own Find in session bar in place of VS Code's find box. The
 * context key that says the tab in front is such a tab (src/host/find-bar-tab.js and index.js), and the key binding's
 * condition read for each kind of tab and each place the keyboard can be; a Codex tab keeps its own condition.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { findBarTab, ENGINES } = require('../../src/host/find-bar-tab');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

/* A page of the conversation `id` of `engine`, in a tab or in the sidebar. */
const page = (id, engine, inSidebar = false) => ({ panel: { inSidebar }, conversation: engine === undefined ? { id } : { id, engine } });

test('the tab in front has the find bar for a Claude Code or OpenCode conversation, not a Codex one', () => {
  assert.deepEqual(ENGINES, ['claude', 'opencode']);
  const chats = new Set([page('cc-1', 'claude'), page('oc-1', 'opencode'), page('oc-2'), page('cx-1', 'codex')]);
  assert.equal(findBarTab('cc-1', chats), true, 'Claude Code');
  assert.equal(findBarTab('oc-1', chats), true, 'OpenCode');
  assert.equal(findBarTab('oc-2', chats), true, 'a conversation that names no engine is OpenCode\'s');
  assert.equal(findBarTab('cx-1', chats), false, 'Codex keeps its own key');
});

test('it is false with no chat tab in front, or one whose page is not open yet, or a page only in the sidebar', () => {
  const chats = new Set([page('cc-side', 'claude', true), page('cc-1', 'claude')]);
  assert.equal(findBarTab('', chats), false, 'no chat tab in front');
  assert.equal(findBarTab('cc-2', chats), false, 'a tab VS Code brought back before its page opened');
  assert.equal(findBarTab('cc-side', chats), false, 'the sidebar shows it, no tab');
  assert.equal(findBarTab('cc-1', null), false);
  assert.equal(findBarTab('cc-1', [{ panel: null, conversation: null }, page('cc-1', 'claude')]), true, 'a page with no conversation is passed over');
  const both = new Set([page('cc-3', 'claude', true), page('cc-3', 'claude')]);
  assert.equal(findBarTab('cc-3', both), true, 'its tab counts though the sidebar shows it too');
});

/*
 * A key binding's condition as VS Code reads it: ! before a key, == and != against a quoted value, && before ||, and
 * parentheses. `ctx` holds the context keys that are set.
 */
function when(text, ctx) {
  const tokens = text.match(/\(|\)|&&|\|\||!=|==|!|'[^']*'|[\w.]+/g);
  let at = 0;
  const peek = () => tokens[at];
  const take = (t) => { assert.equal(tokens[at], t, `${t} at ${at} of ${text}`); at += 1; };
  const primary = () => {
    if (peek() === '(') { take('('); const v = or(); take(')'); return v; }
    const key = tokens[at++];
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

test('the reader of conditions reads && before || and the parentheses', () => {
  assert.equal(when('a && b || c', { c: true }), true);
  assert.equal(when('a && (b || c)', { c: true }), false);
  assert.equal(when("x == 'y' && !z", { x: 'y' }), true);
  assert.equal(when("x != 'y'", { x: 'y' }), false);
});

test('Ctrl+F is Find in Conversation in a Claude Code or OpenCode tab with the keyboard outside its page, and in a Codex tab only with its own find bar', () => {
  const keys = PKG.contributes.keybindings.filter((k) => k.command === 'agentTower.chat.findInConversation');
  assert.equal(keys.length, 1, 'one binding');
  assert.equal(keys[0].key, 'ctrl+f');
  assert.equal(keys[0].mac, 'cmd+f');
  const base = { isWorkspaceTrusted: true, activeCustomEditorId: 'agentTower.chat.chat' };
  const runs = (ctx) => when(keys[0].when, { ...base, ...ctx });
  assert.equal(runs({ 'agentTower.chat.findBarTabInFront': true }), true, 'a Claude Code or OpenCode tab, its title focused');
  assert.equal(runs({}), false, 'a Codex tab whose page has no find bar of its own: VS Code has the key');
  assert.equal(runs({ 'agentTower.chat.codexTabInFront': true }), false, 'the same');
  assert.equal(runs({ 'agentTower.chat.codexTabInFront': true, 'agentTower.chat.codexOwnFind': true }), true, 'a Codex tab with its own find bar, as before');
  assert.equal(runs({ 'agentTower.chat.codexTabInFront': true, 'agentTower.chat.codexOwnFind': true, panelFocus: true }), true, 'whose condition is as it was');
  for (const where of ['panelFocus', 'sideBarFocus', 'auxiliaryBarFocus', 'editorTextFocus']) {
    assert.equal(runs({ 'agentTower.chat.findBarTabInFront': true, [where]: true }), false, `the keyboard in another part (${where}) keeps that part's own Ctrl+F, such as the terminal's`);
  }
  assert.equal(runs({ 'agentTower.chat.findBarTabInFront': true, isWorkspaceTrusted: false }), false, 'Restricted Mode');
  assert.equal(runs({ 'agentTower.chat.findBarTabInFront': true, activeCustomEditorId: 'other.editor' }), false, 'another editor in front');
});

test('the window sets the context key from the tab in front and again as a page opens or closes', () => {
  assert.match(INDEX, /const \{ findBarTab \} = require\('\.\/src\/host\/find-bar-tab'\);/);
  assert.match(INDEX, /const CONTEXT_FIND_BAR = `\$\{brand\.prefix\}\.findBarTabInFront`;/);
  const at = INDEX.indexOf('const noteRename = () => {');
  const body = INDEX.slice(at, INDEX.indexOf('const noteFork = noteRename;', at));
  assert.match(body, /id = ap\.isChatTab\(tab\) \? ap\.sessionOfUri\(tab\.input\.uri\) \|\| '' : '';/, 'the conversation of the chat tab in front');
  assert.match(body, /try \{ findBar = findBarTab\(id, chats\); \} catch \(_\) \{ findBar = false; \}/);
  assert.match(body, /const key = JSON\.stringify\(\[rename, fork, codexFront, findBar, renamable, codexTabs\]\);/, 'a change of it alone is set');
  assert.match(body, /executeCommand\('setContext', CONTEXT_FIND_BAR, findBar\)/);
  assert.match(INDEX, /subs\.push\(vscode\.window\.tabGroups\.onDidChangeTabs\(\(\) => noteRename\(\)\)\);/, 'a tab coming forward');
  assert.match(INDEX, /chats\.add\(chat\);\n\s+const keptDraft = followDrafts\(\{ chat, panel, record: draftRecord, chats \}\);\n(?:[^\n]*\n){0,6}?\s+links\.settingChanged\(\);\n(?:\s+\/\*[^]*?\*\/\n)?\s+noteRename\(\);/,
    'a page opening, which for a tab VS Code brought back comes after the tab came forward');
  const dispose = INDEX.slice(INDEX.indexOf('panel.onDidDispose(() => { off();'), INDEX.indexOf('panel.onDidDispose(() => { off();') + 400);
  assert.match(dispose, /chats\.delete\(chat\); noteAddTarget\(\); noteRename\(\);/, 'a page closing');
});
