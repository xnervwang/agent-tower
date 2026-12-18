// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * test/vscode/chat/lib/editor-room.js, which lays a chat page out to a width for the window steps, on a stand-in of the
 * window: widthTo() takes the page's width only once the layout under it is done, its webview's frame as wide as the
 * editor group under it and the page as wide as the frame, so that neither the frame that follows the group a moment
 * later nor a width the page passes through on its way is read as the page's; it lands on the width asked where the
 * page is a pixel narrower than its group, and stops at the largest share it may take; in a window zoomed out, where the
 * page can be more than a pixel narrower than its frame, it lands there too. sideBarAway() closes the secondary side
 * bar if it is shown and returns the function that shows it again; with the side bar closed it changes nothing.
 */
const path = require('path');

/* A window whose editor area is `area` pixels wide, its chat's group `share` of it once a layout runs: the webview's
   frame follows the group after `lag` reads of it, and the page passes through `via` (a share of its last width and
   its next) for one read before it takes the frame's width, a pixel narrower than the group. Each read of the frame
   moves the window on by one step. `dot` is one screen pixel in page pixels (1.44 in a window zoomed out to level -2),
   and the frame is `over` pixels wider than the page it holds: a zoomed-out window lays the frame out in screen
   pixels and the page in whole page pixels inside it. */
function fakeWindow({ area = 1088, lag = 2, via = 0.5, start = 393, side = false, dot = 1, over = 0 } = {}) {
  const w = { area, group: start + 1, frame: start + over, page: start, pending: null, side, dot, layouts: [], commands: [] };
  const step = () => {
    const p = w.pending;
    if (!p) return;
    p.reads++;
    if (p.reads <= lag) return;
    if (w.frame !== w.group - 1 + over) { w.frame = w.group - 1 + over; return; }
    if (!p.passed) { p.passed = true; w.page = Math.round(w.page + (w.group - 1 - w.page) * via); return; }
    w.page = w.group - 1;
    w.pending = null;
  };
  const main = { parentFrame: () => null };
  const outer = { parentFrame: () => main, frameElement: async () => ({ boundingBox: async () => { step(); return { x: 400, y: 80, width: w.frame, height: 700 }; } }) };
  const f = { parentFrame: () => outer, evaluate: async () => w.page };
  const page = {
    evaluate: async (fn, arg) => {
      if (typeof fn === 'function' && /devicePixelRatio/.test(String(fn))) return w.dot;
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
    const { w, f, t } = fakeWindow({ dot: 1.44, over: 1.00004, start: 800 });
    const got = await room.widthTo(t, f, 463);
    eq([got.width, w.page], [463, 463], 'widthTo: in a window zoomed out, a page 800px wide in a frame 801.00004px wide is laid out to 463px');
    eq(got.tried.every((x) => [462, 463].includes(x.page)), true, 'widthTo: in that window too, no width read in the middle of a layout is taken');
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
};
