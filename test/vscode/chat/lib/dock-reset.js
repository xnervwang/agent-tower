// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * dock-reset: what stands at the message box or right above it on a Claude Code and an OpenCode page, once the
 * extension sends the page its whole view again ('reset'), for test/vscode/chat/run.js. A made-up conversation of TURNS
 * turns, long enough that the log scrolls, is posted to a page about 300 pixels wide in a window SHORT pixels high, its
 * last turn waiting on a request: on a Claude Code page a question (which waits in the message box's place), a
 * command's approval, a change to a file, a plan and an MCP server's form; on an OpenCode page a command's approval and
 * a question. While it waits, the page shows that one card and no part of the rail (the strip of buttons left of the
 * scrollbar) over it. Then the page is sent a whole view again:
 *   - none: the same conversation, its last turn ended with no request;
 *   - settled: the same conversation, the request answered;
 *   - waiting: the same view again, the request still waiting;
 *   - other: another conversation, with no request;
 *   - other waiting: another conversation whose own request of the same kind waits;
 *   - opened: on a Claude Code page, the card folded and opened again with its fold button (in the message box's place,
 *     with the box taken out of the page), then none.
 * With no request waiting the page shows no request card, nothing is left above the message box (no question card, no
 * orange figure on a card), the message box is there with no words of a request on it, the page keeps no room for a
 * card, the rail shows at the scrollbar's left and is not kept off a card, and the status line under the log does not
 * say "Waiting for". With one waiting it shows that one card only, in the 'other waiting' case the other
 * conversation's. The page then reloads on a Claude Code conversation of the stand-in claude program whose turn waits
 * on a command's approval and then on a question (helper/stand-in-turns/claude-wait-dot.js): after each reload the one
 * request that waits shows once, and once both are answered nothing is left. The layout, the window's size, the zoom
 * level and the conversation navigation setting are put back as they were.
 */
const vm = require('../../../../chat/src/ui/view-model.js');
const common = require('./t3-replies-common');
const { helpers } = require('./window');
const { roomFor } = require('./claude-two-sides');
const SP = require('./screen-px');
const { WAIT } = require('../helper/stand-in-turns/claude-wait-dot');

const TURNS = 40;
const SHORT = 560;
const WIDE = 300;
const FIT = 24;
const PLAN = (w) => `## Plan\n\n1. Split the ${w} reader from its checker.\n2. Stream files over 5 MB.\n3. Update the docs.`;
const CLAUDE_KINDS = ['question', 'command', 'edit', 'plan', 'mcp'];
const OPENCODE_KINDS = ['command', 'question'];
const CASES = ['none', 'settled', 'waiting', 'other', 'other waiting'];
/* The kinds whose card folds and opens in the message box's place on a Claude Code page. */
const OPENS = ['question', 'command', 'plan'];

/* The words of conversation `conv` ('a' or 'b'), each request naming it, so that a card shows whose it is. */
const WORDS = { a: 'alpha', b: 'bravo' };

/* The events that leave a request of `kind` waiting in conversation `conv` on an `engine` page, timed by `at(s)` (s
   seconds into the last turn), and those that answer it. */
function requestOf(engine, conv, kind, at) {
  const w = WORDS[conv];
  const id = `${conv}-${kind}`;
  if (kind === 'question') {
    return {
      ask: [{ type: 'question', requestId: id, message: `Which ${w} tests should run first?`, at: at(1),
        schema: { type: 'object', properties: { first: { type: 'string', title: `Which ${w} tests should run first?`, enum: [`The ${w} parser tests`, `The ${w} checker tests`] } }, required: ['first'] } }],
      settle: [{ type: 'questionSettled', requestId: id, action: 'accept', answer: { first: `The ${w} parser tests` }, at: at(5) }],
    };
  }
  if (kind === 'command') {
    const bash = engine === 'claude' ? 'Bash' : 'bash';
    const command = `npm test -- ${w}`;
    return {
      ask: [{ type: 'toolCall', id: `${id}-call`, name: bash, input: { command, description: `Run the ${w} tests` }, at: at(1) },
        { type: 'permission', requestId: id, toolId: `${id}-call`, at: at(2), request: { kind: 'command', tool: bash, command, summary: `Run the ${w} tests` } }],
      settle: [{ type: 'permissionSettled', requestId: id, decision: 'deny', choice: 'decline', at: at(5) }],
    };
  }
  if (kind === 'edit') {
    const file = `src/${w}-limits.js`;
    return {
      ask: [{ type: 'toolCall', id: `${id}-call`, name: 'Edit', input: { file_path: file, old_string: 'const LIMIT = 10;', new_string: 'const LIMIT = 12;' }, at: at(1) },
        { type: 'permission', requestId: id, toolId: `${id}-call`, at: at(2),
          request: { kind: 'edit', tool: 'Edit', summary: `Edit ${file}`, path: file, diff: { path: file, before: 'const LIMIT = 10;\n', after: 'const LIMIT = 12;\n' } } }],
      settle: [{ type: 'permissionSettled', requestId: id, decision: 'deny', choice: 'decline', at: at(5) }],
    };
  }
  if (kind === 'plan') {
    return {
      ask: [{ type: 'permission', requestId: id, at: at(1), request: { kind: 'other', tool: 'ExitPlanMode', summary: `Accept the ${w} plan?`, plan: PLAN(w) } }],
      settle: [{ type: 'permissionSettled', requestId: id, decision: 'deny', choice: 'decline', at: at(5) }],
    };
  }
  return {
    ask: [{ type: 'dialog', requestId: id, kind: 'mcpForm', title: `MCP server “ledger” asks for your input`, serverName: 'ledger', message: `Which currency is the ${w} statement in?`,
      paragraphs: [`Which currency is the ${w} statement in?`], at: at(1),
      schema: { properties: { currency: { type: 'string', title: 'Currency', enum: ['EUR', 'USD'] } }, required: ['currency'] },
      choices: [{ id: 'accept', label: 'Submit' }, { id: 'decline', label: 'Decline', declines: true }] }],
    settle: [{ type: 'dialogSettled', requestId: id, choice: 'decline', at: at(5) }],
  };
}

/* The view of conversation `conv` on an `engine` page: TURNS turns of a message and a reply, then one whose request
   of `kind` waits (`state` 'waiting'), was answered ('settled'), or that asked nothing ('none'). `tag` is in its last
   message, so that the page shows it once it has drawn the view. */
function viewOf(engine, conv, kind, state, tag, now) {
  const at = (s) => now - 3600000 + s * 1000;
  const w = WORDS[conv];
  const events = [];
  for (let i = 0; i < TURNS; i++) {
    const t0 = i * 20;
    events.push({ type: 'userMessage', text: `Look at part ${i + 1} of the ${w} parser and say what it does.`, at: at(t0) },
      { type: 'turnStart', turnId: `${conv}-${i}`, at: at(t0) },
      { type: 'text', delta: `Part ${i + 1} reads one line of the ${w} file at a time.\n\nIt keeps the line's number for the errors it reports.`, at: at(t0 + 2) },
      { type: 'turnEnd', turnId: `${conv}-${i}`, reason: 'endTurn', at: at(t0 + 3) });
  }
  const t0 = TURNS * 20;
  const last = (s) => at(t0 + s);
  events.push({ type: 'userMessage', text: `Run the ${w} checks (${tag}).`, at: last(0) }, { type: 'turnStart', turnId: `${conv}-last`, at: last(0) });
  if (state !== 'none') {
    const r = requestOf(engine, conv, kind, last);
    events.push(...r.ask);
    if (state === 'settled') events.push(...r.settle);
  }
  if (state !== 'waiting') {
    events.push({ type: 'text', delta: `The ${w} checks are done.`, at: last(6) }, { type: 'turnEnd', turnId: `${conv}-last`, reason: 'endTurn', at: last(7) });
  }
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* In the page: the open request cards, what stands in the dock above the message box, the message box and the bar under
   the log, the rail, the status line under the log, and whether the log shows `tag`. */
function readDock(tag) {
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
  const r1 = (n) => Math.round(n * 10) / 10;
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r1(r.left), right: r1(r.right), top: r1(r.top), bottom: r1(r.bottom) }; };
  const meets = (a, b) => !!a && !!b && a.right > b.left + 0.5 && a.left < b.right - 0.5 && a.bottom > b.top + 0.5 && a.top < b.bottom - 0.5;
  const log = document.getElementById('log');
  const dock = document.getElementById('dock');
  const bottom = document.getElementById('bottom');
  const input = document.getElementById('input');
  const rail = document.getElementById('rail');
  const status = document.getElementById('status');
  const open = [...document.querySelectorAll('#dock > .question:not(.settled), #dock > .permission:not(.settled), #log > .question:not(.settled), #log > .permission:not(.settled)')]
    .filter(shown).map((c) => ({ in: c.parentElement.id, kind: c.classList.contains('question') ? 'question' : c.classList.contains('cl-dialog') ? 'dialog' : 'permission',
      state: c.getAttribute('data-card-state') || '', text: (c.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160), box: box(c) }));
  const railShown = !!rail && !rail.hidden && rail.getClientRects().length > 0 && getComputedStyle(rail).visibility !== 'hidden';
  const rb = railShown ? box(rail) : null;
  return {
    agent: document.body.dataset.agent || '',
    drawn: !!log && (log.textContent || '').includes(tag),
    scrolls: !!log && log.scrollHeight > log.clientHeight + 1,
    open,
    docked: dock ? [...dock.children].filter((c) => c.classList.contains('question') || c.classList.contains('permission')).length : 0,
    perch: [...document.querySelectorAll('.cc-perch')].filter((p) => shown(p) && !!p.querySelector('.cc-perch-stage') && p.querySelector('.cc-perch-stage').getBoundingClientRect().height > 0).length,
    composer: shown(document.getElementById('composer')),
    covered: !!bottom && bottom.hasAttribute('data-covered'),
    boxWords: input ? input.getAttribute('aria-description') || '' : '',
    underFold: !!input && input.hasAttribute('data-under-fold'),
    held: document.body.classList.contains('cc-ask-held'),
    holdsCard: !!bottom && bottom.classList.contains('cc-holds-card'),
    rail: { shown: railShown, by: !!rail && rail.classList.contains('rail-by'), askTop: rail ? rail.style.getPropertyValue('--rail-ask-top') : '', barBy: !!bottom && bottom.classList.contains('rail-by'),
      overCard: open.some((c) => meets(c.box, rb)) },
    status: status && !status.hidden ? (status.textContent || '').trim() : '',
  };
}

