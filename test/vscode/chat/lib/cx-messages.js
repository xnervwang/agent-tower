// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's messages, replies and their menus on a Codex page, for test/vscode/chat/run.js on the fake
 * backend. Each step opens a page of its own the way New Codex Conversation in a Tab opens one: the window's Codex
 * channel (agentTower.chat.codex.channels) starts the stand-in app-server the engine's checks run against
 * (test/fake-codex-app-server.js, with test/fake-codex/goals.js answering for goals), in the window's folder made a git
 * repository with main alone checked out for the step, as a project is. The turns the page draws are made up here
 * through the view model (chat/src/ui/view-model.js) and posted to the page as the extension posts them.
 *
 *   cx-messages-chat     a command of Codex's own picked from the / menu (/init) is sent at once; Copy as Markdown in
 *                        the header's Copy menu copies the conversation in Codex's own form; the items of a reply's
 *                        numbered list are as far apart after a list inside one of them as before; a reply's single line break
 *                        is a line break and its table a scroll box named Table with no Copy table, faded at its right
 *                        while a narrow page leaves it more to show and not once a wide one has room for it; the Copy
 *                        under a reply says Copy response, and once clicked shows a check mark alone; the bar of a goal
 *                        set with /goal <objective> is the row over Work locally, one panel with it, its parts clear of
 *                        each other and its icons Codex's, and its message is marked Sent as goal with Codex's target; its Edit opens
 *                        Edit goal with the goal's objective, its mark and a close button, and its Clear clears it; messages that
 *                        could not be read are a warning line at the top of the log with Retry, which stays there when
 *                        the log is drawn again and goes once Retry has had them read again
 *   cx-messages-edit     only the latest message offers Edit message, "Please implement the plan." included and drawn
 *                        as it was sent, while a message that carries out a changed plan is drawn "Yes, implement this
 *                        plan" with no Edit; with its box open and the pointer over it, the message shows only Cancel
 *                        and Send, none of the buttons shown on pointing at it nor their row's room, and they are back
 *                        once the box is cancelled; none does during a turn; code in your message's words is in the colour of
 *                        the words, as Codex's own page draws it; a long paste sent with a message is the page's chip
 *                        of a file named by the paste's first words, as Codex's page draws a pasted file on a message
 *   cx-messages-review   /review's menu with no branch to compare with is Review uncommitted changes alone, and with
 *                        branches or when they could not be read heads them with Review against a base branch, its rows
 *                        words alone; a review request has Review mode under its message at its right; a review
 *                        comment's row shows its card over it and refers to it while it shows; a plugin a message
 *                        names is drawn as the plugin in the message's words, which opens the Plugins section of Codex
 *                        Settings
 */
const cp = require('child_process');
const fs = require('fs');
const { readJsonLines } = require('../../../lib/jsonl');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const ICONS = require('./cx-icons');
const SP = require('./screen-px');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');
const { CHAT } = require('./window');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const GOALS = path.join(ROOT, 'test', 'fake-codex', 'goals.js');
const EDITOR = '#workbench\\.parts\\.editor';
const CHANNELS = 'agentTower.chat.codex.channels';
const QUIET = 'agentTower.notifications.waiting';

/* ---- the page ---- */

/* Whether the label of the goal's row `x` ends inside the words' box (`.goal-text`). A window zoomed out draws the
   label's letters at the size of its screen pixels, where they may run up to one screen pixel wider: the box then cuts
   off less than a screen pixel of the label, which is not a label cut short. */
function goalLabelWhole(x, px = 1) {
  return !!x && typeof x.labelRight === 'number' && x.labelRight <= x.textRight + (px > 1 ? px : 0.5);
}

/* Whether the goal's row `x`, read at `w` pixels wide in a page whose screen pixel is `px` page pixels (lib/screen-px.js),
   has the target, the words and the buttons clear of each other, the buttons alike and evenly spaced, as much room
   before the target as after the last button, the label whole and a gap after it before the objective, and one before
   the figure after the objective (its time or tokens used). */
function goalRowClear(x, w, px = 1) {
  const near = (a, b, d = 0.6) => typeof a === 'number' && Math.abs(a - b) <= d;
  return !!x && near(x.width, w) && x.iconRight <= x.labelLeft + 0.5 && x.buttons.length === 3 && x.textRight <= x.buttons[0][0] + 0.5
    && x.buttons.every((b) => Math.abs(b[1] - x.buttons[0][1]) <= 1 && Math.abs(b[2] - x.buttons[0][2]) <= 1)
    && x.gaps.every((q) => q >= -0.5 && Math.abs(q - x.gaps[0]) <= 1) && Math.abs(x.iconLeft - x.lastEnd) <= 1
    && goalLabelWhole(x, px)
    && (x.objective <= 0.5 || x.objectiveAfter >= 2) && (!x.figureShown || (x.figureAfter >= 2 && x.figureEnd <= x.textRight + 0.5));
}

/* `folder` made a git repository with one commit on main and a file changed since, unless it is one already: a function
   that undoes it, or one that does nothing. */
function makeRepo(folder) {
  const dot = path.join(folder, '.git');
  if (fs.existsSync(dot)) return () => {};
  const git = (...args) => cp.execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args],
    { cwd: folder, stdio: 'pipe', encoding: 'utf8' });
  git('init', '-q');
  git('checkout', '-q', '-B', 'main');
  fs.mkdirSync(path.join(folder, 'expenses'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'expenses', 'budgets.py'), 'def total(rows):\n    return sum(r.amount for r in rows)\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'Start');
  fs.appendFileSync(path.join(folder, 'expenses', 'budgets.py'), '\n\ndef months(rows):\n    return list({r.month for r in rows})\n');
  return () => { try { fs.rmSync(dot, { recursive: true, force: true }); } catch (_) { /* left */ } };
}

