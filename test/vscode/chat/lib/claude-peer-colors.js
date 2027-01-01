// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of the round sender marks on messages from other conversations, on a Claude Code page, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js and the turn
 * helper/stand-in-turns/claude-peer-colors.js), with agentTower.chat.runInBackground off so that a reload draws the
 * conversation again from its transcript. Three senders speak, the first twice, and a supervisor sends a message: the
 * three marks take the palette's first three colours in the order the senders first speak (chat.css
 * [data-peer-slot]), the first sender's second message has the same colour as its first, and the supervisor's message
 * has its purple bar. All of this holds after a second reload, in Dark Modern and in Light Modern. Then a long
 * conversation, whose page draws only its latest turns at first: the two senders there take the first two colours and
 * keep them after another reload, since the machine keeps the order for the conversation. Show older messages brings
 * in the earlier turns, where one of those two senders and one more sender spoke; the two keep their colours and the
 * new sender takes the third. Last, a conversation where a sender's message is pinned over its long answer: with
 * agentTower.chat.userMessageEdge off that message keeps its left edge in the log and its 3px bar in its sender's
 * colour pinned, as with the setting on, the user's own message loses its bar and the supervisor's keeps its purple
 * one, in a dark, a light and a high contrast theme. The settings and the theme go back as they were.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { PEERS } = require('../helper/stand-in-turns/claude-peer-colors');

const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']];
/* The palette's first three colours, as a canvas paints them. */
const FIRST_THREE = ['rgb(31, 95, 191)', 'rgb(29, 122, 62)', 'rgb(181, 71, 8)'];
/* The supervisor's purple bar, by theme: `light` in a light theme, `dark` in any other. */
const PURPLE = { dark: 'rgb(192, 132, 252)', light: 'rgb(124, 58, 237)' };

/* In the page: each mark of another conversation's message, in order ({ name, letter, fill, ink }), the bar of the
   supervisor's message and the theme. */
function readMarks() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const marks = [...document.querySelectorAll('#log .msg.user.peer:not(.line-msg)')].filter(shown).map((r) => {
    const m = r.querySelector(':scope > .peer-mark');
    const n = r.querySelector('.peer-name');
    return { name: n ? n.textContent.replace(/^@/, '').trim() : '', letter: m ? m.textContent.trim() : '', fill: m ? getComputedStyle(m).backgroundColor : '', ink: m ? getComputedStyle(m).color : '' };
  });
  const sup = [...document.querySelectorAll('#log .msg.user.supervisor')].filter(shown).pop();
  const box = sup && sup.querySelector('.user-box');
  const theme = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return { marks, sup: box ? getComputedStyle(box).borderLeftColor : '', theme };
}

/* t: { page, call, ext, check, shot, until, sleep, reload, folder, root } */
async function run(t) {
  const { call, ext, until, reload } = t;
  const { setting } = require('./window').helpers(call);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const hostWas = await ext('return api.test.usesHost();');
  const backgroundWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.runInBackground").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  let c = null;
  try {
    await setting('agentTower.chat.runInBackground', false);
    if (hostWas) await reloaded();
    c = await steps(t, reloaded);
  } finally {
    if (c) await c.close();
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas === undefined ? null : themeWas).catch(() => {});
    await setting('agentTower.chat.runInBackground', backgroundWas === undefined ? null : backgroundWas).catch(() => {});
    if (hostWas) await reloaded().catch(() => {});
  }
}

