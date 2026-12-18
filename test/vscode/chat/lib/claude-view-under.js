// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's command card on a low view, narrowed under each step of its view as in the Claude Code panel's new
 * look, for test/vscode/chat/run.js on the stand-in claude program (the turn of
 * helper/stand-in-turns/claude-command-cap.js), its page 346 pixels wide. The chat's group is made lower step by step
 * until the card's view is over 600 and then under 600, 480, 400, 360, 330 and 300 in turn; at each the card lists the
 * steps its view is under (data-view-under) as worked out here from its view and its text size, with 360 for a view
 * under 400 alone, as its long command is held and scrolls; the margin its room leaves (118px, then 90px, 82px, 74px
 * and 64px under 300), its height at most from that room, its padding over and under (8px under 360), its command box
 * 1px over and under its lines and 2px higher under 360, the row under the box 2px over what follows it under 400 and
 * the description under it, the last block before the answers, with no margin under it there, and the fold button 2px
 * higher under 360. Under 360 itself the card, over its room, rises (claude-card-rise.js) while what is over its
 * answers has room to give way to the least the panel keeps of it: up to 2px under the log's top, its answers 4px under
 * what is over them and all in view at its foot, ending at its padding, the row under the box standing over them; under
 * 300 it reaches 6px less 16px nearer the message box. The same in Dark Modern and Light Modern. Then a write's card
 * (the turn of helper/stand-in-turns/claude-card-diffbox.js) over 400 and under it: its folder over the change at most
 * four lines and then two, its change keeping 5.25 em of the panel's box over 400 and 3.4 under it, and no margin under
 * the change, its last block, there. Then a WebFetch's card (the turn of helper/stand-in-turns/claude-request-view.js)
 * on the whole group and under 400: its address box 2px under what is over it and 5px over and under its words, the
 * boxes with nothing over them and 6px under them, none as the last block under 400. Every length within half a pixel.
 * The channel setting, the theme, the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { CAP } = require('../helper/stand-in-turns/claude-command-cap');
const { laidOut, widthTo } = require('./editor-room');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-command-cap]';
/* The turn that asks to write a file and then to edit it (helper/stand-in-turns/claude-card-diffbox.js). */
const DIFF_TURN = '[turn:claude-card-diffbox]';
/* The turn that asks to run a command and then to fetch a page (helper/stand-in-turns/claude-request-view.js). */
const FETCH_TURN = '[turn:claude-request-view]';
const WIDTH = 346;
/* The views aimed at, one in each step and one over them all. */
const AIMS = [640, 540, 440, 380, 345, 315, 285];
/* The panel's steps, and the margin its room leaves under each. */
const STEPS = [600, 480, 400, 360, 330, 300];
/* The editor area as one group, the layout the step starts from. */
const SINGLE = { orientation: 0, groups: [{}] };
/* The editor area's layout with the chat's group `left` of its width and `high` of its height at its top left, its
   first cell, an empty group under it while `high` is under 1, and an empty group at the right; with the editor area's
   `box` ({ width, height }) the sizes are its pixels, which the grid lays out the same whether it takes them as shares
   or, as it can after a step that split and joined the groups, as pixels, keeping a cell of a share's few pixels at a
   group's least size (220 by 70). */
function layoutOf(left, high, box) {
  const w = box && box.width > 0 ? box.width : 1;
  const h = box && box.height > 0 ? box.height : 1;
  return { orientation: 0, groups: [high < 1 ? { size: left * w, groups: [{ size: high * h }, { size: (1 - high) * h }] } : { size: left * w }, { size: (1 - left) * w }] };
}