/* The Codex page in front, once its scripts have run. */
const codexFrame = (t, ms = 30000) => t.until(async () => {
  const f = await t.frameWith(t.page, 'body[data-agent="Codex"] #input', ms);
  if (!f) return null;
  return (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
}, ms);

/* Runs `body` on a new Codex page in the window's folder made a repository, the channel set to the stand-in program
   for it; the tab it opened is closed by its id (lib/own-tabs.js) and the setting and the folder are as they were
   after it. `preview`, when given, is the
   preview of the stand-in's conversations (FAKE_CODEX_PREVIEW), which titles the one the page starts. */
async function onCodexPage(t, what, body, preview = '') {
  const { call, check, sleep } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-messages-'));
  const log = path.join(dir, 'fake-codex.jsonl');
  const goals = path.join(dir, 'goals.json');
  const undo = t.folder ? makeRepo(t.folder) : () => {};
  /* The window's chat tabs before the step; at its end, only tabs the step opened are closed. */
  const had = await chatTabs(call);
  /* The stand-in program lists a conversation of its own waiting for an approval; with no notice of it, nothing covers
     the message box in the pictures. */
  await setting(QUIET, false).catch(() => {});
  try {
    /* A channel of its own: the engine goes on using an app-server an earlier step started under the same name. */
    await setting(CHANNELS, [{ name: preview ? 'Titled messages stand-in' : 'Messages stand-in', program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: GOALS, FAKE_CODEX_GOALS: goals, ...(preview ? { FAKE_CODEX_PREVIEW: preview } : {}) } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    await sleep(1500);
    const chat = await codexFrame(t);
    if (!check(!!chat, `a Codex page opens for ${what} through the Codex channel`, { methods: methodsOf(log) })) return;
    await body({ chat, log, goals, again: () => codexFrame(t) });
  } finally {
    await closeNew(call, had);
    await setting(CHANNELS, undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
    undo();
  }
}

/* What the stand-in program was asked, in order. */
function requestsOf(log) {
  try { return readJsonLines(log); } catch (_) { return []; }
}
const methodsOf = (log) => requestsOf(log).map((r) => r.method);

/* The view of a Codex conversation of `turns`, each { user, review, attachments, said: [words or { command }], open }:
   its message, then its words and calls in order; a turn with `open` is still running. `events` are what it is built
   from, as the engine sends them. */
function viewOf(turns, title = '') {
  const now = Date.now();
  let n = 0;
  const at = () => now - 600000 + (n++) * 1000;
  const events = [];
  turns.forEach((x, i) => {
    events.push({ type: 'userMessage', text: x.user, at: at(), ...(x.review ? { review: true } : {}), ...(x.attachments ? { attachments: x.attachments } : {}) });
    events.push({ type: 'turnStart', turnId: `cxm${i}`, at: at() });
    (x.said || []).forEach((s, k) => {
      if (typeof s === 'string') { events.push({ type: 'text', delta: s, at: at() }); return; }
      events.push({ type: 'toolCall', id: `cxm${i}-${k}`, name: 'exec_command', input: { command: s.command }, at: at() });
      events.push({ type: 'toolResult', id: `cxm${i}-${k}`, content: s.output || '', isError: false, at: at() });
    });
    if (!x.open) events.push({ type: 'turnEnd', turnId: `cxm${i}`, reason: 'endTurn', at: at() });
  });
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduceAll(events, s, now);
  const v = vm.toView(s);
  return { items: v.items, head: { ...v.head, ...(title ? { title } : {}) }, events };
}
/* Posts view `v` to the page as the extension posts a whole log, and waits for its last reply's words. */
async function draw(t, chat, v, last) {
  await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
  return t.until(() => chat.evaluate((w) => (document.getElementById('log').textContent.includes(w) ? true : null), last), 10000);
}
const post = (chat, m) => chat.evaluate((x) => window.postMessage({ ...x, now: Date.now() }, '*'), m);
/* The run's shot, with VS Code's notifications cleared first. */
const picture = (t) => async (name, opts) => {
  await t.call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  return t.shot(name, opts);
};
const clipboard = (t) => t.call('return vscode.env.clipboard.readText();');
const clearClipboard = (t) => t.call('await vscode.env.clipboard.writeText(""); return true;');

/* In the page: the conversation's title in its header, the shared header of a tab (#pageHead) or Codex's own header in
   the side bar (#cxHead); null with neither. */
function headTitle() {
  const n = document.querySelector('#pageHead .title-text .title-inner') || document.querySelector('#pageHead .page-title') || document.querySelector('#cxHead .cx-head-title');
  return n ? n.textContent.trim() : null;
}
/* The rows of the / menu, or null while it is closed: each one's words, class and whether it has an icon. */
function readMenu() {
  const m = document.getElementById('menu');
  if (!m || m.hidden) return null;
  return [...m.children].map((r) => ({ text: r.textContent.replace(/\s+/g, ' ').trim(), item: r.classList.contains('menu-item'), label: r.classList.contains('model-group-label'),
    empty: r.classList.contains('menu-empty'), icon: !!r.querySelector('.codicon'), name: (r.querySelector('.menu-name') || {}).textContent || '', index: r.dataset.index || '' }));
}
/* Types `text` into the empty box and waits for the / menu. */
async function slashMenu(t, chat, text = '/') {
  await chat.fill('#input', '');
  await chat.click('#input');
  await chat.type('#input', text);
  return t.until(() => chat.evaluate(readMenu).then((r) => (r && r.length ? r : null)), 8000);
}

/* ---- cx-messages-chat ---- */

const MD_TURN = [{ user: 'Fix the tests', said: ['Looking at them.', { command: "/bin/bash -lc 'npm test'", output: 'ok' }, 'They pass now.'] }];
const MD_TITLE = 'Tests #1 fix';
/* Codex's own page's Copy as Markdown of MD_TURN under MD_TITLE: the title's # escaped, your message quoted, the work
   before the answer quoted in a fold of its messages with the command in a fold of its own, without its shell. */
const MD_COPY = '# Tests \\#1 fix\n\n> Fix the tests\n\n<details><summary>2 previous messages</summary>\n\n> Looking at them.\n>\n> <details><summary>Ran a command</summary>\n>\n> - Ran `npm test`\n>\n> </details>\n</details>\n\nThey pass now.\n';
/* A reply with a numbered list whose second item contains a nested list; the step waits for the third item's text
   (LIST_LAST). */
const LIST_LAST = 'Write the file.';
const LIST_REPLY = `Steps:\n\n1. Read the rows.\n2. Join each row with commas.\n   - Quote fields that hold a comma.\n   - Leave numbers as they are.\n3. ${LIST_LAST}`;
const TABLE_REPLY = 'Totals by month:\nJanuary is up, February is down.\n\n| Month | Total |\n| --- | --- |\n| January | 12 |\n| February | 9 |';
/* A table whose cells are long words that do not break, about 530px wide at the least: wider than the reply on a page
   300px wide (NARROW_PAGE), and within the reply on a page 700px wide (WIDE_PAGE) or wider. */
const WIDE_TABLE_LAST = 'south_west_standby_zone';
const WIDE_TABLE_REPLY = 'The hosts:\n\n| Host | Role | Region |\n| --- | --- | --- |\n'
  + '| primary_writer_node_one | read_write_primary_role | north_east_primary_zone |\n'
  + `| replica_reader_node_two | read_only_replica_role | ${WIDE_TABLE_LAST} |`;
const NARROW_PAGE = 300;
const WIDE_PAGE = 700;
const GOAL = 'Ship the parser fix with its tests';

/* t: { page, call, check, shot, until, sleep, frameWith, folder } */
async function chatStep(t) {
  const { page, call, check, until } = t;
  const shot = picture(t);
  await onCodexPage(t, 'its messages and replies', async ({ chat: first, log, goals, again }) => {
    let chat = first;

    // 957. /init, a command of Codex's own, picked from the / menu is sent at once.
    const rows = await slashMenu(t, chat, '/ini');
    /* Codex's page names its commands by their titles: /init is Init. */
    const init = (rows || []).find((r) => r.item && r.name === 'Init');
    check(!!init && /Create an AGENTS\.md file/.test(init.text), 'the / menu of a new Codex conversation in a project lists Init, its /init', rows);
    await shot('cxm1-slash-init', { features: ['codex slash agent command'], part: EDITOR,
      expect: 'A new Codex conversation, with the list of commands open over the message box, which holds "/ini". The list has the row "Init" with its description "Create an AGENTS.md file with instructions for Codex", lit. Nothing is sent yet: the log above has no message.' });
    const before = methodsOf(log).filter((m) => m === 'turn/start').length;
    const waited = await chat.evaluate(() => document.body.dataset.conversation || '');
    if (init) await chat.click(`#menu .menu-item[data-index="${init.index}"]`);
    const sent = await until(() => (methodsOf(log).filter((m) => m === 'turn/start').length > before ? true : null), 15000);
    /* The conversation that waited for its first message gives way to the one started for it, whose page this becomes
       (chat/src/ui/chat-panel.js adoptsPage). */
    chat = (await until(async () => {
      const f = await again();
      return f && (await f.evaluate((w) => document.body.dataset.conversation !== w, waited).catch(() => false)) ? f : null;
    }, 15000)) || (await again()) || chat;
    const box = await chat.evaluate(() => ({ input: document.getElementById('input').value, menu: !!document.getElementById('menu') && !document.getElementById('menu').hidden,
      conversation: document.body.dataset.conversation })).catch(() => null);
    check(!!sent && !!box && box.input.trim() === '' && !box.menu,
      'picked from the menu, /init goes to Codex at once, with no token left in the box and the menu closed', { sent: !!sent, box, waited, methods: methodsOf(log).slice(-6) });
    const ran = await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' && document.querySelector('#log .msg.user') ? document.querySelector('#log .msg.user').textContent.replace(/\s+/g, ' ').trim() : null)).catch(() => null), 30000);
    check(!!ran, 'the turn it started is drawn and over', ran);

    // 954. A goal set with /goal <objective>: the goal bar over Work locally, and Edit goal.
    await chat.fill('#input', `/goal ${GOAL}`);
    await chat.press('#input', 'Enter');
    const bar = await until(() => chat.evaluate(() => {
      const g = document.querySelector('.goal-bar');
      if (!g || g.hidden) return null;
      const w = g.nextElementSibling;
      const gs = getComputedStyle(g), r = g.getBoundingClientRect();
      const ws = w ? getComputedStyle(w) : null, wr = w ? w.getBoundingClientRect() : null;
      return { text: g.textContent.replace(/\s+/g, ' ').trim(), next: w ? w.className : '', whereShown: !!w && !w.hidden && w.getClientRects().length > 0,
        left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), wLeft: wr && Math.round(wr.left), wRight: wr && Math.round(wr.right), wTop: wr && Math.round(wr.top),
        topRadius: gs.borderTopLeftRadius, bottomRadius: gs.borderBottomLeftRadius, bottomBorder: gs.borderBottomWidth, fill: gs.backgroundColor,
        wTopBorder: ws && ws.borderTopWidth, wRadius: ws && ws.borderTopLeftRadius, wFill: ws && ws.backgroundColor,
        buttons: [...g.querySelectorAll('button')].map((b) => b.title || b.getAttribute('aria-label') || '') };
    }), 15000);
    check(!!bar && requestsOf(log).some((q) => q.method === 'thread/goal/set' && q.params && q.params.objective === GOAL),
      '/goal <objective> sets the conversation\'s goal in Codex', { bar, goalCalls: requestsOf(log).filter((q) => /^thread\/goal\//.test(q.method)) });
    check(!!bar && /Pursuing goal/.test(bar.text) && bar.text.includes(GOAL) && /\bcx-where\b/.test(bar.next) && bar.whereShown,
      'the goal bar is the row right over Work locally', bar);
    check(!!bar && Math.abs(bar.left - bar.wLeft) <= 1 && Math.abs(bar.right - bar.wRight) <= 1 && Math.abs(bar.bottom - bar.wTop) <= 1
      && bar.topRadius !== '0px' && bar.bottomRadius === '0px' && bar.bottomBorder === '0px' && bar.wTopBorder === '0px' && bar.wRadius === '0px' && bar.fill === bar.wFill,
    "with Work locally it is one panel: as wide, the same fill, the bar's corners round at the top, no line between the two", bar);
    const look = await chat.evaluate(() => {
      const g = document.querySelector('.goal-bar');
      if (!g) return null;
      const t = g.querySelector('.goal-text'), fig = g.querySelector('.goal-figure');
      const wt = g.nextElementSibling && g.nextElementSibling.querySelector('.cx-where-btn span:not(.codicon)');
      const r = (e) => { const x = e.getBoundingClientRect(); return { left: x.left, right: x.right, top: x.top, bottom: x.bottom, w: x.width, h: x.height, midX: x.left + x.width / 2, midY: x.top + x.height / 2 }; };
      return { bar: r(g), text: r(t), figure: fig.textContent.trim(), where: wt ? r(wt) : null,
        buttons: [...g.querySelectorAll('.goal-buttons button')].map((b) => ({ box: r(b), icon: b.querySelector('svg') ? r(b.querySelector('svg')) : null })) };
    });
    const square = (a) => Array.isArray(a) && a[0] > 0 && Math.abs(a[0] - a[1]) <= 1;
    const bs = look ? look.buttons : [];
    check(!!look && bs.length > 0 && bs.every((b) => Math.abs(b.box.w - b.box.h) <= 1 && Math.abs(b.box.w - bs[0].box.w) <= 1 && Math.abs(b.box.h - bs[0].box.h) <= 1
      && !!b.icon && Math.abs(b.icon.midX - b.box.midX) <= 1 && Math.abs(b.icon.midY - b.box.midY) <= 1)
      && Math.abs(look.text.midY - bs[0].box.midY) <= 1 && look.text.top >= look.bar.top - 0.5 && look.text.bottom <= look.bar.bottom + 0.5,
      "the goal's row has its buttons square and alike, each icon in the middle of its button, and its words level with them inside the bar", look);
    check(!!look && !!look.where && look.where.top >= look.bar.bottom - 0.5 && !/•/.test(look.figure), "Work locally's label is below the goal's row, clear of it", look);
    /* The row at 220, 304 and 499 pixels wide (the bar at pages 262, 346 and 541). */
    const room = await chat.evaluate((widths) => {
      const g = document.querySelector('.goal-bar');
      if (!g) return null;
      const t = g.querySelector('.goal-text'), icon = g.querySelector('.goal-icon'), lab = g.querySelector('.goal-label');
      const obj = g.querySelector('.goal-objective'), fig = g.querySelector('.goal-figure');
      const bs = [...g.querySelectorAll('.goal-buttons button')];
      const n = (v) => Math.round(v * 10) / 10;
      const read = () => {
        const r = (e) => e.getBoundingClientRect();
        const G = r(g), T = r(t), I = r(icon), L = r(lab), O = r(obj), F = r(fig), B = bs.map(r);
        return { width: n(G.width), iconLeft: n(I.left - G.left), iconRight: n(I.right - G.left), labelLeft: n(L.left - G.left), labelRight: n(L.right - G.left),
          labelCut: L.right > T.right + 0.5, textRight: n(T.right - G.left), boxEnd: n(G.right - T.right),
          objective: n(O.width), objectiveCut: obj.scrollWidth > obj.clientWidth + 1, objectiveAfter: n(O.left - L.right),
          figureAfter: n(F.left - O.right), figureEnd: n(F.right - G.left), figureShown: F.left < T.right - 0.5,
          buttons: B.map((x) => [n(x.left - G.left), n(x.width), n(x.height)]), gaps: B.slice(1).map((x, k) => n(x.left - B[k].right)),
          lastEnd: B.length ? n(G.right - B[B.length - 1].right) : null };
      };
      const keep = [g.style.width, g.style.boxSizing];
      g.style.boxSizing = 'border-box';
      const wide = widths.map((w) => { g.style.width = `${w}px`; return read(); });
      /* A bar just wide enough for the label: the label's width, the room before it and after the words' box at the
         first width, and 8px more. */
      g.style.width = `${Math.ceil(wide[0].labelLeft + lab.getBoundingClientRect().width + wide[0].boxEnd) + 8}px`;
      const narrow = read();
      [g.style.width, g.style.boxSizing] = keep;
      return { wide, narrow };
    }, [220, 304, 499]);
    const px = await SP.screenPx(chat);
    check(!!room && [220, 304, 499].every((w, k) => goalRowClear(room.wide[k], w, px)),
      "the goal's row at 220, 304 and 499 pixels wide: the target, the words and the buttons clear of each other, the buttons alike and evenly spaced, as much room before the target as after the last button, the label whole, a gap before the objective and one before the figure", room);
    check(!!room && goalLabelWhole(room.narrow, px) && room.narrow.objective <= 0.5 && room.narrow.objectiveCut && !room.narrow.figureShown,
      'in a bar just wide enough for the label, the label shows whole and the objective, the dot after it and the figure are cut off after it', room && room.narrow);
    /* Its icons are Codex's: the target before the words, and an active goal's trash, pause in a ring and pencil. */
    const marks = await chat.evaluate(() => {
      const g = document.querySelector('.goal-bar');
      if (!g) return null;
      const of = (host) => { const s = host && host.querySelector('svg'); return { svg: s ? s.outerHTML : '', codicon: !!host && /\bcodicon\b/.test(host.className),
        box: s ? [Math.round(s.getBoundingClientRect().width), Math.round(s.getBoundingClientRect().height)] : null }; };
      return { head: of(g.querySelector('.goal-icon')), buttons: [...g.querySelectorAll('.goal-buttons button')].map((b) => ({ name: b.dataset.goal, ...of(b) })) };
    });
    const drawn = marks && { head: { ...ICONS.against(marks.head.svg, 'goalTarget'), box: marks.head.box, codicon: marks.head.codicon },
      buttons: marks.buttons.map((b) => ({ name: b.name, ...ICONS.against(b.svg, ICONS.GOAL_KEYS[b.name] || ''), box: b.box, codicon: b.codicon })) };
    const alike = (b) => square(b) && !!drawn && Math.abs(b[0] - drawn.head.box[0]) <= 1;
    check(!!drawn && drawn.head.same && !drawn.head.codicon && square(drawn.head.box)
      && drawn.buttons.map((b) => b.name).join(' ') === 'clear pause edit' && drawn.buttons.every((b) => b.same && !b.codicon && alike(b.box)),
    "the goal's row draws Codex's icons, square and all of one size: its target, and the trash, the pause in a ring and the pencil", drawn);
    /* Their colours, a pressed button's spinner and Goal achieved's icon. The extension answers a press at once here
       and no turn achieves a goal, so the last two are read off what the page draws for them (goal-bar.js draw,
       chat.js paintAchieved). */
    const goalLook = await chat.evaluate(() => {
      const g = document.querySelector('.goal-bar');
      if (!g) return null;
      const tone = (v) => { const t = document.createElement('span'); t.style.color = v; document.body.append(t); const c = getComputedStyle(t).color; t.remove(); return c; };
      const buttons = [...g.querySelectorAll('.goal-buttons button')].map((b) => getComputedStyle(b).color);
      const turn = document.createElement('button');
      turn.className = 'codicon codicon-loading codicon-modifier-spin';
      g.querySelector('.goal-buttons').append(turn);
      const tb = getComputedStyle(turn), tm = getComputedStyle(turn, '::before');
      const spin = { mask: tm.webkitMaskImage || tm.maskImage || '', box: [Math.round(parseFloat(tm.width)), Math.round(parseFloat(tm.height))], content: tm.content,
        name: tm.animationName, time: tm.animationDuration, steps: tm.animationTimingFunction, still: tb.animationName };
      turn.remove();
      const line = document.createElement('span');
      line.className = 'goal-achieved';
      const pass = document.createElement('i');
      pass.className = 'codicon codicon-pass';
      line.append(pass);
      document.getElementById('log').append(line);
      const am = getComputedStyle(pass, '::before');
      const achieved = { mask: am.webkitMaskImage || am.maskImage || '', box: [Math.round(pass.getBoundingClientRect().width), Math.round(pass.getBoundingClientRect().height)], content: am.content };
      line.remove();
      const first = g.querySelector('.goal-buttons button');
      const reply = [...document.querySelectorAll('#log .msg.reply .md')].pop() || document.getElementById('log');
      const rs = reply ? getComputedStyle(reply) : null;
      return { head: getComputedStyle(g.querySelector('.goal-icon')).color, fill: tone(getComputedStyle(g).backgroundColor), buttons, spin, achieved,
        button: first ? [first.getBoundingClientRect().width, first.getBoundingClientRect().height] : null,
        line: rs ? parseFloat(rs.lineHeight) || parseFloat(rs.fontSize) * 1.4 : 0 };
    });
    /* The alpha of a colour as the page gives it: rgb(), rgba() or color(... / a). */
    const alphaOf = (c) => { const m = /\/\s*([\d.]+)\s*\)$/.exec(c || '') || /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/.exec(c || ''); return m ? Number(m[1]) : (/^rgb\(/.test(c || '') ? 1 : 0); };
    const shows = (c) => alphaOf(c) > 0 && c !== goalLook.fill;
    check(!!goalLook && shows(goalLook.head) && goalLook.buttons.length === 3 && goalLook.buttons.every((c) => c === goalLook.buttons[0] && shows(c)),
      "the goal's target and its buttons' icons show on the bar, and the three icons on the buttons share one colour", goalLook && { head: goalLook.head, fill: goalLook.fill, buttons: goalLook.buttons });
    const spinOf = goalLook && ICONS.against(ICONS.maskSvg(goalLook.spin.mask), 'spinner');
    check(!!spinOf && spinOf.same && goalLook.spin.content === '""' && square(goalLook.spin.box) && !!goalLook.button
      && goalLook.spin.box[0] <= goalLook.button[0] + 0.5 && goalLook.spin.box[1] <= goalLook.button[1] + 0.5
      && goalLook.spin.name === 'codicon-spin' && parseFloat(goalLook.spin.time) > 0 && goalLook.spin.still === 'none',
    "a button pressed while the extension answers turns Codex's spinner, square and no bigger than the button, the button itself still", goalLook && { spin: { ...goalLook.spin, mask: goalLook.spin.mask.slice(0, 60) }, button: goalLook.button, spinOf });
    const achievedOf = goalLook && ICONS.against(ICONS.maskSvg(goalLook.achieved.mask), 'achieved');
    /* An icon taller than a line of the log's words would push its line apart. */
    check(!!achievedOf && achievedOf.same && goalLook.achieved.content === '""' && square(goalLook.achieved.box) && goalLook.line > 0 && goalLook.achieved.box[1] <= goalLook.line,
      "Goal achieved's icon is Codex's check in a ring, square and no taller than the log's line height", goalLook && { achieved: { ...goalLook.achieved, mask: goalLook.achieved.mask.slice(0, 60) }, line: goalLook.line, achievedOf });
    const sentGoal = await until(() => chat.evaluate(() => {
      const m = document.querySelector('#log .sent-goal');
      const i = m && m.querySelector('.codicon-target'), w = m && m.querySelector('span');
      if (!i || !w) return null;
      const s = getComputedStyle(i, '::before'), ir = i.getBoundingClientRect(), wr = w.getBoundingClientRect();
      return { words: w.textContent, mask: s.webkitMaskImage || s.maskImage || '', content: s.content,
        box: [Math.round(ir.width), Math.round(ir.height)], gap: Math.round(wr.left - ir.right), mid: ir.top + ir.height / 2, wordsMid: wr.top + wr.height / 2 };
    }), 10000);
    const sentMark = sentGoal && ICONS.against(ICONS.maskSvg(sentGoal.mask), 'goalTarget');
    check(!!sentGoal && sentGoal.words === 'Sent as goal' && sentMark.same && sentGoal.content === '""' && square(sentGoal.box)
      && sentGoal.gap >= 2 && sentGoal.gap <= sentGoal.box[0] && Math.abs(sentGoal.mid - sentGoal.wordsMid) <= 1,
      "Sent as goal under the goal's message has Codex's target: square, level with its words, and with a gap before them no wider than the target", { sentGoal: sentGoal && { ...sentGoal, mask: sentGoal.mask.slice(0, 60) }, sentMark });
    /* Under the pointer each of the goal's buttons shows its words in the page's own hover box, as Codex's panel does. */
    await chat.evaluate(() => {
      const b = [...document.querySelectorAll('.goal-bar button')].find((x) => x.getAttribute('aria-label') === 'Clear goal');
      if (b) { b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); b.dispatchEvent(new MouseEvent('mouseenter')); }
    });
    const goalTip = await until(() => chat.evaluate(() => {
      /* The tooltip box shown, of the page's two (codex-chrome.js for its controls, codex-timeline.js for the log). */
      const t = [...document.querySelectorAll('.cx-tip')].find((x) => !x.hidden && x.textContent.trim());
      const b = [...document.querySelectorAll('.goal-bar button')].find((x) => x.getAttribute('aria-label') === 'Clear goal');
      if (!t || !b) return null;
      return { text: t.textContent.trim(), above: Math.round(t.getBoundingClientRect().bottom) <= Math.round(b.getBoundingClientRect().top) + 1, title: b.getAttribute('title') };
    }), 5000);
    check(!!goalTip && goalTip.text === 'Clear goal' && goalTip.above && !goalTip.title, "the goal's Clear shows its words in the page's hover box over it, not a title", goalTip);
    await chat.evaluate(() => { const b = document.querySelector('.goal-bar button'); if (b) b.dispatchEvent(new MouseEvent('mouseleave')); });
    await page.mouse.move(2, 450);
    await shot('cxm5-goal-bar', { features: ['codex goal bar'], part: EDITOR,
      expect: 'Over the message box one panel of two rows: on top the goal\'s row, a target mark, "Pursuing goal" and "Ship the parser fix with its tests" with the time it has been pursued (a few seconds) and at its right the Clear, Pause and Edit buttons; right under it, with no line between them, "Work locally" with its desktop icon. The two rows are as wide as each other and have the same background, the panel\'s top corners round, and the message box is right under it.' });
    const edit = await until(() => chat.evaluate(() => { const b = [...document.querySelectorAll('.goal-bar button')].find((x) => (x.title || x.getAttribute('aria-label')) === 'Edit goal'); if (b) b.click(); return b ? true : null; }), 5000);
    const dialog = edit ? await until(() => chat.evaluate(() => {
      const c = document.querySelector('.goal-edit-cover');
      if (!c || c.hidden) return null;
      const b = c.querySelector('.goal-edit'), mark = b.querySelector('.goal-edit-mark'), x = b.querySelector('.goal-edit-close');
      const save = b.querySelector('.goal-edit-save');
      const br = b.getBoundingClientRect(), tr = b.querySelector('.goal-edit-text').getBoundingClientRect();
      const head = b.querySelector('.goal-edit-title');
      const hr = head ? head.getBoundingClientRect() : null, xr = x ? x.getBoundingClientRect() : null;
      const atX = xr ? document.elementFromPoint((xr.left + xr.right) / 2, (xr.top + xr.bottom) / 2) : null;
      return { title: (b.querySelector('.goal-edit-title') || {}).textContent || '', value: b.querySelector('.goal-edit-text').value,
        mark: !!mark && !!mark.querySelector('.codicon-target') && mark.getAttribute('aria-hidden') === 'true', close: x ? x.getAttribute('aria-label') : '',
        closeRight: xr ? Math.round(br.right - xr.right) : null, closeTop: xr ? Math.round(xr.top - br.top) : null,
        closeClear: !!xr && !!hr && (xr.left >= hr.right || xr.bottom <= hr.top || xr.top >= hr.bottom), closeOwn: !!atX && (atX === x || x.contains(atX)),
        page: innerWidth, left: Math.round(br.left), right: Math.round(br.right), textLeft: Math.round(tr.left - br.left), textRight: Math.round(br.right - tr.right),
        save: save ? { off: save.disabled, opacity: getComputedStyle(save).opacity } : null,
        buttons: [...b.querySelectorAll('.edit-actions button')].map((y) => y.textContent.trim()) };
    }), 10000) : null;
    check(!!dialog && dialog.title === 'Edit goal' && dialog.value === GOAL && dialog.buttons.join(', ') === 'Cancel, Save' && dialog.save && dialog.save.off,
      "the goal bar's Edit opens Edit goal with the goal's objective, Save waiting for other words", dialog);
    check(!!dialog && dialog.mark && dialog.close === 'Close' && dialog.closeRight !== null && dialog.closeRight >= 0 && dialog.closeTop >= 0 && dialog.closeClear && dialog.closeOwn
      && dialog.textLeft >= 2 && Math.abs(dialog.textLeft - dialog.textRight) <= 1,
      "the box has the goal's mark over its title, a close button inside its top right, clear of the title and with nothing over the button's middle, and a text box with as much room at either side", dialog);
    check(!!dialog && dialog.left >= 0 && dialog.right <= dialog.page && Math.abs(dialog.left - (dialog.page - dialog.right)) <= 1,
      'the box is centred on the page, none of it past a side', dialog);
    await page.mouse.move(2, 450);
    await shot('cxm6-edit-goal', { features: ['codex goal bar'], part: EDITOR,
      expect: 'Over the dimmed page a box with round corners: at its top left a small rounded square holding a target mark, at its top right a small close button (×), then "Edit goal" in larger bold words, a tall text box holding "Ship the parser fix with its tests", and Cancel and a dimmed Save at its bottom right.' });
    await chat.evaluate(() => { const x = document.querySelector('.goal-edit-cover .goal-edit-close'); if (x) x.click(); });
    const shut = await until(() => chat.evaluate(() => { const c = document.querySelector('.goal-edit-cover'); return c && c.hidden && document.activeElement === document.getElementById('input') ? true : null; }), 5000);
    check(!!shut, 'its close button closes it, as Cancel does, the focus back in the message box', shut);
    /* Paused, the goal offers Resume: Codex's play in a ring. */
    await chat.evaluate(() => { const b = document.querySelector('.goal-bar button[data-goal="pause"]'); if (b) b.click(); });
    const resumed = await until(() => chat.evaluate(() => {
      const b = document.querySelector('.goal-bar button[data-goal="resume"]');
      const s = b && !b.disabled && b.querySelector('svg');
      const others = [...document.querySelectorAll('.goal-bar .goal-buttons button:not([data-goal="resume"]) svg')].map((o) => Math.round(o.getBoundingClientRect().width));
      return s ? { svg: s.outerHTML, codicon: /\bcodicon\b/.test(b.className), box: [Math.round(s.getBoundingClientRect().width), Math.round(s.getBoundingClientRect().height)],
        others, label: document.querySelector('.goal-bar .goal-label').textContent } : null;
    }), 10000);
    const play = resumed && ICONS.against(resumed.svg, 'goalResume');
    check(!!play && play.same && !resumed.codicon && square(resumed.box) && resumed.others.length > 0 && resumed.others.every((w) => Math.abs(w - resumed.box[0]) <= 1) && resumed.label === 'Paused goal',
      "paused, the goal's row offers Resume, drawn as Codex's play in a ring, square and as large as the row's other icons", { label: resumed && resumed.label, box: resumed && resumed.box, others: resumed && resumed.others, play });
    await chat.evaluate(() => { const b = [...document.querySelectorAll('.goal-bar button')].find((x) => (x.title || x.getAttribute('aria-label')) === 'Clear goal'); if (b) b.click(); });
    const cleared = await until(() => chat.evaluate(() => { const g = document.querySelector('.goal-bar'); return !g || g.hidden ? true : null; }), 10000);
    check(!!cleared && requestsOf(log).some((q) => q.method === 'thread/goal/clear'), 'Clear on the bar clears the goal in Codex and the bar goes', { cleared: !!cleared });

    // 936. Copy as Markdown in the header's Copy menu. Every update from the extension carries its own head, so the
    // conversation's own title is MD_TITLE too (the stand-in's preview). The turn is given to the conversation's view in
    // the extension, as its engine would send it, once the page shows that title from the extension: the copy is made
    // there, from every turn of the conversation, as Codex's own page reads them all before it copies.
    const named = await until(() => chat.evaluate(headTitle).then((x) => (x === MD_TITLE ? true : null), () => null), 15000);
    if (!check(!!named, `the extension titles the conversation "${MD_TITLE}", the stand-in's preview`, await chat.evaluate(headTitle).catch(() => null))) return;
    const mdView = viewOf(MD_TURN, MD_TITLE);
    const mdId = await chat.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
    const given = await call(`${CHAT} let n = 0; for (const ev of arg.events) if (api.test.dispatchTo(arg.id, ev)) n++; return n;`, { id: mdId, events: mdView.events }).catch(() => 0);
    const drawnMd = await until(() => chat.evaluate((w) => (document.getElementById('log').textContent.includes(w) ? true : null), 'They pass now.'), 10000);
    if (!check(given === mdView.events.length && !!drawnMd, 'the conversation takes the turn to copy, and its page draws it', { given, events: mdView.events.length })) return;
    await clearClipboard(t);
    await chat.click('[data-act="actions"]');
    const copyRow = await until(() => chat.evaluate(() => { const b = [...document.querySelectorAll('.cx-pop .cx-pop-item')].find((x) => x.textContent.trim() === 'Copy'); return b ? true : null; }), 5000);
    if (copyRow) await chat.evaluate(() => { [...document.querySelectorAll('.cx-pop .cx-pop-item')].find((x) => x.textContent.trim() === 'Copy').click(); });
    const sub = await until(() => chat.evaluate(() => { const s = document.querySelector('.cx-pop.cx-sub'); return s ? [...s.querySelectorAll('.cx-pop-item')].map((b) => b.textContent.trim()) : null; }), 5000);
    check(!!sub && sub.includes('Copy as Markdown'), "the header's Chat actions has Copy, whose menu has Copy as Markdown", sub);
    await shot('cxm2-copy-as-markdown', { features: ['codex copy as markdown'], part: EDITOR,
      expect: 'A Codex conversation titled "Tests #1 fix": "Fix the tests" as your message, then "Looking at them.", a row of the command npm test with its output "ok", and the reply "They pass now.". At the top right the Chat actions menu is open with Copy, and beside it Copy\'s own menu with "Copy deeplink", "Copy as Markdown" and "Copy working directory".' });
    await chat.evaluate(() => { const b = [...document.querySelectorAll('.cx-pop.cx-sub .cx-pop-item')].find((x) => x.textContent.trim() === 'Copy as Markdown'); if (b) b.click(); });
    const md = await until(async () => { const c = await clipboard(t); return c ? c : null; }, 8000);
    const mdHead = '# Tests \\#1 fix\n\n';
    const mdTail = MD_COPY.slice(mdHead.length);
    check(!!md && md.startsWith(mdHead) && md.endsWith(mdTail) && md.length > MD_COPY.length,
      "Copy as Markdown copies the whole conversation in Codex's own form: the title's # escaped first, the turns before too, and last this one: the message quoted, the work before the answer in a fold of its messages, the command without its shell in a fold of its own, one line break at the end", { got: md, want: `${mdHead}…${mdTail}` });

    /* A numbered list with a list inside an item: the item after the inner list is as far below that list's last line
       as any two items are apart. */
    const listTurn = [{ user: 'List the steps', said: [LIST_REPLY] }];
    if (check(!!(await draw(t, chat, viewOf(listTurn, 'Steps'), LIST_LAST)), 'the page draws the reply with a list inside a list', null)) {
      const rows = await chat.evaluate(() => {
        const r = [...document.querySelectorAll('#log .msg.reply')].pop();
        const ol = r && r.querySelector('.md > ol');
        if (!ol) return null;
        /* The first line of every item of both lists, in the order drawn. */
        return [...ol.querySelectorAll('li')].map((li) => {
          const text = [...li.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
          const range = document.createRange();
          if (text) range.selectNodeContents(text);
          const box = text ? range.getClientRects()[0] : null;
          return { words: text ? text.textContent.trim() : '', top: box ? Math.round(box.top * 10) / 10 : null, inner: li.parentElement !== ol };
        });
      });
      const steps = rows && rows.every((x) => x.top !== null) ? rows.slice(1).map((x, k) => Math.round((x.top - rows[k].top) * 10) / 10) : [];
      check(!!rows && rows.length === 5 && rows.map((x) => x.words).join('|') === `Read the rows.|Join each row with commas.|Quote fields that hold a comma.|Leave numbers as they are.|${LIST_LAST}`
        && steps.length === 4 && Math.max(...steps) - Math.min(...steps) <= 2,
      "a reply's numbered list keeps its items evenly apart around the list nested in it", { rows, steps });
    }

    // 976 and 977. A reply's line break and table; the Copy under it.
    const tableTurn = [{ user: 'Show the totals', said: [TABLE_REPLY] }];
    if (!check(!!(await draw(t, chat, viewOf(tableTurn, 'Totals'), 'February')), 'the page draws the reply with a table', null)) return;
    const reply = await chat.evaluate(() => {
      const r = [...document.querySelectorAll('#log .msg.reply')].pop();
      if (!r) return null;
      const p = r.querySelector('.md p');
      const scroll = r.querySelector('.md-table > .table-scroll');
      const copy = r.querySelector('button.reply-copy');
      return { lines: p ? p.innerText.split('\n') : [], br: !!(p && p.querySelector('br')), table: !!(scroll && scroll.querySelector('table')),
        role: scroll ? scroll.getAttribute('role') : '', name: scroll ? scroll.getAttribute('aria-label') : '',
        copyTable: !!r.querySelector('.table-copy') || [...r.querySelectorAll('button')].some((b) => /Copy table/.test(b.textContent + (b.title || '') + (b.getAttribute('aria-label') || ''))),
        tip: copy ? copy.title : '', label: copy ? copy.getAttribute('aria-label') : '',
        wide: (() => { const tb = scroll && scroll.querySelector('table'); const md = r.querySelector('.md'); if (!tb || !md) return null;
          const mcs = getComputedStyle(md);
          const rows = [...tb.rows];
          const columns = rows.length ? [...rows[0].cells].map((_, k) => rows.map((row) => row.cells[k]).filter(Boolean).map((c) => c.getBoundingClientRect().left)) : [];
          const th = tb.querySelector('th'), hs = th ? getComputedStyle(th) : null;
          return { columns: columns.map((l) => Math.round((Math.max(...l) - Math.min(...l)) * 10) / 10),
            cut: [...tb.querySelectorAll('th, td')].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent),
            head: hs ? { width: hs.borderBottomWidth, style: hs.borderBottomStyle, color: hs.borderBottomColor } : null,
            left: Math.round(tb.getBoundingClientRect().left), wordsLeft: Math.round(md.getBoundingClientRect().left + parseFloat(mcs.paddingLeft) + parseFloat(mcs.borderLeftWidth)) }; })() };
    });
    check(!!reply && !!reply.wide && reply.wide.columns.length === 2 && reply.wide.columns.every((d) => d <= 1) && !reply.wide.cut.length
      && !!reply.wide.head && parseFloat(reply.wide.head.width) > 0 && reply.wide.head.style !== 'none' && reply.wide.head.color !== 'rgba(0, 0, 0, 0)'
      && Math.abs(reply.wide.left - reply.wide.wordsLeft) <= 1,
      "its table's columns line up, no cell's words are cut short, a visible line runs under its head, and its left edge is where the reply's words start", reply && reply.wide);
    check(!!reply && reply.br && reply.lines.join('|') === 'Totals by month:|January is up, February is down.',
      "a reply's single line break is a line break on a Codex page", reply);
    check(!!reply && reply.table && reply.role === 'group' && reply.name === 'Table' && !reply.copyTable,
      'its table is in a scroll box of its own, a group named Table, with no Copy table', reply);
    check(!!reply && reply.tip === 'Copy response' && reply.label === 'Copy response to clipboard',
      'the Copy under the reply says Copy response, and Copy response to clipboard to a screen reader', reply);
    await page.mouse.move(2, 450);
    await shot('cxm3-reply-breaks-table', { given: true, features: ['codex reply breaks and tables'], part: EDITOR,
      expect: 'A Codex reply: "Totals by month:" and "January is up, February is down." on two lines of one paragraph, then a table with the columns Month and Total and the rows January 12 and February 9, as wide as the text of the reply, with no border, round corners or fill around it, a line under its head row and a fainter one between its rows; no "Copy table" button anywhere on or over the table. Under the reply its small Copy, Bookmark and More actions buttons. A green notice "Copied conversation as Markdown" from the copy before may still show at the top.' });
    await clearClipboard(t);
    const clicked = Date.now();
    await chat.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply button.reply-copy')].pop(); if (b) { b.dataset.cxmClicked = '1'; b.click(); } });
    const copied = await chat.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply button.reply-copy')].pop(); return b ? { check: !!b.querySelector('.codicon-check'), copy: !!b.querySelector('.codicon-copy'), tip: b.title, label: b.getAttribute('aria-label') } : null; });
    await shot('cxm4-reply-copied', { given: true, features: ['codex reply copy'], part: EDITOR, settle: 100,
      expect: 'The same reply right after its Copy was clicked: under it the first of the small buttons shows a check mark in place of the copy icon, with no words such as "Copied" beside it; the Bookmark and More actions buttons beside it are unchanged. A green notice "Copied conversation as Markdown" from the copy before may still show at the top.' });
    const got = await until(async () => { const c = await clipboard(t); return c ? c : null; }, 8000);
    check(!!copied && copied.check && !copied.copy && copied.tip === 'Copy response' && copied.label === 'Copy response to clipboard' && got === TABLE_REPLY,
      'clicked, it copies the reply as the agent wrote it and shows a check mark alone, its hover and name unchanged', { copied, got });
    const readCopy = () => chat.evaluate(() => {
      const b = [...document.querySelectorAll('#log .msg.reply button.reply-copy')].pop();
      return b ? { copy: !!b.querySelector('.codicon-copy'), check: !!b.querySelector('.codicon-check'), tip: b.title, same: b.dataset.cxmClicked === '1', seen: document.visibilityState } : null;
    });
    const back = await until(() => readCopy().then((x) => (x && x.copy ? { ...x, after: Date.now() - clicked } : null)), 10000, 200);
    check(!!back && back.tip === 'Copy response' && back.after >= 1900 && back.after <= 3500,
      'two seconds after the click it shows the copy icon again', back || { ...(await readCopy()), after: Date.now() - clicked });

    /* A table's fade follows the page's width, as Codex's panel measures its tables again when they change size: a
       table wider than a narrow page, drawn there, is faded at its right; the page made wide, it fits and the fade
       goes; narrow again, it is faded again. The chat is made narrow by giving its editor group a share of the editor
       area beside an empty one, and the layout is put back after. */
    const wideTurn = [{ user: 'Show the hosts', said: [WIDE_TABLE_REPLY] }];
    const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const narrowLayout = async (px) => {
      const left = await page.evaluate((w) => { const e = document.querySelector('#workbench\\.parts\\.editor'); const all = e ? e.getBoundingClientRect().width : 0;
        return all > 0 ? Math.min(0.85, Math.max(0.08, w / all)) : 0.25; }, px);
      await call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    };
    /* The page's frame once `ok` accepts its width, found again after the layout moved it. */
    const sized = async (ok) => until(async () => {
      const f = (await again()) || chat;
      const w = await f.evaluate(() => document.documentElement.clientWidth).catch(() => 0);
      return w > 0 && ok(w) ? f : null;
    }, 15000, 250);
    const readFade = (f) => f.evaluate(() => {
      const r = [...document.querySelectorAll('#log .msg.reply')].pop();
      const s = r && r.querySelector('.md-table > .table-scroll');
      return s ? { right: s.classList.contains('more-right'), left: s.classList.contains('more-left'), scrollWidth: s.scrollWidth, width: s.clientWidth,
        scrolled: s.scrollLeft, page: document.documentElement.clientWidth } : null;
    }).catch(() => null);
    const overflows = (x) => !!x && x.scrollWidth > x.width + 1;
    try {
      await narrowLayout(NARROW_PAGE);
      chat = (await sized((w) => w <= NARROW_PAGE + 60)) || chat;
      if (check(!!(await draw(t, chat, viewOf(wideTurn, 'Hosts'), WIDE_TABLE_LAST)), 'the page, made narrow, draws a reply with a wide table', await readFade(chat))) {
        const narrow = (await until(() => readFade(chat).then((x) => (overflows(x) && x.right ? x : null)), 5000, 200)) || await readFade(chat);
        check(overflows(narrow) && narrow.right && !narrow.left,
          'on a narrow page a table wider than the reply is faded at its right, where it has more to show', narrow);
        await single();
        chat = (await sized((w) => w >= WIDE_PAGE)) || chat;
        const wide = (await until(() => readFade(chat).then((x) => (x && !overflows(x) && !x.right ? x : null)), 5000, 200)) || await readFade(chat);
        check(!!wide && !overflows(wide) && !wide.right && !wide.left,
          "the page made wide, the whole table fits and its fade goes", wide);
        await narrowLayout(NARROW_PAGE);
        chat = (await sized((w) => w <= NARROW_PAGE + 60)) || chat;
        const again2 = (await until(() => readFade(chat).then((x) => (overflows(x) && x.right ? x : null)), 5000, 200)) || await readFade(chat);
        check(overflows(again2) && again2.right && !again2.left, 'made narrow again, the table is faded at its right', again2);
      }
    } finally {
      await single();
      chat = (await sized((w) => w >= WIDE_PAGE)) || chat;
    }
    await draw(t, chat, viewOf(tableTurn, 'Totals'), 'February');

    // 975. Messages that could not be read: a warning line at the top of the log.
    await post(chat, { type: 'historyFailed', failed: true });
    const readLine = () => chat.evaluate(() => {
      const l = document.getElementById('loadBar'), log = document.getElementById('log');
      if (!l) return null;
      const r = l.querySelector('.load-retry'), rs = r ? getComputedStyle(r) : null;
      const before = [];
      for (let n = log.firstElementChild; n && n !== l && before.length < 4; n = n.nextElementSibling) before.push({ tag: n.tagName, cls: String(n.className), id: n.id, shown: n.getClientRects().length > 0, text: n.textContent.slice(0, 40) });
      return { first: log.firstElementChild === l, before, shown: !l.hidden && l.getClientRects().length > 0, warning: !!l.querySelector('.codicon-warning'),
        lead: (l.querySelector('b.warning-head') || {}).textContent || '', text: l.textContent.replace(/\s+/g, ' ').trim(),
        retry: r ? { off: r.disabled, border: rs.borderTopStyle, fill: rs.backgroundColor } : null, role: l.getAttribute('role') };
    });
    const line = await until(() => readLine().then((x) => (x && x.shown ? x : null)), 5000);
    check(!!line && line.first && line.warning && line.lead && line.text === 'Couldn’t load this session’s earlier messages.Retry' && line.retry && !line.retry.off
      && line.retry.border === 'none' && /rgba\(0, 0, 0, 0\)|transparent/.test(line.retry.fill),
    "messages that could not be read are a warning line at the top of the log, its first words bold, with Retry as a link after them", line);
    await chat.evaluate(() => { document.getElementById('log').scrollTop = 0; });
    await page.mouse.move(2, 450);
    await shot('cxm7-history-failed', { given: true, features: ['codex history not read'], part: EDITOR,
      expect: 'At the very top of the log, before the message "Show the totals", one line: a warning sign in the warning colour, "Couldn’t load this session’s earlier messages" in bold and its full stop, and right after it "Retry" in the link colour with no button box around it. No banner or bar over the log says "Couldn\'t load messages". A green notice "Copied conversation as Markdown" from a copy before may still show at the top.' });
    await draw(t, chat, viewOf(tableTurn, 'Totals'), 'February');
    const redrawn = await readLine();
    check(!!redrawn && redrawn.first && redrawn.shown, 'the log drawn again keeps the line at its top', redrawn);
    await chat.evaluate(() => { document.getElementById('log').scrollTop = 0; });
    await page.mouse.move(2, 450);
    await shot('cxm7b-history-failed-redrawn', { given: true, features: ['codex history not read'], part: EDITOR,
      expect: 'The same conversation after its log was drawn again: the line with the warning sign, "Couldn’t load this session’s earlier messages." and "Retry" is still the very first row of the log, above the message "Show the totals" and its reply with the table, not under them.' });
    /* Retry has the extension read the conversation from the stand-in again (each way of reading it ends with a
       thread/read), draw it anew and take the line away. The line goes either hidden or, when the log is drawn anew
       after it was hidden, out of the log. What the page hears from the click on is kept for the record. */
    const reads = () => requestsOf(log).filter((q) => q.method === 'thread/read').length;
    const readsBefore = reads();
    await chat.evaluate(() => {
      const heard = window.cxmHeard = [];
      window.addEventListener('message', (e) => {
        const m = e.data || {};
        if (m.type === 'reset') heard.push('reset');
        else if (m.type === 'historyFailed') heard.push(m.failed !== true ? 'read' : m.busy === true ? 'busy' : 'failed');
      });
      const r = document.querySelector('#loadBar .load-retry');
      if (r) r.click();
    });
    const asked = await readLine();
    check(!!asked && (asked.retry.off || !asked.shown), 'Retry asks to read them again and waits', asked);
    const gone = await until(async () => {
      const x = await readLine();
      return (!x || !x.shown) && reads() > readsBefore ? { line: x || 'out of the log', reads: reads() - readsBefore } : null;
    }, 10000);
    check(!!gone, 'once they are read the line goes',
      gone || { line: await readLine(), reads: reads() - readsBefore, heard: await chat.evaluate(() => window.cxmHeard || null).catch(() => null) });
  }, MD_TITLE);
}

/* ---- cx-messages-edit ---- */

const CHANGED_PLAN = 'PLEASE IMPLEMENT THIS PLAN:\n1. Fix the parser\n2. Run the tests';
const USER_CODE = 'head -5 expenses/rules.py';

/* Each message of yours on the page: its words, whether it carries out a changed plan, and whether it offers Edit. */
function readUsers() {
  return [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].map((m) => {
    const b = m.querySelector('button.edit-msg');
    return { text: (m.querySelector('.bubble') || {}).textContent || '', implement: m.classList.contains('cx-implement'),
      edit: !!b && !b.hidden && getComputedStyle(b).display !== 'none', status: document.body.dataset.status };
  });
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder } */
async function editStep(t) {
  const { check, until } = t;
  const shot = picture(t);
  await onCodexPage(t, 'Edit message', async ({ chat }) => {
    const hoverLast = async () => {
      const box = (await chat.$$('#log .msg.user:not(.queued-msg) .user-box')).pop();
      if (box) await box.hover().catch(() => {});
    };

    // 966 and 967. Only the latest message offers Edit message, "Please implement the plan." included.
    const three = [{ user: 'Plan the parser fix.', said: ['Here is the plan.'] }, { user: CHANGED_PLAN, said: ['Done with the plan.'] },
      { user: 'Please implement the plan.', said: ['Implemented.'] }];
    if (!check(!!(await draw(t, chat, viewOf(three, 'Parser fix'), 'Implemented.')), 'the page draws three turns', null)) return;
    const a = await until(() => chat.evaluate(readUsers).then((u) => (u.length === 3 && u[0].status === 'idle' ? u : null)), 8000);
    check(!!a && a.map((u) => u.text).join(' | ') === 'Plan the parser fix. | Yes, implement this plan | Please implement the plan.'
      && a.map((u) => u.implement).join() === 'false,true,false',
    'a message that carries out a changed plan is drawn "Yes, implement this plan", and "Please implement the plan." as it was sent', a);
    check(!!a && a.map((u) => u.edit).join() === 'false,false,true', 'only the latest message offers Edit message, "Please implement the plan." too', a);
    await hoverLast();
    await shot('cxm8-edit-latest', { given: true, features: ['codex edit latest message', 'codex implement plan message'], part: EDITOR,
      expect: 'A Codex conversation of three turns: your "Plan the parser fix.", then your "Yes, implement this plan" (not the plan\'s words in capitals), then your "Please implement the plan." under the pointer, each with its reply. Under the right end of the last message\'s box, the one under the pointer, a small row of buttons over none of its words: copy, a pencil (Edit message), "Fork from here" and "Rewind to here".' });
    await chat.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.user button.edit-msg')].pop(); if (b) b.click(); });
    const box = await until(() => chat.evaluate(() => { const a2 = document.querySelector('#log .edit-box .edit-text'); return a2 ? a2.value : null; }), 5000);
    check(box === 'Please implement the plan.', 'Edit message on it opens the box with its words', box);
    /* With the pointer over the open box, the message shows only the box's Cancel and Send, as Codex's panel does:
       none of the buttons shown on pointing at it, and their row takes no room. */
    const ownButtons = () => chat.evaluate(() => {
      const m = [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].pop();
      if (!m) return null;
      const row = m.querySelector(':scope > .user-actions');
      const shown = (e) => !e.hidden && getComputedStyle(e).visibility === 'visible' && e.getClientRects().length > 0;
      const editBox = m.querySelector(':scope > .edit-box');
      const warn = editBox && editBox.querySelector('.edit-warn');
      const box = (e) => (e ? e.getBoundingClientRect() : null);
      const [w, c, s] = [box(warn), box(editBox && editBox.querySelector('.edit-cancel')), box(editBox && editBox.querySelector('.edit-send'))];
      return { hovered: m.matches(':hover'), editing: !!editBox, row: !!row && row.getClientRects().length > 0, rowHeight: row ? row.getBoundingClientRect().height : -1,
        buttons: row ? [...row.querySelectorAll('button')].filter(shown).map((b) => b.getAttribute('aria-label') || b.title || b.className) : [],
        boxButtons: editBox ? [...editBox.querySelectorAll('button')].filter(shown).map((b) => b.textContent.trim() || b.getAttribute('aria-label') || '') : [],
        warn: warn && shown(warn) ? warn.textContent.replace(/\s+/g, ' ').trim() : '',
        info: (() => { const i = editBox && editBox.querySelector('.edit-info'); return i ? i.title : ''; })(),
        /* The warning ends before Cancel starts when they share a line, and lies wholly above the buttons when it
           has a line of its own: it never lies over them. */
        clear: !!(w && c && s) && (w.bottom <= c.top + 0.5 || w.right <= c.left + 0.5) && (w.bottom <= s.top + 0.5 || w.right <= s.left + 0.5) };
    });
    await chat.hover('#log .edit-box .edit-text').catch(() => {});
    const editing = await until(() => ownButtons().then((r) => (r && r.editing && r.hovered ? r : null)), 5000) || await ownButtons();
    check(!!editing && editing.editing && editing.hovered && !editing.row && editing.buttons.length === 0 && editing.boxButtons.join() === 'About workspace changes,Cancel,Send',
      'with Edit message\'s box open and the pointer over it, the message shows only the box\'s info button, Cancel and Send: no Copy message, Fork from here or Rewind to here, and their row takes no room', editing);
    check(!!editing && editing.warn === 'Sending this edit will replace the reply and remove later messages from this chat.' && editing.clear
      && editing.info === 'Codex will continue from here in the same workspace. Editing the chat won\u2019t undo file changes or the effects of commands that already ran.',
    'the box says, as Codex\'s own editor does, that sending the edit replaces the reply and removes later messages, clear of Cancel and Send, and its info button that the files stay as they are', editing);
    await shot('cxm8b-editing', { given: true, features: ['codex edit latest message'], part: EDITOR,
      expect: 'The same conversation, the last message "Please implement the plan." now a box being edited, the pointer over it: the box holds the words "Please implement the plan."; under them one row with, at its left in small grey type, "Sending this edit will replace the reply and remove later messages from this chat." and a small round info icon right after it, and Cancel and Send at its right, the words not under or over the buttons; no other button anywhere in or around the box (no copy icon, no "Fork from here", no "Rewind to here"). Under the box, its reply "Implemented.".' });
    /* The info button shows its words under the buttons on a click, as Codex opens its tooltip, and hides them on a
       second one. */
    const moreShown = () => chat.evaluate(() => { const x = document.querySelector('#log .edit-box .edit-more'); return !!x && !x.hidden && x.getClientRects().length > 0 ? x.textContent : ''; });
    await chat.evaluate(() => { const i = document.querySelector('#log .edit-box .edit-info'); if (i) i.click(); });
    const opened = await until(() => moreShown().then((x) => x || null), 3000);
    await chat.evaluate(() => { const i = document.querySelector('#log .edit-box .edit-info'); if (i) i.click(); });
    const closed = await until(() => moreShown().then((x) => (x ? null : true)), 3000);
    check(opened === 'Codex will continue from here in the same workspace. Editing the chat won\u2019t undo file changes or the effects of commands that already ran.' && !!closed,
      'a click on the info button shows that the edit undoes no file change, and a second click hides it', { opened, closed });
    await chat.evaluate(() => { const c = document.querySelector('#log .edit-box .edit-cancel'); if (c) c.click(); });
    /* Cancelled, the message's buttons are shown on pointing at it again. */
    await t.page.mouse.move(2, 450).catch(() => {});
    await hoverLast();
    const back = await until(() => ownButtons().then((r) => (r && !r.editing && r.hovered && r.buttons.includes('Copy message') && r.buttons.includes('Edit message') ? r : null)), 5000)
      || await ownButtons();
    check(!!back && !back.editing && back.row && back.buttons.includes('Copy message') && back.buttons.includes('Edit message'),
      'once the box is cancelled, pointing at the message shows its buttons again, Copy message and Edit message among them', back);

    // The latest one carries out a changed plan: none offers Edit.
    const changed = [{ user: 'Please implement the plan.', said: ['Implemented.'] }, { user: CHANGED_PLAN, said: ['Done with the changed plan.'] }];
    if (!check(!!(await draw(t, chat, viewOf(changed, 'Parser fix'), 'Done with the changed plan.')), 'the page draws two turns', null)) return;
    const b = await until(() => chat.evaluate(readUsers).then((u) => (u.length === 2 && u[1].implement ? u : null)), 8000);
    check(!!b && b[1].text === 'Yes, implement this plan' && b.map((u) => u.edit).join() === 'false,false',
      'with the latest message carrying out a changed plan, it is drawn "Yes, implement this plan" and no message offers Edit message', b);
    await hoverLast();
    await shot('cxm9-implement-changed-plan', { given: true, features: ['codex implement plan message'], part: EDITOR,
      expect: 'Two turns: your "Please implement the plan." with its reply "Implemented.", then your "Yes, implement this plan" under the pointer with its reply "Done with the changed plan.". The message under the pointer may show a small row of buttons under the right end of its box, but no pencil (Edit message) among them; no words "PLEASE IMPLEMENT THIS PLAN" show anywhere.' });

    // During a turn none does.
    const running = [...three.slice(0, 2), { user: 'Please implement the plan.', said: ['Working on it.'], open: true }];
    await draw(t, chat, viewOf(running, 'Parser fix'), 'Working on it.');
    const c = await until(() => chat.evaluate(readUsers).then((u) => (u.length === 3 && u[0].status !== 'idle' ? u : null)), 8000);
    check(!!c && c.every((u) => !u.edit), 'while a turn runs no message offers Edit message', c);
    await draw(t, chat, viewOf(three, 'Parser fix'), 'Implemented.');

    // Code in your message's words, in the colour of the words, as Codex's own page draws it.
    const coded = [{ user: `Run \`${USER_CODE}\` and say what it shows.`, said: ['It shows the first five rules.'] }];
    if (!check(!!(await draw(t, chat, viewOf(coded, 'Rules'), 'It shows the first five rules.')), 'the page draws a message with code in its words', null)) return;
    const ink = await chat.evaluate(() => {
      const m = [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].pop();
      const b = m ? m.querySelector('.bubble') : null;
      const code = b ? b.querySelector('code') : null;
      return { code: code ? code.textContent : '', colour: code ? getComputedStyle(code).color : '', words: b ? getComputedStyle(b).color : '' };
    });
    check(ink.code === USER_CODE && !!ink.words && ink.colour === ink.words,
      "code in your message is in the colour of the message's words, as Codex's own page draws it, and not VS Code's colour for code", ink);
    await shot('cxm15-user-code-ink', { given: true, features: ['codex user code ink'], part: EDITOR,
      expect: `Your message "Run ${USER_CODE} and say what it shows." with "${USER_CODE}" in the editor's font on a faint box, its letters the same colour as the words round it, not a greyer one. Under it the reply "It shows the first five rules."` });

    // A long paste sent with a message, as Codex's page draws a pasted file on a message of a conversation on this
    // computer: a file sent with it, named by the paste's first words; the message also carries an ordinary file, and
    // the two chips look alike.
    const pasteAt = path.join(t.folder || os.tmpdir(), 'attachments', '0b6f3c1e-5d2a-4c8e-9f10-2a3b4c5d6e7f', 'Pasted text.txt');
    const sentPaste = [{ user: 'Sum these up.', said: ['The total is 21.'],
      attachments: [{ kind: 'file', name: 'budgets.py', path: path.join(t.folder || os.tmpdir(), 'expenses', 'budgets.py') },
        { kind: 'paste', name: 'row 1: January 12 row 2: February 9', path: pasteAt }] }];
    if (!check(!!(await draw(t, chat, viewOf(sentPaste, 'Totals'), 'The total is 21.')), 'the page draws a message sent with a file and a long paste', null)) return;
    const chips = await until(() => chat.evaluate(() => {
      const m = [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].pop();
      const cards = m ? [...m.querySelectorAll('.user-att .att-card')] : [];
      if (cards.length !== 2) return null;
      return cards.map((c) => {
        const s = getComputedStyle(c), r = c.getBoundingClientRect(), i = c.querySelector('.codicon');
        return { cls: c.className, name: c.textContent.trim(), path: c.dataset.path || '', icon: i ? i.className : '', sub: !!c.querySelector('.cx-paste-sub, .cx-paste-words'),
          look: [Math.round(r.height), s.paddingLeft, s.paddingRight, s.backgroundColor, s.borderTopLeftRadius, s.fontSize, s.borderTopWidth].join(' ') };
      });
    }), 8000);
    const [fileChip, pasteChip] = chips || [];
    check(!!pasteChip && pasteChip.cls.split(' ').includes('att-file') && pasteChip.cls.split(' ').includes('cx-sent-paste') && pasteChip.name === 'row 1: January 12 row 2: February 9'
      && !pasteChip.sub && pasteChip.path === pasteAt && /codicon-file\b/.test(pasteChip.icon),
    "a long paste sent with the message is a file's chip named by the paste's first words, with no Pasted text card, and the chip opens the pasted file", chips);
    check(!!fileChip && !!pasteChip && fileChip.look === pasteChip.look && fileChip.icon === pasteChip.icon,
      'its chip looks like the chip of the file beside it, as Codex\'s page draws a pasted file like any other file sent with the message', chips);
  });
}

/* ---- cx-messages-review ---- */

/* A reply that leaves two review comments, on lines of their own, as Codex's review writes them. */
const reviewReply = (file) => [
  'I found two problems in the change.',
  '',
  `::code-comment{title="[P1] The total leaves out refunds" body="The refunds are never taken off, so the total is too high whenever a row is a refund." file="${file}" start=2 end=2 priority=1}`,
  `::code-comment{title="[P2] Months come out of order" body="A set has no order; sort the months before they are listed." file="${file}" start=6 priority=2}`,
].join('\n');

/* t: { page, call, check, shot, until, sleep, frameWith, folder } */
async function reviewStep(t) {
  const { page, check, until, sleep } = t;
  const shot = picture(t);
  await onCodexPage(t, 'code review', async ({ chat }) => {
    // 955. /review's menu.
    const rows = await slashMenu(t, chat, '/rev');
    /* Codex's page names /review Code review. */
    const review = (rows || []).find((r) => r.item && r.name === 'Code review');
    check(!!review, 'in a git repository the / menu lists Code review, its /review', rows);
    if (review) await chat.click(`#menu .menu-item[data-index="${review.index}"]`);
    const none = await until(() => chat.evaluate(readMenu).then((r) => (r && r.length && !r.some((x) => /Loading branches/.test(x.text)) ? r : null)), 8000);
    check(!!none && none.map((r) => r.text).join(' | ') === 'Review uncommitted changes' && !none.some((r) => r.icon),
      "with no branch to compare with, /review's menu is Review uncommitted changes alone, with no heading and no icon", none);
    await shot('cxm10-review-menu', { features: ['codex review menu'], part: EDITOR,
      expect: 'The message box holds "/review " and over it a small list with one row, "Review uncommitted changes", in plain words with no icon before it; there is no heading "Review against a base branch" and no other row.' });
    await post(chat, { type: 'reviewBranches', seq: 1, branches: [], error: true });
    const failed = await until(() => chat.evaluate(readMenu).then((r) => (r && r.some((x) => /Unable to load branches/.test(x.text)) ? r : null)), 5000);
    check(!!failed && failed.map((r) => r.text).join(' | ') === 'Review uncommitted changes | Review against a base branch | Unable to load branches | Retry',
      'branches that could not be read are Unable to load branches with Retry under Review against a base branch', failed);
    await post(chat, { type: 'reviewBranches', seq: 1, branches: ['origin/main', 'feature/parser'] });
    const listed = await until(() => chat.evaluate(readMenu).then((r) => (r && r.some((x) => x.text === 'feature/parser') ? r : null)), 5000);
    check(!!listed && listed.map((r) => r.text).join(' | ') === 'Review uncommitted changes | Review against a base branch | origin/main | feature/parser'
      && listed.filter((r) => r.item).every((r) => !r.icon) && listed[1].label,
    'branches to compare with come under the heading Review against a base branch, each row its words alone', listed);
    await shot('cxm11-review-branches', { features: ['codex review menu'], part: EDITOR,
      expect: 'The same list now with "Review uncommitted changes", then the small grey heading "Review against a base branch", then the rows "origin/main" and "feature/parser"; no row has an icon before its words.' });
    await page.keyboard.press('Escape');
    await chat.fill('#input', '');

    // 955. Review mode under the request, and a review comment's card.
    const file = t.folder ? path.join(t.folder, 'expenses', 'budgets.py') : '/w/expenses/budgets.py';
    const turns = [{ user: 'Review uncommitted changes', review: true, said: [reviewReply(file)] }];
    if (!check(!!(await draw(t, chat, viewOf(turns, 'Code review'), 'I found two problems')), 'the page draws a review and its comments', null)) return;
    const mark = await until(() => chat.evaluate(() => {
      const m = document.querySelector('#log .msg.user .review-mark');
      if (!m) return null;
      const box = m.closest('.msg').querySelector('.user-box');
      const range = document.createRange();
      range.selectNodeContents(m);
      const words = range.getBoundingClientRect(), b = box.getBoundingClientRect(), s = getComputedStyle(m);
      return { text: m.textContent, afterBox: m.previousElementSibling === box, inMeta: !!m.closest('.meta, .time'), below: words.top >= b.bottom - 1,
        rightGap: Math.round(b.right - words.right), align: s.textAlign, border: s.borderTopStyle, badge: !!document.querySelector('#log .wake-badge.review-badge') };
    }), 8000);
    check(!!mark && mark.text === 'Review mode' && mark.afterBox && !mark.inMeta && mark.below && Math.abs(mark.rightGap) <= 2 && mark.align === 'right' && mark.border === 'none' && !mark.badge,
      'a review request has Review mode under its message, at its right edge, in no box and not in the line of its time', mark);
    await chat.hover('#input');
    await shot('cxm12-review-mode', { given: true, features: ['codex review mode'], part: EDITOR,
      expect: 'Your message "Review uncommitted changes" with "Review mode" in small grey words on a line of its own under it, its right edge at the message\'s right edge, in no box and not beside the message\'s time. Under it the reply "I found two problems in the change." and a card "2 comments" with two rows, "P1 The total leaves out refunds expenses/budgets.py:2" and "P2 Months come out of order expenses/budgets.py:6"; no ::code-comment text shows anywhere.' });
    const comments = await chat.evaluate(() => [...document.querySelectorAll('#log .cx-comments .cx-comment')].map((b) => b.getAttribute('aria-label')));
    check(comments.length === 2 && /^View The total leaves out refunds in expenses\/budgets\.py:2$/.test(comments[0]),
      "the reply's two review comments are rows of a card of comments, each named for its title and where it is", comments);
    const row = await chat.$('#log .cx-comments .cx-comment');
    if (row) await row.hover();
    const tip = await until(() => chat.evaluate(() => {
      const h = document.querySelector('.cx-comment-hover');
      if (!h || h.hidden) return null;
      const r = document.querySelector('#log .cx-comments .cx-comment').getBoundingClientRect(), card = document.querySelector('#log .cx-comments').getBoundingClientRect();
      const hr = h.getBoundingClientRect(), head = h.querySelector('.cx-comment-hover-head');
      const refs = String(document.querySelector('#log .cx-comments .cx-comment').getAttribute('aria-describedby') || '').split(/\s+/);
      return { id: h.id, described: !!h.id && refs.includes(h.id),
        head: head ? [...head.children].map((c) => c.textContent.trim()).join(' ') : '', badge: (h.querySelector('.cx-comment-badge') || {}).textContent || '',
        line: head ? getComputedStyle(head).borderBottomStyle : '', title: (h.querySelector('.cx-comment-hover-title') || {}).textContent || '',
        body: (h.querySelector('.cx-comment-hover-body') || {}).textContent || '', onBody: h.parentElement === document.body,
        gap: Math.round(r.top - hr.bottom), insetLeft: Math.round(hr.left - card.left), insetRight: Math.round(card.right - hr.right) };
    }), 5000);
    check(!!tip && tip.badge === 'P1' && tip.head === 'P1 expenses/budgets.py:2' && tip.title === 'The total leaves out refunds' && /^The refunds are never taken off/.test(tip.body) && tip.onBody,
      "pointing at a comment's row shows its card: its priority and where it is, then its title and its words", tip);
    check(!!tip && tip.gap >= 0 && tip.insetLeft >= 0 && tip.insetRight >= 0 && Math.abs(tip.insetLeft - tip.insetRight) <= 1,
      'the card ends over the row, not on it, in the middle of the comments\' card and inside it', tip);
    check(!!tip && tip.described, 'while it shows, the row refers to the card with aria-describedby, as Codex\'s tooltip is referred to by its row', tip);
    await shot('cxm13-review-comment-card', { given: true, features: ['codex review comment card'], part: EDITOR,
      expect: 'The same review, the pointer on the comments\' first row "P1 The total leaves out refunds expenses/budgets.py:2", which is lit. Over it floats a card: "P1" in a small box and "expenses/budgets.py:2" on its first line, a line across under that, then "The total leaves out refunds" and under it "The refunds are never taken off, so the total is too high whenever a row is a refund.". The card is narrower than the comments\' card by the same width on both sides and ends a little above the row, which it does not cover; it may cover the comments\' heading and the Review mode line above.' });
    await chat.hover('#input');
    const away = await until(() => chat.evaluate(() => { const h = document.querySelector('.cx-comment-hover'); return !h || h.hidden ? true : null; }), 3000);
    check(!!away, 'the card goes when the pointer leaves the row', away);
    const unref = await chat.evaluate(() => document.querySelector('#log .cx-comments .cx-comment').getAttribute('aria-describedby'));
    check(!!tip && !!tip.id && !String(unref || '').split(/\s+/).includes(tip.id), 'and the row refers to it no more', { id: tip && tip.id, unref });
    /* The pointer going from the row straight out of the page: noted, not checked. */
    const again = await chat.$('#log .cx-comments .cx-comment');
    if (again) await again.hover();
    await page.mouse.move(2, 450);
    await sleep(800);
    const outside = await chat.evaluate(() => { const h = document.querySelector('.cx-comment-hover'); return !!h && !h.hidden; });
    console.log(`  note  with the pointer gone from a comment's row straight out of the page, its card is ${outside ? 'still shown' : 'gone'}`);
    if (outside) await chat.evaluate(() => document.dispatchEvent(new Event('scroll')));

    // 949. A plugin a message names.
    const plugin = [{ user: 'Use @Work plan to list what is left.', attachments: [{ kind: 'plugin', name: 'Work plan', path: 'plugin://work-plan@agent-tower' }],
      said: ['Two tasks are left.'] }];
    if (!check(!!(await draw(t, chat, viewOf(plugin, 'Plugins'), 'Two tasks are left.')), 'the page draws a message that names a plugin', null)) return;
    const named = await chat.evaluate(() => {
      const m = [...document.querySelectorAll('#log .msg.user')].pop();
      if (!m) return null;
      const p = m.querySelector('.cx-plugin-mention'), att = m.querySelector('.user-att');
      return { text: (m.querySelector('.bubble') || {}).textContent || '', mentions: m.querySelectorAll('.cx-plugin-mention').length,
        icon: !!p && !!p.querySelector('.codicon-extensions'), name: p ? (p.querySelector('.cx-plugin-name') || {}).textContent : '', role: p ? p.getAttribute('role') : '',
        tab: p ? p.tabIndex : null, link: p ? getComputedStyle(p.querySelector('.cx-plugin-name')).color : '', cards: att && !att.hidden ? att.children.length : 0 };
    });
    check(!!named && named.text === 'Use Work plan to list what is left.' && named.mentions === 1 && named.icon && named.name === 'Work plan' && named.role === 'link' && named.tab === 0 && named.cards === 0,
      'a plugin a message names is drawn in its words as the plugin, its mark and its name with no @, and no card for it', named);
    await page.mouse.move(2, 450);
    await shot('cxm14-plugin-mention', { given: true, features: ['codex plugin mention'], part: EDITOR,
      expect: 'Your message reads "Use", then a small extensions (four squares) mark and "Work plan" in the link colour, then "to list what is left."; no "@" before Work plan, and no file or plugin card above or under the message. The reply "Two tasks are left." under it.' });
    await chat.evaluate(() => { const p = document.querySelector('#log .cx-plugin-mention'); if (p) p.click(); });
    const settings = await until(async () => {
      for (const f of page.frames()) {
        try {
          const s = await f.evaluate(() => { const b = document.querySelector('.nav-item[aria-current="page"]'); return b ? b.getAttribute('aria-label') : null; });
          if (s) return s;
        } catch (_) { /* not that frame */ }
      }
      return null;
    }, 15000);
    check(settings === 'Plugins', 'a click on it opens Codex Settings at its Plugins section', settings);
    if (settings) await t.call('const s = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label === "Codex Settings"); await vscode.window.tabGroups.close(s); return s.length;').catch(() => {});
  });
}

module.exports = { chatStep: ownTabsClosed(chatStep), editStep: ownTabsClosed(editStep), reviewStep: ownTabsClosed(reviewStep), viewOf, goalRowClear, goalLabelWhole, MD_COPY };
