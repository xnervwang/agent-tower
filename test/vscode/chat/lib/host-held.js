// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The restored tabs of conversations the conversation host still has open after agentTower.chat.runInBackground was
 * turned off and the window reloaded, on the fake backend, for test/vscode/chat/run.js. With the setting on, two
 * conversations: Held idle, whose turn has ended, and Held busy, whose turn runs on in the host while the setting goes
 * off and the window reloads. Held busy's tab shows its history under a banner that says it runs in the Agent Tower
 * background process and opens here once done, its message box in use while the turn runs there, and the host goes
 * on with its turn. Held
 * idle's tab opens at once, the host having let go of it, and a message typed there is answered. Once Held busy's turn
 * has run to its end in the host, its tab opens by itself with the turn's reply, the host has let go of it, and a
 * message typed there is answered. No page and no notice says it is open in another VS Code window. The setting stays
 * off, as the run has it.
 *
 * Two more run a command in the background across the reload, one for 40 seconds (Held notice) and one for 150 (Held
 * long), each ending between turns and the agent beginning a turn of its own for that end a moment later, as Claude
 * Code does; the fake backend's program in the host then holds the session for a few seconds once the host has let go
 * of it, as a Claude Code program does until it exits. Their restored tabs say they run work in the background there.
 * Held notice's tab opens by itself with the reply of the turn the agent began for the end: the host did not let go
 * of it before that turn began. Held long's does too, with its work having run on for more than 90 seconds after the
 * reload, without Try again being pressed.
 *
 * While the host runs them after the reload, the session list's row and the tab's icon of each have the dot of what it
 * does there, as before the reload: Held busy's turn the green dot, Held long's background work the green ring, each
 * looked at once its tab has shown it. Once all four have opened here and are idle, rows and icons have no dot.
 * One more, Held ask, runs a turn across the reload that waits and then asks to run a command, as a turn in Claude
 * Code's Manual mode does. Its restored tab shows the permission request in its history as a card to answer, under a
 * banner that says it waits for an answer there; Allow on that card runs the command in the host, and the tab opens
 * the conversation here by itself once the turn has ended, with its reply.
 *
 * Three more run a turn across the reload whose controls the restored tab hands to the host, as a tab does whose
 * conversation runs here. Held stop's turn runs a command in the foreground: Stop in its tab stops the turn there at
 * once, the tab shows it Interrupted and opens the conversation here. Held queue's turn runs a command in the
 * foreground for 110 seconds: a message typed in its tab meanwhile shows Queued, the host sends it once the turn has
 * ended and it is answered, sent once, and the tab opens the conversation here with both replies. Held move's turn
 * runs a command in the foreground that can be moved: Run in background on its row moves it to the background there,
 * the turn goes on at once to its reply, and the tab opens the conversation here once the command has ended.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const SCHEME = 'agenttowerchat-session:/';
const EDITOR = '#workbench\\.parts\\.editor';
const BUSY_TEXT = 'Wait 45 seconds, then reply with only the word heldlate.';
/* The banner's words for a turn running there and for work running there in the background (src/host/host-let-go.js). */
const { WORDS: HELD_WORDS } = require(path.join(ROOT, 'chat', 'src', 'host', 'host-let-go.js'));
const RUNS_THERE = HELD_WORDS.working;
const RUNS_WORK = HELD_WORDS.background;
const NOTICE_TEXT = 'Use the shell tool to start the command "sleep 40" in the background for 40 seconds, and once it has ended reply on your own with only the word heldnoticed.';
const LONG_TEXT = 'Use the shell tool to start the command "sleep 150" in the background for 150 seconds, and once it has ended reply on your own with only the word heldlong.';
const ASK_TEXT = 'Wait 45 seconds, then run the command `echo heldpermok` with the shell tool, then reply with only the word heldperm.';
const WAITS_THERE = HELD_WORDS.waiting;
const OPEN_CARD = '#log .permission:not(.settled) button[data-decision="allowOnce"]';
const STOP_TEXT = 'Use the shell tool to run the command "sleep 600" in the foreground and wait for it.';
const QUEUE_TEXT = 'Use the shell tool to run the command "sleep 110" in the foreground for 110 seconds, then reply with only the word heldqfirst.';
const QUEUED_TEXT = 'Reply with only the word heldqueued.';
const MOVE_TEXT = 'Use the shell tool to run the command "sleep 120" in the foreground for 120 seconds, then reply with only the word heldmoved.';
const MOVE_BUTTON = '#log .tool-bg:not([hidden])';
const NOT_MOVED = /Couldn.t move this to the background/;
const OTHER_WINDOW = /another VS Code window/;
/* The session list row's dot (src/session-rules.js dotOf) and the tab icon's file (chat/src/host/logo.js tabIcons) for
   what the host says a conversation does. */
