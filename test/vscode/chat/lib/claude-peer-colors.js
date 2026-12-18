// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of the round marks of other conversations' senders on a Claude Code page, for test/vscode/chat/run.js on
 * the stand-in claude program (lib/t3-replies-common.js, the turn of helper/stand-in-turns/claude-peer-colors.js), with
 * agentTower.chat.runInBackground off so that a reload draws the conversation again from its transcript. Three senders
 * speak, the first twice, and a supervisor sends a message: the three marks take the palette's first three colours in
 * the order the senders first speak (chat.css [data-peer-slot]), the first sender's second message the same as its
 * first, the supervisor's message its purple bar; the same after a second reload, and in Dark Modern and Light Modern.
 * The settings and the theme go back as they were.
 */
const common = require('./t3-replies-common');
const { PEERS } = require('../helper/stand-in-turns/claude-peer-colors');

const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']];
/* The palette's first three colours, as a canvas paints them. */
const FIRST_THREE = ['rgb(31, 95, 191)', 'rgb(29, 122, 62)', 'rgb(181, 71, 8)'];
/* The supervisor's purple bar: the light one in a light theme, the other in any other. */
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
        check(right(r, tag), `${label}, ${tag}: the three senders' marks take the palette's first three colours in the order they first speak, the first sender's second message the same as its first, a white letter in each, and the supervisor's message its purple bar`, r);
        if (round === 1) {
          if (tag === 'dark') await shot('claude-peer-colors-01-dark', { features: ['claude-peer-colors'], part: common.EDITOR, expect: 'A Claude Code page: messages from Alpha build, Bravo docs and Charlie tests, each with a round mark at its left holding the white first letter of its name, A on blue, B on green, C on orange, then Alpha build again with the same blue A; a box like the user\'s own with a purple bar and "Sent by Lead planner" under it. Not: two senders with the same colour, or grey marks.' });
          else await shot('claude-peer-colors-02-light', { features: ['claude-peer-colors'], part: common.EDITOR, expect: 'The same page in a light theme: the marks A on blue, B on green, C on orange and A on blue again, their white letters plain to read; the supervisor\'s box with its purple bar.' });
        }
      }
    }
  } catch (e) {
    check(false, `the step runs through: ${e && e.message}`);
  }
  return c;
}

module.exports = { run, readMarks, FIRST_THREE };
