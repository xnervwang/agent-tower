// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat tab VS Code restored as the window opened, put under a resource that carries its conversation's title before
 * it gets its page.
 *
 * VS Code names a restored chat tab after the last part of its resource until its page gives it a title: it does not
 * give a restored custom editor the title its page last gave it, as it gives a restored webview panel, such as the
 * Claude Code panel's, its own. The resource keeps the title the conversation had when the tab opened, "New
 * conversation" for one that was new then, so after a reload such a tab would show that name until its page is made,
 * about a second on a fast machine. A tab restored behind another has no page until it is shown, and is put under its
 * title in the background (src/host/restored-names.js). This is for the one VS Code asks this extension host to
 * resolve, a tab in front of its group or one shown before it was renamed: rather than make its page there, a tab of
 * the same conversation whose resource carries the title opens right behind it, with the restored tab's pinned, preview
 * and sticky state, and the old tab closes; only the new one gets a chat page. What the restored tab's saved state held
 * for its conversation, read from it first by a stub page, not the chat page, goes to the new tab's page. Both tabs are
 * in the group from the moment the new one opens until the old one closes, the old one under the name its resource
 * carries and the new one under the title; how long is logged. From then on the tab's resource carries the title, and
 * the next reload shows it from the first frame.
 *
 * The new tab opens behind and leaves the focus alone, and which tab is in front once the old one closes is left to VS
 * Code, which knows what the user did a moment ago: this extension host hears of a tab the user brings up, or of the
 * focus moved to another group, only a moment later, and a tab opened in front on what it last heard would take the
 * front from the tab the user picked. VS Code counts a tab opened behind as the one most recently in front after the tab
 * in front then, and closing the tab in front puts up the one most recently in front after it, or, with
 * workbench.editor.focusRecentEditorAfterClose off, the tab to its right: the new tab, opened right behind the old one,
 * in both cases, unless the user brought up another tab meanwhile, which then stays in front. So no other restored tab
 * is put under its title between the opening and the close (src/host/closed-in-front.js oneAtATime): a tab opened
 * behind meanwhile would come after the old one in its place. A new tab that was in the group already keeps its own
 * place in that order, and is brought up as the old one closes where the old one read as in front. The close gives the
 * new tab the focus only where its group has it as the close is asked for.
 *
 * A tab is looked at the first time this extension host is asked to resolve its resource, which for one it did not open
 * itself is one VS Code restored, and once only; one whose resource carries the title already, or whose title is not
 * known, gets its page where it is, as does one the new tab could not replace. A tab this extension host opens has its
 * title in its resource already, or is a new conversation's, which has none yet.
 *
 * deps:
 *   vscode               the API: window.tabGroups (all, close), commands.executeCommand
 *   isChatTab(tab)       whether a tab is a chat tab
 *   sessionOf(uri)       the conversation of a chat tab's resource, or ''
 *   nameOf(uri)          the name a chat tab's resource gives it
 *   titleOf(id)          the conversation's title, or '' when not known
 *   tabName(title)       the tab name shown for that title
 *   uriOf(id, title)     a chat tab's resource for the conversation and title, named so
 *   carry(id, state)     optional: called before the new tab opens with the restored tab's saved state, read from it
 *                        (take's readState), or null: its new page starts from what that held, as the saved state
 *                        stays with the restored tab
 *   focusGroup(column)   optional: puts the focus back in the group of that column, should the new tab's page take it
 *   viewType             the chat editor's view type
 *   log(line)            optional
 */
const { oneAtATime, frontOptions, PRESERVE } = require('./closed-in-front');

const SETTLE_MS = 1000;
/* How long after a tab is put in place the focus is watched, in case its page takes the focus to that tab's group. */
const FOCUS_WATCH_MS = 2000;

function createRestoredFront(deps, { settleMs = SETTLE_MS, wait = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now } = {}) {
  const { vscode } = deps;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const key = (uri) => String(uri && typeof uri.toString === 'function' ? uri.toString() : uri);
  /* The tab resources this extension host was asked to resolve, and the chat tabs that were open when it started. */
  const seen = new Set();
  const atStart = new Set();
  try {
    for (const g of vscode.window.tabGroups.all || []) for (const t of g.tabs || []) if (deps.isChatTab(t) && t.input && t.input.uri) atStart.add(key(t.input.uri));
  } catch (_) { /* no tabs */ }
  if (atStart.size) log(`${atStart.size} chat tab(s) were there as the window opened`);
  const find = (k) => {
    for (const g of vscode.window.tabGroups.all || []) {
      const t = (g.tabs || []).find((x) => x && x.input && x.input.uri && key(x.input.uri) === k);
      if (t) return { tab: t, group: g };
    }
    return null;
  };

  /* Opens the tab under the title behind the restored tab of `k` and closes that one; resolves with the new tab's
     column, or 0 where none took the restored tab's place. */
  async function place(id, uri, k, nk, keep) {
    /* Where the restored tab is once its saved state is read: the user may have moved it, or closed it. */
    const here = find(k);
    if (!here) {
      log(`the restored tab of ${id} closed before it was named after its title`);
      return 0;
    }
    const { tab, group } = here;
    /* Its place among the group's other tabs than one already under the title, which VS Code moves rather than adds. */
    const there = find(nk);
    const index = group.tabs.filter((t) => !there || t !== there.tab).indexOf(tab);
    const front = tab.isActive === true;
    await vscode.commands.executeCommand('_workbench.openWith', uri, deps.viewType,
      [group.viewColumn - 1, { index: index + 1, pinned: tab.isPreview !== true, sticky: tab.isPinned === true, preserveFocus: true, inactive: true, activation: PRESERVE }]);
    let made = (find(nk) || {}).tab || null;
    for (const end = now() + settleMs; !made && now() < end;) { await wait(20); made = (find(nk) || {}).tab || null; }
    if (!made) {
      log(`the restored tab of ${id} gets its page where it is: no tab opened under its title`);
      keep();
      return 0;
    }
    const both = now();
    const old = find(k);
    const focused = !!old && old.group.isActive === true;
    if (old) await vscode.window.tabGroups.close(old.tab, !focused);
    let put = find(nk);
    const ms = now() - both;
    let raised = false;
    if (there && old && front && put && put.tab.isActive !== true) {
      await vscode.commands.executeCommand('_workbench.openWith', uri, deps.viewType, [put.group.viewColumn - 1, frontOptions(put.group)]);
      raised = true;
      put = find(nk) || put;
    }
    const inFront = !!put && put.tab.isActive === true;
    const at = put ? put.group.tabs.indexOf(put.tab) : -1;
    log(`named the restored tab of ${id} after its title before its page was made; both tabs were there for ${ms} ms, in group ${group.viewColumn}${focused ? ', which had the focus' : ''}${raised ? '; the tab under its title was in the group already, and was brought up as the old one closed' : (inFront ? '' : '; another tab is in front of the group')}${at !== index ? `, the new one at place ${at}, not ${index}` : ''}`);
    return put ? put.group.viewColumn : group.viewColumn;
  }

  async function replace(found, id, title, k, keep, readState) {
    const uri = deps.uriOf(id, title);
    const nk = key(uri);
    let state = null;
    try { state = readState ? await readState() : null; } catch (_) { state = null; }
    try { if (deps.carry) deps.carry(id, state); } catch (_) { /* starts from nothing */ }
    const column = await oneAtATime(() => place(id, uri, k, nk, keep));
    if (!column) return;
    /* The page of the new tab can take the focus to its group as it is made there: for a while the focus is put back
       once, to the group that had it as the old tab closed, if it does. */
    const focusAt = (vscode.window.tabGroups.activeTabGroup || {}).viewColumn || 0;
    if (focusAt && focusAt !== column && deps.focusGroup) {
      for (const end = now() + FOCUS_WATCH_MS; now() < end;) {
        await wait(50);
        if (((vscode.window.tabGroups.activeTabGroup || {}).viewColumn || 0) !== column) continue;
        try { await deps.focusGroup(focusAt); log(`the focus went to group ${column} as the page of ${id} was made there, and was put back in group ${focusAt}`); } catch (_) { /* left there */ }
        break;
      }
    }
  }

  return {
    /*
     * Whether the tab of `uri`, which VS Code asks this extension host to resolve, is a restored one to put under its
     * title: true when it is, and its page is not to be made there; if the new tab does not open, keep() is called and
     * makes the page where it is. readState(), optional, resolves with the restored tab's saved state, or null.
     * False for every other tab, and for each restored one after its first look.
     */
    take(uri, keep, readState) {
      const k = key(uri);
      const restored = atStart.has(k);
      /* The reason logged when a tab that was open as the window opened gets its page in place. */
      const left = (why) => { if (restored) log(`the restored tab of ${deps.sessionOf(uri) || k} gets its page under ${JSON.stringify(deps.nameOf(uri))}: ${why}`); return false; };
      if (seen.has(k)) return false;
      seen.add(k);
      const id = deps.sessionOf(uri);
      if (!id) return left('its resource names no conversation');
      let title = '';
      try { title = String(deps.titleOf(id) || ''); } catch (_) { title = ''; }
      const name = title ? deps.tabName(title) : '';
      if (name && deps.nameOf(uri) === name) return false;
      const found = find(k);
      if (!found) return left('no tab of it is in the window');
      if (!name) return left('its conversation\'s title is not known yet');
      if (!Number.isInteger(found.group.viewColumn) || found.group.viewColumn < 1) return left('its group has no column');
      replace(found, id, title, k, keep, readState).catch((e) => {
        log(`naming the restored tab of ${id} after its title failed: ${(e && e.message) || e}`);
        if (find(k)) keep();
      });
      return true;
    },
  };
}

/* The title for a tab restored as the window opens: `live`, the title the window knows, unless that is only "New
   conversation", as a list or a record read before the conversation's own title can say; else `recorded`, the title
   kept in the record of the window's chat tabs (src/host/tab-record.js). */
const NO_TITLE = 'New conversation';
function titleFor(live, recorded) {
  const t = String(live || '');
  const r = String(recorded || '');
  return (t && t !== NO_TITLE ? t : '') || (r && r !== NO_TITLE ? r : '');
}

module.exports = { createRestoredFront, titleFor, SETTLE_MS, PRESERVE, FOCUS_WATCH_MS };