/* Whether reading `r` shows nothing of a request, as every case with none waiting must. */
function clear(r) {
  return !!r && !r.open.length && !r.docked && !r.perch && r.composer && !r.covered && !r.boxWords && !r.underFold && !r.held && !r.holdsCard
    && r.rail.shown && !r.rail.by && !r.rail.askTop && !r.rail.barBy && !/^Waiting for/.test(r.status);
}
/* What reading `r` still shows of a request, for a failed check's details. */
const leftOf = (r) => r && { open: r.open.map((c) => ({ in: c.in, kind: c.kind, state: c.state, text: c.text.slice(0, 60) })), docked: r.docked, perch: r.perch, composer: r.composer,
  covered: r.covered, boxWords: r.boxWords, underFold: r.underFold, held: r.held, holdsCard: r.holdsCard, rail: r.rail, status: r.status };

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { setting } = helpers(call);
  const update = (section, key, value) => call(`await vscode.workspace.getConfiguration(arg[0]).update(arg[1], arg[2] === null ? undefined : arg[2], vscode.ConfigurationTarget.Global);
    return true;`, [section, key, value === undefined ? null : value]);
  const zoomWas = await call('return vscode.workspace.getConfiguration("window").inspect("zoomLevel").globalValue;');
  const navWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("conversationNavigation").globalValue;');
  const layout = (share) => call(share ? 'await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;'
    : 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;', share || 0);
  /* Sizes the window to `h` page pixels high, or with h null back to its own size, keeping its width and scale
     (screen-px.js sizer: page.setViewportSize would set the scale to 1); first its own size and scale, which a step
     before this one may have left otherwise. */
  const size = await SP.sizer(page, check);
  await size.back();
  const heightTo = async (h) => {
    if (h === null) await size.back();
    else await size.to(null, h);
    await sleep(500);
  };
  let reopen = null;
  let short = false;
  let seq = 0;
  try {
    await setting('agentTower.chat.conversationNavigation', true);
    reopen = await roomFor(page, call);

    /* One page: `name` is its agent's name, `open` opens it and gives { id, f: its frame, close }, `kinds` are its
       requests. */
    const onePage = async (name, open, engine, kinds) => {
      const conv = await open();
      if (!check(!!conv && !!conv.f, `a new ${name} conversation opens in a tab`)) return;
      let f = conv.f;
      const again = async () => { f = await frameWith(page, '#input', 20000, conv.id) || f; return f; };
      const settled = async () => {
        await again();
        let last = 0;
        return await until(async () => { const v = await f.evaluate(() => document.documentElement.clientWidth).catch(() => 0); const same = v > 0 && v === last; last = v; return same ? v : null; }, 15000, 300) || last;
      };
      /* Narrows the page to about WIDE pixels by giving the conversation a share of the editor area. */
      const narrow = async () => {
        await layout(0);
        let vw = await settled();
        const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
        let part = WIDE / area;
        for (let i = 0; i < 5 && Math.abs(vw - WIDE) > FIT; i++) {
          await layout(Math.min(0.85, Math.max(0.08, part)));
          vw = await settled();
          part *= WIDE / vw;
        }
        return vw;
      };
      /* Posts the view `v` whole, as the extension does, waits for the page to draw it, and reads the page until `want`
         accepts the reading or a few seconds pass. */
      const post = async (v, tag, want) => {
        await again();
        await f.evaluate((x) => window.postMessage({ type: 'reset', ...x, now: Date.now() }, '*'), v);
        await until(async () => { const r = await f.evaluate(readDock, tag).catch(() => null); return r && r.drawn ? r : null; }, 15000, 150);
        await sleep(300);
        return await until(async () => { const r = await f.evaluate(readDock, tag).catch(() => null); return r && r.drawn && want(r) ? r : null; }, 4000, 200)
          || await f.evaluate(readDock, tag).catch(() => null);
      };
      try {
        await update('window', 'zoomLevel', 0);
        await heightTo(SHORT);
        short = true;
        const vw = await narrow();
        check(Math.abs(vw - WIDE) <= FIT, `${name}: the page is brought to about ${WIDE} pixels wide in a window ${SHORT} pixels high`, { want: WIDE, got: vw });
        /* First, the page with no request. */
        const tag0 = `dr-${++seq}`;
        const plain = await post(viewOf(engine, 'a', 'command', 'none', tag0, Date.now()), tag0, clear);
        check(clear(plain) && plain.scrolls, `${name}: with no request, the page shows its message box and its rail and no request card, and the log scrolls`, leftOf(plain));
        for (const kind of kinds) {
          const cases = name === 'Claude Code' && OPENS.includes(kind) ? [...CASES, 'opened'] : CASES;
          for (const c of cases) {
            const tag = `dr-${++seq}`;
            const waiting = await post(viewOf(engine, 'a', kind, 'waiting', tag, Date.now()), tag, (r) => r.open.length === 1);
            const mine = (r) => !!r && r.open.length === 1 && r.open[0].text.includes(WORDS.a);
            if (!check(mine(waiting) && !waiting.rail.overCard, `${name}, ${kind} (${c}): while the request waits, the page shows its one card with no part of the rail over it`, leftOf(waiting))) continue;
            if (c === 'opened') {
              /* The fold button folds the card, then opens it again in the message box's place. */
              const fold = kind === 'question' ? '#dock > .question:not(.settled) .q-card-fold' : '#log > .permission:not(.settled) .perm-fold';
              await f.click(fold, { timeout: 10000 });
              await until(async () => { const r = await f.evaluate(readDock, tag); return r.open.length === 1 && r.open[0].state === 'folded' ? r : null; }, 5000, 150);
              await f.click(fold, { timeout: 10000 });
              const opened = await until(async () => { const r = await f.evaluate(readDock, tag); return r.open.length === 1 && r.open[0].state === 'opened' && r.covered ? r : null; }, 5000, 150)
                || await f.evaluate(readDock, tag);
              check(!!opened && opened.open.length === 1 && opened.open[0].state === 'opened' && opened.covered && !opened.composer,
                `${name}, ${kind}: folded and opened again, the card takes the message box's place`, leftOf(opened));
            }
            const next = `dr-${++seq}`;
            const now = Date.now();
            if (c === 'none' || c === 'settled' || c === 'opened' || c === 'other') {
              const v = c === 'other' ? viewOf(engine, 'b', kind, 'none', next, now) : viewOf(engine, 'a', kind, c === 'settled' ? 'settled' : 'none', next, now);
              const r = await post(v, next, clear);
              const what = c === 'none' ? 'the same conversation with no request' : c === 'settled' ? 'the same conversation with the request answered'
                : c === 'opened' ? 'the same conversation with no request, after the card was opened in the message box\'s place' : 'another conversation with no request';
              check(clear(r), `${name}, ${kind}: sent ${what}, nothing of the request is left and the rail is back`, leftOf(r));
            } else {
              const other = c === 'other waiting';
              const v = viewOf(engine, other ? 'b' : 'a', kind, 'waiting', next, now);
              const theirs = (r) => !!r && r.open.length === 1 && r.open[0].text.includes(WORDS[other ? 'b' : 'a']) && r.docked === (kind === 'question' && name === 'Claude Code' ? 1 : 0);
              const r = await post(v, next, theirs);
              check(theirs(r) && r.held === (kind === 'question' && name === 'Claude Code') && r.perch <= 1 && !r.rail.overCard,
                `${name}, ${kind}: sent ${other ? 'another conversation whose own request waits, the page shows that one card only' : 'the same view again, the page shows that request\'s card'}, and no part of the rail over it`, leftOf(r));
              if (!other) check(!!r && r.open.length === 1 && r.open[0].state === waiting.open[0].state, `${name}, ${kind}: the request still waiting keeps its card's state`, { before: waiting.open[0].state, after: r && r.open.map((x) => x.state) });
            }
            if (kind === 'question' && c === 'none' && name === 'Claude Code') {
              await shot('dock-reset-claude-01-question-gone', { features: ['dock-reset'], part: common.EDITOR,
                expect: `A Claude Code conversation about ${WIDE} pixels wide in a short window, scrolled to its end: its last message "Run the alpha checks" and the reply "The alpha checks are done." right above the message box with nothing between, and the strip of five buttons at the right, left of the scrollbar. Not: a card asking "Which alpha tests should run first?" above the box, a small orange figure over the box, or no strip of buttons.` });
            }
          }
        }
      } finally {
        if (short) await heightTo(null).catch(() => {});
        short = false;
        await layout(0).catch(() => {});
        await update('window', 'zoomLevel', zoomWas).catch(() => {});
        await conv.close().catch(() => {});
      }
    };

    await onePage('Claude Code', async () => {
      const c = await common.open(t, 'dock-reset');
      return c && { id: c.id, f: c.f, close: c.close };
    }, 'claude', CLAUDE_KINDS);

    await onePage('OpenCode', async () => {
      await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
      const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
      await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      const id = await until(async () => (await activeId()) || null, 30000);
      if (!id) return null;
      const f = await frameWith(page, '#input', 30000, id);
      return f && { id, f, close: () => call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");') };
    }, 'opencode', OPENCODE_KINDS);

    /* Reloads the page while a request of the stand-in claude program waits, once for its command and once for its
       question: the waiting request shows a single time, and after both are answered nothing is left. */
    const c = await common.open(t, 'dock-reset-reload');
    if (c) {
      try {
        const read = () => c.f.evaluate(readDock, WAIT.command);
        const reload = async (mark) => {
          await c.f.evaluate((m) => { window.__dockResetMark = m; }, mark);
          await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
          return await until(async () => {
            const f = await c.again(5000);
            return f && !(await f.evaluate(() => !!window.__dockResetMark).catch(() => true)) ? f : null;
          }, 30000, 300);
        };
        await c.send('[turn:claude-wait-dot] Run it, then ask.');
        const asked = await until(async () => { const r = await read(); return r.open.length === 1 && r.open[0].text.includes(WAIT.command) ? r : null; }, 30000, 200);
        if (check(!!asked, 'Claude Code: the stand-in\'s command waits on its approval and its one card shows', asked || leftOf(await read()))) {
          const back = await reload('command');
          check(!!back, 'Claude Code: after the reload the conversation\'s page is back in its tab');
          const one = back && await until(async () => { const r = await read(); return r.open.length === 1 && r.open[0].text.includes(WAIT.command) ? r : null; }, 20000, 200);
          check(!!one && one.open.length === 1 && !one.docked && one.composer && !one.held, 'Claude Code: reloaded while the command waits, the page shows its one card and the message box, with nothing above the box', one || leftOf(await read()));
          await c.f.click('#log > .permission:not(.settled) button[data-decision="allowOnce"]', { timeout: 10000 });
          const q = await until(async () => { const r = await read(); return r.open.length === 1 && r.open[0].kind === 'question' && r.open[0].in === 'dock' ? r : null; }, 30000, 200);
          check(!!q, 'Claude Code: allowed, the call runs and the question waits right above the message box', q || leftOf(await read()));
          const back2 = await reload('question');
          check(!!back2, 'Claude Code: after the second reload the conversation\'s page is back in its tab');
          const one2 = back2 && await until(async () => { const r = await read(); return r.open.length === 1 && r.open[0].kind === 'question' ? r : null; }, 20000, 200);
          check(!!one2 && one2.open.length === 1 && one2.open[0].in === 'dock' && one2.docked === 1 && one2.held, 'Claude Code: reloaded while the question waits, the page shows that one card right above the message box', one2 || leftOf(await read()));
          await c.f.locator('.question.cc-ask:not(.settled) label.q-option', { hasText: WAIT.question.options[0].label }).first().click({ timeout: 10000 });
          const submit = c.f.locator('.question.cc-ask:not(.settled) button.q-submit').first();
          if (await submit.count()) await submit.click({ timeout: 5000 });
          const ended = await c.ended(WAIT.done);
          check(!!ended, `Claude Code: the turn ends with "${WAIT.done}" once both are answered`, ended || await c.state().catch(() => null));
          const done = await until(async () => { const r = await read(); return !r.open.length && !r.docked && !r.perch && !r.held && r.composer && !r.covered && !r.boxWords ? r : null; }, 5000, 200) || await read();
          check(!!done && !done.open.length && !done.docked && !done.perch && !done.held && done.composer && !done.covered && !done.boxWords,
            'Claude Code: with both answered after the reloads, the page shows no request card and the message box is back with nothing above it', leftOf(done));
          common.drewCleanly(check, ended, 'the page reloaded while its requests waited');
        }
      } finally {
        await c.close();
      }
    }
  } finally {
    if (short) await heightTo(null).catch(() => {});
    await size.close();
    await layout(0).catch(() => {});
    await update('window', 'zoomLevel', zoomWas).catch(() => {});
    await setting('agentTower.chat.conversationNavigation', navWas === undefined ? null : navWas).catch(() => {});
    if (reopen) await reopen().catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
  }
}

module.exports = { run, readDock, viewOf, clear, TURNS, SHORT };
