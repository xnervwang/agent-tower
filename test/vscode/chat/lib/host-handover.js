// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Installs the package under test over an older release whose conversation host has work going, for
 * test/vscode/chat/run.js (steps host-handover and host-handover-mix) on the fake backend, the stand-in claude program
 * and the stand-in Codex app-server. A window of its own, with agentTower.chat.runInBackground on, has the released
 * package (host-mix.js oldPackage()). Its host runs three Claude Code conversations (one running a command that has
 * not ended, one waiting for a permission, one idle), an OpenCode conversation waiting for a permission, and an idle
 * OpenCode and an idle Codex conversation.
 *
 * host-handover: the package under test is installed over it with --force, in the same extensions and user data
 * folders, and the window is only reloaded, as an update from the marketplace does. The OpenCode permission is answered
 * first, while one Claude Code conversation's command runs and another's permission waits: a host may hand over then,
 * leaving those two conversations' programs running for the next host, which takes them on. Then the command ends and
 * the Claude Code permission is answered, on whichever host has them: each turn ends with its reply, the command's page
 * shows the whole turn, and the host runs the new build. No host stops a program it took on because of something that
 * program wrote to its own transcript.
 *
 * host-handover-mix: the same work, the package under test installed, then the released package put back and the
 * package under test installed once more, each with the window reloaded only, while the command still runs and both
 * permissions still wait; then the held command is released and both permissions are answered at once.
 *
 * The stand-in claude writes each conversation's transcript, as Claude Code does, from which a host that did not run a
 * conversation's program shows its history.
 *
 * AGENT_TOWER_HANDOVER_ROUNDS runs the step that many times over (1 by default), each round with a window and folders
 * of its own. Each round prints a timeline of what the step did and what the host logged, and copies the host's log
 * and the window's logs into the run's folder.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { hostProcesses, stopHostFirstOnWindows, hostLines } = require('./agent-host');
const { oldPackage, OLD_VERSION, idleCount } = require('./host-mix');
const { HOLD, ASK } = require('../helper/stand-in-turns/host-mix');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const ASKS = 'Hello there, please fix the failing test';
const EDITOR = '#workbench\\.parts\\.editor';
const TRANSCRIPT = { CLAUDE_STAND_IN_TRANSCRIPT: '1' };
const ALLOW = '#log .permission:not(.settled) button[data-decision="allowOnce"]';
/* How long the host may take to hand over once nothing holds it. */
const HANDOVER_MS = 120000;
/* How long the step watches the swapped window while the work goes on, in case a host hands over during it. */
const WATCH_MS = 20000;
/* How long the command's page has, after a window comes back, to be found and to show the command running, in all:
   on a Windows runner it was still catching up 40 s after the window came back and showed the command running 20 s
   later, and on a GitHub macOS runner it was not found in the first 30 s. */
const PAGE_BACK_MS = 60000;

/* For finding out why a release hands over as it does: a copy of `pkg` in `dir` whose host logs, as "trace" lines, what
   holds the hand-over each time that changes, each request to hand over, and what each Claude Code conversation has
   going as the host hands over. The code is otherwise the release's own. Used only with AGENT_TOWER_HANDOVER_TRACE=1,
   and needs python3, which writes the traced copy of the release's .vsix. */
