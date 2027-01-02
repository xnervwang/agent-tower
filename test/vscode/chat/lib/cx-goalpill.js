// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map's pill of a Codex conversation whose goal is paused, then blocked, for test/vscode/chat/run.js, against
 * the stand-in app-server (test/fake-codex-app-server.js, with test/fake-codex/goals.js answering for goals) as the
 * first Codex channel. At each width of the page (262 to 786px) the row under the message box is laid out with its
 * pill: on pages 440 to 566 pixels wide every part is on one line where it fits once IDE context and the approval mode
 * show their icons alone, as the row gives up those words before it takes a line under it (media/codex-chrome.js
 * rowLayout), and where it does not, at widths the system's font decides, the row keeps +, /, the model's name, IDE
 * context, the approval mode and the send button, and a line under it holds the information, Focus view and sound
 * buttons at its left, the context ring after them and then the pill, no gap in the line's middle; 786 pixels wide
 * every part is on one line
 * with every word; on one line the pill is at the end of its left part, right before the information button, so that no
 * part moves aside as the pill comes and goes; in the narrow box (262 to 393) the model's name has a line of its own
 * over the buttons, and the pill goes at that line's right end where it has room left for it, on pages 346 and 393
 * pixels wide, so that the row keeps two lines as the official footer does there; on one 262 pixels wide, where the
 * context ring has gone up to that line too, the pill sits at the right end of a line of its own over the model's line,
 * the buttons' line staying at the box's foot (media/composer-fit.js, data-map-up). Where the pill ends a line, its
 * right edge is level with the send button's, and so is the ring's where the ring ends the line under a wider row.
 * Nothing runs past the row; no word in it is cut short: the model's name whole, and as in the official footer the
 * approval mode shows its icon alone up to 440 pixels and its words from 500, and IDE context its words from 393 and,
 * on narrower pages, its words only where the parts of the official footer's one line fit the row with them (so at 346
 * pixels by the font's widths), else its icon alone, except on a row on one line short of room for every word, where
 * each shows its words whole or its icon alone; the pill's dot is the map's idle grey; the context ring is followed by the share of the
 * context window in use that its name for a screen reader gives, whole, level with the ring and clear of it, or by
 * nothing while the name gives none. Then, the window itself as wide as each page, Work locally shows its icon alone
 * on a page 346 pixels wide and its words on pages 393 and 440 wide, as the official footer gives up its smallest
 * controls' words where it is no wider than 300px, 48px less than the page. Clear goal's fill under the pointer is
 * read (a visible fill other than the one at rest) before it
 * clears the goal; the channel setting goes back as it was, and the tab closes.
 *
 * The step starts with no editor left open by the steps before. Its page belongs to the conversation it opens: the step
 * finds it by that conversation's id, then by the id of the new conversation the goal starts in its place, whose log
 * holds only the goal. Its stand-in names the threads it starts with ids of its own (handle() at the end of this file):
 * each stand-in otherwise gives its first thread the same id, and a conversation another step's stand-in started under
 * it and left open would be taken for the one the goal starts.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const GOALS = path.join(ROOT, 'test', 'fake-codex', 'goals.js');
const EDITOR = '#workbench\\.parts\\.editor';
const QUIET = 'agentTower.notifications.waiting';
/* The goal set with /goal on the new conversation's page. */
const GOAL = 'Keep the monthly totals right';
const WIDTHS = [262, 346, 393, 440, 500, 541, 566, 786];
/* The layout the official footer uses at width `w`, with the pill (see the head of this file). */
const LAYOUT_AT = (w) => (w <= 393 ? 'narrow' : w <= 566 ? 'line' : 'row');
/* The layouts the row may take at width `w`: from 440 to 566 one line or the line under it, as the font gives room. */
const LAYOUTS_AT = (w) => (LAYOUT_AT(w) === 'line' ? ['line', 'row'] : [LAYOUT_AT(w)]);
/* The widest page: every word fits on its one line. */
const WIDEST = WIDTHS[WIDTHS.length - 1];
/* The narrow-box widths at which the model's line has room for the pill, so the official footer has two lines there;
   at 262 the ring is on that line too and leaves no room. */
