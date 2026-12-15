// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations that VS Code reopened in Claude Code's panel or in Codex's page beside Agent Tower. Agent Tower does not
 * continue a conversation another program holds open (the Claude Code engine's begin() says so), and a supervisor
 * reaches only the conversations open in Agent Tower's chat page, so such tabs leave a conversation stuck where Agent
 * Tower cannot take it. The first time Agent Tower starts in a window with such tabs, it says how many there are and how
 * many of them are running a turn, and with the user's yes closes them there and opens the same conversations in its own
 * chat page, each in the editor group its tab was in. It asks once in each window's workspace (ASKED, in the
 * extension's workspace state), since each window has tabs of its own.
 *
 * A Claude Code panel tab names no conversation, so the conversations are those of the processes Claude Code's panel
 * started in this extension host (entrypoint claude-vscode, a descendant of this process), matched to the tabs by
 * title and then in order. A Codex tab's resource names its conversation (openai-codex://route/.../<id>).
 */

const ASKED = 'officialTabs.offered';
const noticeTime = require('../shared/notice-time');
const CLAUDE_VIEW = /(^|-)claudeVSCodePanel$/;
const CODEX_EDITOR = 'chatgpt.conversationEditor';
const CODEX_PANEL = /(^|-)chatgpt\.panelView$/;
/* How long closing a Claude Code tab may take to end its process before the conversation is opened here anyway. */
const GONE_WAIT_MS = 15000;
/* How long the offer waits after the start for Claude Code's panel to start the processes of its restored tabs and for
   Agent Tower's list to have their titles: a restored panel starts its process some seconds after the window. */
const FOUND_WAIT_MS = 45000;

/* The conversation a Codex editor's resource names: the last part of openai-codex://route/<kind>/<id>, else ''. */
function threadOf(uri) {
  if (!uri || uri.scheme !== 'openai-codex' || uri.authority !== 'route') return '';
  const parts = String(uri.path || '').split('/').filter(Boolean);
  const last = parts[parts.length - 1] || '';
  return /^[0-9a-f][0-9a-f-]{15,}$/i.test(last) ? last : '';
}

/* The Claude Code and Codex conversation tabs in this window: [{ tab, engine, label, viewColumn, thread }]. */
function officialTabs(vscode) {
  const out = [];
  for (const g of vscode.window.tabGroups.all) {
    for (const tab of g.tabs) {
      const input = tab.input;
      if (!input) continue;
      const web = typeof vscode.TabInputWebview === 'function' && input instanceof vscode.TabInputWebview;
      const custom = typeof vscode.TabInputCustom === 'function' && input instanceof vscode.TabInputCustom;
      if (web && CLAUDE_VIEW.test(String(input.viewType || ''))) out.push({ tab, engine: 'claude', label: tab.label, viewColumn: g.viewColumn, thread: '' });
      else if (custom && input.viewType === CODEX_EDITOR) out.push({ tab, engine: 'codex', label: tab.label, viewColumn: g.viewColumn, thread: threadOf(input.uri) });
      else if (web && CODEX_PANEL.test(String(input.viewType || ''))) out.push({ tab, engine: 'codex', label: tab.label, viewColumn: g.viewColumn, thread: '' });
    }
  }
  return out;
}

/*
 * The conversation of each Claude Code tab in `tabs`, from `procs` ([{ sessionId, busy }], the panel's processes in
 * this host): a tab whose label is the title of one of them takes it, the rest take what is left in order. Sets
 * `tab.session` and `tab.busy`; a tab with no process left takes the conversation `titled(label)` names alone (ids of
 * Claude Code conversations with that title); a tab left without one keeps session ''.
 */
function matchClaude(tabs, procs, titleOf, titled = () => []) {
  const left = procs.slice();
  const claude = tabs.filter((t) => t.engine === 'claude');
  for (const t of claude) {
    const i = left.findIndex((p) => String(titleOf(p.sessionId) || '').trim() === String(t.label || '').trim());
    if (i >= 0) { t.session = left[i].sessionId; t.busy = left[i].busy; left.splice(i, 1); }
  }
  for (const t of claude) if (!t.session && left.length) { const p = left.shift(); t.session = p.sessionId; t.busy = p.busy; }
  /* A tab VS Code restored that has started no process yet: the one Claude Code conversation of Agent Tower's list with
     its title, if there is just one. */
  const taken = new Set(claude.map((t) => t.session).filter(Boolean));
  for (const t of claude) {
    if (t.session) continue;
    const ids = titled(String(t.label || '').trim()).filter((id) => !taken.has(id));
    if (ids.length === 1) { t.session = ids[0]; taken.add(ids[0]); }
  }
  for (const t of claude) if (!t.session) { t.session = ''; t.busy = false; }
  return tabs;
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/*
 * Offers the move once. deps:
 *   vscode, state (the workspace's Memento), log(line)
 *   panelProcesses()        [{ sessionId, pid, busy }]: Claude Code's panel processes in this extension host
 *   alive(pid)              whether a process still runs
 *   end(pid)                ends a process a closed tab left running
 *   titleOf(id)             a conversation's title in Agent Tower's list
 *   titled(title)           the ids of the Claude Code conversations in that list with that title
 *   chatTabs(id)            Agent Tower's own tabs of conversation id
 *   open(id, viewColumn)    opens conversation id in Agent Tower's chat page in that group
 *   force                   ask even when asked before (a command)
 * Resolves to { asked, moved, missed }.
 */
async function offer({ vscode, state, log = () => {}, panelProcesses, alive, end = () => {}, titleOf, titled = () => [], chatTabs, open, force = false, wait = (ms) => new Promise((r) => setTimeout(r, ms)), foundWaitMs = FOUND_WAIT_MS }) {
  if (!force && state && state.get(ASKED) === true) return { asked: false, moved: 0, missed: [] };
  if (!officialTabs(vscode).length) { if (state) await state.update(ASKED, true); return { asked: false, moved: 0, missed: [] }; }
  /* Until each Claude Code tab has a conversation, or the wait is over. */
  let tabs = [], procs = [];
  for (let waited = 0; ; waited += 1000) {
    tabs = officialTabs(vscode);
    procs = panelProcesses();
    matchClaude(tabs, procs, titleOf, titled);
    if (waited >= foundWaitMs || tabs.every((t) => t.engine !== 'claude' || t.session)) break;
    await wait(1000);
  }
  for (const t of tabs) if (t.engine === 'codex') { t.session = t.thread; t.busy = false; }
  /* Only the tabs it can move are asked about; with none, it asks at the next start again. */
  const unmatched = tabs.filter((t) => !t.session).map((t) => t.label);
  tabs = tabs.filter((t) => t.session);
  if (!tabs.length) { log(`official tabs: none of ${unmatched.length} could be matched to a conversation yet: ${unmatched.join(', ')}`); return { asked: false, moved: 0, missed: unmatched }; }
  const busy = tabs.filter((t) => t.busy).length;
  const claude = tabs.filter((t) => t.engine === 'claude').length;
  const where = [claude ? `${plural(claude, 'tab')} in Claude Code's panel` : '', tabs.length - claude ? `${plural(tabs.length - claude, 'tab')} in Codex's page` : '']
    .filter(Boolean).join(' and ');
  const detail = `${where} ${tabs.length === 1 ? 'holds a conversation that Agent Tower cannot continue while it is' : 'hold conversations that Agent Tower cannot continue while they are'} open there.`
    + (busy ? ` ${tabs.length === 1 ? 'It is' : `${busy} of them ${busy === 1 ? 'is' : 'are'}`} running a turn, which closing the tab stops.` : '')
    + (tabs.length === 1 ? ' Close it there and open the same conversation in Agent Tower\'s chat page?' : ' Close them there and open the same conversations in Agent Tower\'s chat page?');
  const MOVE = 'Move to Agent Tower';
  const pick = await vscode.window.showInformationMessage('Open these conversations in Agent Tower?', { modal: true, detail }, MOVE);
  if (state) await state.update(ASKED, true);
  if (pick !== MOVE) { log(`official tabs: ${tabs.length} left where they are`); return { asked: true, moved: 0, missed: [] }; }

  /* A tab no conversation could be found for stays where it is. */
  const movable = tabs;
  const missed = unmatched.slice();
  try { await vscode.window.tabGroups.close(movable.map((t) => t.tab), true); } catch (e) { log(`official tabs: closing them failed: ${(e && e.message) || e}`); }
  /* A Claude Code tab's process ends when its panel closes; the conversation opens here once it has. */
  const pids = procs.filter((p) => movable.some((t) => t.session === p.sessionId)).map((p) => p.pid);
  for (let waited = 0; waited < GONE_WAIT_MS && pids.some((p) => alive(p)); waited += 500) await wait(500);
  /* One a closed tab left running (an older Claude Code Plus kept them on) is ended, as closing the tab would. */
  const still = pids.filter((p) => alive(p));
  if (still.length) {
    log(`official tabs: ending the Claude Code processes the closed tabs left running: ${still.join(', ')}`);
    for (const p of still) { try { end(p); } catch (_) { /* gone */ } }
    for (let waited = 0; waited < GONE_WAIT_MS && still.some((p) => alive(p)); waited += 500) await wait(500);
  }
  let moved = 0;
  for (const t of movable) {
    try {
      /* A tab of ours that already tried to open the conversation while it was held there starts again. */
      const ours = chatTabs(t.session);
      if (ours.length) await vscode.window.tabGroups.close(ours, true);
      await open(t.session, t.viewColumn);
      moved++;
    } catch (e) { missed.push(t.label); log(`official tabs: opening ${t.session} failed: ${(e && e.message) || e}`); }
  }
  log(`official tabs: moved ${moved} of ${tabs.length}${missed.length ? `; not moved: ${missed.join(', ')}` : ''}`);
  if (missed.length) {
    noticeTime.info(vscode, `${plural(missed.length, 'tab')} stayed where ${missed.length === 1 ? 'it was' : 'they were'}, since Agent Tower could not tell which conversation ${missed.length === 1 ? 'it holds' : 'they hold'}: ${missed.join(', ')}. Close ${missed.length === 1 ? 'it' : 'them'} there and open the conversation from Agent Tower's list.`);
  }
  return { asked: true, moved, missed };
}

module.exports = { offer, officialTabs, matchClaude, threadOf, ASKED, CLAUDE_VIEW, CODEX_EDITOR };
