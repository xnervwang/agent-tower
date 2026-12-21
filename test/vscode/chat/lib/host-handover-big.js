// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The package under test installed over the released Agent Tower 1.6.0 (from the Visual Studio Marketplace only) whose
 * host has busy Claude Code conversations with long records, for test/vscode/chat/run.js (step host-handover-big) on
 * the stand-in claude program. A window of its own, with agentTower.chat.runInBackground on, has the released package.
 * In its host four conversations: two run a command that has not ended, one of them with a message queued behind it,
 * and one has a command running in the background, each with replies of 36 MB, 108 MB together, more than a host lets
 * one connection keep unsent (src/agent-host/wire.js BUFFER_MAX), which the newer host relays; one is idle, with 8 MB. The package under test is installed over it with
 * --force and the window is only reloaded, as an update from the marketplace is. Then, with nothing clicked:
 *
 *   - the earlier host stops every conversation and exits, and the host of the new build runs alone;
 *   - each conversation's page shows its whole record, the first and the last of its long replies;
 *   - the session list of the new host names none of them open elsewhere;
 *   - the held command's turn was stopped, not ended; the message queued behind it is answered once there;
 *   - the record the new host keeps of that conversation has the held command, so that a request the conversation makes
 *     with that command can be confirmed;
 *   - each conversation answers a message there;
 *   - a window of the same build reloading leaves a turn running in the host alone, and the turn ends as it would have.
 *
 * The step prints a timeline of what it did and what the hosts logged, and copies the host log and the window's logs
 * into the run's folder.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { hostProcesses, stopHostFirstOnWindows } = require('./agent-host');
const { hostLines } = require('./host-handover');
const { HOLD } = require('../helper/stand-in-turns/host-mix');
const { BIG } = require('../helper/stand-in-turns/host-big');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';
const TRANSCRIPT = { CLAUDE_STAND_IN_TRANSCRIPT: '1' };
const OLD = process.env.AGENT_TOWER_BIG_OLD_VERSION || '1.6.0';
/* Replies of BIG.chunk (4 MB) each conversation gets, by its tag. */
const REPLIES = Object.freeze({ run: 9, bg: 9, run2: 9, idle: 2 });
const MOVE_MS = 120000;