const TRACE_PY = String.raw`
import sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
subs = {
  'extension/src/agent-host/host.js': [(
    "quiet: () => !closing && !inflight && !opening.size && ![...records.values()].some((r) => r.receipts.size || holdsHandover(r)),",
    "quiet: () => { const why = []; if (closing) why.push('closing'); if (inflight) why.push('inflight ' + inflight); if (opening.size) why.push('opening ' + opening.size); for (const r of records.values()) { if (r.receipts.size) why.push(r.key + ' receipts ' + r.receipts.size); else if (holdsHandover(r)) why.push(r.key + ' ' + stateOf(r)); } const k = why.join(', '); if (k !== globalThis.__traceQuiet) { globalThis.__traceQuiet = k; log('trace: the hand-over is held by ' + (k || 'nothing')); } return !why.length; },")],
  'extension/src/agent-host/handoff.js': [(
    "      const o = p && typeof p === 'object' ? p : {};",
    "      const o = p && typeof p === 'object' ? p : {}; log('trace: asked to hand over: ' + JSON.stringify(o));")],
  'extension/src/engines/claude/conversation.js': [(
    "    const child = proc;\n    if (!child) return false;\n    const letGo = () => {",
    "    const child = proc;\n    say('trace: leaving ' + id + ': ' + (child ? 'pid ' + child.pid + ' ending ' + (child === ending) + ' finishing ' + (child === finishing) + ' starting ' + !!starting + ' info ' + !!info + ' proto ' + (proto ? (proto.closed ? 'closed' : 'open') : 'none') + ' leaves ' + child.leaves + ' current ' + (current ? JSON.stringify({ sent: current.sent, aborting: !!current.aborting }) : 'none') + ' inbox ' + inbox.size + ' asks ' + pendingAsks.size + ' waits ' + otherWaits.size + ' pending ' + mapper.pendingNow().items.length + ' turnGoesOn ' + turnGoesOn() : 'no program'));\n    if (!child) return false;\n    const letGo = () => {")],
}
zin = zipfile.ZipFile(src)
zout = zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED)
done = []
for item in zin.infolist():
    data = zin.read(item.filename)
    for a, b in subs.get(item.filename, []):
        t = data.decode('utf8')
        if t.count(a) != 1:
            sys.exit('not once in %s: %s' % (item.filename, a[:60]))
        data = t.replace(a, b).encode('utf8')
        done.append(item.filename)
    zout.writestr(item, data)
zout.close()
if len(done) != 3:
    sys.exit('patched %d of 3 files' % len(done))
`;
function tracedPackage(pkg, dir) {
  const out = path.join(dir, `traced-${path.basename(pkg)}`);
  if (fs.existsSync(out)) return out;
  fs.mkdirSync(dir, { recursive: true });
  const r = require('child_process').spawnSync('python3', ['-c', TRACE_PY, pkg, out], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`tracing ${pkg}: ${r.stderr || r.stdout || r.error}`);
  return out;
}

/* The build id in the path of the host copy a host process runs from (src/agent-host/install.js names each copy after
   its build). */
const buildOfProc = (proc) => { const m = /[\\/]host[\\/][^\\/\s"]+-([0-9a-f]{12})[\\/]+src[\\/]+agent-host[\\/]+main\.js/.exec(proc ? proc.args : ''); return m ? m[1] : ''; };

/* What the host's log says of the hand-over: when, the programs left running and those stopped. */
function handover(lines) {
  const h = lines.find((l) => /^handing the host over to build /.test(l.text));
  if (!h) return null;
  const after = lines.filter((l) => l.pid === h.pid && l.at >= h.at);
  const stopped = after.filter((l) => /the engine stops it: the conversation host handed over$/.test(l.text)).length;
  const finishing = after.filter((l) => /the engine stops it: the conversation host handed over; not killed/.test(l.text)).length;
  const leftLive = after.filter((l) => /left to the next conversation host as it runs/.test(l.text)).length;
  const leftClosed = after.filter((l) => /left to the next conversation host, its input closed/.test(l.text)).length;
  const kept = after.map((l) => /left (\d+) program\(s\) running for the next conversation host/.exec(l.text)).find(Boolean);
  return { at: h.at, text: h.text, stopped, finishing, leftLive, leftClosed, kept: kept ? Number(kept[1]) : -1 };
}

/* How each chat tab of window `w` ended once the conversation host changed hands: [{ id, ending }], `ending` 'open'
   (its chat page, with no banner over it), 'try again' (a page that says the conversation has not opened, or a history
   page's banner, with its button to open it again: src/host/chat-editor.js) or 'neither' (anything else, such as an
   opening block left with no way out). Each tab is brought to the front to be read. */
async function tabEndings(t, w) {
  const ids = await w.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => x.input.uri.path.split("/")[1]);`).catch(() => []) || [];
  const out = [];
  for (const id of ids) {
    await w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
      if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false }); return !!t;`, id).catch(() => {});
    const read = () => t.until(async () => {
      const f = await t.frameWith(w.page, '#input, #atTryAgain', 3000);
      if (!f) return null;
      /* The chat page takes the opening block away once it has drawn the conversation (media/chat.js); a page still
         opening is read again. */
      return f.evaluate(() => {
        const bar = document.querySelector('#heldBar:not([hidden])');
        if (document.getElementById('input') && !document.getElementById('atSplash') && !bar) return 'open';
        if (document.getElementById('atTryAgain') || (bar && bar.querySelector('.held-retry:not([hidden])'))) return 'try again';
        return null;
      }).catch(() => null);
    }, 30000);
    out.push({ id, ending: (await read()) || 'neither' });
  }
  return out;
}

