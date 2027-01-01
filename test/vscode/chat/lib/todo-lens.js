// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The link over TODO comments (chat/src/host/codex-cmds.js), tested by test/vscode/chat/run.js on the fake backend in a
 * file of the window's folder: with agentTower.chat.commentCodeLens set to `claude` and Claude Code's program the
 * stand-in (helper/claude-stand-in.js), the editor shows Implement with Claude Code over the comment, and selecting it
 * starts a Claude Code conversation in the chat sidebar whose first message, Codex's request, names the file, the line
 * and the comment, and reaches the program; with `opencode`, Implement with OpenCode does the same with the fake
 * backend's OpenCode; with `off` the file shows no link. The settings are put back and the file removed at the end, and
 * the secondary side bar shown or closed as the step found it (lib/editor-room.js sideLeftAsFound).
 */
const fs = require('fs');
const path = require('path');
const { helpers } = require('./window');
const { namesFileAt } = require('./file-path-match');
const { sideLeftAsFound } = require('./editor-room');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
const COMMENT = 'return the sum of a and b';
const TEXT = `function add(a, b) {\n  // TODO: ${COMMENT}\n}\n`;
const LENS = `${EDITOR} .codelens-decoration a`;
/* The part of the window that holds the chat sidebar's view, by its id (api.test.sidebar() viewId). */
const PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };

/* In a chat page: its agent, its conversation and the messages the user sent in it. */
function pageNow() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  return { agent: document.body.dataset.agent || '', conversation: document.body.dataset.conversation || '',
    users: [...document.querySelectorAll('#log .msg.user')].map(text) };
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, root } = t;
  const { setting, viaUi } = helpers(call);
  const userValue = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key);
  const was = { channels: await userValue('agentTower.chat.claude.channels'), lens: await userValue('agentTower.chat.commentCodeLens') };
  const file = path.join(folder, 'todo-lens-sample.js');
  const log = path.join(root, 'todo-lens-stand-in.jsonl');
  const received = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => typeof l.received === 'string').map((l) => l.received); } catch (_) { return []; } };
  /* The titles of the links the editor shows now. */
  const titles = () => page.locator(LENS).allTextContents().then((l) => l.map((s) => s.trim()).filter(Boolean), () => []);
  const sidebarNow = () => ext('return api.test.sidebar();').catch(() => null);
  /* The page of conversation `id`, once it shows a message that contains `words`. */
  const pageOf = (id, words) => until(async () => {
    for (const fr of page.frames()) {
      try {
        const s = await fr.evaluate(pageNow);
        if (s.conversation === id && s.users.some((u) => u.includes(words))) return s;
      } catch (_) { /* not ready */ }
    }
    return null;
  }, 30000, 200);
  try {
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted };`, folder);
    if (!check(!!trust && trust.trusted, 'TODO link: the workspace folder is trusted for Claude Code, so that its conversation sends the request at once', trust)) return;
    fs.writeFileSync(file, TEXT);
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log } }]);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await call('const d = await vscode.workspace.openTextDocument(vscode.Uri.file(arg)); await vscode.window.showTextDocument(d, { preview: false }); return true;', file);

    for (const [value, agent, title] of [['claude', 'Claude Code', 'Implement with Claude Code'], ['opencode', 'OpenCode', 'Implement with OpenCode']]) {
      await setting('agentTower.chat.commentCodeLens', value);
      const shown = await until(async () => { const l = await titles(); return l.length === 1 && l[0] === title ? l : null; }, 30000, 200);
      check(!!shown, `TODO link: with agentTower.chat.commentCodeLens set to ${value}, the editor shows one link over the TODO comment, ${title}`, await titles());
      if (!shown) continue;
      const editorLook = { features: ['todo-lens'], part: EDITOR,
        expect: `An editor tab of todo-lens-sample.js with three lines: "function add(a, b) {", "  // TODO: ${COMMENT}" and "}". Above the TODO line, in the editor's small grey link font, the one link "${title}". No other link over the lines.` };
      await (value === 'claude' ? shot('todo-lens-claude', editorLook) : shot('todo-lens-opencode', editorLook));
      const before = ((await sidebarNow()) || {}).current || '';
      const heard = received().length;
      await viaUi('agentTower.chat.implementTodo', () => page.locator(LENS, { hasText: title }).first().click());
      const side = await until(async () => { const s = await sidebarNow(); return s && s.current && s.current !== before ? s : null; }, 30000, 200);
      check(!!side, `TODO link: ${title} starts a new conversation in the chat sidebar`, await sidebarNow());
      if (!side) continue;
      const id = side.current;
      const s = await pageOf(id, COMMENT);
      /* The request names the file by VS Code's path for it, as Codex's own link does: on Windows its drive is in
         lower case, where the test's path has it in upper case. */
      check(!!s && s.agent === agent && s.users.some((u) => namesFileAt(u, file, 2) && u.includes(`The comment is: ${COMMENT}`) && u.includes('Once you are done, remove the comment.')),
        `TODO link: the sidebar's new conversation is ${agent}'s, and its first message is Codex's request naming the file, the comment's line and the comment`, s);
      if (value === 'claude') {
        const reached = await until(() => (received().slice(heard).some((r) => r.includes(`The comment is:\n${COMMENT}`)) ? true : null), 30000, 200);
        check(!!reached, 'TODO link: and the request reaches the Claude Code program', received().slice(heard));
      }
      const sideLook = { features: ['todo-lens'], part: PARTS[side.viewId] || PARTS['agentTower.chat.sidebar'],
        expect: `The chat sidebar shows a new ${agent} conversation whose first message, from you, begins "Please implement the code as described by the comment on" followed by the path of todo-lens-sample.js and ":2", then "The comment is:", "${COMMENT}", and the lines asking to replace the comment, to be quick and to remove the comment once done.` };
      await (value === 'claude' ? shot('todo-lens-claude-sidebar', sideLook) : shot('todo-lens-opencode-sidebar', sideLook));
      await call('return vscode.window.showTextDocument(vscode.Uri.file(arg), { preview: false }).then(() => true);', file).catch(() => {});
    }

    await setting('agentTower.chat.commentCodeLens', 'off');
    const gone = await until(async () => ((await titles()).length === 0 ? true : null), 15000, 200);
    await sleep(1500);
    check(!!gone && (await titles()).length === 0, 'TODO link: with agentTower.chat.commentCodeLens off, the file shows no link', await titles());
  } finally {
    await setting('agentTower.chat.commentCodeLens', was.lens).catch(() => {});
    await setting('agentTower.chat.claude.channels', was.channels).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    try { fs.rmSync(file, { force: true }); } catch (_) { /* gone */ }
  }
}

module.exports = { run: sideLeftAsFound(run) };