const UP_AT = (w) => w >= 346 && w <= 393;

/* Sets the page to `w` pixels wide (0 for its own width) and waits until the row has been fitted again: codex-chrome.js
   and composer-fit.js fit it on the frame after the width changes. */
async function widen(w) {
  const html = document.documentElement;
  html.style.width = w ? `${w}px` : '';
  html.style.overflowX = w ? 'hidden' : '';
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return true;
}

/* Measures the row under the box: which layout it has (the narrow box's lines, a wider row with a line under it, or
   one line); its parts line by line from the top, each line left to right; whether anything runs past it; where the
   pill is and what it says; the text of the model's name, the approval mode and IDE context, and whether each is cut
   short; and the pill's dot. */
function measure(w) {
  const tools = document.getElementById('tools'), bg = document.getElementById('background');
  const sum = bg && bg.querySelector('summary');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden' && n.getBoundingClientRect().width > 0;
  const name = (e) => (e.classList.contains('model-pill') ? 'model' : e.classList.contains('send-group') ? 'send' : e.id || e.classList[0] || e.tagName);
  const boxes = [...tools.children].filter((e) => shown(e) && !e.classList.contains('spacer'))
    .map((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return { what: name(e), left: r.left - (parseFloat(c.marginLeft) || 0), right: r.right + (parseFloat(c.marginRight) || 0), mid: r.top + r.height / 2 }; });
  const lines = [];
  for (const b of [...boxes].sort((a, c) => a.mid - c.mid)) {
    const line = lines.find((l) => Math.abs(l.mid - b.mid) <= 6);
    if (line) line.parts.push(b); else lines.push({ mid: b.mid, parts: [b] });
  }
  lines.forEach((l) => l.parts.sort((a, c) => a.left - c.left));
  const cut = (n) => !!n && shown(n) && n.scrollWidth > n.clientWidth + 1;
  const words = (n) => (shown(n) ? n.textContent.trim() : '');
  const model = document.querySelector('#tools .model-pill #model');
  const mode = document.querySelector('#tools .cx-mode .cx-mode-words');
  const ide = document.querySelector('#tools #ideCtx > span:not(.codicon)');
  const tr = tools.getBoundingClientRect(), send = document.getElementById('send').getBoundingClientRect(), pr = bg.getBoundingClientRect();
  /* The map's idle grey, as the page resolves it. */
  const probe = document.createElement('span');
  probe.style.color = 'var(--vscode-descriptionForeground)';
  document.body.appendChild(probe);
  const grey = getComputedStyle(probe).color;
  probe.remove();
  return {
    w, px: 1 / window.devicePixelRatio, tools: Math.round(tools.clientWidth), layout: getComputedStyle(tools, '::before').content !== 'none' ? 'narrow' : tools.dataset.cxLine !== undefined ? 'line' : 'row',
    lines: lines.map((l) => l.parts.map((p) => p.what)),
    overflow: tools.scrollWidth > tools.clientWidth + 1, sendInside: send.left >= tr.left - 0.5 && send.right <= tr.right + 0.5,
    pillRight: Math.round((tr.right - pr.right) * 10) / 10, sendRight: Math.round((tr.right - send.right) * 10) / 10, pillInside: pr.left >= tr.left - 0.5 && pr.right <= tr.right + 0.5,
    ringRight: Math.round((tr.right - document.getElementById('ring').getBoundingClientRect().right) * 10) / 10,
    /* The space between each two parts of the last line, past the row's gap. */
    lastGaps: (() => { const l = lines[lines.length - 1]; const g = parseFloat(getComputedStyle(tools).columnGap) || 0;
      return l ? l.parts.slice(1).map((p, i) => Math.round((p.left - l.parts[i].right - g) * 10) / 10) : []; })(),
    pillCut: cut(sum), pillText: sum ? sum.textContent : '',
    model: { words: words(model), cut: cut(model) }, mode: { words: words(mode), cut: cut(mode) }, ide: { words: words(ide), cut: cut(ide) },
    /* What the official footer needs for its one line as the row now stands, against the row's room: the widths of the
       parts it holds there (attach, the approval mode, Plan or Goal, the model, IDE context, send or stop), the row's
       gap between each two, and 8px between its two groups. */
    ideRoom: (() => {
      const parts = ['#attach', '.cx-mode', '#planToggle', ':scope > .goal-chip', '.model-pill', '#ideCtx', '#send', '#stop']
        .map((q) => tools.querySelector(q)).filter((e) => shown(e)).map((e) => e.getBoundingClientRect().width);
      const st = getComputedStyle(tools);
      const room = tools.clientWidth - (parseFloat(st.paddingLeft) || 0) - (parseFloat(st.paddingRight) || 0);
      const need = parts.reduce((a, b) => a + b, 0) + (parseFloat(st.columnGap) || 0) * Math.max(0, parts.length - 1) + 8;
      return { need: Math.round(need * 10) / 10, room: Math.round(room * 10) / 10 };
    })(),
    dot: bg.dataset.dot, dotColour: sum ? getComputedStyle(sum, '::before').backgroundColor : '', grey,
    ring: (() => {
      const ring = document.getElementById('ring');
      const share = ring && ring.querySelector(':scope > .cx-ring-share');
      const mark = ring && ring.querySelector('svg');
      const said = /(\d+)% of the window/.exec(ring ? ring.getAttribute('aria-label') || '' : '');
      const sr = shown(share) ? share.getBoundingClientRect() : null, mr = shown(mark) ? mark.getBoundingClientRect() : null;
      return { said: said ? `${said[1]}%` : '', share: shown(share) ? share.textContent : '', cut: cut(share),
        /* The share after the ring's mark, not over it, and how far apart their middles are vertically. */
        after: !!sr && !!mr && sr.left >= mr.right - 0.5, off: sr && mr ? Math.round(Math.abs(sr.top + sr.height / 2 - (mr.top + mr.height / 2)) * 10) / 10 : null };
    })(),
  };
}