async function steps(t, reloaded) {
  const { call, check, shot, until } = t;
  const c = await common.open(t, 'peer-colors', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) return null;
  const read = () => c.f.evaluate(readMarks).catch(() => null);
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const again = async () => {
    await reloaded();
    let f = await c.again(30000);
    if (!f) {
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
      f = await c.again(30000);
    }
    return f;
  };
  /* The marks as they should be: the three senders in order, then the first again. */
  const names = [...PEERS.senders.map((s) => s.title), PEERS.senders[0].title];
  const want = [FIRST_THREE[0], FIRST_THREE[1], FIRST_THREE[2], FIRST_THREE[0]];
  const right = (r, tag) => !!r && r.marks.length === 4 && r.marks.every((m, i) => m.name === names[i] && m.letter === names[i][0] && m.fill === want[i] && m.ink === 'rgb(255, 255, 255)')
    && r.sup === PURPLE[tag];
  try {
    await c.send('[turn:claude-peer-colors] Note it.');
    if (!check(!!(await c.ended(PEERS.done, 30000)), `the stand-in answers "${PEERS.done}"`, await c.state().catch(() => null))) return c;
    for (const [round, label] of [[1, 'drawn again from the transcript'], [2, 'after a second reload']]) {
      if (!check(!!(await again()), `${label}: the conversation's tab has its page again`)) return c;
      for (const [tag, name] of THEMES) {
        await theme(name);
        const r = await until(async () => { const v = await read(); return v && v.theme === tag && v.marks.length === 4 && v.sup ? v : null; }, 30000, 200);
        check(right(r, tag), `${label}, ${tag}: the three senders' marks take the palette's first three colours in the order they first speak, the first sender's second message has the same colour as its first, each mark holds a white letter, and the supervisor's message has its purple bar`, r);
        if (round === 1) {
          if (tag === 'dark') await shot('claude-peer-colors-01-dark', { features: ['claude-peer-colors'], part: common.EDITOR, expect: 'A Claude Code page: messages from Alpha build, Bravo docs and Charlie tests, each with a round mark at its left holding the white first letter of its name, A on blue, B on green, C on orange, then Alpha build again with the same blue A; a box like the user\'s own with a purple bar and "Sent by Lead planner" under it. Not: two senders with the same colour, or grey marks.' });
          else await shot('claude-peer-colors-02-light', { features: ['claude-peer-colors'], part: common.EDITOR, expect: 'The same page in a light theme: the marks A on blue, B on green, C on orange and A on blue again, their white letters easy to read; the supervisor\'s box with its purple bar.' });
        }
      }
    }
    await theme(THEMES[0][1]);
    await longOne(t, reloaded);
    await pinOne(t, reloaded);
  } catch (e) {
    check(false, `the step runs through: ${e && e.message}`);
  }
  return c;
}

/* In the page: presses Show older messages. */
function older() {
  const b = [...document.querySelectorAll('#log button')].find((x) => x.getClientRects().length && (x.classList.contains('earlier-btn') || /Show older messages/.test(x.textContent || '')));
  if (b) b.click();
  return !!b;
}

/* Runs the long conversation in a tab of its own, finding its page again by its id after each reload. */
async function longOne(t, reloaded) {
  const { call, check, until } = t;
  const c = await common.open(t, 'peer-colors-long', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) return;
  try {
    await c.send('[turn:claude-peer-colors] long');
    if (!check(!!(await c.ended(PEERS.done, 30000)), 'the stand-in writes the long conversation', await c.state().catch(() => null))) return;
    const [a, b, cc] = PEERS.senders.map((x) => x.title);
    const read = () => c.f.evaluate(readMarks).catch(() => null);
    const reopen = async () => {
      await reloaded();
      let f = await c.again(30000);
      if (!f) {
        await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
          if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
        f = await c.again(30000);
      }
      return f;
    };
    const late = (r) => !!r && r.marks.length === 2 && r.marks[0].name === cc && r.marks[1].name === a && r.marks[0].fill === FIRST_THREE[0] && r.marks[1].fill === FIRST_THREE[1];
    for (const label of ['drawn from its transcript with only its latest turns', 'opened again after another reload']) {
      if (!check(!!(await reopen()), `long conversation, ${label}: its tab has its page again`)) return;
      const r = await until(async () => { const v = await read(); return v && v.marks.length >= 2 ? v : null; }, 30000, 200);
      check(late(r), `long conversation, ${label}: only the latest turns show, ${cc} and then ${a}, in the palette's first two colours; ${b} is not drawn yet`, r);
    }
    /* Presses Show older messages until the turns of the first two senders have come in. */
    let r = null;
    for (let i = 0; i < 8; i++) {
      await c.f.evaluate(older).catch(() => false);
      r = await until(async () => { const v = await read(); return v && v.marks.some((m) => m.name === b) ? v : null; }, 5000, 200);
      if (r) break;
    }
    const by = (name) => (r ? r.marks.filter((m) => m.name === name).map((m) => m.fill) : []);
    check(!!r && by(cc).every((x) => x === FIRST_THREE[0]) && by(a).length === 2 && by(a).every((x) => x === FIRST_THREE[1]) && by(b).length === 1 && by(b)[0] === FIRST_THREE[2],
      `long conversation, Show older messages: ${a}'s earlier message keeps ${a}'s colour, ${cc} keeps its own, and ${b}, first drawn now, takes the third`, r);
  } finally {
    await c.close();
  }
}

