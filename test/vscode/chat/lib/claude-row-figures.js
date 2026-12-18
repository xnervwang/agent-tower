// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figures over a Claude Code page's rows of words and thinking, for test/vscode/chat/run.js, on the stand-in claude
 * program (lib/t3-replies-common.js and the turn helper/stand-in-turns/claude-row-figures.js), written over
 * each row, the page drawing each block of a reply as a message of its own as the official panel does:
 *   words and two Reads side by side       the words have the figures their Reads have, "ctx 10% · stand-in-1"
 *   a thought, words and a command         the thinking row and the words have the command's, "ctx 15% · stand-in-1"
 *   the reply that ends the turn           its line has the turn's figures, the row's own are not shown
 *   words and a Read in the next turn      the words have the cost so far, as the Read has
 * (chat/src/ui/view-model.js rowFigures, chat/media/chat.js callFiguresInto and thoughtModelInto; on a reply's and a
 * call's line in the box of its stamp, media/claude-time-line.css), each figure in the
 * ink, size and opacity of its row's time, in Dark 2026, Light 2026 and Default High Contrast; at 346 and 393 pixels
 * wide the rows' lines wrap between their figures, each figure whole and nothing past the log's column, and so do the
 * lines under the turns' last replies with the turn's figures, Copy and Bookmark level with the last line of the line
 * they share and clear of it, at 346 pixels in Dark 2026, Light 2026, Default High Contrast and Default High Contrast
 * Light. Where the line over "Again." and the one under the last reply wrap, their lines are as far apart as the
 * Read's beside them; whether they do at 346 and 393 pixels depends on the system's monospace font, so the page is
 * read 262 pixels wide too, where both wrap in any of those fonts. Then the same two turns in a conversation of the secondary side bar, laid out 346 pixels wide: the same.
 * The channel setting, the engine for new conversations, the theme, the layout, the side bar and the tab are put back
 * as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { FILES, WORDS } = require('../helper/stand-in-turns/claude-row-figures');
const { widthTo, sideKept, sideShown } = require('./editor-room');
const { pointerAway } = require('./pointer-away');

const THEMES = Object.freeze([['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast']]);
/* The themes the narrow page is read in. */
const NARROW_THEMES = Object.freeze([...THEMES, ['Default High Contrast Light', 'high-contrast-light']]);
const WIDTHS = Object.freeze([346, 393, 262]);
/* The width where the lines over "Again." and under the last reply wrap whatever the system's monospace font. */
const NARROWEST = 262;
/* How far two sizes or edges may be apart and still be the same. */
const NEAR = 0.5;
const SIDE = '#workbench\\.parts\\.auxiliarybar';
const SIDE_VIEW = 'agentTower.chat.sidebarSecondary';

/* The kind of the page's theme, as its body's classes say. */
function themeKind() {
  const c = document.body.classList;
  return c.contains('vscode-high-contrast-light') ? 'high-contrast-light' : c.contains('vscode-high-contrast') ? 'high-contrast' : c.contains('vscode-light') ? 'light' : 'dark';
}

/* The log's rows of words, thinking and calls: what each is, the figures over it as shown, each figure's ink, size,
   opacity and lines, its time's, and the theme's values for the reading ink and the stamp; for a reply with the turn's
   figures, each of those figures' lines, and Copy and Bookmark under it. */
function readRows() {
  const log = document.getElementById('log');
  const lr = log.getBoundingClientRect();
  const cs = getComputedStyle(log);
  const shown = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const opacity = (e, top) => { let o = 1; for (let n = e; n && n !== top; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return Math.round(o * 1000) / 1000; };
  const lines = (e) => new Set([...e.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.top + b.height / 2))).size;
  const style = (e, row) => ({ color: getComputedStyle(e).color, size: parseFloat(getComputedStyle(e).fontSize), opacity: opacity(e, row.parentElement) });
  const probe = (host, prop, value) => { const p = document.createElement('span'); p.style[prop] = value; host.append(p); const v = getComputedStyle(p)[prop]; p.remove(); return v; };
  const rows = [];
  for (const row of log.querySelectorAll('.msg.reply.tl, details.reasoning, .tool.tl')) {
    if (!shown(row)) continue;
    const thinking = row.matches('details.reasoning');
    const call = row.matches('.tool');
    const line = thinking ? row.querySelector(':scope > summary') : row.querySelector(':scope > .meta');
    if (!line) continue;
    /* A reply's or a call's line holds its time and figures in one box, its stamp (chat.js metaRow); a thinking row's
       summary holds them itself. */
    const box = line.querySelector(':scope > .stamp') || line;
    const head = row.querySelector(':scope > .tool-head');
    const label = thinking ? 'thinking' : call ? `${(head.querySelector('.tool-name') || {}).textContent || ''} ${(head.querySelector('.tool-summary') || {}).textContent || ''}`.trim()
      : ((row.querySelector(':scope > .md') || {}).textContent || '').trim();
    const figs = box.querySelector(':scope > .call-figures');
    const time = box.querySelector(':scope > .time');
    const parts = figs && shown(figs) ? [...figs.querySelectorAll(':scope > :is(.fig, .dur)')].filter(shown) : [];
    const turnFigs = box.querySelector(':scope > .figures');
    const turnParts = turnFigs && shown(turnFigs) ? [...turnFigs.querySelectorAll(':scope > :is(.fig, .dur)')].filter(shown) : [];
    const reach = [...box.querySelectorAll(':scope > :is(.time, .elapsed), :scope > :is(.call-figures, .figures) > :is(.fig, .dur)')].filter(shown).flatMap((e) => [...e.getClientRects()]).filter((b) => b.width > 0);
    const rect = (b) => ({ left: b.left, right: b.right, top: b.top, bottom: b.bottom });
    rows.push({
      kind: thinking ? 'thinking' : call ? 'call' : 'words', label,
      figures: figs && shown(figs) ? figs.textContent.replace(/\s+/g, ' ').trim() : '',
      turn: ((box.querySelector(':scope > .figures') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
      parts: parts.map((p) => ({ text: p.textContent, ...style(p, row), lines: lines(p) })),
      time: time && shown(time) ? style(time, row) : null,
      left: reach.length ? Math.min(...reach.map((b) => b.left)) : null, right: reach.length ? Math.max(...reach.map((b) => b.right)) : null,
      lines: new Set(reach.map((b) => Math.round(b.top + b.height / 2))).size,
      /* How far apart the line's lines are: the tops of its figures' boxes, one per line. */
      tops: [...new Set(parts.flatMap((p) => [...p.getClientRects()]).filter((b) => b.width > 0).map((b) => Math.round(b.top * 10) / 10))].sort((x, y) => x - y),
      turnParts: turnParts.map((p) => ({ text: p.textContent, lines: lines(p) })),
      turnTops: [...new Set(turnParts.flatMap((p) => [...p.getClientRects()]).filter((b) => b.width > 0).map((b) => Math.round(b.top * 10) / 10))].sort((x, y) => x - y),
      rects: reach.map(rect),
      /* The middle of the line's last line, the lowest of its parts' boxes. */
      foot: reach.length ? Math.max(...reach.map((b) => (b.top + b.bottom) / 2)) : null,
      buttons: thinking || call ? [] : [...row.querySelectorAll(':scope > .reply-acts > .reply-act')].map((b) => rect(b.getBoundingClientRect())).filter((b) => b.right > b.left),
      want: { ink: probe(line, 'color', 'var(--at-ink-read)'), size: parseFloat(probe(line, 'fontSize', 'var(--at-stamp-size)')), opacity: Number(probe(line, 'opacity', 'var(--at-stamp-opacity)')) },
    });
  }
  const c = document.body.classList;
  return { rows, left: lr.left + parseFloat(cs.paddingLeft), right: lr.right - parseFloat(cs.paddingRight), sideways: log.scrollWidth > log.clientWidth + 1,
    width: document.documentElement.clientWidth,
    theme: c.contains('vscode-high-contrast-light') ? 'high-contrast-light' : c.contains('vscode-high-contrast') ? 'high-contrast' : c.contains('vscode-light') ? 'light' : 'dark' };
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder } = t;
  for (const f of FILES) {
    fs.mkdirSync(path.dirname(path.join(folder, f.file)), { recursive: true });
    fs.writeFileSync(path.join(folder, f.file), f.content);
  }
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const engine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', v);
  const c = await common.open(t, 'row-figures');
  if (!c) return;
  /* The side bar as the step found it, put back once the side bar's conversation is done with (lib/editor-room.js). */
  let putSide = null;
  let sideWidthWas = 0;
  try {
    const kindIs = (f, s) => f.evaluate(`(${themeKind.toString()})() === ${JSON.stringify(s)}`);
    const install = () => c.f.evaluate(`window.__readRowFigures = ${readRows.toString()}`);
    await install();
    const read = () => c.f.evaluate(() => window.__readRowFigures());
    const rowOf = (v, kind, label) => v.rows.find((r) => r.kind === kind && (label == null || r.label === label));
    const rowsOf = (v, kind, label) => v.rows.filter((r) => r.kind === kind && r.label === label);
    const turn = async (words, last) => {
      await c.send(`[turn:claude-row-figures] ${words}`);
      return c.ended(last);
    };

    await theme(THEMES[0][0]);
    await until(() => kindIs(c.f, THEMES[0][1]), 20000, 200);
    const first = await turn('one', WORDS.done);
    check(!!first, 'the first turn ends', first && first.log.slice(-300));
    common.drewCleanly(check, first, 'the first turn');
    const one = await read();
    const readA = `Read ${path.basename(FILES[0].file)}`, readB = `Read ${path.basename(FILES[1].file)}`;
    const stepOne = rowOf(one, 'words', WORDS.one), a = rowOf(one, 'call', readA), b = rowOf(one, 'call', readB);
    check(!!stepOne && !!a && !!b && stepOne.figures === 'ctx 10% · stand-in-1' && a.figures === stepOne.figures && b.figures === stepOne.figures,
      `the words "${WORDS.one}" have the figures of their reply, "ctx 10% · stand-in-1", as both of its Reads side by side have`, { words: stepOne && stepOne.figures, a: a && a.figures, b: b && b.figures });
    const thought = rowOf(one, 'thinking'), stepTwo = rowOf(one, 'words', WORDS.two), ls = one.rows.find((r) => r.kind === 'call' && /^Bash /.test(r.label));
    check(!!thought && !!stepTwo && !!ls && thought.figures === 'ctx 15% · stand-in-1' && stepTwo.figures === thought.figures && ls.figures === thought.figures,
      `the thinking row and the words "${WORDS.two}" have the figures of their reply, "ctx 15% · stand-in-1", as its command has`, { thinking: thought && thought.figures, words: stepTwo && stepTwo.figures, command: ls && ls.figures });
    const done = rowOf(one, 'words', WORDS.done);
    check(!!done && done.figures === '' && /ctx 16% · cost \$0\.012 · stand-in-1$/.test(done.turn),
      `the reply "${WORDS.done}" shows the turn's figures on its line, "ctx 16% · cost $0.012 · stand-in-1", and not its row's own`, done);

    const second = await turn('two', WORDS.doneAgain);
    check(!!second, 'the second turn ends', second && second.log.slice(-300));
    const two = await read();
    const again = rowOf(two, 'words', WORDS.again), aReads = rowsOf(two, 'call', readA);
    const a2 = aReads[aReads.length - 1];
    check(!!again && !!a2 && again.figures === 'ctx 17% · cost $0.012 · stand-in-1' && a2.figures === again.figures,
      `in the second turn the words "${WORDS.again}" have the cost so far, "ctx 17% · cost $0.012 · stand-in-1", as the Read beside them has`, { words: again && again.figures, read: a2 && a2.figures });
    const kept = rowOf(two, 'words', WORDS.one);
    check(!!kept && kept.figures === 'ctx 10% · stand-in-1', 'the first turn\'s words keep the figures they had', kept && kept.figures);

    for (const [name, label] of THEMES) {
      await theme(name);
      await until(() => kindIs(c.f, label), 20000, 200);
      const v = await read();
      for (const r of [rowOf(v, 'words', WORDS.one), rowOf(v, 'thinking')]) {
        const what = r ? (r.kind === 'thinking' ? 'the thinking row' : `the words "${r.label}"`) : 'a row';
        const tm = r && r.time;
        check(!!r && !!tm && r.parts.length >= 2 && r.parts.every((p) => p.color === tm.color), `${label}: each figure over ${what} is in the ink of its time`, r && { time: tm, parts: r.parts });
        if (r && r.kind === 'words') check(!!tm && tm.color === r.want.ink, `${label}: the ink over ${what} is the reading ink (--at-ink-read)`, r && { time: tm, want: r.want });
        check(!!r && !!tm && r.parts.every((p) => Math.abs(p.size - tm.size) <= NEAR && Math.abs(p.size - r.want.size) <= NEAR),
          `${label}: each figure over ${what} is at the stamp's size (--at-stamp-size), as its time is`, r && { time: tm && tm.size, want: r.want.size, parts: r.parts.map((p) => p.size) });
        check(!!r && !!tm && r.parts.every((p) => p.opacity === tm.opacity) && tm.opacity === r.want.opacity,
          `${label}: each figure over ${what} is at the stamp's opacity (--at-stamp-opacity), as its time is`, r && { time: tm && tm.opacity, want: r.want.opacity, parts: r.parts.map((p) => p.opacity) });
      }
      const opts = { features: ['claude-row-figures'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name} with two turns. In the first: the words "${WORDS.one}" with "ctx 10% · stand-in-1" after their time and delay, the same line over "${readA}" and "${readB}"; a thinking row, the words "${WORDS.two}" and the row "Bash List the rows folder", each with "ctx 15% · stand-in-1"; the reply "${WORDS.done}" with the turn's line ending "ctx 16% · cost $0.012 · stand-in-1". In the second: the words "${WORDS.again}" and "${readA}" with "ctx 17% · cost $0.012 · stand-in-1", then "${WORDS.doneAgain}". Every figure in small monospace in the same grey or white as the time before it. Not: words that show the model alone after their delay.` };
      if (label === 'dark') await shot('claude-row-figures-01-dark', opts);
      else if (label === 'light') await shot('claude-row-figures-02-light', opts);
      else await shot('claude-row-figures-03-high-contrast', opts);
    }

    /* At `px` pixels wide, `where` naming the place and the theme: each row's line keeps each of its figures whole, on
       one line, inside the log's column; so does the line under each turn's last reply, with the turn's figures, Copy
       and Bookmark level with that line's last line and clear of it. Level is within LEVEL: each button is drawn a
       pixel into the room over its row (claude-reply-tail.css), a line of one line as much as a wrapped line's last.
       Where the line over the words "Again." and the last reply's wrap, and at NARROWEST, where they must, their lines
       are as far apart as the Read's beside them. */
    const LEVEL = 1.5;
    const mid = (b) => (b.top + b.bottom) / 2;
    const apart = (a, b) => a.right <= b.left + NEAR || b.right <= a.left + NEAR || a.bottom <= b.top + NEAR || b.bottom <= a.top + NEAR;
    const gap = (tops) => (tops && tops.length >= 2 ? Math.round((tops[1] - tops[0]) * 10) / 10 : null);
    const narrow = (v, where, px) => {
      for (const r of [rowOf(v, 'words', WORDS.one), rowOf(v, 'thinking'), rowOf(v, 'words', WORDS.again)]) {
        const what = r ? (r.kind === 'thinking' ? 'the thinking row' : `the words "${r.label}"`) : 'a row';
        check(!!r && r.parts.length >= 2 && r.parts.every((p) => p.lines === 1) && r.right <= v.right + NEAR && r.left >= v.left - NEAR,
          `${where}: the line over ${what} keeps each figure whole and stays inside the log's column`, r && { column: [v.left, v.right], row: { left: r.left, right: r.right, lines: r.lines, parts: r.parts.map((p) => [p.text, p.lines]) } });
      }
      for (const words of [WORDS.done, WORDS.doneAgain]) {
        const r = rowOf(v, 'words', words);
        check(!!r && r.turnParts.length >= 2 && r.turnParts.every((p) => p.lines === 1) && r.right <= v.right + NEAR && r.left >= v.left - NEAR,
          `${where}: the line under the reply "${words}" keeps each of the turn's figures whole and stays inside the log's column`,
          r && { column: [v.left, v.right], row: { left: r.left, right: r.right, lines: r.lines, parts: r.turnParts.map((p) => [p.text, p.lines]) } });
        check(!!r && r.buttons.length === 2 && r.buttons.every((b) => r.rects.every((x) => apart(b, x)) && Math.abs(mid(b) - r.foot) <= LEVEL),
          `${where}: Copy and Bookmark under the reply "${words}" are level with the last line of its line and clear of it`, r && { buttons: r.buttons, foot: r.foot, line: r.rects });
      }
      check(!v.sideways, `${where}: the log does not scroll sideways`, v.sideways);
      const must = px === NARROWEST;
      const words = rowOf(v, 'words', WORDS.again), beside = rowsOf(v, 'call', readA).pop(), last = rowOf(v, 'words', WORDS.doneAgain);
      /* A line of one line passes but at NARROWEST; a wrapped one has its lines spaced as the Read's, which wraps too. */
      const spaced = (tops) => !!beside && (gap(tops) == null ? !must : gap(beside.tops) != null && Math.abs(gap(tops) - gap(beside.tops)) <= NEAR);
      check(!!words && spaced(words.tops), must
        ? `${where}: the line over the words "${WORDS.again}" wraps with its lines as far apart as the Read's beside them`
        : `${where}: the line over the words "${WORDS.again}", where it wraps, has its lines as far apart as the Read's beside them`, { words: words && words.tops, read: beside && beside.tops });
      check(!!last && spaced(last.turnTops), must
        ? `${where}: the line under the reply "${WORDS.doneAgain}" wraps with its lines as far apart as the Read's over it`
        : `${where}: the line under the reply "${WORDS.doneAgain}", where it wraps, has its lines as far apart as the Read's over it`, { line: last && last.turnTops, read: beside && beside.tops });
    };

    /* The page narrowed beside an empty group: the rows' lines wrap between their figures. */
    await theme(THEMES[0][0]);
    await until(() => kindIs(c.f, THEMES[0][1]), 20000, 200);
    /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it; laid out
       once the layout under the page is done (lib/editor-room.js). */
    const sizeTo = async (px) => {
      const sized = await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), px, { most: 0.8 });
      await c.again(5000);
      return sized.width;
    };
    for (const px of WIDTHS) {
      const got = await sizeTo(px);
      check(Math.abs(got - px) <= 2, `the chat's page is about ${px} pixels wide`, got);
      await install();
      for (const [name, label] of px === WIDTHS[0] ? NARROW_THEMES : THEMES.slice(0, 1)) {
        if (name !== THEMES[0][0]) {
          await theme(name);
          if (!check(!!await until(() => kindIs(c.f, label), 20000, 200), `${px} pixels wide the page takes ${name}`, await c.f.evaluate(themeKind).catch(() => null))) continue;
        }
        narrow(await read(), name === THEMES[0][0] ? `${px} pixels wide` : `${px} pixels wide in ${name}`, px);
      }
      if (px === WIDTHS[0]) {
        await theme(THEMES[0][0]);
        await until(() => kindIs(c.f, THEMES[0][1]), 20000, 200);
        await shot('claude-row-figures-04-narrow', { features: ['claude-row-figures'], part: common.EDITOR,
          expect: `The chat about ${px} pixels wide in Dark 2026 beside an empty group. The line over the words "${WORDS.one}", over the thinking row and over the words "${WORDS.again}" wraps, if it must, only between its parts (the time, the delay, "ctx …", "cost …", "stand-in-1"), each part whole, nothing running past the conversation's right edge; under "${WORDS.done}" and under "${WORDS.doneAgain}" the line with the turn's figures wraps the same way where it must, and under "${WORDS.doneAgain}" the copy and bookmark icons sit at the left of that line's last line, nothing drawn over them. Not: a part split across two lines, a part ending in "…", a scrollbar under the log.` });
      }
    }

    /* The same two turns in a conversation of the secondary side bar, with Claude Code for new conversations, the side
       bar dragged by its left edge until its page is 346 pixels wide. */
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    putSide = await sideKept(t);
    await engine('claude');
    await call(`await vscode.commands.executeCommand("${SIDE_VIEW}.focus"); return true;`).catch(() => {});
    await until(async () => (await sideShown(page)) || null, 10000, 200);
    sideWidthWas = await page.evaluate((sel) => Math.round(document.querySelector(sel).getBoundingClientRect().width), SIDE).catch(() => 0);
    const before = ((await ext('return api.test.sidebar();')) || {}).current || '';
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");');
    const sideId = await until(async () => { const x = (await ext('return api.test.sidebar();')) || {}; return x.current && x.current !== before ? x.current : null; }, 30000);
    /* The frame of the side bar's page of that conversation: the one with the message box whose webview lies over the
       side bar. */
    const inSide = (ms) => until(async () => {
      const area = await page.locator(SIDE).first().boundingBox().catch(() => null);
      if (!area) return null;
      for (const fr of page.frames()) {
        try {
          if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.conversation || '')) !== sideId) continue;
          let top = fr;
          while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
          const el = top.parentFrame() ? await top.frameElement() : null;
          const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
          if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
        } catch (_) { /* detached */ }
      }
      return null;
    }, ms);
    const s = sideId ? await inSide(30000) : null;
    if (check(!!s && (await s.evaluate(() => document.body.dataset.agent)) === 'Claude Code',
      'with Claude Code for new conversations, New Conversation in Side Bar shows a Claude Code conversation in the secondary side bar', await ext('return api.test.sidebar();'))) {
      const signIn = s.locator('.signin-root:visible');
      if (await until(async () => ((await signIn.count()) > 0) || null, 3000)) await signIn.getByRole('button', { name: 'Cancel', exact: true }).first().click().catch(() => {});
      const sideTurn = async (words, last) => {
        await s.fill('#input', `[turn:claude-row-figures] ${words}`);
        await s.press('#input', 'Enter');
        return until(async () => { const x = await s.evaluate(common.pageState).catch(() => null); return x && x.status === 'idle' && x.log.includes(last) ? x : null; }, 60000, 300);
      };
      check(!!await sideTurn('one', WORDS.done) && !!await sideTurn('two', WORDS.doneAgain), 'in the side bar both turns end', await s.evaluate(common.pageState).catch(() => null));
      /* The side bar's width that leaves its page `px` wide, its left edge dragged. */
      const pageWidth = () => s.evaluate(() => document.documentElement.clientWidth).catch(() => 0);
      for (let i = 0; i < 5; i++) {
        const got = await pageWidth();
        if (Math.abs(got - WIDTHS[0]) <= 1) break;
        const edge = await page.evaluate((sel) => {
          const b = document.querySelector(sel).getBoundingClientRect();
          const e = [...document.querySelectorAll('.monaco-sash.vertical')].map((x) => x.getBoundingClientRect())
            .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
          return e && { x: (e.left + e.right) / 2, y: b.top + b.height / 2 };
        }, SIDE);
        if (!edge) break;
        await page.mouse.move(edge.x, edge.y);
        await page.mouse.down();
        await page.mouse.move(edge.x - (WIDTHS[0] - got), edge.y, { steps: 10 });
        await page.mouse.up();
        await until(async () => { const a = await pageWidth(); await sleep(300); return a === await pageWidth() || null; }, 5000, 100);
      }
      const sideGot = await pageWidth();
      check(Math.abs(sideGot - WIDTHS[0]) <= 2, `the side bar's page is about ${WIDTHS[0]} pixels wide`, sideGot);
      await s.evaluate(`window.__readRowFigures = ${readRows.toString()}`);
      narrow(await s.evaluate(() => window.__readRowFigures()), `in the side bar ${WIDTHS[0]} pixels wide`, WIDTHS[0]);
      await pointerAway(page, s, until);
      await shot('claude-row-figures-05-side', { features: ['claude-row-figures'], part: SIDE,
        expect: `The secondary side bar about ${WIDTHS[0]} pixels wide in Dark 2026 with a Claude Code conversation of the same two turns. The line over "${WORDS.again}" and the line under "${WORDS.doneAgain}" wrap between their parts, "stand-in-1" whole on a line of its own, nothing past the side bar's right edge; under "${WORDS.doneAgain}" the copy and bookmark icons at the left of that line's last line. Not: a part split across two lines or ending in "…".` });
    }
  } finally {
    if (putSide) {
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      await engine(engineWas === undefined ? null : engineWas).catch(() => {});
      /* The side bar's width as it was, its left edge dragged back. */
      const edge = sideWidthWas && await page.evaluate((sel) => {
        const a = document.querySelector(sel);
        const b = a && a.getBoundingClientRect();
        const e = b && b.width > 0 && [...document.querySelectorAll('.monaco-sash.vertical')].map((x) => x.getBoundingClientRect())
          .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
        return e ? { x: (e.left + e.right) / 2, y: b.top + b.height / 2, width: b.width } : null;
      }, SIDE).catch(() => null);
      if (edge && Math.abs(edge.width - sideWidthWas) >= 1) {
        await page.mouse.move(edge.x, edge.y);
        await page.mouse.down();
        await page.mouse.move(edge.x - (sideWidthWas - edge.width), edge.y, { steps: 10 });
        await page.mouse.up();
      }
      const kept = await putSide();
      check(kept, `the secondary side bar is left as the step found it, ${putSide.was ? 'shown' : 'closed'}`, { found: putSide.was });
    }
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
