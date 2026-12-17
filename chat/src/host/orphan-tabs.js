// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Chat tabs no extension host of this window answers.
 *
 * When the extension host stops and starts again while the window stays (a Remote-SSH connection that drops long
 * enough, or Developer: Restart Extension Host), VS Code keeps each chat tab and its page as they were, but does not
 * ask the new extension host to resolve them: the page still draws the conversation, while what it posts reaches no
 * one, so a message typed there is cleared from the box and never sent. A window that reloads is different: VS Code
 * resolves the tab in front of each group as it restores it, and the others when they come to the front.
 *
 * So a chat tab in front of its group that the chat editor has not resolved a moment later (three seconds at the start,
 * one second after a tab came to the front, by which time VS Code has resolved a tab it restored) is closed and opened
 * again where it was, which has the new extension host resolve it.
 * One tab is opened again at most once a minute, so a tab that cannot resolve is not opened again and again.
 * A look that comes more than half a second late, the extension host too busy to run it on time (as it is while a
 * loaded machine starts it), is taken again a second later, up to three times: what VS Code asked it meanwhile, the
 * resolving of a tab it restores among it, waits behind the look and is answered first.
 *
 * deps:
 *   vscode          the API: window.tabGroups (all, onDidChangeTabs, onDidChangeTabGroups, close)
 *   isChatTab(tab)  whether a tab is a chat tab
 *   resolved(uri)   whether the chat editor of this extension host has resolved a tab of `uri`
 *   reopen(uri, viewColumn, focus)   Promise: opens the chat tab of `uri` again in that column
 *   log(line)       optional
 */
const GRACE_MS = 3000;
const SWITCH_MS = 1000;
const AGAIN_MS = 60 * 1000;
const LATE_MS = 500;
const LATE_TIMES = 3;

function createOrphanTabs(deps, { graceMs = GRACE_MS, switchMs = SWITCH_MS, againMs = AGAIN_MS, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now } = {}) {
  const { vscode } = deps;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const last = new Map();
  const timers = new Set();
  let disposed = false;

  const fronts = () => {
    const out = [];
    try {
      for (const g of vscode.window.tabGroups.all) {
        const t = g.activeTab;
        if (t && deps.isChatTab(t) && t.input && t.input.uri) out.push({ tab: t, group: g });
      }
    } catch (_) { /* no groups */ }
    return out;
  };
  const key = (uri) => String(uri && typeof uri.toString === 'function' ? uri.toString() : uri);

  async function fix(tab, group) {
    const uri = tab.input.uri;
    const k = key(uri);
    if (deps.resolved(uri)) return false;
    if (group.activeTab !== tab) return false;
    const at = last.get(k) || 0;
    if (at && now() - at < againMs) return false;
    last.set(k, now());
    const focus = !!group.isActive;
    log(`the chat tab of ${k} has no extension host behind it: opening it again`);
    try {
      await vscode.window.tabGroups.close(tab, true);
      await deps.reopen(uri, group.viewColumn, focus);
      return true;
    } catch (e) {
      log(`opening the chat tab of ${k} again failed: ${(e && e.message) || e}`);
      return false;
    }
  }
  /* Looks at the tabs in front `ms` from now; `late` is how many times this look came late already. */
  function soon(ms = switchMs, late = 0) {
    if (disposed) return;
    const due = now() + ms;
    const t = setTimer(() => {
      timers.delete(t);
      if (disposed) return;
      if (now() - due > LATE_MS && late < LATE_TIMES) { soon(switchMs, late + 1); return; }
      for (const { tab, group } of fronts()) fix(tab, group);
    }, ms);
    if (t && typeof t.unref === 'function') t.unref();
    timers.add(t);
  }
  const subs = [];
  try { subs.push(vscode.window.tabGroups.onDidChangeTabs(() => soon())); } catch (_) { /* no event */ }
  try { subs.push(vscode.window.tabGroups.onDidChangeTabGroups(() => soon())); } catch (_) { /* no event */ }
  soon(graceMs);

  return {
    fix,
    check: () => Promise.all(fronts().map(({ tab, group }) => fix(tab, group))),
    dispose() {
      disposed = true;
      for (const t of timers) clearTimer(t);
      timers.clear();
      for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

/* Whether this extension host started again in a window that stayed, for whether to look at its tabs at all: the
   window's session id (vscode.env.sessionId) is the one `memo` (the extension's workspaceState) kept under `key` from the
   extension host before, which a restart of the extension host keeps and a reload changes. Records this one's for the
   next. True without a session id, or without a memo, as the tabs were always looked at. */
function windowStayed(memo, key, sessionId) {
  const now = String(sessionId || '');
  if (!now || !memo || typeof memo.get !== 'function') return true;
  let before = '';
  try { before = String(memo.get(key, '') || ''); } catch (_) { before = ''; }
  try { Promise.resolve(memo.update(key, now)).catch(() => {}); } catch (_) { /* taken for a new window next time */ }
  return before === now;
}

module.exports = { createOrphanTabs, windowStayed, GRACE_MS, SWITCH_MS };