const LIST_DOT = { working: 'green', background: 'greenRing', waiting: 'red', stopped: 'none' };
const TAB_ICON = { working: /\/tab-working-/, background: /\/tab-background-/, waiting: /\/tab-waiting-/, stopped: /\/tab-stopped-/ };

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, home, chatHome, chatUris, front } */
async function run(t) {
  const { page, call, ext, check, shot, until, frameWith, reload, home, chatHome, chatUris, front } = t;
  const { setting } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  const held = async (id) => ((await askHost('conversations', { d }).catch(() => null)) || []).filter((c) => c.id === id).map((c) => ({ state: c.state, attached: c.attached }));
  const say = async (f, text) => { await f.fill('#input', text); await f.press('#input', 'Enter'); };
  const answered = (f, word, ms = 30000) => until(() => f.evaluate((w) => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((m) => m.innerText.includes(w))) || null, word).catch(() => null), ms);
  /* The tab as it shows: the banner's words, the codicon at its left (`icon`, its name; `iconNeat`: drawn, whole in the
     banner and before its words), and `bgIcon`, the name of the drawing a session list row held by the background
     process ends in (src/page/session-row.js AWAY_ICONS), which the page's history list loads. */
  const look = (f) => f.evaluate(() => {
    const b = document.querySelector('#heldBar .held-text');
    const mark = document.querySelector('#heldBar > .codicon');
    const bar = document.getElementById('heldBar');
    const mb = mark ? mark.getBoundingClientRect() : null, bb = bar ? bar.getBoundingClientRect() : null, tb = b ? b.getBoundingClientRect() : null;
    const Row = window.agentTowerSessionRow;
    return { banner: b && b.offsetParent ? b.textContent : '', inert: document.getElementById('composer').inert === true, log: document.getElementById('log').textContent,
      status: document.body.dataset.status || '', text: document.body.innerText,
      icon: mark ? ([...mark.classList].find((c) => c.startsWith('codicon-')) || '').slice('codicon-'.length) : '',
      iconNeat: !!mb && mb.width > 0 && mb.left >= bb.left - 0.5 && mb.right <= bb.right + 0.5 && mb.top >= bb.top - 0.5 && mb.bottom <= bb.bottom + 0.5 && mb.right <= tb.left + 0.5,
      bgIcon: Row && Row.AWAY_ICONS ? Row.AWAY_ICONS.background : '' };
  }).catch((e) => ({ error: e.message }));
  /* How many events the fake backend's record of `id` holds (chat/test/vscode/fake-backend.js): for a failure, whether
     the conversation's turns are in the record its engine here reads. */
  const recorded = (id) => {
    let r = null;
    try { r = (JSON.parse(fs.readFileSync(path.join(chatHome || '', 'fake-backend.json'), 'utf8')).sessions || {})[id] || null; } catch (e) { return `unread: ${e.message}`; }
    return r && Array.isArray(r.events) ? r.events.length : null;
  };
  const toasts = () => page.evaluate(() => [...document.querySelectorAll('.notification-toast')].map((e) => e.textContent)).catch(() => []);
  const pageOf = async (id) => { await front(`${SCHEME}${id}`); return frameWith(page, '#input', 30000, id); };
  /* The image the tab row draws for the tab of conversation `id`, as test/vscode/chat/lib/tab-icons.js reads it. */
  const iconOf = async (id) => {
    const label = await call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); return t ? t.label : "";', id).catch(() => '');
    if (!label) return 'no tab';
    return page.evaluate((l) => {
      for (const el of document.querySelectorAll('.tabs-container .tab')) {
        const n = el.querySelector('.label-name');
        if (!n || !n.textContent.startsWith(l)) continue;
        const icon = el.querySelector('.monaco-icon-label-iconpath');
        return icon ? icon.style.backgroundImage : 'no icon element';
      }
      return `no tab labelled ${l}`;
    }, label).catch((e) => e.message);
  };
  const list = require('./session-list').create({ page, call, until, sleep: t.sleep });
  /* For each of `convs`: what the host says it does ('stopped' once it has let go of it), its session list row's dot and
     its tab's icon. */
  const dotsOf = async (convs) => {
    if (!list.sl) await list.show();
    const rows = (await list.rows().catch(() => null)) || [];
    const out = [];
    for (const c of convs) {
      const h = await held(c.id);
      const r = rows.find((x) => x.id === c.id && x.section !== 'closed');
      out.push({ host: h.length ? h[0].state : 'stopped', dot: r ? r.dot : 'no row', icon: await iconOf(c.id) });
    }
    return out;
  };
  const agree = (d) => d.every((x) => Object.prototype.hasOwnProperty.call(LIST_DOT, x.host) && x.dot === LIST_DOT[x.host] && TAB_ICON[x.host].test(x.icon));
  /* The page of `id` once `test` holds for what it shows ({ f, s }), found again each time: a tab whose conversation
     opens here once the host has let go of it gets a page of its own in place of the one that showed its history. */
  const settled = (id, test, ms) => until(async () => {
    const g = await frameWith(page, '#input', 3000, id).catch(() => null);
    const s = g ? await look(g) : null;
    return s && !s.error && test(s) ? { f: g, s } : null;
  }, ms);
  const lookAt = async (id) => { const g = await frameWith(page, '#input', 3000, id).catch(() => null); return g ? look(g) : null; };
  /* The events of `id` in the fake backend's record whose type is `type`. */
  const recordedOf = (id, type) => {
    try { return (((JSON.parse(fs.readFileSync(path.join(chatHome || '', 'fake-backend.json'), 'utf8')).sessions || {})[id] || {}).events || []).filter((e) => e && e.type === type); } catch (_) { return []; }
  };
  const fresh = async (title) => {
    const known = (await chatUris()) || [];
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const id = await until(async () => { const x = await inFront(); return x && !known.some((u) => u.startsWith(`${SCHEME}${x}`)) ? x : null; }, 15000) || '';
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (f) { await say(f, 'Reply with only the word heldfirst.'); await answered(f, 'heldfirst'); await ext('return api.test.rename(arg.id, arg.title);', { id, title }).catch(() => {}); }
    return { id, f };
  };
  const ids = [];
  try {
    // HH1. The setting on, after a reload: the conversations run in the host.
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');

    // HH2. Held idle, its turn over, Held busy, a turn running in the host, and Held notice and Held long, each with a
    // command running in the background.
    const idle = await fresh('Held idle');
    const busy = await fresh('Held busy');
    const notice = await fresh('Held notice');
    const long = await fresh('Held long');
    const asker = await fresh('Held ask');
    const stopper = await fresh('Held stop');
    const queuer = await fresh('Held queue');
    const mover = await fresh('Held move');
    ids.push(idle.id, busy.id, notice.id, long.id, asker.id, stopper.id, queuer.id, mover.id);
    if (!check(!!idle.f && !!busy.f && !!notice.f && !!long.f && !!asker.f && new Set([idle.id, busy.id, notice.id, long.id, asker.id]).size === 5,
      'five conversations open in the host, Held idle, Held busy, Held notice, Held long and Held ask', { idle: idle.id, busy: busy.id, notice: notice.id, long: long.id, ask: asker.id })) return;
    if (!check(!!stopper.f && !!queuer.f && !!mover.f && new Set([...ids]).size === ids.length, 'three more open in the host, Held stop, Held queue and Held move',
      { stop: stopper.id, queue: queuer.id, move: mover.id })) return;
    /* Their turns go first, the longest wait before the reload. */
    for (const [c, text] of [[queuer, QUEUE_TEXT], [mover, MOVE_TEXT], [stopper, STOP_TEXT]]) {
      await say((await pageOf(c.id)) || c.f, text);
      const on = await until(async () => { const h = await held(c.id); return h.length === 1 && h[0].state === 'working' ? h : null; }, 15000);
      check(!!on, `the turn of "${text}" runs in the host`, await held(c.id));
    }
    const queueSentAt = Date.now();
    /* Each sent from its tab in front, as the user sends one: a page whose tab is behind another draws a reply's words
       only once it is shown again (chat/media/chat.js scheduleRender), so its reply cannot be waited for there. */
    const inBackground = async (c, text) => {
      const g = (await pageOf(c.id)) || c.f;
      await say(g, text);
      await answered(g, 'started');
      return until(async () => { const h = await held(c.id); return h.length === 1 && h[0].state === 'background' ? h : null; }, 15000);
    };
    const longStarted = Date.now();
    const bgRunning = [await inBackground(long, LONG_TEXT), await inBackground(notice, NOTICE_TEXT)];
    check(bgRunning.every(Boolean), 'Held long and Held notice each run a command in the background in the host', { long: await held(long.id), notice: await held(notice.id) });
    await say(asker.f, ASK_TEXT);
    const asking = await until(async () => { const h = await held(asker.id); return h.length === 1 && h[0].state === 'working' ? h : null; }, 15000);
    check(!!asking, "Held ask's turn runs in the host", await held(asker.id));
    await say(busy.f, BUSY_TEXT);
    const running = await until(async () => { const h = await held(busy.id); return h.length === 1 && h[0].state === 'working' ? h : null; }, 15000);
    check(!!running, "Held busy's turn runs in the host", await held(busy.id));

    // HH3. The setting off, and the window reloads while that turn runs.
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
    const reloadedAt = Date.now();
    check(await ext('return api.test.usesHost();') === false, 'with the setting off, after a reload the chat pages run their engines in the window');

    // HH4. Held busy's tab: its history under the banner, its message box out of use, and the host going on with it.
    let f = await pageOf(busy.id);
    const waiting = f ? await until(async () => { const s = await look(f); return s.banner && s.log.includes(BUSY_TEXT) ? s : null; }, 30000) : null;
    const hostNow = await held(busy.id);
    check(!!waiting && waiting.banner.startsWith(RUNS_THERE) && !waiting.inert && hostNow.length === 1 && hostNow[0].state === 'working',
      "Held busy's restored tab shows its history under a banner saying it runs in the Agent Tower background process, its message box in use while the turn runs there, and the host goes on with its turn",
      { page: waiting || (f && await look(f)), host: hostNow });
    check(!!waiting && !OTHER_WINDOW.test(waiting.text) && !/could not be opened/.test(waiting.text), 'the tab does not say it is open in another VS Code window, nor that it could not be opened', waiting && waiting.text.slice(0, 600));
    check(!!waiting && waiting.icon === 'server-process' && waiting.icon === waiting.bgIcon && waiting.iconNeat,
      'while its box is in use, the banner\'s icon is the background process\'s, the one a session list row held by that process ends in, not the lock, drawn whole before the words',
      waiting && { icon: waiting.icon, list: waiting.bgIcon, neat: waiting.iconNeat });
    const busyDot = waiting ? await until(async () => { const d = await dotsOf([busy]); return d[0].host === 'working' && agree(d) ? d : null; }, 15000) : null;
    check(!!busyDot, "while its turn runs in the host, Held busy's session list row and tab icon have the green dot of a turn, as before the reload", busyDot || await dotsOf([busy]));
    await page.mouse.move(2, 450);
    await shot('hh5-held-dots', { features: ['background conversations', 'runs in the background process', 'session list', 'tab icons'],
      expect: `The Conversations list in the side bar beside the chat tab "Held busy" in front, after the window reloaded with agentTower.chat.runInBackground off. In the list, the rows "Held idle", "Held busy", "Held notice" and "Held long" each have the blue stripe of a conversation open here. The logo at the start of "Held busy" has a solid green dot at its top right, as does the icon on its tab; "Held long"'s row logo has a green ring (a hollow green circle) there, and "Held notice"'s has one while its 40-second command still runs. "Held idle" has no dot.` });
    await shot('hh1-held-running', { part: EDITOR, features: ['background conversations', 'runs in the background process'],
      expect: `The chat tab "Held busy" in front. Above its log a banner with, at its left, the icon of a window with two gears (not a lock): "${RUNS_THERE}" and a Try again button at its right. Under it the conversation so far: "Reply with only the word heldfirst.", the reply "heldfirst", then "${BUSY_TEXT}" and under it a "Working…" row. The message box below says "Queue another message…", is in use (not dimmed) and has the square Stop button at its right. Nothing says "another VS Code window" or "could not be opened".` });

    // HH4b. Held notice's and Held long's tabs, opened right after the reload: their history under a banner that says
    // they run work in the background there, the host going on with that work.
    for (const c of [notice, long]) {
      const g = await pageOf(c.id);
      const s = g ? await until(async () => { const x = await look(g); return x.banner && x.log.includes(c === notice ? NOTICE_TEXT : LONG_TEXT) ? x : null; }, 30000) : null;
      const h = await held(c.id);
      check(!!s && s.banner.startsWith(RUNS_WORK) && s.inert && h.length === 1 && h[0].state === 'background',
        `${c === notice ? 'Held notice' : 'Held long'}'s restored tab shows its history under a banner saying it runs work in the background in the Agent Tower background process, and the host goes on with it`,
        { page: s || (g && await look(g)), host: h });
      check(!!s && s.icon === 'lock', `${c === notice ? 'Held notice' : 'Held long'}'s banner, whose message box sends nothing, keeps the lock`, s && { icon: s.icon });
    }
    const longDot = await until(async () => { const d = await dotsOf([long]); return d[0].host === 'background' && agree(d) ? d : null; }, 15000);
    check(!!longDot, "while its command runs in the host, Held long's session list row and tab icon have the green ring of background work, as before the reload", longDot || await dotsOf([long]));

    // HH4d. Held queue's tab: a message typed while its turn runs there shows Queued; the host goes on with the turn.
    {
      const g = await pageOf(queuer.id);
      const s = g ? await until(async () => { const x = await look(g); return x && !x.error && x.banner.startsWith(RUNS_THERE) && x.log.includes(QUEUE_TEXT) ? x : null; }, 30000) : null;
      const before = await held(queuer.id);
      check(!!s && !s.inert && before.length === 1 && before[0].state === 'working' && Date.now() - queueSentAt < 100000,
        "Held queue's restored tab shows its turn running in the Agent Tower background process, with its message box in use", { page: s || (g && await look(g)), host: before });
      /* A box out of use takes no words: that fails here, and the steps go on. */
      let typed = '';
      if (s) { try { await g.fill('#input', QUEUED_TEXT, { timeout: 5000 }); await g.press('#input', 'Enter', { timeout: 5000 }); typed = 'typed'; } catch (e) { typed = e.message.split('\n')[0]; } }
      const queued = typed === 'typed' ? await until(() => g.evaluate((t) => [...document.querySelectorAll('.queued-msg')].some((e) => e.innerText.includes(t) && /Queued/.test(e.innerText)) || null, QUEUED_TEXT).catch(() => null), 15000) : null;
      const inHost = typed === 'typed' ? await until(() => (recordedOf(queuer.id, 'userMessage').some((e) => e.text === QUEUED_TEXT && e.held === true) ? true : null), 15000) : null;
      const still = await held(queuer.id);
      check(!!queued && !!inHost && still.length === 1 && still[0].state === 'working',
        'a message typed there shows Queued, the host holds it for after the turn, and the turn goes on there', { typed, queued, inHost, host: still, page: g && await look(g) });
      await page.mouse.move(2, 450);
      await shot('hh7-held-queued', { part: EDITOR, features: ['background conversations', 'runs in the background process', 'queued messages'],
        expect: `The chat tab "Held queue" in front. Above its log the banner "${RUNS_THERE}" with Try again. Under it "Reply with only the word heldfirst.", "heldfirst", then "${QUEUE_TEXT}" and a shell row for "sleep 110" still running. After the log the message "${QUEUED_TEXT}" with the word Queued. The message box is in use (not dimmed), says "Queue another message…" and has the square Stop button.` });
    }

    // HH4e. Held move's tab: Run in background on the row of its command, which runs in the foreground there, moves
    // it to the background there, and the turn goes on at once to its reply.
    {
      const g = await pageOf(mover.id);
      const s = g ? await until(async () => {
        const x = await look(g);
        const b = await g.$(MOVE_BUTTON).catch(() => null);
        return x && !x.error && x.banner.startsWith(RUNS_THERE) && b ? x : null;
      }, 30000) : null;
      const before = await held(mover.id);
      check(!!s && !s.inert && before.length === 1 && before[0].state === 'working',
        "Held move's restored tab shows its command running in the foreground in the Agent Tower background process, with Run in background on its row", { page: s || (g && await look(g)), host: before });
      await page.mouse.move(2, 450);
      await shot('hh8-held-move', { part: EDITOR, features: ['background conversations', 'runs in the background process', 'run in background'],
        expect: `The chat tab "Held move" in front. Above its log the banner "${RUNS_THERE}" with Try again. Under it "Reply with only the word heldfirst.", "heldfirst", then "${MOVE_TEXT}" and a shell row for "sleep 120" still running with a "Run in background" button on it. The message box is in use (not dimmed).` });
      let clickedAt = 0;
      if (s) { try { await g.locator(MOVE_BUTTON).first().click({ timeout: 10000 }); clickedAt = Date.now(); } catch (_) { clickedAt = 0; } }
      const went = clickedAt ? await until(() => {
        const ends = recordedOf(mover.id, 'turnEnd');
        return recordedOf(mover.id, 'background').some((e) => e.status === 'running') && ends.length && ends[ends.length - 1].reason === 'endTurn' ? Date.now() - clickedAt : null;
      }, 20000) : null;
      const after = g ? await look(g) : null;
      check(!!went && went < 10000 && !!after && !NOT_MOVED.test(after.text || ''),
        'Run in background there moves the command to the background in the host and the turn goes on to its end at once, with no word that it could not be moved',
        { clickedAt, wentMs: went, page: after, recorded: recorded(mover.id) });
      const opened = await settled(mover.id, (x) => !x.banner && !x.inert && x.status === 'idle' && /heldmoved\b/.test(x.log.split(MOVE_TEXT).join('')), 60000);
      check(!!opened && (await held(mover.id)).length === 0, "once the moved command has ended there, Held move's tab opens it here by itself with the turn's reply",
        { page: (opened && opened.s) || await lookAt(mover.id), host: await held(mover.id) });
      await page.mouse.move(2, 450);
      await shot('hh9-held-moved', { part: EDITOR, features: ['background conversations', 'runs in the background process', 'run in background'],
        expect: `The chat tab "Held move" in front, with no banner above its log. Its log: "Reply with only the word heldfirst." and "heldfirst", then "${MOVE_TEXT}", the shell row for "sleep 120" with no Run in background button, and the reply "heldmoved". Nothing says "Couldn’t move this to the background". The message box is in use (not dimmed).` });
    }

    // HH4f. Held stop's tab: Stop stops its turn there at once; the tab shows the turn Interrupted and opens the
    // conversation here.
    {
      const g = await pageOf(stopper.id);
      const s = g ? await until(async () => { const x = await look(g); return x && !x.error && x.banner.startsWith(RUNS_THERE) && x.log.includes(STOP_TEXT) ? x : null; }, 30000) : null;
      const stopShown = g ? await g.evaluate(() => { const b = document.getElementById('stop'); return !!b && !b.hidden && b.getClientRects().length > 0; }).catch(() => false) : false;
      const before = await held(stopper.id);
      check(!!s && !s.inert && stopShown && before.length === 1 && before[0].state === 'working',
        "Held stop's restored tab shows its turn running in the Agent Tower background process, with its Stop button in use", { page: s || (g && await look(g)), stopShown, host: before });
      let pressedAt = 0;
      if (s) { try { await g.locator('#stop').click({ timeout: 10000 }); pressedAt = Date.now(); } catch (_) { pressedAt = 0; } }
      const stoppedIn = pressedAt ? await until(() => (recordedOf(stopper.id, 'turnEnd').some((e) => e.reason === 'aborted') ? Date.now() - pressedAt : null), 15000) : null;
      check(!!stoppedIn && stoppedIn < 5000, 'Stop there stops the turn in the host at once', { pressedAt, stoppedInMs: stoppedIn, recorded: recorded(stopper.id) });
      const opened = await settled(stopper.id, (x) => !x.banner && !x.inert && x.status === 'idle' && /Interrupted/.test(x.log), 30000);
      check(!!opened && (await held(stopper.id)).length === 0, "Held stop's tab then shows the turn Interrupted and opens it here by itself, the host having let go of it",
        { page: (opened && opened.s) || await lookAt(stopper.id), host: await held(stopper.id) });
      await page.mouse.move(2, 450);
      await shot('hh10-held-stopped', { part: EDITOR, features: ['background conversations', 'runs in the background process', 'stop'],
        expect: `The chat tab "Held stop" in front, with no banner above its log. Its log: "Reply with only the word heldfirst." and "heldfirst", then "${STOP_TEXT}", a shell row for "sleep 600" that did not finish, and under it a hollow dot and the word "Interrupted". The message box is in use (not dimmed) and says "Ask OpenCode".` });
    }

    // HH4c. Held ask's tab: the turn, still running in the host, asks to run a command there. The request shows in the
    // tab's history as a card, under a banner saying it waits for an answer there; Allow on the card runs the command
    // in the host, and the tab opens the conversation here by itself once the turn has ended, with its reply.
    {
      const g = await pageOf(asker.id);
      const asked = g ? await until(async () => {
        const x = await look(g);
        const card = await g.$(OPEN_CARD).catch(() => null);
        return x && !x.error && x.banner.startsWith(WAITS_THERE) && card ? x : null;
      }, 90000) : null;
      const askHeld = await held(asker.id);
      check(!!asked && !asked.inert && askHeld.length === 1 && askHeld[0].state === 'waiting',
        "Held ask's restored tab shows the permission request its turn puts in the host as a card to answer, under a banner saying it waits for an answer in the Agent Tower background process, and the host waits for it",
        { page: asked || (g && await look(g)), host: askHeld, recorded: recorded(asker.id) });
      check(!!asked && !/turn that setting on again/.test(asked.banner), 'the banner does not send the user to the setting to answer it', asked && asked.banner);
      await page.mouse.move(2, 450);
      await shot('hh5-held-ask', { part: EDITOR, features: ['background conversations', 'runs in the background process', 'permission prompts'],
        expect: `The chat tab "Held ask" in front. Above its log a banner with a lock icon: "${WAITS_THERE}" and a Try again button at its right. Under it the conversation so far: "Reply with only the word heldfirst.", the reply "heldfirst", then "${ASK_TEXT}", a shell row for "echo heldpermok" and an open permission request for that command with its buttons to allow it or not. The message box below is in use (not dimmed). Nothing says "another VS Code window" or "could not be opened".` });
      let clicked = false;
      if (asked) { try { await g.locator(OPEN_CARD).first().click({ timeout: 10000 }); clicked = true; } catch (_) { clicked = false; } }
      const ran = await settled(asker.id, (s) => !s.banner && !s.inert && s.status === 'idle' && /heldperm\b/.test(s.log.replace(ASK_TEXT, '')), 60000);
      const askAfter = await held(asker.id);
      const settledAs = recordedOf(asker.id, 'permissionSettled').map((e) => e.decision);
      const result = recordedOf(asker.id, 'toolResult').some((e) => /heldpermok/.test(String(e.content || '')) && e.isError === false);
      check(clicked && !!ran && askAfter.length === 0 && settledAs.length === 1 && settledAs[0] !== 'deny' && result,
        "Allow on that card answers the request in the host: the command runs there, and once the turn has ended Held ask's tab opens it here by itself with the turn's reply, and the host has let go of it",
        { clicked, page: (ran && ran.s) || await lookAt(asker.id), host: askAfter, settledAs, result, recorded: recorded(asker.id) });
      await page.mouse.move(2, 450);
      await shot('hh6-held-ask-opened', { part: EDITOR, features: ['background conversations', 'runs in the background process', 'permission prompts'],
        expect: `The chat tab "Held ask" in front, with no banner above its log. Its log: "Reply with only the word heldfirst." and "heldfirst", then "${ASK_TEXT}", a shell row for "echo heldpermok" whose permission request was allowed, and the reply "heldperm". The message box is in use (not dimmed).` });
    }

    // HH5. Held idle's tab opens at once, the host having let go of it, and a message there is answered.
    await front(`${SCHEME}${idle.id}`);
    const opened = await settled(idle.id, (s) => !s.banner && !s.inert && s.status === 'idle' && s.log.includes('heldfirst'), 30000);
    const open = opened && opened.s;
    f = opened && opened.f;
    const idleHeld = await held(idle.id);
    check(!!open && idleHeld.length === 0, "Held idle's restored tab opens it here at once: no banner, its message box in use, and the host has let go of it", { page: open || await lookAt(idle.id), host: idleHeld, recorded: recorded(idle.id) });
    const idleSaid = open ? await (async () => { await say(f, 'Reply with only the word heldagain.'); return answered(f, 'heldagain'); })() : null;
    check(!!idleSaid, 'a message typed there is answered');

    // HH6. Held busy's tab opens by itself once its turn has run to its end in the host.
    await front(`${SCHEME}${busy.id}`);
    const done = await settled(busy.id, (s) => !s.banner && !s.inert && s.status === 'idle' && /heldlate/.test(s.log.replace(BUSY_TEXT, '')), 90000);
    const after = done && done.s;
    f = done && done.f;
    const busyHeld = await held(busy.id);
    check(!!after && busyHeld.length === 0, "once its turn has run to its end there, Held busy's tab opens it here by itself with the turn's reply, and the host has let go of it",
      { page: after || await lookAt(busy.id), host: busyHeld, recorded: recorded(busy.id) });
    const busySaid = after ? await (async () => { await say(f, 'Reply with only the word heldnext.'); return answered(f, 'heldnext'); })() : null;
    check(!!busySaid, 'and a message typed there is answered');
    const told = (await toasts()).filter((x) => OTHER_WINDOW.test(x));
    check(!told.length, 'no notice says it is open in another VS Code window', told);
    await page.mouse.move(2, 450);
    await shot('hh2-held-opened', { part: EDITOR, features: ['background conversations', 'runs in the background process'],
      expect: `The chat tab "Held busy" in front, with no banner above its log. Its log: "Reply with only the word heldfirst." and "heldfirst", "${BUSY_TEXT}" and the reply "heldlate", then "Reply with only the word heldnext." and the reply "heldnext". The message box is in use (not dimmed). No notice says "another VS Code window".` });

    // HH6b. Held queue's tab opens by itself once the host has run the queued message after the turn: both replies, the
    // message sent once.
    await front(`${SCHEME}${queuer.id}`);
    const qDone = await settled(queuer.id, (s) => !s.banner && !s.inert && s.status === 'idle' && /heldqfirst/.test(s.log.split(QUEUE_TEXT).join(''))
      && /heldqueued/.test(s.log.split(QUEUED_TEXT).join('')), Math.max(30000, 110000 - (Date.now() - queueSentAt) + 60000));
    const queueHeld = await held(queuer.id);
    const sentOnce = recordedOf(queuer.id, 'userMessage').filter((e) => e.text === QUEUED_TEXT && e.held !== true).length;
    check(!!qDone && queueHeld.length === 0 && sentOnce === 1,
      "the queued message went to the agent once, after the turn, and was answered there; Held queue's tab then opens it here by itself with both replies, and the host has let go of it",
      { page: (qDone && qDone.s) || await lookAt(queuer.id), host: queueHeld, sentOnce, recorded: recorded(queuer.id) });
    await page.mouse.move(2, 450);
    await shot('hh11-held-queue-opened', { part: EDITOR, features: ['background conversations', 'runs in the background process', 'queued messages'],
      expect: `The chat tab "Held queue" in front, with no banner above its log. Its log: "Reply with only the word heldfirst." and "heldfirst", "${QUEUE_TEXT}", the shell row for "sleep 110" and the reply "heldqfirst", then "${QUEUED_TEXT}" once and the reply "heldqueued". Nothing is left marked Queued. The message box is in use (not dimmed).` });

    // HH7. Held notice's tab opens by itself with the reply of the turn the agent began once its command had ended.
    await front(`${SCHEME}${notice.id}`);
    const noticed = await settled(notice.id, (s) => !s.banner && !s.inert && s.status === 'idle' && /heldnoticed/.test(s.log.replace(NOTICE_TEXT, '')), 90000);
    const noticeHeld = await held(notice.id);
    check(!!noticed && noticeHeld.length === 0,
      "once its command has ended there, Held notice's tab opens it here by itself with the reply of the turn the agent began for that end, and the host has let go of it",
      { page: (noticed && noticed.s) || await lookAt(notice.id), host: noticeHeld, recorded: recorded(notice.id) });
    await page.mouse.move(2, 450);
    await shot('hh3-held-noticed', { part: EDITOR, features: ['background conversations', 'runs in the background process'],
      expect: `The chat tab "Held notice" in front, with no banner above its log. Its log: "Reply with only the word heldfirst." and "heldfirst", then "${NOTICE_TEXT}", a row for the command "sleep 40" and the reply "started", then the line "OpenCode started this turn on its own, for a background subagent or command." in italics and under it the reply "heldnoticed". The message box is in use (not dimmed).` });

    // HH8. Held long's tab opens by itself once its command, which ran on for more than 90 seconds after the reload,
    // has ended there; Try again is not pressed.
    await front(`${SCHEME}${long.id}`);
    const longDone = await settled(long.id, (s) => !s.banner && !s.inert && s.status === 'idle' && /heldlong/.test(s.log.replace(LONG_TEXT, '')),
      Math.max(60000, 150000 - (Date.now() - longStarted) + 90000));
    const ranOn = Date.now() - reloadedAt;
    const longHeld = await held(long.id);
    check(!!longDone && longHeld.length === 0 && ranOn > 90000,
      "Held long's tab, whose command ran on there for more than 90 seconds after the reload, opens it here by itself once that is done, with the reply of the turn the agent began for its end, and the host has let go of it",
      { page: (longDone && longDone.s) || await lookAt(long.id), host: longHeld, sinceReloadMs: ranOn, recorded: recorded(long.id) });
    if (longDone) {
      await say(longDone.f, 'Reply with only the word heldlonger.');
      check(!!(await answered(longDone.f, 'heldlonger')), 'and a message typed there is answered');
    }
    await page.mouse.move(2, 450);
    await shot('hh4-held-long-opened', { part: EDITOR, features: ['background conversations', 'runs in the background process'],
      expect: `The chat tab "Held long" in front, with no banner above its log. Its log: "Reply with only the word heldfirst." and "heldfirst", then "${LONG_TEXT}", a row for the command "sleep 150" and the reply "started", the line "OpenCode started this turn on its own, for a background subagent or command." in italics and under it the reply "heldlong", then "Reply with only the word heldlonger." and the reply "heldlonger". The message box is in use (not dimmed).` });
    const toldLater = (await toasts()).filter((x) => OTHER_WINDOW.test(x));
    check(!toldLater.length, 'nor does one after Held notice and Held long opened', toldLater);

    // HH9. Opened here and idle, each one's row and tab icon have no dot, as this window gives it.
    const idleDots = await until(async () => { const d = await dotsOf([idle, busy, notice, long]); return d.every((x) => x.host === 'stopped') && agree(d) ? d : null; }, 20000);
    check(!!idleDots, "once all four have opened here and are idle, their rows and tab icons have no dot", idleDots || await dotsOf([idle, busy, notice, long]));
  } finally {
    for (const id of ids.filter(Boolean)) {
      await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', id).catch(() => {});
    }
    if (await ext('return api.test.usesHost();').catch(() => false)) { await setting('agentTower.chat.runInBackground', false); await reloaded(); }
  }
}

module.exports = { run };
