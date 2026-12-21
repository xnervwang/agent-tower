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
 * the same conversation whose resource carries the title opens in the same group and place, with the restored tab's
 * pinned, preview and sticky state, in front of its group and with the focus left where it was, and the old tab closes;
 * only the new one gets a chat page. What the restored tab's saved state held for its conversation, read from it first
 * by a stub page, not the chat page, goes to the new tab's page. Both tabs are in the group from the moment the new one
 * opens until the old one closes, the old one under the name its resource carries and the new one under the title; how
 * long is logged. From then on the tab's resource carries the title, and the next reload shows it from the first frame.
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
 *   focusGroup(column)   optional: puts the focus back in the group of that column, should the new tab have taken it
 *   viewType             the chat editor's view type
 *   log(line)            optional
 */
const SETTLE_MS = 1000;
/* VS Code's EditorActivation.PRESERVE: the group with the focus keeps it. */
const PRESERVE = 3;
/* How long after a tab is put in place the focus is watched, in case VS Code moves it to that tab's group. */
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

  async function replace(found, id, title, k, keep, readState, shown) {
    const { tab, group } = found;
    const index = group.tabs.indexOf(tab);
    const uri = deps.uriOf(id, title);
    const nk = key(uri);
    const focused = group.isActive === true;
    /* In front of its group: as the window's tab list says, or as its page says it is shown, since that list can name a
       tab brought to the front a moment ago as one behind while VS Code asks for its page. */
    let inFront = tab.isActive === true;
    try { inFront = inFront || (typeof shown === 'function' && shown() === true); } catch (_) { /* as the list says */ }
    /* The group that has the focus when the tab is put in place: VS Code can give the focus to the new tab's group even
       when told to leave it where it is. */
    const focusAt = (vscode.window.tabGroups.activeTabGroup || {}).viewColumn || 0;
    let state = null;
    try { state = readState ? await readState() : null; } catch (_) { state = null; }
    try { if (deps.carry) deps.carry(id, state); } catch (_) { /* starts from nothing */ }
    await vscode.commands.executeCommand('_workbench.openWith', uri, deps.viewType,
      [group.viewColumn - 1, { index, pinned: tab.isPreview !== true, sticky: tab.isPinned === true, preserveFocus: !focused, inactive: !inFront, ...(focused ? {} : { activation: PRESERVE }) }]);
    let made = (find(nk) || {}).tab || null;
    for (const end = now() + settleMs; !made && now() < end;) { await wait(20); made = (find(nk) || {}).tab || null; }
    if (!made) {
      log(`the restored tab of ${id} gets its page where it is: no tab opened under its title`);
      keep();
      return;
    }
    const both = now();
    const old = find(k);
    if (old) await vscode.window.tabGroups.close(old.tab, true);
    const at = (find(nk) || { group }).group.tabs.indexOf(made);
    const ms = now() - both;
    const focusNow = (vscode.window.tabGroups.activeTabGroup || {}).viewColumn || 0;
    let refocused = false;
    if (focusAt && focusNow !== focusAt && deps.focusGroup) {
      try { await deps.focusGroup(focusAt); refocused = true; } catch (_) { refocused = false; }
    }
    log(`named the restored tab of ${id} after its title before its page was made; both tabs were there for ${ms} ms, in group ${group.viewColumn}${focused ? ', which had the focus' : ''}${refocused ? `; the focus went to group ${focusNow} and was put back in group ${focusAt}` : ''}${at !== index ? `, the new one at place ${at}, not ${index}` : ''}`);
    /* The focus can also go to the new tab's group a moment later, once its page is made there: for a while it is put
       back once if it does. */
    if (!focused && focusAt && focusAt !== group.viewColumn && deps.focusGroup) {
      for (const end = now() + FOCUS_WATCH_MS; now() < end;) {
        await wait(50);
        if (((vscode.window.tabGroups.activeTabGroup || {}).viewColumn || 0) !== group.viewColumn) continue;
        try { await deps.focusGroup(focusAt); log(`the focus went to group ${group.viewColumn} as the page of ${id} was made there, and was put back in group ${focusAt}`); } catch (_) { /* left there */ }
        break;
      }
    }
  }

  return {
    /*
     * Whether the tab of `uri`, which VS Code asks this extension host to resolve, is a restored one to put under its
     * title: true when it is, and its page is not to be made there; if the new tab does not open, keep() is called and
     * makes the page where it is. readState(), optional, resolves with the restored tab's saved state, or null.
     * shown(), optional, says whether the tab's page is shown now (its panel visible or active): the new tab then opens
     * in front, as the restored one is. False for every other tab, and for each restored one after its first look.
     */
    take(uri, keep, readState, shown) {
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
      replace(found, id, title, k, keep, readState, shown).catch((e) => {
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
