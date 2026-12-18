// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under a narrow message box (400 pixels or less, chat/media/composer-fit.js) is drawn fitted on the first
 * frame that shows a change, for test/vscode/chat/run.js, on each agent's page, in Dark 2026 and in Light 2026. The page
 * is read on every frame (lib/frame-rows.js) while its tab is made 393, 300, 262, 346 and again 393 pixels wide by
 * sizing its editor group beside an empty one, as dragging the sash between them does, and while a sub-agent's row comes
 * into the log, which shows the sub-agent filter in the row while the page draws in an animation frame. While the page
 * keeps a width and the filter stays as it is, the row keeps its shape: on no frame does it have a line too many, the
 * send button off its line, a part cut short or other steps, to change on the next frame. composer-fit.js fits the row
 * in the resize event's frame and in the microtask after its parts change, where it fitted them on the frame after.
 *
 *   Codex      the stand-in app-server (test/fake-codex-app-server.js with the turns of lib/cx-composer-steady.js), after
 *              a first turn
 *   Claude     a new conversation on the stand-in claude program (lib/t7-bg-kit.js)
 *   OpenCode   a new conversation on the fake backend
 *
 * The sub-agent's row is posted to the page as the host posts an update. The layout, the theme and the Codex channels
 * go back as they were, and each tab closes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const FR = require('./frame-rows');
const kit = require('./t7-bg-kit');
const vm = require('../../../../chat/src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const STEADY = path.join(__dirname, 'cx-composer-steady.js');
const EDITOR = '#workbench\\.parts\\.editor';
const CHANNEL = 'Narrow row stand-in';
/* The words a message starts with for the stand-in to play its turn a line at a time (cx-composer-steady.js handle()). */
const WORD = 'Hold steady';
const THEMES = Object.freeze([['Dark 2026', 'dark'], ['Light 2026', 'light']]);
/* The page's widths, each inside the narrow box, the first and last the same. */
const WIDTHS = Object.freeze([393, 300, 262, 346, 393]);
/* The frames read at each width and after the sub-agent's row comes. */
const FRAMES = 40;

/* A sub-agent's call row of an `engine`'s conversation, as the host sends it in an update, its id `id`. */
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

/* A new page of `agent`'s: { f: its frame, refind(), close() }, or null once a check said why there is none. */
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
  /* The first message of a new conversation starts its thread and loads the page again; its turn ends at once. */
  await f.fill('#input', `${WORD}, first`);
  await f.press('#input', 'Enter');
  await until(async () => { const x = await find(); return x && (await x.evaluate(() => document.body.dataset.status !== 'idle').catch(() => false)) ? x : null; }, 30000);
  fs.appendFileSync(ctl, 'end\n');
  f = await until(async () => { const x = await find(); return x && (await x.evaluate(() => document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes('Hold steady, first')).catch(() => false)) ? x : null; }, 30000);
  if (!check(!!f, `Codex, ${look}: a first turn runs and ends`)) { await close(); return null; }
  return { f, refind: find, close };
}

/* Reads the page while it is made each width of WIDTHS and a sub-agent's row comes, and checks the row's shape. */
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
  /* The page as wide as `want`, the editor group sized to the share that makes it so, found in at most five tries. */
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
  check(read && widths.every((w) => w > 0 && w <= 400), `${who}: the page goes through ${WIDTHS.slice(1).join(', ')} pixels, each a narrow box, read all along`, widths);
  await f.evaluate(FR.rowsMark, 'sub-agent').catch(() => -1);
  const row = agentRow(o.engine, `nrf-agent-${o.look}`);
  await f.evaluate((item) => window.postMessage({ type: 'update', items: [item], now: Date.now() }, '*'), row).catch(() => {});
  const sub = await until(() => f.evaluate(() => { const b = document.getElementById('subBtn'); return b && !b.hidden && b.getClientRects().length > 0 ? true : null; }).catch(() => null), 10000);
  check(!!sub, `${who}: a sub-agent's row brings the sub-agent filter into the row`);
  await frames(FRAMES);
  const got = (await f.evaluate(FR.rowsStop).catch(() => null)) || [];
  const breaks = FR.shapeBreaks(got);
  const shapes = [...new Set(got.map((s) => `${s.width}px${s.sub ? ' with the filter' : ''}: ${FR.shapeOf(s)}`))];
  console.log(`  note  ${who}: ${got.length} frames; ${shapes.join('; ')}`);
  check(!breaks.filter((b) => !b.sub).length, `${who}: as the page is made wider and narrower within the narrow box, the row under the box is drawn fitted to each width from its first frame`, breaks.filter((b) => !b.sub).slice(0, 4));
  check(!!sub && !breaks.filter((b) => b.sub).length, `${who}: as the sub-agent filter comes into the row, the row is drawn fitted with it from its first frame`, breaks.filter((b) => b.sub).slice(0, 4));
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
