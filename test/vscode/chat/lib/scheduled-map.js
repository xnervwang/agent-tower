// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's scheduled tasks on an OpenCode chat page, a step of test/vscode/chat/run.js in a window of its own
 * whose conversations run in the conversation host, which keeps the tasks, with agentTower.chat.scheduledTasks on. The
 * step opens a conversation on the run's fake backend and writes two tasks that send to it into the host's schedules
 * folder: one the user made, approved, every weekday at 09:03 in a time zone other than the reader's, and one a model
 * made, which waits for the user's approval (nothing in this version makes one: a model's tools come later). It turns
 * the setting off and on, which has the window read the list again. Then:
 *
 * - the pill under the message box counts the tasks with what else is scheduled; the Agent map's Scheduled table, which the pill and
 *   the view's Table switch show, has a row for each with its Pause (greyed out for the model's task), and a click on
 *   one shows the map's list beside the tables, whose Scheduled tasks section lists both, each with its number before its
 *   name (the host numbers the two, which carry none as a build before numbers writes them, 1 and 2 in the order they were
 *   made; the table's rows and the card over the message box name them so too), how often it runs ("Weekdays at 09:03 · 3 9 * * 1-5" on a line of its own, the card's hover text
 *   naming the whole cron line and the zone), its next run (in the task's zone and in the reader's for the user's
 *   task), its state, and Run now,
 *   Pause or Resume, Edit and Delete; the model's task cannot run or pause before it is approved; under them is
 *   Schedule a task for this conversation;
 * - Pause in its row of the table pauses the user's task (Paused, Resume in place of Pause, in the row and on its card)
 *   and Resume there makes it active again;
 * - Run now sends its prompt: the message folds to a line naming the task, as a wake-up's prompt folds on an OpenCode
 *   page, whose hover says the task sent it; opened, it shows the prompt, and the line the model reads shows nowhere;
 * - a card over the message box shows the model's task whole, with Approve and Reject; Reject cancels it, and the card
 *   and its row in the map go;
 * - Schedule a task for this conversation closes the map and opens the form with this conversation chosen;
 * - the setting turned off, the section and the pill go.
 */
const MAP_DIALOG = require('./map-dialog');
const fs = require('fs');
const path = require('path');
const oc = require('./opencode-turns');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CORE_ID = 'xnervwang.agent-tower';
const SETTING = 'agentTower.chat.scheduledTasks';
const MINE = 'b1b1b1b1b1b1';
const MODEL = 'b2b2b2b2b2b2';
const ZONE = 'Asia/Tokyo';
const PROMPT = 'Look at the build log.\nSay what broke, if anything did.';

