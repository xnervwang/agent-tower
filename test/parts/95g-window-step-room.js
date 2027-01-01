// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window steps of test/vscode/chat/run.js share one window, so what a step leaves beside the editor area is the
 * room the next one has. Here, on a stand-in of the window: sideLeftAsFound() (test/vscode/chat/lib/editor-room.js)
 * leaves the secondary side bar shown or closed as a step found it, however the step ends, and checks that it did;
 * widthTo() follows a page that is built again while it lays it out, starts from a share it is given, lays out with a
 * step's own layout and returns the share that produced the width; laidOut() reads the width only once the step's own
 * layout is done. And over the step files of test/vscode/chat/lib/: every one that opens a conversation in the side
 * bar leaves the side bar as it found it, Codex's (cx-*) too; and none but Codex's reads a page's width after a layout
 * as soon as it differs from the width before, as soon as it is near the share the group was given, or after a sleep. Then, on
 * a stand-in of the window's chat tabs: however a step ends, ownTabsClosed() (test/vscode/chat/lib/own-tabs.js) closes
 * the chat tabs it opened, found by their ids, leaves the tabs of earlier steps open and puts the
 * editor area back to one group. Last, Codex's step files: every step of test/vscode/chat/run.js that opens a Codex
 * conversation in a tab runs through ownTabsClosed(), except the steps of the listed files, which still close their
 * tabs their own way.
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
function stepFiles(root, { codex = false } = {}) {
  const lib = path.join(root, 'test', 'vscode', 'chat', 'lib');
  return fs.readdirSync(lib).filter((n) => n.endsWith('.js') && (codex || !n.startsWith('cx-')) && n !== 'editor-room.js')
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

  // sideBarAwayFor
  {
    const { w, t, checks } = fakeWindow({ side: true });
    const seen = [];
    const got = await room.sideBarAwayFor(async () => { seen.push(w.side); return 'ran'; })(t);
    eq([got, seen, w.side, w.commands], ['ran', [false], true, ['workbench.action.closeAuxiliaryBar', 'workbench.action.toggleAuxiliaryBar']],
      'sideBarAwayFor: a side bar a step before left shown is closed while the step runs and shown again after it');
    eq(checks.map((c) => c.cond), [true, true], 'sideBarAwayFor: and checks that it closed and that it is left as found');
  }
  {
    const { w, t, checks } = fakeWindow({ side: false });
    const seen = [];
    await room.sideBarAwayFor(async () => { seen.push(w.side); })(t);
    eq([seen, w.side, w.commands, checks.map((c) => c.cond)], [[false], false, [], [true]], 'sideBarAwayFor: with the side bar closed it runs the step and no command');
  }
  {
    const { w, t, checks } = fakeWindow({ side: true });
    const err = await room.sideBarAwayFor(async () => { throw new Error('the step failed'); })(t).then(() => '', (e) => e.message);
    eq([err, w.side, checks.map((c) => c.cond)], ['the step failed', true, [true, true]], 'sideBarAwayFor: a step that fails still finds the side bar shown again after it');
  }
  /* The steps that lay a page in a tab out to a width the side bar would leave no room for. */
  const AWAY = ['float-cover', 'claude-page-steady', 'claude-long-words', 'cx-queue-dock'];
  const libText = (n) => fs.readFileSync(path.join(root, 'test', 'vscode', 'chat', 'lib', `${n}.js`), 'utf8');
  eq(AWAY.filter((n) => !/\bsideBarAwayFor\(run\w*\)/.test(libText(n))), [], 'the steps that lay a page out to a width an open side bar leaves no room for run with it closed (sideBarAwayFor)');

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
  /* Where a step opens the chat's side bar view or a conversation in it: the commands, a Codex conversation's among
     them, or a focus of the view. Session History opens the view to show its list over it, and a TODO comment's link
     starts its conversation there. */
  const OPENS = /newConversationInSidebar|newCodexConversationInSidebar|agentTower\.chat\.openSidebar|viewId\}?\.focus|viewId \+ "\.focus"|arg \+ "\.focus"|sidebarSecondary\.focus|\$\{VIEW\}\.focus|agentTower\.chat\.showHistory|agentTower\.chat\.implementTodo/g;
  const lastOpen = (s) => { let at = -1; for (const m of s.matchAll(OPENS)) at = m.index; return at; };
  /* A step that opens the view in its own window (t.open()) or starts its own VS Code (t.instance()) closes it. */
  const ownWindow = (s) => /await t\.(?:open\(\)|instance\()/.test(s) && !/new(?:Codex)?ConversationInSidebar/.test(s.replace(/w\.call\([^\n]*/g, ''));
  /* Leaves the side bar as it found it through lib/editor-room.js, or closes it after the last place it opens it. */
  const puts = (s) => /sideLeftAsFound|sideKept|sideBarAway/.test(s) || s.lastIndexOf('closeAuxiliaryBar') > lastOpen(s);
  eq(stepFiles(root, { codex: true }).filter((f) => lastOpen(f.text) >= 0 && !ownWindow(f.text) && !puts(f.text)).map((f) => f.name), [],
    'every step file that opens a conversation in the side bar, Codex\'s too, leaves the side bar as it found it');
  const weak = [
    ['reads the width as soon as it differs from the one before', /\b(?:n|fw|x|w|v) !== was\b|\.view !== before\b|width - before\) > 0\.5/],
    ['reads the width as soon as it is near the share the group was given', /share \* area \* 0\.2|area \* share \* 0\.2|area \* share\) < 30/],
    ['sleeps after a layout instead of waiting for it to be done', /await layout\([^\n]*\);\n\s*await sleep\(/],
  ];
  for (const [what, re] of weak) {
    eq(files.filter((f) => /setEditorLayout/.test(f.text) && re.test(f.text)).map((f) => f.name), [], `no step file but Codex's that lays out the editor area ${what}`);
  }
  // ownTabsClosed
  const own = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'own-tabs.js'));
  /* The window's chat tabs, each named by the id it opened with and with `shows` set to the conversation its page
     displays; and how many editor groups the editor area has. The tabs of `stuck` do not close. */
  const tabWindow = (ids, { stuck = [] } = {}) => {
    const w = { tabs: ids.map((id) => ({ id, shows: id })), groups: 1, closed: [], single: 0 };
    const call = async (body, arg) => {
      if (/editorLayoutSingle/.test(body)) { w.single++; w.groups = 1; return w.groups; }
      if (/tabGroups\.close\(/.test(body)) {
        const gone = w.tabs.filter((x) => arg.includes(x.id) && !stuck.includes(x.id));
        w.closed.push(...gone.map((x) => x.id));
        w.tabs = w.tabs.filter((x) => !gone.includes(x));
        return gone.length;
      }
      if (/uri\.path\.split/.test(body)) return w.tabs.map((x) => x.id);
      if (/tabGroups\.all\.length/.test(body)) return w.groups;
      throw new Error(`a call the stand-in does not answer: ${body}`);
    };
    const checks = [];
    const check = (cond, what, data) => { checks.push({ cond: !!cond, what, data }); return !!cond; };
    return { w, t: { call, check }, checks, open: (id) => { w.tabs.push({ id, shows: id }); return w.tabs[w.tabs.length - 1]; } };
  };
  {
    const { w, t, checks, open } = tabWindow(['left-before']);
    const got = await own.ownTabsClosed(async (x) => {
      const tab = open('waited');
      tab.shows = 'started';
      w.groups = 2;
      if (!x.check(false, 'a check of the step')) return 'early';
      return 'done';
    })(t);
    eq([got, w.tabs.map((x) => x.id), w.closed, w.groups, checks.map((c) => c.cond)], ['early', ['left-before'], ['waited'], 1, [false, true]],
      'ownTabsClosed: a step that returns early after a failed check has its tab closed by the id it opened with, even though another conversation took over the page, and the editor area is one group again');
  }
  {
    const { w, t, checks, open } = tabWindow([]);
    const err = await own.ownTabsClosed(async () => { open('one'); open('two'); throw new Error('the step failed'); })(t).then(() => '', (e) => e.message);
    eq([err, w.tabs, w.closed, checks.map((c) => c.cond)], ['the step failed', [], ['one', 'two'], [true]], 'ownTabsClosed: a step that throws has its tabs closed too, and the error still reaches the caller');
  }
  {
    const { w, t, checks, open } = tabWindow(['left-before']);
    await own.ownTabsClosed(async (x) => { open('mine'); await own.closeChatTabs(x.call, ['mine']); })(t);
    eq([w.tabs.map((x) => x.id), w.single, checks.map((c) => [c.cond, c.data.opened])], [['left-before'], 0, [[true, []]]],
      'ownTabsClosed: after a step that closed its own tab, nothing is closed and a single group is left alone');
  }
  {
    const { w, t, checks, open } = tabWindow([], { stuck: ['kept'] });
    await own.ownTabsClosed(async () => { open('kept'); })(t);
    eq([w.tabs.map((x) => x.id), checks.map((c) => [c.cond, c.data.left])], [['kept'], [[false, ['kept']]]], 'ownTabsClosed: a tab that does not close fails the check, which names it');
  }
  {
    const { w, t, checks, open } = tabWindow([]);
    const extra = [];
    await own.ownTabsClosed(async () => { open('plan-step'); }, async (c) => { extra.push(c === t.call); })(t);
    eq([extra, w.tabs, checks.map((c) => c.cond)], [[true], [], [true]], 'ownTabsClosed: what else the step opens is closed first, by the function given for it');
  }
  {
    const { w, t, checks, open } = tabWindow([]);
    const got = await own.ownTabsClosed(async (x, part) => { open('with-part'); return part; })(t, 'cx-compare-work-items');
    eq([got, w.tabs, checks.map((c) => c.cond)], ['cx-compare-work-items', [], [true]],
      'ownTabsClosed: the step gets the arguments it was called with after t, as cx-compare-work-items gets its share of the cases');
  }
  {
    const { w, t, open } = tabWindow(['left-before']);
    const had = await own.chatTabs(t.call);
    open('a');
    open('b');
    const left = await own.closeNew(t.call, had);
    eq([left, w.tabs.map((x) => x.id)], [[], ['left-before']], 'closeNew: the chat tabs opened since the ids were read close, the others stay');
  }

  // The Codex step files.
  const cxLib = path.join(root, 'test', 'vscode', 'chat', 'lib');
  const runText = fs.readFileSync(path.join(root, 'test', 'vscode', 'chat', 'run.js'), 'utf8');
  /* The names run.js binds a Codex step file to at its top, and its steps that call a function of such a file, either
     way: the step's name, the file and the function; and so the steps with files in steps/, whose run() makes that
     call, the file required in it or bound to a name at its top. */
  const boundTo = Object.fromEntries([...runText.matchAll(/\bconst (\w+) = require\('\.\/lib\/(cx-[\w-]+)'\)/g)].map((m) => [m[1], m[2]]));
  const stepsDir = path.join(root, 'test', 'vscode', 'chat', 'steps');
  const cxSteps = [...runText.matchAll(/\bstep\('([\w-]+)'\)\) await (?:require\('\.\/lib\/(cx-[\w-]+)'\)|(\w+))\.(\w+)\(/g)]
    .map((m) => ({ step: m[1], file: m[2] || boundTo[m[3]], fn: m[4] }))
    .concat(fs.readdirSync(stepsDir).filter((n) => n.endsWith('.js')).flatMap((n) => {
      const text = fs.readFileSync(path.join(stepsDir, n), 'utf8');
      const bound = Object.fromEntries([...text.matchAll(/\bconst (\w+) = require\('\.\.\/lib\/(cx-[\w-]+)'\)/g)].map((m) => [m[1], m[2]]));
      const m = /\brun: \([^)]*\) => (?:require\('\.\.\/lib\/(cx-[\w-]+)'\)|(\w+))\.(\w+)\(/.exec(text);
      return m ? [{ step: n.slice(0, -3), file: m[1] || bound[m[2]], fn: m[3] }] : [];
    })).filter((x) => x.file);
  const cxText = (f) => fs.readFileSync(path.join(cxLib, `${f}.js`), 'utf8');
  /* Where a file opens a Codex conversation in a tab: a new one, one opened again by its id, or a page through the
     helpers of lib/cx-timeline-rows.js and lib/cx-composer.js. */
  const OPENS_TAB = /agentTower\.chat\.newCodexConversation|agentTower\.chat\.openConversation|\bcodexPage\(t\b|\bopenCodex\(t\b/;
  /* Whether the file gives function `fn` to run.js through ownTabsClosed, alone or inside another wrapper. Its exports
     are the last `module.exports = {` the file has: one before it may be the text of a module it writes for the
     stand-in app-server (lib/cx-winsandbox.js). */
  const throughOwn = (text, fn) => {
    const m = [...text.matchAll(/\nmodule\.exports = \{([\s\S]*?)\};/g)].pop();
    return !!m && new RegExp(`(?:^|[\\s,{])${fn}: [^,]*\\bownTabsClosed\\(`).test(m[1]);
  };
  /* The files whose steps still close the tabs they open their own way, each in a finally of its own, after the last
     check only, or by their place among the tabs, rather than through ownTabsClosed. A file moved over to it leaves
     the list. */
  const OWN_WAY = ['cx-apprmenu', 'cx-ask-live', 'cx-bgstop', 'cx-channel-options', 'cx-chrome', 'cx-configopen', 'cx-cx101menu', 'cx-cx101misc',
    'cx-cx101settings', 'cx-cx101shared', 'cx-cx101shared2', 'cx-cx101shared3', 'cx-cx101shared4', 'cx-cx101shared7', 'cx-cx101shared8',
    'cx-goalpill', 'cx-hiddenmodel', 'cx-judge', 'cx-jumps', 'cx-mapquiet', 'cx-queue-reload-official', 'cx-reopentime', 'cx-rowtime', 'cx-scope',
    'cx-subrow', 'cx-winsandbox-official'];
  eq([cxSteps.length > 60, cxSteps.some((x) => x.step === 'cx-compare' && x.file === 'cx-compare')], [true, true],
    'the steps of run.js that run a Codex step file are found, including those that call it by another name');
  const cxFiles = fs.readdirSync(cxLib).filter((n) => /^cx-[\w-]+\.js$/.test(n)).map((n) => n.slice(0, -3));
  eq(cxFiles.filter((f) => !OWN_WAY.includes(f) && OPENS_TAB.test(cxText(f)) && !cxSteps.some((x) => x.file === f)), [],
    'each Codex step file that opens a conversation in a tab, other than the listed ones, is run by a step of run.js found here');
  eq(cxSteps.filter((x) => !OWN_WAY.includes(x.file) && OPENS_TAB.test(cxText(x.file)) && !throughOwn(cxText(x.file), x.fn)).map((x) => x.step), [],
    'each Codex step that opens a conversation in a tab, other than those of the listed files, runs through ownTabsClosed (lib/own-tabs.js)');
  eq(OWN_WAY.filter((f) => !cxFiles.includes(f) || !OPENS_TAB.test(cxText(f)) || /\bownTabsClosed\(/.test(cxText(f))), [],
    'each file listed still opens a Codex conversation in a tab, and none of its steps runs through ownTabsClosed yet');
};
