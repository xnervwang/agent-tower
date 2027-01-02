// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
 * no LaunchAgent or scheduled task. The question and the toggle button's hover text are the words of the system the
 * window runs on (src/scheduled-tasks/window.js ASK_TEXTS, view.js closedToggle), whatever the table is.
 *
 * - A task made with Run while VS Code is closed ticked: a notification asks, with Allow and Only While VS Code Is Open;
 *   until it is answered the top row's toggle button Run While Closed is not pressed, no line is drawn about it, and no
 *   entry is written.
 * - Only While VS Code Is Open: the button stays unpressed; enabled.json keeps the answer, and still no entry.
 * - A click on the button: pressed, a check mark before its words, beside New Task, Pause All and Resume All, and its
 *   hover text saying when the system starts the host; the check mark and its icon are glyphs of the codicon font, which
 *   has loaded; the entry is written, its two lines for this home's id and the launcher beside them, and no line is drawn
 *   under the row. Clicked again it is not pressed and has no check mark, and the entry and the launcher go; again, they
 *   are back.
 * - In a narrow view (the panel moved to the right and dragged to about 240 pixels) the button shows its check mark and
 *   its icon, the codicon server-process, in place of its words; the top row takes two lines at most there, the button
 *   at the right end of the last, nothing cut off or overlapping, its hover text as before.
 * - The entry failing (a folder where the launcher goes): pressed, the button has a line of its own right under the
 *   row that says the entry could not be written, with Try Again, and its hover text says it is allowed but not
 *   working; the folder gone, Try Again writes it and the line goes.
 * - The task deleted, the host takes the entry and the launcher away; the step takes them away itself as well (when it
 *   fails too), and checks that none of it is left, also after the window closed.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { windowFor, storeOf, kit, PANEL, NOTICES, ROOT } = require('./scheduled-kit');

