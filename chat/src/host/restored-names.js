// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Chat tabs VS Code restored after a reload and has not shown since, named by their conversations' titles.
 *
 * VS Code names such a tab after the last part of its resource until its page loads, and the resource keeps the title
 * the conversation had when the tab opened: "New conversation" for one that was new then, though its page has shown its
 * title since. Such a tab has no page, so it is replaced by a tab of the same conversation whose resource carries the
 * title, with the old tab's group, place and pinned, preview and sticky state, and without coming to the front (VS
 * Code's editor option `inactive`): the new tab has no page either, and builds it when it is clicked, as the old one
 * would have. A tab in front of its group has a page, which names it, and is left as it is.
 *
 * The placing goes through VS Code's own _workbench.openWith, which vscode.openWith calls but which, unlike it, takes
 * the place in the group. Should a VS Code open the new tab elsewhere in the group, it is closed and the old one kept;
 * should it open it in front, where it has a page and its title, it takes the old one's place; and either way, or when
 * no tab opens, no other tab is renamed in this window. An old tab shown while the new one is placed, which then is in
 * front or has its page, stays, so that the tab the user brought up is not closed under them; the new one is closed,
 * and the page names the tab in front (its panel's title, src/host/chat-editor.js). One the user brings up as it is
 * closed, which this extension host hears of only once VS Code has it in front, closes in front: the new tab is
 * brought up in its place, rather than the tab VS Code put up as the old one closed. One tab is put under its title at
 * a time, here and in src/host/restored-front.js (src/host/closed-in-front.js oneAtATime), and each tab is looked at
 * again when its turn comes.
 *
 * deps:
 *   vscode               the API: window.tabGroups (all, close), commands.executeCommand
 *   isChatTab(tab)       whether a tab is a chat tab
 *   sessionOf(uri)       the conversation of a chat tab's resource, or ''
 *   nameOf(uri)          the name a chat tab's resource gives it, with any envelope it ends in
 *   resolved(uri)        whether a page of this extension host was made for a tab of `uri`
 *   titleOf(id)          the conversation's title, or '' when not known
 *   tabName(title, id)   the name a tab of that title has: with the envelope while the conversation has a reply
 *                        unread, as the Claude Code panel's restored tab keeps it until it is clicked
 *   uriOf(id, title)     a chat tab's resource for the conversation and title, named so
 *   viewType             the chat editor's view type
 *   log(line)            optional
 */
const { oneAtATime, closeSeeingShown, frontOptions } = require('./closed-in-front');

const SETTLE_MS = 1000;

function createRestoredNames(deps, { settleMs = SETTLE_MS, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const { vscode } = deps;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const key = (uri) => String(uri && typeof uri.toString === 'function' ? uri.toString() : uri);
  let off = false;
  let running = null;
  let again = false;
  /* Conversation -> the name its tab was last opened again under here: a tab whose name still differs after that, as
     where VS Code names it otherwise than its resource reads, is not opened again for the same name. */
  const done = new Map();

  /* The name a tab should have, or '' when it is not one to rename. */
  const wanted = (tab, group) => {
    if (!deps.isChatTab(tab) || !tab.input || !tab.input.uri || tab.isActive || group.activeTab === tab) return '';
    const uri = tab.input.uri;
    if (deps.resolved(uri)) return '';
    const id = deps.sessionOf(uri);
    let title = '';
    try { title = id ? String(deps.titleOf(id) || '') : ''; } catch (_) { title = ''; }
    const name = title ? deps.tabName(title, id) : '';
    return name && deps.nameOf(uri) !== name && done.get(id) !== name ? title : '';
  };
  const find = (group, k) => (group.tabs || []).find((t) => t && t.input && t.input.uri && key(t.input.uri) === k) || null;

  /* Renames `tab` of `group` when it is still one to rename once its turn comes. */
  function rename(tab, group) {
    return oneAtATime(() => {
      const index = (group.tabs || []).indexOf(tab);
      const title = index < 0 ? '' : wanted(tab, group);
      return title ? renameAt(tab, group, index, title) : false;
    });
  }

  async function renameAt(tab, group, index, title) {
    const old = key(tab.input.uri);
    const id = deps.sessionOf(tab.input.uri);
    const uri = deps.uriOf(id, title);
    const k = key(uri);
    if (!Number.isInteger(group.viewColumn) || group.viewColumn < 1) return false;
    done.set(id, deps.tabName(title, id));
    await vscode.commands.executeCommand('_workbench.openWith', uri, deps.viewType,
      [group.viewColumn - 1, { inactive: true, preserveFocus: true, pinned: tab.isPreview !== true, index, sticky: tab.isPinned === true }]);
    let made = find(group, k);
    for (const end = Date.now() + settleMs; !made && Date.now() < end;) { await wait(50); made = find(group, k); }
    const at = made ? group.tabs.indexOf(made) : -1;
    const front = !!made && made.isActive;
    if (!made || front || at !== index) {
      off = true;
      log(`naming the restored tab of ${id} after its title put it ${made ? (front ? 'in front' : `at place ${at}, not ${index}`) : 'nowhere'}: restored tabs keep their names in this window`);
      /* One put in front has its page and its title there: it stays, so that the conversation has one tab. */
      if (made && !front) await vscode.window.tabGroups.close(made, true);
      if (!front) return false;
    }
    const was = find(group, old);
    if (!front && was && (was.isActive || group.activeTab === was || deps.resolved(was.input.uri))) {
      await vscode.window.tabGroups.close(made, true);
      log(`the restored tab of ${id} was shown while it was named after its title: it stays, and its page names it`);
      return false;
    }
    if (was && await closeSeeingShown(vscode, was, true) && !front) {
      const put = find(group, k);
      if (put && put.isActive !== true) await vscode.commands.executeCommand('_workbench.openWith', uri, deps.viewType, [group.viewColumn - 1, frontOptions(group)]);
      log(`the restored tab of ${id} was brought up as it was named after its title: the tab under its title is put in front`);
    }
    if (!front) log(`named the restored tab of ${id} after its title`);
    return !front;
  }

  async function pass() {
    let n = 0;
    for (const group of vscode.window.tabGroups.all || []) {
      for (let i = 0; !off && i < (group.tabs || []).length; i++) {
        const tab = group.tabs[i];
        if (!wanted(tab, group)) continue;
        try { if (await rename(tab, group)) n++; } catch (e) {
          off = true;
          log(`naming the restored tab of ${deps.sessionOf(tab.input.uri)} after its title failed: ${(e && e.message) || e}`);
        }
      }
    }
    return n;
  }

  return {
    /* Renames every restored tab whose title is known now and differs from its name; resolves with how many were.
       A call while one runs runs again after it. */
    run() {
      if (off) return Promise.resolve(0);
      if (running) { again = true; return running; }
      running = (async () => {
        let n = 0;
        do { again = false; n += await pass(); } while (again && !off);
        return n;
      })().finally(() => { running = null; });
      return running;
    },
    /* Whether a tab is waiting for its title: there is one that would be renamed. */
    pending() {
      if (off) return false;
      try { return (vscode.window.tabGroups.all || []).some((g) => (g.tabs || []).some((t) => !!wanted(t, g))); } catch (_) { return false; }
    },
  };
}

module.exports = { createRestoredNames, SETTLE_MS };
