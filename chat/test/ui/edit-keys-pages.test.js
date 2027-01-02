// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Every page of Agent Tower that draws a box gives it the editing keys and the right-click menu of media/edit-keys.js:
 * the page loads the file before it uses it and installs it once; its extension side watches the webview for the
 * menu (src/edit-menu.js); the boxes that keep the page's keys to themselves let the editing keys go on, and those that
 * end their editing on a blur keep it open while their own menu has the keyboard; the Conversations list's names take
 * plain text and its right-click leaves a box to VS Code's menu; package.json gives the menu Undo, Redo and Select All
 * around VS Code's Cut, Copy and Paste, in the webviews of Agent Tower alone. The window step field-edit-keys presses
 * the keys and picks the items.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PKG = JSON.parse(read('package.json'));
/* The chat page's scripts, chat.js among them (page-text.js). */
const PAGE = require('./page-text').script();

/* The hosts of the webviews whose pages draw boxes, with the view type each gives VS Code. */
const HOSTS = [
  ['src/session-list-view.js', 'agentTower.sessions'],
  ['src/answer-view.js', 'agentTower.answer'],
  ['src/scheduled-tasks/form.js', 'agentTower.scheduledTaskForm'],
  ['chat/src/ui/chat-panel.js', 'agentTower.chat.chat'],
  ['chat/src/host/chat-sidebar.js', 'agentTower.chat.sidebar'],
  ['chat/src/host/plan-preview.js', 'agentTower.chat.planPreview'],
  ['chat/src/host/codex-settings-panel.js', 'agentTower.codexSettings'],
];

test('each page with boxes loads edit-keys.js before the scripts that use it and installs it', () => {
  const { SCRIPTS } = require('../../src/ui/page-files.js');
  const names = SCRIPTS.map((s) => s[1]);
  assert.ok(names.includes('edit-keys.js') && names.indexOf('edit-keys.js') < names.indexOf('composer.js') && names.indexOf('edit-keys.js') < names.indexOf('chat.js'),
    'a chat page loads it before composer.js and chat.js');
  assert.match(PAGE, /if \(EDIT\) EDIT\.install\(document, \{ mac: EDIT_MAC, codex: \(\) => LOOK === 'codex', post: \(m\) => api\.postMessage\(m\), own: \(field, action\) => field === input && action === 'undo' && undoPaste\(\) \}\);/,
    'a chat page installs it with the message box\'s own Undo of a Pasted text card');

  const { pageHtml } = require('../../../src/session-list-view.js');
  const list = pageHtml({ js: 'PAGE', css: 'c', rowJs: 'ROW', rowCss: 'r', noticesJs: 'N', editKeysJs: 'EDIT', csp: 'x', nonce: 'n' });
  assert.ok(list.indexOf('src="EDIT"') > 0 && list.indexOf('src="EDIT"') < list.indexOf('src="PAGE"'), 'the Conversations list loads it before its page');
  assert.match(read('src/session-list-view.js'), /editKeysJs: String\(pageUri\(view\.webview, editKeys\)\)/);
  assert.match(read('src/page/session-list-page.js'), /if \(EK\) EK\.install\(document, \{ mac: MAC, post: send \}\);/);

  const sidebar = read('chat/src/host/chat-sidebar.js');
  const embedded = /const EMBEDDED = Object\.freeze\(\[([^\]]+)\]\)/.exec(sidebar)[1];
  assert.ok(embedded.indexOf("'edit-keys.js'") > 0 && embedded.indexOf("'edit-keys.js'") < embedded.indexOf("'composer.js'"), 'the side bar\'s home page embeds it before composer.js');
  assert.match(sidebar, /if \(window\.EditKeys\) window\.EditKeys\.install\(document, \{ mac: MAC, codex: \(\) => document\.body\.dataset\.look === 'codex', post: \(m\) => vscode\.postMessage\(m\) \}\);/);

  const answer = read('src/answer-view.js');
  assert.match(answer, /<script nonce="\$\{nonce\}">\$\{editKeys\(\)\}<\/script>\n<script nonce="\$\{nonce\}">if \(window\.EditKeys\) window\.EditKeys\.install\(document, \{ mac: [^}]+, post: \(m\) => vscode\.postMessage\(m\) \}\);<\/script>/,
    'the Answer view embeds it after its script, which holds the VS Code API');

  const form = read('src/scheduled-tasks/form.js');
  assert.match(form, /<script nonce="\$\{nonce\}">\$\{SCRIPT\}<\/script><script nonce="\$\{nonce\}">\$\{editKeys\(\)\}<\/script><script nonce="\$\{nonce\}">\$\{EDIT_INSTALL\}<\/script>/,
    'a scheduled task\'s form embeds it after its script, which holds the VS Code API');
  assert.match(form, /const EDIT_INSTALL = `if \(window\.EditKeys\) window\.EditKeys\.install\(document, \{ mac: [^}]+, post: \(m\) => vscode\.postMessage\(m\) \}\);`;/);

  const plan = read('chat/src/host/plan-preview.js');
  assert.ok(plan.indexOf("media('edit-keys.js')") > 0 && plan.indexOf("media('edit-keys.js')") < plan.indexOf("media('plan-preview.js')"), 'the plan\'s tab loads it before its page');
  assert.match(read('chat/media/plan-preview.js'), /if \(window\.EditKeys\) window\.EditKeys\.install\(document, \{ mac, post: \(m\) => api\.postMessage\(m\) \}\);/);

  const codex = read('chat/src/host/codex-settings-panel.js');
  assert.ok(codex.indexOf("media('edit-keys.js')") > 0 && codex.indexOf("media('edit-keys.js')") < codex.indexOf("media('codex-settings.js')"), 'Codex Settings loads it before its page');
  assert.match(read('chat/media/codex-settings.js'), /if \(win\.EditKeys\) win\.EditKeys\.install\(doc, \{ mac: [^}]+, codex: true, post: \(m\) => vsapi\.postMessage\(m\) \}\);/);
});