const NAME = 'scheduled-entry';
const TASK = 'Closed check';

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
  const { closedToggle } = require(path.join(ROOT, 'src', 'scheduled-tasks', 'view.js'));
  const d = dirs(prof.base);
  const id = autostart.idOf(d);
  const ask = askTextOf(process.platform);
  const onTitle = closedToggle(null, true, process.platform, 'en').title;
  const offTitle = closedToggle(null, false, process.platform, 'en').title;
  /* The toggle as the view should draw it: pressed or not, its words, its hover text, and no line under the row. */
  const toggled = (r, pressed) => !!r && !!r.toggle && r.toggle.pressed === String(pressed) && r.toggle.label === 'Run While Closed' && r.toggle.act === (pressed ? 'onlyOpen' : 'allowClosed')
    && r.toggle.title === (pressed ? onTitle : offTitle) && r.toggle.mark === pressed && r.toggle.iconName === 'codicon-server-process' && !r.under && !r.banners.length;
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
    const unanswered = f ? await k.until(f, (r) => toggled(r, false), 30000) : null;
    check(!!unanswered && clean(await entryNow()), `${NAME}: until it is answered, the top row's button Run While Closed is not pressed, no line is drawn about it, and no entry is written`,
      { view: unanswered || (f && await k.read(f)), entry: await entryNow() });

    // E2. Only While VS Code Is Open.
    check(await k.pressNotice(ask, ONLY_OPEN), `${NAME}: Only While VS Code Is Open can be pressed`, await k.notices());
    f = (await k.frame(5000)) || f;
    const en = await until(() => { const e = store.enabled(); return e && e.autostart === false ? e : null; }, 10000);
    const refused = f ? await k.until(f, (r) => toggled(r, false), 30000) : null;
    check(!!refused && !!en && clean(await entryNow()), `${NAME}: refused, the button stays unpressed; enabled.json keeps the answer, and no entry is written`,
      { view: refused || (f && await k.read(f)), enabled: store.enabled(), entry: await entryNow() });
    check(!!store.task(task.id), `${NAME}: and the task is made all the same`, store.task(task.id));

    // E3. The button pressed.
    if (!f) return;
    await k.closedToggle(f);
    const allowed = await k.until(f, (r) => toggled(r, true) && r.toggle.words && !r.toggle.icon && r.toggle.glyphs && r.toggle.sameLine && r.toggle.lines === 1, 45000);
    const written = await until(async () => { const e = await entryNow(); return e.state === 'installed' && e.lines.length === 2 && e.launcher ? e : null; }, 30000);
    check(!!allowed && !!written && written.lines[0].startsWith('@reboot ') && written.lines[1].startsWith('* * * * * '),
      `${NAME}: a click on Run While Closed presses it, a check mark from the loaded codicon font before its words, the four buttons on one row, and the hover text "${onTitle}"; the entry is written, its two lines and the launcher, and no line is drawn under the row`,
      { view: allowed || await k.read(f), entry: await entryNow() });
    check(((store.enabled() || {}).autostart) === true, `${NAME}: and enabled.json says the user allowed it`, store.enabled());
    await k.toastsAway();
    await k.away();
    const rough = await k.look(f);
    check(rough.length === 0, `${NAME}: nothing of the top row is cut off, overlaps or reaches past its edge`, rough);
    await shot('scheduled-entry-01-allowed', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: `The bottom panel on its Scheduled tasks tab, the view across it: a top row with New Task (filled), Pause All, Resume All and, at its right end, a button with a check mark before "Run While Closed", drawn pressed `
        + `(a highlighted background and border, as VS Code draws a toggle that is on); no box under the row; then the task "${TASK}" under "ws". Nothing is cut off or overlaps.` });

    // E3b. Clicked again it is not pressed, and the entry goes; again, it is back.
    await k.closedToggle(f);
    const back = await k.until(f, (r) => toggled(r, false), 45000);
    const gone = await until(async () => { const e = await entryNow(); return clean(e) ? e : null; }, 30000);
    check(!!back && !!gone && ((store.enabled() || {}).autostart) === false, `${NAME}: clicked again, the button is not pressed: the entry and the launcher go, and the answer is kept as no`,
      { view: back || await k.read(f), enabled: store.enabled(), entry: await entryNow() });
    await k.closedToggle(f);
    const again = await until(async () => { const e = await entryNow(); return e.state === 'installed' && e.lines.length === 2 && e.launcher ? e : null; }, 30000);
    check(!!again && !!await k.until(f, (r) => toggled(r, true), 30000), `${NAME}: and once more, pressed, the entry is written again`, await entryNow());

    // E3n. A narrow view: the button's icon in place of its words.
    const narrowAt = await k.panelWidth(240);
    f = (await k.frame(10000)) || f;
    const narrow = narrowAt > 0 ? await k.until(f, (r) => toggled(r, true) && r.toggle.icon && !r.toggle.words && r.toggle.glyphs && r.toggle.lines <= 2, 30000) : null;
    await k.toastsAway();
    await k.away();
    const tight = await k.look(f);
    check(narrowAt > 0 && narrowAt <= 300 && !!narrow && tight.length === 0,
      `${NAME}: in a view about 240 pixels wide the button shows its check mark and the codicon server-process in place of its words, the top row in two lines at most, its hover text as before; nothing is cut off or overlaps`,
      { width: narrowAt, view: narrow || await k.read(f), rough: tight });
    await k.toastsAway();
    await shot('scheduled-entry-02-narrow', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The panel at the right of the window, about 240 pixels wide, on its Scheduled tasks tab: the top row in one or two lines, New Task (filled), Pause All and Resume All, and at the right end of the last line '
        + 'a small button with a check mark and a window-with-gears icon (not a clock), drawn pressed (highlighted), no words on it; none of the four buttons is cut off or touches another. Under the row the task, its words wrapping inside the narrow view.' });
    await k.panelBottom();
    f = (await k.frame(10000)) || f;

    // E3e. The entry failing: a line of its own under the row, with Try Again.
    await k.closedToggle(f);
    await until(async () => { const e = await entryNow(); return clean(e) ? e : null; }, 30000);
    /* Where the launcher goes: the sh one, as for the stand-in table on every system (autostart.js reconcile). */
    const blocker = launcher.pathOf(d, 'linux');
    fs.mkdirSync(blocker, { recursive: true });
    await k.closedToggle(f);
    /* The folder in the way, as the line names it on every system: EISDIR on Linux and macOS, EPERM on Windows. */
    const inTheWay = `the entry that starts the background process could not be written, because a folder is in the way at ${blocker}.`;
    const failed = await k.until(f, (r) => !!r.toggle && r.toggle.pressed === 'true' && r.under === `Tasks run only while VS Code is open: ${inTheWay} Try Again`, 45000);
    check(!!failed && failed.banners.length === 1 && failed.banners[0].tone === 'bad' && failed.banners[0].buttons.map((b) => b.act).join() === 'entryRetry',
      `${NAME}: the entry failing, the button is pressed and a line of its own right under the row says it could not be written, that a folder is in the way where, with Try Again`, failed || await k.read(f));
    const said = await f.evaluate(() => { const b = document.querySelector('#body > .top + .banner'); return b ? b.getAttribute('data-tip') || '' : null; }).catch(() => null);
    check(typeof said === 'string' && /^E[A-Z]+: /.test(said) && said.includes(blocker), `${NAME}: and its hover text has the system's own words for it`, said);
    const brokenTitle = closedToggle({ state: 'failed', needed: true, consent: true, reason: 'failed: x' }, true, process.platform, 'en').title;
    check(!!failed && failed.toggle.title === brokenTitle && !/On now\.$/.test(failed.toggle.title),
      `${NAME}: and the pressed button's hover text says it is allowed but not working, not that it is on`, failed && failed.toggle);
    await k.toastsAway();
    await k.away();
    await shot('scheduled-entry-03-failed', { on: w.page, features: ['scheduled-tasks', 'scheduled-tasks-setting'], part: PANEL,
      expect: 'The bottom panel on its Scheduled tasks tab: the top row with New Task, Pause All, Resume All and Run While Closed drawn pressed with its check mark; right under it a red-edged box "Tasks run only while VS Code '
        + 'is open: the entry that starts the background process could not be written, because a folder is in the way at <a path>." with a Try Again button; then the task. The box\'s words wrap inside it; nothing is cut off.' });
    fs.rmSync(blocker, { recursive: true, force: true });
    await f.locator('.banner button[data-act="entryRetry"]').first().click({ timeout: 5000 }).catch(() => {});
    const fixed = await k.until(f, (r) => toggled(r, true), 45000);
    const rewritten = await until(async () => { const e = await entryNow(); return e.state === 'installed' && e.lines.length === 2 && e.launcher ? e : null; }, 30000);
    check(!!fixed && !!rewritten, `${NAME}: the folder gone, Try Again writes the entry and the line goes`, { view: fixed || await k.read(f), entry: await entryNow() });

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
