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
 * page can be more than a pixel narrower than its frame, it lands there too; in a window drawn at another scale, where
 * the page can be more than a pixel wider than its frame, widthTo() and laidOut() land there as well, while a window
 * zoomed out still takes no page that much wider than its frame; widthTo() gives back whether the window is drawn at
 * another scale and its screen pixel in page pixels. sideBarAway() closes the secondary side
 * bar if it is shown and returns the function that shows it again; with the side bar closed it changes nothing.
 */
const path = require('path');

/* A window whose editor area is `area` pixels wide, its chat's group `share` of it once a layout runs: the webview's
   frame follows the group after `lag` reads of it, and the page passes through `via` (a share of its last width and
   its next) for one read before it takes the frame's width, a pixel narrower than the group. Each read of the frame
   moves the window on by one step. `dot` is one screen pixel in page pixels (1.44 in a window zoomed out to level -2),
   and the frame is `over` pixels wider than the page it holds: a zoomed-out window lays the frame out in screen
   pixels and the page in whole page pixels inside it, and one drawn at another scale gives the page its frame with
   both sides moved to the nearest screen pixel, which can leave the frame narrower than its page. `per` is the
   window's page pixels per pixel of the window itself: `dot` in a window zoomed out, 1 in one drawn at another scale.
   `groupOf` is the group's width a layout to a share gives, and with `together` the page follows its frame in the
   same read. */
function fakeWindow({ area = 1088, lag = 2, via = 0.5, start = 393, side = false, dot = 1, over = 0, per = dot, groupOf = null, together = false } = {}) {
  const w = { area, group: start + 1, frame: start + over, page: start, pending: null, side, dot, per, layouts: [], commands: [] };
  const step = () => {
    const p = w.pending;
    if (!p) return;
    p.reads++;
    if (p.reads <= lag) return;
    if (w.frame !== w.group - 1 + over) { w.frame = w.group - 1 + over; if (!together) return; }
    if (!p.passed && !together) { p.passed = true; w.page = Math.round(w.page + (w.group - 1 - w.page) * via); return; }
    w.page = w.group - 1;
    w.pending = null;
  };
  const main = { parentFrame: () => null };
  const outer = { parentFrame: () => main, frameElement: async () => ({ boundingBox: async () => { step(); return { x: 400, y: 80, width: w.frame, height: 700 }; } }) };
  const f = { parentFrame: () => outer, evaluate: async () => w.page };
  const page = {
    evaluate: async (fn, arg) => {
      if (typeof fn === 'function' && /devicePixelRatio/.test(String(fn))) return w.dot;
      if (typeof fn === 'function' && /outerWidth/.test(String(fn))) return w.per;
      if (typeof arg === 'string' && arg.includes('auxiliarybar')) return w.side;
      if (typeof arg === 'string') return w.area;
      return w.group;
    },
  };
  const call = async (body, arg) => {
    w.commands.push(body.match(/executeCommand\("([^"]+)"/)[1]);
    if (/setEditorLayout/.test(body)) {
      w.layouts.push(arg);
      const g = groupOf ? groupOf(arg) : Math.min(Math.round(arg * w.area), w.area - 220);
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
    const { w, f, t } = fakeWindow({ dot: 1.44, per: 1, over: -1.00245, start: 1092 });
    const got = await room.widthTo(t, f, 393, { start: 394 / 1088 });
    eq([got.width, w.page], [393, 393], 'widthTo: in a window drawn at another scale, a page 1092px wide in a frame 1090.99755px wide is laid out to 393px');
    eq(got.tried.map((x) => x.page), [393], 'widthTo: in that window too, the width is read once the page has followed its frame, not on its way');
  }
  {
    const { w, f, t } = fakeWindow({ dot: 1.44, per: 1, over: -1.00245, start: 1092 });
    const got = await room.laidOut(t, f, () => t.call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', 0.4));
    eq([got, w.page], [434, 434], 'laidOut: in a window drawn at another scale, the page\'s width once the layout under it is done, though it is wider than its frame');
  }
  {
    /* No share leaves the page 600px wide: a page whose width moves a screen pixel at a time is 599px, then 601px. */
    const groupOf = (s) => 1 + (s < 0.5493 ? 599 : 601);
    const scaled = fakeWindow({ area: 1095, dot: 1.44, per: 1, start: 1092, groupOf, together: true });
    const got = await room.widthTo(scaled.t, scaled.f, 600);
    eq([got.width, got.tried.map((x) => x.page), got.scaled, got.screen], [601, [599, 599, 601, 599, 601], true, 1.44],
      'widthTo: in a window drawn at another scale, where no share leaves the page the width asked, it gives back the width it got, that the window is drawn at another scale and its screen pixel in page pixels');
    const zoomed = fakeWindow({ area: 1095, dot: 1.44, start: 1092, groupOf, together: true });
    const was = await room.widthTo(zoomed.t, zoomed.f, 600);
    eq([was.width, was.scaled, was.screen], [601, false, 1.44], 'widthTo: in a window zoomed out it gives back that the window is not drawn at another scale');
  }
  {
    const { w, f, t } = fakeWindow({ dot: 1.44, over: -1.00245, start: 1092 });
    const got = await room.widthTo(t, f, 393);
    eq([got.width, got.tried, w.layouts], [0, [], []], 'widthTo: a window zoomed out still takes no page more than a pixel wider than its frame, and lays nothing out');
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
