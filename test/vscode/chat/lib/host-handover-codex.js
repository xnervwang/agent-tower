// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex conversations with work going as the conversation host changes hands, for test/vscode/chat/run.js (step
 * host-handover-codex) on the fake backend and the stand-in Codex app-server (test/fake-codex/adopt.js over
 * release-file.js and conv.js). A window of its own, with agentTower.chat.runInBackground on, runs a build of its own
 * of the package under test (lib/own-build.js), with one Codex channel.
 *
 * Three times over, the host changes hands with four Codex conversations on that channel's app-server: one runs a turn
 * held until the step releases it, with a message queued behind it; one waits on an approval; one waits on a question;
 * one is idle. The host is restarted with Restart Background Process; then the package under test is installed over the
 * window's build with --force and the window only reloaded, so that the host hands its conversations over to that
 * newer build one at a time; then the host is killed, and the window starts the next one. On a restart and a kill the
 * app-server goes on under the next host: the same process, not sent initialize again nor asked to resume a
 * conversation. The approval and the question are answered there, the held turn and the one of the queued message
 * released, and each turn ends with its reply, once; the idle conversation answers its next message through the same
 * app-server. Handing over to the newer build, the idle conversation goes to the newer host at once while the others
 * stay on the earlier host's app-server, answered and released there through the newer host, each turn ending once;
 * then each goes to the newer host, the idle one answers its next message there, and the earlier host exits.
 *
 * It takes the picture hc1-after-handover of the approval's page after the hand-over to the newer build.
 *
 * The step prints a timeline of what it did and what the host logged, and copies the host's log, the stand-in's log and
 * the window's logs into the run's folder.
 */
const fs = require('fs');
const path = require('path');
const { hostProcesses, processesWith, stopHostFirstOnWindows } = require('./agent-host');
const { hostLines } = require('./host-handover');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EXTRAS = [path.join(ROOT, 'test', 'fake-codex', 'adopt.js'), path.join(ROOT, 'test', 'fake-codex', 'release-file.js')];
const EDITOR = '#workbench\\.parts\\.editor';
const HOLD = 'hold';
const QUEUED = 'hold the queued words';
const ALLOW = '#log .permission:not(.settled) button[data-decision="allowOnce"], #log .permission:not(.settled) button[data-decision="accept"]';
/* How long a host may take to start, or to hand over once asked. */
const HOST_MS = 90000;
const PASSES = Object.freeze(['restart', 'newer build', 'crash']);

