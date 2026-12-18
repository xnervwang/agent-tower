// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window steps of test/vscode/chat/run.js share one window, so what a step leaves beside the editor area is the room
 * the next one has. Here, on a stand-in of the window: sideLeftAsFound() (test/vscode/chat/lib/editor-room.js) leaves
 * the secondary side bar shown or closed as a step found it, however the step ends, and checks that it did; widthTo()
 * follows a page that is built again while it lays it out, starts from a share it is given, lays out with a step's own
 * layout and gives back the share that left the width; laidOut() reads the width a step's own layout leaves only once
 * it is done. And over the step files of test/vscode/chat/lib/ but Codex's (cx-*): every one that
 * opens a conversation in the side bar leaves the side bar as it found it, and none reads a page's width after a layout
 * as soon as it differs from the width before, as soon as it is near the share the group was given, or after a sleep.
 */
const fs = require('fs');
const path = require('path');

/* A window whose editor area is `area` pixels wide: a layout gives the chat's group its share at once, and the webview's
   frame follows after `lag` reads, the page one read after that by way of a width halfway. `frames` is how many times
   the page is built again; a page built again replaces the one before after the first read of a layout. */
function fakeWindow({ area = 1088, lag = 2, start = 393, side = false, rebuild = false } = {}) {
  const w = { area, group: start + 1, frame: start, page: start, pending: null, side, layouts: [], commands: [], built: 1, painted: 0,
    groupH: 740, frameH: 700, pageH: 700, pendingH: null };
  const main = { parentFrame: () => null };
  /* The height follows its group as the width does: the frame `lag` reads late, the page by way of a height halfway. */
  const stepH = () => {
    const p = w.pendingH;
    if (!p) return;
    p.reads++;
    if (p.reads <= lag) return;
    if (w.frameH !== w.groupH - 40) { w.frameH = w.groupH - 40; return; }
    if (!p.passed) { p.passed = true; w.pageH = Math.round((w.pageH + w.frameH) / 2); return; }
    w.pageH = w.frameH;
    w.pendingH = null;
  };
  const step = () => {
    stepH();
    const p = w.pending;
    if (!p) return;
    p.reads++;
    if (rebuild && p.reads === 1) { w.built++; current = frameOf(w.built); }
    if (p.reads <= lag) return;
    if (w.frame !== w.group - 1) { w.frame = w.group - 1; return; }
    if (!p.passed) { p.passed = true; w.page = Math.round((w.page + w.frame) / 2); return; }
    w.page = w.frame;
    w.pending = null;
  };
  const frameOf = (n) => {
    const outer = { parentFrame: () => main, frameElement: async () => ({ boundingBox: async () => { step(); return { x: 400, y: 80, width: w.frame, height: w.frameH }; } }) };
    return {
      n, parentFrame: () => outer, isDetached: () => n !== w.built,
      evaluate: async (fn) => {
        if (n !== w.built) throw new Error('Frame was detached');
        if (/requestAnimationFrame/.test(String(fn))) { w.painted++; return true; }
        if (/innerHeight/.test(String(fn))) return [w.page, w.pageH];
        return w.page;
      },
    };
  };
  let current = frameOf(1);
  const page = {
    evaluate: async (fn, arg) => {
      /* The window is not zoomed, so a screen pixel and a page pixel are the same size (lib/screen-px.js). */
      if (typeof fn === 'function' && /devicePixelRatio/.test(String(fn))) return 1;
      if (typeof arg === 'string' && arg.includes('auxiliarybar')) return w.side;
      if (typeof arg === 'string') return w.area;
      if (fn && fn.name === 'groupBoxAt') return { width: w.group, height: w.groupH };
      return w.group;
    },
  };
  /* The chat's group `high` of the editor area's height, 900px high. */
  const layHigh = (high) => {
    const g = Math.round(high * 900);
    if (g !== w.groupH) { w.groupH = g; w.pendingH = { reads: 0, passed: false }; }
  };
  const lay = (share) => {
    w.layouts.push(share);
    const g = Math.min(Math.round(share * w.area), w.area - 220);
    if (g !== w.group) { w.group = g; w.pending = { reads: 0, passed: false }; }
  };
  const call = async (body, arg) => {
    w.commands.push(body.match(/executeCommand\("([^"]+)"/)[1]);
    if (/setEditorLayout/.test(body)) lay(arg);
    else if (/closeAuxiliaryBar/.test(body)) w.side = false;
    else if (/toggleAuxiliaryBar/.test(body)) w.side = !w.side;
    return true;
  };
  /* until() of the window steps without the clock: a test tried again at once, up to a number of times. */
  const until = async (test) => { for (let i = 0; i < 200; i++) { const v = await test(); if (v) return v; } return null; };
  const checks = [];
  const check = (cond, what, data) => { checks.push({ cond: !!cond, what, data }); return !!cond; };
  return { w, lay, layHigh, frame: () => current, t: { page, call, until, check }, checks };
}

/* The step files of the chat window test but Codex's, with their text. */
function stepFiles(root) {
  const lib = path.join(root, 'test', 'vscode', 'chat', 'lib');
  return fs.readdirSync(lib).filter((n) => n.endsWith('.js') && !n.startsWith('cx-') && n !== 'editor-room.js')
    .map((n) => ({ name: n, text: fs.readFileSync(path.join(lib, n), 'utf8') }));
}

module.exports = async ({ eq, root }) => {
  const room = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'editor-room.js'));

  // sideLeftAsFound
  {
    const { w, t, checks } = fakeWindow({ side: false });
    const run = room.sideLeftAsFound(async (x) => { await x.call('return vscode.commands.executeCommand("workbench.action.toggleAuxiliaryBar");'); return 'ran'; });
    const got = await run(t);
    eq([got, w.side, w.commands], ['ran', false, ['workbench.action.toggleAuxiliaryBar', 'workbench.action.closeAuxiliaryBar']],
      'sideLeftAsFound: a step that found the side bar closed and opened it leaves it closed again');
    eq(checks.map((c) => [c.cond, c.what]), [[true, 'the secondary side bar is left as the step found it, closed']], 'sideLeftAsFound: and checks that it is');
  }
  {
    const { w, t, checks } = fakeWindow({ side: true });
    await room.sideLeftAsFound(async (x) => { await x.call('return vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar");'); })(t);
    eq([w.side, w.commands.slice(1), checks.map((c) => c.cond)], [true, ['workbench.action.toggleAuxiliaryBar'], [true]],
      'sideLeftAsFound: one that found it shown and closed it shows it again');
  }
  {
    const { w, t, checks } = fakeWindow({ side: false });
    await room.sideLeftAsFound(async () => {})(t);
    eq([w.side, w.commands, checks.map((c) => c.cond)], [false, [], [true]], 'sideLeftAsFound: one that leaves the side bar alone runs no command');
  }
  {
    const { w, t, checks } = fakeWindow({ side: false });
    const run = room.sideLeftAsFound(async (x) => { await x.call('return vscode.commands.executeCommand("workbench.action.toggleAuxiliaryBar");'); throw new Error('the step failed'); });
    const err = await run(t).then(() => '', (e) => e.message);
    eq([err, w.side, checks.map((c) => c.cond)], ['the step failed', false, [true]], 'sideLeftAsFound: a step that fails on the way still leaves the side bar closed, and the failure goes on');
  }
  {
    const { t, checks } = fakeWindow({ side: false });
    t.call = async () => true;
    const real = t.page.evaluate;
    let shown = false;
    t.page.evaluate = async (fn, arg) => (typeof arg === 'string' && arg.includes('auxiliarybar') ? shown : real(fn, arg));
    await room.sideLeftAsFound(async () => { shown = true; })(t);
    eq(checks.map((c) => [c.cond, c.data]), [[false, { found: 'closed', now: 'shown' }]], 'sideLeftAsFound: a side bar that will not close fails the check, saying how it was found and how it is');
  }

  // widthTo and laidOut
  {
    const { w, frame, t } = fakeWindow({ rebuild: true });
    const got = await room.widthTo(t, () => frame(), 600);
    eq([got.width, w.built > 1, w.painted], [600, true, 1], 'widthTo: given a function that finds the page again, it lands on the width while the page is built again, then waits for it to draw');
  }
  {
    const { w, frame, t } = fakeWindow({ rebuild: true });
    const got = await room.widthTo(t, frame(), 600);
    eq(got.width, 0, 'widthTo: given the page itself, one built again gives no width rather than a wrong one');
    eq(w.painted, 0, 'widthTo: and nothing is waited for to draw');
  }
  {
    const { w, frame, lay, t } = fakeWindow();
    const own = [];
    const got = await room.widthTo(t, frame(), 500, { start: 0.3, least: 0.1, most: 0.6, layout: async (s) => { own.push(s); lay(s); } });
    eq([got.width, own[0], w.commands], [500, 0.3, []], 'widthTo: it starts from the share given and lays out with the step\'s own layout only');
    eq(got.share, own[own.length - 1], 'widthTo: and gives back the share that left the page that wide');
  }
  {
    const { frame, lay, t } = fakeWindow({ area: 2000 });
    const got = await room.widthTo(t, frame(), 100, { least: 0.1, layout: async (s) => lay(s) });
    eq(got.tried[0].share, 0.1, 'widthTo: the share never under the least given');
  }
  {
    const { w, frame, lay, t } = fakeWindow({ lag: 3 });
    const got = await room.laidOut(t, frame(), async () => lay(0.5));
    eq([got, w.page, w.painted], [543, 543, 1], 'laidOut: the width a step\'s own layout leaves, read once the frame has followed the group and the page the frame, not on the way');
  }
  {
    const { w, frame, layHigh, t } = fakeWindow({ lag: 3 });
    const seen = [];
    const real = frame().evaluate;
    const f = frame();
    f.evaluate = async (fn) => { const v = await real(fn); if (Array.isArray(v)) seen.push(v[1]); return v; };
    const got = await room.laidOut(t, f, async () => layHigh(0.6), 10000, { high: true });
    eq([got > 0, w.pageH, w.frameH, w.painted], [true, 500, 500, 1], 'laidOut with high: done once the frame has followed its group\'s new height and the page the frame');
    eq(seen.includes(600), true, 'laidOut with high: the page passed through a height on its way, which was not taken for the one laid out');
  }
  {
    const { w, frame, t } = fakeWindow();
    const got = await room.laidOut(t, frame(), async () => {}, 10000, { high: true });
    eq([got, w.painted], [w.page, 1], 'laidOut with high: a layout that changes nothing is done at once');
  }

  // The step files.
  const files = stepFiles(root);
  /* Where a step opens the chat's side bar view or a conversation in it: the commands, or a focus of the view. */
  const OPENS = /newConversationInSidebar|agentTower\.chat\.openSidebar|viewId\}?\.focus|viewId \+ "\.focus"|arg \+ "\.focus"|sidebarSecondary\.focus|\$\{VIEW\}\.focus/g;
  const lastOpen = (s) => { let at = -1; for (const m of s.matchAll(OPENS)) at = m.index; return at; };
  /* A step that opens the view in a window of its own (t.open()) or a VS Code of its own (t.instance()) closes it. */
  const ownWindow = (s) => /await t\.(?:open\(\)|instance\()/.test(s) && !/newConversationInSidebar/.test(s.replace(/w\.call\([^\n]*/g, ''));
  /* Leaves the side bar as it found it through lib/editor-room.js, or closes it after the last place it opens it. */
  const puts = (s) => /sideLeftAsFound|sideKept|sideBarAway/.test(s) || s.lastIndexOf('closeAuxiliaryBar') > lastOpen(s);
  eq(files.filter((f) => lastOpen(f.text) >= 0 && !ownWindow(f.text) && !puts(f.text)).map((f) => f.name), [],
    'every step file but Codex\'s that opens a conversation in the side bar leaves the side bar as it found it');
  const weak = [
    ['reads the width as soon as it differs from the one before', /\b(?:n|fw|x|w|v) !== was\b|\.view !== before\b|width - before\) > 0\.5/],
    ['reads the width as soon as it is near the share the group was given', /share \* area \* 0\.2|area \* share \* 0\.2|area \* share\) < 30/],
    ['sleeps after a layout instead of waiting for it to be done', /await layout\([^\n]*\);\n\s*await sleep\(/],
  ];
  for (const [what, re] of weak) {
    eq(files.filter((f) => /setEditorLayout/.test(f.text) && re.test(f.text)).map((f) => f.name), [], `no step file but Codex's that lays out the editor area ${what}`);
  }
};
