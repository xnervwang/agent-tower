// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisor-failed-turn step, on the fake backend: Agent Tower tells a lead that a conversation it leads ended its
 * turn with an error and has started none since (src/supervisors/notices.js `failed`). Two of this extension's
 * conversations are open, "Error lead" and "Nightly port", and the supervisors' table in Agent Tower's folder of this
 * window makes Error lead the lead of Nightly port, whose plan has a row in progress. The user types in Nightly port a
 * message whose turn the provider fails, as OpenCode's engine ends it (the fake backend's "Fail with a model the provider
 * does not serve."). Its chat page hands that turn's end to Agent Tower (chat/index.js, src/supervisors/window-events.js),
 * and once the wait has passed, shortened in this window's extension host with AGENT_TOWER_CHAT_TEST_FAILED_GRACE_MS,
 * Error lead gets one notice that quotes the first line of the error and names the row in progress. Error lead's page
 * shows it as a line of the program's, and no second notice comes for the same turn.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../../../src/files');
const { ownTabsClosed } = require('./own-tabs');

const SCHEME = 'agenttowerchat-session:';
const EDITOR = '#workbench\\.parts\\.editor';
const CORE = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower;';
/* Agent Tower keeps allConversations() current only while something listens. */
const LISTEN = `${CORE} const g = globalThis.__agentTowerChatFailedTurnTest = globalThis.__agentTowerChatFailedTurnTest || {};
  if (!g.sub) g.sub = ap.onDidChangeAllConversations(() => {}); return true;`;