/* In the page: the open command card and the measures this step checks. */
function readCard() {
  const box = document.querySelector('.permission:not(.settled) .perm-what.mono');
  if (!box || !box.getClientRects().length) return null;
  const card = box.closest('.permission');
  const px = (v) => parseFloat(v) || 0;
  const cs = (e) => (e ? getComputedStyle(e) : null);
  const c = cs(card), b = cs(box);
  const row = card.querySelector(':scope > .cmd-row:not([hidden])');
  const desc = card.querySelector(':scope > .perm-desc:not([hidden])');
  const fold = card.querySelector('.perm-fold');
  /* How the card stands risen (claude-card-rise.js): whether it has risen, the height it may take then, its edges and
     its answers' and its row's, and the message box's top edge, each top and bottom in the page's pixels. Inside this
     function, which the page runs as it is. */
  const riseOf = () => {
    const px = (v) => parseFloat(v) || 0;
    const r = (e) => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; };
    const answers = card.querySelector(':scope > .perm-actions');
    const box = document.getElementById('composer');
    const log = document.getElementById('log');
    /* The block right over the answers, which they are not to cover while the card is not scrolled. */
    const blocks = [...card.children].filter((e) => e !== answers && e.getClientRects().length && getComputedStyle(e).display !== 'none' && answers && (e.compareDocumentPosition(answers) & Node.DOCUMENT_POSITION_FOLLOWING));
    const over = r(blocks[blocks.length - 1]);
    return { on: card.hasAttribute('data-rises'), risen: px(card.style.getPropertyValue('--risen')), card: r(card), border: px(getComputedStyle(card).borderBottomWidth), over, top: card.scrollTop,
      padBottom: px(getComputedStyle(card).paddingBottom), buttons: answers ? r([...answers.children].filter((e) => e.getClientRects().length).pop()) : null,
      answers: r(answers), answersTop: answers ? px(getComputedStyle(answers).marginTop) : null, answersPos: answers ? getComputedStyle(answers).position : '',
      row: r(card.querySelector(':scope > .cmd-row:not([hidden])')), box: r(box), logTop: log ? log.getBoundingClientRect().top : 0,
      /* What decides the rise: the least the card keeps over its answers, its answers as they are laid out unrisen, and
         why the agent asks, which stands outside that part. */
      lowest: window.ClaudeCardRise ? window.ClaudeCardRise.lowestOf(card, window) : null,
      answersBase: answers ? answers.offsetHeight - px(getComputedStyle(answers).paddingBottom) : 0,
      why: (() => { const w = card.querySelector(':scope > .perm-reason'); return w && w.getClientRects().length ? w.offsetHeight + px(getComputedStyle(w).marginTop) + px(getComputedStyle(w).marginBottom) : 0; })(),
      scrolls: card.scrollHeight - card.clientHeight > 1, hold: holdOf(answers) };
  };
  /* How the row is held over the answers, as the panel holds its row: all of it kept while a line and a half of the box
     shows over it from the box's top unscrolled, else its button's line with as much room over it as under it, else
     none, the rest sunk under the answers; over the box's end while that is under where it is held. With what the page
     marks on the row and draws under it. */
  function holdOf(answers) {
    const row = card.querySelector(':scope > .cmd-row:not([hidden])');
    const more = row && row.querySelector('.cmd-more');
    if (!row || !more || !answers || getComputedStyle(row).position !== 'sticky') return null;
    const line = px(b.lineHeight);
    const l = row.offsetHeight, c = Math.min(l, 2 * more.offsetTop + more.offsetHeight);
    const a = answers.getBoundingClientRect(), x = box.getBoundingClientRect(), w = row.getBoundingClientRect();
    const floor = a.top - 4 + 1;
    const room = floor - x.top - card.scrollTop - 1.5 * line;
    const kept = room >= l ? l : room + 1 >= c ? c : 0;
    const shows = Math.min(x.bottom, floor - kept);
    const top = card.getBoundingClientRect().top + card.clientTop;
    /* The box ending over where the row's top would be held: the row under it rather than held, all of it up or part. */
    const gap = floor - kept - x.bottom;
    const risen = kept === l || gap <= 2 ? '' : gap > l - kept - 2 ? 'all' : 'part';
    return { line, l, c, floor, kept, sunk: l - kept, risen, covers: x.bottom - shows > 2, inView: Math.round(shows - Math.max(x.top, top)),
      rowTop: w.top, rowBottom: w.bottom, answersTop: a.top, cssInView: px(row.style.getPropertyValue('--in-view')), cssSunk: px(row.style.getPropertyValue('--sunk')),
      marks: { sunk: row.hasAttribute('data-sunk'), covers: row.hasAttribute('data-covers'), noFoot: row.hasAttribute('data-no-foot'), risen: row.dataset.risen || '' },
      shadow: getComputedStyle(row).boxShadow, foot: getComputedStyle(row, '::after').content, tab: more.tabIndex,
      /* The values the page uses to place the row (claude-command-cap.js measures), for the report of a failure. */
      seen: { boxTop: x.top, boxBottom: x.bottom, scroll: card.scrollTop, areaBottom: top + card.clientHeight, pad: px(getComputedStyle(card).paddingBottom),
        stick: px(getComputedStyle(row).bottom), answers: card.style.getPropertyValue('--answers'), dpr: devicePixelRatio } };
  }
  return {
    page: innerHeight, width: innerWidth, view: px(card.style.getPropertyValue('--view')), under: card.getAttribute('data-view-under'),
    size: px(c.fontSize), around: px(c.getPropertyValue('--around')), max: px(c.maxHeight), padTop: px(c.paddingTop), padBottom: px(c.paddingBottom),
    chat: px(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    takes: card.dataset.commandTakes || '', full: box.hasAttribute('data-full'), text: box.textContent,
    box: { top: px(b.marginTop), padTop: px(b.paddingTop), padBottom: px(b.paddingBottom) },
    row: row && { bottom: px(cs(row).marginBottom), last: row.hasAttribute('data-last-block') },
    desc: desc && { bottom: px(cs(desc).marginBottom), last: desc.hasAttribute('data-last-block') },
    fold: fold && px(cs(fold).marginTop),
    dark: document.body.classList.contains('vscode-dark'), light: document.body.classList.contains('vscode-light'),
    rise: riseOf(),
  };
}

