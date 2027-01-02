// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations that VS Code reopened in Claude Code's panel or in Codex's page beside Agent Tower. Agent Tower does not
 * continue a conversation another program holds open (the Claude Code engine's begin() says so), and a supervisor
 * reaches only the conversations open in Agent Tower's chat page, so such tabs leave a conversation stuck where Agent
 * Tower cannot take it. The first time Agent Tower starts in a window with such tabs, it says how many there are and how
 * many of them are running a turn, and with the user's yes closes them there and opens the same conversations in its own
 * chat page, each in the editor group its tab was in. It asks once in each window's workspace (ASKED, in the
 * extension's workspace state), since each window has tabs of its own. The conversations of the extensions Agent Tower
 * replaces (src/old-extensions.js) open in those tabs, so the tabs a window reopens once they are uninstalled are the
 * ones to move, and a question asked while they were still installed came too early for them: the first start after
 * they have gone from the window asks once more (OLD_SEEN records that they were there). A release before OLD_SEEN
 * (1.1.0) recorded only ASKED, so a workspace it asked in while they were installed would not be asked again: one
 * whose ASKED no build since has seen (MARK) and has no OLD_SEEN, on a machine whose switchover record has a gather
 * made while they were installed (`oldBefore`), is taken as one where they were there. The command Move
 * Conversations from Claude Code's Panel and Codex's Page asks at any time, and says so when there is nothing to move.
 * A move is written down before the tabs close (PENDING), so that one a reload cuts short, while it waits for Claude
 * Code's processes to end, is finished at the next start. A tab whose conversation has no record, such as a Claude Code
 * tab no message was sent in, has nothing to open here: a new conversation of its agent opens in its group instead
 * (`hasRecord`, `openNew`). A Codex tab of a new chat names no conversation, and its resource stays the same once a
 * message starts one in it, so it is not one of these and stays where it is.
 *
 * A Claude Code panel tab names no conversation, so the conversations are those of the processes Claude Code's panel
 * started in this extension host (entrypoint claude-vscode, a descendant of this process), matched to the tabs by
 * title and then in order. On Windows a process's parent comes from a PowerShell run, which `ready()` waits for before
 * they are read. A Codex tab's resource names its conversation (openai-codex://route/.../<id>).
 */

const ASKED = 'officialTabs.offered';
/* Workspace state: the extensions Agent Tower replaces were installed at a start of this window's workspace, and the
   question has not been asked since they went. */
const OLD_SEEN = 'officialTabs.oldExtensionsSeen';
/* Workspace state: a build that keeps OLD_SEEN has started in this workspace (BUILD_MARK). */
const MARK = 'officialTabs.keptBy';
/* Workspace state: the conversations whose tabs a move has closed but which it has not opened here yet, [{ session,
   viewColumn, engine, label }]. When a reload cuts a move short while it waits for Claude Code's processes to end, as
   the reload VS Code's notice asks for after uninstalling an extension can, the next start opens them (resume()). */
const PENDING = 'officialTabs.pending';
const BUILD_MARK = 2;
const noticeTime = require('../../../src/notice-time');
const CLAUDE_VIEW = /(^|-)claudeVSCodePanel$/;
const CODEX_EDITOR = 'chatgpt.conversationEditor';
const CODEX_PANEL = /(^|-)chatgpt\.panelView$/;
/* How long closing a Claude Code tab may take to end its process before the conversation is opened here anyway. */
const GONE_WAIT_MS = 15000;
/* How long the offer waits after the start for Claude Code's panel to start the processes of its restored tabs and for
   Agent Tower's list to have their titles: a restored panel starts its process some seconds after the window. */
const FOUND_WAIT_MS = 45000;
/* The same for the command, which comes after the start: a tab that has not started its process by then may not
   before it is shown. */
const COMMAND_WAIT_MS = 5000;
/* What the command says with no Claude Code or Codex conversation tab in the window. */
const NONE = 'There is nothing to move: no conversation is open in Claude Code\'s panel or Codex\'s page in this window.';
/* The button of that notice and of the notice that lists the tabs left where they were (missedText). A notification
   with a button is shown whole, where VS Code draws one with none as a single line cut at its width, and both say more
   than one line holds. */
const OK = 'OK';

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

/* What is said of the tabs labelled `missed` that stay where they are, since no conversation was found for them. */
const missedText = (missed) => `${plural(missed.length, 'tab')} stayed where ${missed.length === 1 ? 'it was' : 'they were'}, since Agent Tower could not tell which conversation ${missed.length === 1 ? 'it holds' : 'they hold'}: ${missed.join(', ')}. Close ${missed.length === 1 ? 'it' : 'them'} there and open the conversation from Agent Tower's list.`;

/* The moves PENDING keeps, as a list of well-formed entries. */
function pendingOf(state) {
  const v = state && typeof state.get === 'function' ? state.get(PENDING) : null;
  return (Array.isArray(v) ? v : []).filter((p) => p && typeof p.session === 'string' && p.session)
    .map((p) => ({ session: p.session, viewColumn: Number(p.viewColumn) || 0, engine: p.engine === 'codex' ? 'codex' : 'claude', label: String(p.label || '') }));
}
/* Writes PENDING with the entries of `add` added and the conversations of `drop` removed. */
async function setPending(state, { add = [], drop = [] }) {
  if (!state || typeof state.update !== 'function') return;
  const out = pendingOf(state).filter((p) => !drop.includes(p.session) && !add.some((a) => a.session === p.session)).concat(add);
  await state.update(PENDING, out.length ? out : undefined);
}

/*
 * Closes the official tabs `tabs` (officialTabs() entries with their `session`; one with no `tab` has none left to
 * close), waits for the Claude Code processes of their conversations in `procs` ([{ sessionId, pid }]) to end, ending
 * those still running after GONE_WAIT_MS, then opens each conversation in Agent Tower's chat page in its tab's group. A
 * conversation that has no record by `hasRecord(engine, id)`, such as one no message was sent in, is not opened;
 * instead `openNew(engine, viewColumn)` opens a new conversation of its agent in that group. The conversations are
 * written to PENDING in `state` before their tabs close, and each comes out of it once it has been opened or has failed
 * to, so that a reload in between leaves them to the next start. Resolves { moved, missed }, missed by label.
 */
async function moveTabs(tabs, procs, { vscode, alive, end = () => {}, chatTabs, open, wait = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {}, state = null,
  hasRecord = () => true, openNew = null }) {
  try { await setPending(state, { add: tabs.map((t) => ({ session: t.session, viewColumn: t.viewColumn || 0, engine: t.engine, label: t.label || '' })) }); } catch (e) {
    log(`official tabs: the move was not written down: ${(e && e.message) || e}`);
  }
  const shown = tabs.map((t) => t.tab).filter(Boolean);
  if (shown.length) { try { await vscode.window.tabGroups.close(shown, true); } catch (e) { log(`official tabs: closing them failed: ${(e && e.message) || e}`); } }
  /* A Claude Code tab's process ends when its panel closes; the conversation opens here once it has. */
  const pids = procs.filter((p) => tabs.some((t) => t.session === p.sessionId)).map((p) => p.pid);
  for (let waited = 0; waited < GONE_WAIT_MS && pids.some((p) => alive(p)); waited += 500) await wait(500);
  /* One a closed tab left running (an older Claude Code Plus kept them on) is ended, as closing the tab would. */
  const still = pids.filter((p) => alive(p));
  if (still.length) {
    log(`official tabs: ending the Claude Code processes the closed tabs left running: ${still.join(', ')}`);
    for (const p of still) { try { end(p); } catch (_) { /* gone */ } }
    for (let waited = 0; waited < GONE_WAIT_MS && still.some((p) => alive(p)); waited += 500) await wait(500);
  }
  let moved = 0;
  const missed = [];
  for (const t of tabs) {
    try {
      /* Read once its process has ended, which writes whatever it had to. Opening it would give a page that says only
         that there is no such conversation. */
      if (openNew && !hasRecord(t.engine, t.session)) {
        if (!(await openNew(t.engine, t.viewColumn))) throw new Error('no new conversation was started in its place');
        log(`official tabs: ${t.session} has no record, so a new conversation opened in its group in its place`);
      } else {
        /* A tab of ours that already tried to open the conversation while it was held there starts again. */
        const ours = chatTabs(t.session);
        if (ours.length) await vscode.window.tabGroups.close(ours, true);
        await open(t.session, t.viewColumn);
      }
      moved++;
    } catch (e) { missed.push(t.label || t.session); log(`official tabs: opening ${t.session} failed: ${(e && e.message) || e}`); }
    try { await setPending(state, { drop: [t.session] }); } catch (_) { /* tried once */ }
  }
  return { moved, missed };
}

/*
 * The move a reload cut short (PENDING): each conversation it left is opened in Agent Tower's chat page in the group its
 * tab was in, and an official tab that holds it again, as when the window reloaded before the tabs closed, is closed
 * first, as moveTabs() does. deps are offer()'s. Resolves { resumed, missed }.
 */
async function resume(deps) {
  const { vscode, state, log = () => {} } = deps;
  const left = pendingOf(state);
  if (!left.length) return { resumed: 0, missed: [] };
  log(`official tabs: opening the ${plural(left.length, 'conversation')} a move left when the window reloaded: ${left.map((p) => p.session).join(', ')}`);
  if (typeof deps.ready === 'function') await deps.ready();
  const tabs = left.map((p) => {
    const t = tabOf(vscode, p.session, deps);
    return t ? { ...t, session: p.session, viewColumn: p.viewColumn || t.viewColumn } : { tab: null, engine: p.engine, label: p.label, viewColumn: p.viewColumn, session: p.session, busy: false };
  });
  const ids = tabs.filter((t) => t.tab && t.engine === 'claude').map((t) => t.session);
  const procs = ids.length && typeof deps.panelProcesses === 'function' ? deps.panelProcesses().filter((p) => ids.includes(p.sessionId)) : [];
  const got = await moveTabs(tabs, procs, deps);
  log(`official tabs: opened ${got.moved} of ${tabs.length} a reload had cut short${got.missed.length ? `; not opened: ${got.missed.join(', ')}` : ''}`);
  return { resumed: got.moved, missed: got.missed };
}

/*
 * The official tab of this window that holds conversation `id`, an officialTabs() entry with `session` and `busy`, or
 * null: a Codex tab by the conversation its resource names, a Claude Code tab as matchClaude() matches it to the panel's
 * processes (`panelProcesses()`, `titleOf`, `titled` as for offer()).
 */
function tabOf(vscode, id, { panelProcesses = () => [], titleOf = () => '', titled = () => [] } = {}) {
  if (typeof id !== 'string' || !id) return null;
  const tabs = officialTabs(vscode);
  const codex = tabs.find((t) => t.engine === 'codex' && t.thread === id);
  if (codex) return { ...codex, session: id, busy: false };
  if (!tabs.some((t) => t.engine === 'claude')) return null;
  matchClaude(tabs, panelProcesses(), titleOf, titled);
  return tabs.find((t) => t.engine === 'claude' && t.session === id) || null;
}

/* The commands that focus the editor groups in their order on the screen, as the API's view columns count them. */
const GROUP_FOCUS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'].map((n) => `workbench.action.focus${n}EditorGroup`);

/* Brings official tab `t` (tabOf()) to the front of its group, that group focused. VS Code's API has no call that
   shows another extension's tab, so its group is focused by its place and the tab opened by its index there. Resolves
   whether the tab is in front then. */
async function bringForward(vscode, t) {
  const g = vscode.window.tabGroups.all.find((x) => x.tabs.includes(t.tab));
  if (!g) return false;
  const focus = GROUP_FOCUS[g.viewColumn - 1];
  if (focus) await vscode.commands.executeCommand(focus);
  await vscode.commands.executeCommand('workbench.action.openEditorAtIndex', g.tabs.indexOf(t.tab));
  return !!t.tab.isActive;
}

const MOVE = 'Move to Agent Tower';
/* What is said when official tab `t` (tabOf()) of the conversation titled `title` has been brought forward. */
function moveText(t, title) {
  const where = t.engine === 'codex' ? 'Codex\'s page' : 'Claude Code\'s panel';
  return `${title ? `"${title}"` : 'This conversation'} is open in ${where}, where Agent Tower cannot continue it. Move it to Agent Tower's chat page?`
    + (t.busy ? ' Moving it stops the turn it is running.' : '')
    + (t.engine === 'codex' ? ' Codex lets go of it about a minute after its tab closes; Agent Tower\'s page opens it then.' : '');
}

/*
 * Moves conversation `id` from its official tab to Agent Tower's chat page, the tab looked for again now (tabOf()):
 * moveTabs() with Claude Code's processes of it. With no such tab any more the conversation opens all the same. deps are
 * offer()'s. Resolves whether it opened.
 */
async function moveOne(id, deps) {
  if (typeof deps.ready === 'function') await deps.ready();
  const t = tabOf(deps.vscode, id, deps);
  if (!t) { await deps.open(id, 0); return true; }
  const procs = t.engine === 'claude' ? deps.panelProcesses().filter((p) => p.sessionId === id) : [];
  return (await moveTabs([t], procs, deps)).moved === 1;
}

/*
 * Offers the move once, and once more at the first start after the extensions Agent Tower replaces have gone. deps:
 *   vscode, state (the workspace's Memento), log(line)
 *   panelProcesses()        [{ sessionId, pid, busy }]: Claude Code's panel processes in this extension host
 *   ready()                 resolves once panelProcesses() can tell them (on Windows, once their parents are known)
 *   alive(pid)              whether a process still runs
 *   end(pid)                ends a process a closed tab left running
 *   titleOf(id)             a conversation's title in Agent Tower's list
 *   titled(title)           the ids of the Claude Code conversations in that list with that title
 *   chatTabs(id)            Agent Tower's own tabs of conversation id
 *   open(id, viewColumn)    opens conversation id in Agent Tower's chat page in that group
 *   hasRecord(engine, id)   whether that agent has a record of conversation id; one with none, as a Claude Code
 *                           conversation no message was sent in, is not opened (moveTabs())
 *   openNew(engine, vc)     starts a new conversation of that agent in Agent Tower's chat page in that group, in place
 *                           of one with no record; resolves whether it did
 *   oldInstalled()          whether one of the extensions Agent Tower replaces is installed here
 *   oldBefore()             whether this machine's switchover record has a gather made while they were installed
 *   force                   ask even when asked before, and say so when there is nothing to move (the command)
 * Resolves to { resumed, asked, moved, missed }, with none: true when the window had no such tab; `resumed` is how many
 * conversations it first opened from a move that a reload cut short (resume()).
 */
async function offer({ vscode, state, log = () => {}, panelProcesses, alive, end = () => {}, titleOf, titled = () => [], chatTabs, open, oldInstalled = () => false,
  oldBefore = () => false, force = false, wait = (ms) => new Promise((r) => setTimeout(r, ms)), foundWaitMs, hasRecord = () => true, openNew = null, ready = async () => {} }) {
  let resumed = 0;
  try { resumed = (await resume({ vscode, state, log, panelProcesses, alive, end, titleOf, titled, chatTabs, open, wait, hasRecord, openNew, ready })).resumed; } catch (e) {
    log(`official tabs: the move a reload cut short was not finished: ${(e && e.message) || e}`);
  }
  const old = !!oldInstalled();
  if (state && old && state.get(OLD_SEEN) !== true) await state.update(OLD_SEEN, true);
  if (state && state.get(MARK) !== BUILD_MARK) {
    /* ASKED from a release that kept no OLD_SEEN, on a machine the old extensions were on when Agent Tower came. */
    if (!old && state.get(ASKED) === true && state.get(OLD_SEEN) === undefined && oldBefore()) {
      log('official tabs: asked by an earlier release while the extensions Agent Tower replaces were on this machine; taken as asked beside them');
      await state.update(OLD_SEEN, true);
    }
    await state.update(MARK, BUILD_MARK);
  }
  /* The first start since they went from this window asks again, whatever was answered beside them. */
  const again = !old && !!state && state.get(OLD_SEEN) === true;
  const asked = async () => {
    if (!state) return;
    await state.update(ASKED, true);
    if (again) await state.update(OLD_SEEN, false);
  };
  if (!force && !again && state && state.get(ASKED) === true) return { resumed, asked: false, moved: 0, missed: [] };
  if (again) log('official tabs: the extensions Agent Tower replaces have gone since this window last started; asking again');
  if (!officialTabs(vscode).length) {
    await asked();
    if (force && !resumed) noticeTime.info(vscode, NONE, OK);
    return { resumed, asked: false, moved: 0, missed: [], none: true };
  }
  const waitMs = Number.isFinite(foundWaitMs) ? foundWaitMs : force ? COMMAND_WAIT_MS : FOUND_WAIT_MS;
  /* Until each Claude Code tab has a conversation, or the wait is over. */
  let tabs = [], procs = [];
  for (let waited = 0; ; waited += 1000) {
    await ready();
    tabs = officialTabs(vscode);
    procs = panelProcesses();
    matchClaude(tabs, procs, titleOf, titled);
    if (waited >= waitMs || tabs.every((t) => t.engine !== 'claude' || t.session)) break;
    await wait(1000);
  }
  for (const t of tabs) if (t.engine === 'codex') { t.session = t.thread; t.busy = false; }
  /* Only the tabs it can move are asked about; with none, it asks at the next start again. */
  const unmatched = tabs.filter((t) => !t.session).map((t) => t.label);
  tabs = tabs.filter((t) => t.session);
  if (!tabs.length) {
    log(`official tabs: none of ${unmatched.length} could be matched to a conversation yet: ${unmatched.join(', ')}`);
    if (force) noticeTime.info(vscode, missedText(unmatched), OK);
    return { resumed, asked: false, moved: 0, missed: unmatched };
  }
  const busy = tabs.filter((t) => t.busy).length;
  /* How many of the tabs have no record; each gets a new conversation (moveTabs()). */
  const fresh = openNew ? tabs.filter((t) => !hasRecord(t.engine, t.session)).length : 0;
  const claude = tabs.filter((t) => t.engine === 'claude').length;
  const where = [claude ? `${plural(claude, 'tab')} in Claude Code's panel` : '', tabs.length - claude ? `${plural(tabs.length - claude, 'tab')} in Codex's page` : '']
    .filter(Boolean).join(' and ');
  const detail = `${where} ${tabs.length === 1 ? 'holds a conversation that Agent Tower cannot continue while it is' : 'hold conversations that Agent Tower cannot continue while they are'} open there.`
    + (busy ? ` ${tabs.length === 1 ? 'It is' : `${busy} of them ${busy === 1 ? 'is' : 'are'}`} running a turn, which closing the tab stops.` : '')
    + (fresh && tabs.length > 1 ? ` ${fresh} of them ${fresh === 1 ? 'has' : 'have'} no message yet, so a new conversation opens in place of ${fresh === 1 ? 'it' : 'each'}.` : '')
    + (fresh === tabs.length ? (tabs.length === 1 ? ' It has no message yet. Close it there and open a new conversation in Agent Tower\'s chat page?' : ' Close them there and open new conversations in Agent Tower\'s chat page?')
      : tabs.length === 1 ? ' Close it there and open the same conversation in Agent Tower\'s chat page?' : ' Close them there and open the same conversations in Agent Tower\'s chat page?');
  const MOVE = 'Move to Agent Tower';
  /* The title counts the tabs as the detail does and names the move as the button does, a tab with no message yet too. */
  const pick = await vscode.window.showInformationMessage(tabs.length === 1 ? 'Move this tab to Agent Tower?' : 'Move these tabs to Agent Tower?', { modal: true, detail }, MOVE);
  await asked();
  if (pick !== MOVE) { log(`official tabs: ${tabs.length} left where they are`); return { resumed, asked: true, moved: 0, missed: [] }; }

  /* A tab no conversation could be found for stays where it is. */
  const got = await moveTabs(tabs, procs, { vscode, alive, end, chatTabs, open, wait, log, state, hasRecord, openNew });
  const moved = got.moved;
  const missed = [...unmatched, ...got.missed];
  log(`official tabs: moved ${moved} of ${tabs.length}${missed.length ? `; not moved: ${missed.join(', ')}` : ''}`);
  if (missed.length) noticeTime.info(vscode, missedText(missed), OK);
  return { resumed, asked: true, moved, missed };
}

module.exports = { offer, officialTabs, matchClaude, threadOf, tabOf, bringForward, moveText, moveOne, moveTabs, resume, pendingOf, missedText, MOVE, NONE, OK, ASKED, OLD_SEEN, MARK, PENDING, BUILD_MARK,
  CLAUDE_VIEW, CODEX_EDITOR };
