// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat tabs a window step of test/vscode/chat/run.js opens, closed by their ids however the step ends. A chat
 * tab's resource path starts with the id of the conversation it opened with (chat/src/host/agenttower-source.js uriOf),
 * and keeps that id when the conversation that the first message in a new conversation's page starts takes over the
 * page (chat/src/host/chat-editor.js handOver): the tabs a step opened are those whose id was not among the window's chat
 * tabs as it began, whichever conversation each shows by the end. A tab left open is the page a later step may find
 * first, and the conversation in it keeps the id of its stand-in's thread; a later step's stand-in, counting from the
 * same first id (test/fake-codex-app-server.js uuid()), gives that same thread id to a conversation of its own.
 * Closing a tab by its place among the tabs may close one an earlier step left and leave the step's own open.
 */

/* The window's chat tabs: those of a conversation's resource (agenttower-source.js SCHEME), not another editor's of
   its own such as an image's preview, whose path starts with a folder's name. */
const CHAT = 'vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.scheme === "agenttowerchat-session")';
/* The conversation id in each of the window's chat tabs' resource paths. */
const IDS = `return ${CHAT}.map((x) => x.input.uri.path.split("/")[1]);`;
/* Closes the chat tabs named by one of the ids in `arg`. */
const CLOSE = `const t = ${CHAT}.filter((x) => arg.includes(x.input.uri.path.split("/")[1])); if (t.length) await vscode.window.tabGroups.close(t); return t.length;`;
const GROUPS = 'return vscode.window.tabGroups.all.length;';
const SINGLE = 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.window.tabGroups.all.length;';

/* The ids of the window's chat tabs, or none when they cannot be read. */
const chatTabs = (call) => call(IDS).then((x) => (Array.isArray(x) ? x : []), () => []);

/* Closes the chat tabs named by `ids`; resolves to the ids of the window's chat tabs left. */
async function closeChatTabs(call, ids) {
  const want = [...new Set((ids || []).filter(Boolean).map(String))];
  if (want.length) await call(CLOSE, want).catch(() => 0);
  return chatTabs(call);
}

/* Closes the chat tabs whose ids are not in `had` (the ids of the window's chat tabs when the step began); resolves to
   the ids of those new tabs that stay open. */
async function closeNew(call, had) {
  const was = new Set(had || []);
  const own = (await chatTabs(call)).filter((x) => !was.has(x));
  return (await closeChatTabs(call, own)).filter((x) => own.includes(x));
}

/*
 * Step `run` (t => ...), made to close the chat tabs it opens however it ends: finished, returned early after a failed
 * check, or thrown out of; any other arguments the step is called with besides `t` are passed on to `run`.
 * `extra(call)` first closes what else the step opens beside them, such as a plan's tab. The editor area is then one
 * group again, and a check says that none of the chat tabs the step opened is left open.
 */
function ownTabsClosed(run, extra) {
  return async (t, ...rest) => {
    const had = await chatTabs(t.call);
    try {
      return await run(t, ...rest);
    } finally {
      if (extra) await extra(t.call).catch(() => {});
      const was = new Set(had);
      const opened = (await chatTabs(t.call)).filter((x) => !was.has(x));
      const left = (await closeChatTabs(t.call, opened)).filter((x) => opened.includes(x));
      const groups = await t.call(GROUPS).catch(() => 0);
      const now = groups > 1 ? await t.call(SINGLE).catch(() => groups) : groups;
      t.check(!left.length && now === 1, 'at its end no chat tab the step opened is left open, each closed by its own id, and the editor area is one group',
        { opened, left, groups: now });
    }
  };
}

module.exports = { ownTabsClosed, chatTabs, closeChatTabs, closeNew };
