// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice Agent Tower sends a conversation whose turn an update cut off (agentTower.chat.resumeInterruptedTurns,
 * src/agent-host/resume-notice.js, host.js resumeCut()), for test/vscode/chat/run.js (step host-handover-resume) on the
 * stand-in claude program. A window of its own, with agentTower.chat.runInBackground and the setting on, runs a build
 * of its own of the package under test (lib/own-build.js), so that the newer host has the earlier one stop all it has
 * (host.js stopEarlier()), as lib/host-handover-each.js does.
 *
 * In its host two Claude Code conversations: one runs a turn whose command is held until the step writes a file, one is
 * idle. The supervisors' table makes the idle one the lead supervisor of the busy one, as the Supervisor panel does.
 * The package under test is installed over that build with --force and the window only reloaded. Then:
 *
 *   - the earlier host stops both and exits, and each opens in the newer host;
 *   - the busy conversation, led by a supervisor, is told all the same: its page shows one Agent Tower notice that says
 *     Agent Tower was updated, folded as Agent Tower's (its mark and name), not as a message of the user's; its claude
 *     program read the notice once;
 *   - the idle conversation's page shows no such notice; as the busy one's lead, its claude program read one supervisor
 *     notice that the update stopped the conversations it leads and that Agent Tower resumed the busy one, named as the
 *     table names it, and the newer host logs that it told that supervisor.
 *
 * Then the setting is turned off, the busy conversation runs a held turn again, and the package under test is installed
 * once more as a build of its own and the window reloaded: the conversation is stopped again, no second notice comes,
 * and its supervisor gets no second supervisor notice; the newest host logs that the setting is off.
 *
 * It takes the picture hr1-resume-notice of the busy conversation's page with the notice, and hr2-lead-notice of the
 * supervisor's page with its notice. It prints a timeline of what it did and what the hosts logged, and copies the host
 * log and the window's logs into the run's folder. The supervisors' table is put back as it was.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { hostProcesses, stopHostFirstOnWindows, soleHost } = require('./agent-host');
const { hostLines } = require('./host-handover');
const { ownBuild } = require('./own-build');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';
const TRANSCRIPT = { CLAUDE_STAND_IN_TRANSCRIPT: '1' };
const HEAD = 'Agent Tower notice, not a message from the user:';
/* How the supervisor notice of the conversations a stop cut off begins, and what it says (resume-notice.js leadText()). */
const LEAD_HEAD = 'Supervisor notice from Agent Tower, not a message from the user:';
const LEAD_WORDS = /stopped the turns? of (?:a conversation|\d+ conversations) you lead/;
/* The names the supervisors' table gives the two. */
const LEAD_TITLE = 'Resume lead';
const BUSY_TITLE = 'Held build';
/* How long the earlier host may take to stop its conversations and exit, and each conversation to open in the newer
   host (lib/host-handover-each.js MOVE_MS). */
const MOVE_MS = 120000;

