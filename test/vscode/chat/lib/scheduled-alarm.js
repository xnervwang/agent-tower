// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-alarm of test/vscode/chat/run.js: the alarm clock of a conversation a scheduled task will send to
 * (src/scheduled-tasks/alarms.js), in a window of its own (lib/scheduled-kit.js) with stand-ins of Claude Code
 * (helper/claude-stand-in.js), Codex (test/fake-codex-app-server.js) and Antigravity (test/fake-agy.js) beside OpenCode
 * on the run's fake backend. Each wait is for what the window shows, never a fixed time, and nothing is reopened. The
 * window's folder is trusted in Claude Code first, as the Claude Code steps do, and a modal dialog of VS Code's that comes
 * up meanwhile (the Codex work plan's "Trust the work plan hooks in Codex?") is noted and put away before the next click.
 * Opening an OpenCode conversation closes every editor first (lib/opencode-turns.js open()): the two OpenCode
 * conversations below are opened first, the temporary one after them, whose tab then stays open, and the two are
 * opened again (agentTower.openConversation) before the tasks are made.
 *
 * - Temporary as well: an OpenCode conversation with a task made in New Scheduled Task's form has its tab titled with
 *   the clock before the title; made temporary right after its turn (Agent Tower's addTemporary, which takes only a
 *   conversation that had a message in the last two minutes), the tab has the hourglass first and the clock after it;
 *   the task deleted, the hourglass alone.
 * - A conversation of each agent with a turn of its own, and one more OpenCode conversation no task sends to: a task
 *   made in the form for each of the four gives its session list row the clock before its title, in an element of its
 *   own with its hover, the title itself without it, and its tab's title the clock first; the other conversation has
 *   none. The row's clock is a drawing in colour as large as the letter icon, in the same colours in the light theme,
 *   which the list has a picture of too before the window goes back to the dark one.
 * - The Conversations view in the bottom panel (lib/conversations-panel.js) has the clock as the badge at the end of
 *   each of the four rows, before the bell of a reply not read, and none on the other conversation's row; the two
 *   OpenCode conversations are renamed first, so that their titles tell their rows apart there.
 * - The filter menu's Scheduled, ticked, leaves the four rows and counts four.
 * - For each agent in turn: Pause in the Scheduled tasks view takes the clock off the row, the tab and the panel's row,
 *   and the row out of the filtered list; Resume puts them back.
 * - For each agent in turn: Delete takes them away again; the filter counts none at the end, and is unticked.
 */
const path = require('path');
const { windowFor, storeOf, kit, SIDEBAR, EDITOR, PANEL, ROOT } = require('./scheduled-kit');
const sessionList = require('./session-list');
const conversationsPanel = require('./conversations-panel');
const agy = require('./agy');

const NAME = 'scheduled-alarm';
const ALARM = '\u23F0';
const HOURGLASS = '\u23F3';
const TIP = 'A scheduled task sends its prompt to this conversation';
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CODEX_STAND_IN = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const CORE_ID = 'xnervwang.agent-tower';
const AGY_FIRST = 'text Ready for a scheduled task.';
/* The titles the two OpenCode conversations are given, which tell their rows apart in the Conversations view. */
const OC_TITLE = 'Alarm on OpenCode';
const PLAIN_TITLE = 'No task sends here';
/* A number for the stand-in's first conversation, apart from any other stand-in's of the run (lib/agy.js firstId). */
const firstId = () => String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 7);

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root }) */
async function run(t) {
  const T = { ...t, name: NAME };
  const { check, shot, until, sleep, root } = T;
  const settings = {
    'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(root, `${NAME}-claude.jsonl`), CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_CHAIN: '1' } }],
    'agentTower.chat.codex.channels': [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(root, `${NAME}-codex.jsonl`), FAKE_CODEX_MODE: 'auto' } }],
    [agy.SETTING]: [{ name: 'Stand-in agy', program: process.execPath, args: [agy.FAKE_AGY],
      env: { FAKE_AGY_LOG: path.join(root, `${NAME}-agy.jsonl`), FAKE_AGY_STATE: path.join(root, `${NAME}-agy-state.json`), FAKE_AGY_FIRST: firstId() } }],
    'agentTower.chat.hideOnboarding': true,
  };
  const prof = windowFor(T, 'sched-alarm', { settings });
  const store = storeOf(prof.base);
  let w = null;
  try {
    w = await prof.start();
    const k = kit(w, T, prof);
    const a = agy.kit({ page: w.page, call: w.call, until });
    const h = sessionList.create({ page: w.page, call: w.call, until, sleep });
    const core = (body, arg) => w.call(`const a = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)}).exports.agentTower; ${body}`, arg);
    const tabIds = () => w.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.path.split("/")[1]);').catch(() => []);
    const labelOf = (id) => w.call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); return t ? t.label : null;', id).catch(() => null);
    const front = (id) => w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
      if (!t) return false; await vscode.commands.executeCommand("vscode.openWith", t.input.uri, t.input.viewType, { viewColumn: t.group.viewColumn, preserveFocus: false }); return true;`, id).catch(() => false);
    const snap = (id) => w.ext('const s = api.test.snapshot(arg); return s ? { activity: s.activity, lastReplyAt: s.lastReplyAt || 0 } : null;', id).catch(() => null);
    const replied = async (id) => { const s = await snap(id); return !!s && s.activity === 'stopped' && s.lastReplyAt > 0; };
    /* Sends `text` to conversation `id` and waits for its reply: the id of the conversation that answered, `id` itself
       or, should the message start another conversation in a tab of its own, that one; '' when none answered. */
    const sendWait = async (id, text) => {
      const before = await tabIds();
      await w.ext('return api.test.send(arg[0], arg[1]);', [id, text]).catch(() => null);
      return (await until(async () => {
        if (await replied(id)) return id;
        for (const f of await tabIds()) if (f !== id && !before.includes(f) && await replied(f)) return f;
        return null;
      }, 60000, 300)) || '';
    };
    const clocked = (l) => typeof l === 'string' && l.startsWith(`${ALARM} `) && l.indexOf(ALARM, 1) < 0;
    const bare = (l) => typeof l === 'string' && !l.includes(ALARM);
    const rowOf = (rs, id) => (rs || []).find((r) => r.id === id && r.section !== 'closed') || null;
    const ocSource = (await w.ext('return api.test.source.id;').catch(() => '')) || 'opencode';
    const folder = await w.call('return ((vscode.workspace.workspaceFolders || [])[0] || { uri: { fsPath: "" } }).uri.fsPath;').catch(() => '');
    const trusted = await w.call(`const e = vscode.extensions.getExtension(${JSON.stringify(CORE_ID)});
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder).catch((e) => String(e));
    check(trusted === true, `${NAME}: the window's folder is trusted in Claude Code, so that no page asks first`, trusted);
    /* A modal dialog that came up, noted and put away: Claude Code's folder trust answered Trust folder, any other
       cancelled. */
    const calm = async () => {
      for (let i = 0; i < 3; i++) {
        const d = await k.dialog();
        if (!d) return;
        console.log(`  note  ${NAME}: a dialog was up: ${JSON.stringify(d).slice(0, 400)}`);
        await k.pressDialog(d.buttons.includes('Trust folder') ? 'Trust folder' : d.buttons.includes('Cancel') ? 'Cancel' : d.buttons[d.buttons.length - 1]);
        await sleep(500);
      }
    };
    /* h.newIn(), once more after putting away a dialog that took its click. */
    const newIn = async (label) => {
      await calm();
      try { return await h.newIn(label); } catch (e) {
        console.log(`  note  ${NAME}: the New bar could not be used (${String(e.message || e).split('\n')[0]}); once more after any dialog is put away`);
        await calm();
        return h.newIn(label);
      }
    };
    const made = (c, task) => !!task && task.target.kind === 'conversation' && task.target.engine === c.engine && task.target.sessionId === c.id;
    const fields = (c, name) => ({ name, target: c.id, prompt: 'Look at the build.', preset: 'daily', time: '06:00', tz: 'UTC', ...(c.engine === 'antigravity' ? {} : { whenClosed: false }) });

    // S1. The two OpenCode conversations: one a task sends to, and one no task sends to.
    const convs = [];
    {
      const oc = await k.conversation('Ready.');
      if (!oc) return;
      convs.push({ engine: 'opencode', source: ocSource, id: oc.id, label: 'OpenCode' });
    }
    /* Made before the New bar is turned to another agent: New Conversation starts one of the bar's agent. */
    const plain = await k.conversation('Nothing scheduled.');
    if (!plain) return;

    // S2. Temporary as well: the hourglass, then the clock. Opening this OpenCode conversation closes the editors
    // (lib/opencode-turns.js open()), so it comes after the other two OpenCode ones, and its tab stays open after it.
    {
      const tc = await k.conversation('Ready to be temporary.');
      if (!tc) return;
      const c = { engine: 'opencode', id: tc.id };
      const task = await k.makeTask(fields(c, 'Alarm temporary'));
      if (!check(made(c, task), `${NAME}: the form makes a task that sends to the OpenCode conversation`, task)) return;
      await front(c.id);
      const one = await until(async () => { const l = await labelOf(c.id); return clocked(l) ? l : null; }, 20000, 300);
      check(!!one, `${NAME}: its tab is titled with the alarm clock before the title, with nothing reopened`, await labelOf(c.id));
      const temp = await core('return a.addTemporary(arg[0], arg[1], { by: "source" });', [ocSource, c.id]).catch((e) => ({ ok: false, reason: String(e) }));
      const both = await until(async () => { const l = await labelOf(c.id); return typeof l === 'string' && l.startsWith(`${HOURGLASS} ${ALARM} `) ? l : null; }, 20000, 300);
      check(!!temp && temp.ok === true && !!both, `${NAME}: made temporary, its tab has the hourglass first and the alarm clock after it`, { temp, label: await labelOf(c.id) });
      await k.toastsAway();
      await shot('scheduled-alarm-00-temporary', { on: w.page, features: ['scheduled-tasks', 'scheduled-alarm'], part: EDITOR,
        expect: `The editor area with the OpenCode chat tab in front, its tab title "${both || '⏳ ⏰ …'}": the hourglass, then the alarm clock, then the conversation's title, each mark drawn as an emoji, not as a box. `
          + 'The page shows the conversation\'s message and the reply to it.' });
      let v = await k.view();
      await k.act(v, task.id, 'remove');
      const asked = await until(() => k.dialog(), 10000);
      if (asked) await k.pressDialog('Delete');
      const left = await until(async () => { const l = await labelOf(c.id); return !store.task(task.id) && typeof l === 'string' && l.startsWith(`${HOURGLASS} `) && bare(l) ? l : null; }, 20000, 300);
      check(!!asked && !!left, `${NAME}: its task deleted, the clock goes from the tab and the hourglass stays`, { asked, label: await labelOf(c.id) });
      v = null;
    }

    // S3. A conversation of Claude Code, Codex and Antigravity with a turn of its own; the five in tabs again.
    for (const [engine, source, label, words] of [['claude', 'claude-code', 'Claude Code', 'Reply with the single word ready'], ['codex', 'codex', 'Codex', 'hello']]) {
      const id = await newIn(label);
      if (!check(!!id, `${NAME}: the New bar starts a ${label} conversation in a tab`, { tabs: await tabIds(), agent: await h.newAgent() })) return;
      const answered = await sendWait(id, words);
      if (!check(!!answered, `${NAME}: the ${label} conversation has a turn of its own`, { id, snapshot: await snap(id), tabs: await tabIds() })) return;
      convs.push({ engine, source, id: answered, label });
    }
    {
      const g = await a.open();
      if (!check(!!g.f, `${NAME}: New Antigravity Conversation opens a page on the stand-in agy`, g.id)) return;
      await a.send(g.f, AGY_FIRST);
      if (!check(!!await until(() => a.answered(AGY_FIRST), 30000), `${NAME}: the Antigravity conversation has a turn of its own, which agy answers`)) return;
      convs.push({ engine: 'antigravity', source: 'antigravity', id: g.id, label: 'Antigravity' });
    }
    const listed = (await h.show()) ? await h.wait((rs) => convs.every((c) => rowOf(rs, c.id)) && !!rowOf(rs, plain.id), 45000) : null;
    if (!check(!!listed, `${NAME}: the session list lists the five conversations`, listed || await h.rows().catch(() => null))) return;
    /* Each of the five in a tab: the two OpenCode ones, whose tabs the temporary one's start closed, are opened again
       here, before any task is made. */
    const openTab = async (id, source) => {
      if (await labelOf(id)) return true;
      await w.call('await vscode.commands.executeCommand("agentTower.openConversation", arg); return true;', { sourceId: source, sessionId: id, title: '' }).catch(() => {});
      return !!await until(() => labelOf(id), 20000, 300);
    };
    for (const [id, source, label] of [...convs.map((c) => [c.id, c.source, c.label]), [plain.id, ocSource, 'other OpenCode']]) {
      if (!check(await openTab(id, source), `${NAME}: the ${label} conversation has a tab`, await tabIds())) return;
    }
    for (const [id, title] of [[convs[0].id, OC_TITLE], [plain.id, PLAIN_TITLE]]) {
      const renamed = await w.call('return vscode.commands.executeCommand("agentTower.chat.renameConversation", arg[0], arg[1]);', [id, title]).then(() => true, (e) => String(e));
      const named = renamed === true ? await h.wait((rs) => (rowOf(rs, id) || {}).title === title, 20000) : null;
      if (!check(!!named, `${NAME}: the OpenCode conversation is renamed "${title}"`, renamed)) return;
    }

    // S4. A task for each of the four: the clock on its row and its tab.
    const tasks = {};
    for (const c of convs) {
      await calm();
      const task = await k.makeTask(fields(c, `Alarm ${c.engine}`));
      if (!check(made(c, task), `${NAME}: the form makes a task that sends to the ${c.label} conversation`, task)) return;
      tasks[c.engine] = task;
    }
    await h.show();
    const marked = async () => {
      const rs = await h.rows().catch(() => null);
      if (!rs) return null;
      const labels = await Promise.all(convs.map((c) => labelOf(c.id)));
      return { rs, labels, plainLabel: await labelOf(plain.id) };
    };
    const all = await until(async () => {
      const m = await marked();
      return m && convs.every((c, i) => { const r = rowOf(m.rs, c.id); return r && r.alarm && clocked(m.labels[i]); }) && !(rowOf(m.rs, plain.id) || {}).alarm && bare(m.plainLabel) ? m : null;
    }, 20000, 300);
    const seen = all || await marked();
    check(!!all, `${NAME}: each of the four conversations' rows draws the alarm clock before its title, and its tab's title starts with it; the conversation no task sends to has neither`,
      seen && { rows: convs.map((c) => rowOf(seen.rs, c.id)), labels: seen.labels, plain: [rowOf(seen.rs, plain.id), seen.plainLabel] });
    if (!all) return;
    const rows = convs.map((c) => rowOf(all.rs, c.id));
    check(rows.every((r) => bare(r.title) && r.alarmTip === TIP), `${NAME}: the clock is not in any row's title, and its hover says "${TIP}"`, rows.map((r) => [r.title, r.alarmTip]));
    const titles = rows.map((r) => r.title.trim());
    await calm();
    await k.toastsAway();
    await h.away();
    await shot('scheduled-alarm-01-list', { on: w.page, features: ['scheduled-tasks', 'scheduled-alarm'], part: SIDEBAR,
      expect: `The side bar shows Agent Tower's Conversations list. The rows titled ${titles.map((x) => `"${x}"`).join(', ')} (OpenCode, Claude Code, Codex and Antigravity, each with its letter icon) `
        + `each have a small alarm clock right before the title, drawn in colour like the emoji (a red body with a light face, two amber bells and two legs), as large as the letter icon; the row titled "${rowOf(all.rs, plain.id).title.trim()}" has none. No title is cut so short that the clock overlaps it.` });
    /* The clock is a drawing in colour, as large as the letter icon, its body red in the dark theme and in the light one,
       whose picture follows; the window then goes back to the dark theme for the pictures after it. */
    const clocks = () => h.clocks().catch(() => []);
    const drawn = (light) => async () => { const c = await clocks(); return c.length === convs.length && c.every((x) => x.light === light && x.w === 16 && x.h === 16 && x.body === 'rgb(239, 68, 68)') ? c : null; };
    check(!!await until(drawn(false), 5000, 200), `${NAME}: each row's clock is drawn in colour, 16 px square with a red body`, await clocks());
    const theme = (id, cls) => w.call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id)
      .then(() => until(() => w.page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, cls), 20000)).catch(() => false);
    if (check(!!await theme('Default Light Modern', 'vs'), `${NAME}: the window switches to the light theme`)) {
      check(!!await until(drawn(true), 15000, 300), `${NAME}: in the light theme the clocks keep their colours and size`, await clocks());
      await calm();
      await k.toastsAway();
      await h.away();
      await shot('scheduled-alarm-01-list-light', { on: w.page, features: ['scheduled-tasks', 'scheduled-alarm'], part: SIDEBAR,
        expect: `The side bar in a light theme shows Agent Tower's Conversations list with the same rows: the rows titled ${titles.map((x) => `"${x}"`).join(', ')} `
          + `each have the alarm clock right before the title in the same colours as in the dark theme (a red body with a light face, two amber bells and two legs), standing out from the light background; `
          + `the row titled "${rowOf(all.rs, plain.id).title.trim()}" has none.` });
    }
    check(!!await theme('Default Dark Modern', 'vs-dark') && !!await until(drawn(false), 15000, 300), `${NAME}: the window is back in the dark theme, its clocks as before`, await clocks());
    await front(convs[0].id);
    await shot('scheduled-alarm-02-tabs', { on: w.page, features: ['scheduled-tasks', 'scheduled-alarm'], part: EDITOR,
      expect: `The editor area, its row of tabs showing the chat tabs titled ${all.labels.map((x) => `"${x}"`).join(', ')}: each starts with the alarm clock emoji (⏰), drawn in colour, not as a box, `
        + `then the title; the tab "${all.plainLabel}" has no clock, and one tab starts with the hourglass alone. The OpenCode page is in front.` });

    /* The Conversations view in the bottom panel: each row's badge, by the start of its title as the session list
       gives it. */
    const panel = conversationsPanel.create({ page: w.page, call: w.call, sleep });
    const heads = Object.fromEntries([...convs.map((c, i) => [c.engine, titles[i]]), ['plain', PLAIN_TITLE]].map(([key, x]) => [key, x.slice(0, 20)]));
    const badges = async () => {
      const rs = await panel.rows();
      if (!rs) return null;
      return Object.fromEntries(Object.entries(heads).map(([key, head]) => { const r = rs.find((x) => x.title.startsWith(head)); return [key, r ? r.badge : null]; }));
    };
    const panelSays = async (test) => { await panel.show(); return (await until(async () => { const b = await badges(); return b && test(b) ? b : null; }, 20000, 300)) || await badges(); };
    const clockBadge = (b) => typeof b === 'string' && b.startsWith(ALARM);
    const noClock = (b) => typeof b === 'string' && !b.includes(ALARM);
    const inPanel = await panelSays((b) => convs.every((c) => clockBadge(b[c.engine])) && noClock(b.plain));
    const panelOk = !!inPanel && convs.every((c) => clockBadge(inPanel[c.engine])) && noClock(inPanel.plain);
    /* What the core lists of each conversation, and the badges once the view is asked to list again, for a failure. */
    const panelWhy = async () => {
      const listed = await core('return (a.allConversations() || []).map((c) => [c.sourceId, c.sessionId, String(c.title || "").slice(0, 30)]);').catch((e) => String(e));
      await w.call('return vscode.commands.executeCommand("agentTower.refreshWorkPlan");').catch(() => {});
      await sleep(3000);
      return { listed, rows: convs.map((c) => [c.engine, c.id, (rowOf(all && all.rs, c.id) || {}).title || null]), afterRefresh: await badges() };
    };
    check(panelOk, `${NAME}: in the Conversations view of the bottom panel each of the four rows has the alarm clock as its badge, before any bell, and the other conversation's row has none`,
      panelOk ? inPanel : { badges: inPanel, rows: await panel.rows(), targets: await core('return a.scheduledTasks ? a.scheduledTasks.targets() : null;').catch((e) => String(e)), why: await panelWhy() });
    await calm();
    await k.toastsAway();
    await k.away();
    await shot('scheduled-alarm-04-panel', { on: w.page, features: ['scheduled-tasks', 'scheduled-alarm'], part: PANEL,
      expect: `The bottom panel on its Conversations tab: the rows titled ${titles.map((x) => `"${x}"`).join(', ')} each end with the alarm clock emoji (⏰), drawn in colour, `
        + `followed by a bell where the conversation has a reply not read; the row titled "${PLAIN_TITLE}" has no clock. The Answer view may show beside the list.` });

    // S5. The filter's Scheduled.
    await calm();
    await h.show();
    await h.choose('scheduled');
    const only = await h.wait((rs) => {
      const shown = rs.filter((r) => r.shown).map((r) => r.id);
      return convs.every((c) => shown.includes(c.id)) && !shown.includes(plain.id) && rs.filter((r) => r.shown).every((r) => r.alarm);
    }, 15000);
    const count = await h.count('scheduled');
    check(!!only && count === 4 && (await h.ticked('scheduled')) === true, `${NAME}: the filter menu's Scheduled, ticked, leaves the four rows with the clock and counts 4`,
      { count, ticked: await h.ticked('scheduled'), rows: (only || await h.rows().catch(() => [])).map((r) => [r.title, r.shown, r.alarm]) });
    await shot('scheduled-alarm-03-filter', { on: w.page, features: ['scheduled-tasks', 'scheduled-alarm'], part: SIDEBAR,
      expect: 'The Conversations list in the side bar with its filter menu open under the funnel button: the choices Active; Needs input, Working, Completed under Status; Open, Closed under Tabs; '
        + 'then Pinned and Scheduled, each with a checkbox and a count; Scheduled is ticked and counts 4. Under the menu the list shows only the four rows with the alarm clock icon before the title.' });
    await h.done();

    // S6. Pause and Resume, each agent's in turn. The Scheduled tasks view and the Conversations view share the bottom
    // panel, so the view is brought up again before each of its buttons.
    await calm();
    const look = async (c) => { const rs = await h.rows().catch(() => null); return { r: rowOf(rs, c.id), l: await labelOf(c.id) }; };
    for (const c of convs) {
      const id = tasks[c.engine].id;
      await calm();
      await k.act(await k.view(), id, 'pause');
      const off = await until(async () => { const x = await look(c); return x.r && !x.r.alarm && !x.r.shown && bare(x.l) ? x : null; }, 20000, 300);
      check(!!off, `${NAME}: ${c.label}: Pause takes the clock off its row and its tab at once, and the filtered list leaves the row out`, await look(c));
      const pOff = await panelSays((b) => noClock(b[c.engine]));
      check(!!pOff && noClock(pOff[c.engine]), `${NAME}: ${c.label}: and off its row in the Conversations view`, pOff);
      await k.act(await k.view(), id, 'resume');
      const on = await until(async () => { const x = await look(c); return x.r && x.r.alarm && x.r.shown && clocked(x.l) ? x : null; }, 20000, 300);
      check(!!on, `${NAME}: ${c.label}: Resume puts the clock back on both, and the row back in the filtered list`, await look(c));
      const pOn = await panelSays((b) => clockBadge(b[c.engine]));
      check(!!pOn && clockBadge(pOn[c.engine]), `${NAME}: ${c.label}: and back on its row in the Conversations view`, pOn);
    }

    // S7. Delete, each agent's in turn.
    for (const c of convs) {
      const id = tasks[c.engine].id;
      await calm();
      await k.act(await k.view(), id, 'remove');
      const asked = await until(() => k.dialog(), 10000);
      if (asked) await k.pressDialog('Delete');
      const gone = await until(async () => { const x = await look(c); return !store.task(id) && x.r && !x.r.alarm && !x.r.shown && bare(x.l) ? x : null; }, 20000, 300);
      check(!!asked && !!gone, `${NAME}: ${c.label}: Delete takes the clock off its row and its tab, and the row out of the filtered list`, { asked, now: await look(c) });
      const pGone = await panelSays((b) => noClock(b[c.engine]));
      check(!!pGone && noClock(pGone[c.engine]), `${NAME}: ${c.label}: and off its row in the Conversations view`, pGone);
    }
    await h.show();
    await h.choose();
    const none = await h.count('scheduled');
    await h.choose('scheduled');
    const unticked = await h.ticked('scheduled');
    await h.done();
    check(none === 0 && unticked === false, `${NAME}: with every task deleted the filter counts no conversation, and Scheduled is unticked again`, { none, unticked });
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
  }
}

module.exports = { run };
