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
 * held until the step releases it, with a message queued behind it in Codex's queue; one waits on an approval; one
 * waits on a question; one is idle. The host is restarted with Restart Background Process; then the package under test
 * is installed over the window's build with --force and the window only reloaded; then the host is killed, and the
 * window starts the next one. On a restart and a kill the app-server goes on under the next host: the same process, not
 * sent initialize again nor asked to resume a conversation. The approval and the question are answered there, the held
 * turn and the one of the queued message released, and each turn ends with its reply, once; the idle conversation
 * answers its next message through the same app-server.
 *
 * Installed over by the newer build, the newer host has the earlier one stop all it has (host.js stopEarlier()): the
 * earlier host stops the held turn and the two that wait, declining the approval and the question on its app-server,
 * and exits, and the newer host runs alone, with an app-server of its own. With nothing done, the message queued behind
 * the stopped turn starts a turn of its own there, which the step then releases: its reply comes once, and is counted
 * again a few seconds on; Codex got the message once. The idle conversation answers its next message there. The held
 * conversation is opened after the two that wait, so that the newer host, which reads the histories it relays only
 * after it has asked the earlier host to stop, comes to its history last: where the earlier host has gone by then, the
 * newer host has heard nothing of its queue from there, and the timeline says whether it had.
 *
 * It takes the picture hc1-after-handover of the queued message's page after the update.
 *
 * The step prints a timeline of what it did and what the host logged, and copies the host's log, the stand-in's log and
 * the window's logs into the run's folder.
 */