const buildOfProc = (proc) => { const m = /[\\/]host[\\/][^\\/\s"]+-([0-9a-f]{12})[\\/]+src[\\/]+agent-host[\\/]+main\.js/.exec(proc ? proc.args : ''); return m ? m[1] : ''; };

/* In the page: Agent Tower's notices in the log, each { name, text, mark }, and the user's messages that begin as one. */
function towerNotices() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const notices = [...document.querySelectorAll('#log details.aside.tower-notice')].filter(shown).map((d) => {
    const name = d.querySelector('.tn-name');
    const mark = d.querySelector('.tn-mark svg');
    return { name: name ? name.textContent.trim() : '', text: d.textContent.replace(/\s+/g, ' ').trim().slice(0, 600), mark: !!mark && shown(mark) };
  });
  const typed = [...document.querySelectorAll('#log .msg.user')].filter(shown).map((r) => r.textContent.replace(/\s+/g, ' ').trim())
    .filter((s) => s.includes('not a message from the user')).length;
  return { notices, typed };
}

/* t: { check, shot, until, sleep, frameWith, second, root, folder, home, vsix, code, env, out } */
async function run(t) {
  const { check, until, sleep } = t;
  const label = 'host-handover-resume';
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const { readClaim } = require(path.join(ROOT, 'src', 'agent-host', 'handoff.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  const hostLog = path.join(d.run, 'host.log');
  const settingFile = path.join(base, 'resume-turns.json');
  /* The supervisors' table of the window's home (src/files.js sharedHome()), and what it held before the step. */
  const tableFile = path.join(t.home, '.agent-work-plan', 'supervisors', 'stewards.json');
  let tableBefore = null;
  try { tableBefore = fs.readFileSync(tableFile, 'utf8'); } catch (_) { tableBefore = null; }
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
  let logFrom = 0;
  try { logFrom = fs.statSync(hostLog).size; } catch (_) { logFrom = 0; }
  const marks = [];
  const mark = (what) => { marks.push({ at: Date.now(), what }); };
  const name = 'hr';
  const exts = path.join(t.root, `exts-${name}`);
  const user = path.join(t.root, `user-${name}`);
  const hold = path.join(t.root, `${name}-release`);
  const hold2 = path.join(t.root, `${name}-release-2`);
  const w = await t.second({ 'agentTower.chat.runInBackground': true, 'agentTower.chat.resumeInterruptedTurns': true }, name, { ownBuild: true });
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
  /* The tab of `id` in front: its Agent Tower notices once `want(r)` holds of them, or the last reading after `ms`. */
  const noticesOf = async (id, want = () => true, ms = 30000) => {
    const f = await front(id, 15000);
    if (!f) return null;
    let last = null;
    await until(async () => { last = await f.evaluate(towerNotices).catch(() => null); return last && want(last) ? last : null; }, ms);
    return last;
  };
  const updatedNotices = (r) => (r ? r.notices.filter((n) => /An Agent Tower update stopped your last turn/.test(n.text)) : []);
  const hostLogLines = () => hostLines(hostLog, logFrom);
  /* How many times a claude program read Agent Tower's notice (the stand-in's log of what it read). */
  const noticesRead = (c) => (c ? c.received() : []).filter((x) => typeof x.received === 'string' && x.received.includes(HEAD)).length;
  /* What a claude program read of the supervisor notices that tell of conversations a stop cut off. */
  const leadNotices = (c) => (c ? c.received() : []).map((x) => (typeof x.received === 'string' ? x.received : ''))
    .filter((s) => s.includes(LEAD_HEAD) && LEAD_WORDS.test(s));
  /* Installs the package under test over the window's build, reloads the window and waits for the newer host to run
     alone, the build `before` its predecessor's: { pid, build }. With `own`, that package is made a build of its own. */
  const update = async (before, beforePid, own) => {
    const r = install(t.vsix);
    check(r.status === 0, `${label}: the package under test installs over the window's build, in the same folders`, r.out);
    if (own) ownBuild(exts, `window ${name}'s second build`);
    await reloaded();
    const claim = await until(() => { const c = readClaim(d); return c && c.build && c.build !== before ? c : null; }, 30000) || readClaim(d);
    const build = (claim && claim.build) || '';
    const alone = await until(() => soleHost(base, { not: beforePid, ok: (p) => buildOfProc(p) === build, from: logFrom }), MOVE_MS);
    return { pid: alone ? alone[0].pid : 0, build };
  };
  const opened = [];
  let out = null;
  try {
    // R1. In the host of the window's own build: a turn held, and an idle conversation; the setting is on.
    check(await w.ext('return api.test.usesHost();') === true, `${label}: the window runs its conversations in the conversation host`);
    const setting = await until(() => { try { const v = JSON.parse(fs.readFileSync(settingFile, 'utf8')); return v.on === true ? v : null; } catch (_) { return null; } }, 15000);
    check(!!setting, `${label}: the window writes agentTower.chat.resumeInterruptedTurns on for the background process`, setting);
    const tOf = { page: w.page, call: w.call, check, until, folder: t.folder, root: t.root };
    const busy = await common.open(tOf, name, TRANSCRIPT);
    if (busy) { opened.push(busy); await busy.send(`[turn:host-mix] hold ${hold}`); }
    check(!!busy && !!(await until(() => busy.f.evaluate(() => /Running a long command/.test(document.getElementById('log').textContent) || null), 30000)),
      `${label}: a Claude Code conversation runs a command that has not ended`);
    const idle = await common.open(tOf, name, TRANSCRIPT);
    if (idle) { opened.push(idle); await idle.send('Say the single word idlebefore'); }
    check(!!idle && !!(await idle.ended('idlebefore')), `${label}: another answers and is idle`);
    /* The idle one leads the busy one, as the Supervisor panel writes the table; a Claude Code conversation's key there
       is its session id in lower case (src/supervisors/keys.js). */
    const bKey = busy.id.toLowerCase(), iKey = idle.id.toLowerCase();
    fs.mkdirSync(path.dirname(tableFile), { recursive: true });
    fs.writeFileSync(`${tableFile}.tmp`, JSON.stringify({ version: 5,
      stewards: { [iKey]: { manages: [bKey], at: Date.now(), title: LEAD_TITLE, names: { [bKey]: BUSY_TITLE }, paths: {} } },
      leads: { [bKey]: { lead: iKey, term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
    fs.renameSync(`${tableFile}.tmp`, tableFile);
    await sleep(1500);
    const first = hostProcesses(base);
    const oldBuild = buildOfProc(first[0]);
    const oldPid = first.length ? first[0].pid : 0;
    check(first.length === 1 && !!oldBuild, `${label}: one host runs, from the copy of the window's own build`, first);

    // R2. The package under test installed over it, the window only reloaded: both open in the newer host, and the busy
    // one is told once that the update cut off its turn.
    mark('installing the package under test');
    const h2 = await update(oldBuild, oldPid, false);
    mark(`the newer host runs alone ${!!h2.pid}`);
    check(!!h2.pid && h2.build !== oldBuild, `${label}: the earlier host stops its conversations and exits, and the host of the newer build runs alone`, { hosts: hostProcesses(base), h2 });
    const here = (c) => !!c && hostLogLines().some((l) => l.pid === h2.pid && (l.text.startsWith(`claude:${c.id}: the earlier host let go of it; it goes on here`) || l.text === `opened claude:${c.id}`));
    check(!!(await until(() => (here(busy) && here(idle) ? true : null), MOVE_MS)), `${label}: each conversation opens in the newer host`, { busy: here(busy), idle: here(idle) });
    const told = await noticesOf(busy.id, (r) => updatedNotices(r).length >= 1, 90000);
    const toldBusy = updatedNotices(told);
    check(toldBusy.length === 1 && toldBusy.every((n) => n.name === 'Agent Tower notice' && n.mark) && told.typed === 0,
      `${label}: the busy conversation's page shows one Agent Tower notice that the update cut off its turn, folded as Agent Tower's, not as a message the user typed`, told);
    const read = await until(() => (noticesRead(busy) >= 1 ? noticesRead(busy) : null), 60000) || noticesRead(busy);
    await sleep(3000);
    const idleSaw = await noticesOf(idle.id, () => true, 5000);
    check(read === 1 && noticesRead(busy) === 1 && !!idleSaw && updatedNotices(idleSaw).length === 0,
      `${label}: a claude program read the notice once, and the idle conversation's page shows none`, { read: noticesRead(busy), idle: idleSaw });
    check(hostLogLines().some((l) => l.pid === h2.pid && l.text === `claude:${busy.id}: telling it that an update of Agent Tower cut off its turn`),
      `${label}: the newer host logs that it told the busy conversation`);
    const leadTold = await until(() => (leadNotices(idle).length >= 1 ? leadNotices(idle) : null), 90000) || leadNotices(idle);
    const leadText = leadTold[0] || '';
    const cut = leadText.indexOf('could not resume');
    /* The name the supervisors' table gives the busy one now: the window's panel writes each conversation's title over
       the name the step wrote. */
    let named = '';
    try { named = String(((require(path.join(ROOT, 'src', 'supervisors', 'table.js')).read(path.dirname(tableFile))[iKey] || {}).names || {})[bKey] || ''); } catch (_) { named = ''; }
    check(leadTold.length === 1 && /An Agent Tower update( from \S+ to \S+)? at \d{4}-\d\d-\d\d \d\d:\d\d UTC stopped the turn of a conversation you lead, and Agent Tower resumed it\./.test(leadText)
      && !!named && (cut < 0 ? leadText : leadText.slice(0, cut)).includes(`"${named.slice(0, 100)}" (${bKey})`) && cut < 0,
      `${label}: as its lead, the idle conversation's claude program read one supervisor notice that the update stopped the conversations it leads and that Agent Tower resumed the busy one, named as the table names it`,
      { named, read: leadTold.map((s) => s.slice(0, 600)) });
    check(hostLogLines().some((l) => l.pid === h2.pid && l.text.startsWith(`the lead supervisor claude:${idle.id} is told of 1 conversation(s) whose turn an update of Agent Tower cut off`)),
      `${label}: the newer host logs that it told the busy conversation's lead supervisor`);
    const lf = await front(idle.id);
    if (lf) await lf.evaluate(() => { const n = [...document.querySelectorAll('#log details.aside')].pop(); if (n) n.scrollIntoView({ block: 'center' }); }).catch(() => {});
    await w.page.mouse.move(2, 450);
    await t.shot('hr2-lead-notice', { on: w.page, part: EDITOR, features: ['host handover resume notice'],
      expect: `A Claude Code chat tab in front, of the idle conversation: its message "Say the single word idlebefore" and the reply "idlebefore"; below them a folded notice with Agent Tower's mark (a dark rounded square with three coloured parts) at its left and a time, over one grey line that says an Agent Tower update stopped the turn of a conversation you lead, and Agent Tower resumed it. The notice is not drawn as a message of the user's (no user bubble with its words); the agent's reply under it may be hidden as a quiet one. No blank page, no error notice.` });
    const bf = await front(busy.id);
    if (bf) await bf.evaluate(() => { const n = [...document.querySelectorAll('#log details.aside.tower-notice')].pop(); if (n) n.scrollIntoView({ block: 'center' }); }).catch(() => {});
    await w.page.mouse.move(2, 450);
    await t.shot('hr1-resume-notice', { on: w.page, part: EDITOR, features: ['host handover resume notice'],
      expect: 'A Claude Code chat tab in front: its page has the message "[turn:host-mix] hold" and a path, the reply "Running a long command.", and a Bash call that did not finish; below them a folded Agent Tower notice with Agent Tower\'s mark (a dark rounded square with three coloured parts) at its left, the name "Agent Tower notice" and a time over one grey line that starts by saying Agent Tower was updated; then the agent\'s reply to it. The notice is not drawn as a message of the user\'s (no user bubble with its words). No blank page, no error notice.' });

    // R3. The setting off, the busy conversation stopped by another update: no second notice.
    await w.call('await vscode.workspace.getConfiguration().update("agentTower.chat.resumeInterruptedTurns", false, vscode.ConfigurationTarget.Global); return true;');
    const off = await until(() => { try { const v = JSON.parse(fs.readFileSync(settingFile, 'utf8')); return v.on === false ? v : null; } catch (_) { return null; } }, 15000);
    check(!!off, `${label}: turned off, the window writes the setting off for the background process`, off);
    const again = await say(busy.id, `[turn:host-mix] hold ${hold2}`);
    check(!!again && !!(await until(() => again.evaluate(() => (document.body.dataset.status === 'working' ? true : null)).catch(() => null), 30000)),
      `${label}: the busy conversation runs a held command again`);
    await sleep(1500);
    logFrom = (() => { try { return fs.statSync(hostLog).size; } catch (_) { return logFrom; } })();
    mark('installing the package under test again, as a build of its own');
    const h3 = await update(h2.build, h2.pid, true);
    mark(`the newest host runs alone ${!!h3.pid}`);
    check(!!h3.pid && h3.build !== h2.build, `${label}: installed again as a build of its own, the host before it stops its conversations, and the newest host runs alone`, { hosts: hostProcesses(base), h3 });
    const offLogged = await until(() => hostLogLines().some((l) => l.pid === h3.pid && /are not told: agentTower\.chat\.resumeInterruptedTurns is off/.test(l.text)), MOVE_MS);
    await sleep(3000);
    const after = await noticesOf(busy.id, () => true, 10000);
    check(!!offLogged && updatedNotices(after).length === 1 && noticesRead(busy) === 1,
      `${label}: with the setting off, the update that stopped the busy conversation again sends no notice, and the newest host logs why`, { offLogged: !!offLogged, notices: after, read: noticesRead(busy) });
    check(leadNotices(idle).length === 1, `${label}: with the setting off, its supervisor gets no second supervisor notice`, { read: leadNotices(idle).map((s) => s.slice(0, 300)) });
    out = { h2, h3 };
  } finally {
    const lines = hostLogLines();
    for (const l of lines.filter((x) => /hands its conversations over|goes on here|listening on|stopped|stops its|telling it that|not told|went on/.test(x.text))) {
      marks.push({ at: l.at, what: `host ${l.pid}: ${l.text.replace(/ on \S+host\.sock/, '')}` });
    }
    const t0 = marks.length ? Math.min(...marks.map((m) => m.at)) : 0;
    for (const m of marks.sort((a, b) => a.at - b.at)) console.log(`  note  ${label} ${new Date(m.at).toISOString().slice(11, 23)} (+${((m.at - t0) / 1000).toFixed(1)} s) ${m.what}`);
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, `${name}-last.png`) }).catch(() => {});
    try { fs.copyFileSync(hostLog, path.join(t.out, `${name}-host.log`)); } catch (_) { /* none */ }
    for (const c of opened) { try { fs.copyFileSync(c.log, path.join(t.out, `${name}-stand-in.jsonl`)); } catch (_) { /* none */ } }
    for (const f of [hold, hold2]) { try { fs.writeFileSync(f, 'done'); } catch (_) { /* none */ } }
    for (const c of opened) await c.close().catch(() => {});
    await w.call('await vscode.workspace.getConfiguration().update("agentTower.chat.resumeInterruptedTurns", undefined, vscode.ConfigurationTarget.Global); return true;').catch(() => {});
    await stopHostFirstOnWindows({ askHost, d, base, until });
    await w.close().catch(() => {});
    try { fs.cpSync(path.join(user, 'logs'), path.join(t.out, `${name}-window-logs`), { recursive: true }); } catch (_) { /* none */ }
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    for (const f of [path.join(d.run, 'build.json'), d.stopped, settingFile]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
    try {
      if (tableBefore === null) fs.rmSync(tableFile, { force: true });
      else { fs.writeFileSync(`${tableFile}.tmp`, tableBefore); fs.renameSync(`${tableFile}.tmp`, tableFile); }
    } catch (_) { /* left as it is */ }
  }
  return out;
}

module.exports = { run };
