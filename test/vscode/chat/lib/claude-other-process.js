// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Another process that has a Claude Code conversation open, on Linux, in a window of its own whose Claude Code channel
 * is the stand-in claude program (helper/claude-stand-in.js) and whose conversations run in the window:
 *
 *   - A claude -p run on a conversation no tab of the window shows, named by a session record as Claude Code writes one
 *     (entrypoint sdk-cli, its start in startedAt): the session list's hover says how long it has run, and with the
 *     pointer left on the row that time goes on, though nothing the engine lists changes (src/process-lines.js
 *     detailNow). The engine lists the row again only when something changes or a minute after it last did, so before
 *     this the hover kept the time of that listing.
 *   - "Release notes", open in a tab with its program in Agent Tower, whose plan records background work in that
 *     program, and a terminal's claude on the same conversation that listens on the inbox socket its session record
 *     names. Its lead's Supervisor panel offers Stop the old process for Agent Tower's program, which started first; the
 *     button stops it, and the message listing the background work that stopped with it, which Agent Tower's engine
 *     cannot deliver while the terminal has the conversation open, reaches the terminal's process through its inbox
 *     socket as one line of a user message (src/supervisors/process-stop.js tellAbout, post). The lead is told of the
 *     stop and not that the message did not reach the conversation.
 *   - Then a message in Release notes' tab, which would start Agent Tower's program while the terminal's claude still has
 *     the conversation open, waits: its line says so at once, and a couple of seconds later it is Claude Code's notice
 *     for a session open somewhere else, with the panel's caution and Open here anyway. The button starts Agent Tower's
 *     program anyway, the message goes and its turn plays, and the notice goes (conversation.js openHereAnyway()). The
 *     message plays a turn of one word whose answer has an id of its own (stand-in-turns/claude-open-here-word.js): the
 *     stand-in numbers its replies and calls from one again in each process it runs, so a full turn in the new process
 *     would take the first turn's ids and the page would join the two.
 *
 * The window, its home and its processes are this step's own; the stand-ins for the other processes are small node
 * programs this step starts and stops.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const { pointerAway } = require('./pointer-away');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { TURN } = require('../helper/claude-stand-in');
const SOURCE = 'claude-code';
const CORE = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower;';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const WORK = { id: 'bwatch7', type: 'local_bash', description: 'Watch the release build' };
/* A process that only waits; and one that also takes what is written to the inbox socket it is given, into a file. */
const IDLE = 'setInterval(() => {}, 1e9);';
const INBOX = `const net = require('net'), fs = require('fs'); const [sock, out] = process.argv.slice(1);
net.createServer((c) => { let b = ''; c.on('data', (d) => { b += d; }); c.on('end', () => fs.appendFileSync(out, b)); }).listen(sock, () => fs.writeFileSync(out + '.ready', '1'));
setInterval(() => {}, 1e9);`;

const alive = (pid) => { try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return s.slice(s.lastIndexOf(')') + 2)[0] !== 'Z'; } catch (_) { return false; } };
const lines = (file) => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; } };
/* The seconds a "running for" time says: "45s", "1m 5s". */
const secondsOf = (t) => { const m = /running for (?:(\d+)m )?(\d+)s/.exec(t || ''); return m ? Number(m[1] || 0) * 60 + Number(m[2]) : -1; };

/* t: { check, shot, until, sleep, frameWith, open, home, folder, env, log }: open() a window of this step's own on
   home `home` with environment `env`, as lib/window.js open() returns it with ext() for the chat's handle; `log` the
   stand-in's log of the window's channel. */