/* In the page: the open write's card, its folder and its change. */
function readWrite() {
  const diff = document.querySelector('.permission:not(.settled) > .perm-diff:not([hidden])');
  if (!diff || !diff.getClientRects().length) return null;
  const card = diff.closest('.permission');
  const dir = card.querySelector('.cc-file-dir');
  const px = (v) => parseFloat(v) || 0;
  const m = getComputedStyle(diff).minHeight.match(/min\(size,\s*([\d.]+)px\)/);
  return { page: innerHeight, width: innerWidth, view: px(card.style.getPropertyValue('--view')), under: card.getAttribute('data-view-under'), size: px(getComputedStyle(card).fontSize),
    chat: px(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    whole: dir ? getComputedStyle(dir).getPropertyValue('--whole').trim() : null, least: m ? Number(m[1]) : null,
    over: [card, diff].some((e) => e.scrollHeight - e.clientHeight > 1),
    /* The last block is the change, or the row under it once it scrolls, the change then joined to the row. */
    diffLast: diff.hasAttribute('data-last-block') || !!card.querySelector(':scope > .box-row[data-last-block]'),
    diffBottom: px(getComputedStyle(card.querySelector(':scope > .box-row[data-last-block]') || diff).marginBottom) };
}

/* In the page: the open WebFetch's card, its address box and the boxes around it. */
function readFetch() {
  const text = document.querySelector('.permission:not(.settled) .perm-boxes .perm-box-text');
  if (!text || !text.getClientRects().length) return null;
  const card = text.closest('.permission');
  const boxes = text.closest('.perm-boxes');
  const px = (v) => parseFloat(v) || 0;
  const t = getComputedStyle(text), b = getComputedStyle(boxes);
  return { page: innerHeight, width: innerWidth, view: px(card.style.getPropertyValue('--view')), under: card.getAttribute('data-view-under') || '',
    textTop: px(t.marginTop), padTop: px(t.paddingTop), padBottom: px(t.paddingBottom), boxesTop: px(b.marginTop), boxesBottom: px(b.marginBottom),
    last: boxes.hasAttribute('data-last-block') };
}

/* The least height kept for the editor group under the chat's: VS Code's least height of a group, 70px, and a margin. */
const LEAST_GROUP = 90;
/* The chat's group's share of the column's height for a share `h` asked, on a column about `page` pixels high: at least
   12% and at most the whole, and the whole when the group under it would be lower than LEAST_GROUP, as VS Code does not
   lay such a group out as asked and the editor groups can then stay at their least sizes for the layouts after it. */
function shareOf(h, page) {
  const x = Math.min(1, Math.max(0.12, h));
  return x < 1 && (1 - x) * page < LEAST_GROUP ? 1 : x;
}
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
const round = (v) => Math.round(v * 100) / 100;
/* The steps a view is under as the panel lists them, the steps between 300 and 600 growing with the card's text, and
   360 for a card under 400 alone that is over: a held command's is. */
function stepsFor(view, size) {
  const scale = size / 13 || 1;
  const s = STEPS.filter((v) => view < v || (v > 300 && v < 600 && view < Math.min(v * scale, 600)));
  return s[s.length - 1] === 400 ? [...s, 360] : s;
}
/* The margin the card's room leaves out of its view under steps `s`. */
function aroundFor(s, card) {
  if (s.includes(300) && card) return 64;
  if (s.includes(600) && s.includes(360)) return 74;
  if (s.includes(600) && s.includes(400)) return 82;
  return s.includes(600) ? 90 : 118;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  /* The editor area's size, read once it is one group. */
  let box = null;
  const layout = (left, high) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", arg); return true;', layoutOf(left, high, box));
  const log = path.join(root, 'claude-view-under.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in view under', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    /* One editor group, the chat's, and no panel under the editor area: a group another step left open would take one
       of the places the layout below hands out. */
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); await vscode.commands.executeCommand("workbench.action.joinAllGroups"); return true;');
    await until(async () => (await page.evaluate(() => document.querySelectorAll('.editor-group-container').length === 1)) || null, 10000, 200);
    /* The editor area's grid laid out anew as that one group, and its size read from it for the splits below. */
    await call('await vscode.commands.executeCommand("vscode.setEditorLayout", arg); return true;', SINGLE);
    await until(async () => (await f.evaluate(() => innerHeight)) > 200 || null, 10000, 200);
    box = await page.evaluate((s) => { const e = document.querySelector(s); const r = e && e.getBoundingClientRect(); return r ? { width: r.width, height: r.height } : null; }, EDITOR);
    /* The chat's group the share of the editor area's width that leaves its page WIDTH wide, read once the layout under
       the page is done (lib/editor-room.js). */
    const { share } = await widthTo(t, f, WIDTH, { most: 0.8, layout: (s) => layout(s, 1) });
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);

    const went = await k.send(f, log, `${TURN} tall=3000 mid=200`);
    check(went && !!(await k.readIn(log, (w) => w.startsWith(TURN))), 'the message goes to the stand-in program', sentIn(log));
    const isTall = (y) => !!y && y.text.includes(CAP.tallFile) && y.full && y.view > 0;
    const tall = await until(async () => (isTall(await f.evaluate(readCard)) ? true : null), 30000, 300);
    if (!check(!!tall, 'the turn asks to run a long run of letters, and the card holds it in its box', await f.evaluate(readCard))) return;

    /* A card read once the page has listed the steps of the view it gives it. */
    const listed = (y) => isTall(y) && y.under !== null && y.under === stepsFor(y.view, y.size).join(' ');
    const settle = async (ok) => (await until(async () => { const y = await f.evaluate(readCard); return ok(y) ? y : null; }, 8000, 200)) || await f.evaluate(readCard);
    /* The page's height less the card's view, from the whole group. */
    const whole = await settle(listed);
    const less = whole.page - whole.view;
    const groupPage = whole.page;
    const seen = {};
    /* The chat's group `high` of the editor area's height, laid out again while the page is not as wide and high as it
       should be, at most three times; the card read once it is (`want`), or as last read. */
    const layoutTo = async (high, want) => {
      let y = null;
      for (let i = 0; i < 3; i++) {
        /* A try after the first splits the chat's column again from one whole group, rather than asking the grid for
           the layout it already failed to give. */
        if (i > 0 && high < 1) await laidOut(t, f, () => layout(share, 1), 10000, { high: true });
        /* Read once the layout under the page is done both ways (lib/editor-room.js), never from a height the page
           passes through on its way. */
        await laidOut(t, f, () => layout(share, high), 10000, { high: true });
        y = await settle(want);
        if (want(y)) break;
      }
      return y;
    };
    let gapOver = null;
    const risenSeen = [];
    /* The views at which the row was held over the box's end, and whether the wheel was turned over it at any of
       them. */
    const heldSeen = [];
    let wheeled = false;
    /* The wheel over the box of the card risen with its row held over the box's end, as the panel steps it: down, the
       card first until the box's end shows under the row, then the box; up, the box back to its top first, then the
       card. Each wheel is more than what shows of the box, so the page's own scrolling never takes it. */
    const wheelChecks = async (name) => {
      const steps = await f.evaluate(async () => {
        const box = document.querySelector('.permission:not(.settled) .perm-what.mono');
        const card = box.closest('.permission');
        const row = card.querySelector(':scope > .cmd-row');
        const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        card.scrollTop = 0; box.scrollTop = 0;
        await frame();
        const out = [{ card: 0, box: 0, covered: box.getBoundingClientRect().bottom - row.getBoundingClientRect().top }];
        for (const dy of [...Array(10).fill(400), ...Array(14).fill(-400)]) {
          const e = new WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true });
          box.dispatchEvent(e);
          out.push({ dy, card: card.scrollTop, box: box.scrollTop, prevented: e.defaultPrevented });
          await frame();
          out[out.length - 1].covered = box.getBoundingClientRect().bottom - row.getBoundingClientRect().top;
        }
        card.scrollTop = 0; box.scrollTop = 0;
        return out;
      });
      const down = steps.slice(1, 11), up = steps.slice(11);
      /* A step that uncovers the box's end gives what is left of it to the box. */
      check(down[0].card > 0 && down[0].prevented && (down[0].box === 0 || down[0].covered <= 2), `${name} the wheel down over the box scrolls the card first, the box's end being under the row`, steps.slice(0, 3));
      const firstBox = down.findIndex((x) => x.box > 0);
      check(firstBox >= 0 && down[firstBox].covered <= 2 && down.slice(firstBox).every((x) => x.card === down[firstBox].card) && down[down.length - 1].box > down[firstBox].box,
        `${name} then, the box's end showing under the row, the box itself, the card staying`, down);
      const backFirst = up.every((x, i) => { const was = i ? up[i - 1] : down[down.length - 1]; return x.card >= was.card - 0.5 || x.box === 0; });
      check(backFirst && up[up.length - 1].card === 0 && up[up.length - 1].box === 0,
        `${name} and the wheel up scrolls the box back to its top before the card`, up);
    };
    const checkAt = async (y, aim) => {
      const s = stepsFor(y.view, y.size);
      const name = `at the view ${round(y.view)}px (aimed at ${aim}px)`;
      check(y.under === s.join(' '), `${name} the card lists the steps "${s.join(' ')}"`, { under: y.under, view: y.view, size: y.size });
      const around = aroundFor(s, true);
      const room = Math.max(y.view * 0.7, Math.min(36 * y.chat, y.view - around));
      const pad = s.includes(360) ? 8 : 10;
      /* Under 360 itself the card, over its room with its long command, rises up to 2px under the log's top while what is
         over its answers can give way to the least the panel keeps of it within its room: the room less the answers
         unrisen, 8px under what is over them, and why the agent asks. */
      const e = y.rise;
      const rises = y.view < Math.min(360 * (y.size / 13 || 1), 600) && e.lowest !== null && room - (e.answersBase + 8) - e.why >= e.lowest - 0.5;
      if (rises) risenSeen.push(round(y.view));
      check(near(y.around, around) && near(y.padTop, pad) && near(y.padBottom, pad) && (rises || near(y.max, room + 2 * pad + 2)),
        `${name} its room leaves ${around}px, it is ${pad}px over and under what is in it${rises ? '' : `, and at most ${round(room + 2 * pad + 2)}px high`}`,
        { around: y.around, pad: [y.padTop, y.padBottom], max: y.max, takes: y.takes });
      if (rises) {
        check(e.on && near(y.max, e.risen) && e.risen > room + 2 * pad + 2 && !!e.card && near(e.card.bottom - e.risen, e.logTop + 2, 1),
          `${name} the card rises: at most ${round(e.risen)}px high, more than its room, up to 2px under the top of the log`,
          { on: e.on, risen: e.risen, max: y.max, room: round(room + 2 * pad + 2), card: e.card, logTop: e.logTop });
        check(!!e.answers && e.answersPos === 'sticky' && near(e.answersTop, 4) && e.answers.top >= e.card.top && e.answers.bottom <= e.card.bottom - e.border + 0.5
          && !!e.buttons && near(e.buttons.bottom, e.card.bottom - e.border - e.padBottom),
          `${name} its answers are 4px under what is over them and all in view at its foot, the last one ending at the card's padding`, { answers: e.answers, buttons: e.buttons, card: e.card, top: e.answersTop, position: e.answersPos });
        check(e.scrolls || (!!e.over && e.over.bottom <= e.answers.top - 4 + 0.5), `${name} ${e.scrolls ? 'the card scrolls under its answers' : 'the answers stand 4px under the block over them, covering none of it'}`, { over: e.over, answers: e.answers, scrolls: e.scrolls });
        const h = e.hold;
        check(!e.row || e.row.bottom <= e.answers.top - 4 + (h ? h.sunk : 0) + 0.5, `${name} the row under the command's box stands over the answers${h && h.sunk > 0.5 ? `, all but the ${Math.round(h.sunk)}px of it sunk under them` : ''}${e.scrolls ? ' while the card scrolls' : ''}`, { row: e.row, answers: e.answers, scrolls: e.scrolls, hold: h });
        if (h) {
          if (h.covers) heldSeen.push(round(y.view));
          const kept = h.kept === h.l ? 'all of itself' : h.kept > 0 ? 'its button\'s line' : 'none of itself';
          /* Held only while the box reaches under where it stops; else it is under the box, no lower than that. */
          const held = h.covers && !h.risen;
          check((held ? near(h.rowBottom, h.floor - 1 + h.sunk, 1) : h.rowBottom <= h.floor - 1 + h.sunk + 0.5) && h.marks.sunk === h.sunk > 0.5 && near(h.cssSunk, h.sunk > 0.5 ? h.sunk : 0, 0.5) && h.marks.noFoot === (h.kept === 0) && h.tab === (h.kept === 0 ? -1 : 0),
            `${name} ${held ? `the row keeps ${kept} over the answers, a line and a half of the box over it, the rest sunk under them` : `the box ends over where the row would stop, the row under it${h.risen ? ` (${h.risen})` : ''}`}`, h);
          check(h.marks.covers === h.covers && (!h.covers || /\b8px\b/.test(h.shadow)) && near(h.cssInView, h.inView, 1) && h.marks.risen === h.risen,
            `${name} ${h.covers ? 'the row is over the box\'s end, the card\'s ground 8px under it so that none of the box shows between it and the answers' : 'the box ends over the row'}, ${h.inView}px of the box in view`, h);
          if (h.sunk > 0.5) check(h.foot === (h.kept > 0 && !h.risen ? '""' : 'none'), `${name} ${h.kept > 0 && !h.risen ? 'the row\'s sunk part has a foot drawn where it stops showing' : 'no foot is drawn over the row'}`, h.foot);
          if (h.covers && !wheeled) {
            wheeled = true;
            await wheelChecks(name);
          }
        }
      } else {
        check(!e.on, `${name} the card does not rise${y.view < 360 ? ', what is over its answers having too little room to give way' : ''}`, { on: e.on, lowest: e.lowest, room: round(room), answers: e.answersBase, why: e.why });
      }
      /* The gap between the card and the message box, which under 300 is smaller by 16px less 6px, as the panel's. */
      const gap = e.card && e.box ? e.box.top - e.card.bottom : null;
      if (!s.includes(300) && gap !== null && gapOver === null) gapOver = gap;
      if (s.includes(300)) {
        /* The room under the message box: 8px on a page at most 350px high, else 16px. */
        const below = y.page <= 350 ? 8 : 16;
        check(gap !== null && gapOver !== null && near(gap, gapOver + 6 - below),
          `${name} the card reaches ${below - 6}px nearer the message box than over 300`, { gap, gapOver, page: y.page });
      }
      const low = s.includes(360);
      check(near(y.box.top, low ? -2 : 2) && near(y.box.padTop, low ? 1 : 5) && near(y.box.padBottom, low ? 1 : 5),
        `${name} the command's box is ${low ? '1px over and under its lines, 2px higher' : '5px over and under its lines, 2px under the title'}`, y.box);
      check(near(y.fold, low ? -2 : 0), `${name} the fold button is ${low ? '2px higher' : 'where it is'}`, y.fold);
      const under400 = s.includes(400);
      check(!!y.row && !y.row.last && near(y.row.bottom, under400 ? 2 : 6) && !!y.desc && y.desc.last && near(y.desc.bottom, under400 ? 0 : 4),
        `${name} the row under the box keeps ${under400 ? 2 : 6}px under it and the description under the row, the last block before the answers, ${under400 ? 0 : 4}px`,
        { row: y.row, desc: y.desc });
      seen[s.join(' ')] = y;
    };
    await checkAt(whole, 'the editor area');
    /* The group's share for a view in the step of `aim`: first from the page's height less the view on the whole group,
       then moved by what the view read is off its aim, as the bar under the log and the page's head need not take the
       same height on every group, until the view is in the aim's step. */
    const clampHigh = (h) => shareOf(h, groupPage);
    const stepOf = (v, size) => stepsFor(v, size).join(' ');
    const aimAt = async (aim) => {
      let high = clampHigh((aim + less) / groupPage);
      let y = null;
      for (let i = 0; i < 6; i++) {
        const at = high;
        y = await layoutTo(at, (x) => listed(x) && Math.abs(x.width - WIDTH) <= 2 && Math.abs(x.page - groupPage * at) < groupPage * 0.1);
        if (!listed(y) || stepOf(y.view, y.size) === stepOf(aim, y.size)) break;
        high = clampHigh(high + (aim - y.view) / groupPage);
        if (high === at) break;
      }
      return { y, high };
    };
    let shotDark = false;
    let shotRisen = false;
    for (const aim of AIMS) {
      const { y, high } = await aimAt(aim);
      if (!check(listed(y), `on a group ${Math.round(high * 100)}% as high the card lists the steps of its view`, y)) continue;
      await checkAt(y, aim);
      if (!shotRisen && y.rise.on && y.rise.scrolls) {
        shotRisen = true;
        await shot('claude-view-under-04-risen', { features: ['claude-view-under-rise', 'claude-command-row-held'], part: EDITOR,
          expect: `A Claude Code chat tab ${WIDTH} pixels wide in Dark Modern, very low (a view of about ${Math.round(y.view)} pixels), with the card "Allow this bash command?" reaching up nearly to the top of the chat, over the messages: under its title the command's box with a few lines of the letters abcdefghij and, right over the answers, the row with "More" and "End of command", then the answers 1 to 4, all four whole at the card's foot, a thin scroll bar at the card's right. Not: the answers cut by the card's foot or by the message box; not: the card ending well under the top of the chat with its answers out of sight; not: the answers drawn over the bottom of the row or of the description; not: letters of the command showing in a gap between the row and the answers.` });
      }
      if (!shotDark && y.under === '600 480') {
        shotDark = true;
        await shot('claude-view-under-01-dark', { features: ['claude-view-under'], part: EDITOR,
          expect: `A Claude Code chat tab ${WIDTH} pixels wide in Dark Modern, about ${y.page} pixels high, with the card "Allow this bash command?" over the message box. Its command box starts "$ echo" with a long run of the letters abcdefghij, each line after a small ↳, cut at the box's foot with a thin scrollbar at its far right; joined under it the row with "More" and an arrow down at its left and "End of command" at its right, then "Write a long run of letters", then the answers 1 to 4 inside the card. The card is not cut by the message box and none of the command shows under the row.` });
      }
    }
    check(risenSeen.length > 0, 'under 360 the card rose at some view', risenSeen);
    check(heldSeen.length > 0 && wheeled, 'risen, the row was held over the box\'s end at some view, and the wheel was turned there', heldSeen);
    for (const want of ['', '600', '600 480', '600 480 400 360', '600 480 400 360 330', '600 480 400 360 330 300']) {
      check(!!seen[want], `the card was laid out under the steps "${want || 'none'}"`, Object.keys(seen));
    }

    /* Light Modern, under 360: the same measures, at the same view. */
    const lowest = Object.values(seen).find((y) => y.under === '600 480 400 360');
    if (lowest) {
      const dark = await layoutTo(Math.min(1, Math.max(0.12, (lowest.view + less) / groupPage)), (y) => listed(y) && Math.abs(y.width - WIDTH) <= 2 && y.under === lowest.under && y.dark);
      await theme('Default Light Modern');
      const lit = await settle((y) => listed(y) && y.light && near(y.view, dark.view));
      check(!!lit && lit.light && near(lit.view, dark.view) && lit.under === dark.under && near(lit.around, dark.around) && near(lit.max, dark.max) && near(lit.padTop, dark.padTop)
        && near(lit.box.padTop, dark.box.padTop) && near(lit.desc && lit.desc.bottom, dark.desc && dark.desc.bottom),
      'in Light Modern the card under 360 lists the same steps and has the same margin, height at most and paddings as in Dark Modern',
      lit && { view: [dark.view, lit.view], under: [dark.under, lit.under], around: [dark.around, lit.around], max: [dark.max, lit.max] });
      await shot('claude-view-under-02-light', { features: ['claude-view-under'], part: EDITOR,
        expect: `A Claude Code chat tab ${WIDTH} pixels wide in Light Modern, low, with the card "Allow this bash command?" over the message box, its padding over the title and under the answers a little less than in the first screenshot. Its command box starts "$ echo" with the letters abcdefghij over a few lines only, its lines close to its top and foot, then the row with "More" and "End of command", "Write a long run of letters" right over the answers 1 to 4 with no gap left under it. The card may scroll; nothing of it is drawn over the message box.` });
      await theme('Default Dark Modern');
      await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    }
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    await until(async () => { const y = await f.evaluate(readCard); return y && y.text.includes(CAP.midFile) ? true : null; }, 30000, 300);
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once both are denied', await f.evaluate(() => document.body.innerText.slice(-300)));

    /* A write's card: over 400 and under it, its folder line and its change. */
    await laidOut(t, f, () => layout(share, 1), 10000, { high: true });
    const sentWrite = await k.send(f, log, DIFF_TURN);
    check(sentWrite && !!(await k.readIn(log, (w) => w.startsWith(DIFF_TURN))), 'the second message goes to the stand-in program', sentIn(log));
    /* The write's card under 400 alone lists 360 too when it was over as its steps were listed, as the panel's card does;
       once under 360 it may no longer be over, so either list is its view's. */
    const writeSteps = (y) => { const s = stepsFor(y.view, y.size).filter((v) => v !== 360 || y.view < 360); return s[s.length - 1] === 400 ? [s, [...s, 360]] : [s]; };
    const isWrite = (y) => !!y && y.view > 0 && y.under !== null && writeSteps(y).some((s) => y.under === s.join(' '));
    const wrote = await until(async () => (isWrite(await f.evaluate(readWrite)) ? true : null), 30000, 300);
    if (check(!!wrote, 'the turn asks to write a file, and its card shows the change under its folder line', await f.evaluate(readWrite))) {
      const chatSize = (await f.evaluate(readWrite)).chat;
      for (const aim of [440, 380]) {
        /* A card read as the page has its new size but before its view was worked out again for it keeps a view of a
           size the group passed through, far under the page's: such a reading is not yet the card's. */
        const fits = (x) => isWrite(x) && Math.abs(x.width - WIDTH) <= 2 && Math.abs(x.page - (aim + less)) < groupPage * 0.15 && x.view > x.page / 2;
        let y = null;
        for (let i = 0; i < 3 && !fits(y); i++) {
          await laidOut(t, f, () => layout(share, Math.min(1, Math.max(0.12, (aim + less) / groupPage))), 10000, { high: true });
          y = (await until(async () => { const x = await f.evaluate(readWrite); return fits(x) ? x : null; }, 8000, 200)) || await f.evaluate(readWrite);
        }
        if (!check(isWrite(y), `the write's card at the view ${y && round(y.view)}px lists the steps of its view`, y)) continue;
        const under400 = y.under.split(' ').includes('400');
        const lines = under400 ? 3.4 : 5.25;
        const least = chatSize * 0.99 * lines;
        check(y.whole === (under400 ? '3em' : '6em'), `at the view ${round(y.view)}px the folder over the change shows at most ${under400 ? 'its last two lines' : 'its last four lines'} (--whole ${under400 ? '3em' : '6em'})`, y.whole);
        check(near(y.least, least), `at the view ${round(y.view)}px the change keeps at least ${lines} em of the panel's box, ${round(least)}px, as the card squeezes it`, y.least);
        check(y.diffLast && near(y.diffBottom, under400 ? 0 : 6), `at the view ${round(y.view)}px the change, or the row under it, the last block before the answers, keeps ${under400 ? 0 : 6}px under it`, { last: y.diffLast, bottom: y.diffBottom });
      }
    }
    /* The write and then the edit, each denied once its card is open. */
    const settledNow = () => f.evaluate(() => document.querySelectorAll('.permission.settled').length);
    for (let i = 0; i < 2; i++) {
      const open = await until(async () => (await f.evaluate(() => !!document.querySelector('.permission:not(.settled) .perm-actions > button[data-decision="deny"]')
        || document.body.dataset.status === 'idle')) || null, 30000, 200);
      if (!open || !(await f.evaluate(() => !!document.querySelector('.permission:not(.settled) .perm-actions > button[data-decision="deny"]')))) break;
      const before = await settledNow();
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
      await until(async () => ((await settledNow()) > before) || null, 15000, 200);
    }
    const ended = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!ended, 'the write\'s turn ends once its requests are denied', await f.evaluate(() => document.body.innerText.slice(-300)));

    /* A WebFetch's card (the second request of helper/stand-in-turns/claude-request-view.js), its command's card denied
       first: on the whole group and under 400, its address box 2px under what is over it and 5px over and under its
       words (-2px and 1px under 360), the boxes with nothing over them and 6px under them, none as the last block under
       400. */
    const deny = '.permission:not(.settled) .perm-actions > button[data-decision="deny"]';
    await laidOut(t, f, () => layout(share, 1), 10000, { high: true });
    const sentFetch = await k.send(f, log, FETCH_TURN);
    check(sentFetch && !!(await k.readIn(log, (w) => w.startsWith(FETCH_TURN))), 'the third message goes to the stand-in program', sentIn(log));
    const bash = await until(async () => (await f.evaluate(() => !!document.querySelector('.permission:not(.settled) .perm-what.mono'))) || null, 30000, 300);
    if (bash) {
      const before = await settledNow();
      await f.locator(deny).first().click();
      await until(async () => ((await settledNow()) > before) || null, 15000, 200);
    }
    const fetched = await until(async () => (await f.evaluate(readFetch)) || null, 30000, 300);
    if (check(!!fetched, 'the turn asks to fetch a page, and its card shows the address in a box', await f.evaluate(() => document.body.innerText.slice(-300)))) {
      for (const aim of [0, 380]) {
        const low = aim > 0;
        const under = (x, v) => !!x && x.under.split(' ').includes(String(v));
        let high = low ? clampHigh((aim + less) / groupPage) : 1;
        let y = null;
        for (let i = 0; i < 6; i++) {
          const at = high;
          await laidOut(t, f, () => layout(share, at), 10000, { high: true });
          y = (await until(async () => { const x = await f.evaluate(readFetch); return x && Math.abs(x.width - WIDTH) <= 2 && Math.abs(x.page - groupPage * at) < groupPage * 0.1 ? x : null; }, 8000, 200))
            || await f.evaluate(readFetch);
          if (!y || !(y.view > 0) || under(y, 400) === low) break;
          high = clampHigh(high + (aim - y.view) / groupPage);
          if (high === at) break;
        }
        if (!check(!!y && under(y, 400) === low, `the WebFetch's card is laid out ${low ? 'under' : 'over'} 400`, y)) continue;
        const v360 = under(y, 360);
        check(near(y.textTop, v360 ? -2 : 2) && near(y.padTop, v360 ? 1 : 5) && near(y.padBottom, v360 ? 1 : 5),
          `at the view ${round(y.view)}px the address box is ${v360 ? '1px over and under its words, 2px higher' : '2px under what is over it and 5px over and under its words'}`, y);
        check(near(y.boxesTop, 0) && near(y.boxesBottom, low && y.last ? 0 : 6),
          `at the view ${round(y.view)}px the boxes keep nothing over them and ${low && y.last ? '0px under them, the last block before the answers' : '6px under them'}`, y);
      }
    }
    await shot('claude-view-under-03-fetch', { features: ['claude-asked-box-edges'], part: EDITOR,
      expect: `A Claude Code chat tab ${WIDTH} pixels wide in Dark Modern, low, with the card asking to fetch a page over the message box: its title and right under it a box holding the long address https://example.com/klmnopqrst..., close to its top and foot, then the answers 1 to 4. The address box is not cut by the message box; no small "Address" over the box.` });
    /* The whole group again before the card is answered: the view under 400 can come out only a few pixels high, as a
       zoomed-out window's grid can give it, where No is not where a click reaches it. */
    await layout(share, 1);
    for (let i = 0; i < 2; i++) {
      if (!(await f.evaluate((s) => !!document.querySelector(s), deny))) break;
      const before = await settledNow();
      await f.locator(deny).first().click();
      await until(async () => ((await settledNow()) > before) || null, 15000, 200);
    }
    const fetchEnded = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!fetchEnded, 'the fetch\'s turn ends once its requests are denied', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) {
      await k.close(id);
      await until(async () => (((await k.tabs()) || []).some((x) => x.id === id) ? null : true), 10000, 200);
    }
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readCard, readWrite, readFetch, stepsFor, aroundFor, layoutOf, SINGLE, shareOf, LEAST_GROUP };
