// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things of a Claude Code page, for test/vscode/chat/run.js on the stand-in claude program, slow to start
 * (CLAUDE_STAND_IN_START_MS), with the profile claude-mcp-row-turn-time:
 *
 *   - The duration the last reply's line ends with counts from the time the program recorded the message at, which the
 *     message's row shows and from which every row's delay counts (view-model turnFrom), as Claude Code Plus times a
 *     reply from the latest prompt before it; not from the moment the engine began the turn as the page sent the
 *     message, seconds earlier.
 *   - The Context usage dialog lists the "MCP tools" category the program has loaded, between System tools and Skills,
 *     with its tokens and share, a swatch of its own and its words in the inks of the other rows, as the Claude Code
 *     panel's table lists it; and no "MCP tools (deferred)" row, which the panel leaves out too. In Dark Modern and
 *     Light Modern, the inks worked out in the page from the theme's variables; a colour a channel off by one at most.
 *
 * The channel setting and the theme are put back as they were.
 */
const path = require('path');
const { kit, sentIn, linesOf, STAND_IN } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { FIRST, CLOSING, FIRST_WAIT_MS, WAIT_MS } = require('../helper/stand-in-turns/claude-mcp-row-turn-time');
const { LOADED_MCP } = require('../helper/stand-in-profiles/claude-mcp-row-turn-time');

const EDITOR = '#workbench\\.parts\\.editor';
const WORDS = '[turn:claude-mcp-row-turn-time]';
const PROFILE = 'claude-mcp-row-turn-time';
/* How long the stand-in reads nothing after it starts: it starts as the page sends the message, which it takes then. */
const START_MS = 4000;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
const ROWS = Object.freeze(['System prompt', 'System tools', 'MCP tools', 'Skills', 'Free space', 'Autocompact buffer']);

/* In the page: the message row's time, and the last reply's time, its own delay and the figures its line ends with. */
function readTurn() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && n.getClientRects().length > 0;
  const user = [...document.querySelectorAll('#log > .msg.user')].filter((n) => !n.hidden).pop();
  const replies = [...document.querySelectorAll('#log > .msg.reply')].filter((n) => !n.hidden);
  const last = replies[replies.length - 1];
  const time = last ? last.querySelector('.time') : null;
  const after = time && time.nextElementSibling && time.nextElementSibling.classList.contains('elapsed') ? time.nextElementSibling : null;
  const fig = last ? last.querySelector('.meta.with-figures .figures') : null;
  const dur = fig ? fig.querySelector('.dur') : null;
  const ring = document.getElementById('ring');
  return { status: document.body.dataset.status, ring: !!ring && ring.getClientRects().length > 0, user: text(user && user.querySelector('.time')), replies: replies.map((n) => text(n.querySelector('.md'))),
    lastTime: text(time), elapsed: text(after), elapsedShown: shown(after), figures: text(fig), dur: text(dur), durShown: shown(dur) };
}

/* In the page: the open Context usage dialog's rows, with their swatches and inks, and what the page's variables make
   of the inks inside the dialog, which sets some of them for its own ground. */
function readRows() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const resolve = (value, inside) => {
    const probe = document.createElement('div');
    probe.style.color = value;
    inside.append(probe);
    const v = getComputedStyle(probe).color;
    probe.remove();
    return rgba(v);
  };
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cu-box');
  if (!box || !box.getClientRects().length) return { open: false, rows: [] };
  const rows = [...box.querySelectorAll('.cu-table > .cu-row:not(.cu-head)')].map((r) => {
    const sw = r.querySelector('.cu-sw'), name = r.querySelector('.cu-name'), tokens = r.querySelector('.cu-tokens'), pct = r.querySelector('.cu-pct');
    return { name: name ? name.textContent : '', tokens: tokens ? tokens.textContent : '', pct: pct ? pct.textContent : '',
      sw: sw ? [...sw.classList].filter((c) => /^sw-/.test(c)).join(' ') : '', swBg: sw ? rgba(getComputedStyle(sw).backgroundColor) : null,
      nameInk: name ? rgba(getComputedStyle(name).color) : null, pctInk: pct ? rgba(getComputedStyle(pct).color) : null };
  });
  return { open: true, rows, read: resolve('var(--at-ink-read)', box), quiet: resolve('var(--at-ink-quiet)', box), text: box.innerText };
}

