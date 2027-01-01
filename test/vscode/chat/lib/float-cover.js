// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * float-cover: what the buttons floating over the log stand over (media/chat.js paintToBottom, media/claude-card-gap.js,
 * media/rail-over.js), for test/vscode/chat/run.js, on a Claude Code page (the stand-in claude program), a Codex page
 * (the stand-in app-server) and an OpenCode page, each in an editor tab. Each page is sent made-up conversations of
 * TURNS turns, long enough that the log scrolls, as the extension sends them (chat/src/ui/view-model.js), the last row
 * of each one of LAST: a reply, Agent Tower's notice, a turn's error, and a request waiting for its answer (a command's
 * approval, a plan to accept, a question). On pages about 700 and 300 pixels wide:
 *   FC1 with the log at its end, and 30px short of it, the Jump to bottom button is hidden, whatever the last row is;
 *       100px short of it, the button shows;
 *   FC2 with a request waiting and the log scrolled to its middle, the request is held right above the message box (on a
 *       Codex page, which hides the box while a request waits, right above Work locally, the row left of the box's
 *       panel) and the button stands clear of it, over the request, as the Claude Code panel stands its button 8px over
 *       its stack;
 *   FC3 with the plan bar over the message box, and with Find in session open at the log's top, scrolled to the
 *       middle: the button and the rail meet neither.
 * First, on the page as it opens, in a window SHORT pixels high, where the log's part of the page is about a hundred
 * pixels:
 *   FC4 the button shows only where what it stands on starts 100px or more under the log's top, as the panel's button
 *       does, and never over the page's header: with a reply last, and with a request held over the box, which lifts
 *       the button by the request's height;
 *   FC5 with no request, the rail stands over neither the message box nor its buttons: it is hidden for want of room, or
 *       ends 4px short of the box. The page has shown no request yet then, so the rail is kept off the box from the first
 *       view the page draws, not only once a request has come and gone.
 * On the Codex page the request and the rail are its timeline's (media/codex-timeline.js). A Claude Code page's question
 * waits in the message box's place, so FC2 reads its approval and plan only. Where the button stands over a request
 * (FC2) is noted with the numbers it was read at.
 * The OpenCode page is pictured with its approval held and the log scrolled up. The layout, the window's size and the
 * rail's setting are put back as they were.
 */
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const { agentPages } = require('./tower-notice-look');
const SP = require('./screen-px');
const { helpers } = require('./window');
const { sideBarAwayFor } = require('./editor-room');

const EDITOR = '#workbench\\.parts\\.editor';
const TURNS = 30;
const WIDTHS = [700, 300];
const FIT = 24;
/* The window's height where the log's part of the page is about a hundred pixels, and the least room under the log's top
   the Claude Code panel shows its button over. */
const SHORT = 320;
const ROOM = 100;
const LAST = ['reply', 'tower', 'error', 'approval', 'plan', 'question'];
const ASKS = ['approval', 'plan', 'question'];
const BG = 'Agent Tower notice, not a message from the user: News of `claude --bg` sessions this conversation started.\n'
  + '- "Nightly soak" (a1b2c3d4) finished at 2026-12-14 20:00 UTC. Its result: All 40 runs passed; the slowest took 12 minutes.\n'
  + '- "Deploy check" (e5f6a7b8) is waiting for an answer: a permission for Bash';
const PLAN = '## Plan\n\n1. Split the parser into a reader and a checker.\n2. Stream files over 5 MB.\n3. Update the docs.';
const PLAN_BAR = Object.freeze({
  total: 3, done: 1, questions: 0, counts: { doing: 1, todo: 1, done: 1 }, current: { number: '2', title: 'Split the parser' },
  open: [{ number: '2', title: 'Split the parser', state: 'doing', depth: 1 }, { number: '3', title: 'Update the docs', state: 'todo', depth: 1 }],
});

