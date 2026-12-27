// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under a narrow message box (400 pixels or less, chat/media/composer-fit.js) is already fitted on the first
 * frame that shows a change, for test/vscode/chat/run.js, in the Dark 2026 and Light 2026 themes. The page is read on
 * every frame (lib/frame-rows.js) while its tab is made 393, 300, 262, 346 and again 393 pixels wide by sizing its
 * editor group beside an empty one (as dragging the sash between them does), and while a sub-agent's row comes into the
 * log, which adds the sub-agent filter to the row as the page draws in an animation frame. While the page keeps a width
 * and the filter stays as it is, the row keeps its shape: on no frame does it have a line too many, the send button off
 * its line, a part cut short or other steps, to change on the next frame. composer-fit.js fits the row in the resize
 * event's frame and in the microtask after its parts change. Then the box alone is made narrower twice and wide again,
 * the page keeping its width, as a part beside the box taking room does: the box's ResizeObserver does not fit the row
 * itself (fitted there, it would resize the bottom bar and the log after their observers were told of them for the
 * frame, and the browser would report "ResizeObserver loop completed with undelivered notifications"), and the row is
 * fitted two frames on to what a fitting from scratch gives at that width. The page reports no such loop meanwhile: a
 * part changed in that round, as the channel picker, squeezed with the box, sets its room in its own observer
 * (pick-room.js), is left by the row's mutation observer to the same fitting on the next frame.
 *
 *   Codex      the stand-in app-server (test/fake-codex-app-server.js with the turns of lib/cx-composer-steady.js), after
 *              a first turn
 *   Claude     a new conversation on the stand-in claude program (lib/t7-bg-kit.js)
 *   OpenCode   a new conversation on the fake backend
 *
 * The test posts the sub-agent's row to the page the way the host posts an update. The layout, the theme and the Codex
 * channels go back as they were, and each tab closes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const FR = require('./frame-rows');
const SB = require('./steady-begun');
const kit = require('./t7-bg-kit');
const vm = require('../../../../chat/src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const STEADY = path.join(__dirname, 'cx-composer-steady.js');
const EDITOR = '#workbench\\.parts\\.editor';
const CHANNEL = 'Narrow row stand-in';
/* The prefix that makes the stand-in play a message's turn one line at a time (cx-composer-steady.js handle()). */
const WORD = 'Hold steady';
const THEMES = Object.freeze([['Dark 2026', 'dark'], ['Light 2026', 'light']]);
/* The page's widths, each inside the narrow box, the first and last the same. */
const WIDTHS = Object.freeze([393, 300, 262, 346, 393]);
/* The frames read at each width and after the sub-agent's row comes. */
const FRAMES = 40;

/* The update the host sends for a sub-agent call row with id `id` in an `engine` conversation. */
function agentRow(engine, id) {
  const now = Date.now();
  const s = vm.reduceAll([
    { type: 'turnStart', turnId: `${id}-turn`, at: now - 5000 },
    { type: 'toolCall', id: `${id}-task`, name: engine === 'claude' ? 'Agent' : 'task', input: { description: 'Look through the notes', prompt: 'Look through notes.txt for the retry delay.', subagent_type: 'general' }, at: now - 4000 },
    { type: 'subagent', childId: `${id}-child`, title: 'Look through the notes', status: 'running', toolId: `${id}-task`, at: now - 3000, event: { type: 'text', delta: 'Reading the notes.' } },
  ], vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), now);
  const item = vm.toView(s).items.find((x) => x.kind === 'tool' && x.child);
  return item ? { ...item, id } : null;
}

/* In the page: the box alone (#dock's max-width) made 60 and 100 pixels narrower and then as wide as it was, the page
   keeping its width. For each width, read by an observer of the box made after composer-fit.js's: whether the row was
   fitted while the observers were told of the width (a probe value of data-fit on the box, which a fitting takes off),
   and the first change made to the row meanwhile. composer-fit.js's own observer is told before the observers of the
   scripts loaded after it, so a row it fits itself has the fitting's own marks (OWN_MARKS) as that first change; a row
   fitted after another part's change (pick-room.js setting the channel picker's room in its own observer, which
   composer-fit.js's mutation observer fits in the microtask after) has that part's change first, and a row not fitted
   at all (the probe still there) can have another script's mark first (codex-chrome.js on a Codex page). Then whether
   it was
   fitted two frames later, and whether a fitting from scratch (a change of the row's style) leaves its steps as they
   were. With the "ResizeObserver loop" errors the page reported meanwhile, or null where the box is not there or holds
   data-fit. */