/* In the page: whether agentTower.chat.userMessageEdge is off, the theme, and the left edges ({ width, color }) of the
   first sender's message in the log, of the pinned copy while it shows that message, of the user's own message and of
   the supervisor's, with the colour of the first sender's round mark and one screen pixel in page pixels (`px`,
   screen-px.js). */
function readEdges(first) {
  const shown = (n) => !!n && n.getClientRects().length > 0;
  const edge = (n) => (n ? { width: getComputedStyle(n).borderLeftWidth, color: getComputedStyle(n).borderLeftColor } : null);
  const row = [...document.querySelectorAll('#log .msg.user.peer:not(.line-msg)')].filter(shown)
    .find((r) => (r.querySelector('.peer-name') || {}).textContent && r.querySelector('.peer-name').textContent.replace(/^@/, '').trim() === first);
  const mark = row && row.querySelector(':scope > .peer-mark');
  const own = [...document.querySelectorAll('#log .msg.user:not(.peer):not(.supervisor):not(.line-msg)')].filter(shown).pop();
  const sup = [...document.querySelectorAll('#log .msg.user.supervisor')].filter(shown).pop();
  const pin = document.getElementById('pinned');
  const pinned = pin && !pin.hidden && shown(pin) && pin.classList.contains('peer') ? pin : null;
  return {
    off: (document.body.dataset.off || '').split(/\s+/).includes('userMessageEdge'),
    theme: (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '',
    px: 1 / window.devicePixelRatio,
    log: row ? edge(row.querySelector('.user-box')) : null,
    mark: mark ? getComputedStyle(mark).backgroundColor : '',
    pin: pinned ? { ...edge(pinned), words: (pinned.querySelector('.pinned-text') || {}).textContent || '' } : null,
    own: own ? edge(own.querySelector('.user-box')) : null,
    sup: sup ? edge(sup.querySelector('.user-box')) : null,
  };
}

/* In the page: scrolls the log so that the second sender's message stands a little over halfway down it, the first
   sender's message above the top, over whose long answer the pin then shows it. */
function scrollToSecond(second) {
  const log = document.getElementById('log');
  const row = [...document.querySelectorAll('#log .msg.user.peer:not(.line-msg)')]
    .find((r) => r.querySelector('.peer-name') && r.querySelector('.peer-name').textContent.replace(/^@/, '').trim() === second);
  if (!log || !row) return false;
  log.scrollTop += row.getBoundingClientRect().top - log.getBoundingClientRect().top - log.clientHeight * 0.55;
  return true;
}

/* agentTower.chat.userMessageEdge off takes the bar off the user's own messages only: another conversation's message
   keeps its sender's bar as wide and in the same colour as with the setting on, in the log and pinned over the top of
   the log, and the supervisor's message keeps its purple one; in a dark, a light and a high contrast theme. */
async function pinOne(t, reloaded) {
  const { call, check, shot, until } = t;
  const { setting } = require('./window').helpers(call);
  const edgeWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.userMessageEdge").globalValue;');
  const c = await common.open(t, 'peer-colors-pin', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) return;
  const [a, b] = PEERS.senders.map((x) => x.title);
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  try {
    await c.send('[turn:claude-peer-colors] pin');
    if (!check(!!(await c.ended(PEERS.done, 30000)), 'the stand-in writes the messages to pin', await c.state().catch(() => null))) return;
    await reloaded();
    let f = await c.again(30000);
    if (!f) {
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
      f = await c.again(30000);
    }
    if (!check(!!f, 'pinned sender: the conversation drawn again from its transcript has its page')) return;
    const read = () => c.f.evaluate(readEdges, a).catch(() => null);
    /* With the log scrolled and the pin showing the first sender's message, at the setting `off`. */
    const measure = (tag, off) => until(async () => {
      await c.f.evaluate(scrollToSecond, b).catch(() => false);
      const v = await read();
      /* Wait for the pin to show the first sender's message: the log moves to its end when it is drawn, where the pin
         shows the second sender's, and the pin follows the scroll a frame later. */
      return v && v.theme === tag && v.off === off && v.log && v.pin && v.pin.words.includes(PEERS.senders[0].words) && v.own && v.sup ? v : null;
    }, 30000, 250);
    for (const [tag, name] of [...THEMES, ['high-contrast', 'Default High Contrast']]) {
      await theme(name);
      await setting('agentTower.chat.userMessageEdge', true);
      const on = await measure(tag, false);
      await setting('agentTower.chat.userMessageEdge', false);
      const off = await measure(tag, true);
      const same = (x, y) => !!x && !!y && x.width === y.width && x.color === y.color;
      /* A bar is its box's left edge, drawn 3px wide on whole screen pixels: 2.88px where the window is zoomed out, as
         the macOS runners' is (screen-px.js). No bar is an edge of a pixel at most, the hairline a high contrast theme
         gives every box, or one that is not drawn. */
      const bar = (e, v) => !!e && SP.isEdge(e.width, 3, v.px);
      const barless = (e, v) => !!e && (parseFloat(e.width) <= SP.edge(1, v.px) + 0.02 || /rgba\(.*, 0\)$|transparent/.test(e.color));
      check(!!on && !!off && same(on.log, off.log),
        `pinned sender, ${tag}: with agentTower.chat.userMessageEdge off another conversation's message in the log keeps its left edge as it is with the setting on`, { on: on && on.log, off: off && off.log });
      check(!!on && !!off && on.pin.words.includes(PEERS.senders[0].words) && same(on.pin, off.pin) && bar(off.pin, off) && off.pin.color === off.mark,
        `pinned sender, ${tag}: with the setting off the pinned copy of another conversation's message keeps its 3px bar in its sender's colour, as with the setting on`, { on: on && on.pin, off: off && off.pin, mark: off && off.mark, px: off && off.px });
      check(!!on && !!off && bar(on.own, on) && barless(off.own, off),
        `pinned sender, ${tag}: the user's own message has its bar with the setting on and none with it off`, { on: on && on.own, off: off && off.own, px: off && off.px });
      check(!!on && !!off && same(on.sup, off.sup) && bar(off.sup, off) && (tag === 'high-contrast' || off.sup.color === PURPLE[tag]),
        `pinned sender, ${tag}: the supervisor's message keeps its 3px purple bar with the setting off`, { on: on && on.sup, off: off && off.sup, px: off && off.px });
      const expect = `A Claude Code page in a ${tag} theme with agentTower.chat.userMessageEdge off: pinned over the top of the log, the message from Alpha build ("The build is green on main.") with a 3px blue bar down its left edge; under it the end of the answer's lines "Step … of the rollout is done."; a little over halfway down, the message from Bravo docs with its green round mark holding a white B, its name over its words in a grey bubble, then "Page … of the guide is read." Not: the pinned copy with no bar or a thin grey edge at its left.`;
      if (tag === 'dark') await shot('claude-peer-colors-03-pin-edge-off-dark', { features: ['claude-peer-colors'], part: common.EDITOR, expect });
      else if (tag === 'light') await shot('claude-peer-colors-04-pin-edge-off-light', { features: ['claude-peer-colors'], part: common.EDITOR, expect });
    }
  } finally {
    await setting('agentTower.chat.userMessageEdge', edgeWas === undefined ? null : edgeWas).catch(() => {});
    await theme(THEMES[0][1]).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readMarks, FIRST_THREE };