test('each of those webviews\' extension side watches it for a box\'s menu, and the menu\'s items are for those webviews', () => {
  for (const [file] of HOSTS) assert.match(read(file), /editMenu\.watch\((view\.webview|webview|w|panel\.webview)\)/, file);
  const when = /^webviewId =~ \/(.+)\/ && agentTowerEditField$/;
  const items = PKG.contributes.menus['webview/context'].filter((i) => /^agentTower\.edit/.test(i.command));
  assert.deepEqual(items.map((i) => [i.command, i.group]), [['agentTower.editUndo', '4_agentTower.edit@1'], ['agentTower.editRedo', '4_agentTower.edit@2'],
    ['agentTower.editSelectAll', '6_agentTower.edit@1']], 'Undo and Redo before VS Code\'s group of Cut, Copy and Paste (5_cutcopypaste), Select All after it');
  for (const i of items) {
    const m = when.exec(i.when);
    assert.ok(m, i.when);
    const re = new RegExp(m[1].replace(/\\\\/g, '\\'));
    for (const [, type] of HOSTS) assert.ok(re.test(type), `${type} is one of Agent Tower's webviews`);
    assert.equal(re.test('someone.else.view'), false);
  }
  const titles = Object.fromEntries(PKG.contributes.commands.filter((c) => /^agentTower\.edit/.test(c.command)).map((c) => [c.command, c.title]));
  assert.deepEqual(titles, { 'agentTower.editUndo': 'Undo', 'agentTower.editRedo': 'Redo', 'agentTower.editSelectAll': 'Select All' }, 'named as VS Code\'s own boxes name them');
  const hidden = PKG.contributes.menus.commandPalette.filter((c) => /^agentTower\.edit/.test(c.command));
  assert.deepEqual(hidden.map((c) => [c.command, c.when]), Object.keys(titles).map((c) => [c, 'false']), 'not in the Command Palette');
  const host = read('src/host.js');
  assert.match(host, /\n  'editUndo', 'editRedo', 'editSelectAll',\n/, 'the core registers the three commands');
  assert.match(host, /if \(Object\.prototype\.hasOwnProperty\.call\(editMenu\.COMMANDS, name\)\) return editMenu\.run\(name\);/);
});