async function boxAlone() {
  const dock = document.getElementById('dock'), composer = document.getElementById('composer'), tools = document.getElementById('tools');
  if (!dock || !composer || !tools || composer.dataset.fit !== undefined) return null;
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const steps = () => ['fit', 'squeeze', 'lowered', 'mapUp', 'mapOff', 'turnOff'].map((k) => `${k}=${tools.dataset[k] === undefined ? '-' : tools.dataset[k]}`)
    .concat(`box=${composer.dataset.fit === undefined ? '-' : composer.dataset.fit}`).join(' ');
  const OWN_MARKS = ['tools data-fit', 'tools data-squeeze', 'tools data-lowered', 'tools data-map-up', 'tools data-map-off', 'tools data-turn-off', 'composer data-fit'];
  const nameOf = (r) => `${r.target === composer ? 'composer' : r.target === tools ? 'tools' : (r.target.id || (r.target.getAttribute && r.target.getAttribute('class')) || r.target.nodeName)} ${r.type === 'attributes' ? r.attributeName : r.type}`;
  const loops = [];
  const hear = (e) => { const m = String(e.message || (e.error && e.error.message) || ''); if (/ResizeObserver loop/.test(m)) loops.push(m); };
  window.addEventListener('error', hear);
  const old = dock.style.maxWidth;
  const was = composer.clientWidth;
  const page = innerWidth;
  const runs = [];
  try {
    await frame(); await frame();
    for (const to of [was - 60, was - 100, 0]) {
      runs.push(await new Promise((done) => {
        let seen = null;
        const changes = [];
        const mo = new MutationObserver((list) => { changes.push(...list); });
        mo.observe(composer, { attributes: true, attributeFilter: ['data-fit'] });
        mo.observe(tools, { subtree: true, childList: true, characterData: true, attributes: true });
        const ro = new ResizeObserver(() => {
          if (seen) return;
          changes.push(...mo.takeRecords());
          mo.disconnect();
          const first = changes.length ? nameOf(changes[0]) : '';
          const inObserver = composer.dataset.fit !== 'probe';
          seen = { width: composer.clientWidth, page: innerWidth, inObserver, first, byBox: inObserver && OWN_MARKS.includes(first) };
          frame().then(frame).then(() => {
            ro.disconnect();
            const later = composer.dataset.fit !== 'probe';
            if (!later) delete composer.dataset.fit;
            const got = steps();
            tools.style.setProperty('--box-alone', String(to));
            Promise.resolve().then(() => {
              const fresh = steps();
              tools.style.removeProperty('--box-alone');
              done({ ...seen, later, got, fresh });
            });
          });
        });
        requestAnimationFrame(() => {
          composer.dataset.fit = 'probe';
          dock.style.maxWidth = to ? `${to}px` : old;
          mo.takeRecords();
          ro.observe(composer);
        });
      }));
    }
    await frame(); await frame();
  } finally {
    dock.style.maxWidth = old;
    if (composer.dataset.fit === 'probe') delete composer.dataset.fit;
    window.removeEventListener('error', hear);
  }
  return { page, was, runs, loops };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, sleep } = t;
  const { setting } = require('./window').helpers(call);
  const setTheme = (name) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const themeWas = await call('const i = vscode.workspace.getConfiguration("workbench").inspect("colorTheme"); return i ? i.globalValue : undefined;').catch(() => undefined);
  const channelsWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;').catch(() => undefined);
  await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  const all = await page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
  try {
    for (const [theme, look] of THEMES) {
      await setTheme(theme);
      await sleep(500);
      for (const [agent, engine] of [['Codex', 'codex'], ['Claude Code', 'claude'], ['OpenCode', 'opencode']]) {
        const opened = await open(t, agent, look, setting);
        if (!opened) continue;
        try {
          await watch(t, { ...opened, agent, engine, theme, look, all });
        } finally {
          await opened.close();
          await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
          await sleep(500);
        }
      }
    }
  } finally {
    await setting('agentTower.chat.codex.channels', channelsWas === undefined ? null : channelsWas).catch(() => {});
    await setTheme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await sleep(300);
  }
  check(true, 'narrow-row-frames: the layout, the theme and the Codex channels are put back as they were');
}

/* Closes the chat tab in front. */
const closeChat = (call) => call(`const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
  if (tab && tab.input instanceof vscode.TabInputCustom && tab.input.viewType === "agentTower.chat.chat") await vscode.window.tabGroups.close(tab);
  return true;`).catch(() => false);

