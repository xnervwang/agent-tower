// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduled tasks in this window, while agentTower.chat.scheduledTasks is on: the Scheduled tasks view (view.js),
 * the form that makes and changes a task (form.js), the commands New Scheduled Task, Show Scheduled Tasks and Pause
 * All Scheduled Tasks, and the notification about what ran while nobody looked (summary.js). Only the conversation
 * host's scheduler keeps the tasks; this window reads and changes them through its requests (client.js) on a link to
 * the host of its own, made while the setting is on (remote.js connectWindow, which never starts a host: a host runs
 * while a conversation does).
 *
 * The setting's value, with agentTower.chat.runInBackground's, goes to <base>/schedules/enabled.json (enabled.js), which
 * the host reads, each time either changes and each time this window reaches a host. A trusted window writes it; in
 * Restricted Mode the window only reads.
 *
 * The list is read again when the host says a task changed (schedules.changed), when this window reaches a host, after
 * each change made here, and every POLL_MS while the view is shown. The runs of a task whose arrow is open are marked
 * seen once the view has shown them.
 *
 * This window's chat pages show the tasks that send their prompt to their conversation, in their agent map and, for a
 * task a model made or changed, in a card over the message box (`page`, which src/host.js hands them as
 * scheduledTasks; page.js shapes what they show). page.of(key) is what the page of the conversation with key `key`
 * (`<engine>:<session id>`) shows; page.act(id, action, revision) does one of a task's buttons, those of the view
 * (run, pause, resume, edit, remove) as the view does them and Approve or Reject (approve, reject) for the revision the
 * card showed, resolving to whether it was done; page.schedule(key) opens the form for a new task with that
 * conversation chosen; page.onDidChange(fn) fires each time the view is drawn again, which follows every reading of the
 * list, and when the setting changes.
 *
 * deps: vscode, context (its globalState keeps what the summary told), say(line), trusted(), folders() (this window's
 * folders), rows() (the session list's rows), others() (the core's allConversations()), isTemporary(sourceId,
 * sessionId), front() -> { sourceId, sessionId }, readerZone() ('' when not known); test seams: link() (in place of a
 * connectWindow link), stopped() (whether the user stopped the background conversations, stopped.js), base (for
 * enabled.json), now(), pollMs, machine (this machine's id).
 */
const path = require('path');
const viewPart = require('./view');
const formPart = require('./form');
const summary = require('./summary');
const enabledFile = require('./enabled');
const { createClient } = require('./client');
const { machineId } = require('./from-core');
const pagePart = require('./page');
const noticeTime = require('../notice-time');
const { withoutMarks } = require('../title-marks');

const SETTING = 'agentTower.chat.scheduledTasks';
const POLL_MS = 30000;
const SHOW = 'Show Scheduled Tasks';

function create(deps) {
  const { vscode } = deps;
  const say = (l) => { try { deps.say(l); } catch (_) { /* not logged */ } };
  const now = () => (deps.now ? deps.now() : Date.now());
  const memo = deps.context && deps.context.globalState;
  const trusted = () => { try { return deps.trusted() !== false; } catch (_) { return false; } };
  const conf = () => vscode.workspace.getConfiguration('agentTower.chat');
  const on = () => { try { return conf().get('scheduledTasks', false) === true; } catch (_) { return false; } };
  const background = () => { try { return conf().get('runInBackground', true) !== false; } catch (_) { return true; } };
  const machine = deps.machine || machineId();
  const engineOf = (sourceId) => { try { return require('../agent-host/module-api').engineOfSource(sourceId); } catch (_) { return ''; } };
  const sourceOf = (engine) => { try { return require('../agent-host/module-api').sourceIdOf(engine); } catch (_) { return ''; } };
  const stopped = () => { try { return deps.stopped ? deps.stopped() === true : require('../agent-host/stopped').marked(require('../agent-host/dirs').dirs()); } catch (_) { return false; } };

  let link = null, client = null, subs = [], closed = false;
  let list = null, host = { state: 'loading', reason: '' }, reading = null, again = false, told = false;
  const open = new Set();
  /* The runs this window has marked seen, so that a task left open does not ask again for the same ones. */
  const marked = new Set();
  /* The chat pages that follow what page.of() gives. */
  const pageHeard = new Set();
  const tellPages = () => { for (const fn of [...pageHeard]) { try { fn(); } catch (e) { say(`scheduled tasks: a chat page: ${(e && e.message) || e}`); } } };

  const allRows = () => {
    let a = [], b = [];
    try { a = (deps.rows && deps.rows()) || []; } catch (_) { a = []; }
    try { b = (deps.others && deps.others()) || []; } catch (_) { b = []; }
    const temp = (r) => { try { return !!deps.isTemporary && deps.isTemporary(r.sourceId, r.sessionId) === true; } catch (_) { return false; } };
    return [...a, ...b].map((r) => (r && temp(r) ? { ...r, temporary: true } : r));
  };
  const folders = () => { try { return (deps.folders && deps.folders()) || []; } catch (_) { return []; } };
  /* A task's conversation as the lists name it. */
  const titleOf = (target) => {
    const t = target || {};
    const sourceId = sourceOf(t.engine);
    const r = sourceId ? allRows().find((x) => x && x.sourceId === sourceId && x.sessionId === t.sessionId) : null;
    return { title: r ? withoutMarks(String(r.title || '')).trim() : '', sourceId, sessionId: String(t.sessionId || '') };
  };
  const model = () => viewPart.model(list, { now: now(), folders: folders(), machine, trusted: trusted(), background: background(), host, titleOf, open });
  const view = viewPart.create({ vscode, model, say, onMessage: (msg) => act(msg) });
  view.onDidShow(() => { refresh(); });

  const readerZone = () => { try { return (deps.readerZone && deps.readerZone()) || ''; } catch (_) { return ''; } };
  const forms = formPart.createForms({ vscode, client: { create: (t) => ask().create(t), update: (...a) => ask().update(...a) },
    choices: () => formPart.choicesOf(allRows(), { folders: folders(), engineOf }), readerZone, now, say,
    front: () => { try { const f = deps.front(); return f && f.sourceId && f.sessionId ? `${f.sourceId}\n${f.sessionId}` : ''; } catch (_) { return ''; } },
    onSaved: () => refresh(),
    reopen: async (id) => { await refresh(); return itemOf(id); } });

  const paint = () => {
    const m = model();
    view.badge(m.unseen, `${m.unseen} scheduled task result${m.unseen === 1 ? '' : 's'} not seen yet`);
    view.paint();
    tellPages();
    return m;
  };
  const itemOf = (id) => (list && Array.isArray(list.tasks) ? list.tasks.find((x) => x && x.task && x.task.id === id) || null : null);

  /* ── The link ── */
  /* With the setting off and never on, nothing is written: a host with no file takes it as off. A change of the setting
     is always written, and so is a file that still says on. */
  const writeEnabled = (always = false) => {
    if (!trusted()) return;
    if (!on() && !always && (enabledFile.read(...(deps.base ? [deps.base] : [])) || {}).enabled !== true) return;
    const r = enabledFile.write(on(), { ...(deps.base ? { base: deps.base } : {}), now: now(), runInBackground: background() });
    if (!r.written) say(`scheduled tasks: ${enabledFile.FILE} not written: ${r.reason}`);
  };
  function ask() {
    if (!client) {
      link = deps.link ? deps.link() : require('../agent-host/remote').connectWindow({ log: say, shouldReconnect: () => !closed && on() });
      client = createClient({ link: () => link, log: say });
      subs.push(client.onConnect(() => { writeEnabled(); refresh(); }));
      subs.push(client.onChanged(() => refresh()));
    }
    return client;
  }
  function stop() {
    for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } }
    if (link) { try { link.dispose(); } catch (_) { /* gone */ } }
    link = null; client = null; list = null; host = { state: 'loading', reason: '' };
  }

  /* ── Reading the list ── */
  function refresh() {
    if (closed || !on()) return Promise.resolve();
    if (reading) { again = true; return reading; }
    reading = (async () => {
      const r = await ask().list();
      if (r && Array.isArray(r.tasks)) { list = r; host = { state: 'ok', reason: '' }; }
      else if (r && r.gone) host = { state: stopped() ? 'stopped' : 'gone', reason: '' };
      else if (r && r.unsupported) host = { state: 'unsupported', reason: '' };
      else host = { state: 'failed', reason: (r && r.failed) || 'no answer' };
      const m = paint();
      if (host.state === 'ok') {
        if (await markShown(m)) again = true;
        if (!told) { told = true; await tell(); }
      }
    })().catch((e) => say(`scheduled tasks: ${(e && e.message) || e}`)).finally(() => {
      reading = null;
      if (again) { again = false; refresh(); }
    });
    return reading;
  }
  /* The unseen runs of the open tasks, once the view shows them; whether it marked any. */
  async function markShown(m) {
    if (!view.visible()) return false;
    let any = false;
    for (const g of m.groups) {
      for (const r of g.rows) {
        if (!r.open) continue;
        const ids = r.runs.filter((x) => x.unseen && x.runId && !marked.has(x.runId)).map((x) => x.runId);
        if (!ids.length) continue;
        for (const id of ids) marked.add(id);
        await ask().markSeen(r.id, ids);
        any = true;
      }
    }
    return any;
  }
  /* The summary of what ran while nobody looked, once in this window, for what no window has told yet. The list goes on
     being read while the notification waits for the user. */
  async function tell() {
    const s = summary.summaryOf(list, summary.toldOf(memo));
    if (!s) return;
    await summary.remember(memo, s.keys);
    Promise.resolve(noticeTime.info(vscode, summary.textOf(s), SHOW)).then((pick) => {
      if (pick !== SHOW || closed) return undefined;
      for (const id of s.ids) open.add(id);
      return showView();
    }).catch((e) => say(`scheduled tasks: ${(e && e.message) || e}`));
  }

  const showView = () => Promise.resolve(vscode.commands.executeCommand(`${viewPart.VIEW}.focus`)).catch(() => {}).then(() => refresh());

  /* ── What the page asks ── */
  async function act(msg) {
    if (!msg || typeof msg !== 'object' || closed) return;
    if (msg.type === 'toggle' && typeof msg.id === 'string') {
      if (open.has(msg.id)) open.delete(msg.id); else open.add(msg.id);
      if (await markShown(paint())) await refresh();
      return;
    }
    if (msg.type === 'open' && typeof msg.id === 'string') {
      const item = itemOf(msg.id);
      const t = item ? titleOf(item.task.target) : null;
      if (t && t.sourceId && t.sessionId) await Promise.resolve(vscode.commands.executeCommand('agentTower.openConversation', { sourceId: t.sourceId, sessionId: t.sessionId, title: t.title })).catch(() => {});
      return;
    }
    if (msg.type !== 'act') return;
    const a = msg.act, item = itemOf(msg.id);
    if (a === 'new') { newTask(); return; }
    if (a === 'pauseAll') { await pauseAll(); return; }
    if (a === 'retry') { await ask().running(); await refresh(); return; }
    if (a === 'openBackground') { await Promise.resolve(vscode.commands.executeCommand('workbench.action.openSettings', 'agentTower.chat.runInBackground')).catch(() => {}); return; }
    if (a === 'restartHost') { await Promise.resolve(vscode.commands.executeCommand('agentTower.chat.restartBackgroundHost')).catch(() => {}); await refresh(); return; }
    if (!item || !trusted()) return;
    const name = String(item.task.name || 'Untitled task');
    let r = null;
    if (a === 'edit') { forms.open(item); return; }
    if (a === 'remove') {
      const yes = 'Delete';
      const pick = await vscode.window.showWarningMessage(`Delete the scheduled task "${name}"?`, { modal: true, detail: 'It stops running. Its conversation stays as it is.' }, yes);
      if (pick !== yes) return;
      r = await ask().remove(item.task.id);
    } else if (a === 'run') r = await ask().runNow(item.task.id);
    else if (a === 'pause') r = await ask().pause(item.task.id);
    else if (a === 'resume') r = await ask().resume(item.task.id);
    else return;
    const failed = !r ? 'no answer' : r.refused ? require('./words').reasonText(r.refused) : r.gone ? 'the background host is not running'
      : r.unsupported ? 'the background host runs an earlier build of Agent Tower' : r.failed || '';
    if (failed) noticeTime.warning(vscode, `"${name}" was not ${{ remove: 'deleted', run: 'run', pause: 'paused', resume: 'resumed' }[a]}: ${failed}.`);
    await refresh();
  }

  /* ── Commands ── */
  const offNotice = () => noticeTime.info(vscode, `Scheduled tasks are off. Turn on ${SETTING} to use them.`);
  function newTask() {
    if (!on()) return offNotice();
    if (!trusted()) return noticeTime.info(vscode, 'Trust this workspace to make a scheduled task.');
    forms.open(null);
    return undefined;
  }
  async function pauseAll() {
    if (!on()) return offNotice();
    if (!trusted()) return noticeTime.info(vscode, 'Trust this workspace to pause the scheduled tasks.');
    const r = await ask().pauseAll();
    if (r && Number.isInteger(r.paused)) noticeTime.info(vscode, r.paused ? `Paused ${r.paused} scheduled task${r.paused === 1 ? '' : 's'}.` : 'No scheduled task was active.');
    else noticeTime.warning(vscode, `The scheduled tasks were not paused: ${r && r.gone ? 'the background host is not running' : r && r.unsupported ? 'the background host runs an earlier build of Agent Tower' : (r && r.failed) || 'no answer'}.`);
    await refresh();
    return r;
  }
  const show = () => (on() ? showView() : offNotice());

  /* ── The chat pages ── */
  const pageOf = (key) => pagePart.pageOf(on() ? list : null, key, { on: on(), now: now(), machine, trusted: trusted(), background: background(), host, titleOf,
    readerZone: readerZone() });
  const ANSWERED = Object.freeze({ approve: 'approved', reject: 'rejected' });
  async function pageAct(id, action, revision) {
    if (closed || !on() || typeof id !== 'string' || !itemOf(id)) return false;
    const name = String(itemOf(id).task.name || 'Untitled task');
    if (Object.prototype.hasOwnProperty.call(ANSWERED, action)) {
      if (!Number.isInteger(revision)) return false;
      if (!trusted()) { noticeTime.info(vscode, 'Trust this workspace to approve or reject a scheduled task.'); return false; }
      const r = await ask()[action](id, revision);
      const done = !!r && !!r.state && typeof r.state === 'object';
      if (!done) {
        const why = !r ? 'no answer' : Number.isInteger(r.conflict) ? 'it changed after its card was drawn; look at its card again'
          : r.refused ? require('./words').reasonText(r.refused) : r.gone ? 'the background host is not running'
            : r.unsupported ? 'the background host runs an earlier build of Agent Tower' : r.failed || 'no answer';
        noticeTime.warning(vscode, `"${name}" was not ${ANSWERED[action]}: ${why}.`);
      }
      await refresh();
      return done;
    }
    if (!['run', 'pause', 'resume', 'edit', 'remove'].includes(action) || !trusted()) return false;
    await act({ type: 'act', act: action, id });
    return true;
  }
  /* The form for a new task, the conversation of `key` chosen when the form offers it. */
  function scheduleFor(key) {
    const k = typeof key === 'string' ? key : '';
    const at = k.indexOf(':');
    const engine = at > 0 ? k.slice(0, at) : '', sessionId = at > 0 ? k.slice(at + 1) : '';
    if (!engine || !sessionId) return undefined;
    if (!on()) return offNotice();
    if (!trusted()) return noticeTime.info(vscode, 'Trust this workspace to make a scheduled task.');
    const choice = formPart.choicesOf(allRows(), { folders: folders(), engineOf }).find((c) => c.engine === engine && c.sessionId === sessionId);
    forms.open(null, { target: choice ? choice.key : '' });
    return undefined;
  }
  const page = Object.freeze({
    of: pageOf, act: pageAct, schedule: scheduleFor,
    onDidChange(fn) {
      if (typeof fn !== 'function') return { dispose() {} };
      pageHeard.add(fn);
      return { dispose: () => { pageHeard.delete(fn); } };
    },
  });

  /* ── The setting ── */
  const changes = vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(SETTING)) {
      writeEnabled(true);
      if (on()) { told = false; ask(); refresh(); tellPages(); } else { stop(); forms.dispose(); paint(); }
    } else if (e.affectsConfiguration('agentTower.chat.runInBackground')) { writeEnabled(); paint(); }
  });
  /* While the view is hidden the list is read only until a host has answered once and the summary has been looked at:
     a host that starts after the window (a conversation starts it) is reached then, and the summary still comes. */
  let timer = setInterval(() => { if (view.visible() || host.state !== 'ok' || !told) refresh(); }, Number.isFinite(deps.pollMs) ? deps.pollMs : POLL_MS);
  if (typeof timer.unref === 'function') timer.unref();
  writeEnabled();
  if (on()) { ask(); ask().running().then(() => refresh()); }

  return {
    newTask, show, pauseAll, refresh, act, model, view, forms, page,
    dispose() {
      closed = true;
      pageHeard.clear();
      clearInterval(timer); timer = 0;
      try { changes.dispose(); } catch (_) { /* gone */ }
      stop();
      forms.dispose();
      view.dispose();
    },
  };
}

/* The reader's zone: the one the chat pages last wrote for the work plan's hooks (client-time-zone.json, SPEC), else the
   one this window's pages reported (src/views.js ZONE_KEY). */
function readerZoneOf({ file = path.join(require('../../chat/src/paths').plansDir(), 'client-time-zone.json'), memo = null, key = 'agentTower.timeZone' } = {}) {
  try { const v = JSON.parse(require('fs').readFileSync(file, 'utf8')); if (v && typeof v.timeZone === 'string' && v.timeZone) return v.timeZone; } catch (_) { /* not written yet */ }
  try { const z = memo && memo.get(key, ''); return typeof z === 'string' ? z : ''; } catch (_) { return ''; }
}

module.exports = { create, readerZoneOf, SETTING, POLL_MS };
