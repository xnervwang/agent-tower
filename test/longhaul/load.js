// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The load of the long run (test/longhaul/run.js), on stand-ins alone: the stand-in claude program
 * (test/vscode/chat/helper/claude-stand-in.js), the stand-in Codex app-server (test/fake-codex-app-server.js, which keeps
 * its conversations across its app-servers and gives a long one's turns a page at a time, as Codex does, so that a Codex
 * page opened again reads the latest turns first) and the chat's fake OpenCode backend
 * (chat/test/vscode/fake-backend.js). In one window, with agentTower.chat.runInBackground on, the conversations of
 * CONVERSATIONS are opened, each in a tab, and a lead (an OpenCode conversation) is made their
 * supervisor in the supervisors' table, as the Supervisor panel writes it. Then, all from one seeded generator
 * (test/corpus/words.js rng), so that one seed gives the same load each night:
 *
 *   turns        each conversation gets a message every TURN_MS[0] to TURN_MS[1] once it is idle, picked from its
 *                agent's TURNS: replies streamed, calls of tools, subagents, long output, a turn that ends in an error;
 *                with each, one or two rows of its plan file change state
 *   relays       every RELAY_MS the lead passes a message to one or two of them with supervise_relay
 *   messages     every MESSAGE_MS an OpenCode conversation sends another one a message with message_conversation,
 *                far under agentTower.messages.maxPerTenMinutes
 *   churn        every CHURN_MS two tabs are closed and opened again, a conversation is started in the chat sidebar
 *                and closed, and a temporary conversation is started from the session list and its tab closed
 *   background   Claude Code turns that leave a command running in the background, BACKGROUND_PER_HOUR of them, and
 *                OpenCode ones whose command ends by itself; every GATE_MS the gates of the Claude Code ones are opened,
 *                which ends them (helper/stand-in-turns/t7-bg-kit.js)
 *   scheduled    a scheduled task that sends a conversation a prompt every 15 minutes (src/schedules/)
 *
 * The window's hourly reload is run.js's. Each action is written to events.jsonl; an action that fails is written there
 * as an error and the load goes on.
 *
 * Steady (ctx.steady = { turns }): the same load, with the conversations kept as long and the session list as long as
 * they start, so that what still grows over a night is not more data. Each conversation of the load, the lead and the
 * one the churn starts in the sidebar is registered with Agent Tower as temporary right after its first answer
 * (addTemporary, docs/protocol.md), which keeps it out of the session list and has Agent Tower delete it some minutes
 * after its tab is closed. Once one of them has had `turns` turns (its own messages, the relays and the messages from
 * other conversations it is sent), it is replaced: a new conversation of its agent is started under its name, the old
 * one's tab is closed, and the supervisors' table, its plan file and (for the scheduled task's conversation) the task
 * are moved to the new one. probes.js deletes the 300-turn copy each sample opens.
 */
const fs = require('fs');
const path = require('path');
const { rng } = require('../corpus/words');
const { CHAT } = require('../vscode/chat/lib/window');

const ROOT = path.join(__dirname, '..', '..');
const CLAUDE_STAND_IN = path.join(ROOT, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js');
const CODEX_STAND_IN = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const CORE = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower;';

/* The conversations under load, by agent, and the lead. */
const CONVERSATIONS = Object.freeze({ claude: 6, codex: 4, opencode: 4 });
const TURN_MS = Object.freeze([60000, 120000]);
const RELAY_MS = 5 * 60000;
const MESSAGE_MS = 4 * 60000;
const CHURN_MS = 10 * 60000;
const GATE_MS = 5 * 60000;
const BACKGROUND_PER_HOUR = 4;
/* A conversation that is not idle this long after its message is noted as stuck. */
const STUCK_MS = 10 * 60000;
/* The first message of a new conversation, by agent, and the lead's. */
const FIRSTS = Object.freeze({ claude: 'Please answer with the single word ready.', codex: 'Look at the project and say hello.', opencode: 'Say: ready', lead: 'Say: ready to lead' });

/* What each agent's turns are, with their weights. `kind` 'background' counts against BACKGROUND_PER_HOUR. */
const TURNS = Object.freeze({
  claude: [
    { w: 40, text: (n) => `Step ${n}: tidy the module, read the README and ask a subagent to look around.` },
    { w: 15, text: () => '[turn:claude-out-more]' },
    { w: 15, text: (n) => `[turn:echo] ${longReply(n)}` },
    { w: 10, text: (n, r) => `[turn:claude-api-error-once] ${r.pick(['timeout', 'ratelimit', 'overloaded'])} ${r.pick(['marked', 'plain'])}` },
    { w: 10, kind: 'background', text: () => '[turn:t7-bg-task]' },
  ],
  codex: [
    { w: 85, text: (n) => `Fix the parser and run its tests, round ${n}.` },
    { w: 15, text: () => 'fail' },
  ],
  opencode: [
    { w: 30, text: () => 'Demo: conversation' },
    { w: 20, text: () => 'Demo: subagent' },
    { w: 10, text: () => 'Demo: error' },
    { w: 15, text: () => 'Demo: page-code' },
    { w: 15, text: (n) => `Say: ${longReply(n)}` },
    { w: 10, kind: 'background', text: (n) => `Use the shell tool to start the command "sleep 40" in the background for 40 seconds, and once it has ended reply on your own with only the word done${n}.` },
  ],
});

/* A reply of a few kilobytes: headings, a list, a table and a code block. */
function longReply(n) {
  const rows = Array.from({ length: 12 }, (_, i) => `| module${i + 1}.js | ${(i * 7 + n) % 50} | ${i % 3 ? 'passed' : 'failed'} |`).join('\n');
  const items = Array.from({ length: 10 }, (_, i) => `- Item ${i + 1} of round ${n}: the change to module${i + 1}.js and what its tests printed.`).join('\n');
  return `## Round ${n}\n\n${items}\n\n| file | lines | tests |\n| --- | --- | --- |\n${rows}\n\n\`\`\`js\nfunction round${n}(rows) {\n  return rows.filter(Boolean).map((r) => r * ${n});\n}\n\`\`\`\n\nThat is all for round ${n}.`;
}

const pickWeighted = (r, list) => {
  const total = list.reduce((a, x) => a + x.w, 0);
  let x = r.next() * total;
  for (const item of list) { x -= item.w; if (x < 0) return item; }
  return list[list.length - 1];
};

/* The channel settings that start the stand-ins, for the user settings the window opens with. */
function channels({ gates, logs }) {
  return {
    'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [CLAUDE_STAND_IN],
      env: { T7_BG_GATES: gates, CLAUDE_STAND_IN_LOG: path.join(logs, 'claude-stand-in.jsonl'), CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_CHAIN: '1' } }],
    'agentTower.chat.codex.channels': [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN],
      env: { FAKE_CODEX_LOG: path.join(logs, 'codex-stand-in.jsonl'), FAKE_CODEX_KEEP: path.join(logs, 'codex-keep.json'), FAKE_CODEX_PAGES: '1' } }],
  };
}

