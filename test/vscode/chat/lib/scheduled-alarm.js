// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step scheduled-alarm of test/vscode/chat/run.js: the alarm clock of a conversation a scheduled task will send to
 * (src/scheduled-tasks/alarms.js), in a window of its own (lib/scheduled-kit.js) with stand-ins of Claude Code
 * (helper/claude-stand-in.js), Codex (test/fake-codex-app-server.js) and Antigravity (test/fake-agy.js) beside OpenCode
 * on the run's fake backend. Each wait is for what the window shows, never a fixed time, and nothing is reopened.
 *
 * - Temporary as well: an OpenCode conversation with a task made in New Scheduled Task's form has its tab titled with
 *   the clock before the title; made temporary right after its turn (Agent Tower's addTemporary, which takes only a
 *   conversation that had a message in the last two minutes), the tab has the hourglass first and the clock after it;
 *   the task deleted, the hourglass alone.
 * - A conversation of each agent with a turn of its own, and one more OpenCode conversation no task sends to: a task
 *   made in the form for each of the four gives its session list row the clock before its title, in an element of its
 *   own with its hover, the title itself without it, and its tab's title the clock first; the other conversation has
 *   none.
 * - The filter menu's Scheduled, ticked, leaves the four rows and counts four.
 * - For each agent in turn: Pause in the Scheduled tasks view takes the clock off the row and the tab, and the row out of
 *   the filtered list; Resume puts both back.
 * - For each agent in turn: Delete takes them away again; the filter counts none at the end, and is unticked.
 */
const path = require('path');
const { windowFor, storeOf, kit, SIDEBAR, EDITOR, ROOT } = require('./scheduled-kit');
const sessionList = require('./session-list');
const agy = require('./agy');

