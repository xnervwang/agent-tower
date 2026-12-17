// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line under the wordmark of a new Claude Code conversation's empty page, the one a folder with no conversations
 * shows in place of Recent sessions, as the Claude Code panel's new look draws its own
 * (chat/media/claude-empty-page.css), as the box and the words of the panel's tip: at most 21.5 times its text size
 * wide, 28 times on a page 52em wide, its lines balanced, so that on a page wide enough it wraps as the panel's does,
 * "What to do first? Ask about this" over "codebase or we can start writing code.", in Dark Modern and in Light
 * Modern. When the folder has conversations the page shows Recent sessions instead; the step then reads the line as it
 * stands without them and puts the list back. Lengths within NEAR.
 */
const { openClaude, EDITOR } = require('./t4-context');

const NEAR = 0.5;
/* The panel's tip is 21.5 times its text size wide at most, 28 times on a page 52em (832px) wide; MAX the narrower at
   the default 13px, the width from which the two lines below are checked. */
const MAX = 280;
const WIDE = 832;
const maxOf = (v) => Math.round((v.page >= WIDE ? 28 : 21.5) * v.size * 100) / 100;
const SIDE = 8;
const LINES = ['What to do first? Ask about this', 'codebase or we can start writing code.'];

/* In the page: the line's box, its block's width, the text of each of its lines, its colour. `show` takes Recent
   sessions off the block so that the line shows, `back` puts them back. */
function readLine(mode) {
  const words = document.querySelector('#welcome .welcome-words');
  const p = words && words.querySelector(':scope > p');
  if (!p) return null;
  if (mode === 'back') { if (words.dataset.testRecent) { delete words.dataset.testRecent; words.classList.add('has-recent'); } return true; }
  if (mode === 'show' && words.classList.contains('has-recent')) { words.dataset.testRecent = '1'; words.classList.remove('has-recent'); }
  /* An earlier step may have sent a message from a Claude Code page, and after that the line shows one of the panel's
     tips (chat/media/claude-empty-tips.js); the page is put back to its state before the first message, when it shows
     this line. */
  if (mode === 'show' && window.ClaudeEmptyTips) {
    localStorage.removeItem('agentTower.claude.messageSent');
    window.ClaudeEmptyTips.paint({ doc: document, store: localStorage, agent: document.body.dataset.agent });
  }
  const text = p.firstChild;
  const rows = [];
  if (text && text.nodeType === 3) {
    const r = document.createRange();
    for (let i = 0; i < text.length; i++) {
      r.setStart(text, i); r.setEnd(text, i + 1);
      const b = r.getClientRects()[0];
      if (!b) continue;
      let row = rows.find((x) => Math.abs(x.top - b.top) < 2);
      if (!row) rows.push(row = { top: b.top, left: b.left, right: b.right, text: '' });
      row.left = Math.min(row.left, b.left); row.right = Math.max(row.right, b.right); row.text += text.data[i];
    }
  }
  const pb = p.getBoundingClientRect();
  const r2 = (n) => Math.round(n * 100) / 100;
  return { shown: pb.width > 0, block: r2(words.clientWidth), width: r2(pb.width), max: getComputedStyle(p).maxWidth,
    lines: rows.map((x) => x.text.trim()), widest: r2(Math.max(0, ...rows.map((x) => x.right - x.left))), colour: getComputedStyle(p).color,
    wrap: getComputedStyle(p).textWrapStyle || getComputedStyle(p).textWrap, size: parseFloat(getComputedStyle(p).fontSize), page: innerWidth,
    recent: !!words.dataset.testRecent };
}

async function run(t) {
  const { check, shot, call, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Default Dark Modern');
  const conv = await openClaude(t, { CLAUDE_STAND_IN_PROFILE: 't4-context-models' }, 'claude-empty-line');
  if (!conv) { await theme(themeWas); return; }
  const { f } = conv;
  try {
    for (const [name, light] of [['Default Dark Modern', false], ['Default Light Modern', true]]) {
      await theme(name);
      const v = await until(async () => {
        const x = await f.evaluate(readLine, 'show').catch(() => null);
        const ok = await f.evaluate((l) => document.body.classList.contains(l ? 'vscode-light' : 'vscode-dark'), light).catch(() => false);
        return x && x.shown && ok ? x : null;
      }, 15000) || await f.evaluate(readLine, 'show').catch(() => null);
      console.log(`  note  claude-empty-line, ${name}: ${JSON.stringify(v)}`);
      if (!check(!!v && v.shown, `claude-empty-line, ${name}: the line under the wordmark shows on the empty page`, v)) continue;
      const most = maxOf(v);
      const room = Math.min(most, v.block - SIDE);
      check(v.width <= most + NEAR && Math.abs(v.width - room) <= NEAR,
        `claude-empty-line, ${name}: the line is ${room}px wide, at most ${most}px as the Claude Code panel's tip (${v.page >= WIDE ? 28 : 21.5} times its ${v.size}px text), in a block ${v.block}px wide`, v);
      check(v.wrap === 'balance', `claude-empty-line, ${name}: its lines are balanced, as the panel's tip's`, v.wrap);
      if (v.block - SIDE >= MAX) {
        check(JSON.stringify(v.lines) === JSON.stringify(LINES),
          `claude-empty-line, ${name}: it wraps as the panel's does, "${LINES[0]}" over "${LINES[1]}"`, v.lines);
      }
      if (!light) {
        await shot('claude-empty-line-01-dark', { features: ['claude-empty-line'], part: EDITOR,
          expect: 'A new Claude Code chat tab in Dark Modern with no messages. Under the "Claude Code" wordmark with its orange starburst, a grey line of text centred on two lines: "What to do first? Ask about this" and under it "codebase or we can start writing code.". The second line is a little longer than the first, and neither line reaches far past the wordmark\'s ends. No list of Recent sessions shows under the wordmark, and the text is not on one long line nor broken after "can".' });
      }
      await f.evaluate(readLine, 'back').catch(() => {});
    }
  } finally {
    await f.evaluate(readLine, 'back').catch(() => {});
    await conv.close();
    await theme(themeWas).catch(() => {});
  }
}

module.exports = { run, readLine, LINES, MAX };
