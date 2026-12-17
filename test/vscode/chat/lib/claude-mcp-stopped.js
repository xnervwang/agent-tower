// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of a Claude Code turn the user stopped by refusing an MCP call with arguments, for test/vscode/chat/run.js on
 * the stand-in claude program (helper/stand-in-turns/claude-mcp-stopped.js): a Grep row, the MCP row the card asked
 * about, answered No, and the Interrupted row under it; then a message sent after it. In Dark 2026, on pages about 541,
 * 346 and 262 pixels wide, the MCP row says Declined and has its Request, its Declined drawn clear of its name's words,
 * and the turn ends in the Interrupted row; the next message comes below it. As the Claude Code panel's new look lays
 * out the same turn (chat/media/claude-row-look.css, claude-interrupted.css):
 *   the Grep row          its pattern's opening quote 3px and a space of the words' font after its name
 *   the MCP row           Request 6px after Declined where the two share a line; the Interrupted row 5px under its head
 *   the next message      its box 29px under the Interrupted row
 * What each width draws (the boxes of the rows' words, the gaps between the rows, the end of the log) is written out as a
 * note, to be laid beside the same turn on the panel. Lengths are allowed half a pixel. The layout, the theme and the tab
 * are put back.
 */
const common = require('./t3-replies-common');
const { STOP } = require('../helper/stand-in-turns/claude-mcp-stopped');
const { widthTo } = require('./editor-room');

const WIDTHS = [541, 346, 262];
/* The word the message sent after the stopped turn asks for, which the stand-in replies alone. */
const WORD = 'marigold';
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* In the page: the boxes of the Grep row's, the MCP row's and the Interrupted row's words, the gaps between them and the
   end of the log, and the next message's box where there is one. */
function readRows(mcp) {
  const R = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map((x) => Math.round(x * 100) / 100); };
  const shown = (e) => !!e && e.getClientRects().length > 0;
  const leaves = (root) => [...root.querySelectorAll('*')].filter((e) => shown(e) && (!e.childElementCount || getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)'))
    .map((e) => { const s = getComputedStyle(e); return { cls: String(e.className).slice(0, 50), text: e.textContent.slice(0, 40), r: R(e), font: `${s.fontWeight} ${s.fontSize}`, bg: s.backgroundColor }; });
  const tools = [...document.querySelectorAll('#log .tool')].filter(shown);
  const row = tools.find((t) => t.dataset.tool === mcp || (t.querySelector('.tool-head') || t).textContent.includes('lookup'));
  const grep = tools.find((t) => /^Grep/.test((t.querySelector('.tool-head') || t).textContent.trim()));
  const intr = [...document.querySelectorAll('#log .interrupted-row')].filter(shown).pop();
  const log = document.getElementById('log');
  const last = [...log.children].filter(shown).pop();
  const user = intr && [...document.querySelectorAll('#log .msg.user')].filter(shown).find((m) => m.getBoundingClientRect().top >= intr.getBoundingClientRect().bottom);
  const head = row && (row.querySelector('.tool-head') || row);
  const words = head ? [...head.querySelectorAll('*')].filter((e) => shown(e) && !e.childElementCount && e.textContent.trim()) : [];
  const state = words.find((e) => /^Declined$/.test(e.textContent.trim()));
  const ask = head && head.querySelector('.tool-request');
  const name = words.filter((e) => e !== state && !/Request/.test(e.textContent));
  const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const round = (x) => Math.round(x * 100) / 100;
  /* The Grep row: from its name's end to its pattern's box, and the width of a space in its words' font. */
  const gName = grep && grep.querySelector('.tool-head .tool-name');
  const gSummary = grep && grep.querySelector('.tool-head .tool-summary');
  const gPattern = grep && grep.querySelector('.tool-head .tool-pattern');
  const space = (() => { if (!gSummary) return null; const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(gSummary).font; return c.measureText(' ').width; })();
  const sb = state && state.getBoundingClientRect();
  const ab = shown(ask) ? ask.getBoundingClientRect() : null;
  return {
    width: innerWidth,
    mcp: row && { r: R(row), head: R(head), pad: getComputedStyle(row).padding, request: shown(ask) ? R(ask) : null, leaves: leaves(row) },
    declined: !!state,
    request: shown(ask),
    overlaps: state ? name.filter((e) => [...e.getClientRects()].some((b) => meet(b, state.getBoundingClientRect()))).map((e) => e.textContent) : null,
    grep: grep && { r: R(grep), leaves: leaves(grep) },
    interrupted: intr && { r: R(intr), text: intr.textContent.trim(), font: getComputedStyle(intr).fontSize, line: getComputedStyle(intr).lineHeight, pad: getComputedStyle(intr).padding },
    gap: row && intr ? Math.round((intr.getBoundingClientRect().top - row.getBoundingClientRect().bottom) * 100) / 100 : null,
    end: last && { cls: String(last.className).slice(0, 50), r: R(last), log: R(log), scroll: log.scrollHeight, pad: getComputedStyle(log).paddingBottom },
    next: user && { r: R(user), bubble: R(user.querySelector('.bubble') || user), fromInterrupted: Math.round((user.getBoundingClientRect().top - intr.getBoundingClientRect().bottom) * 100) / 100,
      boxFromInterrupted: round((user.querySelector('.bubble') || user).getBoundingClientRect().top - intr.getBoundingClientRect().bottom) },
    pattern: gName && gPattern ? { after: round(gPattern.getBoundingClientRect().left - gName.getBoundingClientRect().right), space: round(space) } : null,
    stateToRequest: sb && ab && Math.abs(sb.top + sb.height / 2 - (ab.top + ab.height / 2)) < 4 ? round(ab.left - sb.right) : null,
    headToInterrupted: head && intr ? round(intr.getBoundingClientRect().top - head.getBoundingClientRect().bottom) : null,
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Dark 2026');
  const c = await common.open(t, 'mcp-stopped');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    const sizeTo = async (px) => {
      const sized = await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), px, { most: 0.8 });
      await c.again(5000);
      return sized.width;
    };
    const got = await sizeTo(WIDTHS[0]);
    check(Math.abs(got - WIDTHS[0]) <= 2, `the chat's page is about ${WIDTHS[0]} pixels wide`, got);
    await c.send('[turn:claude-mcp-stopped] Look up the rate.');
    const NO = '#log .permission:not(.settled) button[data-decision="deny"]';
    const asked = await until(() => c.f.evaluate((sel) => !!document.querySelector(sel), NO), 30000, 200);
    check(!!asked, 'the MCP call with arguments asks on a card', await c.state().catch(() => null));
    if (!asked) return;
    await c.f.click(NO);
    const ended = await until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' && /Interrupted/.test(s.log) ? s : null; }, 30000, 300);
    check(!!ended, 'answered No, the turn ends in its Interrupted row', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the stopped turn');
    const seen = {};
    for (const px of WIDTHS) {
      if (px !== WIDTHS[0]) {
        const w = await sizeTo(px);
        check(Math.abs(w - px) <= 2, `the chat's page is about ${px} pixels wide`, w);
      }
      const v = await until(async () => { const x = await c.f.evaluate(readRows, STOP.mcp); return x && x.mcp && x.interrupted && Math.abs(x.width - px) <= 2 ? x : null; }, 10000, 200)
        || await c.f.evaluate(readRows, STOP.mcp);
      seen[px] = v;
      check(!!v && v.declined && v.request, `${px}px: the MCP row says Declined and has its Request`, v && v.mcp);
      check(!!v && Array.isArray(v.overlaps) && v.overlaps.length === 0, `${px}px: its Declined is drawn clear of its name's words`, v && { overlaps: v.overlaps, mcp: v.mcp });
      check(!!v && !!v.pattern && Math.abs(v.pattern.after - (3 + v.pattern.space)) <= NEAR, `${px}px: the Grep row's pattern starts 3px and a space of its words' font after its name`, v && v.pattern);
      if (px === WIDTHS[0]) check(!!v && typeof v.stateToRequest === 'number' && Math.abs(v.stateToRequest - 6) <= NEAR, `${px}px: Request starts 6px after Declined on their line`, v && { stateToRequest: v.stateToRequest, mcp: v.mcp });
      /* The room between them is not held to the panel's 5px, only kept clear and alike at every width (below). */
      check(!!v && typeof v.headToInterrupted === 'number' && v.headToInterrupted >= 0, `${px}px: the Interrupted row starts under the MCP row's head, clear of it`, v && { headToInterrupted: v.headToInterrupted, mcp: v.mcp && v.mcp.head, interrupted: v.interrupted });
      if (px === 262) {
        await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
        await shot('claude-mcp-stopped-01-262-dark', { features: ['claude-mcp-stopped'], part: common.EDITOR,
          expect: 'A Claude Code conversation in a dark theme, its page about 262 pixels wide: a row "Grep "rate" (in rates)" with "1 file" at its end, the words "I will look up the rate for groceries.", the row "Rates MCP · lookup rate" with a grey "Declined" capsule and "Request ›", the words of its name not under the capsule, then a grey "Interrupted" row. Not: the capsule drawn over the name.' });
      }
    }
    const rooms = WIDTHS.map((px) => seen[px] && seen[px].headToInterrupted).filter((x) => typeof x === 'number');
    check(rooms.length === WIDTHS.length && Math.max(...rooms) - Math.min(...rooms) <= 1, 'the room over the Interrupted row is the same at every width', { rooms });
    await sizeTo(WIDTHS[0]);
    await c.send(`Say the single word ${WORD}`);
    const again = await until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' && (s.log.match(new RegExp(WORD, 'g')) || []).length >= 2 ? s : null; }, 20000, 300);
    check(!!again, 'a message sent after it gets its reply', again && again.log.slice(-200));
    seen.next = await c.f.evaluate(readRows, STOP.mcp);
    /* Not held to the panel's 29px either: the box clear of the row, with room between them. */
    check(!!seen.next && !!seen.next.next && seen.next.next.boxFromInterrupted >= 8, "the next message's box starts under the Interrupted row with room between them", seen.next && seen.next.next);
    console.log(`  note  claude-mcp-stopped readings ${JSON.stringify(seen)}`);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