/* The build of the host copy a host process runs from (src/agent-host/install.js names the copy after it). */
const buildOfProc = (proc) => { const m = /[\\/]host[\\/][^\\/\s"]+-([0-9a-f]{12})[\\/]+src[\\/]+agent-host[\\/]+main\.js/.exec(proc ? proc.args : ''); return m ? m[1] : ''; };

/* t: { check, shot, until, sleep, frameWith, second, root, home, vsix, code, env, out } */
async function run(t) {
  const { check, until, sleep } = t;
  const label = 'host-handover-codex';
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const { readClaim } = require(path.join(ROOT, 'src', 'agent-host', 'handoff.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  const hostLog = path.join(d.run, 'host.log');
  /* No host of an earlier step on this home, nor a claim of its build. */
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
  let logFrom = 0;
  try { logFrom = fs.statSync(hostLog).size; } catch (_) { logFrom = 0; }
  const marks = [];
  const mark = (what) => { marks.push({ at: Date.now(), what }); };

  const name = 'hc';
  const exts = path.join(t.root, `exts-${name}`);
  const user = path.join(t.root, `user-${name}`);
  const codexLog = path.join(t.root, `${name}-codex.jsonl`);
  const state = path.join(t.root, `${name}-codex-state.json`);
  const release = path.join(t.root, `${name}-release`);
  /* On the stand-in's command line, so that this step finds its own app-servers among the machine's processes. */
  const runMark = `--hc-run=${process.pid}-${Date.now()}`;
  let released = 0;
  const releaseNow = () => { released += 1; fs.writeFileSync(release, String(released)); };
  const w = await t.second({ 'agentTower.chat.runInBackground': true,
    'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [FAKE_CODEX, runMark],
      env: { FAKE_CODEX_LOG: codexLog, FAKE_CODEX_EXTRA: EXTRAS.join(path.delimiter), FAKE_CONV_STATE: state, FAKE_CODEX_RELEASE: release } }] }, name, { ownBuild: true });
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
  /* A new Codex conversation sent `words`: { tab, id }, the id its tab was opened under and the id it runs under (they
     differ once the first message starts the conversation), null when it did not start. */
  const open = async (words) => {
    const known = (await tabs()) || [];
    await w.call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const tab = await until(async () => ((await tabs()) || []).find((x) => !known.includes(x)) || null, 20000) || '';
    const f = tab ? await say(tab, words) : null;
    const id = f ? await until(async () => { const x = await f.evaluate(() => document.body.dataset.conversation || '').catch(() => ''); return x && x !== tab ? x : null; }, 30000) || tab : '';
    return id ? { tab, id } : null;
  };
  /* The page of conversation `c` ({ tab, id }), its tab brought to the front first. */
  const pageOf = async (c, ms = 20000) => {
    await w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && [arg.tab, arg.id].includes(x.input.uri.path.split("/")[1]));
      if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false }); return !!t;`, c).catch(() => {});
    return t.frameWith(w.page, '#input', ms, c.id);
  };
  const sayTo = async (c, words) => {
    for (let k = 0; k < 2; k++) {
      const f = await pageOf(c);
      const ready = f ? await until(() => f.evaluate(() => { const i = document.getElementById('input'); return !!i && !i.disabled && !i.readOnly || null; }).catch(() => null), 20000) : null;
      if (!ready) continue;
      try { await f.fill('#input', words, { timeout: 10000 }); await f.press('#input', 'Enter'); return f; } catch (_) { await sleep(1000); }
    }
    return null;
  };
  /* The page of `c` in front: its status, how many times `text` is in it (less the times it is the start of `less`),
     and whether a request waits on it. The log's rows out of sight are drawn while the page is read, as idleCount()
     of host-mix.js draws them: a skipped row has no innerText. */
  const look = async (c, text = '', less = '') => {
    const f = c ? await pageOf(c) : null;
    return f ? f.evaluate(([x, y]) => { const log = document.getElementById('log'); const kept = log ? [...log.children].map((r) => [r, r.style.contentVisibility]) : [];
      for (const [r] of kept) r.style.contentVisibility = 'visible';
      const t = document.body.innerText;
      for (const [r, v] of kept) r.style.contentVisibility = v;
      const n = (w) => (w ? t.split(w).length - 1 : 0);
      return { status: document.body.dataset.status || '', count: n(x) - n(y), approval: !!document.querySelector('#log .permission:not(.settled)'),
        question: !!document.querySelector('.question:not(.settled)') }; }, [text, less]).catch(() => null) : null;
  };
  const idleWith = (c, text, times = 1, ms = 30000, less = '') => until(async () => { const s = await look(c, text, less); return s && s.status === 'idle' && s.count >= times ? s.count : null; }, ms);
  /* The stand-in app-servers of this step that run now, by process id. */
  const appServers = () => processesWith(runMark).filter((p) => p.args.includes('fake-codex-app-server.js')).map((p) => p.pid).sort((a, b) => a - b);
  const logged = () => { try { return fs.readFileSync(codexLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  const hostLogLines = () => hostLines(hostLog, logFrom);
  const results = [];
  try {
    check(await w.ext('return api.test.usesHost();') === true, `${label}: the window runs its conversations in the conversation host`);
    for (const how of PASSES) {
      const tag = `${label} (${how})`;
      // C1. The work going: a held turn with a message queued behind it, an approval and a question waiting, an idle one.
      const queuedBefore = hostLogLines().filter((l) => /: the conversation took a message \(queued\)/.test(l.text)).length;
      const held = await open(HOLD);
      const working = !!held && !!(await until(async () => { const s = await look(held); return s && s.status === 'working' ? s : null; }, 30000));
      if (working) await sayTo(held, QUEUED);
      const queued = working && !!(await until(() => hostLogLines().filter((l) => /: the conversation took a message \(queued\)/.test(l.text)).length > queuedBefore || null, 30000));
      const approval = await open('ask approval');
      const asking = !!approval && !!(await until(async () => { const s = await look(approval); return s && s.approval ? s : null; }, 30000));
      const question = await open('ask question');
      const questioning = !!question && !!(await until(async () => { const s = await look(question); return s && s.question ? s : null; }, 30000));
      const idle = await open('Say before');
      const quiet = !!idle && !!(await idleWith(idle, 'Done: Say before'));
      check(working && queued && asking && questioning && quiet, `${tag}: a Codex turn runs with a message queued behind it, an approval and a question wait, and another conversation is idle`,
        { working, queued, asking, questioning, quiet });
      const servers = appServers();
      check(servers.length === 1, `${tag}: one stand-in app-server runs them all`, servers);
      const before = hostProcesses(base);
      const hostPid = before.length === 1 ? before[0].pid : 0;
      /* What the step's app-server was asked, by its process id: other stand-ins of the channel share the log. */
      const asked = (method) => logged().filter((l) => l.method === method && l.pid === servers[0]).length;
      const inits = asked('initialize');
      const resumes = asked('thread/resume');
      mark(`${how}: the work goes on in host ${hostPid}, app-server ${servers.join(', ')}`);

      // C2. The host changes hands.
      if (how === 'restart') w.call('return vscode.commands.executeCommand("agentTower.chat.restartBackgroundHost");', undefined, 60000).catch(() => {});
      else if (how === 'newer build') {
        const r = install(t.vsix);
        check(r.status === 0, `${tag}: the package under test installs over the window's build, in the same folders`, r.out);
        await reloaded();
      } else if (hostPid) process.kill(hostPid, 'SIGKILL');
      const claimed = how === 'newer build' ? ((await until(() => { const c = readClaim(d); return c && c.build && c.build !== buildOfProc(before[0]) ? c : null; }, 30000)) || {}).build || '' : '';
      /* Handing over to the newer build, the earlier host goes on beside the next one with the conversations that have
         work going (host.js retire()). */
      const newer = how === 'newer build';
      const next = await until(() => {
        const now = hostProcesses(base);
        if (newer) return now.length === 2 && now.some((p) => p.pid === hostPid) && now.some((p) => buildOfProc(p) === claimed) ? now.filter((p) => p.pid !== hostPid) : null;
        return now.length === 1 && now[0].pid !== hostPid && (!claimed || buildOfProc(now[0]) === claimed) ? now : null;
      }, HOST_MS);
      mark(`${how}: the next host is ${next ? next[0].pid : 'not there'}`);
      check(!!next, `${tag}: the next host runs${claimed ? ', from the newer build, beside the earlier one' : ''}`, { before, now: hostProcesses(base), claimed });
      /* The pages are worked only once the next host has taken the app-server on and read its output up to where the
         host before left it: until then a page shows what it had, and an answer given there reaches no host. A killed
         host's lock is taken over only once it is stale, some seconds on. Handing over to the newer build, the idle
         conversation goes to the newer host at once instead. */
      const nextPid = next ? next[0].pid : 0;
      const movedOut = (c) => !!c && hostLogLines().some((l) => l.pid === hostPid && l.text.startsWith(`codex:${c.id} moves to the newer host`));
      if (newer) check(!!(await until(() => movedOut(idle) || null, HOST_MS)) && !movedOut(held) && !movedOut(approval) && !movedOut(question),
        `${tag}: the idle conversation goes to the newer host at once, the ones with work going stay in the earlier host`);
      else {
        const tookOn = await until(() => hostLogLines().some((l) => l.pid === nextPid && /Codex: the app-server \d+ taken on is read up to where the earlier host left it/.test(l.text)) || null, HOST_MS);
        check(!!tookOn, `${tag}: the next host takes the app-server on and reads it up to where the host before left it`, { nextPid });
      }
      /* Handing over to the newer build, the newer host starts an app-server of its own for the idle conversation. */
      const still = newer ? appServers().filter((pid) => servers.includes(pid)) : appServers();
      check(JSON.stringify(still) === JSON.stringify(servers), `${tag}: the same app-server runs on${newer ? ' in the earlier host' : ' under it'}`, { before: servers, now: appServers() });

      // C3. The work goes on there: each request still waits, and each turn ends with its reply, once.
      const sa = await until(async () => { const s = await look(approval); return s && s.approval ? s : null; }, 30000);
      const sq = await until(async () => { const s = await look(question); return s && s.question ? s : null; }, 30000);
      const sh = await look(held);
      check(!!sa && !!sq && !!sh && sh.status === 'working', `${tag}: the approval and the question still wait, and the held turn still runs, on their pages`, { sa, sq, sh });
      const answersBefore = logged().filter((l) => l.answer !== undefined).length;
      const fa = await pageOf(approval);
      const allow = fa ? await until(() => fa.$(ALLOW), 15000) : null;
      if (allow) await allow.click().catch(() => {});
      const fq = await pageOf(question);
      if (fq) {
        await fq.evaluate(() => {
          const card = [...document.querySelectorAll('.question:not(.settled)')].pop();
          if (!card) return;
          const blue = [...card.querySelectorAll('label.q-option')].find((l) => /blue/i.test(l.textContent));
          if (blue) blue.querySelector('input').click();
          const go = card.querySelector('.q-submit');
          if (go) go.click();
        }).catch(() => {});
      }
      releaseNow();
      const heldDone = await until(async () => { const s = await look(held, `Done: ${HOLD}`, `Done: ${QUEUED}`); return s && s.count >= 1 ? s.count : null; }, 30000);
      await sleep(1000);
      releaseNow();
      const queuedDone = await idleWith(held, `Done: ${QUEUED}`);
      const approved = await idleWith(approval, 'approved: accept');
      const chose = await idleWith(question, 'You chose blue.');
      await sleep(1500);
      const counts = { held: (await look(held, `Done: ${HOLD}`, `Done: ${QUEUED}`) || {}).count, queued: (await look(held, `Done: ${QUEUED}`) || {}).count,
        approved: (await look(approval, 'approved: accept') || {}).count, chose: (await look(question, 'You chose blue.') || {}).count };
      mark(`${how}: replies ${JSON.stringify(counts)}`);
      check(!!heldDone && !!queuedDone && counts.held === 1 && counts.queued === 1, `${tag}: the held turn and then the queued message's turn end with their replies, each once`, counts);
      /* Handing over to the newer build, the approval and the question are answered through the newer host in the earlier
         host's app-server, which the stand-in logs. The stand-in keeps those two turns out of the conversations' saved
         state, so once a conversation has gone to the newer host its page, read again there, no longer shows their
         replies. */
      if (newer) {
        const answers = logged().filter((l) => l.answer !== undefined).length - answersBefore;
        check(!!allow && answers === 2, `${tag}: the approval and the question, answered through the newer host, reach the earlier host's app-server once each`, { allow: !!allow, answers, counts });
      } else {
        check(!!allow && !!approved && counts.approved === 1, `${tag}: the approval answered in the next host, its turn ends approved, once`, { allow: !!allow, approved, counts });
        check(!!chose && counts.chose === 1, `${tag}: the question answered in the next host, its turn ends with the answer, once`, { chose, counts });
      }
      check(asked('initialize') === inits && inits === 1 && asked('thread/resume') === resumes,
        `${tag}: the app-server was sent initialize once, by the host that started it, and not asked to resume a conversation after the change`,
        { inits, now: asked('initialize'), resumesBefore: resumes, resumesNow: asked('thread/resume'), server: servers[0],
          initialized: logged().filter((l) => l.method === 'initialize' && l.pid).map((l) => l.pid) });
      if (idle) await sayTo(idle, 'Say after');
      /* One that went to the newer host opens there once the earlier host's app-server lets it go, about a minute after
         it was closed there while that app-server ran the others (src/engines/codex/holders.js). */
      const goesOn = idle ? await idleWith(idle, 'Done: Say after', 1, newer ? 120000 : 30000) : null;
      if (newer) {
        check(!!goesOn, `${tag}: the idle conversation answers its next message through the newer host`, { goesOn });
        const alone = await until(() => { const now = hostProcesses(base); return now.length === 1 && buildOfProc(now[0]) === claimed ? now : null; }, HOST_MS);
        const went = [held, approval, question].filter(movedOut).length;
        mark(`${how}: ${went} of the other three went to the newer host by themselves; the newer host runs alone ${!!alone}`);
        check(!!alone, `${tag}: once their turns are over the others go to the newer host too, and the earlier host exits`, { hosts: hostProcesses(base), went });
      } else check(!!goesOn && JSON.stringify(appServers()) === JSON.stringify(servers), `${tag}: the idle conversation answers its next message through the same app-server`, { goesOn, now: appServers() });
      if (how === 'newer build' && approval) {
        await pageOf(approval);
        await w.page.mouse.move(2, 450);
        await t.shot('hc1-after-handover', { on: w.page, part: EDITOR, features: ['host handover codex'],
          expect: 'A Codex chat tab in front, after the conversation host handed its conversations over to a newer build: its page has the message "ask approval", a shell call of "echo hi" shown finished, its approval answered (no open request box above the message box), and the reply "approved: accept", once; its message box at the foot is empty and idle. No blank page, no error notice, no note that a turn was stopped or interrupted.' });
      }
      results.push({ how, counts });
      await w.call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    }
  } finally {
    for (const l of hostLogLines().filter((x) => /handing the host over|handing the conversations over|moves to the newer host|goes on here|restarting the host|left running for the next|took on the app-server|read up to where|took on .* program|listening on|could not/.test(x.text))) {
      marks.push({ at: l.at, what: `host ${l.pid}: ${l.text.replace(/ on \S+host\.sock/, '')}` });
    }
    const t0 = marks.length ? Math.min(...marks.map((m) => m.at)) : 0;
    for (const m of marks.sort((a, b) => a.at - b.at)) console.log(`  note  ${label} ${new Date(m.at).toISOString().slice(11, 23)} (+${((m.at - t0) / 1000).toFixed(1)} s) ${m.what}`);
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, `${name}-last.png`) }).catch(() => {});
    try { fs.writeFileSync(path.join(t.out, `${name}-host.log`), fs.readFileSync(hostLog).subarray(logFrom)); } catch (_) { /* none */ }
    try { fs.copyFileSync(codexLog, path.join(t.out, `${name}-codex.jsonl`)); } catch (_) { /* none */ }
    await stopHostFirstOnWindows({ askHost, d, base, until });
    await w.close().catch(() => {});
    try { fs.cpSync(path.join(user, 'logs'), path.join(t.out, `${name}-window-logs`), { recursive: true }); } catch (_) { /* none */ }
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    /* Again, with how the last host ended. */
    try { fs.writeFileSync(path.join(t.out, `${name}-host.log`), fs.readFileSync(hostLog).subarray(logFrom)); } catch (_) { /* none */ }
    for (const pid of appServers()) { try { process.kill(pid, 'SIGTERM'); } catch (_) { /* gone */ } }
    for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
  }
  return results;
}

module.exports = { run };