async function round(t, n, mix) {
  const { check, until, sleep } = t;
  const label = `${mix ? 'host-handover-mix' : 'host-handover'}${n > 1 || t.rounds > 1 ? ` round ${n}` : ''}`;
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const { readClaim } = require(path.join(ROOT, 'src', 'agent-host', 'handoff.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  const hostLog = path.join(d.run, 'host.log');
  /* No host of an earlier step or round on this home, nor a build.json in d.run, the record of the build an earlier
     window asked the host to run. */
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
  let logFrom = 0;
  try { logFrom = fs.statSync(hostLog).size; } catch (_) { logFrom = 0; }
  const marks = [];
  const mark = (what) => { marks.push({ at: Date.now(), what }); };

  let older = '';
  try { older = await oldPackage(path.join(t.root, 'old-package')); } catch (e) { check(false, `${label}: the released package ${OLD_VERSION} is available`, e.message); return null; }
  /* The older package arrives under another name, since a copy of the tree leaves out .vsix files; VS Code installs a
     file only if its name ends in .vsix. */
  if (!/\.vsix$/i.test(older)) {
    const copy = path.join(t.root, 'old-package', `${path.basename(older).replace(/\.[^.]*$/, '').replace(/\.vsix$/i, '')}.vsix`);
    fs.mkdirSync(path.dirname(copy), { recursive: true });
    fs.copyFileSync(older, copy);
    older = copy;
  }
  if (process.env.AGENT_TOWER_HANDOVER_TRACE === '1') {
    try { older = tracedPackage(older, path.join(t.root, 'old-package')); } catch (e) { check(false, `${label}: the released package is traced`, e.message); return null; }
  }
  const name = `hh${mix ? 'm' : ''}${n}`;
  const exts = path.join(t.root, `exts-${name}`);
  const user = path.join(t.root, `user-${name}`);
  const codexLog = path.join(t.root, `${name}-codex.jsonl`);
  const hold = path.join(t.root, `${name}-release`);
  const w = await t.second({ 'agentTower.chat.runInBackground': true,
    'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [FAKE_CODEX], env: { FAKE_CODEX_LOG: codexLog, FAKE_CODEX_KEEP: path.join(t.root, `${name}-codex-threads.json`) } }] }, name, { vsix: older });
  const install = (pkg) => t.code(['--install-extension', pkg, `--extensions-dir=${exts}`, `--user-data-dir=${user}`, '--force'], t.env);
  const reloaded = async () => { await w.reload(); return until(() => w.ext('return !!(api && api.test);').catch(() => false), 60000); };
  const tabs = () => w.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => x.input.uri.path.split("/")[1]);`).catch(() => []);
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
  /* Brings the tab of `id` to the front, since a tab behind another has no page to read, and waits until its page is
     idle with `text` in it at least `times` times. */
  const answered = async (id, text, times = 1, ms = 60000) => { await front(id, 15000); return until(async () => {
    const f = await t.frameWith(w.page, '#input', 2000, id);
    const k = f ? await f.evaluate(idleCount, text).catch(() => -1) : -1;
    return k >= times ? k : null;
  }, ms); };
  /* Reads where the work stands on its pages: whether the command's page is working and each permission's card shows.
     A page can take a while to come back after a reload, the first one most: on a Windows runner the command's page,
     the first one read, was still catching up 40 s after the window came back and showed the command running 20 s
     later, while the older host ran the command all along. So the page is looked for again until it comes back, and a
     page that went away is looked for anew, within PAGE_BACK_MS in all with the wait for the command to show as
     running. `busy` says whether that page was found, how long it took to be found (-1 if it was not) and how long to
     show the command running. */
  const work = async (busy, ask, ocWait) => {
    const from = Date.now();
    let fb = null;
    let found = -1;
    const shows = (f) => f.evaluate(() => (document.body.dataset.status === 'working' && /Running a long command/.test(document.getElementById('log').textContent)) || null)
      .catch(() => { fb = null; return null; });
    const running = !!(await until(async () => {
      if (!fb) {
        fb = await front(busy.id, 5000);
        if (!fb) return null;
        if (found < 0) found = Date.now() - from;
      }
      return shows(fb);
    }, PAGE_BACK_MS));
    const shown = Date.now() - from;
    const fa = await front(ask.id, 30000);
    const asking = !!fa && !!(await until(() => fa.$(ALLOW), 10000));
    const fo = ocWait ? await front(ocWait, 30000) : null;
    const ocAsking = !!fo && !!(await until(() => fo.$(ALLOW), 10000));
    return { running, asking, ocAsking, busy: { page: found >= 0, foundMs: found, runningMs: running ? shown : -1 } };
  };
  const opened = [];
  let out = null;
  try {
    // H1. In the released package's host: a command running, permissions waiting, idle conversations of each agent.
    check(await w.ext('return api.test.usesHost();') === true, `${label}: the window of the released package runs its conversations in the conversation host`);
    const tOf = { page: w.page, call: w.call, check, until, folder: t.folder, root: t.root };
    /* The stand-in writes each conversation's transcript, as Claude Code does, from which a host that did not run a
       conversation's program shows its history. */
    const busy = await common.open(tOf, name, TRANSCRIPT);
    if (busy) { opened.push(busy); await busy.send(`[turn:host-mix] hold ${hold}`); }
    check(!!busy && !!(await until(() => busy.f.evaluate(() => /Running a long command/.test(document.getElementById('log').textContent) || null), 30000)),
      `${label}: in the released host a Claude Code conversation runs a command that has not ended`);
    const ask = await common.open(tOf, name, TRANSCRIPT);
    if (ask) { opened.push(ask); await ask.send('[turn:host-mix] ask'); }
    check(!!ask && !!(await until(() => ask.f.$(ALLOW), 30000)), `${label}: another waits for a permission`);
    const idle = await common.open(tOf, name, TRANSCRIPT);
    if (idle) { opened.push(idle); await idle.send('Say the single word idlebefore'); }
    check(!!idle && !!(await idle.ended('idlebefore')), `${label}: a third answers and is idle`);
    const fresh = async (command) => {
      const known = (await tabs()) || [];
      await w.call(`await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand(${JSON.stringify(command)});`).catch(() => {});
      return until(async () => ((await tabs()) || []).find((x) => !known.includes(x)) || null, 20000) || '';
    };
    const ocWait = await fresh('agentTower.chat.newConversation');
    const fw = ocWait ? await say(ocWait, ASKS) : null;
    check(!!fw && !!(await until(() => fw.$(ALLOW), 30000)), `${label}: an OpenCode conversation waits for a permission`);
    const oc = await fresh('agentTower.chat.newConversation');
    check(!!oc && !!(await say(oc, 'Say: before the swap')) && !!(await answered(oc, 'before the swap', 2)), `${label}: another OpenCode conversation answers and is idle`);
    const cxStart = await fresh('agentTower.chat.newCodexConversation');
    const fc = cxStart ? await say(cxStart, 'Hello from the host-handover step') : null;
    const cx = fc ? await until(async () => { const id = await fc.evaluate(() => document.body.dataset.conversation || '').catch(() => ''); return id && id !== cxStart ? id : null; }, 30000) || cxStart : '';
    check(!!cx && !!(await answered(cx, 'Running it.')), `${label}: a Codex conversation answers and is idle`);
    const first = hostProcesses(base);
    const oldBuild = buildOfProc(first[0]);
    check(first.length === 1 && !!oldBuild, `${label}: one host runs, from the released package's copy`, first);
    mark('work going in the released host');

    // H2. Install the package under test over it and only reload the window.
    mark('installing the package under test');
    const r1 = install(t.vsix);
    check(r1.status === 0, `${label}: the package under test installs over the released one, in the same folders`, r1.out);
    mark('reloading the window');
    await reloaded();
    mark('the window of the package under test is up');
    /* The window claims its build once the older host's hello comes (remote.js considerHandover()), which can be a few
       milliseconds after its extension is up. */
    const claim = await until(() => { const c = readClaim(d); return c && c.build && c.build !== oldBuild ? c : null; }, 30000) || readClaim(d);
    check(!!claim && !!claim.build && claim.build !== oldBuild, `${label}: the new build is claimed`, { claim, oldBuild });
    const s2 = await work(busy, ask, ocWait);
    mark(`after the swap: command running ${s2.running}, Claude Code permission waiting ${s2.asking}, OpenCode permission waiting ${s2.ocAsking}, command's page ${JSON.stringify(s2.busy)}`);
    check(s2.running && s2.asking && s2.ocAsking, `${label}: after the swap the command still runs and both permissions still wait, on their pages`, s2);
    /* The idle Claude Code and Codex conversations, whose tabs were open before the update, show their earlier
       messages once the window is back. The earlier host hands an idle one over at once: the newer host relays it from
       that host, then takes it on and gives its events anew, which its page is drawn from whenever they come while the
       page opens (chat/src/host/reset-history.js); or it opens it itself once the earlier host has gone, from the
       agent's own record, which the stand-in Codex keeps across its app-servers (FAKE_CODEX_KEEP, as Codex keeps its
       rollouts). */
    const shown = { claude: !!(await answered(idle.id, 'idlebefore', 2, PAGE_BACK_MS)), codex: !!(await answered(cx, 'Running it.', 1, PAGE_BACK_MS)) };
    mark(`after the swap the idle pages show their earlier messages: ${JSON.stringify(shown)}`);
    check(shown.claude && shown.codex, `${label}: after the swap the idle Claude Code and Codex conversations' pages show their earlier messages`, shown);
    if (mix) {
      mark('installing the released package back');
      const r2 = install(older);
      check(r2.status === 0, `${label}: the released package installs back over it`, r2.out);
      await reloaded();
      mark('the window of the released package is up again');
      const s3 = await work(busy, ask, ocWait);
      mark(`after putting the release back: command running ${s3.running}, Claude Code permission waiting ${s3.asking}, OpenCode permission waiting ${s3.ocAsking}`);
      check(s3.running && s3.asking && s3.ocAsking, `${label}: with the release put back the command still runs and both permissions still wait`, s3);
      mark('installing the package under test once more');
      const r3 = install(t.vsix);
      check(r3.status === 0, `${label}: and the package under test once more`, r3.out);
      await reloaded();
      mark('the window of the package under test is up again');
      const s4 = await work(busy, ask, ocWait);
      mark(`after the second swap: command running ${s4.running}, Claude Code permission waiting ${s4.asking}, OpenCode permission waiting ${s4.ocAsking}`);
      check(s4.running && s4.asking && s4.ocAsking, `${label}: after the second swap the command still runs and both permissions still wait`, s4);
    } else {
      /* Waits WATCH_MS with the work going, in case a host hands over now. */
      await sleep(WATCH_MS);
      const s3 = await work(busy, ask, ocWait);
      mark(`${WATCH_MS / 1000} s on: command running ${s3.running}, Claude Code permission waiting ${s3.asking}, OpenCode permission waiting ${s3.ocAsking}`);
      check(s3.running && s3.asking && s3.ocAsking, `${label}: ${WATCH_MS / 1000} s on the command still runs and both permissions still wait`, s3);
    }

    // H3. host-handover: the OpenCode permission answered first, which an older host may wait for, while one Claude
    // Code conversation's command runs and another's permission waits; the host may hand over then, leaving those
    // programs to the next one.
    let allow2 = null;
    let movedEarly = null;
    const newBuildOf = () => (readClaim(d) || {}).build || '';
    const runsNew = () => { const now = hostProcesses(base); return now.length === 1 && newBuildOf() && buildOfProc(now[0]) === newBuildOf() ? now : null; };
    if (!mix) {
      mark('answering the OpenCode permission while the Claude Code command runs and its permission waits');
      const fw2 = await front(ocWait);
      allow2 = fw2 ? await until(() => fw2.$(ALLOW), 15000) : null;
      if (allow2) await allow2.click().catch(() => {});
      movedEarly = await until(runsNew, WATCH_MS);
      mark(`the host runs the new build before the Claude Code work ends: ${!!movedEarly}`);
      const s4 = await work(busy, ask, null);
      mark(`then: command running ${s4.running}, Claude Code permission waiting ${s4.asking}`);
      check(s4.running && s4.asking, `${label}: with the OpenCode permission answered, the Claude Code command still runs and its permission still waits, on their pages`, s4);
    }

    // H4. Once the work is over, each turn has ended with its reply and the host runs the new build.
    mark('releasing the command and answering the permissions');
    fs.writeFileSync(hold, 'go');
    const fa2 = await front(ask.id);
    const allow = fa2 ? await until(() => fa2.$(ALLOW), 15000) : null;
    if (allow) await allow.click().catch(() => {});
    if (mix) {
      const fw2 = await front(ocWait);
      allow2 = fw2 ? await until(() => fw2.$(ALLOW), 15000) : null;
      if (allow2) await allow2.click().catch(() => {});
    }
    const heldEnded = !!(await answered(busy.id, HOLD.done, 1, 30000));
    const askEnded = !!allow && !!(await answered(ask.id, ASK.allowed, 1, 30000));
    mark(`the command's turn ended with its reply ${heldEnded}; the Claude Code permission answered ${!!allow}, its turn ended with its reply ${askEnded}; the OpenCode permission answered ${!!allow2}`);
    check(heldEnded, `${label}: the command ends and its turn ends with its reply`);
    check(askEnded, `${label}: once the permission is answered, its turn ends with its reply`);
    check(!!allow2, `${label}: the OpenCode permission is still there to answer`);
    const newBuild = newBuildOf();
    const moved = await until(runsNew, HANDOVER_MS);
    mark(`the host runs the new build ${!!moved}`);
    check(!!moved, `${label}: once nothing is busy the host runs the new build`, { newBuild, hosts: hostProcesses(base) });
    check(!!(await say(idle.id, 'Say the single word idlemoved')) && !!(await answered(idle.id, 'idlemoved', 2)), `${label}: the idle Claude Code conversation answers through the new host`);
    /* Every tab opened while the host changed hands ends with its conversation open, or with a page that offers to open
       it again; none is left on a page with no way out. */
    const endings = await tabEndings(t, w);
    mark(`the tabs once the host runs the new build: ${endings.map((e) => e.ending).join(', ')}`);
    check(endings.length >= 6 && endings.every((e) => e.ending === 'open' || e.ending === 'try again'),
      `${label}: each tab opened while the host changed hands ended with its conversation open, or with Try again on its page`, endings);
    const fb3 = await front(busy.id);
    const kept = fb3 ? await fb3.evaluate((x) => { const t = document.getElementById('log').textContent; return { started: /Running a long command/.test(t), ended: t.includes(x) }; }, HOLD.done).catch(() => null) : null;
    check(!!kept && kept.started && kept.ended, `${label}: on the new host the command's page still has its whole turn, from its first reply to its last`, kept);
    if (n === 1) {
      await front(busy.id);
      await w.page.mouse.move(2, 450);
      const look = { on: w.page, part: EDITOR, features: ['host upgrade handover'],
        expect: `A Claude Code chat tab in front, among the tabs of six conversations: its page has the message "[turn:host-mix] hold" and a path, the reply "Running a long command.", a Bash call of "${HOLD.command}" shown finished, and the reply "${HOLD.done}"; its message box at the foot is empty and idle. No blank page, no error notice, no note that the turn was stopped.` };
      if (mix) await t.shot('hhm1-after-handover', look);
      else await t.shot('hh1-after-handover', look);
    }
    const lines = hostLines(hostLog, logFrom);
    const h = handover(lines);
    const released = (marks.find((m) => m.what === 'releasing the command and answering the permissions') || {}).at || 0;
    const early = !!h && h.at < released;
    const tookOn = lines.map((l) => /took on (\d+) program\(s\) an earlier host left running/.exec(l.text)).filter(Boolean).map((m) => Number(m[1])).pop() || 0;
    const stale = lines.filter((l) => /another process added to its transcript/.test(l.text)).length;
    out = { early, handedOver: !!h, ...(h || {}), released, tookOn, stale };
    check(!early || tookOn >= 2, `${label}: the next host takes on the programs left running`, { tookOn, h });
    check(stale === 0, `${label}: no host stops a program it took on because of something that program wrote to its own transcript`, { stale });
    check(!early || h.leftLive + h.leftClosed >= 2,
      `${label}: a host that hands over while the work goes on leaves the command's and the permission's programs running for the next host`, h);
  } finally {
    const lines = hostLines(hostLog, logFrom);
    for (const l of lines.filter((x) => /handing the host over|program\(s\) running for the next|the engine stops it|left to the next conversation host|took on .* program|listening on|channel starts changed|starts again with them|another process added|^trace|Claude Code: trace/.test(x.text))) {
      marks.push({ at: l.at, what: `host ${l.pid}: ${l.text.replace(/ on \S+host\.sock/, '')}` });
    }
    const t0 = marks.length ? Math.min(...marks.map((m) => m.at)) : 0;
    for (const m of marks.sort((a, b) => a.at - b.at)) console.log(`  note  ${label} ${new Date(m.at).toISOString().slice(11, 23)} (+${((m.at - t0) / 1000).toFixed(1)} s) ${m.what}`);
    if (out) console.log(`  note  ${label} result: ${out.handedOver ? `handed over ${out.early ? `${((out.released - out.at) / 1000).toFixed(1)} s before the work was released` : 'after the work was released'}, programs left running ${out.kept} (${out.leftLive} as they run, ${out.leftClosed} finishing), stopped ${out.stopped}, stopped but not killed ${out.finishing}, taken on by the next host ${out.tookOn}` : 'no hand-over in the log'}`);
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, `${name}-last.png`) }).catch(() => {});
    try { fs.writeFileSync(path.join(t.out, `${name}-host.log`), fs.readFileSync(hostLog).subarray(logFrom)); } catch (_) { /* none */ }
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

/* t: { check, shot, until, sleep, frameWith, second, root, folder, home, vsix, code, env, out } */
async function run(t, { mix = false } = {}) {
  const rounds = Math.max(1, Number(process.env.AGENT_TOWER_HANDOVER_ROUNDS) || 1);
  const results = [];
  for (let n = 1; n <= rounds; n++) results.push(await round({ ...t, rounds }, n, mix));
  if (rounds > 1) {
    const got = results.filter(Boolean);
    console.log(`  note  ${mix ? 'host-handover-mix' : 'host-handover'}: ${got.length} of ${rounds} round(s) ran to the end; the host handed over before the work was released in ${got.filter((r) => r.early).length}, `
      + `and left fewer than two programs running for the next host in ${got.filter((r) => r.early && r.leftLive + r.leftClosed < 2).length}`);
  }
}

module.exports = { run, hostLines, handover, tabEndings };
