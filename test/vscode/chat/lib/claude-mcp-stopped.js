// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of a Claude Code turn the user stopped by refusing an MCP call with arguments, for test/vscode/chat/run.js on
 * the stand-in claude program (helper/stand-in-turns/claude-mcp-stopped.js): a Grep row, the MCP row the card asked
 * about, answered No, and the Interrupted row under it; then a message sent after it. In Dark 2026, on pages about 541,
 * 346 and 262 pixels wide, the MCP row says Declined and has its Request, its Declined drawn clear of its name's words,
 * and the turn ends in the Interrupted row; the next message comes below it. Nothing of the rows is drawn over another
 * or left without room (chat/media/claude-row-look.css, claude-interrupted.css):
 *   the Grep row          its pattern on its name's line, clear of the name by no more than a word's gap
 *   the MCP row           Request clear of Declined and level with it where the two share a line; the Interrupted row
 *                         under its head, clear of it, with less than a line between
 *   the next message      its box under the Interrupted row, clear of it, with less than two lines between
 * What each width draws (the boxes of the rows' words, the gaps between the rows, the end of the log) is written out as a
 * note, to be laid beside the same turn on the panel. The layout, the theme and the tab are put back.
 */
const common = require('./t3-replies-common');
const { STOP } = require('../helper/stand-in-turns/claude-mcp-stopped');
const { widthTo } = require('./editor-room');

const WIDTHS = [541, 346, 262];
/* The word the message sent after the stopped turn asks for, which the stand-in replies alone. */
const WORD = 'marigold';
/* How far apart the middles of two things on one line may be and still be level. */
const LEVEL = 2;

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
  /* Two boxes meet where they share more than a screen pixel in a window zoomed out (screen-px.js), where edges lie
     on whole screen pixels and two that touch can read as sharing a part of one; elsewhere where they share any. */
  const px = 1 / window.devicePixelRatio, slack = px > 1 ? px : 0;
  const meet = (a, b) => a.left < b.right - slack && b.left < a.right - slack && a.top < b.bottom - slack && b.top < a.bottom - slack;
  const round = (x) => Math.round(x * 100) / 100;
  /* The Grep row: from its name's end to its pattern's box, and the width of a space in its words' font. */
  const gName = grep && grep.querySelector('.tool-head .tool-name');
  const gSummary = grep && grep.querySelector('.tool-head .tool-summary');
  const gPattern = grep && grep.querySelector('.tool-head .tool-pattern');
  const space = (() => { if (!gSummary) return null; const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(gSummary).font; return c.measureText(' ').width; })();
  const sb = state && state.getBoundingClientRect();
  const mid = (e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; };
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
    pattern: gName && gPattern ? { after: round(gPattern.getBoundingClientRect().left - gName.getBoundingClientRect().right), space: round(space),
      level: round(Math.abs(mid(gPattern) - mid(gName))), size: parseFloat(getComputedStyle(gName).fontSize) } : null,
    stateToRequest: sb && ab && Math.abs(sb.top + sb.height / 2 - (ab.top + ab.height / 2)) < 4 ? round(ab.left - sb.right) : null,
    stateLevel: sb && ab ? round(Math.abs(sb.top + sb.height / 2 - (ab.top + ab.height / 2))) : null,
    line: row ? parseFloat(getComputedStyle(row).lineHeight) : null,
    headToInterrupted: head && intr ? round(intr.getBoundingClientRect().top - head.getBoundingClientRect().bottom) : null,
    between: row && intr ? (() => { const out = []; for (let n = row.nextElementSibling; n && n !== intr && out.length < 6; n = n.nextElementSibling) out.push(`${n.tagName.toLowerCase()}.${String(n.className).trim().replace(/\s+/g, '.')}${n.hidden ? '[hidden]' : ''} ${getComputedStyle(n).display}`); return out; })() : null,
    after: intr ? (() => { const out = []; for (let n = intr.nextElementSibling; n && out.length < 3; n = n.nextElementSibling) out.push(`${n.tagName.toLowerCase()}.${String(n.className).trim().replace(/\s+/g, '.')}${n.hidden ? '[hidden]' : ''} ${getComputedStyle(n).display}`); return out; })() : null,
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
        await sizeTo(px);
      }
      const v = await until(async () => { const x = await c.f.evaluate(readRows, STOP.mcp); return x && x.mcp && x.interrupted && Math.abs(x.width - px) <= 2 ? x : null; }, 10000, 200)
        || await c.f.evaluate(readRows, STOP.mcp);
      seen[px] = v;
      if (px !== WIDTHS[0]) check(!!v && Math.abs(v.width - px) <= 2, `the chat's page is about ${px} pixels wide`, v && v.width);
      check(!!v && v.declined && v.request, `${px}px: the MCP row says Declined and has its Request`, v && v.mcp);
      check(!!v && Array.isArray(v.overlaps) && v.overlaps.length === 0, `${px}px: its Declined is drawn clear of its name's words`, v && { overlaps: v.overlaps, mcp: v.mcp });
      check(!!v && !!v.pattern && v.pattern.level <= LEVEL && v.pattern.after > 0 && v.pattern.after <= v.pattern.size,
        `${px}px: the Grep row's pattern is on its name's line, clear of the name by no more than a word's gap`, v && v.pattern);
      if (px === WIDTHS[0]) check(!!v && typeof v.stateToRequest === 'number' && v.stateToRequest > 0 && v.stateLevel <= LEVEL,
        `${px}px: Request is clear of Declined and level with it on their line`, v && { stateToRequest: v.stateToRequest, stateLevel: v.stateLevel, mcp: v.mcp });
      check(!!v && typeof v.headToInterrupted === 'number' && v.headToInterrupted >= 0 && v.headToInterrupted < v.line,
        `${px}px: the Interrupted row is under the MCP row's head, clear of it, with less than a line between`, v && { headToInterrupted: v.headToInterrupted, line: v.line, between: v.between, mcp: v.mcp && v.mcp.head, interrupted: v.interrupted });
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
    check(!!seen.next && !!seen.next.next && seen.next.next.boxFromInterrupted > 0 && seen.next.next.boxFromInterrupted < 2 * seen.next.line,
      "the next message's box is under the Interrupted row, clear of it, with less than two lines between", seen.next && { next: seen.next.next, line: seen.next.line, after: seen.next.after });
    console.log(`  note  claude-mcp-stopped readings ${JSON.stringify(seen)}`);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
