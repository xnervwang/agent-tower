// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The prompts a Claude Code conversation scheduled, once its claude has exited and once Stop Background Conversations
 * has stopped the conversation host, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/claude-stand-in.js). In the host, the conversation's turn (helper/stand-in-turns/claude-stopped-timers.js)
 * schedules a session-only prompt and a durable one, followed in the transcript by more than 8 MB, and its Agent map
 * has both, to be delivered. Both fire once: each card's second line starts with when it fires ("once at" and its
 * time), as the Claude Code panel's row for the CronCreate call says, not with the cron expression that pins that time,
 * on the map opened first and again after the Stop. Their CronCreate rows in the log say under them, in place of the
 * program's words, when each fires, session-only for the one its session alone keeps, and its id, as the Claude Code
 * panel writes them, with no cron expression and no recurring or durable field. When its claude then exits by
 * itself, the open map keeps the session-only prompt, with a grey dot and "Not delivered while no Claude Code process runs this conversation: its
 * next process takes it up again." over it, which stays its hover text as the map's times tick on, and a message sent
 * then starts a claude that takes it
 * up from the transcript, to be delivered again. After Stop, with the host and its claude gone and no other session of
 * the project holding its scheduler lock, the open page's map shows both as not to be delivered, each with a grey dot:
 * the session-only prompt with that hover text, and the durable one with "Will not be delivered: no Claude Code runs in
 * this project to deliver it.". The test opens the map with /tasks beforehand and reads it in the page. After the
 * window reloads, with no claude running the conversation, its map has the session-only prompt again, from the
 * transcript. A message sent then restarts the host and a claude, and the session-only prompt is to be delivered again.
 * Before that Stop, another Claude Code conversation runs a command that does not end (stand-in-turns/host-mix.js) with
 * a message held behind its turn: after the Stop its page shows nothing Queued and its message box has the message's
 * words again, as the host withdrew the message as not sent before it closed the conversation.
 * Then one turn schedules a second session-only prompt, and the following turn deletes it and schedules a third; Rewind
 * session to here on that next message goes on in a copy, whose map has the first session-only prompt only: as with a
 * copy Claude Code's panel writes, its next claude takes up what was scheduled before the message, less what was
 * deleted after it. Until then the stand-in's answer to initialize lists no prompts, as an older Claude Code's does,
 * so each claude's prompts come from the transcript. The copy's claude then exits, and the next one lists in its answer
 * to initialize a prompt that is not in the transcript, and leaves out the one that is (the stand-in's
 * CLAUDE_STAND_IN_CRON_LIST): the copy's map has the listed prompt, to be delivered, and not the transcript's, and when
 * a turn of that claude schedules one more prompt, the map adds it. The settings go back as they were and the window
 * reloads with the host off.
 */
const fs = require('fs');
const path = require('path');
const { TIMERS } = require('../helper/stand-in-turns/claude-stopped-timers');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';
const NOT_DELIVERED = 'Will not be delivered: no Claude Code runs in this project to deliver it.';
const NOT_NOW = 'Not delivered while no Claude Code process runs this conversation: its next process takes it up again.';
/* Longer than the agent map takes to tick its times on once (media/chat.js MAP_TICK_MS). */
const TICKED = 2500;
/* The message held behind a turn as Stop Background Conversations stops the host (ST2c). */
const HELD_WORDS = 'Say the single word heldatstop';
/* Whether a scheduled prompt's second line `line` starts with when a prompt that fires once fires, as the page writes
   a time (HH:MM, with MM/DD first on another day), and shows no cron expression. */
const onceLine = (line) => /^once at (\d{2}\/\d{2} )?\d{2}:\d{2} · /.test(line) && !/\d+ \d+ \d+ \d+ \*/.test(line);

/* In the page: the scheduled prompts' cards of the open Agent map, as [title, dot, hover, its second line]. */
function readCards() {
  return [...document.querySelectorAll('#background .map-dialog .map-card.bg-scheduled')].map((c) => {
    const dot = c.querySelector('.map-dot');
    const kind = dot ? ([...dot.classList].find((k) => k.startsWith('dot-')) || '').slice(4) : '';
    return [(c.querySelector('.map-name') || {}).textContent || '', kind, c.title || '', (c.querySelector('.map-meta') || {}).textContent || ''];
  });
}

