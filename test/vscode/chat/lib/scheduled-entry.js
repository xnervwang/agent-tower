// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-entry of test/vscode/chat/run.js: the first task set to run with VS Code closed has the window ask
 * once whether Agent Tower may write the system's entry that starts the background host (src/agent-host/autostart.js),
 * in a window of its own (lib/scheduled-kit.js) with agentTower.chat.scheduledTasks on.
 *
 * Where the entry goes: on a Linux test machine (AGENT_TOWER_TEST_MACHINE=1) this machine's own crontab, which
 * src/agent-host/crontab.js real() writes there for a home that is not the account's; anywhere else a stand-in table in
 * a file of the run's root (autostart.js TABLE_FILE), so that no developer's crontab is touched and macOS and Windows get
 * no LaunchAgent or scheduled task. The question and the line over the list are the words of the system the window runs
 * on (src/scheduled-tasks/window.js ASK_TEXTS, view.js entryLine), whatever the table is.
 *
 * - A task made with Run while VS Code is closed ticked: a notification asks, with Allow and Only While VS Code Is Open;
 *   until it is answered the view says tasks run only while VS Code is open, with Allow, and no entry is written.
 * - Only While VS Code Is Open: the view says tasks run only while VS Code is open, as the user chose, with Run While
 *   Closed; enabled.json keeps the answer, and still no entry.
 * - Run While Closed: the entry is written, its two lines for this home's id and the launcher beside them, and the view
 *   says when the system starts the host.
 * - The task deleted, the host takes the entry and the launcher away; the step takes them away itself as well (when it
 *   fails too), and checks that none of it is left, also after the window closed.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { windowFor, storeOf, kit, PANE, NOTICES, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-entry';
const TASK = 'Closed-window check';

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep } = T;
  const realEntry = process.platform === 'linux' && process.env.AGENT_TOWER_TEST_MACHINE === '1';
  const prof = windowFor(T, 'sched-entry', { realEntry });
  const store = storeOf(prof.base);
  const autostart = require(path.join(ROOT, 'src', 'agent-host', 'autostart.js'));
  const launcher = require(path.join(ROOT, 'src', 'agent-host', 'launcher.js'));
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askTextOf, ALLOW, ONLY_OPEN } = require(path.join(ROOT, 'src', 'scheduled-tasks', 'window.js'));
  const { entryLine } = require(path.join(ROOT, 'src', 'scheduled-tasks', 'view.js'));
  const d = dirs(prof.base);
  const id = autostart.idOf(d);
  const ask = askTextOf(process.platform);
  const line = (e) => entryLine({ needed: true, ...e }, process.platform);
  console.log(`  note  ${NAME}: the entry goes to ${realEntry ? "this test machine's own crontab" : `a stand-in table, ${prof.table}`}`);
  /* The entry as the system holds it: { state, lines } with the lines of this home's id, and whether the launcher is
     there. */
  const entryNow = async () => {
    const s = await autostart.backendFor({ d, env: prof.env }).state().catch((e) => ({ ok: false, reason: e.message }));
    let text = '';
    if (realEntry) { const r = cp.spawnSync('crontab', ['-l'], { encoding: 'utf8' }); text = r.status === 0 ? r.stdout : ''; } else { try { text = fs.readFileSync(prof.table, 'latin1'); } catch (_) { text = ''; } }
    return { state: s.ok ? s.state : `failed: ${s.reason}`, lines: text.split('\n').filter((l) => l.endsWith(`# agent-tower autostart ${id}`) || l.endsWith(`# agent-tower autostart ${id} +newline`)),
      launcher: fs.existsSync(launcher.pathOf(d, 'linux')) };
  };
  const clean = (e) => e.state === 'absent' && !e.lines.length && !e.launcher;
  const takeAway = () => autostart.reconcile({ wanted: false, force: true, d, env: prof.env, platform: realEntry ? 'linux' : process.platform })
    .catch((e) => ({ state: 'failed', reason: e.message }));
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const c = await k.conversation();
    if (!c) return;
    check(clean(await entryNow()), `${NAME}: before any task wants it, there is no entry`, await entryNow());

    // E1. The first task that runs with VS Code closed, and the question.
    await k.exec('notifications.clearAll');
    const task = await k.makeTask({ name: TASK, target: c.id, prompt: 'Look at the nightly build.', preset: 'daily', time: '05:00', tz: 'UTC' });
    if (!task) return;
    check(task.whenClosed === true, `${NAME}: the form makes the task with Run while VS Code is closed, as it starts ticked`, task);
    const asked = await k.notice(ask, 30000);
    check(!!asked && asked.buttons.join() === `${ALLOW},${ONLY_OPEN}`, `${NAME}: a notification asks whether Agent Tower may write the entry, in the words for ${process.platform}, with Allow and Only While VS Code Is Open`,
      asked || await k.notices());
    await shot('scheduled-entry-00-ask', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: NOTICES,
      expect: `A notification at the bottom right: "${ask}", with the buttons Allow and Only While VS Code Is Open. Its words wrap inside it; nothing is cut off.` });
    let f = await k.view();
    const waiting = line({ consent: null, state: 'absent' });
    const unanswered = f ? await k.until(f, (r) => r.banners.some((b) => b.text === `${waiting.text} ${waiting.label}`), 30000) : null;
    check(!!unanswered && clean(await entryNow()), `${NAME}: until it is answered, the view says tasks run only while VS Code is open, with Allow, and no entry is written`,
      { view: unanswered || (f && await k.read(f)), entry: await entryNow() });

    // E2. Only While VS Code Is Open.
    check(await k.pressNotice(ask, ONLY_OPEN), `${NAME}: Only While VS Code Is Open can be pressed`, await k.notices());
    const chose = line({ consent: false, state: 'absent' });
    f = (await k.frame(5000)) || f;
    const refused = f ? await k.until(f, (r) => r.banners.some((b) => b.text === `${chose.text} ${chose.label}` && b.tone === 'warn'), 30000) : null;
    const en = await until(() => { const e = store.enabled(); return e && e.autostart === false ? e : null; }, 10000);
    check(!!refused && !!en && clean(await entryNow()), `${NAME}: refused, the view says tasks run only while VS Code is open, as the user chose, with Run While Closed; `
      + 'enabled.json keeps the answer, and no entry is written', { view: refused || (f && await k.read(f)), enabled: store.enabled(), entry: await entryNow() });
    check(!!store.task(task.id), `${NAME}: and the task is made all the same`, store.task(task.id));

    // E3. Run While Closed.
    if (!f) return;
    await f.locator('.banner button[data-act="allowClosed"]').first().click({ timeout: 5000 }).catch(() => {});
    const starts = line({ consent: true, state: 'installed' });
    const allowed = await k.until(f, (r) => r.banners.some((b) => b.text === `${starts.text} ${starts.label}`), 45000);
    const written = await until(async () => { const e = await entryNow(); return e.state === 'installed' && e.lines.length === 2 && e.launcher ? e : null; }, 30000);
    check(!!allowed && !!written && written.lines[0].startsWith('@reboot ') && written.lines[1].startsWith('* * * * * '),
      `${NAME}: Run While Closed writes the entry, its two lines and the launcher, and the view says when the system starts the host, with ${starts.label}`,
      { view: allowed || await k.read(f), entry: await entryNow() });
    check(((store.enabled() || {}).autostart) === true, `${NAME}: and enabled.json says the user allowed it`, store.enabled());
    const panelBack = await k.tall();
    await k.away();
    const rough = await k.look(f);
    check(rough.length === 0, `${NAME}: nothing of the line over the list is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-entry-01-allowed', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANE,
      expect: `The SCHEDULED TASKS view in the bottom panel, maximized: New Task and Pause All, then a plain box "${starts.text}" with a button "${starts.label}", then the task "${TASK}" under "ws". `
        + 'The box\'s words wrap inside it; nothing is cut off or overlaps.' });
    await panelBack();

    // E3b. Only While Open takes the answer back, and Run While Closed gives it again.
    await f.locator('.banner button[data-act="onlyOpen"]').first().click({ timeout: 5000 }).catch(() => {});
    const back = await k.until(f, (r) => r.banners.some((b) => b.text === `${chose.text} ${chose.label}`), 45000);
    const gone = await until(async () => { const e = await entryNow(); return clean(e) ? e : null; }, 30000);
    check(!!back && !!gone && ((store.enabled() || {}).autostart) === false, `${NAME}: Only While Open removes the entry and the launcher, keeps the answer as no, and the view says so with Run While Closed`,
      { view: back || await k.read(f), enabled: store.enabled(), entry: await entryNow() });
    await f.locator('.banner button[data-act="allowClosed"]').first().click({ timeout: 5000 }).catch(() => {});
    const again = await until(async () => { const e = await entryNow(); return e.state === 'installed' && e.lines.length === 2 && e.launcher ? e : null; }, 30000);
    check(!!again, `${NAME}: Run While Closed writes the entry again`, await entryNow());

    // E4. Deleted, the task takes the entry with it.
    await k.act(f, task.id, 'remove');
    if (await until(() => k.dialog(), 10000)) await k.pressDialog('Delete');
    const removed = await until(async () => { const e = await entryNow(); return clean(e) ? e : null; }, 45000);
    check(!!removed && !!await k.until(f, (r) => !r.banners.length && !r.rows.length, 30000),
      `${NAME}: the task deleted, the host takes the entry and the launcher away, and the view's line goes`, await entryNow());
    await c.close();
  } finally {
    const r = await takeAway();
    if (w) await w.close().catch(() => {});
    await sleep(2000);
    const left = await entryNow();
    check(r.state === 'absent' && clean(left), `${NAME}: once the window has closed, none of the entry is left: no line for this home's id${realEntry ? ' in the crontab' : ''}, no launcher`,
      { reconcile: r, left });
    prof.logs();
  }
}

module.exports = { run };