const buildOfProc = (proc) => { const m = /[\\/]host[\\/][^\\/\s"]+-([0-9a-f]{12})[\\/]+src[\\/]+agent-host[\\/]+main\.js/.exec(proc ? proc.args : ''); return m ? m[1] : ''; };

/* The released package OLD, downloaded into `dir` once, from the Visual Studio Marketplace. */
async function released(dir) {
  const file = path.join(dir, `agent-tower-${OLD}.vsix`);
  if (fs.existsSync(file)) return file;
  fs.mkdirSync(dir, { recursive: true });
  const url = `https://marketplace.visualstudio.com/_apis/public/gallery/publishers/xnervwang/vsextensions/agent-tower/${OLD}/vspackage`;
  const r = await fetch(url, { redirect: 'follow' });
  const b = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  if (!b || b.subarray(0, 2).toString() !== 'PK') throw new Error(`downloading Agent Tower ${OLD} from the Marketplace: ${b ? 'not a .vsix' : `HTTP ${r.status}`}`);
  fs.writeFileSync(`${file}.part`, b);
  fs.renameSync(`${file}.part`, file);
  return file;
}

/* In a chat page, for frame.evaluate(repliesWith, text): how many times `text` is in its replies once it is idle, -1
   while it is not. */
function repliesWith(text) {
  if (document.body.dataset.status !== 'idle') return -1;
  return [...document.querySelectorAll('#log .msg.reply')].map((r) => r.textContent).join('\n').split(text).length - 1;
}

/* In a chat page, for frame.evaluate(has, words): whether the page's log has each of `words`. */
function has(words) {
  const text = (document.getElementById('log') || {}).textContent || '';
  return words.map((w) => text.includes(w));
}

/* t: { check, shot, until, sleep, frameWith, second, root, folder, home, vsix, code, env, out } */
async function run(t) {
  const { check, until, sleep } = t;
  const label = 'host-handover-big';
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  const hostLog = path.join(d.run, 'host.log');
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
  let logFrom = 0;
  try { logFrom = fs.statSync(hostLog).size; } catch (_) { logFrom = 0; }
  const marks = [];
  const mark = (what) => { marks.push({ at: Date.now(), what }); };
  let older = '';
  try { older = await released(path.join(t.root, 'old-package')); } catch (e) { check(false, `${label}: Agent Tower ${OLD} is available from the Marketplace`, e.message); return null; }
  const name = 'hb';
  const exts = path.join(t.root, `exts-${name}`);
  const user = path.join(t.root, `user-${name}`);
  const hold = path.join(t.root, `${name}-release`);
  const hold2 = path.join(t.root, `${name}-release-same`);
  const hold3 = path.join(t.root, `${name}-release-2`);
  const w = await t.second({ 'agentTower.chat.runInBackground': true }, name, { vsix: older });
  const install = (pkg) => t.code(['--install-extension', pkg, `--extensions-dir=${exts}`, `--user-data-dir=${user}`, '--force'], t.env);
  const reloaded = async () => { await w.reload(); return until(() => w.ext('return !!(api && api.test);').catch(() => false), 60000); };
  const front = async (id, ms = 30000) => {
    await w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
      if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false }); return !!t;`, id).catch(() => {});
    return t.frameWith(w.page, '#input', ms, id);
  };
  const say = async (id, words) => {
    for (let k = 0; k < 2; k++) {
      const f = await front(id);
      const ready = f ? await until(() => f.evaluate(() => { const i = document.getElementById('input'); return !!i && !i.disabled && !i.readOnly || null; }).catch(() => null), 20000) : null;
      if (!ready) continue;
      try { await f.fill('#input', words, { timeout: 10000 }); await f.press('#input', 'Enter'); return f; } catch (_) { await sleep(1000); }
    }
    return null;
  };
  /* Waits until the page of `id` is idle with `text` in its replies at least `times` times: the count, or null. */
  const answered = async (id, text, times = 1, ms = 60000) => { await front(id, 15000); return until(async () => {
    const f = await t.frameWith(w.page, '#input', 2000, id);
    const k = f ? await f.evaluate(repliesWith, text).catch(() => -1) : -1;
    return k >= times ? k : null;
  }, ms); };
  /* Whether the page of `id` shows each of `words`, once it does (null after `ms`). */
  const shows = async (id, words, ms = 60000) => { await front(id, 15000); return until(async () => {
    const f = await t.frameWith(w.page, '#input', 2000, id);
    const got = f ? await f.evaluate(has, words).catch(() => null) : null;
    return got && got.every(Boolean) ? got : null;
  }, ms, 500); };
  const hostLogLines = () => hostLines(hostLog, logFrom);
  const opened = [];
  let out = null;
  try {
    // B1. In the released package's host: three conversations with long records, one running a command with a message
    // queued behind it, one with a command in the background, one idle.
    check(await w.ext('return api.test.usesHost();') === true, `${label}: the window of Agent Tower ${OLD} runs its conversations in the conversation host`);
    const tOf = { page: w.page, call: w.call, check, until, folder: t.folder, root: t.root };
    const convs = [];
    for (const tag of ['run', 'bg', 'run2', 'idle']) {
      const c = await common.open(tOf, name, TRANSCRIPT);
      if (!c) break;
      opened.push(c);
      c.tag = tag;
      await c.send(`[turn:host-big] big ${REPLIES[tag]} ${tag}`);
      check(!!(await c.ended(BIG.done(tag), 240000)), `${label}: the ${tag} conversation has ${REPLIES[tag] * 4} MB of replies`);
      convs.push(c);
    }
    const [busy, bg, busy2, idle] = convs;
    if (!busy || !bg || !busy2 || !idle) return null;
    await busy.send(`[turn:host-mix] hold ${hold}`);
    check(!!(await until(() => busy.f.evaluate(() => /Running a long command/.test(document.getElementById('log').textContent.slice(-20000)) || null).catch(() => null), 30000)),
      `${label}: one of them runs a command that has not ended`);
    await busy.send('Say the single word queuedbig');
    await sleep(1500);
    await busy2.send(`[turn:host-mix] hold ${hold3}`);
    check(!!(await shows(busy2.id, ['Running a long command'], 30000)), `${label}: a second one runs a command that has not ended`);
    await bg.send('[turn:host-big] bg bg');
    check(!!(await shows(bg.id, [BIG.started('bg')], 60000)), `${label}: another has a command running in the background`);
    const first = hostProcesses(base);
    const oldBuild = buildOfProc(first[0]);
    const oldPid = first.length ? first[0].pid : 0;
    check(first.length === 1 && !!oldBuild, `${label}: one host runs, from the copy of Agent Tower ${OLD}`, first);
    mark(`work going in the host of ${OLD}`);

    // B2. The package under test installed over it, the window only reloaded, nothing clicked.
    const r1 = install(t.vsix);
    check(r1.status === 0, `${label}: the package under test installs over Agent Tower ${OLD}, in the same folders`, r1.out);
    mark('reloading the window');
    await reloaded();
    mark('the window of the package under test is up');
    const alone = await until(() => { const now = hostProcesses(base); return now.length === 1 && now[0].pid !== oldPid && buildOfProc(now[0]) !== oldBuild ? now : null; }, MOVE_MS);
    mark(`the new host runs alone: ${!!alone}`);
    check(!!alone, `${label}: the host of ${OLD} stops its conversations and exits, and the host of the new build runs alone`, { hosts: hostProcesses(base) });
    const newPid = alone ? alone[0].pid : 0;
    const here = (c) => hostLogLines().some((l) => l.pid === newPid && (l.text.startsWith(`claude:${c.id}: the earlier host let go of it; it goes on here`) || l.text === `opened claude:${c.id}`));
    const allHere = await until(() => (convs.every(here) ? true : null), MOVE_MS);
    check(!!allHere, `${label}: each of the four conversations opens in the new host`, convs.map((c) => ({ id: c.id, here: here(c) })));

    // B3. Each page shows its whole record.
    for (const c of convs) {
      const whole = await shows(c.id, [BIG.head(c.tag).trim(), BIG.tail(c.tag).trim(), BIG.done(c.tag)], 90000);
      check(!!whole, `${label}: the ${c.tag} conversation's page shows its whole record, the first and the last of its long replies`);
    }

    // B4. The session list names none of them open elsewhere.
    const rows = await askHost('listSessions', { d, params: { opts: {} } }).catch((e) => ({ error: e.message }));
    const away = Array.isArray(rows) ? convs.map((c) => ((rows.find((r) => r && r.id === c.id) || {}).elsewhere || []).length) : null;
    check(!!away && away.every((n) => n === 0), `${label}: the new host's session list names none of them open elsewhere`, { away, rows: Array.isArray(rows) ? rows.length : rows });

    // B5. The held command's turn was stopped; the message queued behind it is answered once, there.
    const queued = await answered(busy.id, 'queuedbig', 1, 90000);
    const busyPage = await shows(busy.id, [HOLD.command], 15000);
    const doneShown = busyPage ? (await (await front(busy.id)).evaluate((x) => document.getElementById('log').textContent.includes(x), HOLD.done).catch(() => true)) : true;
    check(queued === 1 && !!busyPage && !doneShown, `${label}: the held command's turn was stopped, not ended, and the message queued behind it is answered once`, { queued, busyPage: !!busyPage, doneShown });

    // B6. The record the new host keeps has the held command.
    const peek = await askHost('peek', { d, params: { id: busy.id } }).catch((e) => ({ error: e.message }));
    const calls = peek && Array.isArray(peek.events) ? peek.events.filter((ev) => ev && ev.type === 'toolCall' && ev.input && ev.input.command === HOLD.command).length : -1;
    check(calls >= 1, `${label}: the new host's record of that conversation has the held command, by which a request it makes with it is confirmed`, { calls, error: peek && peek.error });

    // B7. Each answers a message there.
    for (const c of convs) {
      const word = `after${c.tag}`;
      check(!!(await say(c.id, `Say the single word ${word}`)) && !!(await answered(c.id, word, 1, 60000)), `${label}: the ${c.tag} conversation answers a message in the new host`);
    }
    await front(busy.id);
    await w.page.mouse.move(2, 450);
    await t.shot('hb1-after-upgrade', { on: w.page, part: EDITOR, features: ['host handover big'],
      expect: `A Claude Code chat tab in front, after an update from ${OLD}: its page has long replies of the letter x, then the message "[turn:host-mix] hold" with a Bash call of "${HOLD.command}" that did not finish, no reply "${HOLD.done}", the message "Say the single word queuedbig" answered "queuedbig" once, and the message "Say the single word afterrun" answered "afterrun"; its message box at the foot is idle. No blank page, no error notice.` });

    // B8. A window of the same build reloading leaves a turn running in the host alone.
    check(!!(await say(idle.id, `[turn:host-mix] hold ${hold2}`)), `${label}: a turn is started in the new host`);
    const running = await shows(idle.id, ['Running a long command'], 30000);
    mark('reloading the window of the same build');
    await reloaded();
    await sleep(3000);
    const still = hostProcesses(base);
    const stillRunning = await until(async () => { const f = await front(idle.id, 15000); return f ? f.evaluate(() => document.body.dataset.status === 'working' || null).catch(() => null) : null; }, 30000);
    check(!!running && still.length === 1 && still[0].pid === newPid && !!stillRunning, `${label}: a window of the same build that reloads leaves the host and the running turn alone`, { hosts: still, newPid });
    fs.writeFileSync(hold2, 'go');
    check(!!(await answered(idle.id, HOLD.done, 1, 60000)), `${label}: and the turn ends as it would have`);
    out = { oldPid, newPid };
  } finally {
    const lines = hostLogLines();
    for (const l of lines.filter((x) => /hands its conversations over|handing the conversations over|moves to the newer host|takes the conversations over|goes on here|stops its|took back|waited in the earlier host|history of|dropped|elsewhere|relaying|listening on|stopped|opened claude/.test(x.text))) {
      marks.push({ at: l.at, what: `host ${l.pid}: ${l.text.replace(/ on \S+host\.sock/, '').slice(0, 300)}` });
    }
    const t0 = marks.length ? Math.min(...marks.map((m) => m.at)) : 0;
    for (const m of marks.sort((a, b) => a.at - b.at)) console.log(`  note  ${label} ${new Date(m.at).toISOString().slice(11, 23)} (+${((m.at - t0) / 1000).toFixed(1)} s) ${m.what}`);
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, `${name}-last.png`) }).catch(() => {});
    try { fs.writeFileSync(path.join(t.out, `${name}-host.log`), fs.readFileSync(hostLog).subarray(logFrom)); } catch (_) { /* none */ }
    for (const c of opened.slice(0, 1)) { try { fs.copyFileSync(c.log, path.join(t.out, `${name}-stand-in.jsonl`)); } catch (_) { /* none */ } }
    try { fs.writeFileSync(hold, 'go'); fs.writeFileSync(hold2, 'go'); fs.writeFileSync(hold3, 'go'); } catch (_) { /* gone */ }
    for (const c of opened) await c.close().catch(() => {});
    await stopHostFirstOnWindows({ askHost, d, base, until });
    await w.close().catch(() => {});
    try { fs.cpSync(path.join(user, 'logs'), path.join(t.out, `${name}-window-logs`), { recursive: true }); } catch (_) { /* none */ }
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
  }
  return out;
}

module.exports = { run };