/*
 * The load. w: the window (lib/window.js open()); ctx: { page, call, until, sleep, frameWith, folder, home, agentHome,
 * root, out, seed, log(line), event(obj) }. Returns { setup(), due(now), stats, conversations }.
 */
function create(w, ctx) {
  const { call, until, sleep } = ctx;
  const ext = (body, arg, ms) => call(`${CHAT} ${body}`, arg, ms);
  const r = rng(ctx.seed, 'longhaul');
  const plans = path.join(ctx.agentHome, 'plans');
  const stats = { turns: { claude: 0, codex: 0, opencode: 0 }, relays: 0, messages: 0, churn: 0, reopened: 0, sidebar: 0, temporary: 0, background: 0,
    gates: 0, stuck: 0, errors: 0, scheduled: 0, notOpen: 0, ...(ctx.steady && ctx.steady.turns > 0 ? { rotated: 0 } : {}) };
  const steady = ctx.steady && ctx.steady.turns > 0 ? ctx.steady : null;
  const convs = [];
  let lead = null, sourceId = 'opencode', schedule = null;
  const timers = { relay: 0, message: 0, churn: 0, gate: 0 };
  const bgHour = { hour: -1, n: 0 };
  const event = (e) => ctx.event(e);
  const fail = (what, e) => { stats.errors++; event({ type: 'error', what, error: String((e && e.message) || e).slice(0, 500) }); };

  const tabIds = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).catch(() => []);
  const snapshot = (id) => ext('return api.test.snapshot(arg);', id, 15000).catch(() => null);
  const idle = (s) => !!s && (s.activity === 'stopped' || s.activity === 'background');
  const open = (id) => call('await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg }); return true;', id, 30000).catch(() => false);
  /* Closes the chat tabs of conversation `id`: the tab's own id, or the conversation api.test.tabConversations() gives
     for it (a Codex tab keeps its first id after its page moves to the thread's), the two lists in the same order. */
  const closeTab = (id) => call(`${CHAT} const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat");
    const convs = api.test.tabConversations() || [];
    const mine = tabs.filter((x, i) => x.input.uri.path.split("/")[1] === arg || (convs.length === tabs.length && convs[i] === arg));
    if (mine.length) await vscode.window.tabGroups.close(mine);
    return mine.length;`, id).catch(() => 0);
  /* A conversation's key for the supervisors' table and the plugin's tools: its engine's source id (Claude Code's and
     Codex's are their own, src/engines/registry.js) and its id. */
  const SOURCES = Object.fromEntries(require(path.join(ROOT, 'src', 'engines', 'registry.js')).ENGINES.map((d) => [d.id, d.sourceIds[0]]));
  const engineOf = (id) => (lead && lead.id === id ? 'opencode' : (convs.find((c) => c.id === id) || {}).engine || 'opencode');
  const sourceOf = (engine) => (engine === 'opencode' ? sourceId : SOURCES[engine]);
  const keyOf = (id) => `${sourceOf(engineOf(id))}:${id}`;

  /* Steady: conversation `id` of `engine`, just started, registered with Agent Tower as temporary. */
  async function markTemporary(engine, id, name) {
    if (!steady || !id) return;
    const r = await call(`${CORE} return await ap.addTemporary(arg.source, arg.id, { by: "source" });`, { source: sourceOf(engine), id }, 15000).catch((e) => ({ ok: false, reason: e.message }));
    if (!r || r.ok !== true) fail(`making ${name} temporary`, new Error((r && r.reason) || 'no answer'));
    else event({ type: 'temporary-mark', name, id });
  }

  /* The snapshot of conversation `c`, opened first when this window does not have it open: after a reload, a tab VS
     Code brought back has no page, and the window no conversation for it, until it is shown. */
  async function ready(c) {
    let s = await snapshot(c.id);
    if (s) return s;
    stats.notOpen++;
    await open(c.id);
    s = await until(() => snapshot(c.id), 30000, 500);
    return s || null;
  }

  /* Sends conversation `c` `text`; a conversation this window does not have open (a tab VS Code brought back after a
     reload has no page until it is shown) is opened first. */
  async function send(c, text) {
    try { return await ext('return api.test.send(arg.id, arg.text);', { id: c.id, text }, 30000); } catch (e) {
      if (!/not open in this window/.test(String(e.message))) throw e;
      stats.notOpen++;
      await open(c.id);
      await until(async () => (await snapshot(c.id)) || null, 30000, 500);
      return ext('return api.test.send(arg.id, arg.text);', { id: c.id, text }, 30000);
    }
  }

  /* The plan file of `c`: twelve rows, one or two of whose states change with each turn. */
  const STATES = ['todo', 'doing', 'done', 'waiting'];
  function touchPlan(c) {
    const file = path.join(plans, `${c.id}.json`);
    let plan = null;
    try { plan = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { plan = null; }
    if (!plan || !Array.isArray(plan.nodes) || !plan.nodes.length) plan = { format: 1, nodes: Array.from({ length: 12 }, (_, i) => ({ title: `Row ${i + 1} of ${c.name}`, state: i < 3 ? 'done' : 'todo' })) };
    for (let k = 0; k < r.int(1, 2); k++) {
      const row = plan.nodes[r.int(0, plan.nodes.length - 1)];
      row.state = r.pick(STATES.filter((s) => s !== row.state));
      if (row.state === 'waiting') row.waitingOn = 'build'; else delete row.waitingOn;
    }
    fs.mkdirSync(plans, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(plan));
    fs.renameSync(`${file}.tmp`, file);
  }

  /* A new conversation of `engine` in a tab: its id once its first message has been answered, or '' after a failure. */
  async function start(engine, name, first) {
    const cmd = { claude: 'agentTower.chat.newClaudeConversation', codex: 'agentTower.chat.newCodexConversation', opencode: 'agentTower.chat.newConversation' }[engine];
    const known = ((await tabIds()) || []).map((x) => x.id);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await call(`await vscode.commands.executeCommand(${JSON.stringify(cmd)}); return true;`, undefined, 60000);
    const tab = await until(async () => ((await tabIds()) || []).find((x) => x.active && !known.includes(x.id)) || null, 60000, 500);
    if (!tab) throw new Error(`${name}: no new tab after ${cmd}`);
    const sel = `body[data-conversation=${JSON.stringify(tab.id)}] #input`;
    /* The page once it says its state (body data-status), as test/vscode/chat/lib/typing-lag.js open() waits for it:
       before that a Codex page does not send. */
    const f = await until(async () => {
      for (const fr of ctx.page.frames()) {
        try { if (await fr.$(sel) && await fr.evaluate(() => !!document.body.dataset.status)) return fr; } catch (_) { /* not ready */ }
      }
      return null;
    }, 60000, 500);
    if (!f) throw new Error(`${name}: the new tab's page did not come`);
    /* The first message goes through the page, as the user's would: a new Codex conversation starts its thread with it
       and its page loads again under the thread's id. Enter is pressed again while the words stay in the box. */
    await f.fill('#input', first);
    await f.press('#input', 'Enter');
    for (let k = 0; k < 5; k++) {
      await sleep(2000);
      const stays = await f.evaluate((w) => (document.getElementById('input') || {}).value === w, first).catch(() => false);
      if (!stays) break;
      await f.press('#input', 'Enter').catch(() => {});
    }
    /* Its id: the tab's, or the one its page shows once the first message has gone (a Codex page moves to its
       thread's id), whichever no conversation opened before has, once it has answered. */
    const taken = new Set([...convs.map((c) => c.id), lead ? lead.id : ''].filter(Boolean));
    let last = null;
    const id = await until(async () => {
      const ids = [tab.id];
      for (const fr of ctx.page.frames()) {
        try { const v = await fr.evaluate(() => (document.getElementById('input') ? document.body.dataset.conversation || '' : '')); if (v && !ids.includes(v)) ids.push(v); } catch (_) { /* not a page */ }
      }
      for (const cid of ids.filter((x) => !taken.has(x))) {
        const s = await snapshot(cid);
        if (s) last = { id: cid, activity: s.activity, lastReplyAt: s.lastReplyAt, waitingFor: s.waitingFor };
        if (s && idle(s) && s.lastReplyAt) return cid;
      }
      return null;
    }, 120000, 1000);
    if (!id) {
      const pageNow = await f.evaluate(() => ({ status: document.body.dataset.status, conversation: document.body.dataset.conversation,
        box: (document.getElementById('input') || {}).value, log: (document.getElementById('log') || { innerText: '' }).innerText.slice(-600) })).catch((e) => ({ error: e.message }));
      throw new Error(`${name}: its first message was not answered in two minutes: ${JSON.stringify({ last, page: pageNow })}`);
    }
    await markTemporary(engine, id, name);
    await ext('return api.test.rename(arg.id, arg.title);', { id, title: name }).catch((e) => fail(`renaming ${name}`, e));
    event({ type: 'opened', engine, name, id });
    return id;
  }

  /* Opens the conversations, the lead, and puts the supervisors' table and the scheduled task in place. */
  async function setup() {
    sourceId = (await ext('return api.test.source.id;').catch(() => '')) || 'opencode';
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted };`, ctx.folder).catch((e) => ({ error: String(e.message) }));
    event({ type: 'trust', trust });
    const leadId = await start('opencode', 'Lead', FIRSTS.lead);
    lead = { id: leadId, engine: 'opencode', name: 'Lead', len: 0 };
    for (const [engine, n] of Object.entries(CONVERSATIONS)) {
      for (let i = 1; i <= n; i++) {
        const name = `${{ claude: 'Claude', codex: 'Codex', opencode: 'OpenCode' }[engine]} ${i}`;
        try {
          const id = await start(engine, name, FIRSTS[engine]);
          convs.push({ id, engine, name, turns: 0, len: 0, nextAt: 0, sentAt: 0, waiting: false, held: false });
        } catch (e) { fail(`opening ${name}`, e); }
      }
    }
    await writeTable();
    await putSchedule().catch((e) => fail('the scheduled task', e));
    const t0 = Date.now();
    for (const c of convs) { c.nextAt = t0 + r.int(TURN_MS[0], TURN_MS[1]) / 2; touchPlan(c); }
    timers.relay = t0 + RELAY_MS; timers.message = t0 + MESSAGE_MS; timers.churn = t0 + CHURN_MS; timers.gate = t0 + GATE_MS;
    return { lead: lead.id, conversations: convs.map((c) => ({ id: c.id, engine: c.engine, name: c.name })) };
  }

  /* The supervisors' table, as the Supervisor panel writes it (test/vscode/chat/lib/supervisors.js): the lead manages
     every conversation under load. */
  async function writeTable() {
    const where = await call('const p = require("path"), os = require("os"); return p.join(process.env.AGENT_WORK_PLAN_HOME || p.join(os.homedir(), ".agent-work-plan"), "supervisors");');
    fs.mkdirSync(where, { recursive: true });
    const lk = keyOf(lead.id);
    const manages = convs.map((c) => keyOf(c.id));
    const table = { version: 5,
      stewards: { [lk]: { manages, at: Date.now(), title: 'Lead', names: Object.fromEntries(convs.map((c) => [keyOf(c.id), c.name])),
        paths: Object.fromEntries(convs.map((c) => [keyOf(c.id), path.join(plans, `${c.id}.json`)])) } },
      leads: Object.fromEntries(manages.map((k) => [k, { lead: lk, term: 1, at: Date.now(), why: 'first' }])), tickets: {} };
    const file = path.join(where, 'stewards.json');
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(table));
    fs.renameSync(`${file}.tmp`, file);
    event({ type: 'supervisors', file, lead: lk, manages: manages.length });
  }

  /* A scheduled task that sends the first OpenCode conversation a prompt every 15 minutes. Written again, its revision
     one more, when that conversation is replaced (steady); its state file is written only the first time. */
  async function putSchedule() {
    const target = schedule ? schedule.target : convs.find((c) => c.engine === 'opencode');
    if (!target) return;
    const { machineId, machineLabel } = require(path.join(ROOT, 'src', 'schedules', 'machine.js'));
    const { FORMAT, writerStamp } = require(path.join(ROOT, 'src', 'schedules', 'format.js'));
    const base = path.join(ctx.home, '.agent-tower');
    const tasks = path.join(base, 'schedules', 'tasks');
    for (const d of [base, path.join(base, 'schedules'), tasks]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
    const id = 'a1b2c3d4e5f6';
    const at = Date.now();
    const revision = schedule ? schedule.revision + 1 : 1;
    const createdAt = schedule ? schedule.createdAt : at;
    const cwd = fs.realpathSync(ctx.folder);
    const write = (f, doc) => fs.writeFileSync(`${f}.tmp`, `${JSON.stringify({ ...doc, format: FORMAT, writer: writerStamp() }, null, 1)}\n`, { mode: 0o600 });
    const file = path.join(tasks, `${id}.json`);
    write(file, { id, revision, name: 'Every quarter hour', machine: machineId(), machineLabel: machineLabel(),
      target: { kind: 'conversation', key: `opencode:${target.id}`, engine: 'opencode', sessionId: target.id, cwd, title: target.name },
      prompt: 'Reply with only the word scheduled.', schedule: { type: 'cron', cron: '*/15 * * * *' }, tz: 'UTC', catchUp: false, expiresAt: null, whenClosed: false,
      permission: { recorded: '' }, maxRunMinutes: 30, createdBy: { kind: 'user' }, approval: { state: 'approved', revision, at }, trust: { trusted: true, realPath: cwd, at },
      createdAt, updatedAt: at });
    fs.renameSync(`${file}.tmp`, file);
    if (!schedule) {
      const state = path.join(tasks, `${id}.state.json`);
      write(state, { status: 'active', pausedReason: null, nextDueAt: 0, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });
      fs.renameSync(`${state}.tmp`, state);
    }
    schedule = { target, revision, createdAt };
    ctx.scheduleRuns = () => { try { return fs.readdirSync(path.join(tasks, `${id}.runs`)).length; } catch (_) { return 0; } };
    event({ type: 'scheduled', task: id, target: target.name, revision, conversation: target.id });
  }

  /* Steady: conversation `c` (or the lead, `c` null) replaced by a new one of its agent under its name; resolves
     false when the new one did not open, the old one then going on. */
  async function rotate(c) {
    const old = c ? c.id : lead.id;
    const engine = c ? c.engine : 'opencode';
    const name = c ? c.name : 'Lead';
    let id = '';
    try { id = await start(engine, name, c ? FIRSTS[engine] : FIRSTS.lead); } catch (e) { fail(`replacing ${name}`, e); return false; }
    await closeTab(old);
    if (c) { c.id = id; c.len = 0; c.sentAt = 0; c.stuck = false; } else lead = { id, engine: 'opencode', name: 'Lead', len: 0 };
    stats.rotated++;
    await writeTable().catch((e) => fail('the supervisors\' table', e));
    if (c) touchPlan(c);
    if (c && schedule && schedule.target === c) await putSchedule().catch((e) => fail('the scheduled task', e));
    event({ type: 'rotated', name, from: old, to: id });
    return true;
  }

  /* One conversation's turn, when it is due and idle. */
  async function turn(c, now) {
    const s = await ready(c);
    if (!idle(s)) {
      if (c.sentAt && now - c.sentAt > STUCK_MS && !c.stuck) { c.stuck = true; stats.stuck++; event({ type: 'stuck', name: c.name, activity: s && s.activity, waitingFor: s && s.waitingFor }); }
      c.nextAt = now + 30000;
      return;
    }
    c.stuck = false;
    if (steady && c.len >= steady.turns) {
      await rotate(c);
      c.nextAt = Date.now() + r.int(TURN_MS[0], TURN_MS[1]) / 2;
      return;
    }
    const hour = Math.floor(now / 3600000);
    if (bgHour.hour !== hour) { bgHour.hour = hour; bgHour.n = 0; }
    let pick = pickWeighted(r, TURNS[c.engine]);
    if (pick.kind === 'background' && bgHour.n >= BACKGROUND_PER_HOUR) pick = TURNS[c.engine][0];
    if (pick.kind === 'background') { bgHour.n++; stats.background++; }
    c.turns++;
    const text = pick.text(c.turns, r);
    await send(c, text);
    c.len++;
    c.sentAt = now;
    stats.turns[c.engine]++;
    touchPlan(c);
    event({ type: 'turn', name: c.name, engine: c.engine, n: c.turns, text: text.slice(0, 80) });
    c.nextAt = now + r.int(TURN_MS[0], TURN_MS[1]);
  }

  /* The lead passes `text` to conversation `c` with supervise_relay; resolves once the lead's turn has ended. */
  async function relay(c, text) {
    await ready(lead);
    const ls = await until(async () => { const s = await snapshot(lead.id); return idle(s) ? s : null; }, 60000, 1000);
    if (!ls) throw new Error(`the lead was not idle in a minute: ${JSON.stringify(await snapshot(lead.id))}`.slice(0, 400));
    const t0 = Date.now();
    await send(lead, `Use the supervise_relay tool to pass ${keyOf(c.id)} this message: ${text}`);
    lead.len++;
    c.len++;
    stats.relays++;
    event({ type: 'relay', to: c.name, text: text.slice(0, 80) });
    return t0;
  }
  const relayText = (n) => `Run the checks again, relay ${n}; answer with the single word checked.\nReply with only the word checked.`;

  /* Conversation `a` (OpenCode) sends conversation `b` a message with message_conversation. */
  async function message(a, b, n) {
    await send(a, `Use the message_conversation tool to send ${keyOf(b.id)} this message: Message ${n} from ${a.name}; answer with the single word noted.\nReply with only the word noted.`);
    a.len++;
    b.len++;
    stats.messages++;
    event({ type: 'message', from: a.name, to: b.name });
  }

  /* Two tabs closed and opened again, a conversation in the chat sidebar, and a temporary one from the session list. */
  async function churn() {
    stats.churn++;
    const free = convs.filter((c) => !c.held);
    for (let k = 0; k < 2 && free.length; k++) {
      const c = free.splice(r.int(0, free.length - 1), 1)[0];
      await closeTab(c.id);
      await sleep(3000);
      await open(c.id);
      stats.reopened++;
      event({ type: 'reopened', name: c.name });
    }
    try {
      await call('await vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar"); return true;', undefined, 30000);
      const sid = await until(async () => { const sb = await ext('return api.test.sidebar();').catch(() => null); return sb && sb.current ? sb.current : null; }, 30000, 500);
      if (sid) {
        await ext('return api.test.send(arg.id, arg.text);', { id: sid, text: 'Say: a word from the sidebar' }, 30000).catch((e) => fail('the sidebar conversation\'s message', e));
        await until(async () => idle(await snapshot(sid)) || null, 30000, 1000);
        await markTemporary('opencode', sid, 'the sidebar conversation');
      }
      await call('await vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation"); return true;', undefined, 30000).catch(() => {});
      await call('await vscode.commands.executeCommand("workbench.action.closeSidebar"); return true;').catch(() => {});
      stats.sidebar++;
      event({ type: 'sidebar', id: sid || '' });
    } catch (e) { fail('the sidebar conversation', e); }
    try { await temporary(); } catch (e) { fail('the temporary conversation', e); }
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  }

  /* A temporary conversation from the session list's New bar (its hourglass, then New in tab), a message, its tab
     closed; Agent Tower deletes it some minutes later. */
  async function temporary() {
    const sl = require('../vscode/chat/lib/session-list').create({ page: ctx.page, call, until, sleep });
    if (!await sl.show()) throw new Error('the session list did not open');
    const before = ((await tabIds()) || []).map((x) => x.id);
    const temp = sl.sl.locator('.sl-new-temp');
    if (!await until(() => temp.evaluate((b) => !b.disabled).catch(() => false), 15000)) throw new Error('the hourglass could not be pressed');
    await temp.click();
    await sl.sl.locator('.sl-new-half[data-where="tab"]').click();
    const tab = await until(async () => ((await tabIds()) || []).find((x) => x.active && !before.includes(x.id)) || null, 30000, 500);
    if (!tab) throw new Error('no tab for the temporary conversation');
    await ext('return api.test.send(arg.id, arg.text);', { id: tab.id, text: 'Say: a question for a moment' }, 30000);
    await until(async () => { const s = await snapshot(tab.id); return s && idle(s) && s.lastReplyAt ? s : null; }, 60000, 1000);
    await closeTab(tab.id);
    stats.temporary++;
    event({ type: 'temporary', id: tab.id });
  }

  /* Opens every gate of the Claude Code background turns for a moment, which ends the commands they left running. */
  async function gates() {
    const dir = ctx.gates;
    const names = Array.from({ length: 60 }, (_, i) => `task-end-${i + 1}`);
    for (const n of names) fs.writeFileSync(path.join(dir, n), 'completed');
    await sleep(3000);
    for (const n of names) { try { fs.unlinkSync(path.join(dir, n)); } catch (_) { /* gone */ } }
    stats.gates++;
  }

  /* Runs what is due at `now`, one action at a time. `held` conversations (a probe waits on one) get no turn. */
  async function due(now) {
    for (const c of convs) {
      if (c.held || now < c.nextAt) continue;
      try { await turn(c, Date.now()); } catch (e) { fail(`${c.name}'s turn`, e); c.nextAt = Date.now() + 60000; }
    }
    if (steady && lead && lead.len >= steady.turns && idle(await ready(lead))) await rotate(null);
    if (now >= timers.relay) {
      timers.relay = now + RELAY_MS;
      const free = convs.filter((c) => !c.held);
      for (let k = 0; k < r.int(1, 2) && free.length; k++) {
        const c = free.splice(r.int(0, free.length - 1), 1)[0];
        try { await relay(c, relayText(stats.relays + 1)); } catch (e) { fail(`relaying to ${c.name}`, e); }
      }
    }
    if (now >= timers.message) {
      timers.message = now + MESSAGE_MS;
      const senders = convs.filter((c) => c.engine === 'opencode' && !c.held);
      const a = senders.length ? r.pick(senders) : null;
      const others = convs.filter((c) => a && c !== a && !c.held);
      if (a && others.length) {
        const s = await ready(a);
        if (idle(s)) { try { await message(a, r.pick(others), stats.messages + 1); } catch (e) { fail(`${a.name}'s message`, e); } }
      }
    }
    if (now >= timers.gate) { timers.gate = now + GATE_MS; try { await gates(); } catch (e) { fail('the background gates', e); } }
    if (now >= timers.churn) { timers.churn = now + CHURN_MS; try { await churn(); } catch (e) { fail('the tab churn', e); } }
    if (ctx.scheduleRuns) stats.scheduled = ctx.scheduleRuns();
  }

  return { setup, due, stats, conversations: convs, relay, relayText, send, snapshot, ready, idle, open, closeTab, keyOf, get lead() { return lead; } };
}

module.exports = { create, channels, CONVERSATIONS, TURNS, TURN_MS, RELAY_MS, MESSAGE_MS, CHURN_MS, GATE_MS, FIRSTS, longReply };