/* In the page: each CronCreate call's row in the log: its prompt, the words at its right, whether its input shows, the
   words its result's box shows, and all the words of the row that show. */
function readJobs() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  return [...document.querySelectorAll('#log .tool.tl[data-tool="CronCreate"]')].map((r) => {
    const state = r.querySelector('.tool-state');
    const inPre = r.querySelector(':scope > .tool-body > .tool-in pre');
    const outPre = r.querySelector(':scope > .tool-body > .tool-out pre');
    return { summary: text(r.querySelector('.tool-summary')), state: shown(state) ? text(state) : '', inShown: shown(inPre), out: shown(outPre) ? text(outPre) : '',
      seen: r.innerText.replace(/\s+/g, ' ').trim() };
  });
}

/* In the page: how many times `words` is in the log. The page skips drawing the log's rows out of sight (chat.css
   content-visibility: auto), and a skipped row has no innerText, so each row is drawn while the log is read and then gets
   its own content-visibility back: a reply that has scrolled out of sight is counted as one in sight is. -1 with no
   log. */
function logShows(words) {
  const log = document.getElementById('log');
  if (!log) return -1;
  const kept = [...log.children].map((r) => [r, r.style.contentVisibility]);
  for (const [r] of kept) r.style.contentVisibility = 'visible';
  const text = log.innerText || '';
  for (const [r, v] of kept) r.style.contentVisibility = v;
  return text.split(words).length - 1;
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, home, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, home, folder, root } = t;
  const { setting } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const fresh = async (known) => until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
  /* The prompts the page's Agent map lists for `id` (the window's account of the conversation), as [id, armed]. */
  const scheduled = (id) => ext('const s = api.test.snapshot(arg); return s ? (s.scheduled || []).map((x) => [x.id, x.armed]) : null;', id).catch(() => null);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const standInLog = path.join(root, 'claude-stopped-timers-stand-in.jsonl');
  /* Once this file exists, the stand-in returns its list in the answer to initialize (ST6); a fresh name on each
     run. */
  const cronList = path.join(root, `claude-stopped-timers-cron-list-${Date.now()}.json`);
  let id = '';
  let copyId = '';
  /* The conversation with a message held behind its turn as the host is stopped (ST2c). */
  let heldId = '';
  try {
    // ST1. The stand-in's channel, the folder trusted for Claude Code, and the conversation host on.
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: standInLog, CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_CHAIN: '1', CLAUDE_STAND_IN_CRON_LIST: cronList } }]);
    await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder);
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    if (!check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host')) return;

    // ST2. A turn schedules a session-only prompt and a durable one: the map has both, to be delivered.
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await fresh(known);
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (!check(!!f, 'a Claude Code conversation opens in a tab', { id })) return;
    /* What the page is sent of the two CronCreate calls' items, for the notes of the check of their rows below. */
    await f.evaluate(() => {
      window.__cronSent = [];
      window.addEventListener('message', (e) => {
        const d = e.data, list = d && Array.isArray(d.items) ? d.items : [];
        for (const it of list) {
          if (!it || it.name !== 'CronCreate') continue;
          const says = window.ClaudeCallSays ? window.ClaudeCallSays.rowOf(it) : null;
          window.__cronSent.push({ type: d.type, state: it.state, display: it.display || null, result: String(it.result || '').slice(0, 48), line: says ? says.line : null });
        }
      });
    });
    await f.fill('#input', '[turn:claude-stopped-timers] schedule two reminders');
    await f.press('#input', 'Enter');
    const both = [[TIMERS.session.id, true], [TIMERS.durable.id, true]];
    const armed = await until(async () => { const s = await scheduled(id); return s && same([...s].sort(), [...both].sort()) ? s : null; }, 30000, 250);
    if (!check(!!armed, 'the turn\'s two scheduled prompts are on the Agent map, both to be delivered', await scheduled(id))) return;
    /* Their CronCreate rows, as the Claude Code panel's new look draws them: the line under each in place of the
       program's words says when it fires, from the call's account (its next run, to the minute, as "Fri, Jan 1 at 11:06
       AM", the year after the day in another year), session-only for the one its session alone keeps, and its id. */
    const WHEN = /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat), [A-Z][a-z]{2} \d{1,2}(, \d{4})? at \d{1,2}:\d{2} [AP]M$/;
    const jobOk = (list, t) => {
      const j = (list || []).find((x) => x.summary === t.prompt);
      const [when, ...rest] = j ? j.out.split(' · ') : [];
      return !!j && j.state === '' && !j.inShown && WHEN.test(when || '') && JSON.stringify(rest) === JSON.stringify(t.durable ? [t.id] : ['session-only', t.id])
        && !/\d+ \d+ \d+ \d+ \*/.test(j.seen) && !/\b(recurring|durable)\b/.test(j.seen);
    };
    const jobsOk = (list) => [TIMERS.session, TIMERS.durable].every((t) => jobOk(list, t));
    const jobs = await until(async () => { const j = await f.evaluate(readJobs).catch(() => null); return jobsOk(j) ? j : null; }, 15000, 250)
      || await f.evaluate(readJobs).catch(() => null);
    check(jobsOk(jobs),
      'each job\'s row is "Schedule" and its prompt, nothing at its right, and under it, in place of the program\'s words, one line of when it fires, as the Claude Code panel writes it from the call\'s account, session-only for the one its session alone keeps, and its id; neither its cron expression nor its recurring and durable fields show',
      { jobs, sent: await f.evaluate(() => window.__cronSent || null).catch(() => null) });
    const cards = () => f.evaluate(readCards).catch(() => null);
    await f.fill('#input', '/tasks');
    await f.press('#input', 'Enter');
    const shown = await until(async () => { const c = await cards(); return c && same(c.map((x) => x.slice(0, 2)).sort(), [[TIMERS.durable.prompt, 'timer'], [TIMERS.session.prompt, 'timer']].sort()) ? c : null; }, 15000, 250);
    check(!!shown, '/tasks opens the map with both prompts, each with the orange timer dot', await cards());
    const byPrompt = (c, p) => (c || []).find((x) => x[0] === p);
    check(!!shown && shown.every((x) => onceLine(x[3])), 'the second line of each, which fires once, starts with when it fires, not with its cron expression', shown);

    // ST2b. The claude exits by itself after a turn: the session-only prompt stays on the open map, grey, until a
    //       message starts the next claude, which takes it up from the transcript although its CronCreate is more
    //       than 8 MB before the end.
    await f.fill('#input', '[turn:claude-stopped-timers] exit');
    await f.press('#input', 'Enter');
    const waiting = await until(async () => { const s = await scheduled(id); return s && s.some((x) => x[0] === TIMERS.session.id && x[1] === false) ? s : null; }, 30000, 250);
    check(!!waiting, 'once its claude has exited by itself, the session-only prompt is still on the Agent map, not to be delivered', await scheduled(id));
    const grey = await until(async () => { const se = byPrompt(await cards(), TIMERS.session.prompt); return se && se[1] === 'idle' && se[2].startsWith(NOT_NOW) ? se : null; }, 15000, 250);
    check(!!grey, 'and the open map draws it with the grey dot and says the next claude takes it up', await cards());
    check(!!grey && / · paused until a turn starts$/.test(grey[3]), 'and its second line says in words that it waits for a turn', grey);
    await sleep(TICKED);
    const still = byPrompt(await cards(), TIMERS.session.prompt);
    check(!!grey && !!still && still[2].startsWith(NOT_NOW), 'its hover text is unchanged after the map\'s times have ticked on', await cards());
    await f.fill('#input', 'Say the single word timersagain');
    await f.press('#input', 'Enter');
    const again = await until(async () => { const s = await scheduled(id); return s && s.some((x) => x[0] === TIMERS.session.id && x[1] === true) ? s : null; }, 60000, 500);
    check(!!again, 'a new claude takes the session-only prompt up from the transcript despite the 8 MB after it', await scheduled(id));

    // ST2c. Another Claude Code conversation runs a command that does not end, with a message held behind its turn;
    //       the first conversation's tab is brought back to the front.
    const toFront = (x) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
      if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false }); return !!t;`, x).catch(() => false);
    const knownNow = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    heldId = await fresh(knownNow);
    const hp = heldId ? await frameWith(page, '#input', 30000, heldId) : null;
    if (hp) {
      await hp.fill('#input', `[turn:host-mix] hold ${path.join(root, `claude-stopped-timers-never-${Date.now()}`)}`);
      await hp.press('#input', 'Enter');
    }
    const longRuns = hp ? await until(() => hp.evaluate(() => /Running a long command/.test(document.getElementById('log').textContent) || null).catch(() => null), 30000) : null;
    if (hp && longRuns) {
      await hp.fill('#input', HELD_WORDS);
      await hp.press('#input', 'Enter');
    }
    const heldRow = hp && longRuns ? await until(() => hp.evaluate(() => document.querySelectorAll('.queued-state').length > 0 || null).catch(() => null), 20000) : null;
    check(!!heldRow, 'another Claude Code conversation runs a command that has not ended, and a message sent to it then is shown Queued behind its turn', { heldId });
    await toFront(id);

    // ST3. Stop Background Conversations stops the host; the open page's map then has both prompts, neither to be
    //      delivered while no claude runs.
    const dialog = () => page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; });
    call('return vscode.commands.executeCommand("agentTower.chat.stopBackgroundConversations");', undefined, 60000).catch(() => {});
    const asked = await until(async () => { const x = await dialog(); return /background/.test(x) ? x : null; }, 15000);
    check(!!asked, 'Stop Background Conversations asks first', asked);
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: /^Stop$/ }).first().click().catch(() => {});
    const gone = await until(async () => ((await askHost('conversations', { d }).catch(() => null)) === null ? true : null), 20000, 250);
    check(!!gone, 'after Stop nothing answers on the host\'s entry');
    const left = [[TIMERS.session.id, false], [TIMERS.durable.id, false]].sort();
    const after = await until(async () => { const s = await scheduled(id); return s && same([...s].sort(), left) ? s : null; }, 15000, 250);
    const trail = [];
    if (!after) for (let i = 0; i < 3; i++) { trail.push(await scheduled(id)); await sleep(1000); }
    check(!!after, 'once the host has stopped, the open page\'s Agent map has both prompts, neither to be delivered', { want: left, trail });
    const drawn = await until(async () => {
      const c = await cards();
      const se = byPrompt(c, TIMERS.session.prompt), du = byPrompt(c, TIMERS.durable.prompt);
      return c && c.length === 2 && se && du && se[1] === 'idle' && du[1] === 'idle' && se[2].startsWith(NOT_NOW) && du[2].startsWith(NOT_DELIVERED) ? c : null;
    }, 15000, 250);
    check(!!drawn, 'on the open map each has the grey dot; the session-only one says no process delivers it now and the next one takes it up', await cards());
    const lineOf = (p) => ((byPrompt(drawn, p) || [])[3] || '');
    check(!!drawn && / · paused until a turn starts$/.test(lineOf(TIMERS.session.prompt)) && / · will not be delivered$/.test(lineOf(TIMERS.durable.prompt)),
      'and each card\'s second line says in words that it is not delivered now: the session-only one waits for a turn, the durable one will not be delivered', drawn);
    check(!!drawn && [TIMERS.session.prompt, TIMERS.durable.prompt].every((p) => onceLine(lineOf(p))),
      'each of the two, which fire once, says when it fires, as the Claude Code panel\'s row for its CronCreate call does, and not its cron expression', drawn);
    await sleep(TICKED);
    const later = await cards();
    const se2 = byPrompt(later, TIMERS.session.prompt), du2 = byPrompt(later, TIMERS.durable.prompt);
    check(!!drawn && !!se2 && !!du2 && se2[2].startsWith(NOT_NOW) && du2[2].startsWith(NOT_DELIVERED), 'both hover texts are unchanged after the map\'s times have ticked on', later);
    await shot('cst1-stopped-timers', { features: ['claude-stopped-timers'], part: EDITOR,
      expect: `A Claude Code chat tab with the Agent map open near the top. Under the conversation's own row there are two scheduled prompts, "${TIMERS.session.prompt}" and "${TIMERS.durable.prompt}", each with a small grey dot (not orange) before it. The second line of each starts "once at" and the time it fires (hours and minutes, with the month and day first on another day); that of "${TIMERS.session.prompt}" ends "· paused until a turn starts" and that of "${TIMERS.durable.prompt}" "· will not be delivered", after "never fired", in the card's grey. Not: a bare cron expression such as "6 11 1 1 *" on either line.` });
    await f.click('#background .map-close').catch(() => {});
    // ST3a. The stop ended the other conversation's claude with the message still held behind its turn: that page
    //       shows nothing Queued, and its message box has the message's words back.
    if (heldId) await toFront(heldId);
    const hf = heldId ? await frameWith(page, '#input', 15000, heldId) : null;
    const heldNow = () => (hf ? hf.evaluate(() => ({ queued: document.querySelectorAll('.queued-state').length, input: document.getElementById('input').value })).catch(() => null) : Promise.resolve(null));
    const givenBack = await until(async () => { const s = await heldNow(); return s && s.queued === 0 && s.input.includes(HELD_WORDS) ? s : null; }, 15000, 250);
    check(!!givenBack, 'and the conversation whose message was held behind its turn shows nothing Queued, its message box holding the message\'s words again', await heldNow());
    if (heldId) await closeTab(heldId);
    heldId = '';
    await toFront(id);

    // ST3b. The window reloads while no claude runs the conversation: the conversation opens anew, and its map has the
    //       session-only prompt again, read from the transcript; it is to be delivered again once a claude started by
    //       the opening takes it up.
    await reloaded();
    const g = await frameWith(page, '#input', 60000, id);
    if (!check(!!g, 'after the reload the conversation\'s tab opens again', { id })) return;
    const fromRecord = await until(async () => { const s = await scheduled(id); return s && s.some((x) => x[0] === TIMERS.session.id) ? s : null; }, 30000, 250);
    check(!!fromRecord, 'and its Agent map has the session-only prompt again, from the transcript', await scheduled(id));

    // ST4. A message restarts the host and a claude, which takes the session-only prompt up again.
    await g.fill('#input', 'Say the single word timersback');
    await g.press('#input', 'Enter');
    const back = await until(async () => { const s = await scheduled(id); return s && s.some((x) => x[0] === TIMERS.session.id && x[1] === true) ? s : null; }, 60000, 500);
    check(!!back, 'a message restarts a claude, and the session-only prompt is to be delivered again', await scheduled(id));

    // ST5. A turn schedules one more session-only prompt and the next deletes it and schedules another. Rewind session
    //      to here on that next message goes on in a copy that takes the conversation's place. Claude Code's panel
    //      writes the copy so that its next claude takes up only the prompt scheduled before the message and never
    //      deleted, so the copy's map has that one and neither of the two later ones.
    const sessionOnly = [TIMERS.session.id, TIMERS.extra.id, TIMERS.later.id];
    const ofSession = (s) => (s || []).map((x) => x[0]).filter((x) => sessionOnly.includes(x)).sort();
    await g.fill('#input', '[turn:claude-stopped-timers] more');
    await g.press('#input', 'Enter');
    const more = await until(async () => { const s = await scheduled(id); return s && s.some((x) => x[0] === TIMERS.extra.id && x[1] === true) ? s : null; }, 30000, 250);
    check(!!more, 'a turn schedules one more session-only prompt, to be delivered', await scheduled(id));
    await g.fill('#input', '[turn:claude-stopped-timers] swap');
    await g.press('#input', 'Enter');
    const swapped = await until(async () => { const s = await scheduled(id); return same(ofSession(s), [TIMERS.session.id, TIMERS.later.id].sort()) ? s : null; }, 30000, 250);
    if (!check(!!swapped, 'the next turn deletes it and schedules another', await scheduled(id))) return;
    const before = ((await tabs()) || []).map((x) => x.id);
    /* The swap message's Fork or rewind menu, once the turn has ended and the menu offers Rewind session to here.
       `why` holds what blocked it at the last check. */
    let why = null;
    const picked = await until(async () => {
      const i = await g.evaluate(() => [...document.querySelectorAll('#log .msg.user')].findIndex((m) => (m.textContent || '').includes('[turn:claude-stopped-timers] swap'))).catch(() => -1);
      if (i < 0) {
        why = { message: 'not found', users: await g.evaluate(() => [...document.querySelectorAll('#log .msg.user')].map((m) => (m.textContent || '').slice(0, 60))).catch(() => null) };
        return null;
      }
      await g.hover(`#log .msg.user >> nth=${i}`).catch(() => {});
      await sleep(300);
      const r = await g.evaluate((k) => {
        const b = document.querySelectorAll('#log .msg.user')[k].querySelector('button.msg-actions');
        if (!b) return { button: 'none' };
        if (b.hidden) return { button: 'hidden' };
        b.click();
        const items = [...document.querySelectorAll('.msg-menu:not([hidden]) .menu-item')];
        const acts = items.map((x) => x.dataset.act || x.textContent.trim());
        const row = items.find((x) => x.dataset.act === 'rewind-session');
        if (!row) { b.click(); return { acts }; }
        row.click();
        return { picked: true, acts };
      }, i).catch((e) => ({ error: String(e && e.message) }));
      why = { index: i, ...r, status: await ext('const s = api.test.snapshot(arg); return s ? s.status : null;', id).catch(() => null) };
      return r && r.picked ? r.acts : null;
    }, 30000, 500);
    if (!check(!!picked, 'the swap message\'s Fork or rewind menu offers Rewind session to here', picked || why)) return;
    copyId = await fresh(before);
    const h = copyId ? await frameWith(page, '#input', 30000, copyId) : null;
    if (!check(!!h && copyId !== id, 'the conversation goes on in a copy, in its tab', { copyId, id })) return;
    const kept = await until(async () => { const s = await scheduled(copyId); return s && same(ofSession(s), [TIMERS.session.id]) ? s : null; }, 30000, 250);
    check(!!kept, 'the copy\'s Agent map has the session-only prompt scheduled before the message, and neither the one deleted after it nor the one scheduled after it',
      { want: [TIMERS.session.id], got: await scheduled(copyId) });

    // ST5b. The copy's claude, started by a message, exits by itself. The claude a second message starts goes on from
    //       the copy's last record, as Claude Code 2.1.352 does. Once it has answered, the copy's map still has only
    //       the session-only prompt scheduled before the message, to be delivered. That claude exits by itself too, so
    //       that the map below is read with no claude running the copy.
    const ownOfCopy = async () => (await scheduled(copyId) || []).filter((x) => sessionOnly.includes(x[0])).sort();
    /* How many times the copy's page shows `words`. */
    const copyShows = (words) => h.evaluate(logShows, words).catch(() => -1);
    /* Sends the exit turn in the copy; true once its claude has exited and the session-only prompt is no longer to be
       delivered. */
    const copyExit = async (why) => {
      const was = await copyShows(TIMERS.leaving);
      await h.fill('#input', '[turn:claude-stopped-timers] exit');
      await h.press('#input', 'Enter');
      const done = await until(async () => ((await copyShows(TIMERS.leaving)) > was && same(await ownOfCopy(), [[TIMERS.session.id, false]]) ? true : null), 60000, 250);
      return check(!!done, why, await ownOfCopy());
    };
    if (!await copyExit('a message starts the copy\'s claude, which exits by itself: the copy\'s session-only prompt waits for the next one')) return;
    await h.fill('#input', 'Say the single word timerscopied');
    await h.press('#input', 'Enter');
    const answered = await until(async () => ((await copyShows('timerscopied')) >= 2 ? true : null), 60000, 250);
    const goneOn = answered && await until(async () => { const s = await ownOfCopy(); return same(s, [[TIMERS.session.id, true]]) ? s : null; }, 15000, 250);
    if (!check(!!goneOn, 'the next claude goes on from the copy\'s last record: once it has answered, the copy\'s map has only the session-only prompt scheduled before the message, to be delivered',
      { answered: !!answered, want: [[TIMERS.session.id, true]], got: await ownOfCopy() })) return;
    if (!await copyExit('and that claude exits by itself too')) return;
    const copyCards = () => h.evaluate(readCards).catch(() => null);
    await h.fill('#input', '/tasks');
    await h.press('#input', 'Enter');
    const listed = await until(async () => {
      const c = await copyCards();
      const names = (c || []).map((x) => x[0]);
      return c && names.includes(TIMERS.session.prompt) && !names.includes(TIMERS.extra.prompt) && !names.includes(TIMERS.later.prompt) ? c : null;
    }, 15000, 250);
    check(!!listed, `the copy's open map lists "${TIMERS.session.prompt}" and not the two later ones`, await copyCards());
    await shot('cst2-rewound-timers', { features: ['claude-stopped-timers'], part: EDITOR,
      expect: `A Claude Code chat tab with the Agent map open near the top. Under the conversation's own row there is a scheduled prompt "${TIMERS.session.prompt}"; there is no "${TIMERS.extra.prompt}" and no "${TIMERS.later.prompt}".` });
    await h.click('#background .map-close').catch(() => {});

    // ST6. The copy's claude exits by itself and a message starts the next one. In its answer to initialize, that
    //      claude lists a prompt of its session that is not in the transcript and leaves out the one that is. The
    //      copy's map has the listed one, to be delivered, and not the other. When a turn of that claude schedules one
    //      more prompt, the map adds it.
    const ofAll = (s) => (s || []).filter((x) => [...sessionOnly, TIMERS.listed.id].includes(x[0])).sort();
    /* How many times the copy's page shows the exit turn's reply: the claude that played it has exited once one more
       shows and the session-only prompt is no longer to be delivered. */
    const leavings = () => copyShows(TIMERS.leaving);
    const leftBefore = await leavings();
    await h.fill('#input', '[turn:claude-stopped-timers] exit');
    await h.press('#input', 'Enter');
    const exited = await until(async () => {
      if ((await leavings()) <= leftBefore) return null;
      const s = await scheduled(copyId);
      return s && same(ofAll(s), [[TIMERS.session.id, false]]) ? s : null;
    }, 60000, 250);
    if (!check(!!exited, 'the copy\'s claude exits by itself: its session-only prompt waits for the next one', await scheduled(copyId))) return;
    fs.writeFileSync(cronList, JSON.stringify([{ id: TIMERS.listed.id, schedule: '*/20 * * * *', recurring: true, prompt: TIMERS.listed.prompt, next_fire_at: Date.now() + 15 * 60000 }]));
    await h.fill('#input', 'Say the single word timerslisted');
    await h.press('#input', 'Enter');
    const fromList = await until(async () => { const s = await scheduled(copyId); return same(ofAll(s), [[TIMERS.listed.id, true]]) ? s : null; }, 60000, 500);
    check(!!fromList, 'the next claude\'s answer to initialize lists a prompt the transcript lacks: the copy\'s map has that one, to be delivered, and not the one in the transcript',
      { want: [[TIMERS.listed.id, true]], got: await scheduled(copyId) });
    await h.fill('#input', '/tasks');
    await h.press('#input', 'Enter');
    const listedCards = await until(async () => {
      const c = await copyCards();
      const one = byPrompt(c, TIMERS.listed.prompt);
      return one && one[1] === 'timer' && !byPrompt(c, TIMERS.session.prompt) ? c : null;
    }, 15000, 250);
    check(!!listedCards, `the copy's open map lists "${TIMERS.listed.prompt}" with the orange timer dot, and not "${TIMERS.session.prompt}"`, await copyCards());
    await shot('cst3-listed-timers', { features: ['claude-stopped-timers'], part: EDITOR,
      expect: `A Claude Code chat tab with the Agent map open near the top. Under the conversation's own row there is a scheduled prompt "${TIMERS.listed.prompt}" with an orange dot; there is no "${TIMERS.session.prompt}".` });
    await h.click('#background .map-close').catch(() => {});
    await h.fill('#input', '[turn:claude-stopped-timers] more');
    await h.press('#input', 'Enter');
    const added = await until(async () => { const s = await scheduled(copyId); return same(ofAll(s), [[TIMERS.extra.id, true], [TIMERS.listed.id, true]].sort()) ? s : null; }, 30000, 250);
    check(!!added, 'when a turn of that claude schedules one more prompt, the map adds it beside the listed one, both to be delivered', { got: await scheduled(copyId) });
  } finally {
    if (copyId) await closeTab(copyId);
    if (heldId) await closeTab(heldId);
    if (id) await closeTab(id);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    await setting('agentTower.chat.runInBackground', false).catch(() => {});
    await reloaded().catch(() => {});
  }
}

module.exports = { run };
