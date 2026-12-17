// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * test/vscode/chat/lib/editor-room.js, which lays a chat page out to a width for the window steps, on a stand-in of the
 * window: widthTo() takes the page's width only once the layout under it is done, its webview's frame as wide as the
 * editor group under it and the page as wide as the frame, so that neither the frame that follows the group a moment
 * later nor a width the page passes through on its way is read as the page's; it lands on the width asked where the
 * page is a pixel narrower than its group, and stops at the largest share it may take. sideBarAway() closes the
 * secondary side bar while it is shown and shows it again, and does nothing while it is not. Also the turn of the
 * stand-in claude program with two long questions: `lines=N` after its tag makes each N lines of filler long, its own
 * 60 without it.
 */
const path = require('path');

/* A window whose editor area is `area` pixels wide, its chat's group `share` of it once a layout runs: the webview's
   frame follows the group after `lag` reads of it, and the page passes through `via` (a share of its last width and
   its next) for one read before it takes the frame's width, a pixel narrower than the group. Each read of the frame
   is one moment of the window. */
function fakeWindow({ area = 1088, lag = 2, via = 0.5, start = 393, side = false } = {}) {
  const w = { area, group: start + 1, frame: start, page: start, pending: null, side, layouts: [], commands: [] };
  const step = () => {
    const p = w.pending;
    if (!p) return;
    p.reads++;
    if (p.reads <= lag) return;
    if (w.frame !== w.group - 1) { w.frame = w.group - 1; return; }
    if (!p.passed) { p.passed = true; w.page = Math.round(w.page + (w.frame - w.page) * via); return; }
    w.page = w.frame;
    w.pending = null;
  };
  const main = { parentFrame: () => null };
  const outer = { parentFrame: () => main, frameElement: async () => ({ boundingBox: async () => { step(); return { x: 400, y: 80, width: w.frame, height: 700 }; } }) };
  const f = { parentFrame: () => outer, evaluate: async () => w.page };
  const page = {
    evaluate: async (fn, arg) => {
      if (typeof arg === 'string' && arg.includes('auxiliarybar')) return w.side;
      if (typeof arg === 'string') return w.area;
      return w.group;
    },
  };
  const call = async (body, arg) => {
    w.commands.push(body.match(/executeCommand\("([^"]+)"/)[1]);
    if (/setEditorLayout/.test(body)) {
      w.layouts.push(arg);
      const g = Math.min(Math.round(arg * w.area), w.area - 220);
      if (g !== w.group) { w.group = g; w.pending = { reads: 0, passed: false }; }
    } else if (/closeAuxiliaryBar/.test(body)) w.side = false;
    else if (/toggleAuxiliaryBar/.test(body)) w.side = !w.side;
    return true;
  };
  /* until() of the window steps without the clock: a test tried again at once, up to a number of times. */
  const until = async (test) => { for (let i = 0; i < 200; i++) { const v = await test(); if (v) return v; } return null; };
  return { w, f, t: { page, call, until } };
}

module.exports = async ({ eq, root }) => {
  const room = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'editor-room.js'));

  {
    const { w, f, t } = fakeWindow();
    const got = await room.widthTo(t, f, 600);
    eq([got.width, w.page], [600, 600], 'widthTo: the page laid out 600px wide, a pixel narrower than its group, the frame following the group late');
    eq(got.tried.map((x) => x.page), [599, 600], 'widthTo: each try reads the width the layout left, not the one the page passed through on its way');
    eq(got.tried.every((x) => x.page === 0 || [599, 600].includes(x.page)), true, 'widthTo: no width from the middle of a layout is taken');
  }
  {
    const { f, t } = fakeWindow({ lag: 0, via: 0.9 });
    const got = await room.widthTo(t, f, 742);
    eq(got.width, 742, 'widthTo: a page that passes close by the width first still lands on it');
  }
  {
    const { w, f, t } = fakeWindow({ area: 790 });
    const got = await room.widthTo(t, f, 742);
    eq([got.width, w.layouts.every((s) => s <= 0.9)], [569, true], 'widthTo: where the editor area cannot give the width, the page as wide as the room the other group leaves, the share never past 0.9');
  }
  {
    const { w, t } = fakeWindow({ side: true });
    const put = await room.sideBarAway(t);
    const closed = !w.side;
    await put();
    eq([closed, w.side, w.commands], [true, true, ['workbench.action.closeAuxiliaryBar', 'workbench.action.toggleAuxiliaryBar']],
      'sideBarAway: the side bar a step before left shown is closed, then shown again');
  }
  {
    const { w, t } = fakeWindow({ side: false });
    const put = await room.sideBarAway(t);
    await put();
    eq([w.side, w.commands], [false, []], 'sideBarAway: with the side bar not shown it runs no command');
  }

  const turn = require(path.join(root, 'test', 'vscode', 'chat', 'helper', 'stand-in-turns', 'claude-ask-long.js'));
  /* The questions the turn asks for the words after its tag, its card then cancelled. */
  const asked = async (words) => {
    const seen = [];
    const ctx = { id: () => 'toolu_1', answer: (blocks) => seen.push(blocks), ask: async () => null, result: () => {}, out: () => {}, base: () => ({}), end: () => {} };
    await turn.play(ctx, words);
    return seen.flat().find((b) => b.type === 'tool_use').input.questions;
  };
  const lines = (qs) => qs.map((q) => (q.question.match(/ line \d+:/g) || []).length);
  const tall = await asked('lines=90 Ask two long questions.');
  eq([lines(await asked('Ask two long questions.')), lines(tall), lines(turn.ASK.questions), turn.LINES],
    [[60, 60], [90, 90], [60, 60], 60], 'the long questions\' turn: 60 lines of filler each, or as many as lines=N after its tag asks');
  eq(tall.map((q) => q.question), turn.askOf(90).questions.map((q) => q.question), 'and askOf(N) gives the questions the turn asks with lines=N');
};