/* Reads the Work locally button and its text, which is empty where the button shows only its icon. */
function readWhere() {
  const b = document.querySelector('.cx-where-btn');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && n.getBoundingClientRect().width > 0;
  const words = b && b.querySelector(':scope > span:not(.codicon)');
  return { page: innerWidth, there: shown(b), words: shown(words) ? words.textContent.trim() : '', icon: !!b && shown(b.querySelector(':scope > .codicon')) };
}
/* Whether Work locally looks as the official footer has it on a page `w` pixels wide. The footer is 48px narrower than
   its page and drops the words of its smallest controls once it is 300px wide or less, so on a page of 348px or less
   the button shows only its icon, and on a wider page its words, "Work locally". */
const whereAsOfficial = (r, w) => !!r && r.there && r.icon && (w <= 348 ? r.words === '' : r.words === 'Work locally');

/* Whether the row `m` has the official footer's layout at its width, the pill included and inside the row. */
function placed(m) {
  if (!m || !LAYOUTS_AT(m.w).includes(m.layout)) return false;
  const last = m.lines[m.lines.length - 1] || [];
  const at = (what) => m.lines.findIndex((l) => l.includes(what));
  const atEnd = m.pillInside;
  if (m.layout === 'row') {
    const line = m.lines[0] || [];
    return m.lines.length === 1 && line.indexOf('background') >= 0 && line.indexOf('background') === line.indexOf('infoBtn') - 1;
  }
  if (m.layout === 'line') {
    const [row, under] = m.lines;
    return m.lines.length === 2 && ['attach', 'slashBtn', 'model', 'send'].every((x) => row.includes(x))
      && under.slice(-2).join(' ') === 'ring background' && under.slice(0, -2).every((x) => ['infoBtn', 'focusBtn', 'sound'].includes(x)) && atEnd;
  }
  /* In the narrow box the model's name is on a line over the buttons, and + and / are on the send button's line. Where
     the model's line has room, the pill is last on it and the row has two lines; otherwise the pill is alone on a line
     over the model's, and the send button's line is the last. */
  if (UP_AT(m.w)) {
    const top = m.lines[0] || [];
    return m.lines.length === 2 && top.includes('model') && top[top.length - 1] === 'background' && at('send') === 1 && at('attach') === 1 && atEnd;
  }
  const first = m.lines[0] || [];
  return first.length === 1 && first[0] === 'background' && at('model') > 0 && at('model') < at('send') && at('send') === at('attach')
    && last.includes('send') && atEnd;
}
/* In the narrow box the pill's right edge within 3px of the send button's: the pill's round end a couple of pixels in
   from the button's corner still reads as level. On the line under a wider row each part follows the one before it at
   the row's gap, within a pixel: no wide gap in that line's middle. */
