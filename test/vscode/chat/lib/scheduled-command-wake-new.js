// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-command-wake-new of test/vscode/chat/run.js: scheduled tasks that run a command and wake a new
 * conversation each time it fails, one ordinary and one temporary, made through the form and run from the Scheduled
 * tasks view, in a window of its own (lib/scheduled-kit.js) with agentTower.temporaryConversations.deleteAfterMinutes
 * 1, on the run's fake backend, whose agent is OpenCode.
 *
 * - The form's Wake ends with Start a new conversation and Start a new temporary conversation under Each time; the
 *   first chosen, the new conversation's fields show under Wake, its folder named Conversation folder, with a line
 *   saying that each wake starts a conversation, and Wake when and Message before the result after them. OpenCode's
 *   new conversations run every tool without asking, so Create has VS Code ask to confirm that the command's output
 *   would reach such agents; Create Anyway makes a task that wakes a new OpenCode conversation in the chosen folder when
 *   its command fails, the task's own folder its command's, needing a build that wakes new conversations, the
 *   confirmation kept.
 * - Its row: "→ New conversation in <folder> — OpenCode, when it fails", not a link.
 * - Run now on a command that exits with 3: the run fails, and its result goes to a conversation started for it, not
 *   the step's own, whose reply ends the turn; no tab opens; the session list lists it under the task's name and the
 *   day. Under the arrow the run says it woke a new conversation, done, with the reply, beside Open Conversation, which
 *   opens it: its page has the message folded to its Scheduled task line, the message first. Run now again starts
 *   another conversation.
 * - The view wide and about 260 pixels wide, and the form: nothing cut off or overlapping; pictures of each.
 * - The temporary one: its Wake chosen so, the line under it says the conversation is deleted a minute after its turn
 *   ends; Run now: the session list does not list the conversation, and the run says it woke a new temporary
 *   conversation and that it is deleted in 1 minute, beside Open Conversation.
 * - Delete of each says what becomes of its conversations, as well as of its runs and logs: the ordinary one's are
 *   archived, which the session list then shows; the temporary one's are deleted.
 */
const { windowFor, storeOf, kit, PANEL, EDITOR, FORM_LOOK, WAKE_NEW_UNASKED } = require('./scheduled-kit');
const sessionList = require('./session-list');
const { linesOnPage, openLast, readOpened } = require('./scheduled-command-wake');

const NAME = 'scheduled-command-wake-new';
const TASK = 'Build watch';
const TEMP = 'Build watch, throwaway';
const NOTE = 'The build check failed. Find the cause.';
const WIN = process.platform === 'win32';
const LINE = WIN ? 'echo build broke& exit /b 3' : 'echo build broke; exit 3';
const FEATURES = ['scheduled-commands', 'scheduled-new-conversations'];
const COUNTING = /^Temporary conversation: deleted in 1 minute$/;

