// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Small things: Claude Code Plus's reopenDroppedTabs is carried over; a link's context menu has no Rename or Mark as
 * Unread; the day lines are hidden along with the times; and Toggle Focus View works in the sidebar too.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { TAKEN } = require('../../src/host/plus-settings');
const pack = require('../../../shared/build/pack-vsix');
const chatText = require('../ui/page-text');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const CSS = chatText.style();
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

test("Claude Code Plus's reopenDroppedTabs is taken over", () => {
  assert.equal(TAKEN.reopenDroppedTabs, 'agentTower.chat.reopenDroppedTabs');
});

test('a link\'s context menu has no Rename or Mark as Unread', () => {
  const menu = PKG.contributes.menus['webview/context'];
  for (const [id, own] of [['agentTower.chat.renameConversation', 'agentTower.chat.renameSessionTab'], ['agentTower.chat.markUnread', 'agentTower.chat.markSessionUnread']]) {
    const entries = menu.filter((m) => m.command === id || m.command === own);
    assert.equal(entries.length, 2, `${id}: one entry for a Codex conversation and ${own} for the others`);
    for (const entry of entries) assert.match(entry.when, /&& !agentTowerChatLink && !?agentTower\.chat\.codexInFront$/, id);
  }
});

test('with the times off the day lines go too', () => {
  assert.match(CSS, /body\[data-off~="timestamps"\] \.elapsed,\nbody\[data-off~="timestamps"\] \.day-line \{\n\s*display: none;/);
});

test('the walkthrough reads whole and ticks its steps as they are done: its introduction fits, the start step ticks for the button it names, the chat step names every agent', () => {
  const [walk] = PKG.contributes.walkthroughs;
  assert.ok(walk.description.length <= 70, `the introduction fits the three lines VS Code shows of it, as Claude Code's of 70 letters does: ${walk.description.length}`);
  const [, start, chat] = walk.steps;
  const commands = new Set(PKG.contributes.commands.map((c) => c.command));
  const events = start.completionEvents.map((e) => e.replace(/^onCommand:/, ''));
  assert.deepEqual(events.filter((c) => !commands.has(c)), [], 'every command the start step ticks for is one the extension has');
  for (const c of ['agentTower.chat.openLastConversation', 'agentTower.chat.openSidebar', 'agentTower.chat.newAntigravityConversation']) {
    assert.ok(events.includes(c), `it ticks for ${c}: the Agent Tower button the step names, or a new conversation of an agent it names`);
  }
  const md = (s) => fs.readFileSync(path.join(ROOT, '..', s.media.markdown), 'utf8');
  for (const agent of ['Claude Code', 'Codex', 'Antigravity', 'OpenCode']) assert.ok(md(chat).includes(agent), `the chat step names ${agent}`);
});

test('Toggle Focus View works from a chat in the sidebar, and the sidebar\'s history button closes its list', () => {
  const palette = PKG.contributes.menus.commandPalette.find((m) => m.command === 'agentTower.chat.toggleFocusView');
  assert.equal(palette.when, 'false', 'left out of the Command Palette: Ctrl+Alt+F and the Focus button run it, in the sidebar as in a tab');
  assert.match(INDEX, /return history\.show\(webview, \{ at: 'top', toggle: true \}\);/);
});

test('the walkthrough of the chat pages, and Open Walkthrough, which opens it', () => {
  const [walk] = PKG.contributes.walkthroughs;
  assert.equal(walk.id, 'agentTower.chatWalkthrough');
  assert.deepEqual(walk.steps.map((s) => s.id), ['agentTower.chatWalkthrough.welcome', 'agentTower.chatWalkthrough.start',
    'agentTower.chatWalkthrough.chat', 'agentTower.chatWalkthrough.conversations']);
  const rules = pack.ignoreRules(path.join(ROOT, '..'));
  const shipped = (rel) => fs.existsSync(path.join(ROOT, '..', rel)) && !pack.ignored(rules, rel);
  for (const s of walk.steps) {
    const file = s.media && (s.media.image || s.media.markdown);
    assert.ok(file && shipped(file), `${s.id}: its media is in the package`);
    if (!s.media.markdown) continue;
    const md = fs.readFileSync(path.join(ROOT, '..', file), 'utf8');
    const pictures = [...md.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1]);
    assert.ok(pictures.length, `${s.id}: its markdown shows a picture`);
    for (const p of pictures) assert.ok(shipped(path.posix.join(path.posix.dirname(file), p)), `${s.id}: ${p} is in the package`);
  }
  /* Claude Code's first step introduces it, with no button; this one says that Agent Tower runs three agents. */
  const [welcome, start] = walk.steps;
  assert.doesNotMatch(welcome.description, /\(command:/);
  assert.equal(welcome.completionEvents, undefined);
  for (const agent of ['Claude Code', 'Codex', 'OpenCode']) assert.ok(welcome.description.includes(agent), `the first step names ${agent}`);
  assert.match(start.description, /\(command:agentTower\.chat\.newConversation\)/);
  assert.ok(PKG.contributes.commands.some((c) => c.command === 'agentTower.chat.openWalkthrough' && c.title === 'Open Walkthrough'));
  assert.match(INDEX, /openWalkthrough\(vscode,\n\s*`\$\{context\.extension \? context\.extension\.id : 'xnervwang\.agent-tower'\}#agentTower\.chatWalkthrough`\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'src', 'host', 'walkthrough.js'), 'utf8'), /executeCommand\('workbench\.action\.openWalkthrough', id, false\)/,
    'by VS Code\'s Open Walkthrough in the active group, as Claude Code\'s');
});