const pillLevel = (m) => !!m && (m.layout === 'row' || (m.layout === 'line'
  ? (m.lastGaps || []).every((g) => Math.abs(g) <= Math.max(1, m.px || 1))
  : m.pillRight > 0 && Math.abs(m.pillRight - m.sendRight) <= Math.max(3, m.px || 1)));
/* The words of the row whole, as the official footer has them at that width. */
function wordsAsOfficial(m) {
  if (!m || m.model.cut || m.mode.cut || m.ide.cut || !m.model.words) return false;
  /* On one line short of room for every word, Codex's own buttons give theirs up whole, before the row takes a line
     under it. */
  if (m.layout === 'row' && m.w < WIDEST) return ['', 'Ask for approval'].includes(m.mode.words) && ['', 'IDE context'].includes(m.ide.words);
  const mode = m.w <= 440 ? m.mode.words === '' : m.w >= 500 ? m.mode.words === 'Ask for approval' : true;
  /* Below 393 pixels the official footer keeps IDE context's words where its one line has room for them, which turns on
     the font's widths: either is right there, and words only where they fit. */
  const ide = m.w >= 393 ? m.ide.words === 'IDE context'
    : m.ide.words === '' || (m.ide.words === 'IDE context' && !!m.ideRoom && m.ideRoom.need <= m.ideRoom.room + 0.5);
  return mode && ide;
}

/* Closes every editor earlier steps left open. A file left open with changes would have closeAllEditors ask whether to
   save it, in a dialog over the window that keeps every tab open: such a file is closed without its changes, after
   Escape, which picks Cancel, has closed any dialog an earlier step left open. Resolves to the files closed that way
   and the tabs still open, which should be none. */