/* In the form's page: the choices under Wake's Each time, and the new conversation's fields as shown now. */
function newFieldsOf() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && n.getClientRects().length > 0;
  const v = (id) => (document.getElementById(id) || {}).value;
  const each = [...document.querySelectorAll('#wake optgroup')].filter((g) => g.label === 'Each time').map((g) => [...g.querySelectorAll('option')].map((o) => [o.value, o.textContent]))[0] || [];
  /* A label's words as shown: the folder's has the word of each type, one of them hidden. */
  const seen = (n) => (n ? n.innerText.replace(/\s+/g, ' ').trim() : '');
  const order = [...document.querySelectorAll('.field')].filter(shown).map((x) => seen(x.querySelector('label, .label')));
  return { each, form: document.getElementById('form').dataset, folder: v('folder'), engine: v('engine'), model: v('model'), mode: v('mode'),
    shown: ['folder', 'engine', 'model', 'effort', 'mode'].every((id) => shown(document.getElementById(id))), order,
    hints: [...document.querySelectorAll('.field.p-command .hint')].filter(shown).map(text) };
}
/* In the view's page: each run of task `id`, its words on its temporary conversation and whether it has Open Conversation. */
function runsOf(id) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  return [...document.querySelectorAll(`li.task[data-task="${id}"] .runs li.run`)].map((x) => ({ what: text(x.querySelector('.what')), temp: text(x.querySelector('.temp')),
    open: !!x.querySelector('a.open-run'), run: (x.querySelector('a.open-run') || { dataset: {} }).dataset.run || '' }));
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const prof = windowFor(T, 'sched-cmd-new', { settings: { 'agentTower.chat.scheduledNewConversations': undefined, 'agentTower.temporaryConversations.deleteAfterMinutes': 1 } });
  const store = storeOf(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    if (!check(!!await k.hostReady(), `${NAME}: the view reads the list from the background process`)) return;
    const folder = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    if (!check(!!folder, `${NAME}: the window has a folder`, folder)) return;
    const c = await k.conversation();
    if (!c) return;
    const sw = await until(() => { const e = store.enabled(); return e && e.newConversations === true && e.commands === true ? e : null; }, 15000);
    check(!!sw, `${NAME}: the window tells the host that tasks may run a command and start a new conversation`, store.enabled());

    // W1. The form.
    await k.exec('agentTower.newScheduledTask');
    let form = await k.form('New Scheduled Task');
    if (!check(!!form, `${NAME}: New Scheduled Task opens its form`, await k.tabs())) return;
    await k.fill(form, { kind: 'command' });
    const before = await until(async () => { const r = await form.evaluate(newFieldsOf).catch(() => null); return r && r.form.kind === 'command' ? r : null; }, 10000);
    check(!!before && JSON.stringify(before.each) === JSON.stringify([['new', 'Start a new conversation'], ['new-temp', 'Start a new temporary conversation']]) && !before.shown,
      `${NAME}: Wake ends with Start a new conversation and Start a new temporary conversation under Each time, and with none chosen the new conversation's fields do not show`, before);
    await k.fill(form, { name: TASK, line: LINE, cwd: folder, wake: 'new', engine: 'opencode', note: NOTE, preset: 'daily', time: '06:00', tz: 'UTC', whenClosed: false });
    const fields = await until(async () => { const r = await form.evaluate(newFieldsOf).catch(() => null); return r && r.shown ? r : null; }, 10000);
    const at = (x) => (fields ? fields.order.indexOf(x) : -1);
    check(!!fields && fields.form.target === 'new' && fields.form.wake === 'new' && fields.folder === folder && fields.engine === 'opencode' && !fields.model && !fields.mode
      && at('Wake') >= 0 && at('Wake') < at('Conversation folder') && at('Conversation folder') < at('Agent') && at('Mode') < at('Wake when') && at('Wake when') < at('Message before the result')
      && fields.hints.some((h) => h.startsWith('Each time its result wakes one, it starts a conversation and sends it the message and the result')),
    `${NAME}: chosen, the new conversation's folder, agent, model, effort and mode show under Wake, the folder named Conversation folder, before Wake when and the message, with a line saying each wake starts a conversation`, fields);
    /* Wake's field at the top, its label in sight, for the picture. */
    await form.evaluate(() => { const x = document.getElementById('wake'); if (x) x.closest('.field').scrollIntoView({ block: 'start' }); }).catch(() => {});
    await sleep(200);
    const formRough = await k.look(form, FORM_LOOK);
    check(formRough.length === 0, `${NAME}: nothing of the form is cut off, overlaps or reaches past its edge`, formRough);
    await shot('scheduled-command-wake-new-00-form', { on: w.page, features: FEATURES, part: EDITOR,
      expect: 'The New Scheduled Task form in an editor tab, scrolled to Wake: Wake set to "Start a new conversation", a grey line under it saying each time its result wakes one it starts a '
        + 'conversation and sends it the message and the result, the latest 20 kept; then "Conversation folder" with this window\'s folder, Agent "OpenCode", empty Model, Effort and Mode saying '
        + `"The agent's default", Wake when "It fails", and "Message before the result" holding "${NOTE}". Nothing cut off or overlapping.` });
    const saved = await k.saveWake(form, 'New Scheduled Task');
    check(!!saved.asked && WAKE_NEW_UNASKED.message.test(saved.asked.message) && saved.asked.message.startsWith(`"${TASK}"`) && WAKE_NEW_UNASKED.detail.test(saved.asked.detail),
      `${NAME}: OpenCode's new conversations run every tool without asking, so Create has VS Code ask to confirm that the command's output would reach them`, saved.asked);
    const task = saved.closed ? await until(() => store.named(TASK), 15000) : null;
    check(!!task && task.kind === 'command' && task.target && task.target.kind === 'new' && task.target.engine === 'opencode' && task.target.cwd === folder && task.target.temporary !== true
      && task.command.cwd === folder && task.wake && task.wake.when === 'failure' && task.prompt === NOTE && JSON.stringify(task.needs) === '["wake-new"]'
      && task.permission && task.permission.unasked === true,
    `${NAME}: Create Anyway makes a task that wakes a new OpenCode conversation in the folder when its command fails, after the message, the confirmation kept`, task || await k.readForm(form));
    if (!task) return;

    // W2. Its row.
    let f = await k.view();
    const listed = f ? await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && !!x.target; }, 30000) : null;
    const row0 = listed ? k.row(listed, task.id) : null;
    const base = require('path').basename(folder);
    check(!!row0 && row0.cmd === LINE && !row0.link && row0.target === `New conversation in ${base} — OpenCode` && row0.wakes === `→New conversation in ${base} — OpenCode, when it fails`,
      `${NAME}: the row names the folder and agent of the new conversation it wakes, not as a link, and when`, row0);

    // W3. Run now.
    const tabsBefore = await k.tabs();
    await k.act(f, task.id, 'run');
    const ran = await until(() => { const r = store.runs(task.id).find((x) => x.outcome && x.outcome !== 'dispatched'); return r && r.wake && r.wake.state === 'sent' && r.wake.outcome ? r : null; }, 120000, 500);
    const key = String((ran && ran.conversationKey) || '');
    const id = key.startsWith('opencode:') ? key.slice('opencode:'.length) : '';
    check(!!ran && ran.outcome === 'failed' && ran.reason === 'exit: code 3' && ran.wake.outcome === 'done' && ran.wake.payload.target === `new:opencode:${folder}` && !!id && id !== c.id,
      `${NAME}: the run fails, and its result goes to a conversation started for it, not the step's own, whose turn ends done`, ran || store.runs(task.id));
    check((await k.tabs()).length === tabsBefore.length, `${NAME}: no tab opens for it`, { before: tabsBefore, now: await k.tabs() });
    const h = sessionList.create({ page: w.page, call: w.call, until, sleep });
    const there = id && (await h.show()) ? await h.wait((rs) => rs.some((r) => r.id === id && String(r.title || '').startsWith(`${TASK} `)), 30000) : null;
    check(!!there, `${NAME}: the session list lists it, under the task's name and the day`, there || (h.sl ? await h.rows().catch(() => null) : null));

    // W4. The run, the view wide and narrow.
    f = (await k.view()) || f;
    await k.toggle(f, task.id);
    const shown = await k.until(f, (r) => { const x = k.row(r, task.id); return !!x && x.open && x.runs.length === 1 && !!x.runs[0].wake; }, 15000);
    const r1 = shown ? k.row(shown, task.id).runs[0] : null;
    const opens = await f.evaluate(runsOf, task.id).catch(() => []);
    check(!!r1 && r1.what === 'Failed: exit code 3' && r1.wake === 'Woke a new conversation: done — OK.' && r1.wakeTone === 'ok' && !!opens[0] && opens[0].open && opens[0].run === ran.runId,
      `${NAME}: the run under the arrow says it failed, and that it woke a new conversation, done, with the reply, beside Open Conversation`, { r1, opens });
    await k.toastsAway();
    await k.away();
    const wide = await k.look(f);
    check(wide.length === 0, `${NAME}: nothing of the row and its run is cut off, overlaps or reaches past its edge`, wide);
    await shot('scheduled-command-wake-new-01-view', { on: w.page, features: FEATURES, part: PANEL,
      expect: `The bottom panel on its Scheduled tasks tab: the task "${TASK}": a terminal icon and its echo line, then "→ New conversation in ${base} — OpenCode" in plain text and ", when it fails"; `
        + '"Failed: exit code 3" in red; its arrow open on one run: its time, "Failed: exit code 3", how long it ran, an "Open Conversation" link, "build broke" in a fixed font, Open Log, '
        + 'and a green line "Woke a new conversation: done — OK.". Nothing cut off or overlapping.' });
    const narrowAt = await k.panelWidth(260);
    await k.toastsAway();
    await k.away();
    const narrow = narrowAt ? (await k.look(f)).filter((x) => !x.startsWith('li.task .name ')) : ['the panel could not be made narrow'];
    check(narrow.length === 0, `${NAME}: in a view about 260 pixels wide (${narrowAt}) nothing but a long name is cut off, overlaps or reaches past its edge`, narrow);
    await shot('scheduled-command-wake-new-02-narrow', { on: w.page, features: FEATURES, part: PANEL,
      expect: 'The Scheduled tasks view about 260 pixels wide: the command task, its command cut short with an ellipsis, "New conversation in …" cut short where it does not fit and ", when it fails" '
        + 'whole after it, the result and the open run wrapped inside the view, the green "Woke a new conversation: done — OK." line wrapped. Nothing reaches past the edge or overlaps.' });
    await k.panelBottom();

    // W5. Open Conversation, and its page.
    f = (await k.view()) || f;
    await f.click(`a.open-run[data-run="${ran.runId}"]`).catch(() => f.evaluate((runId) => { const a = document.querySelector(`a.open-run[data-run="${runId}"]`); if (a) a.click(); }, ran.runId));
    const pageOf = async () => {
      for (const fr of w.page.frames()) {
        try { if (await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return fr; } catch (_) { /* not ready, or gone */ }
      }
      return null;
    };
    const page = id ? await until(pageOf, 30000) : null;
    check(!!page, `${NAME}: Open Conversation opens the conversation its wake started`, await k.tabs());
    const label = `Scheduled task "${TASK}"`;
    const lines = page ? await until(async () => { const l = await page.evaluate(linesOnPage).catch(() => null); return l && l.some((x) => x.label === label) ? l : null; }, 30000) : null;
    const line = lines ? lines.find((x) => x.label === label) : null;
    check(!!line && line.preview.startsWith(NOTE), `${NAME}: its page has the message folded to its Scheduled task line, the message first`, lines);
    if (page) await page.evaluate(openLast, label).catch(() => null);
    const opened = page ? await until(async () => { const r = await page.evaluate(readOpened, label).catch(() => null); return r && r.open ? r : null; }, 10000) : null;
    check(!!opened && /Its command ran at .+ and failed: exit code 3/.test(opened.text) && opened.text.includes('build broke'), `${NAME}: opened, it says how the command ended, and its output`, opened);
    await shot('scheduled-command-wake-new-03-message', { on: w.page, features: FEATURES, part: EDITOR,
      expect: `An OpenCode chat tab titled "${TASK} <the day>": its first message folded to a line "${label}" opened, showing "${NOTE}", then "Its command ran at <a time> and failed: exit code 3, `
        + 'after <n> s.", the command in a code block, the folder, the full output\'s path and "build broke" in a code block; the reply "OK." after it. Nothing cut off or overlapping.' });

    // W6. Run now again.
    f = (await k.view()) || f;
    await k.act(f, task.id, 'run');
    const again = await until(() => { const r = store.runs(task.id).filter((x) => x.outcome && x.outcome !== 'dispatched'); return r.length >= 2 && r[r.length - 1].wake && r[r.length - 1].wake.state === 'sent' ? r[r.length - 1] : null; }, 120000, 500);
    check(!!again && !!again.conversationKey && again.conversationKey !== key && JSON.stringify((store.state(task.id) || {}).wakeStarted) === JSON.stringify([key, again.conversationKey]),
      `${NAME}: run again, its result goes to another conversation started for it`, again || store.runs(task.id));

    // W7. The temporary one.
    await k.exec('agentTower.newScheduledTask');
    form = await k.form('New Scheduled Task');
    if (!check(!!form, `${NAME}: New Scheduled Task opens its form again`, await k.tabs())) return;
    await k.fill(form, { kind: 'command' });
    await k.fill(form, { name: TEMP, line: LINE, cwd: folder, wake: 'new-temp', engine: 'opencode', note: NOTE, preset: 'daily', time: '06:00', tz: 'UTC', whenClosed: false });
    const tf = await until(async () => { const r = await form.evaluate(newFieldsOf).catch(() => null); return r && r.shown ? r : null; }, 10000);
    check(!!tf && tf.form.temp === 'true' && tf.hints.some((x) => /^Each time its result wakes one, it starts a temporary conversation .* deleted 1 minute after its turn ends, unless you open it from the run\.$/.test(x)),
      `${NAME}: with the temporary choice the line under Wake says its conversation is deleted a minute after its turn ends`, tf);
    const tsaved = await k.saveWake(form, 'New Scheduled Task');
    const temp = tsaved.closed ? await until(() => store.named(TEMP), 15000) : null;
    check(!!tsaved.asked && !!temp && temp.target.kind === 'new' && temp.target.temporary === true && JSON.stringify(temp.needs) === '["wake-new"]',
      `${NAME}: confirmed, it makes a task whose new conversations are temporary`, temp || tsaved);
    if (!temp) return;
    f = (await k.view()) || f;
    await k.until(f, (r) => !!k.row(r, temp.id), 30000);
    await k.act(f, temp.id, 'run');
    const tran = await until(() => { const r = store.runs(temp.id).find((x) => x.outcome && x.outcome !== 'dispatched'); return r && r.wake && r.wake.state === 'sent' && r.wake.outcome ? r : null; }, 120000, 500);
    const tid = String((tran && tran.conversationKey) || '').split(':').slice(1).join(':');
    check(!!tran && tran.wake.outcome === 'done' && !!tid, `${NAME}: its run's result goes to a temporary conversation started for it`, tran || store.runs(temp.id));
    if (await h.show()) {
      await sleep(4000);
      const rows = await h.rows().catch(() => []);
      check(!(rows || []).some((x) => x.id === tid), `${NAME}: the session list does not list it`, rows);
    }
    f = (await k.view()) || f;
    await k.toggle(f, temp.id);
    const counting = await until(async () => { const l = await f.evaluate(runsOf, temp.id).catch(() => []); return l[0] && COUNTING.test(l[0].temp) && l[0].open ? l : null; }, 30000, 1000);
    const tr = k.row(await k.read(f), temp.id);
    const tw = tr && tr.runs[0] ? tr.runs[0].wake : '';
    check(!!counting && tw === 'Woke a new temporary conversation: done — OK.', `${NAME}: the run says it woke a new temporary conversation, deleted in 1 minute, beside Open Conversation`,
      { counting, tw, runs: await f.evaluate(runsOf, temp.id).catch(() => []) });

    // W8. Delete.
    await k.act(f, temp.id, 'remove');
    const askedT = await until(() => k.dialog(), 10000);
    check(!!askedT && /^It stops running\. Its runs and their logs are deleted\. Its temporary conversations are deleted now/.test(askedT.detail),
      `${NAME}: Delete of the temporary one says its runs and logs go, and its temporary conversations are deleted`, askedT);
    if (askedT) await k.pressDialog('Delete');
    await until(() => (!store.task(temp.id) ? true : null), 15000);
    f = (await k.view()) || f;
    await k.act(f, task.id, 'remove');
    const asked = await until(() => k.dialog(), 10000);
    check(!!asked && /^It stops running\. Its runs and their logs are deleted\. Each conversation it started is archived once nothing is running in it\./.test(asked.detail),
      `${NAME}: Delete of the other says its runs and logs go, and each conversation it started is archived`, asked);
    if (asked) await k.pressDialog('Delete');
    const gone = await until(() => (!store.task(task.id) ? true : null), 15000);
    check(!!gone, `${NAME}: confirmed, the task goes`, store.task(task.id));
    const archived = id && (await h.show()) ? await h.wait((rows) => !!h.find(rows, id, 'archived'), 90000) : null;
    check(!!archived, `${NAME}: and the conversations it started move to Archived in the session list`, archived || (h.sl ? await h.rows().catch(() => null) : null));
    await c.close();
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