const same = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= (i === 3 ? 0.01 : 1));
const secs = (v) => { const m = /^(\d+)s$/.exec(String(v || '')); return m ? Number(m[1]) : NaN; };

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-mcp-row-turn-time.jsonl');
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in MCP row', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_STAND_IN_START_MS: String(START_MS) } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await theme(THEMES[0][1]);

    // M1. The turn, and the duration its last reply's line ends with.
    const sentAt = Date.now();
    const went = await k.send(f, log, WORDS);
    check(went, 'the message is sent', sentIn(log));
    const turn = await until(async () => { const x = await f.evaluate(readTurn); return x.status === 'idle' && x.replies.includes(CLOSING) && x.dur && x.ring ? x : null; }, 60000, 300);
    const endSeen = Date.now();
    if (!check(!!turn, "the slow stand-in takes the message, plays the turn and ends it, and the last reply's line has its figures", await f.evaluate(readTurn))) return;
    const read = linesOf(log).find((l) => l.received === WORDS && Number(l.at) > 0);
    check(!!read && read.at - sentAt >= START_MS - 500, `the stand-in read the message about ${START_MS / 1000}s after the page sent it, as a program slow to start`, { sentAt, readAt: read && read.at });
    check(turn.replies.join(' | ') === `${FIRST} | ${CLOSING}`, 'the turn is two replies', turn.replies);
    check(turn.durShown && !turn.elapsedShown, "the last reply's line shows the turn's duration in place of its own delay", turn);
    const dur = secs(turn.dur), own = secs(turn.elapsed);
    const fromRead = read ? (endSeen - read.at) / 1000 : NaN, fromSent = (endSeen - sentAt) / 1000;
    check(Number.isFinite(dur) && Number.isFinite(own) && dur >= own && dur <= own + 1,
      "the duration counts from the same time as the reply's delay, the time the program recorded the message at: at most a second past the last reply's own delay", { dur: turn.dur, delay: turn.elapsed });
    check(dur >= Math.floor((FIRST_WAIT_MS + WAIT_MS) / 1000) - 1 && dur <= Math.ceil(fromRead) + 1 && dur < fromSent - START_MS / 1000 + 1,
      `the duration is the ${(FIRST_WAIT_MS + WAIT_MS) / 1000}s the turn took after the program read the message, without the ${START_MS / 1000}s the program took to start`,
      { dur: turn.dur, fromRead, fromSent });
    await shot('claude-mcp-row-turn-time-01-turn-dark', { features: ['claude-turn-duration-from-message'], part: EDITOR,
      expect: `A Claude Code chat tab in Dark Modern: the message "${WORDS}" at ${turn.user}, the time the stand-in recorded it at, about ${START_MS / 1000}s after the page sent it, then the reply "${FIRST}" and the reply "${CLOSING}" at ${turn.lastTime}. The last reply's line reads "${turn.lastTime} ${turn.figures}": its duration ${turn.dur} is about ${(FIRST_WAIT_MS + WAIT_MS) / 1000}s, at most a second more than the delay over the reply before it would suggest, and not ${Math.round(fromSent)}s, which would count the slow start too. No red error card.` });

    // M2. The Context usage dialog's MCP tools row.
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      await pointerAway(page, f, until);
      await f.click('#ring');
      const u = await until(async () => { const y = await f.evaluate(readRows); return y.open && y.rows.some((r) => r.name === 'MCP tools') ? y : null; }, 15000, 200);
      if (!check(!!u, `a click on the ring opens Context usage with the categories the program counts (${name})`, await f.evaluate(readRows))) continue;
      const names = u.rows.map((r) => r.name);
      check(names.join() === ROWS.join(), `the table lists ${ROWS.join(', ')}, the MCP tools the program loaded after the system tools and no category it deferred (${name})`, names);
      check(!/deferred/i.test(u.text), `no row of the dialog is a deferred category (${name})`, u.text);
      const mcp = u.rows.find((r) => r.name === 'MCP tools') || {};
      check(mcp.tokens === String(LOADED_MCP) && mcp.pct === '<0.1%', `MCP tools has its ${LOADED_MCP} tokens and a share under a tenth of a percent (${name})`, mcp);
      const others = u.rows.filter((r) => r.name !== 'MCP tools' && r.sw && r.sw !== 'sw-buffer');
      check(/^sw-\d$/.test(mcp.sw) && !!mcp.swBg && mcp.swBg[3] > 0 && !others.some((r) => r.sw === mcp.sw),
        `MCP tools has a swatch of its own, not another category's (${name})`, { mcp, others: others.map((r) => [r.name, r.sw]) });
      check(same(mcp.nameInk, u.read) && same(mcp.pctInk, u.quiet), `its name is in the reading ink and its share in the quiet ink, as the other rows' (${name})`,
        { name: mcp.nameInk, read: u.read, pct: mcp.pctInk, quiet: u.quiet });
      const usageLook = (ink) => `A Claude Code chat tab in ${ink}, the page dimmed under the dialog "Context usage", its table listing in this order System prompt, System tools, MCP tools, Skills, Free space and Autocompact buffer, each with a small square swatch, its tokens and its share: MCP tools with 297 tokens and "<0.1%", its swatch a colour no other row has, its name in the same ink as System tools'. No row "MCP tools (deferred)" or "System tools (deferred)".`;
      if (name === 'dark') await shot('claude-mcp-row-turn-time-02-usage-dark', { features: ['claude-context-mcp-row'], part: EDITOR, expect: usageLook('Dark Modern') });
      else await shot('claude-mcp-row-turn-time-03-usage-light', { features: ['claude-context-mcp-row'], part: EDITOR, expect: usageLook('Light Modern') });
      await page.keyboard.press('Escape');
      check(!!await until(async () => !(await f.evaluate(readRows)).open || null, 5000, 100), `Esc closes Context usage (${name})`, null);
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readTurn, readRows };