const NAME = 'scheduled-alarm';
const ALARM = '\u23F0';
const HOURGLASS = '\u23F3';
const TIP = 'A scheduled task sends its prompt to this conversation';
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CODEX_STAND_IN = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const CORE_ID = 'xnervwang.agent-tower';
const AGY_FIRST = 'text Ready for a scheduled task.';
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
    const frontId = () => w.call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";').catch(() => '');
    const labelOf = (id) => w.call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); return t ? t.label : null;', id).catch(() => null);
    const front = (id) => w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
      if (!t) return false; await vscode.commands.executeCommand("vscode.openWith", t.input.uri, t.input.viewType, { viewColumn: t.group.viewColumn, preserveFocus: false }); return true;`, id).catch(() => false);
    const snap = (id) => w.ext('const s = api.test.snapshot(arg); return s ? { activity: s.activity, lastReplyAt: s.lastReplyAt || 0 } : null;', id).catch(() => null);
    const sendWait = async (id, text) => {
      await w.ext('return api.test.send(arg[0], arg[1]);', [id, text]).catch(() => null);
      return until(async () => { const s = await snap(id); return s && s.activity === 'stopped' && s.lastReplyAt > 0 ? s : null; }, 60000, 300);
    };
    /* The conversation a command opened in a new tab in front. */
    const started = async (command) => {
      const before = await tabIds();
      await w.call(`await vscode.commands.executeCommand(${JSON.stringify(command)}); return true;`).catch(() => {});
      return until(async () => { const f = await frontId(); return f && !before.includes(f) ? f : null; }, 30000);
    };
    const clocked = (l) => typeof l === 'string' && l.startsWith(`${ALARM} `) && l.indexOf(ALARM, 1) < 0;
    const bare = (l) => typeof l === 'string' && !l.includes(ALARM);
    const rowOf = (rs, id) => (rs || []).find((r) => r.id === id && r.section !== 'closed') || null;
    const ocSource = (await w.ext('return api.test.source.id;').catch(() => '')) || 'opencode';
    const made = (c, task) => !!task && task.target.kind === 'conversation' && task.target.engine === c.engine && task.target.sessionId === c.id;
    const fields = (c, name) => ({ name, target: c.id, prompt: 'Look at the build.', preset: 'daily', time: '06:00', tz: 'UTC', ...(c.engine === 'antigravity' ? {} : { whenClosed: false }) });

    // S1. Temporary as well: the hourglass, then the clock.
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

    // S2. A conversation of each agent with a turn of its own, and one no task sends to.
    const convs = [];
    {
      const oc = await k.conversation('Ready.');
      if (!oc) return;
      convs.push({ engine: 'opencode', source: ocSource, id: oc.id, label: 'OpenCode' });
    }
    for (const [engine, source, label, command, words] of [['claude', 'claude-code', 'Claude Code', 'agentTower.chat.newClaudeConversation', 'Reply with the single word ready'],
      ['codex', 'codex', 'Codex', 'agentTower.chat.newCodexConversation', 'hello']]) {
      const id = await started(command);
      if (!check(!!id, `${NAME}: ${label}'s New Conversation opens a tab`, await tabIds())) return;
      await h.loaded(id).catch(() => null);
      const s = await sendWait(id, words);
      const now = (await frontId()) || id;
      if (!check(!!s, `${NAME}: the ${label} conversation has a turn of its own`, await snap(id))) return;
      convs.push({ engine, source, id: now, label });
    }
    {
      const g = await a.open();
      if (!check(!!g.f, `${NAME}: New Antigravity Conversation opens a page on the stand-in agy`, g.id)) return;
      await a.send(g.f, AGY_FIRST);
      if (!check(!!await until(() => a.answered(AGY_FIRST), 30000), `${NAME}: the Antigravity conversation has a turn of its own, which agy answers`)) return;
      convs.push({ engine: 'antigravity', source: 'antigravity', id: g.id, label: 'Antigravity' });
    }
    const plain = await k.conversation('Nothing scheduled.');
    if (!plain) return;
    const listed = (await h.show()) ? await h.wait((rs) => convs.every((c) => rowOf(rs, c.id)) && !!rowOf(rs, plain.id), 45000) : null;
    if (!check(!!listed, `${NAME}: the session list lists the five conversations`, listed || await h.rows().catch(() => null))) return;

    // S3. A task for each of the four: the clock on its row and its tab.
    const tasks = {};
    for (const c of convs) {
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
    await k.toastsAway();
    await h.away();
    await shot('scheduled-alarm-01-list', { on: w.page, features: ['scheduled-tasks', 'scheduled-alarm'], part: SIDEBAR,
      expect: `The side bar shows Agent Tower's Conversations list. The rows titled ${titles.map((x) => `"${x}"`).join(', ')} (OpenCode, Claude Code, Codex and Antigravity, each with its letter icon) `
        + `each have a small alarm clock icon right before the title, in the colour of the text; the row titled "${rowOf(all.rs, plain.id).title.trim()}" has none. No title is cut so short that the clock overlaps it.` });
    await front(convs[0].id);
    await shot('scheduled-alarm-02-tabs', { on: w.page, features: ['scheduled-tasks', 'scheduled-alarm'], part: EDITOR,
      expect: `The editor area, its row of tabs showing the chat tabs titled ${all.labels.map((x) => `"${x}"`).join(', ')}: each starts with the alarm clock emoji (⏰), drawn in colour, not as a box, `
        + `then the title; the tab "${all.plainLabel}" has no clock, and one tab starts with the hourglass alone. The OpenCode page is in front.` });

    // S4. The filter's Scheduled.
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

    // S5. Pause and Resume, each agent's in turn.
    const v = await k.view();
    const look = async (c) => { const rs = await h.rows().catch(() => null); return { r: rowOf(rs, c.id), l: await labelOf(c.id) }; };
    for (const c of convs) {
      const id = tasks[c.engine].id;
      await k.act(v, id, 'pause');
      const off = await until(async () => { const x = await look(c); return x.r && !x.r.alarm && !x.r.shown && bare(x.l) ? x : null; }, 20000, 300);
      check(!!off, `${NAME}: ${c.label}: Pause takes the clock off its row and its tab at once, and the filtered list leaves the row out`, await look(c));
      await k.act(v, id, 'resume');
      const on = await until(async () => { const x = await look(c); return x.r && x.r.alarm && x.r.shown && clocked(x.l) ? x : null; }, 20000, 300);
      check(!!on, `${NAME}: ${c.label}: Resume puts the clock back on both, and the row back in the filtered list`, await look(c));
    }

    // S6. Delete, each agent's in turn.
    for (const c of convs) {
      const id = tasks[c.engine].id;
      await k.act(v, id, 'remove');
      const asked = await until(() => k.dialog(), 10000);
      if (asked) await k.pressDialog('Delete');
      const gone = await until(async () => { const x = await look(c); return !store.task(id) && x.r && !x.r.alarm && !x.r.shown && bare(x.l) ? x : null; }, 20000, 300);
      check(!!asked && !!gone, `${NAME}: ${c.label}: Delete takes the clock off its row and its tab, and the row out of the filtered list`, { asked, now: await look(c) });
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