/* A new page of `agent`'s: { f: its frame, refind(), close() }, or null after a failed check that says why. */
async function open(t, agent, look, setting) {
  const { page, call, check, until, sleep, frameWith } = t;
  if (agent === 'Claude Code') {
    const c = await kit.conversation(t, `narrow-row-frames-${look}`);
    return c ? { f: c.f, refind: () => c.refind(10000), close: () => c.close() } : null;
  }
  const sel = `body[data-agent="${agent}"] #input`;
  const find = () => until(async () => {
    const f = await frameWith(page, sel, 30000);
    return f && (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
  }, 30000);
  if (agent === 'OpenCode') {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newConversation"); return true;').catch(() => {});
    await sleep(1000);
    const f = await find();
    if (!check(!!f, `OpenCode, ${look}: a new OpenCode page opens`)) return null;
    return { f, refind: find, close: () => closeChat(call) };
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'narrow-row-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: STEADY, FAKE_CODEX_STEADY: ctl } }]);
  await sleep(500);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
  const close = async () => { await closeChat(call); fs.rmSync(dir, { recursive: true, force: true }); };
  let f = await find();
  if (!check(!!f, `Codex, ${look}: a Codex page opens through the stand-in channel`)) { await close(); return null; }
  /* The first message of a new conversation starts its thread and loads the page again; its turn ends at once, the
     line that ends it written once the stand-in has started the turn (lib/steady-begun.js). */
  const before = SB.begun(ctl);
  await f.fill('#input', `${WORD}, first`);
  await f.press('#input', 'Enter');
  await until(async () => { const x = await find(); return x && (await x.evaluate(() => document.body.dataset.status !== 'idle').catch(() => false)) ? x : null; }, 30000);
  await SB.startedAfter(until, ctl, before);
  fs.appendFileSync(ctl, 'end\n');
  f = await until(async () => { const x = await find(); return x && (await x.evaluate(() => document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes('Hold steady, first')).catch(() => false)) ? x : null; }, 30000);
  if (!check(!!f, `Codex, ${look}: a first turn runs and ends`)) { await close(); return null; }
  return { f, refind: find, close };
}

/* Reads the page while its tab is set to each width in WIDTHS and a sub-agent's row comes, and checks the row's shape.
   */
async function watch(t, o) {
  const { call, check, shot, until, sleep } = t;
  const who = `${o.agent}, ${o.theme}`;
  let f = o.f;
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const widthNow = () => f.evaluate(() => innerWidth).catch(() => 0);
  /* The page's width once two reads 300 ms apart agree, so a layout counts as done only when it has settled. */
  const settled = async () => {
    let last = 0;
    return await until(async () => { const v = await widthNow(); const same = v > 0 && v === last; last = v; return same ? v : null; }, 15000, 300) || last;
  };
  /* Sizes the editor group until the page is `want` wide, in at most five tries. */
  const widthTo = async (want) => {
    let share = o.all > 0 ? Math.min(0.85, Math.max(0.1, want / o.all)) : 0.3;
    let w = 0;
    for (let i = 0; i < 5; i++) {
      await layout(share);
      w = await settled();
      if (w && Math.abs(w - want) <= 3) break;
      if (w) share = Math.min(0.85, Math.max(0.05, share * want / w));
    }
    return w && Math.abs(w - want) <= 4 ? w : 0;
  };
  const frames = async (n) => { const at = await f.evaluate(FR.rowsCount).catch(() => -1); return at >= 0 && !!(await until(() => f.evaluate(FR.rowsCount).then((c) => (c >= at + n ? c : null)).catch(() => null), 10000)); };
  if (!check(!!(await widthTo(WIDTHS[0])), `${who}: the page is made ${WIDTHS[0]}px wide`, await widthNow())) return;
  f = (await o.refind()) || f;
  await sleep(800);
  if (!check(!!(await f.evaluate(FR.startRows).catch(() => false)), `${who}: the page is read on every frame`)) return;
  const widths = [];
  let read = await frames(FRAMES);
  for (const want of WIDTHS.slice(1)) {
    await f.evaluate(FR.rowsMark, `to ${want}px`).catch(() => -1);
    const w = await widthTo(want);
    widths.push(w);
    read = read && w > 0 && (await frames(FRAMES));
  }
  check(read && widths.every((w) => w > 0 && w <= 400), `${who}: the page goes through ${WIDTHS.slice(1).join(', ')} pixels, all of them 400 or less, and is read on every frame`, widths);
  await f.evaluate(FR.rowsMark, 'sub-agent').catch(() => -1);
  const row = agentRow(o.engine, `nrf-agent-${o.look}`);
  await f.evaluate((item) => window.postMessage({ type: 'update', items: [item], now: Date.now() }, '*'), row).catch(() => {});
  const sub = await until(() => f.evaluate(() => { const b = document.getElementById('subBtn'); return b && !b.hidden && b.getClientRects().length > 0 ? true : null; }).catch(() => null), 10000);
  check(!!sub, `${who}: a sub-agent row in the log adds the sub-agent filter to the buttons under the box`);
  await frames(FRAMES);
  const got = (await f.evaluate(FR.rowsStop).catch(() => null)) || [];
  const breaks = FR.shapeBreaks(got);
  const shapes = [...new Set(got.map((s) => `${s.width}px${s.sub ? ' with the filter' : ''}: ${FR.shapeOf(s)}`))];
  console.log(`  note  ${who}: ${got.length} frames; ${shapes.join('; ')}`);
  check(!breaks.filter((b) => !b.sub).length, `${who}: while the tab is resized between narrow widths, the row under the box fits from the first frame at each width`, breaks.filter((b) => !b.sub).slice(0, 4));
  check(!!sub && !breaks.filter((b) => b.sub).length, `${who}: as the sub-agent filter comes into the row, the row fits with it from its first frame`, breaks.filter((b) => b.sub).slice(0, 4));
  /* The frame reader stopped above takes its probe off the page on the next frame; read as it goes, the probe, just
     under the page's body, would be told of on every frame with the box. */
  await sleep(200);
  const alone = await f.evaluate(boxAlone).catch((e) => ({ error: String(e && e.message || e) }));
  const runs = alone && alone.runs || [];
  const narrowed = runs.length === 3 && runs[0].width < alone.was && runs[1].width < runs[0].width && runs[2].width === alone.was && runs.every((r) => r.page === alone.page);
  check(!!alone && !alone.error && narrowed, `${who}: the box alone is made narrower twice and as wide again, the page keeping its width`, alone);
  check(narrowed && runs.every((r) => !r.byBox), `${who}: the box's ResizeObserver does not fit the row itself for a width only the box took`, runs);
  check(narrowed && runs.every((r) => r.later && r.got === r.fresh), `${who}: two frames on, the row is fitted to the box's width, as a fitting from scratch fits it`, runs);
  console.log(`  note  ${who}: with only the box made narrower, the page reported ${alone && alone.loops ? alone.loops.length : '?'} ResizeObserver loop(s); fitted in the observers' round after ${runs.map((r) => (r.inObserver ? r.first || '?' : '-')).join(', ')}`);
  check(narrowed && Array.isArray(alone.loops) && alone.loops.length === 0, `${who}: with only the box made narrower, the page reports no "ResizeObserver loop completed with undelivered notifications"`, alone && alone.loops);
  const part = kit.EDITOR;
  if (o.look === 'dark') {
    if (o.agent === 'Codex') await shot('narrow-row-frames-01-codex-dark', { features: ['narrow-row-frames'], part,
      expect: 'A Codex chat tab about 390 pixels wide beside an empty editor group, in a dark theme, with the first message "Hold steady, first" and a sub-agent row "Look through the notes". Under the message box the narrow row: the model\'s name on a line over the buttons, the sub-agent filter among the buttons, the send button at the right end of the buttons\' line; nothing overlaps and nothing is cut short.' });
    else if (o.agent === 'Claude Code') await shot('narrow-row-frames-02-claude-dark', { features: ['narrow-row-frames'], part,
      expect: 'A new Claude Code chat tab about 390 pixels wide beside an empty editor group, in a dark theme, with a sub-agent row "Look through the notes". Under the message box the narrow row: the model button on a line over the buttons, the sub-agent filter among the buttons, the mode and the send button at the right end of the buttons\' line; nothing overlaps and nothing is cut short.' });
    else await shot('narrow-row-frames-03-opencode-dark', { features: ['narrow-row-frames'], part,
      expect: 'A new OpenCode chat tab about 390 pixels wide beside an empty editor group, in a dark theme, with a sub-agent row "Look through the notes". Under the message box the narrow row: the model\'s name on a line over the buttons, the sub-agent filter among the buttons, the mode and the send button at the right end of the buttons\' line; nothing overlaps and nothing is cut short.' });
  } else {
    if (o.agent === 'Codex') await shot('narrow-row-frames-04-codex-light', { features: ['narrow-row-frames'], part,
      expect: 'The same narrow Codex chat tab in a light theme: the model\'s name over the buttons, the sub-agent filter among them, the send button at the right end of the buttons\' line; nothing overlaps or is cut short.' });
    else if (o.agent === 'Claude Code') await shot('narrow-row-frames-05-claude-light', { features: ['narrow-row-frames'], part,
      expect: 'The same narrow Claude Code chat tab in a light theme: the model button over the buttons, the sub-agent filter among them, the mode and the send button at the right end of the buttons\' line; nothing overlaps or is cut short.' });
    else await shot('narrow-row-frames-06-opencode-light', { features: ['narrow-row-frames'], part,
      expect: 'The same narrow OpenCode chat tab in a light theme: the model\'s name over the buttons, the sub-agent filter among them, the mode and the send button at the right end of the buttons\' line; nothing overlaps or is cut short.' });
  }
}

module.exports = { run, agentRow };