/* The view of a conversation of `engine` whose last row is of kind `last` (one of LAST). */
function viewOf(engine, last, now) {
  const at = (s) => now - 3600000 + s * 1000;
  const ev = [];
  for (let i = 0; i < TURNS; i++) {
    const t0 = i * 20;
    ev.push({ type: 'userMessage', text: `Look at part ${i + 1} of the parser and say what it does.`, at: at(t0) },
      { type: 'turnStart', turnId: `fc-${i}`, at: at(t0) },
      { type: 'text', delta: `Part ${i + 1} reads one line of the file at a time.\n\nIt keeps the line's number for the errors it reports, and hands the line to the checker.`, at: at(t0 + 2) },
      { type: 'turnEnd', turnId: `fc-${i}`, reason: 'endTurn', at: at(t0 + 3) });
  }
  const t0 = TURNS * 20;
  const bash = engine === 'claude' ? 'Bash' : 'bash';
  const asked = (text) => [{ type: 'userMessage', text, at: at(t0) }, { type: 'turnStart', turnId: 'fc-last', at: at(t0) }];
  if (last === 'reply') {
    ev.push(...asked('Sum it up.'), { type: 'text', delta: 'The parser reads a line at a time and hands it to the checker.\n\nNothing in it needs to change.', at: at(t0 + 2) },
      { type: 'turnEnd', turnId: 'fc-last', reason: 'endTurn', at: at(t0 + 3) });
  } else if (last === 'tower') {
    ev.push({ type: 'userMessage', text: BG, synthetic: true, at: at(t0) }, { type: 'turnStart', turnId: 'fc-last', at: at(t0), unsolicited: true },
      { type: 'turnEnd', turnId: 'fc-last', reason: 'endTurn', at: at(t0 + 3) });
  } else if (last === 'error') {
    ev.push(...asked('Run it again.'), { type: 'turnEnd', turnId: 'fc-last', reason: 'error', error: { message: 'API Error: 500 Internal server error. The request could not be completed.' }, at: at(t0 + 3) });
  } else if (last === 'approval') {
    ev.push(...asked('Run the tests, then tell me what failed.'), { type: 'toolCall', id: 'fc-call', name: bash, input: { command: 'npm test', description: 'Run the tests' }, at: at(t0 + 1) },
      { type: 'permission', requestId: 'fc-req', toolId: 'fc-call', at: at(t0 + 2), request: { kind: 'command', tool: bash, command: 'npm test', summary: 'Run the tests' } });
  } else if (last === 'plan') {
    ev.push(...asked('Plan the split.'), { type: 'permission', requestId: 'fc-plan', at: at(t0 + 1), request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: PLAN } });
  } else {
    ev.push(...asked('Which first?'), { type: 'question', requestId: 'fc-ask', message: 'Which tests should run first?', at: at(t0 + 1),
      schema: { type: 'object', properties: { first: { type: 'string', title: 'Which tests should run first?', enum: ['The parser tests', 'The checker tests'] } }, required: ['first'] } });
  }
  return vm.toView(vm.reduceAll(ev, vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), now));
}

/* In the page: scrolls the log to `where` ('end', 'middle', or a number of pixels short of its end; null leaves it),
   waits a few frames, and reads the button, the rail, the waiting request, the bars over the box and the Find bar. */
async function readFloat(where) {
  const log = document.getElementById('log');
  if (!log) return null;
  const max = () => log.scrollHeight - log.clientHeight;
  if (where === 'end') log.scrollTop = log.scrollHeight;
  else if (where === 'middle') log.scrollTop = Math.round(max() / 2);
  else if (typeof where === 'number') log.scrollTop = Math.max(0, max() - where);
  for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(() => r()));
  await new Promise((r) => setTimeout(r, 60));
  const r1 = (n) => Math.round(n * 10) / 10;
  const R = (e) => { const b = e.getBoundingClientRect(); return { l: r1(b.left), r: r1(b.right), t: r1(b.top), b: r1(b.bottom) }; };
  const laid = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && e.getBoundingClientRect().height > 0;
  const drawn = (e) => { if (!laid(e)) return false; const cs = getComputedStyle(e); return cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05; };
  const jump = document.getElementById('toBottom');
  const rail = document.getElementById('rail');
  const box = document.getElementById('composer');
  const local = document.querySelector('#dock > .cx-where');
  const card = [...document.querySelectorAll('#log > .permission:not(.settled), #log > .question:not(.settled), #dock > .permission:not(.settled), #dock > .question:not(.settled)')]
    .filter(laid).pop() || null;
  const plan = document.querySelector('[data-agent-tower-plan-bar]');
  const find = document.getElementById('claudeFind');
  const page = document.getElementById('pageHead') || document.getElementById('cxHead');
  return {
    agent: document.body.dataset.agent || '', w: innerWidth, h: innerHeight, away: r1(log.scrollHeight - log.scrollTop - log.clientHeight),
    log: R(log), page: laid(page) ? R(page) : null,
    jump: drawn(jump) ? R(jump) : null,
    /* Where the top of what the button stands 8px over is, as the button's sheet places its foot over the page's foot,
       shown or not: the box's panel, or a request held over it. */
    stand: jump ? r1(innerHeight - parseFloat(getComputedStyle(jump).bottom) + 8) : null,
    rail: drawn(rail) && getComputedStyle(rail).pointerEvents !== 'none' ? R(rail) : null,
    railBy: !!rail && rail.classList.contains('rail-by'),
    box: laid(box) ? R(box) : null,
    where: laid(local) ? R(local) : null,
    card: card ? { ...R(card), in: card.parentElement.id } : null,
    plan: plan && plan.style.display !== 'none' && laid(plan) ? R(plan) : null,
    find: laid(find) ? R(find) : null,
  };
}