test('the boxes that keep the page\'s keys let the editing keys go on, and those that end on a blur stay open for their own menu', () => {
  const list = read('src/page/session-list-page.js');
  const edit = list.slice(list.indexOf('  function editText('), list.indexOf('  function rowFor(k) {'));
  assert.match(edit, /span\.contentEditable = 'plaintext-only';/, 'a name takes plain text');
  assert.ok(edit.indexOf("if (EK && typeof EK.fresh === 'function') EK.fresh(span);") > 0 && edit.indexOf('EK.fresh(span)') < edit.indexOf('span.focus()'),
    'a name edited again drops the steps it left the time before, before it takes the keyboard (EditKeys.fresh)');
  const find = read('chat/media/claude-find.js');
  assert.ok(find.indexOf("if (keys && typeof keys.fresh === 'function') keys.fresh(field);") > 0
    && find.indexOf('keys.fresh(field)') < find.indexOf('field.focus();', find.indexOf('keys.fresh(field)')), 'and so does the Find bar as it opens');
  assert.match(edit, /if \(!\(EK && EK\.goesOn\(e, MAC\)\)\) e\.stopPropagation\(\);/, 'a name being edited lets the editing keys go on');
  assert.match(edit, /const onBlur = \(\) => \{ if \(!\(EK && EK\.menuHolds\(span\)\)\) finish\(true\); \};/);
  const menu = list.slice(list.indexOf("  root.addEventListener('contextmenu', (e) => {"));
  assert.ok(menu.indexOf('if (EK && EK.fieldOf(e.target)) return;') > 0 && menu.indexOf('if (EK && EK.fieldOf(e.target)) return;') < menu.indexOf('openRowMenu('),
    'a right-click in the search box or a name is VS Code\'s menu, before the rows\' own');
  const head = read('chat/media/claude-page-head.js');
  assert.match(head, /if \(!\(edit\(\) && edit\(\)\.goesOn\(e, MAC\)\)\) e\.stopPropagation\(\);/, 'a chat tab\'s title box');
  assert.match(head, /box\.addEventListener\('blur', \(\) => \{ if \(!\(edit\(\) && edit\(\)\.menuHolds\(box\)\)\) close\(keep\); \}\);/);
  assert.match(read('chat/media/history-list.js'), /if \(!\(edit && edit\.fieldOf\(e\.target\) && edit\.goesOn\(e, [^)]+\), document\.body\.dataset\.look === 'codex'\)\)\) e\.stopPropagation\(\);/, 'the history list\'s search field');
  const chat = PAGE;
  assert.equal((chat.match(/if \(!\(EDIT && EDIT\.goesOn\(e, EDIT_MAC, LOOK === 'codex'\)\)\) e\.stopPropagation\(\);/g) || []).length, 2, 'a Codex page\'s boxes to edit its goal and a message');
  assert.match(read('chat/media/sketch-text.js'), /if \(keys && typeof keys\.menuHolds === 'function' && keys\.menuHolds\(field\)\) return;\n\s*done\(false\);/, 'a sketch\'s words being typed');
});

test('no other box keeps every key from the page: a keydown that starts by stopping the key is on an element that takes no typing', () => {
  /* The elements whose keydown stops every key and that are not boxes, by file and name: the pinned message's buttons
     and names, a sent selection's eye button. */
  const NOT_BOXES = ['chat/media/chat.js pinMore', 'chat/media/chat.js name', 'chat/media/chat.js eye'];
  const files = [...fs.readdirSync(path.join(ROOT, 'chat', 'media')).filter((f) => f.endsWith('.js')).map((f) => `chat/media/${f}`),
    ...fs.readdirSync(path.join(ROOT, 'src', 'page')).filter((f) => f.endsWith('.js')).map((f) => `src/page/${f}`)];
  const found = [];
  for (const rel of files) {
    const lines = read(rel).split('\n');
    lines.forEach((l, i) => {
      const m = /(\w+)\.addEventListener\('keydown', \((\w+)\) => (\{|\2\.stopPropagation\(\))/.exec(l);
      if (!m) return;
      const body = m[3] === '{' ? lines.slice(i + 1, i + 4).filter((x) => !/^\s*(\/\*|\*|\/\/)/.test(x)) : [`${m[2]}.stopPropagation();`];
      const first = body.find((x) => x.trim() && !/isComposing|keyCode === 229/.test(x)) || '';
      if (first.trim() === `${m[2]}.stopPropagation();` && !NOT_BOXES.includes(`${rel} ${m[1]}`)) found.push(`${rel}:${i + 1} ${m[1]}`);
    });
  }
  assert.deepEqual(found, [], 'a box lets the editing keys go on (EditKeys.goesOn)');
});