/* In the page: the pill, the map's Scheduled tasks section and the cards over the message box. */
function read() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const dlg = document.querySelector('#background .map-dialog');
  const sec = dlg && dlg.querySelector('.map-sched');
  const rows = sec ? [...sec.querySelectorAll('.map-item')].map((it) => ({
    key: it.dataset.key || '', num: text(it.querySelector('.map-sched-num')), name: text(it.querySelector('.map-name')), lines: [...it.querySelectorAll('.map-meta')].map(text), title: (it.querySelector('.map-card') || {}).title || '',
    freq: text(it.querySelector('.map-sched-freq')),
    /* Whether the frequency's words start inside the card's text column, where the first line's words start (the task's
       number, else its name): a line clips the room left of its parts. */
    freqWhole: (() => { const l = it.querySelector('.map-sched-freq'), p = l && l.querySelector('.map-part'), n = it.querySelector('.map-sched-num') || it.querySelector('.map-name');
      return !!p && !!n && p.getBoundingClientRect().left >= n.getBoundingClientRect().left - 1; })(),
    dot: (it.querySelector('.map-dot') || { className: '' }).className,
    buttons: [...it.querySelectorAll('button.map-act[data-act]')].map((b) => ({ act: b.dataset.act, text: text(b), off: b.classList.contains('off'), title: b.title })),
    /* Its card's and its buttons' boxes, top and bottom, to tell which card a row of buttons is nearer. */
    box: (() => { const c = it.querySelector('.map-card'), a = it.querySelector('.map-acts'); const r = (n) => { const b = n && n.getBoundingClientRect(); return b ? { top: b.top, bottom: b.bottom } : null; }; return { card: r(c), acts: r(a) }; })(),
  })) : [];
  /* The Scheduled table's rows: their buttons, by the task's key. */
  const table = [...document.querySelectorAll('#mapView .mv-tables section[data-table="timers"] tr.mv-row')].map((tr) => ({ name: text(tr.querySelector('td.mv-col-name')),
    buttons: [...tr.querySelectorAll('button.map-act[data-act]')].map((b) => ({ key: b.dataset.key || '', act: b.dataset.act, text: text(b), off: b.classList.contains('off'), title: b.title })) }));
  const card = document.querySelector('#dock > .task-ask-wrap');
  const pill = document.querySelector('#background:not([hidden]) > summary');
  return {
    pill: pill ? text(pill) : '', open: !!dlg, heading: sec ? text(sec.querySelector('.map-head')) : '', rows, table, entry: !!(sec && sec.querySelector('.map-new-task')),
    card: card ? { title: text(card.querySelector('.task-ask-title')), prompt: (card.querySelector('.task-ask-prompt') || {}).textContent || '',
      facts: [...card.querySelectorAll('.task-ask-fact')].map((f) => [text(f.querySelector('.task-ask-key')), text(f.querySelector('.task-ask-val'))]),
      buttons: [...card.querySelectorAll('.task-ask-acts button')].map(text), beforeBox: card.nextElementSibling === document.querySelector('#dock > form') || !!card.closest('#dock'),
      edge: getComputedStyle(card.querySelector('.task-ask')).borderTopColor, mark: getComputedStyle(document.body).getPropertyValue('--at-page-mark').trim() } : null,
  };
}

/* In the page: the rows of the messages the scheduled task sent, and whether the log shows the line the model reads. */
function timerRows() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const rows = [...document.querySelectorAll('#log .msg.user.line-msg[data-line="wake"]')].map((r) => {
    const head = r.querySelector('.line-head');
    /* Its hover text, which the page's tip holds in data-tip while the pointer is on the line (claude-page-tip.js). */
    return { label: text(r.querySelector('.line-label')), preview: text(r.querySelector('.line-preview')), tip: head ? head.title || head.getAttribute('data-tip') || '' : '', open: r.classList.contains('line-open'),
      body: text(r.querySelector('.user-box')), badge: text(r.querySelector('.wake-badge')), fired: r.classList.contains('fired') };
  });
  return { rows, raw: /\[Scheduled task|sent by its schedule/.test(document.getElementById('log').textContent) };
}

/* What the conversation host made of task `id` in folder `tasks`: its state, and how its latest run ended and why, for
   a check that finds nothing sent. */
function ranAs(tasks, id) {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
  let names = [];
  try { names = fs.readdirSync(path.join(tasks, `${id}.runs`)); } catch (_) { names = []; }
  const latest = names.map((n) => /^(\d+)-(\d+)\.json$/.exec(n)).filter(Boolean).sort((a, b) => b[1] - a[1] || b[2] - a[2])[0];
  const s = read(path.join(tasks, `${id}.state.json`));
  const r = latest ? read(path.join(tasks, `${id}.runs`, latest[0])) : null;
  return { state: s ? { status: s.status, pausedReason: s.pausedReason } : null, latest: r ? { outcome: r.outcome, reason: r.reason } : null };
}