const meets = (a, b) => !!a && !!b && a.r > b.l + 0.5 && a.l < b.r - 0.5 && a.b > b.t + 0.5 && a.t < b.b - 0.5;

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { setting } = helpers(call);
  const navWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("conversationNavigation").globalValue;');
  const layout = (share) => call(share ? 'await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;'
    : 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;', share || 0);
  /* VS Code's own dialog that asks to trust the folder for Claude Code stands over the window: answered, it leaves the
     pages to the pointer and the pictures. */
  const trustDialog = async () => {
    const b = page.locator('.monaco-dialog-box button', { hasText: 'Trust folder' });
    if (await b.count().catch(() => 0)) await b.first().click().catch(() => {});
  };
  const size = await SP.sizer(page);
  await size.back();
  let short = false;
  try {
    await setting('agentTower.chat.conversationNavigation', true);
    for (const p of agentPages(t)) {
      await layout(0);
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `float cover: a new ${p.agent} conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      try {
        let f = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 30000, opened.id);
        if (!check(!!f, `float cover: the ${p.agent} page loads`)) continue;
        await sleep(1500);
        await trustDialog();
        const again = async () => { f = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id) || f; return f; };
        const settled = async () => {
          await again();
          let last = 0;
          return await until(async () => { const v = await f.evaluate(() => document.documentElement.clientWidth).catch(() => 0); const same = v > 0 && v === last; last = v; return same ? v : null; }, 15000, 300) || last;
        };
        const widthOf = async (want) => {
          await layout(0);
          let vw = await settled();
          if (!want || want >= vw - FIT) return vw;
          const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
          let share = want / area;
          for (let i = 0; i < 5 && Math.abs(vw - want) > FIT; i++) { await layout(Math.min(0.85, Math.max(0.08, share))); vw = await settled(); share *= want / vw; }
          return vw;
        };
        /* Posts the conversation whose last row is `last` and waits until the page has drawn it: that row's kind in the
           log or the message box's place, the log's height steady over two reads. */
        const post = async (last) => {
          const v = viewOf(p.engine, last, Date.now());
          await again();
          await f.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
          let high = 0;
          return until(async () => {
            const s = await f.evaluate((k) => {
              const log = document.getElementById('log');
              const sel = { reply: '#log > .msg.reply', tower: '#log details.tower-notice', error: '#log .notice.level-error',
                approval: '.permission:not(.settled)', plan: '.permission:not(.settled)', question: '.question:not(.settled)' }[k];
              return log && document.querySelector(sel) ? log.scrollHeight : 0;
            }, last).catch(() => 0);
            const same = s > 0 && s === high;
            high = s;
            return same || null;
          }, 10000, 250);
        };
        const read = (where) => f.evaluate(readFloat, where).catch(() => null);
        // FC4, FC5, on the page as it opened: it has shown no request yet.
        await widthOf(0);
        await size.to(null, SHORT);
        short = true;
        await sleep(800);
        for (const last of ['reply', 'approval']) {
          if (!check(!!(await post(last)), `${p.agent}, a window ${SHORT}px high, ${last} last: the page draws the conversation`)) continue;
          for (const where of ['middle', 100]) {
            const r = await read(where);
            if (!check(!!r && r.stand !== null && r.away >= 40, `${p.agent}, a window ${SHORT}px high, ${last} last: the page reads, the log away from its end`, r)) continue;
            const tag = `${p.agent}, the page ${r.h}px high, ${last} last, the log ${where === 'middle' ? 'in its middle' : '100px short of its end'}`;
            const room = r.stand - r.log.t;
            if (r.jump) check(room >= ROOM - 0.5 && r.jump.t >= r.log.t && (!r.page || r.jump.t >= r.page.b),
              `${tag}, FC4: the button shows only with ${ROOM}px under the log's top (here ${Math.round(room)}px), and not over the page's header`, { jump: r.jump, log: r.log, page: r.page, room });
            else check(room < ROOM, `${tag}, FC4: the button is hidden only where the room under the log's top is less than ${ROOM}px (here ${Math.round(room)}px)`, { room, away: r.away });
            if (last === 'reply') {
              check(!!r.box && (!r.rail || r.rail.b <= r.box.t - 4 + 0.5), `${tag}, FC5: the rail stands over neither the message box nor its buttons`, { rail: r.rail, railBy: r.railBy, box: r.box });
            }
          }
        }
        await size.back();
        short = false;
        await sleep(600);
        for (const want of WIDTHS) {
          const vw = await widthOf(want);
          if (!check(Math.abs(vw - want) <= FIT, `float cover, ${p.agent}: the page is brought to about ${want} pixels wide`, { want, got: vw })) continue;
          const at = `${p.agent}, ${vw}px wide`;
          for (const last of LAST) {
            if (!check(!!(await post(last)), `${at}, ${last} last: the page draws the conversation`)) continue;
            // FC1.
            for (const where of ['end', 30]) {
              const r = await read(where);
              check(!!r && r.away < 40 && !r.jump, `${at}, ${last} last, FC1: with the log ${where === 'end' ? 'at its end' : '30px short of its end'} the Jump to bottom button is hidden`,
                r && { away: r.away, jump: r.jump });
            }
            const up = await read(100);
            check(!!up && up.away >= 99 && !!up.jump, `${at}, ${last} last, FC1: 100px short of its end the button shows`, up && { away: up.away, jump: up.jump });
            // FC2.
            if (ASKS.includes(last) && !(p.engine === 'claude' && last === 'question')) {
              const r = await read('middle');
              /* A Codex page hides the message box while a request waits: the request is held over Work locally, which is
                 left of the box's panel. */
              const under = p.agent === 'Codex' ? r && !r.box && r.where : r && r.box;
              const held = !!r && !!r.card && !!under && r.card.b <= under.t + 0.5 && r.card.b >= under.t - 40;
              check(held, `${at}, ${last} waiting, the log scrolled to its middle: the request is held right above ${p.agent === 'Codex' ? 'Work locally, the message box hidden in its place' : 'the message box'}`,
                r && { card: r.card, box: r.box, where: r.where });
              check(!!r && !!r.jump && !meets(r.jump, r.card) && r.jump.b <= r.card.t - 4,
                `${at}, ${last} waiting, FC2: the button shows clear of the request held above the box, standing over it`, r && { jump: r.jump, card: r.card });
              if (r && r.jump && r.card) console.log(`  note  float cover, ${at}, ${last} waiting: the button ${r.jump.t}-${r.jump.b}, the request ${r.card.t}-${r.card.b} (in #${r.card.in}), the page ${r.h}px high`);
              if (p.engine === 'opencode' && last === 'approval' && want === 700) {
                await shot('float-cover-opencode-held-approval', { features: ['float-cover'], part: EDITOR, settle: 300,
                  expect: 'An OpenCode chat tab about 700 pixels wide, scrolled up from the end of a long run of "Look at part N of the parser" messages and their replies. Right above the message box the card asking "Allow this bash command?" for "npm test", with its four answers, held there as the log scrolls; the round Jump to bottom button with a down arrow stands over the middle of the card, a little above its top edge, over the rows of the log. Not: the round button on the card\'s frame or over its answers, or the card scrolled away.' });
              }
            }
          }
          // FC3.
          await post('reply');
          await again();
          await f.evaluate((s) => window.postMessage({ type: 'planBar', summary: s }, '*'), PLAN_BAR);
          const withPlan = await until(async () => { const x = await read('middle'); return x && x.plan ? x : null; }, 8000, 250) || await read('middle');
          if (check(!!withPlan && !!withPlan.plan, `${at}: the plan bar shows over the message box`, withPlan && { plan: withPlan.plan, box: withPlan.box })) {
            check(!!withPlan.jump && !meets(withPlan.jump, withPlan.plan), `${at}, FC3: the button stands clear of the plan bar`, { jump: withPlan.jump, plan: withPlan.plan });
            check(!meets(withPlan.rail, withPlan.plan), `${at}, FC3: the rail stands clear of the plan bar`, { rail: withPlan.rail, plan: withPlan.plan });
          }
          await f.evaluate(() => window.postMessage({ type: 'planBar', summary: null }, '*'));
          await f.focus('#input').catch(() => {});
          await f.press('#input', 'Control+f').catch(() => {});
          const withFind = await until(async () => { const x = await read('middle'); return x && x.find ? x : null; }, 5000, 250);
          if (withFind) {
            check(!meets(withFind.jump, withFind.find), `${at}, FC3: the button stands clear of Find in session`, { jump: withFind.jump, find: withFind.find });
            check(!meets(withFind.rail, withFind.find), `${at}, FC3: the rail stands clear of Find in session`, { rail: withFind.rail, find: withFind.find });
            await f.press('#claudeFind input', 'Escape').catch(() => {});
          } else console.log(`  note  ${at}: Find in session did not open on Ctrl+F`);
        }
      } finally {
        if (short) { await size.back().catch(() => {}); short = false; }
        await layout(0).catch(() => {});
        await opened.done().catch(() => {});
      }
    }
  } finally {
    await size.close().catch(() => {});
    await layout(0).catch(() => {});
    await setting('agentTower.chat.conversationNavigation', navWas).catch(() => {});
  }
}

module.exports = { run: sideBarAwayFor(run), viewOf, readFloat, LAST, ROOM, SHORT };