const UNLISTEN = 'const g = globalThis.__agentTowerChatFailedTurnTest; if (g && g.sub) { g.sub.dispose(); g.sub = null; } return true;';
/* The wait before the lead is told, in place of notices.js FAILED_MS, read beside AGENT_TOWER_CHAT_TEST_CONTROL. */
const GRACE = 'process.env.AGENT_TOWER_CHAT_TEST_FAILED_GRACE_MS = arg; return process.env.AGENT_TOWER_CHAT_TEST_CONTROL || "";';
const UNGRACE = 'delete process.env.AGENT_TOWER_CHAT_TEST_FAILED_GRACE_MS; return true;';
const FAIL = 'Fail with a model the provider does not serve.';
const ERROR = 'The provided model identifier is invalid. (fake backend)';
const ROW = 'Port the parser';
const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* t: { page, call, ext, check, shot, until, sleep, frameWith, front, folder, home } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, front } = t;
  const inFront = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, { part: EDITOR, ...opts }); };
  const listed = async (id) => ((await ext('return api.test.source.listConversations();')) || []).find((c) => c.sessionId === id) || null;
  const idle = (f) => until(() => f.evaluate(() => document.body.dataset.status === 'idle' || null), 30000);
  const say = async (f, text) => {
    await f.fill('#input', text);
    await f.press('#input', 'Enter');
    await until(() => f.evaluate((w) => [...document.querySelectorAll('#log .msg.user .bubble')].some((b) => b.textContent === w) || null, text), 15000);
    return idle(f);
  };
  const fresh = async (title) => {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    await sleep(1500);
    const f = await frameWith(page, '#input', 30000);
    const id = f ? await until(async () => (await inFront()) || null, 10000) : '';
    if (!f || !id) return { f, id };
    await say(f, 'Reply with only the word ready.');
    await ext('return api.test.rename(arg.id, arg.title);', { id, title });
    await until(async () => ((await listed(id)) || {}).title === title || null, 10000);
    return { f, id };
  };
  const frameOf = async (id) => { await front(`${SCHEME}/${id}`); await until(async () => ((await inFront()) === id ? true : null), 10000); return frameWith(page, '#input', 10000); };

  const where = await call('const p = require("path"), os = require("os"); return { dir: p.join(process.env.AGENT_WORK_PLAN_HOME || p.join(os.homedir(), ".agent-work-plan"), "supervisors"), home: os.homedir() };');
  check(!!where && where.dir.startsWith(where.home), "Agent Tower's supervisors folder is under the window's own home", where);
  if (!where || !where.dir.startsWith(where.home)) return;
  const tableFile = path.join(where.dir, 'stewards.json');
  const plans = path.join(t.home, 'plans');

  // F1. The two conversations, the table and the plan.
  const lead = await fresh('Error lead');
  const port = await fresh('Nightly port');
  check(!!lead.id && !!port.id && lead.id !== port.id, 'two conversations open, named Error lead and Nightly port', { lead: lead.id, port: port.id });
  if (!lead.id || !port.id) return;
  const X = lead.id, Y = port.id;
  const OC = (await ext('return api.test.source.id;')) || 'opencode';
  const leadKey = `${OC}:${X}`, portKey = `${OC}:${Y}`;
  fs.mkdirSync(plans, { recursive: true });
  fs.writeFileSync(path.join(plans, `${Y}.json`), JSON.stringify({ format: 1, nodes: [{ title: ROW, state: 'doing' }, { title: 'Run the parser tests', state: 'todo' }] }));
  fs.mkdirSync(where.dir, { recursive: true });
  /* Written as the extension writes it, so that on Windows a rename refused while the extension reads the table is tried
     again. */
  writeAtomic(tableFile, JSON.stringify({ version: 5,
    stewards: { [leadKey]: { manages: [portKey], at: Date.now(), title: 'Error lead', names: { [portKey]: 'Nightly port' }, paths: { [portKey]: path.join(plans, `${Y}.json`) } } },
    leads: { [portKey]: { lead: leadKey, term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
  await call(LISTEN);
  const control = await call(GRACE, '3000');
  check(control === '1', "this window's extension host runs with the window tests' test control, which lets the step shorten the wait", control);
  try {
    const seen = await until(async () => {
      const all = await call(`${CORE} return ap.allConversations().filter((c) => c.sessionId === arg.x || c.sessionId === arg.y).map((c) => c.supervises === true);`, { x: X, y: Y });
      return Array.isArray(all) && all.length === 2 && all.every(Boolean) ? all : null;
    }, 20000);
    check(!!seen, "Agent Tower lists both conversations, which can supervise", seen);
    /* Two passes of the supervisors service see the table. */
    await sleep(7000);

    /* What the fake backend recorded of a conversation: the messages it got. */
    const eventsOf = (id) => { try { return ((JSON.parse(fs.readFileSync(path.join(t.home, 'fake-backend.json'), 'utf8')).sessions[id] || {}).events) || []; } catch (_) { return []; } };
    const gotMessages = (id, re) => eventsOf(id).filter((e) => e.type === 'userMessage' && re.test(String(e.text || ''))).map((e) => String(e.text));
    const failedRe = new RegExp(`^- "Nightly port" \\(${escaped(portKey)}\\) ended its last turn with an error at (\\d\\d:\\d\\d) UTC, (\\d+) minutes? ago, `
      + `and no turn has started since: "${escaped(ERROR)}"\\. Rows of its plan still in progress: 1 "${escaped(ROW)}"\\. See whether it should try again\\.$`, 'm');
    check(gotMessages(X, failedRe).length === 0, 'Error lead has no such notice before the turn fails', gotMessages(X, failedRe));

    // F2. The turn the user starts in Nightly port fails.
    const pf = await frameOf(Y);
    await pf.fill('#input', FAIL);
    await pf.press('#input', 'Enter');
    const ended = await until(() => eventsOf(Y).find((e) => e.type === 'turnEnd' && e.reason === 'error') || null, 30000);
    await idle(pf);
    check(!!ended && ended.error && ended.error.message === ERROR, "Nightly port's turn ends with the provider's error", ended);

    // F3. Error lead is told once the wait has passed.
    const told = await until(() => gotMessages(X, failedRe)[0] || null, 90000);
    check(!!told && told.startsWith('Supervisor notice from Agent Tower, not a message from the user.'),
      'Error lead gets a notice that Nightly port\'s turn ended with an error, quoting its first line and naming the row in progress', told || eventsOf(X).filter((e) => e.type === 'userMessage').map((e) => e.text).slice(-3));
    const lf = await frameOf(X);
    const lastSysLine = () => lf.evaluate(() => { const l = [...document.querySelectorAll('#log .sys-line, #log details.tower-notice')].pop(); return l ? l.textContent : ''; }).catch(() => '');
    const line = await until(async () => { const l = await lastSysLine(); return l.includes('"Nightly port"') && /ended its last turn with an error/.test(l) ? l : null; }, 20000) || await lastSysLine();
    check(line.includes('"Nightly port"') && /ended its last turn with an error at \d\d:\d\d\b/.test(line) && !/ UTC\b/.test(line),
      "Error lead's page shows that notice as a line of the program's, its time in the reader's own time rather than the UTC written for the model", line);
    await idle(lf);
    await lf.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; }).catch(() => {});
    await picture('sf1-failed-turn-notice', { features: ['supervisor notices', 'failed turn'],
      expect: 'The Error lead chat tab. Near the end of its log, a small line of the program\'s across the log, from Supervisor notice from Agent Tower, saying that "Nightly port" ended its last turn with an error, and a short reply of Error lead\'s under it. No error notice in this tab.' });
    /* Past the minute after that notice, the next pass that may send to Error lead (notices.js GAP_MS). */
    await sleep(70000);
    check(gotMessages(X, failedRe).length === 1, 'and is not told again of the same failed turn', gotMessages(X, failedRe).length);
  } finally {
    await call(UNGRACE).catch(() => {});
    writeAtomic(tableFile, JSON.stringify({ version: 5, stewards: {}, leads: {}, tickets: {} }));
    await call(UNLISTEN).catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run) };