async function closeLeft({ page, call, until }) {
  const box = page.locator('.monaco-dialog-box').first();
  if (await box.isVisible().catch(() => false)) {
    await page.keyboard.press('Escape').catch(() => {});
    await until(async () => ((await box.isVisible().catch(() => false)) ? null : true), 5000);
  }
  return call(`const docs = vscode.workspace.textDocuments.filter((d) => d.isDirty);
    for (const d of docs) { await vscode.window.showTextDocument(d, { preview: false }); await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor"); }
    await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle");
    return { reverted: docs.map((d) => d.uri.toString()), tabs: vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label) };`).catch((e) => ({ error: String(e) }));
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-goalpill-'));
  const log = path.join(dir, 'fake-codex.jsonl');
  const goals = path.join(dir, 'goals.json');
  await setting(QUIET, false).catch(() => {});
  /* The window's chat pages by the conversation each shows (chat/index.js api.test.chatPages). */
  const pages = async () => ((await ext('return api.test.chatPages();').catch(() => null)) || []);
  /* `tab`: the conversation the step opens, whose id names its tab to the end; `own`: the conversation its page shows,
     that one until its goal starts another in its place, which takes the page over under an id of its own. `had`: the
     pages there before it opened. */
  let tab = '', own = '', had = new Set();
  /* The page of conversation `own`, shown or not, once it has drawn its status; null until then. */
  const pageOf = async () => {
    for (const f of page.frames()) {
      try {
        if (own && await f.evaluate((id) => !!document.querySelector('body[data-agent="Codex"] #input') && document.body.dataset.conversation === id && !!document.body.dataset.status, own)) return f;
      } catch (_) { /* detached, or not ready */ }
    }
    return null;
  };
  /* Finds the page again: the goal's conversation reloads it as it takes it over. */
  const frame = () => until(pageOf, 30000);
  const said = (f) => f.evaluate(() => [...document.querySelectorAll('#log .msg.user')].map((n) => n.textContent.replace(/\s+/g, ' ').trim())).catch(() => null);
  let chat = null;
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'Goal pill stand-in', program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: [GOALS, __filename].join(path.delimiter), FAKE_CODEX_GOALS: goals } }]);
    await sleep(500);
    const left = await closeLeft(t);
    if (left.reverted && left.reverted.length) console.log(`  note  cx-goalpill: closed without their changes, as a step before left them open: ${left.reverted.join(', ')}`);
    check(!!left.tabs && left.tabs.length === 0, 'no editor from an earlier step is still open when the goal pill\'s conversation opens', left);
    had = new Set(await pages());
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    tab = (await until(async () => (await pages()).find((x) => !had.has(x)) || null, 30000)) || '';
    own = tab;
    chat = tab ? await frame() : null;
    if (!check(!!chat, 'a Codex page opens through the stand-in channel for the goal pill', { tab, pages: await pages() })) return;
    const before = await said(chat);
    check(Array.isArray(before) && before.length === 0, 'the page is the new conversation\'s own: its log has no message from an earlier step', before);
    /* Make the page at least as wide as the widest width measured, so that the rules keyed to the window's width (IDE
       context shows only its icon in a window of 302px or less) do not change what each width shows; a wide side bar
       left open is closed. */
    const widest = Math.max(...WIDTHS);
    if ((await chat.evaluate(() => innerWidth).catch(() => 0)) < widest) {
      await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
      chat = (await frame()) || chat;
    }
    const room = await until(() => chat.evaluate((n) => (innerWidth >= n ? innerWidth : null), widest).catch(() => null), 5000);
    if (!check(!!room, `the Codex page is at least ${widest} pixels wide`, await chat.evaluate(() => innerWidth).catch(() => 0))) return;
    await chat.fill('#input', `/goal ${GOAL}`);
    await chat.press('#input', 'Enter');
    await sleep(1500);
    const set = await until(async () => {
      /* The one page that came with the step's conversation, under the id of the conversation the goal started. */
      const now = (await pages()).filter((x) => !had.has(x));
      const next = now.filter((x) => x !== tab);
      if (next.length === 1) own = next[0]; else if (now.length === 1) own = now[0];
      const f = await pageOf();
      return f && (await f.evaluate(() => document.body.dataset.status === 'idle' && !!document.querySelector('.goal-bar:not([hidden])')).catch(() => false)) ? f : null;
    }, 40000);
    if (!check(!!set, 'the goal set with /goal is drawn over the message box', { tab, own, pages: await pages() })) return;
    chat = set;
    const only = (u) => Array.isArray(u) && u.length === 1 && u[0].includes(GOAL);
    const users = (await until(async () => { const u = await said(chat); return only(u) ? u : null; }, 5000)) || await said(chat);
    check(own !== tab && only(users), 'the goal started a conversation of its own in the new one\'s place, whose page holds only the goal',
      { tab, own, users });
    for (const status of ['paused', 'blocked']) {
      await chat.fill('#input', `goal ${status}`);
      await chat.press('#input', 'Enter');
      /* Codex's blocked goal is stalled on the pill, as on the goal bar and Codex's own panel. */
      const word = status === 'blocked' ? 'goal stalled' : `goal ${status}`;
      const up = await until(() => chat.evaluate((wd) => {
        const bg = document.getElementById('background');
        return bg && !bg.hidden && !bg.classList.contains('solo') && bg.querySelector('summary').textContent === wd && document.body.dataset.status === 'idle' ? true : null;
      }, word).catch(() => null), 30000);
      if (!check(!!up, `the pill says "${word}" once the goal is ${status}`)) continue;
      for (const w of WIDTHS) {
        await chat.evaluate(widen, w);
        const m = (await until(async () => { const x = await chat.evaluate(measure, w); return placed(x) && wordsAsOfficial(x) ? x : null; }, 3000))
          || await chat.evaluate(measure, w);
        const where = { narrow: UP_AT(w) ? 'in the narrow box two lines: the model\'s name over the buttons and the pill at the right end of the model\'s line'
          : 'in the narrow box the model\'s name and the ring on a line over the buttons, and the pill on its own line over the model\'s, at the right end, the buttons\' line last',
          line: 'every part on one line, the pill right before the information button, or, where that does not fit even with Codex\'s own buttons as their icons, the row keeps +, /, the model\'s name and the send button, and the line under it holds the information, Focus view and sound buttons at its left, then the context ring and the pill',
          row: 'every part on one line, the pill at the end of its left part, right before the information button' }[LAYOUT_AT(w)];
        const asOfficial = m && m.layout === 'row' && w < WIDEST ? 'IDE context and the approval mode each show their words whole or only their icon, as the row gives up their words to stay on one line'
          : `the approval mode ${w <= 440 ? 'its icon alone' : 'its words whole'} and IDE context ${w < 393 ? 'its words whole where the footer\'s one line has room for them, else its icon alone' : 'its words whole'}, as the official footer`;
        check(placed(m), `${w}px, ${word}: ${where}`, m);
        check(!m.overflow && m.sendInside, `${w}px, ${word}: nothing runs past the row, the send button inside it`, m);
        if (m.layout !== 'row') {
          check(pillLevel(m), m.layout === 'line' ? `${w}px, ${word}: on the line under the row each part follows the one before at the row's gap` : `${w}px, ${word}: the right edge of the part that ends the pill's line is level with the send button's`,
            { pillRight: m.pillRight, ringRight: m.ringRight, sendRight: m.sendRight, lastGaps: m.lastGaps, lines: m.lines });
        }
        check(!m.pillCut && m.pillText === word, `${w}px, ${word}: the pill's words are whole`, m);
        check(wordsAsOfficial(m), `${w}px, ${word}: the model's full name, ${asOfficial}, nothing cut short`, m);
        check(m.dot === 'idle' && !!m.grey && m.dotColour === m.grey, `${w}px, ${word}: the pill's dot is the map's idle grey, a goal alone (${m.dotColour})`, m);
        check(m.ring.share === m.ring.said && (!m.ring.said || (!m.ring.cut && m.ring.after && typeof m.ring.off === 'number' && m.ring.off <= Math.max(1, m.px || 1))),
          `${w}px, ${word}: the context ring is followed by the share of the context window in use its name gives, whole, level with the ring and clear of it, or by nothing while its name gives none (${m.ring.said || 'none'})`, m.ring);
        console.log(`  note  ${w}px, ${word}: ${m.layout}, lines ${JSON.stringify(m.lines)}, model "${m.model.words}", approval "${m.mode.words}", IDE context "${m.ide.words}", dot ${m.dotColour}, pill ${m.pillRight}px and send ${m.sendRight}px from the row's right edge`);
      }
    }
    await chat.evaluate(widen, 440);
    await page.mouse.move(2, 450);
    await shot('cxgp1-goal-blocked-440', { features: ['codex goal pill'], part: EDITOR,
      expect: 'A Codex conversation tab whose goal bar over the message box says Goal stalled; the page is 440px wide, at the tab\'s left edge. Inside the message box, under its field, two lines: the first holds +, /, the model\'s full name, IDE context with its words in full, then at the right the approval mode as its hand icon alone and the send button; the second holds the information, Focus view and sound buttons at its left, then right after them the round context ring with the share in use after it, such as "0%", and the "goal stalled" pill, its dot grey, no wide gap between them. No word is cut short and nothing runs past the box.' });
    await chat.evaluate(widen, 0);
    /* Work locally depends on the window's width, which its rule reads: the conversation's editor group is made as wide
       as each page, with an empty group beside it. */
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const all = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    try {
      for (const want of [346, 393, 440]) {
        let share = all > 0 ? Math.min(0.85, Math.max(0.1, want / all)) : 0.45;
        for (let i = 0; i < 4; i++) {
          await layout(share);
          chat = (await frame()) || chat;
          const w = await until(() => chat.evaluate(() => (innerWidth > 0 ? innerWidth : null)).catch(() => null), 5000);
          if (w && Math.abs(w - want) <= 2) break;
          if (w) share = Math.min(0.85, Math.max(0.1, share * want / w));
        }
        const r = (await until(async () => { const x = await chat.evaluate(readWhere).catch(() => null); return x && Math.abs(x.page - want) <= 3 && whereAsOfficial(x, x.page) ? x : null; }, 5000))
          || await chat.evaluate(readWhere).catch(() => null);
        check(!!r && Math.abs(r.page - want) <= 3 && whereAsOfficial(r, r.page),
          `a page ${want} pixels wide: Work locally ${want <= 348 ? 'shows its icon alone' : 'shows its icon and its words'}, as in the official footer`, r);
      }
    } finally {
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    }
  } finally {
    /* The goal cleared with its bar's Clear goal before the tab closes, so that a Codex conversation a later step starts
       does not come with it. */
    const f = chat ? ((await frame()) || chat) : null;
    if (f && await f.evaluate(() => !!document.querySelector('.goal-bar:not([hidden])')).catch(() => false)) {
      await page.mouse.move(2, 450);
      const rest = await f.evaluate(() => { const b = document.querySelector('.goal-bar:not([hidden]) button[data-goal="clear"]'); return b && !b.matches(':hover') ? getComputedStyle(b).backgroundColor : null; }).catch(() => null);
      await f.hover('.goal-bar:not([hidden]) button[data-goal="clear"]', { timeout: 5000 }).catch(() => {});
      const fill = await until(() => f.evaluate(() => {
        const b = document.querySelector('.goal-bar:not([hidden]) button[data-goal="clear"]');
        if (!b || !b.matches(':hover')) return null;
        return { got: getComputedStyle(b).backgroundColor, disabled: b.disabled };
      }).catch(() => null), 5000);
      check(!!fill && !fill.disabled && !!rest && fill.got !== rest && !/^rgba\(\d+, \d+, \d+, 0\)$|^transparent$/.test(fill.got),
        'Clear goal under the pointer takes a visible fill other than the one at rest', { rest, ...fill });
      await f.click('.goal-bar:not([hidden]) button[data-goal="clear"]', { timeout: 5000 }).catch(() => {});
      const gone = await until(() => f.evaluate(() => (document.querySelector('.goal-bar:not([hidden])') ? null : true)).catch(() => null), 10000);
      check(!!gone, 'Clear goal on the goal bar removes the conversation\'s goal, so the steps after this one start without one');
    }
    /* Its tab closes, still named by the conversation the step opened after the goal's conversation took it over. Left
       open, it is the page a later step finds first. */
    const ids = [tab, own].filter(Boolean);
    if (ids.length) {
      await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', ids).catch(() => {});
      const tabs = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.path);').catch(() => null);
      check(Array.isArray(tabs) && !tabs.some((p) => ids.includes(p.split('/')[1])), 'the goal pill\'s tab is closed at the end', { ids, tabs });
    }
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
  }
}

/* For the stand-in app-server, which loads this file after test/fake-codex/goals.js (FAKE_CODEX_EXTRA): it starts each
   thread as test/fake-codex-app-server.js does, under an id this step builds from the process id, in
   place of the ones every stand-in counts from the same first id. A Codex conversation's id is its thread's, so the
   conversation the goal starts here is never one another step's stand-in started under that id. */
let started = 0;
function handle(method, params, fake) {
  if (method !== 'thread/start') return false;
  const id = `01a2601d-${(process.pid % 0x10000).toString(16).padStart(4, '0')}-7000-8000-${String(++started).padStart(12, '0')}`;
  const t = fake.thread(id, (params && params.cwd) || '/w');
  fake.threads.set(t.id, t);
  fake.reply({ thread: t, model: (params && params.model) || 'gpt-test', modelProvider: 'test', reasoningEffort: 'medium', ...fake.asking(t.cwd) });
  return true;
}

module.exports = { run, handle, measure, placed, pillLevel, wordsAsOfficial, readWhere, whereAsOfficial, LAYOUT_AT, UP_AT, WIDTHS };