/* A PNG's width and height, read from its header. */
function pngSize(file) {
  const b = fs.readFileSync(file);
  assert.equal(b.toString('latin1', 1, 4), 'PNG', `${file} is a PNG`);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test('as Claude Code\'s, the three steps after the first each show a picture of the window, with words under it', () => {
  const [walk] = PKG.contributes.walkthroughs;
  const steps = Object.fromEntries(walk.steps.map((s) => [s.id.split('.').pop(), s]));
  const under = {};
  for (const name of ['start', 'chat', 'conversations']) {
    const s = steps[name];
    assert.ok(s.media.markdown && !s.media.image, `${name}: its media is markdown, a picture with words under it`);
    const md = fs.readFileSync(path.join(ROOT, '..', s.media.markdown), 'utf8');
    const pictures = [...md.matchAll(/!\[[^\]]+\]\(([^)\s]+)\)/g)].map((m) => path.posix.join(path.posix.dirname(s.media.markdown), m[1]));
    assert.equal(pictures.length, 1, `${name}: one picture`);
    assert.match(pictures[0], /^images\/walkthrough\/[\w-]+\.png$/, `${name}: a picture of its own, not the extension's icon`);
    const file = path.join(ROOT, '..', pictures[0]);
    const [w, h] = pngSize(file);
    assert.ok(w >= 1000 && w <= 1600 && h >= 500 && h <= 1100, `${name}: about the size of Claude Code's pictures (1500 by 985), not ${w} by ${h}`);
    assert.ok(fs.statSync(file).size < 400 * 1024, `${name}: a picture of a few hundred kilobytes at most`);
    under[name] = md.replace(/!\[[^\]]*\]\([^)]*\)/, '').trim();
  }
  assert.equal(under.start, '', 'Start a conversation shows its picture alone, as Claude Code\'s Open Claude Code');
  assert.equal(under.chat, 'Claude Code, Codex, Antigravity and OpenCode can help you:\n\n- Explain what code does\n- Fix bugs and errors\n'
    + '- Write new features\n- Refactor existing code\n- Run terminal commands', 'Chat with the agent lists what the agents can help with, as Claude Code\'s');
  const saved = /^Your conversations are saved automatically, so you can pick up where you left off\.\n\nYou can also enable the \*\*Ctrl\+N\*\* \/ \*\*Cmd\+N\*\* shortcut for a new conversation in settings \(`([\w.]+)`\)\.$/.exec(under.conversations);
  assert.ok(saved, 'Find your conversations says they are kept and names the setting of the Ctrl+N shortcut, as Claude Code\'s Session history');
  /* The setting it names is the one the Ctrl+N keys read, off by default. */
  const props = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties || {}));
  assert.equal(props[saved[1]] && props[saved[1]].default, false, `${saved[1]} is a setting, off by default`);
  assert.ok(PKG.contributes.keybindings.some((k) => k.key === 'ctrl+n' && k.mac === 'cmd+n' && k.when.includes(`config.${saved[1]}`)), `the Ctrl+N keys need ${saved[1]}`);
  /* The button and the keys Start a conversation names: the editor title bar's Agent Tower: Open, and the keys that
     take an editor's focus to the chat, which both go back to the chat tab used last or start a conversation. */
  assert.match(steps.start.description, /^Click the Agent Tower button in the top right corner of the editor, or press Ctrl\+Esc \(Cmd\+Esc on macOS, Alt\+Y on Windows\) in an editor, to start a conversation or go back to your last one\.\n/);
  const open = PKG.contributes.commands.find((c) => c.command === 'agentTower.chat.openLastConversation');
  assert.equal(open.title, 'Agent Tower: Open');
  assert.ok(PKG.contributes.menus['editor/title'].some((m) => m.command === open.command && /^navigation/.test(m.group)), 'Agent Tower: Open is a button of the editor title bar');
  const focus = PKG.contributes.keybindings.find((k) => k.command === 'agentTower.chat.focusInput' && k.args === 'editor');
  assert.deepEqual([focus.linux, focus.mac, focus.win], ['ctrl+escape', 'cmd+escape', 'alt+y']);
});