const fs = require('fs');
const path = require('path');
const { hostProcesses, processesWith, stopHostFirstOnWindows, soleHost } = require('./agent-host');
const { hostLines, tabEndings } = require('./host-handover');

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
      // C1. The work going: an approval and a question waiting, a held turn with a message queued behind it, an idle one.
      //     The held one opens after the two that wait, so that the earlier host lists it after them: a newer host reads
      //     the history of each it relays in that order, after it has asked the earlier host to stop, and the earlier
      //     host may have gone by the time it comes to this one (N1 says which).
      const queuedBefore = hostLogLines().filter((l) => /: the conversation took a message \(queued\)/.test(l.text)).length;
      const approval = await open('ask approval');
      const asking = !!approval && !!(await until(async () => { const s = await look(approval); return s && s.approval ? s : null; }, 30000));
      const question = await open('ask question');
      const questioning = !!question && !!(await until(async () => { const s = await look(question); return s && s.question ? s : null; }, 30000));
      const held = await open(HOLD);
      const working = !!held && !!(await until(async () => { const s = await look(held); return s && s.status === 'working' ? s : null; }, 30000));
      if (working) await sayTo(held, QUEUED);
      const queued = working && !!(await until(() => hostLogLines().filter((l) => /: the conversation took a message \(queued\)/.test(l.text)).length > queuedBefore || null, 30000));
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

      if (how === 'newer build') {
        // N1. Installed over, the window reloaded: the earlier host stops all it has and exits.
        const linesBefore = logged().length;
        const r = install(t.vsix);
        check(r.status === 0, `${tag}: the package under test installs over the window's build, in the same folders`, r.out);
        await reloaded();
        const claimed = ((await until(() => { const c = readClaim(d); return c && c.build && c.build !== buildOfProc(before[0]) ? c : null; }, 30000)) || {}).build || '';
        const alone = await until(() => soleHost(base, { not: hostPid, ok: (p) => buildOfProc(p) === claimed, from: logFrom }), HOST_MS);
        const nextPid = alone ? alone[0].pid : 0;
        mark(`${how}: the newer host is ${nextPid || 'not alone'}`);
        const stops = hostLogLines().some((l) => l.pid === nextPid && /it stops its \d+ conversation\(s\) and lets go of them/.test(l.text));
        check(!!alone && stops, `${tag}: the earlier host stops its conversations and exits, and the host of the newer build runs alone`, { before, now: hostProcesses(base), claimed, stops });
        /* Whether the newer host read the held conversation's history from the earlier host before that host had gone:
           where it did not, it never heard of its queue from there, and the queue goes on all the same (N5). */
        const heldKey = held ? `codex:${held.id}` : '';
        const unread = hostLogLines().some((l) => l.pid === nextPid && l.text.startsWith(`history of ${heldKey}: `));
        const readLater = hostLogLines().some((l) => l.pid === nextPid && l.text === `${heldKey}: its history came from the earlier host; its windows read it again whole`);
        mark(`${how}: the newer host read the held conversation's history from the earlier host before it went: ${unread && !readLater ? 'no' : 'yes'}`);
        // N2. The turns that ran were stopped on the earlier host's app-server, each once, the approval and the question declined.
        const since = () => logged().slice(linesBefore);
        const interrupts = (c) => since().filter((l) => l.method === 'turn/interrupt' && c && l.params && l.params.threadId === c.id).length;
        const answers = since().filter((l) => l.answer !== undefined);
        const declined = answers.some((a) => a.result && a.result.decision === 'decline');
        const unanswered = answers.some((a) => a.result && a.result.answers && !Object.keys(a.result.answers).length);
        check([held, approval, question].every((c) => interrupts(c) === 1) && answers.length === 2 && declined && unanswered,
          `${tag}: the earlier host stops the held turn and the two that wait, each once, declining the approval and the question`,
          { held: interrupts(held), approval: interrupts(approval), question: interrupts(question), answers });
        // N3. The earlier host's app-server is gone; an app-server the newer host started, once, runs them.
        const nowServers = await until(() => { const a = appServers(); return a.length && !a.some((pid) => servers.includes(pid)) ? a : null; }, 30000);
        const inits = nowServers ? logged().filter((l) => l.method === 'initialize' && nowServers.includes(l.pid)).length : -1;
        check(!!nowServers && inits === nowServers.length, `${tag}: the earlier host's app-server is gone, and one the newer host started, sent initialize once, runs them`, { before: servers, now: appServers(), inits });
        // N4. Their pages: the approval and the question wait no more, neither answered; the stopped turn has no reply.
        const sa = await until(async () => { const s = await look(approval, 'approved: accept'); return s && s.status === 'idle' && !s.approval ? s : null; }, 60000);
        const sq = await until(async () => { const s = await look(question, 'You chose blue.'); return s && s.status === 'idle' && !s.question ? s : null; }, 60000);
        check(!!sa && !!sq && sa.count === 0 && sq.count === 0, `${tag}: on their pages the approval and the question wait no more, and neither turn was answered`, { sa, sq });
        // N5. With nothing done, the message queued behind the stopped turn starts one turn of its own in the newer host.
        const kept = () => {
          let st = {};
          try { st = JSON.parse(fs.readFileSync(state, 'utf8')); } catch (_) { st = {}; }
          const c = (held && st[held.id]) || {};
          return { turns: (c.turns || []).filter((x) => (x.items || []).some((i) => i.type === 'userMessage' && JSON.stringify(i.content || []).includes(QUEUED))).length, queue: (c.queue || []).length };
        };
        const began = await until(() => { const k = kept(); return k.turns >= 1 && k.queue === 0 ? k : null; }, 60000);
        const sh = await look(held, `Done: ${HOLD}`, `Done: ${QUEUED}`);
        const pausedShown = await look(held, 'Queue paused');
        check(!!began && began.turns === 1 && !!sh && sh.count === 0 && !!pausedShown && pausedShown.count === 0,
          `${tag}: with nothing done, the message queued behind the stopped turn starts one turn of its own in the newer host, and the stopped turn has no reply`, { began: kept(), sh, pausedShown });
        // N6. Released, that turn ends with its reply, once, and still once 3 s on; Codex got the message once.
        releaseNow();
        const queuedDone = await idleWith(held, `Done: ${QUEUED}`, 1, 60000);
        await sleep(3000);
        const again = await look(held, `Done: ${QUEUED}`);
        const reached = logged().filter((l) => (l.method === 'thread/queue/add' || l.method === 'turn/start') && l.params && held && l.params.threadId === held.id && JSON.stringify(l.params.input || []).includes(QUEUED)).length;
        const counts = { queued: again ? again.count : -1, turns: kept().turns, reached };
        mark(`${how}: replies ${JSON.stringify(counts)}`);
        check(queuedDone === 1 && counts.queued === 1 && counts.turns === 1 && reached === 1,
          `${tag}: released, the queued message's turn ends with its reply, once, counted again 3 s on, and Codex got the message once`, { queuedDone, ...counts });
        // N7. The idle conversation answers its next message through the newer host.
        if (idle) await sayTo(idle, 'Say after');
        /* One that went to the newer host opens there once the earlier host's app-server lets it go (src/engines/codex/holders.js). */
        const goesOn = idle ? await idleWith(idle, 'Done: Say after', 1, 120000) : null;
        check(goesOn === 1, `${tag}: the idle conversation answers its next message through the newer host`, { goesOn });
        if (held) {
          await pageOf(held);
          await w.page.mouse.move(2, 450);
          await t.shot('hc1-after-handover', { on: w.page, part: EDITOR, features: ['host handover codex'],
            expect: `A Codex chat tab in front, after an update stopped the conversations of the earlier version: its page has the message "${HOLD}" with no reply "Done: ${HOLD}" (that turn was stopped), then the message "${QUEUED}" with the reply "Done: ${QUEUED}", once; no queue bar and no word that the queue is paused; its message box at the foot is empty and idle. No blank page, no error notice.` });
        }
        /* Every tab opened while the host changed hands ends with its conversation open, or with a page that offers to
           open it again. */
        const endings = await tabEndings(t, w);
        mark(`${how}: the tabs then: ${endings.map((e) => e.ending).join(', ')}`);
        check(endings.length >= 4 && endings.every((e) => e.ending === 'open' || e.ending === 'try again'),
          `${tag}: each tab opened while the host changed hands ended with its conversation open, or with Try again on its page`, endings);
        results.push({ how, counts });
        await w.call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
        continue;
      }

      // C2. The host changes hands.
      if (how === 'restart') w.call('return vscode.commands.executeCommand("agentTower.chat.restartBackgroundHost");', undefined, 60000).catch(() => {});
      else if (hostPid) process.kill(hostPid, 'SIGKILL');
      const next = await until(() => soleHost(base, { not: hostPid, from: logFrom }), HOST_MS);
      mark(`${how}: the next host is ${next ? next[0].pid : 'not there'}`);
      check(!!next, `${tag}: the next host runs`, { before, now: hostProcesses(base) });
      /* The pages are worked only once the next host has taken the app-server on and read its output up to where the
         host before left it: until then a page shows what it had, and an answer given there reaches no host. A killed
         host's lock is taken over only once it is stale, some seconds on. */
      const nextPid = next ? next[0].pid : 0;
      const tookOn = await until(() => hostLogLines().some((l) => l.pid === nextPid && /Codex: the app-server \d+ taken on is read up to where the earlier host left it/.test(l.text)) || null, HOST_MS);
      check(!!tookOn, `${tag}: the next host takes the app-server on and reads it up to where the host before left it`, { nextPid });
      check(JSON.stringify(appServers()) === JSON.stringify(servers), `${tag}: the same app-server runs on under it`, { before: servers, now: appServers() });

      // C3. The work goes on there: each request still waits, and each turn ends with its reply, once.
      const sa = await until(async () => { const s = await look(approval); return s && s.approval ? s : null; }, 30000);
      const sq = await until(async () => { const s = await look(question); return s && s.question ? s : null; }, 30000);
      const sh = await look(held);
      check(!!sa && !!sq && !!sh && sh.status === 'working', `${tag}: the approval and the question still wait, and the held turn still runs, on their pages`, { sa, sq, sh });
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
      check(!!allow && !!approved && counts.approved === 1, `${tag}: the approval answered in the next host, its turn ends approved, once`, { allow: !!allow, approved, counts });
      check(!!chose && counts.chose === 1, `${tag}: the question answered in the next host, its turn ends with the answer, once`, { chose, counts });
      check(asked('initialize') === inits && inits === 1 && asked('thread/resume') === resumes,
        `${tag}: the app-server was sent initialize once, by the host that started it, and not asked to resume a conversation after the change`,
        { inits, now: asked('initialize'), resumesBefore: resumes, resumesNow: asked('thread/resume'), server: servers[0],
          initialized: logged().filter((l) => l.method === 'initialize' && l.pid).map((l) => l.pid) });
      if (idle) await sayTo(idle, 'Say after');
      const goesOn = idle ? await idleWith(idle, 'Done: Say after', 1, 30000) : null;
      check(!!goesOn && JSON.stringify(appServers()) === JSON.stringify(servers), `${tag}: the idle conversation answers its next message through the same app-server`, { goesOn, now: appServers() });
      /* Every tab opened while the host changed hands ends with its conversation open, or with a page that offers to
         open it again. */
      const endings = await tabEndings(t, w);
      mark(`${how}: the tabs then: ${endings.map((e) => e.ending).join(', ')}`);
      check(endings.length >= 4 && endings.every((e) => e.ending === 'open' || e.ending === 'try again'),
        `${tag}: each tab opened while the host changed hands ended with its conversation open, or with Try again on its page`, endings);
      results.push({ how, counts });
      await w.call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    }
  } finally {
    for (const l of hostLogLines().filter((x) => /handing the host over|handing the conversations over|moves to the newer host|goes on here|restarting the host|left running for the next|took on the app-server|read up to where|took on .* program|listening on|could not|stops its|queue|stopped/.test(x.text))) {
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
