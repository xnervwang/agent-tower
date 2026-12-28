// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-antigravity of test/vscode/chat/run.js: scheduled tasks of Antigravity conversations, in a window of
 * its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks and agentTower.chat.scheduledNewConversations on,
 * Antigravity on the stand-in agy (test/fake-agy.js, lib/agy.js) as the window's only channel. The stand-in writes each
 * line it reads to a file of the run's root (FAKE_AGY_LOG) and keeps its conversations in another (FAKE_AGY_STATE); a
 * prompt whose first word names no kind of turn, as a scheduled task's does with its first line, is answered with the
 * mode the conversation runs in (FAKE_AGY_TURN=mode).
 *
 * - An Antigravity conversation with a turn of its own is listed in the session list, not archived, under the title agy
 *   gives it once that turn ends (the step waits for it: the list shows another before, and the form follows the list's renames), and
 *   New Scheduled Task's list of conversations offers it by that title, under this window's folder (an option names
 *   its agent only where the row it comes from carries one, which the session list's do not). Chosen, Run while VS
 *   Code is closed is off and greyed,
 *   with why under it: the conversation host cannot continue an Antigravity conversation with no window
 *   (src/engines/registry.js resumesWithoutWindow). Create makes the task, kept as running only while VS Code is
 *   open, with the permission mode the conversation was in as it was made (src/schedules/permission.js, Antigravity's
 *   mode option and whether agy starts with --dangerously-skip-permissions: mode=default skip=0).
 * - Run now: agy reads one prompt more, whose first line is the scheduled task's line (chat/src/timer-line.js
 *   TIMER_LINE) with the task's name, and the rest the task's prompt. The run's record ends done, with agy's reply as its
 *   summary, naming the conversation. On the conversation's page the message is folded to its `Scheduled task
 *   "<its name>"` line, whose hover names the task, and the reply follows it.
 * - The conversation's mode set wider (Accept edits, from the page's mode menu, which agy is sent at once): Run now sends
 *   nothing; the run is skipped, permission-widened, and the task paused for it (src/agent-host/schedule-dispatch.js
 *   permissionWhy, src/schedules/scheduler.js PAUSE_AT_ONCE), which its row says. Resume takes the mode the conversation
 *   is in now as the task's (src/agent-host/schedules.js resumed), and Run now then runs it in that mode.
 * - A task the conversation's agent made, which the step puts in the host's files with agy's Default mode kept: the card
 *   over the message box names that mode as the page's mode menu does, by agy's own name for it ("Default").
 * - New Scheduled Task's Start a new conversation offers Antigravity among its agents, and chosen, Run while VS Code is
 *   closed is off and greyed, with why: the host cannot start an Antigravity conversation with no window
 *   (startsWithoutWindow). Create makes a task that starts a new Antigravity conversation in this window's folder, kept as
 *   running only while VS Code is open; Run now starts one, no tab opening for it, and sends it the prompt.
 * - Pictures of the form and of the conversation's page after the run, neither with words cut off, overlapping or
 *   reaching past its edge (problems()).
 */
const path = require('path');
const { windowFor, storeOf, kit, EDITOR, FORM_LOOK, ROOT } = require('./scheduled-kit');
const agy = require('./agy');
const sessionList = require('./session-list');
const { linesOnPage } = require('./scheduled-run');

const NAME = 'scheduled-antigravity';
const TASK = 'Agy check';
const NEW_TASK = 'Agy fresh look';
const PROMPT = 'Look at the build.';
const FIRST = 'text Ready for a scheduled task.';
/* The title the stand-in gives the conversation once its first turn ends: the first 60 characters of that prompt
   (test/fake-agy.js turn()). The session list shows another until the title reaches it, and the form renames its
   options to the list's titles as they change, so the step reads the title only once the list shows this one. */
const AGY_TITLE = FIRST.slice(0, 60);
const CLOSED = 'Antigravity cannot continue a conversation while no VS Code window is open, so this task runs only while VS Code is open.';
const CLOSED_NEW = 'Antigravity cannot start a conversation while no VS Code window is open, so this task runs only while VS Code is open.';
/* What looks rough in the conversation's page, around the folded line (problems()). */
const PAGE_LOOK = Object.freeze({ cut: ['.line-label'], inside: ['#log .line-head'], apart: ['#log .line-head'] });

/* A number for the stand-in's first conversation, apart from any other stand-in's of the run (lib/agy.js firstId). */
const firstId = () => String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 1);

/* In the form's page: Run while VS Code is closed, and what is said under it. */
function closedBox() {
  const b = document.querySelector('input[name=whenClosed]');
  const why = document.getElementById('closed-why');
  return b ? { checked: b.checked, disabled: b.disabled, why: why && !why.hidden ? why.textContent.trim() : '' } : null;
}

/* A task the conversation's agent made, waiting for approval, which the step puts in the host's files. */
const ASKED = 'b4b4b4b4b4b4';

/* In a chat page: what the card over the message box of a task waiting for approval says for its permission mode, or
   null while there is no such card. */
function cardMode() {
  const card = document.querySelector('#dock > .task-ask-wrap');
  if (!card) return null;
  const f = [...card.querySelectorAll('.task-ask-fact')].find((x) => (x.querySelector('.task-ask-key') || {}).textContent === 'Permission mode');
  return f ? f.querySelector('.task-ask-val').textContent : '';
}

/* In a chat page: whether `reply` comes after the folded line `label` in the log's words. */
function after([label, reply]) {
  const log = document.getElementById('log');
  const text = log ? log.innerText : '';
  const i = text.indexOf(label);
  return i >= 0 && text.indexOf(reply, i + label.length) > 0;
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep, root } = T;
  const { TIMER_LINE } = require(path.join(ROOT, 'chat', 'src', 'timer-line.js'));
  const log = path.join(root, `${NAME}-agy.jsonl`);
  /* Its conversations dated by the clock, as agy's are: one dated as the stand-in dates them otherwise, a year back, is
     archived by the session list's first pass after its turn, and an archived conversation is not offered by the form. */
  const channels = [{ name: 'Stand-in agy', program: process.execPath, args: [agy.FAKE_AGY],
    env: { FAKE_AGY_LOG: log, FAKE_AGY_STATE: path.join(root, `${NAME}-agy-state.json`), FAKE_AGY_TURN: 'mode', FAKE_AGY_FIRST: firstId(), FAKE_AGY_CLOCK: '1' } }];
  const prof = windowFor(T, 'sched-agy', { settings: { 'agentTower.chat.scheduledNewConversations': true, [agy.SETTING]: channels } });
  const store = storeOf(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const a = agy.kit({ page: w.page, call: w.call, until });
    const front = (id) => w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
      if (!t) return false; await vscode.commands.executeCommand("vscode.openWith", t.input.uri, t.input.viewType, { viewColumn: t.group.viewColumn, preserveFocus: false }); return true;`, id).catch(() => false);
    const folder = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');

    // G1. An Antigravity conversation, offered by the form.
    const o = await a.open();
    if (!check(!!o.f, `${NAME}: New Antigravity Conversation opens a page on the stand-in agy`, o.id)) return;
    const c = o;
    await a.send(c.f, FIRST);
    const answered = await until(() => a.answered(FIRST), 30000);
    if (!check(!!answered, `${NAME}: the conversation has a turn of its own, which agy answers`, agy.prompts(log))) return;
    const h = sessionList.create({ page: w.page, call: w.call, until, sleep });
    const rows = (await h.show()) ? await h.wait((rs) => rs.some((r) => r.id === c.id && r.source === 'antigravity' && r.title.trim() === AGY_TITLE && r.section !== 'archived'), 30000) : null;
    const row = rows ? rows.find((r) => r.id === c.id) : null;
    if (!check(!!row, `${NAME}: the session list lists the conversation, with the title agy gave it, not archived`, rows || (h.sl ? await h.rows().catch(() => null) : null))) return;
    const title = row.title.trim();
    await front(c.id);

    await k.exec('agentTower.newScheduledTask');
    const f = await k.form('New Scheduled Task');
    if (!check(!!f, `${NAME}: New Scheduled Task opens its form`, await k.tabs())) return;
    const was = await k.readForm(f);
    const offered = was ? was.groups.find((g) => g.options.includes(title)) : null;
    check(!!offered && offered.label === `${path.basename(folder)} (this window)`,
      `${NAME}: the form's list of conversations offers the Antigravity conversation by its title, under this window's folder`, { title, groups: was && was.groups });
    await k.fill(f, { name: TASK, target: c.id, prompt: PROMPT, preset: 'daily', time: '06:00', tz: 'UTC' });
    const box = await f.evaluate(closedBox).catch(() => null);
    check(!!box && !box.checked && box.disabled && box.why === CLOSED,
      `${NAME}: with it chosen, Run while VS Code is closed is off and greyed, with why: the host cannot continue an Antigravity conversation with no window`, box);
    const rough = await k.look(f, FORM_LOOK);
    check(rough.length === 0, `${NAME}: nothing of the form is cut off, overlaps or reaches past its edge`, rough);
    const inSight = await f.evaluate(() => {
      document.querySelector('form#form > h1').scrollIntoView({ block: 'start' });
      const inView = (id) => { const e = document.getElementById(id); if (!e) return false; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; };
      return ['name', 'target', 'prompt'].filter((id) => !inView(id));
    }).catch((e) => [`the form could not be read: ${e.message}`]);
    check(inSight.length === 0, `${NAME}: the form is back at its top, with the name, the conversation and the prompt in sight`, inSight);
    await k.toastsAway();
    await k.away();
    await shot('scheduled-antigravity-00-form', { on: w.page, features: ['scheduled-tasks', 'scheduled-antigravity'], part: EDITOR,
      expect: `The editor area: on the left the Antigravity conversation, your message "${FIRST}" and its reply; on the right the New Scheduled Task tab: Name "${TASK}"; `
        + `Conversation set to "${title}"; Prompt "${PROMPT}"; When "Every day" at 06:00, time zone UTC; "Run while VS Code is closed" unticked and greyed, with `
        + '"Antigravity cannot continue a conversation while no VS Code window is open, so this task runs only while VS Code is open." under it; the next three runs. Nothing cut off or overlapping.' });
    const closed = await k.save(f, 'New Scheduled Task');
    const task = closed ? await until(() => store.named(TASK), 15000) : null;
    check(!!task && task.target.kind === 'conversation' && task.target.engine === 'antigravity' && task.target.key === `antigravity:${c.id}` && task.whenClosed === false,
      `${NAME}: Create makes the task for the Antigravity conversation, kept as running only while VS Code is open`, task || (closed ? null : await k.readForm(f)));
    if (!task) return;

    // G2. The permission mode kept, and Run now.
    check((task.permission || {}).recorded === 'mode=default skip=0',
      `${NAME}: the task keeps the permission mode the conversation is in as it is made: agy's Default mode, agy started without --dangerously-skip-permissions`, task.permission);
    const before = agy.prompts(log).length;
    let v = await k.view();
    const listed = v ? await k.until(v, (r) => !!k.row(r, task.id), 30000) : null;
    if (!check(!!listed, `${NAME}: the view lists the task`, listed || (v ? await k.read(v) : null))) return;
    await k.act(v, task.id, 'run');
    const ran = await until(() => store.runs(task.id).find((x) => x.outcome !== 'dispatched') || null, 90000, 500);
    const sent = agy.prompts(log).slice(before);
    const line = sent.length === 1 ? TIMER_LINE.exec(sent[0]) : null;
    check(!!line && line[2] === 'Scheduled task' && line[3] === TASK && sent[0].slice(line[0].length) === PROMPT,
      `${NAME}: Run now sends agy one prompt: the scheduled task's first line with its name, then the task's prompt`, sent);
    check(!!ran && ran.outcome === 'done' && ran.summary === 'in mode default' && ran.conversationKey === `antigravity:${c.id}` && ran.dispatchedAt > 0,
      `${NAME}: the run's record ends done, with agy's reply as its summary, naming the conversation`, ran || store.runs(task.id));
    await k.exec('workbench.action.closePanel');
    await front(c.id);
    const pf = await until(() => a.pageOf(c.id), 30000);
    const lines = pf ? await until(async () => {
      const l = await pf.evaluate(linesOnPage).catch(() => null);
      return l && l.some((x) => x.label === `Scheduled task "${TASK}"`) ? l : null;
    }, 30000) : null;
    const folded = lines ? lines.find((x) => x.label === `Scheduled task "${TASK}"`) : null;
    check(!!folded && folded.tip === `Sent by the scheduled task "${TASK}", not by you` && folded.preview.startsWith(PROMPT),
      `${NAME}: on the conversation's page the message is folded to its Scheduled task line, whose hover names the task`, lines);
    const follows = pf ? await until(() => pf.evaluate(after, [`Scheduled task "${TASK}"`, 'in mode default']).catch(() => false), 15000) : null;
    check(!!follows, `${NAME}: and agy's reply follows it`, pf ? await pf.evaluate(() => (document.getElementById('log') || {}).innerText || '').catch(() => null) : null);
    if (pf) {
      const roughPage = await k.look(pf, PAGE_LOOK);
      check(roughPage.length === 0, `${NAME}: nothing of the folded line is cut off, overlaps or reaches past the page's edge`, roughPage);
      await k.toastsAway();
      await k.away();
      await shot('scheduled-antigravity-01-page', { on: w.page, features: ['scheduled-tasks', 'scheduled-antigravity'], part: EDITOR,
        expect: `An Antigravity conversation: your message "${FIRST}" and its reply "you said ${FIRST}"; then the scheduled message folded to one line, `
          + `the words Scheduled task "${TASK}" with "${PROMPT}" after them, not a bubble of yours; and after it agy's reply "in mode default". Nothing cut off or overlapping.` });
    }

    // G3. A wider mode: the run is held back until the user resumes the task.
    if (pf) {
      /* The page's mode menu, as the user changes it: shown, and set to Accept edits. */
      const menu = await pf.evaluate(() => {
        const s = document.getElementById('mode');
        if (!s || !s.getClientRects().length) return null;
        const values = [...s.options].map((x) => x.value);
        s.value = 'accept-edits';
        s.dispatchEvent(new Event('change', { bubbles: true }));
        return values;
      }).catch(() => null);
      check(!!menu && ['default', 'accept-edits', 'auto', 'plan'].every((x) => menu.includes(x)), `${NAME}: the page's mode menu shows agy's modes`, menu);
      const set = await until(() => agy.read(log).find((m) => m.method === 'session/set_config_option' && m.params && m.params.configId === 'mode' && m.params.value === 'accept-edits') || null, 15000);
      check(!!set, `${NAME}: Accept edits chosen in the page's mode menu is sent to agy`, agy.read(log).filter((m) => m.method === 'session/set_config_option'));
      const before2 = agy.prompts(log).length;
      const runs2 = store.runs(task.id).length;
      v = (await k.view()) || v;
      await k.act(v, task.id, 'run');
      const held = await until(() => { const r = store.runs(task.id); return r.length > runs2 && r[r.length - 1].outcome !== 'dispatched' ? r[r.length - 1] : null; }, 60000, 500);
      /* The host writes the run's record before the state it leaves: the state is read once it has been written. */
      const st = (held && await until(() => { const x = store.state(task.id) || {}; return x.lastRun && x.lastRun.runId === held.runId && x.lastRun.outcome !== 'dispatched' ? x : null; }, 15000, 200)) || store.state(task.id) || {};
      check(!!held && held.outcome === 'skipped' && /^permission-widened: it runs in mode=accept-edits skip=0 now, which lets more run without asking than mode=default skip=0/.test(String(held.reason || ''))
        && agy.prompts(log).length === before2 && st.status === 'paused' && /^permission-widened\b/.test(String(st.pausedReason || '')),
      `${NAME}: in the wider mode Run now sends agy nothing: the run is skipped, permission-widened, and the task paused for it`, { held, state: st, prompts: agy.prompts(log).slice(before2) });
      const says = await k.until(v, (r) => { const x = k.row(r, task.id); return !!x && /^Paused: the conversation now runs with wider permissions than when the task was made/.test(x.status) && x.acts.some((b) => b.act === 'resume'); }, 30000);
      check(!!says, `${NAME}: its row says why it is paused, and offers Resume`, says ? k.row(says, task.id) : k.row(await k.read(v), task.id));
      await k.act(v, task.id, 'resume');
      const resumed = await until(() => { const x = store.task(task.id), s = store.state(task.id); return x && s && s.status === 'active' && (x.permission || {}).recorded === 'mode=accept-edits skip=0' ? x : null; }, 30000);
      check(!!resumed, `${NAME}: Resume makes it active again, keeping the mode the conversation is in now`, { task: store.task(task.id), state: store.state(task.id) });
      const runs3 = store.runs(task.id).length;
      const ok = resumed ? await (async () => {
        v = (await k.view()) || v;
        await k.until(v, (r) => { const x = k.row(r, task.id); return !!x && x.acts.some((b) => b.act === 'run'); }, 30000);
        await k.act(v, task.id, 'run');
        return until(() => { const r = store.runs(task.id); return r.length > runs3 && r[r.length - 1].outcome !== 'dispatched' ? r[r.length - 1] : null; }, 90000, 500);
      })() : null;
      check(!!ok && ok.outcome === 'done' && ok.summary === 'in mode accept-edits', `${NAME}: and Run now then runs it, in that mode`, ok || store.runs(task.id));

      // G3b. A task the conversation's agent made: its card names the permission mode it keeps as agy's mode menu does.
      const { machineId, machineLabel } = require(path.join(ROOT, 'src', 'schedules', 'machine.js'));
      const at = Date.now();
      store.put({ id: ASKED, revision: 1, name: 'Agy asked', machine: machineId(), machineLabel: machineLabel(),
        target: { kind: 'conversation', key: `antigravity:${c.id}`, engine: 'antigravity', sessionId: c.id, cwd: folder, title }, prompt: PROMPT,
        schedule: { type: 'cron', cron: '0 7 * * *' }, tz: 'UTC', catchUp: true, whenClosed: false, expiresAt: at + 7 * 86400e3, maxRunMinutes: 120,
        permission: { recorded: 'mode=default skip=0' }, createdBy: { kind: 'model', key: `antigravity:${c.id}` }, approval: { state: 'pending', revision: 1, at: 0 },
        trust: { trusted: true, realPath: folder, at }, createdAt: at, updatedAt: at },
      { status: 'pending', pausedReason: 'approval-needed', nextDueAt: 0, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });
      v = (await k.again()) || v;
      const named = await until(() => pf.evaluate(cardMode).catch(() => null), 45000);
      check(named === 'Default', `${NAME}: the card of a task its agent made names the permission mode it keeps as agy's mode menu names it`, named);
      store.drop(ASKED);
      v = (await k.again()) || v;
    }

    // G4. A new Antigravity conversation each time.
    await k.exec('agentTower.newScheduledTask');
    const nf = await k.form('New Scheduled Task');
    if (!check(!!nf, `${NAME}: New Scheduled Task opens its form again`, await k.tabs())) return;
    await nf.evaluate(() => { const s = document.getElementById('target'); s.value = 'new'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    const agents = await nf.evaluate(() => [...document.getElementById('engine').options].map((x) => ({ value: x.value, text: x.textContent, why: x.dataset.closedWhy || '' }))).catch(() => []);
    const offeredAgy = agents.find((x) => x.value === 'antigravity');
    check(!!offeredAgy && offeredAgy.text === 'Antigravity' && offeredAgy.why === CLOSED_NEW,
      `${NAME}: Start a new conversation offers Antigravity among its agents, carrying why it cannot run while VS Code is closed`, agents);
    await nf.selectOption('#engine', 'antigravity').catch(() => {});
    await k.fill(nf, { name: NEW_TASK, prompt: PROMPT, preset: 'daily', time: '06:00', tz: 'UTC' });
    const nbox = await nf.evaluate(closedBox).catch(() => null);
    check(!!nbox && !nbox.checked && nbox.disabled && nbox.why === CLOSED_NEW,
      `${NAME}: with Antigravity chosen, Run while VS Code is closed is off and greyed, with why: the host cannot start an Antigravity conversation with no window`, nbox);
    const nclosed = await k.save(nf, 'New Scheduled Task');
    const ntask = nclosed ? await until(() => store.named(NEW_TASK), 15000) : null;
    check(!!ntask && ntask.target.kind === 'new' && ntask.target.engine === 'antigravity' && ntask.target.cwd === folder && ntask.whenClosed === false,
      `${NAME}: Create makes a task that starts a new Antigravity conversation in this window's folder, kept as running only while VS Code is open`, ntask || (nclosed ? null : await k.readForm(nf)));
    if (ntask) {
      const tabsBefore = await k.tabs();
      const nbefore = agy.prompts(log).length;
      v = (await k.view()) || v;
      await k.until(v, (r) => !!k.row(r, ntask.id), 30000);
      await k.act(v, ntask.id, 'run');
      const nran = await until(() => store.runs(ntask.id).find((x) => x.outcome !== 'dispatched') || null, 90000, 500);
      const key = (nran && nran.conversationKey) || '';
      const id = key.startsWith('antigravity:') ? key.slice('antigravity:'.length) : '';
      const nsent = agy.prompts(log).slice(nbefore);
      const nline = nsent.length === 1 ? TIMER_LINE.exec(nsent[0]) : null;
      check(!!nran && nran.outcome === 'done' && nran.summary === 'in mode default' && !!id && id !== c.id && !!nline && nline[3] === NEW_TASK && nsent[0].slice(nline[0].length) === PROMPT,
        `${NAME}: Run now starts a new Antigravity conversation and sends it the prompt under the task's line; the run ends done with agy's reply and names it`, { run: nran || store.runs(ntask.id), sent: nsent });
      const tabsAfter = await k.tabs();
      check(tabsAfter.length === tabsBefore.length, `${NAME}: no tab opens for the new conversation`, { tabsBefore, tabsAfter });
    }
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
