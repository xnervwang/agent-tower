// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Undo and Redo from VS Code's Edit menu and the Command Palette while a chat tab is in front. VS Code's undo and redo
 * commands try the active custom editor's own history before the focused webview (its custom editor implementation
 * comes at priority 105, the webview's at 100, and it takes the command whenever a custom editor is the active
 * editor, wherever the focus is). A chat tab is a custom editor whose history holds nothing, so the menu's Undo and the
 * palette's never reached the page, as they do the Claude Code and Codex panels' pages, which are plain webview
 * panels. The page takes the keys itself before VS Code hears of them (media/chat.js, C.historyKey); the menu and the
 * palette have no key for it to take.
 *
 * So while a chat tab is the active editor, commands undo and redo of this extension's own go before VS Code's (VS
 * Code runs the command registered last). Each asks the chat pages that are shown whether the focus is theirs
 * (media/edit-history.js): the one that has it carries the command out there as VS Code does in a webview with the
 * focus, and when none has it, or none answers within ANSWER_MS, VS Code's own command runs (default:undo,
 * default:redo) for the editor, input or view that has the focus, as it would have. Once no chat tab is in front the
 * two commands are VS Code's again. Nothing is written to the tab's document, which stays without unsaved changes.
 */

const COMMANDS = Object.freeze(['undo', 'redo']);
/* How long a page has to answer whether the focus is its own: past it, VS Code's own command runs. */
const ANSWER_MS = 500;

/*
 * deps:
 *   vscode
 *   viewType    the chat tab's custom editor (agentTower.chat.chat)
 *   log(line)   optional
 *   answerMs    optional, ANSWER_MS
 * Returns { page({ post, webview, panel }) => dispose, front(), dispose() }: page() lists a chat page until the
 * function it returns is called; front() is whether the two commands are this extension's now.
 */
function create({ vscode, viewType, log = () => {}, answerMs = ANSWER_MS }) {
  const pages = new Set();
  const waits = new Map();
  let seq = 0;
  let mine = null;
  let warned = false;
  const subs = [];

  const tabInFront = () => {
    const groups = vscode.window && vscode.window.tabGroups;
    const tab = groups && groups.activeTabGroup && groups.activeTabGroup.activeTab;
    const Custom = vscode.TabInputCustom;
    return !!tab && typeof Custom === 'function' && tab.input instanceof Custom && tab.input.viewType === viewType;
  };

  /* Whether page `p` is one the focus can be in: a page behind another tab is not. */
  const shown = (p) => !p.panel || p.panel.visible !== false;

  /* Asks every page shown whether the focus is its own, the one that has it carrying `command` out; resolves true
     once one says so, false when none does in time. */
  const ask = (command) => {
    const asked = [...pages].filter(shown);
    if (!asked.length) return Promise.resolve(false);
    const id = ++seq;
    return new Promise((resolve) => {
      const done = (yes) => {
        const w = waits.get(id);
        if (!w) return;
        waits.delete(id);
        clearTimeout(w.timer);
        resolve(yes);
      };
      const timer = setTimeout(() => done(false), answerMs);
      waits.set(id, { left: asked.length, done, timer });
      for (const p of asked) {
        try { p.post({ type: 'editHistory', id, command }); } catch (_) { answered({ id, mine: false }); }
      }
    });
  };

  /* A page's answer { id, mine }. */
  const answered = (m) => {
    const w = waits.get(m && m.id);
    if (!w) return;
    if (m.mine === true) { w.done(true); return; }
    w.left -= 1;
    if (w.left <= 0) w.done(false);
  };

  const run = (command) => async (...args) => {
    let taken = false;
    try { taken = await ask(command); } catch (_) { taken = false; }
    if (taken) return undefined;
    return vscode.commands.executeCommand(`default:${command}`, ...args);
  };

  const take = () => {
    const held = [];
    try {
      for (const c of COMMANDS) held.push(vscode.commands.registerCommand(c, run(c)));
    } catch (e) {
      for (const d of held) { try { d.dispose(); } catch (_) { /* gone */ } }
      if (!warned) { warned = true; log(`Undo and Redo from the menus stay VS Code's in chat tabs: ${(e && e.message) || e}`); }
      return null;
    }
    return held;
  };
  const give = () => {
    if (!mine) return;
    for (const d of mine) { try { d.dispose(); } catch (_) { /* gone */ } }
    mine = null;
  };
  const sync = () => {
    if (tabInFront()) { if (!mine) mine = take(); } else give();
  };

  const groups = vscode.window && vscode.window.tabGroups;
  if (groups && typeof groups.onDidChangeTabs === 'function') subs.push(groups.onDidChangeTabs(sync));
  if (groups && typeof groups.onDidChangeTabGroups === 'function') subs.push(groups.onDidChangeTabGroups(sync));
  sync();

  return {
    page({ post, webview, panel = null }) {
      const p = { post, panel };
      pages.add(p);
      const off = webview && typeof webview.onDidReceiveMessage === 'function'
        ? webview.onDidReceiveMessage((m) => { if (m && m.type === 'editHistoryDone') answered(m); })
        : null;
      return () => {
        pages.delete(p);
        if (off) { try { off.dispose(); } catch (_) { /* gone */ } }
      };
    },
    front: () => !!mine,
    dispose() {
      give();
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
      subs.length = 0;
      for (const w of [...waits.values()]) w.done(false);
      pages.clear();
    },
  };
}

module.exports = { create, COMMANDS, ANSWER_MS };