async function run(t) {
  const { check, shot, until, sleep, frameWith, home, folder, env, log } = t;
  if (process.platform !== 'linux') { console.log('  note  claude-other-process runs on Linux: the session records\' process starts are read from /proc'); return; }
  const { startOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'processes.js'));
  const { pidDomain } = require(path.join(ROOT, 'src', 'engines', 'claude', 'machine.js'));
  const supervisors = path.join(home, '.agent-work-plan', 'supervisors');
  const claudeDir = path.join(home, '.claude');
  const sessionsDir = path.join(claudeDir, 'sessions');
  /* The inbox socket's path is kept short: a Unix socket's path has room for about a hundred bytes. */
  let base = fs.mkdtempSync(path.join(os.tmpdir(), 'atop-'));
  if (base.length > 60) base = fs.mkdtempSync('/tmp/atop-');
  const kids = [];
  let w = null;
  const start = (code, args = []) => { const c = cp.spawn(process.execPath, ['-e', code, ...args], { stdio: 'ignore' }); kids.push(c); return c; };
  const record = (pid, o) => {
    fs.mkdirSync(sessionsDir, { recursive: true });
    fs.writeFileSync(path.join(sessionsDir, `${pid}.json`), JSON.stringify({ pid, cwd: folder, startedAt: Date.now(), kind: 'interactive', procStart: startOf(pid),
      pidDomain: pidDomain(), version: '2.1.347', ...o }));
  };
  const programsOf = (id) => lines(log).filter((l) => Array.isArray(l.args) && l.args.includes('--input-format') && l.args.includes(id)).map((l) => l.pid);
  const pageOf = async (b, id) => {
    for (const f of b.page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const tabs = (b) => b.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], label: x.label, active: x.isActive }));`);
  const say = async (f, words) => {
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
    return !!await until(() => f.evaluate((closing) => (document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes(closing)) || null, TURN.closing), 60000, 500);
  };
  const fresh = async (b, words) => {
    const known = ((await tabs(b)) || []).map((x) => x.id);
    await b.call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");').catch(() => {});
    const id = await until(async () => { const x = ((await tabs(b)) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    const f = id ? await until(() => pageOf(b, id), 30000) : null;
    return f && await say(f, words) ? { id, f } : null;
  };
  const rowOf = async (id) => ((await w.ext('return api.test.sessions();').catch(() => null)) || []).find((r) => r.id === id) || null;
  try {
    // OP1. A window of its own, with three conversations, each with a turn of the stand-in.
    w = await t.open();
    const trust = await w.call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);`, folder);
    if (!check(!!trust && trust.trusted, 'claude-other-process: the workspace folder is trusted for Claude Code', trust)) return;
    const runs = await fresh(w, 'Summarize the parser.');
    const notes = runs ? await fresh(w, 'Show me the three calls.') : null;
    const lead = notes ? await fresh(w, 'Reply when you are told something.') : null;
    if (!check(!!runs && !!notes && !!lead, 'claude-other-process: three Claude Code conversations open in tabs of their own and each plays the stand-in\'s turn',
      { runs: !!runs, notes: !!notes, lead: !!lead })) return;
    const P = runs.id, C = notes.id, L = lead.id;
    await w.ext('return api.test.rename(arg.id, arg.title);', { id: P, title: 'Parser summary' }).catch(() => {});
    await w.ext('return api.test.rename(arg.id, arg.title);', { id: C, title: 'Release notes' }).catch(() => {});
    await w.ext('return api.test.rename(arg.id, arg.title);', { id: L, title: 'Stop lead' }).catch(() => {});

    // OP2. Parser summary's tab closed, a claude -p run goes on with it; the session list's hover says how long it has run.
    await w.call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', P);
    /* Its program in the window ends as the tab closes, or once idle a while later; the hover below is the same either way. */
    await until(() => (programsOf(P).every((pid) => !alive(pid)) ? true : null), 30000, 250);
    const runP = start(IDLE);
    await until(() => (alive(runP.pid) ? true : null), 5000, 50);
    record(runP.pid, { sessionId: P, entrypoint: 'sdk-cli', status: 'busy', statusUpdatedAt: Date.now() });
    const from = Date.now();
    await w.call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;');
    const sl = await until(async () => { for (const f of w.page.frames()) { try { if (await f.evaluate(() => !!document.querySelector('.sl-root .sl-new'))) return f; } catch (_) { /* not it */ } } return null; }, 30000);
    const rowSel = `.sl-row[data-key='${JSON.stringify([SOURCE, P])}']`;
    const listed = sl ? await until(() => sl.evaluate((s) => !!document.querySelector(s) || null, rowSel), 30000, 250) : null;
    if (!check(!!listed, 'claude-other-process: the session list lists Parser summary', {
      list: !!sl, engine: await rowOf(P).then((r) => r && { title: r.title, cwd: r.cwd, elsewhere: r.elsewhere, procs: r.procs }).catch(() => null),
      rows: sl ? await sl.evaluate(() => [...document.querySelectorAll('.sl-row')].map((r) => [r.dataset.key, (r.querySelector('.sl-title') || {}).textContent,
        (r.closest('.sl-section') || { dataset: {} }).dataset.key])).catch((e) => String(e)) : null })) return;
    const hoverText = () => sl.evaluate(() => { const x = document.querySelector('.sl-hover'); return x && !x.classList.contains('sl-hidden') ? x.textContent : ''; }).catch(() => '');
    /* For the report when the list or hover checks below fail: what the engine and the session list hold of the row,
       and which row is under the pointer. */
    let hoveredAt = null;
    const seen = async () => ({ hover: await hoverText(), hoveredAt, runP: { pid: runP.pid, alive: alive(runP.pid) }, programs: programsOf(P).map((pid) => [pid, alive(pid)]), tabs: await tabs(w).catch(() => null),
      engine: await rowOf(P).then((r) => r && { live: r.live, status: r.status, elsewhere: r.elsewhere, procs: r.procs }).catch((e) => String(e)),
      list: await sl.evaluate(() => [...document.querySelectorAll('.sl-row')].map((r) => { const b = r.getBoundingClientRect();
        return [(r.closest('.sl-section') || { dataset: {} }).dataset.key, r.dataset.key, (r.querySelector('.sl-title') || {}).textContent, Math.round(b.top), Math.round(b.height), r.className, r.matches(':hover')]; })).catch((e) => String(e)) });
    /* The row was listed while its tab was open. The tab's closing and the claude -p run reach the list in a later
       listing, seconds later on a loaded machine: Recently closed, hidden while it is empty, then shows above Ungrouped
       and holds a row for the conversation, and its row outside Recently closed is drawn as open elsewhere. A pointer
       put on that row before then would end up on the row below once Recently closed pushes the rows down, so the
       pointer goes to that row only once the list shows both changes. */
    const settled = await until(() => sl.evaluate((s) => (!!document.querySelector(`.sl-section[data-key="closed"]:not(.sl-hidden) ${s}`)
      && [...document.querySelectorAll(`.sl-section:not([data-key="closed"]) ${s}`)].some((r) => r.classList.contains('sl-elsewhere'))) || null, rowSel).catch(() => null), 30000, 250);
    if (!check(!!settled, 'claude-other-process: the session list puts Parser summary under Recently closed and draws its row open elsewhere', settled ? {} : await seen())) return;
    /* The row outside Recently closed, its section opened when it is folded. */
    const target = sl.locator(`.sl-section:not([data-key="closed"]) ${rowSel}`).first();
    const folded = await target.evaluate((r) => { const s = r.closest('.sl-section'); return s && !s.classList.contains('sl-open') ? s.dataset.key : ''; }).catch(() => '');
    if (folded) await sl.locator(`.sl-section[data-key="${folded}"] > .sl-head`).first().click();
    await target.hover();
    hoveredAt = await target.boundingBox().catch(() => null);
    const first = await until(async () => { const h = await hoverText(); return /Runs in a claude -p run/.test(h) && secondsOf(h) >= 0 ? h : null; }, 20000, 250);
    check(!!first && new RegExp(`pid ${runP.pid}, running for \\d+s`).test(first), 'claude-other-process: Parser summary\'s hover says a claude -p run has it, with its pid and how long it has run',
      first ? { hover: first } : await seen());
    /* With the pointer left on the row, the time goes on as the list is drawn again (its tick every 30 s), before the
       engine lists the row again, which it does a minute after it last did: to 20 s at least, and past what the hover
       first said. */
    const floor = Math.max(20, secondsOf(first) + 1);
    const later = await until(async () => { const h = await hoverText(); return secondsOf(h) >= floor ? h : null; }, Math.max(1000, 55000 - (Date.now() - from)), 500);
    const firstSeconds = secondsOf(first), laterSeconds = secondsOf(later);
    check(!!later && laterSeconds > firstSeconds && laterSeconds <= Math.round((Date.now() - from) / 1000) + 2,
      'claude-other-process: with the pointer left on the row, the hover\'s "running for" goes on with the time, within the minute before the engine lists the row again',
      { first: firstSeconds, later: laterSeconds, seconds: Math.round((Date.now() - from) / 1000), hover: later || await hoverText() });
    await shot('claude-other-process-01-running-for', { on: w.page, part: SIDEBAR, features: ['claude other process running for'],
      expect: `The session list in the side bar, its pointer on the row of Parser summary, dimmed as open elsewhere, and the hover box under it. The box says "Runs in a claude -p run" and under it "pid ${runP.pid}, running for ${laterSeconds}s" or a little more, not "running for 0s" or "running for 1s".` });
    /* The hover box stays up until the pointer leaves the row inside the list: first to an empty spot of the list, then away. */
    const frame = await sl.frameElement().then((e) => e.boundingBox()).catch(() => null);
    const spot = frame ? await sl.evaluate(() => {
      const busy = (e) => !e || !!e.closest('.sl-row, .sl-hover, .sl-head, .sl-tools, .sl-ctx, .sl-new, .sl-notice, button, input, a');
      const x = Math.round(document.documentElement.clientWidth / 2);
      for (let y = document.documentElement.clientHeight - 4; y > 0; y -= 4) if (!busy(document.elementFromPoint(x, y))) return { x, y };
      return null;
    }).catch(() => null) : null;
    if (spot) await w.page.mouse.move(frame.x + spot.x, frame.y + spot.y);
    await until(async () => (!(await hoverText()) ? true : null), 5000, 100);

    // OP3. Release notes' program records background work; a terminal's claude has the conversation open with an inbox socket.
    const own = await until(() => { const p = programsOf(C).filter(alive); return p.length === 1 ? p[0] : null; }, 10000);
    if (!check(!!own, 'claude-other-process: the window\'s channel started one stand-in program for Release notes, which runs', { programs: programsOf(C) })) return;
    const data = path.join(claudeDir, 'plugins', 'data', 'agent-work-plan-steps');
    fs.mkdirSync(data, { recursive: true });
    fs.writeFileSync(path.join(data, `${C}.tasks`), JSON.stringify({ pid: own, domain: pidDomain(), tasks: [{ ...WORK, status: 'running' }] }));
    const sock = path.join(base, 'in.sock'), got = path.join(base, 'got.jsonl');
    const term = start(INBOX, [sock, got]);
    if (!check(!!await until(() => (fs.existsSync(`${got}.ready`) ? true : null), 10000, 50), 'claude-other-process: the terminal\'s stand-in listens on its inbox socket')) return;
    record(term.pid, { sessionId: C, entrypoint: 'cli', status: 'idle', statusUpdatedAt: Date.now(), messagingSocketPath: `uds:${sock}` });
    const cKey = C.toLowerCase(), lKey = L.toLowerCase();
    const tableFile = path.join(supervisors, 'stewards.json');
    fs.mkdirSync(supervisors, { recursive: true });
    fs.writeFileSync(`${tableFile}.tmp`, JSON.stringify({ version: 5,
      stewards: { [lKey]: { manages: [cKey], at: Date.now(), title: 'Stop lead', names: { [cKey]: 'Release notes' }, paths: {} } },
      leads: { [cKey]: { lead: lKey, term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
    fs.renameSync(`${tableFile}.tmp`, tableFile);
    const led = await until(async () => {
      const x = await w.call(`${CORE} return ap.stewardsOf(${JSON.stringify(SOURCE)}, arg);`, C).catch(() => null);
      return Array.isArray(x) && x.some((y) => y.sessionId === L && y.lead === true) ? x : null;
    }, 20000);
    const two = await until(async () => { const r = await rowOf(C); return r && Array.isArray(r.procs) && r.procs.length === 2 ? r : null; }, 30000, 500);
    check(!!led && !!two && two.procs.some((p) => p.pid === term.pid), 'claude-other-process: Stop lead leads Release notes, which two processes run: the window\'s and the terminal\'s',
      { led: !!led, procs: two && two.procs });

    // OP4. Stop lead in front, its Supervisor panel's Stop the old process stops Agent Tower's program.
    const lTab = w.page.locator('.tabs-container .tab', { has: w.page.locator('.label-name', { hasText: 'Stop lead' }) }).first();
    await lTab.click().catch(() => {});
    const lf = await frameWith(w.page, '#input', 30000, L);
    await w.call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
    const boxSel = `input[data-key=${JSON.stringify(cKey)}]`;
    const panel = await frameWith(w.page, boxSel, 30000);
    const button = panel ? await until(() => panel.evaluate((sel) => {
      const li = document.querySelector(sel) && document.querySelector(sel).closest('li');
      const b = li && li.querySelector('.stop-old');
      return b ? { title: b.title, text: li.textContent.replace(/\s+/g, ' ').trim() } : null;
    }, boxSel), 20000) : null;
    if (!check(!!button && new RegExp(`^Stops pid ${own},`).test(button.title), 'claude-other-process: the Supervisor panel offers Stop the old process for Agent Tower\'s program of Release notes, which started first',
      { button })) return;
    check(/; the conversation itself does not stop$/.test(button.title), 'claude-other-process: its hover says the conversation itself does not stop', { title: button.title });
    await shot('claude-other-process-02-button', { on: w.page, features: ['claude stop old inbox'],
      expect: 'Stop lead\'s tab in front, with the Supervisor panel open below it: a row for Release notes, ticked, with "2 processes" and a Stop the old process button. The session list in the side bar shows Release notes with "2 processes" too, and no hover box.' });
    await panel.evaluate((sel) => document.querySelector(sel).closest('li').querySelector('.stop-old').click(), boxSel);
    const stopped = await until(() => (!alive(own) ? true : null), 20000, 100);
    const line = await until(() => (read(got).includes('\n') ? read(got) : null), 20000, 100);
    let message = null;
    try { message = line ? JSON.parse(line.trim().split('\n')[0]) : null; } catch (_) { message = null; }
    const content = message && message.message ? String(message.message.content || '') : '';
    check(!!stopped && alive(term.pid) && !!message && message.type === 'user' && message.from === 'agent-tower' && line.trim().split('\n').length === 1
      && /^Agent Tower notice, not a message from the user: another process was also running this conversation and has been stopped\./.test(content)
      && content.includes(WORK.id) && content.includes(WORK.description),
    'claude-other-process: the button stops Agent Tower\'s program, and the terminal\'s process gets, on its inbox socket, one user message from Agent Tower listing the background work that stopped with it',
    { stopped: !!stopped, terminal: alive(term.pid), line: (line || '').slice(0, 600) });
    const told = lf ? await until(() => lf.evaluate(() => {
      const t = document.getElementById('log').textContent;
      return /stopped its process pid \d+/.test(t) ? { button: /from the Stop the old process button/.test(t), lost: /did not reach it/.test(t) } : null;
    }).catch(() => null), 30000, 250) : null;
    check(!!told && told.button && !told.lost, 'claude-other-process: Stop lead is told of the stop from the button, and not that the message did not reach Release notes', told);
    /* Once the engine lists Release notes again it has one process, the terminal's, and the row offers no button. */
    const one = await until(async () => { const r = await rowOf(C); return r && Array.isArray(r.procs) && r.procs.length === 1 ? r : null; }, 30000, 500);
    const plain = one ? await until(() => panel.evaluate((sel) => {
      const li = document.querySelector(sel) && document.querySelector(sel).closest('li');
      return li && !li.querySelector('.stop-old') ? li.textContent.replace(/\s+/g, ' ').trim() : null;
    }, boxSel).catch(() => null), 20000, 250) : null;
    check(!!one && one.procs[0].pid === term.pid && !!plain && !/2 processes/.test(plain),
      'claude-other-process: then Release notes is run by the terminal\'s process alone, and its row in the Supervisor panel offers Stop the old process no more',
      { procs: (one || await rowOf(C) || {}).procs, row: plain, programs: programsOf(C).map((pid) => [pid, alive(pid)]) });
    await lf.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; }).catch(() => {});
    await pointerAway(w.page, lf, until);
    await shot('claude-other-process-03-told', { on: w.page, features: ['claude stop old inbox'],
      expect: `Stop lead's tab in front, scrolled to its end: the stand-in's second turn, which Agent Tower's notice "- "Release notes" (${cKey}): Agent Tower stopped its process pid ${own}, ..., from the Stop the old process button." started (the notice itself is above, out of view; the box's count says 2 turns). Nothing says the message "did not reach it". The Supervisor panel below: Release notes' row without "2 processes" and without Stop the old process. No hover box over the session list.` });

    // OP5. Release notes in front, the terminal's claude still has it open: a message waits, then Open here anyway sends it.
    await w.call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
    const cTab = w.page.locator('.tabs-container .tab', { has: w.page.locator('.label-name', { hasText: 'Release notes' }) }).first();
    await cTab.click().catch(() => {});
    const cf = await frameWith(w.page, '#input', 30000, C);
    if (!check(!!cf, 'claude-other-process: Release notes\' tab comes to the front')) return;
    /* The line at the top of the page while the conversation is open in two processes at once: its words, and whether
       it sits whole over the log, under the page's top, its words not cut and nothing under it. */
    const TWICE = 'This conversation is open in 2 processes at once, and what is sent to it can reach any of them.';
    const twiceLine = () => cf.evaluate(() => {
      const b = document.getElementById('twiceBar');
      if (!b || b.hidden || b.offsetParent === null) return null;
      const bb = b.getBoundingClientRect(), log = document.getElementById('log').getBoundingClientRect();
      const text = b.querySelector('.twice-text');
      return { text: text ? text.textContent : '', buttons: b.querySelectorAll('button').length, over: bb.bottom <= log.top + 1,
        whole: !!text && text.scrollWidth <= text.clientWidth + 1 && bb.left >= 0 && bb.right <= document.documentElement.clientWidth + 0.5 };
    }).catch(() => null);
    check(!(await twiceLine()), 'claude-other-process: with the terminal\'s process alone having it, the page has no line about two processes', await twiceLine());
    const waitLine = () => cf.evaluate(() => {
      const x = document.querySelector('#queued .send-wait');
      return x ? { held: x.classList.contains('send-wait-held'), text: x.textContent.replace(/\s+/g, ' ').trim(), button: !!x.querySelector('.send-wait-open') } : null;
    }).catch(() => null);
    const { WORD } = require('../helper/stand-in-turns/claude-open-here-word');
    const replied = () => cf.evaluate((w) => document.getElementById('log').textContent.split(w).length - 1, WORD).catch(() => -1);
    const before = await replied();
    const sentAt = Date.now();
    await cf.fill('#input', '[turn:claude-open-here-word] Draft the summary line.');
    await cf.press('#input', 'Enter');
    const plainLine = await until(waitLine, 10000, 50);
    const firstAfter = Date.now() - sentAt;
    /* On a loaded machine the first read may already come after the wait, and the line is then the notice. */
    check(!!plainLine && (plainLine.held ? firstAfter >= 2000 : plainLine.text === 'This conversation is open in a terminal. These messages go once you close it there.' && !plainLine.button),
      'claude-other-process: the message waits, and its line says so straight away', { line: plainLine, ms: firstAfter });
    const heldLine = await until(async () => { const x = await waitLine(); return x && x.held && x.button ? x : null; }, 15000, 100);
    const heldAfter = Date.now() - sentAt;
    const none = programsOf(C).filter(alive);
    if (!check(!!heldLine && heldAfter >= 2000 && none.length === 0
      && heldLine.text === 'This conversation is open in a terminal. Using it in two places at once can mix up its messages. These messages go once you close it there or choose Open here anyway.Open here anyway',
    'claude-other-process: after waiting as long as Claude Code\'s panel does, the line becomes the panel\'s notice, with its caution and Open here anyway, and no program has started', { line: heldLine, ms: heldAfter, programs: none })) return;
    await pointerAway(w.page, cf, until);
    await shot('claude-other-process-04-open-here', { on: w.page, features: ['claude open here anyway'],
      expect: 'Release notes\' tab in front. At the end of the conversation, above the message "[turn:claude-open-here-word] Draft the summary line." marked Queued, a block tinted amber with a thin amber border and round corners: "This conversation is open in a terminal. Using it in two places at once can mix up its messages. These messages go once you close it there or choose Open here anyway." and under the words an "Open here anyway" button. The words are not cut off and do not run over the border.' });
    await cf.click('#queued .send-wait-held .send-wait-open');
    const started = await until(() => { const p = programsOf(C).filter(alive); return p.length ? p : null; }, 30000, 100);
    const played = await until(async () => ((await replied()) > before && !(await waitLine()) && (await cf.evaluate(() => document.body.dataset.status).catch(() => '')) === 'idle' ? true : null), 60000, 250);
    check(!!started && !!played && alive(term.pid),
      'claude-other-process: Open here anyway starts Agent Tower\'s program though the terminal\'s claude still has the conversation open; the message is sent, its turn plays, and the notice disappears',
      { started, played: !!played, line: await waitLine(), terminal: alive(term.pid) });
    /* Agent Tower's program and the terminal's both have it now: once the list counts the two, the page says so at
       its top, with no button. */
    const twice = await until(async () => { const r = await rowOf(C); const x = r && Array.isArray(r.procs) && r.procs.length === 2 ? await twiceLine() : null; return x || null; }, 30000, 250);
    check(!!twice && twice.text === TWICE && twice.buttons === 0 && twice.over && twice.whole,
      'claude-other-process: with two processes having Release notes open, the page says at its top that what is sent to it can reach either, whole over the log and with no button',
      { line: twice || await twiceLine(), procs: ((await rowOf(C)) || {}).procs });
    await pointerAway(w.page, cf, until);
    await shot('claude-other-process-05-opened', { on: w.page, features: ['claude open here anyway'],
      expect: 'Release notes\' tab in front. The first turn as before ("Show me the three calls.", its opening line, Bash, Read, Agent with the subagent\'s answer, "All three calls ran."), then the message "[turn:claude-open-here-word] Draft the summary line." as sent, not Queued, and the reply "DRAFTED". No amber notice and no "Open here anyway" button above the message box. At the top of the page, over the log, an amber line with a warning mark: "This conversation is open in 2 processes at once, and what is sent to it can reach any of them.", with no button, its words whole.' });
  } finally {
    if (w) await w.close().catch(() => {});
    for (const c of kids) if (c.exitCode === null) { try { c.kill('SIGTERM'); } catch (_) { /* gone */ } }
    try { fs.rmSync(base, { recursive: true, force: true }); } catch (_) { /* left */ }
    await sleep(300);
  }
}

module.exports = { run };