/* t: { check, shot, until, sleep, open, home } */
async function run(t) {
  const { check, shot, until, sleep } = t;
  let w = null;
  try {
    w = await t.open();
    const { page, call } = w;
    const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
    const core = (body, arg) => call(`const a = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}).exports.agentTower; ${body}`, arg);
    const c = await oc.open({ page, call, check, until });
    if (!c) return;
    await c.play([], 'Ready.', 'Get ready for a scheduled task.');
    check(!!await c.ended('Ready.'), 'scheduled-map: the conversation has a turn of its own, in the conversation host');
    const key = `opencode:${c.id}`;

    // S1. The two tasks, written where the host keeps them; the setting off and on again has the window read them.
    const tasks = path.join(t.home, '.agent-tower', 'schedules', 'tasks');
    fs.mkdirSync(tasks, { recursive: true, mode: 0o700 });
    const { machineId, machineLabel } = require(path.join(ROOT, 'src', 'schedules', 'machine.js'));
    const { writerStamp, FORMAT } = require(path.join(ROOT, 'src', 'schedules', 'format.js'));
    /* The folder as VS Code gives it, also as the folder the task was made for: on Windows with its drive letter in lower
       case, which the host's real path has in upper case, and takes for the same folder (folder-key.js sameFolder). */
    const cwd = await call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;');
    const task = (id, name, extra) => ({ format: FORMAT, writer: writerStamp(), id, revision: 1, name, machine: machineId(), machineLabel: machineLabel(),
      target: { kind: 'conversation', key, engine: 'opencode', sessionId: c.id, cwd, title: 'Scheduled map' }, prompt: PROMPT,
      schedule: { type: 'cron', cron: '3 9 * * 1-5' }, tz: ZONE, catchUp: true, whenClosed: false, expiresAt: null, permission: { recorded: '' }, maxRunMinutes: 120,
      trust: { trusted: true, realPath: cwd, at: Date.now() }, createdAt: Date.now(), updatedAt: Date.now(), ...extra });
    /* Both keep the permission mode as the form and a model's request keep it, the one the conversation is in as the task
       is made (src/agent-host/schedules.js): OpenCode's conversations run every tool without asking while
       agentTower.chat.opencode.askPermissions is off, as it is by default. One kept with none is a task made while the
       mode could not be read, which a run holds back from a conversation that runs every tool without asking.
       Neither task carries a number, as a build before numbers writes them; the user's was made first, so the host
       numbers it 1 and the model's 2. */
    fs.writeFileSync(path.join(tasks, `${MINE}.json`), JSON.stringify(task(MINE, 'Weekday check', { createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at: Date.now() },
      permission: { recorded: 'unasked' }, createdAt: Date.now() - 1000 })), { mode: 0o600 });
    fs.writeFileSync(path.join(tasks, `${MODEL}.json`), JSON.stringify(task(MODEL, 'Model check', { createdBy: { kind: 'model', key }, approval: { state: 'pending', revision: 1, at: 0 },
      expiresAt: Date.now() + 7 * 86400e3, permission: { recorded: 'unasked' } })), { mode: 0o600 });
    await setting(SETTING, false);
    await sleep(300);
    await setting(SETTING, true);
    const now = async () => c.f.evaluate(read).catch(() => null);
    const when = (ok, ms = 30000) => until(async () => { const r = await now(); return r && ok(r) ? r : null; }, ms, 250);
    const seen = await until(async () => { const p = await core('return a.scheduledTasks.of(arg);', key).catch(() => null); return p && p.tasks && p.tasks.length === 2 ? p : null; }, 60000, 500);
    check(!!seen, 'scheduled-map: the core hands the page both tasks that send to its conversation', seen || await core('return a.scheduledTasks.of(arg);', key).catch((e) => String(e)));
    const numberOf = (id) => { try { return JSON.parse(fs.readFileSync(path.join(tasks, `${id}.json`), 'utf8')).number; } catch (_) { return undefined; } };
    check(numberOf(MINE) === 1 && numberOf(MODEL) === 2 && !!seen && seen.tasks.map((x) => [x.id, x.number]).sort().join() === `${MINE},1,${MODEL},2`,
      'scheduled-map: the host numbers the two tasks in the order they were made, 1 and 2, and the page has the numbers', { files: [numberOf(MINE), numberOf(MODEL)], page: seen && seen.tasks.map((x) => [x.id, x.number]) });

    // S2. The pill, the map's section and the card.
    const pill = await when((r) => /2 scheduled/.test(r.pill));
    check(!!pill, 'scheduled-map: the pill counts the two tasks as scheduled', pill || await now());
    await MAP_DIALOG.table(c.f);
    const tabled = await when((r) => r.table.length === 2);
    /* A row of the table, named by its task's number and name. */
    const tableRow = (r, name) => r && r.table.find((x) => x.name.replace(/^#\d+ /, '') === name);
    const mineRow = tableRow(tabled, 'Weekday check'), modelRow = tableRow(tabled, 'Model check');
    check(!!mineRow && mineRow.buttons.map((b) => [b.act, b.text, b.off]).join() === 'pause,Pause,false' && mineRow.buttons[0].key === `schedule:${MINE}`
      && !!modelRow && modelRow.buttons.length === 1 && modelRow.buttons[0].act === 'pause' && modelRow.buttons[0].off && !!modelRow.buttons[0].title,
      "scheduled-map: the map's Scheduled table has a row for each task with its Pause, greyed out with the reason for the model's task", tabled || await now());
    check(!!mineRow && mineRow.name === '#1 Weekday check' && !!modelRow && modelRow.name === '#2 Model check', "scheduled-map: each row of the table names its task by its number and its name",
      tabled && tabled.table.map((x) => x.name));
    const side = await MAP_DIALOG.pick(c.f, /Weekday check/);
    check(side === 'list', "scheduled-map: a click on the user's task's row in the map's Scheduled table shows the map's list beside the tables", side);
    const listed = await when((r) => r.open && r.rows.length === 2 && r.entry);
    const mine = listed && listed.rows.find((x) => x.key === `schedule:${MINE}`);
    const model = listed && listed.rows.find((x) => x.key === `schedule:${MODEL}`);
    check(!!mine && /^SCHEDULED TASKS ?2$|^Scheduled tasks ?2$/i.test(listed.heading) && /next .* GMT\+9|next .* JST/.test(mine.lines[1]) && /your time /.test(mine.lines[1])
      && mine.dot.includes('dot-timer') && mine.buttons.map((b) => b.text).join() === 'Run now,Pause,Edit,Delete' && mine.buttons.every((b) => !b.off),
    "scheduled-map: the map's Scheduled tasks section lists the user's task with its next run in its zone and in the reader's, and its four buttons", listed || await now());
    check(!!mine && !!model && mine.num === '#1' && model.num === '#2' && mine.title.split('\n')[0] === '#1 Weekday check',
      "scheduled-map: each card shows its task's number before its name, and its hover text starts with both", [mine && [mine.num, mine.name, mine.title.split('\n')[0]], model && [model.num, model.name]]);
    check(!!mine && mine.freq === 'Weekdays at 09:03 · 3 9 * * 1-5' && mine.freqWhole && mine.lines[0] === mine.freq && mine.title.split('\n')[1] === `Cron: 3 9 * * 1-5 · Time zone: ${ZONE}`,
      'scheduled-map: each card says how often its task runs on a line under its name, and its hover text names the whole cron line and the zone', mine || null);
    /* A card's buttons read as its own: the next card is clearly farther under them than they are under their card. */
    const gaps = listed ? listed.rows.slice(0, -1).map((x, i) => { const n = listed.rows[i + 1]; return x.box.card && x.box.acts && n.box.card
      ? { own: x.box.acts.top - x.box.card.bottom, next: n.box.card.top - x.box.acts.bottom } : null; }) : [];
    check(gaps.length === 1 && gaps.every((g) => !!g && g.own >= 0 && g.next >= 2 * g.own && g.next - g.own >= 6),
      "scheduled-map: each card's buttons sit close under it, and the next card clearly farther under them, so that the buttons read as the card's over them", gaps);
    check(!!model && model.lines.some((l) => /Waiting for your approval/.test(l)) && model.buttons.filter((b) => b.off).map((b) => b.act).join() === 'run,pause',
      "scheduled-map: the model's task waits for approval and cannot run or pause yet", model || null);
    await shot('scheduled-map-00-map', { features: ['scheduled-map'], part: oc.EDITOR,
      expect: 'An OpenCode chat tab with the agent map\'s tables in the conversation\'s place, a Scheduled table with a row for each task, "#1 Weekday check" and "#2 Model check", and a framed Pause at each row\'s right end, the "Model check" one greyed out, and beside the tables at the right the map\'s list: after the conversation\'s own row, a SCHEDULED TASKS section with the count 2 and two cards, each with its number in grey between its dot and its name, "#2 Model check" (grey dot, '
        + '"Weekdays at 09:03 · 3 9 * * 1-5", "Waiting for your approval", Run now and Pause greyed out) and "#1 Weekday check" (orange dot, "Weekdays at 09:03 · 3 9 * * 1-5", '
        + '"next Mon ... GMT+9 · your time ...", "not run yet"), each with Run now, Pause, Edit '
        + 'and Delete under it, then a "Schedule a task for this conversation" button. Nothing is cut off, overlaps or wraps inside a word.' });

    // S3. Pause and Resume on the user's task, in its row of the table.
    const inRow = (r, act) => { const x = tableRow(r, 'Weekday check'); return !!x && x.buttons.some((b) => b.act === act && b.key === `schedule:${MINE}`); };
    await c.f.click(`#mapView .mv-tables .map-act[data-act="pause"][data-key="schedule:${MINE}"]`).catch(() => {});
    const paused = await when((r) => { const x = r.rows.find((y) => y.key === `schedule:${MINE}`); return !!x && /Paused/.test(x.lines[1]) && x.buttons.some((b) => b.act === 'resume') && inRow(r, 'resume'); });
    check(!!paused, "scheduled-map: Pause in the task's row pauses it, which offers Resume in the row and on its card", paused || await now());
    await c.f.click(`#mapView .mv-tables .map-act[data-act="resume"][data-key="schedule:${MINE}"]`).catch(() => {});
    const resumed = await when((r) => { const x = r.rows.find((y) => y.key === `schedule:${MINE}`); return !!x && /^next /.test(x.lines[1]) && x.buttons.some((b) => b.act === 'pause') && inRow(r, 'pause'); });
    check(!!resumed, 'scheduled-map: Resume there makes it active again', resumed || await now());

    // S3b. Run now: the task's message, folded to a line naming the task.
    await c.f.evaluate((k) => { const b = document.querySelector(`#background .map-item[data-key="${k}"] button[data-act="run"]`); if (b) b.click(); }, `schedule:${MINE}`);
    /* The list closed and the conversation in place of the view, as a user leaves the map to read the log. */
    await MAP_DIALOG.leave(c.f);
    const sent = await until(async () => { const r = await c.f.evaluate(timerRows).catch(() => null); return r && r.rows.length ? r : null; }, 60000, 250);
    const row = sent && sent.rows[0];
    check(!!row && row.label === 'Scheduled task "Weekday check"' && /^Look at the build log\./.test(row.preview) && row.tip === 'Sent by the scheduled task "Weekday check", not by you'
      && !sent.raw, 'scheduled-map: Run now sends the prompt, folded to a line that names the task, and the line the model reads does not show', sent || ranAs(tasks, MINE));
    await c.f.evaluate(() => { const h = document.querySelector('#log .msg.user.line-msg[data-line="wake"] .line-head'); if (h) h.click(); });
    const opened = await until(async () => { const r = await c.f.evaluate(timerRows).catch(() => null); return r && r.rows[0] && r.rows[0].open ? r : null; }, 10000, 250);
    check(!!opened && opened.rows[0].label === 'Scheduled task "Weekday check"' && /Say what broke/.test(opened.rows[0].body) && !opened.rows[0].fired && !opened.raw,
      'scheduled-map: opened, the line still names the task, the box shows the whole prompt, with no head of what fired it', opened || null);
    await shot('scheduled-map-02-message', { features: ['scheduled-map'], part: oc.EDITOR,
      expect: 'An OpenCode chat tab: in the log a small grey line with a clock, the time and "Scheduled task "Weekday check"", a chevron turned down, and under it the two-line '
        + 'prompt "Look at the build log. / Say what broke, if anything did." in a grey box, as a wake-up\'s prompt is drawn. No "[Scheduled task" line is shown.' });

    // S4. The card over the message box, answered with Reject.
    const asked = await when((r) => !!r.card);
    const card = asked && asked.card;
    check(!!card && card.title === 'Approve the scheduled task #2 "Model check"?' && card.prompt === PROMPT && card.buttons.join() === 'Approve,Reject'
      && card.facts.some(([k, v]) => k === 'When' && v === `Weekdays at 09:03 (${ZONE})`) && card.facts.some(([k, v]) => k === 'VS Code closed' && /only while VS Code is open/.test(v))
      && card.facts.some(([k]) => k === 'Expires') && card.beforeBox,
    "scheduled-map: a card over the message box shows the model's task whole, with Approve and Reject", asked || await now());
    check(!!card && card.facts.some(([k, v]) => k === 'Permission mode' && v === 'Build'),
      "scheduled-map: the card names the permission mode the task keeps as the page's mode menu names it, OpenCode's prompts off as Build", card && card.facts);
    check(!!card && !!card.mark && card.edge !== '', 'scheduled-map: the card is framed in the page\'s own colour', card ? { edge: card.edge, mark: card.mark } : null);
    await shot('scheduled-map-01-ask', { features: ['scheduled-map'], part: oc.EDITOR,
      expect: 'An OpenCode chat tab: over the message box a card framed in blue, "Approve the scheduled task #2 "Model check"?" in bold, "This conversation\'s agent made it. It runs only '
        + 'once you approve it.", the two-line prompt in a code well, then When, Next runs (three times, and three more in your time zone), Sends to, Catch up, VS Code closed, '
        + 'Expires and Permission mode "Bypass permissions", each name beside its value, and Approve (filled blue) and Reject stacked across the card. Nothing is cut off or overlaps.' });
    await c.f.evaluate(() => { const b = document.querySelector('#dock > .task-ask-wrap .task-ask-reject'); if (b) b.click(); });
    const rejected = await when((r) => !r.card);
    check(!!rejected, 'scheduled-map: Reject answers it, and the card goes', rejected || await now());
    await MAP_DIALOG.table(c.f);
    await MAP_DIALOG.pick(c.f, /Weekday check/);
    const left = await when((r) => r.open && r.rows.length === 1 && r.rows[0].key === `schedule:${MINE}`);
    check(!!left, 'scheduled-map: the rejected task leaves the map', left || await now());

    // S5. Schedule a task for this conversation.
    await c.f.evaluate(() => { const b = document.querySelector('#background .map-new-task'); if (b) b.click(); });
    const formTab = await until(() => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.label === "New Scheduled Task" ? t.label : null;').catch(() => null), 20000, 250);
    const picked = await until(async () => {
      for (const fr of page.frames()) {
        const v = await fr.evaluate(() => { const s = document.querySelector('form#form select#target'); return s ? s.value : null; }).catch(() => null);
        if (v) return v;
      }
      return null;
    }, 20000, 250);
    check(!!formTab && typeof picked === 'string' && picked.endsWith(`\n${c.id}`), 'scheduled-map: the entry opens the form with this conversation chosen', { formTab, picked });
    await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => false);
    await MAP_DIALOG.leave(c.f).catch(() => {});

    // S6. Off again.
    await setting(SETTING, false);
    const gone = await when((r) => !r.card && !/timer/.test(r.pill) && !r.rows.length);
    check(!!gone, 'scheduled-map: turned off, the section, the card and the timers go', gone || await now());
  } finally {
    for (const id of [MINE, MODEL]) {
      for (const f of [`${id}.json`, `${id}.state.json`]) { try { fs.rmSync(path.join(t.home, '.agent-tower', 'schedules', 'tasks', f), { force: true }); } catch (_) { /* not written */ } }
    }
    if (w && w.close) await w.close().catch(() => {});
  }
}

module.exports = { run };
