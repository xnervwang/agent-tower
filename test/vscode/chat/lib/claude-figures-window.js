// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The context share and the model named on the line over a Claude Code call and under its reply, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js, the turn
 * helper/stand-in-turns/claude-figures-window.js and the profile of the same name, which answer as Claude Code does on
 * Amazon Bedrock for a model whose own window is a million, the settings naming it with the [1m] mark), as Claude Code
 * Plus writes them over the panel's calls and under its replies:
 *   the share       of the model's whole window (chat/src/ui/view-model.js shareWindow), not of the 400,000 the
 *                   program counts in to compact sooner, which the ring shows: "ctx 2%" for 21,146 tokens, in the first
 *                   turn, whose call waits for the window the turn's result gives rather than take the 200,000 the
 *                   model list gives a model it knows no window of (callWindow), and after it (the account gives the
 *                   lowered one alone; the turn's result gave the million). Before the first turn the ring says 0% and
 *                   its box asks the program nothing, as the Claude Code panel's (chat.js ctxAsksOnOpen)
 *   the model       "stand-in-1", without the [1m] mark the engine gives the reply's model, since the pick resolves to
 *                   the model without it in the program's list (figureModel, chat-panel.js pickResolves)
 * and the line drawn in the ink of the row's words (--vscode-foreground), at the stamp's size and opacity (--at-stamp-size,
 * --at-stamp-opacity), in Dark 2026, Light 2026 and Default High Contrast, on a page about 393 pixels wide, where the
 * ring's box, opened to read the program's account, lies over the message box until the pointer leaves the ring.
 * The channel setting, the theme, the layout and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { READ, END } = require('../helper/stand-in-turns/claude-figures-window');

const THEMES = Object.freeze([['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast']]);
/* How far two sizes may be apart and still be the same. */
const NEAR = 0.5;
/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const PROFILE = 'claude-figures-window';

/* The lines of the page's last call row named Read and of its last reply: their text, and the call line's ink, size and
   opacity with those of its time and of the theme's variables they are drawn in. */
function readLines() {
  const rows = [...document.querySelectorAll('#log .tool.tl')].filter((r) => ((r.querySelector(':scope > .tool-head .tool-name') || {}).textContent || '') === 'Read');
  const row = rows[rows.length - 1];
  const figs = row && row.querySelector(':scope > .meta .call-figures');
  const time = row && row.querySelector(':scope > .meta .time');
  const replies = [...document.querySelectorAll('#log .meta.with-figures .figures')];
  const reply = replies[replies.length - 1];
  const probe = (prop, value) => { const p = document.createElement('span'); p.style[prop] = value; row.append(p); const v = getComputedStyle(p)[prop]; p.remove(); return v; };
  const style = (e) => (e ? { color: getComputedStyle(e).color, size: parseFloat(getComputedStyle(e).fontSize), opacity: getComputedStyle(e).opacity } : null);
  return {
    calls: rows.length, replies: replies.length,
    call: figs ? figs.textContent.replace(/\s+/g, ' ').trim() : null,
    reply: reply ? reply.textContent.replace(/\s+/g, ' ').trim() : null,
    replyTitle: reply ? reply.getAttribute('title') || '' : '',
    marked: [...document.querySelectorAll('#log .call-figures, #log .figures')].some((e) => /\[1m\]/i.test(e.textContent)),
    style: style(figs), time: style(time),
    want: row ? { color: probe('color', 'var(--vscode-foreground)'), size: parseFloat(probe('fontSize', 'var(--at-stamp-size)')), opacity: probe('opacity', 'var(--at-stamp-opacity)') } : null,
    ring: (document.getElementById('ring') || { getAttribute: () => '' }).getAttribute('aria-label') || '',
    theme: document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark',
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const notes = path.join(folder, READ.file);
  fs.mkdirSync(path.dirname(notes), { recursive: true });
  fs.writeFileSync(notes, READ.content);

  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'figures-window', { CLAUDE_STAND_IN_PROFILE: PROFILE });
  if (!c) return;
  try {
    const tag = (s) => (document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark') === s;
    await c.f.evaluate(`window.__readFigureLines = ${readLines.toString()}`);
    const lines = () => c.f.evaluate(() => window.__readFigureLines());
    const ringName = () => c.f.evaluate(() => (document.getElementById('ring') || { getAttribute: () => '' }).getAttribute('aria-label') || '');
    /* The ring's box, opened by pointing at the ring as the panel asks for the program's account then, until the ring
       names `share`, the account's count of the 400,000 the program counts in: the account has come (0 before the first
       turn, when the box asks for none). Then the pointer
       moves to the page's top corner, over neither the ring nor its box, which on a page this narrow lies over the
       middle of the message box; a pointer leaving the page keeps the ring pointed at in it. The box closes, so that
       pointing at the ring again opens it again. */
    const account = async (share) => {
      await c.f.hover('#ring');
      const named = await until(async () => { const n = await ringName(); return n.startsWith(`${share}% context used`) ? n : null; }, 30000, 100);
      const fb = await (await c.f.frameElement()).boundingBox();
      await t.page.mouse.move(fb.x + 8, fb.y + 8);
      const shut = await until(() => c.f.evaluate(() => document.getElementById('ctxBox').hidden || null), 5000, 100);
      check(!!shut, `the ring's box closes once the pointer has left the ring for the page's top corner (ring at ${share}%)`,
        await c.f.evaluate(() => { const e = document.elementFromPoint(8, 8); return { hidden: document.getElementById('ctxBox').hidden, at: e ? `${e.tagName}#${e.id}.${e.className}` : null }; }));
      return named;
    };
    /* The turn played to its end: the page idle with the reply's words `n` times in its log. */
    const turn = async (n) => {
      await c.send('[turn:claude-figures-window]');
      return until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' && s.log.split(END).length - 1 >= n ? s : null; }, 60000, 300);
    };

    /* The chat's group the share of the editor area that leaves its page about WIDTH wide, an empty group beside it;
       each time it waits for the page to take its new width. */
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const widthNow = () => c.f.evaluate(() => innerWidth).catch(() => 0);
    const area = await t.page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 4; i++) {
      const was = await widthNow();
      await layout(share);
      const w = await until(async () => { const n = await widthNow(); return n && (n !== was || Math.abs(n - WIDTH) <= 1) ? n : null; }, 10000, 100) || await widthNow();
      if (!w || Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }
    check(Math.abs(await widthNow() - WIDTH) <= 2, `the chat's page is about ${WIDTH} pixels wide`, await widthNow());

    await theme(THEMES[0][0]);
    await until(() => c.f.evaluate(tag, THEMES[0][1]), 20000, 200);
    const before = await account(0);
    check(!!before, "before the first turn the ring says 0% and its box asks the program nothing, as the Claude Code panel's on a new conversation", before || await ringName());

    const first = await turn(1);
    check(!!first, 'the first turn ends', first && first.log.slice(-300));
    common.drewCleanly(check, first, 'the first turn');
    const one = await lines();
    check(one.call === 'ctx 2% · stand-in-1', "the first turn's Read: \"ctx 2% · stand-in-1\", 21,146 tokens of the model's million and the model without the [1m] mark", one.call);
    check(one.reply === 'ctx 2% · cost $0.010 · stand-in-1', "the first reply's line (a turn under a second has no duration): \"ctx 2% · cost $0.010 · stand-in-1\"", one.reply);
    check(/Model: claude-stand-in-1(\n|$)/.test(one.replyTitle) && !/\[1m\]/.test(one.replyTitle) && /Context: 21,146 tokens of 1,000,000/.test(one.replyTitle),
      "the reply's hover names the model as its line does, without the engine's provider and [1m] mark, and the context of the million", one.replyTitle);

    const after = await account(6);
    check(!!after, "after the turn the program's account counts its 24,000 tokens in the lowered 400,000 alone: the ring says 6%", after || await ringName());
    const second = await turn(2);
    check(!!second, 'the second turn ends', second && second.log.slice(-300));
    const two = await lines();
    check(two.calls === 2 && two.replies === 2, 'the page has the two turns\' Read rows and reply lines', { calls: two.calls, replies: two.replies });
    check(two.call === 'ctx 2% · cost $0.010 · stand-in-1', "the second turn's Read: \"ctx 2%\" of the million the first turn's result gave, not 5% of the account's 400,000", two.call);
    check(two.reply === 'ctx 2% · cost $0.020 · stand-in-1', "the second reply's line: \"ctx 2% · cost $0.020 · stand-in-1\"", two.reply);
    check(!two.marked, 'no call or reply line names the model with [1m]', two);
    check(/^\d+% context used/.test(two.ring) && !two.ring.startsWith('2%'), "the ring keeps the share of the account's 400,000", two.ring);

    for (const [name, label] of THEMES) {
      await theme(name);
      await until(() => c.f.evaluate(tag, label), 20000, 200);
      const v = await lines();
      const s = v.style, w = v.want, tm = v.time;
      check(!!s && !!w && s.color === w.color && !!tm && tm.color === s.color, `${label}: the call's line is in the ink of the row's words (--vscode-foreground), as its time is`, { line: s, want: w, time: tm });
      check(!!s && !!w && Math.abs(s.size - w.size) <= NEAR && !!tm && Math.abs(tm.size - s.size) <= NEAR, `${label}: at the stamp's size (--at-stamp-size, .8 of the chat's font size)`, { line: s && s.size, want: w && w.size, time: tm && tm.size });
      check(!!s && !!w && s.opacity === w.opacity && s.opacity === (label === 'high-contrast' ? '1' : '0.6'),
        `${label}: at the stamp's opacity (--at-stamp-opacity), ${label === 'high-contrast' ? 'whole in a high contrast theme' : '.6'}`, { line: s && s.opacity, want: w && w.opacity });
      const opts = { features: ['claude-figures-window'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name} with two turns, its page about ${WIDTH} pixels wide on the left, an empty group on the right, no box open over the message box. Over each "Read ${path.basename(READ.file)}" row a line in small monospace, the same grey or white as the time before it: "ctx 2% · stand-in-1" over the first, "ctx 2% · cost $0.010 · stand-in-1" over the second; the reply lines under "${END}" read "ctx 2% · cost $0.010 · stand-in-1" and "ctx 2% · cost $0.020 · stand-in-1". Not: "[1m]" after the model, "ctx 5%".` };
      if (label === 'dark') await shot('claude-figures-window-01-dark', opts);
      else if (label === 'light') await shot('claude-figures-window-02-light', opts);
      else await shot('claude-figures-window-03-high-contrast', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readLines };
