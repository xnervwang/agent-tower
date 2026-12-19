// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Cmd+Esc (Ctrl+Esc on Linux, Alt+Y on Windows) with Claude Code's own extension installed beside Agent Tower, for
 * test/vscode/chat/run.js, in the window lib/cc-compare.js prepares (both on the stand-in claude program). The step is
 * taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since run.js then installs Claude Code's extension.
 *
 * Each case puts the keyboard in the message box of one chat page while a page of the other extension is open too,
 * presses the key, which takes the keyboard to the text editor, and presses it again: the second press goes back to
 * the message box it came from, as on Claude Code's panel alone, which goes back to the chat it was used in last, and
 * no conversation opens. The cases:
 *   side-from-official   Claude Code in the secondary side bar, an Agent Tower tab: from Claude Code's box
 *   side-from-tower      the same window: from the Agent Tower tab's box
 *   tab-from-tower-side  a Claude Code tab, Agent Tower in the side bar, used after the tab: from the side bar's box
 *   tab-from-official    the same window: from the Claude Code tab's box
 *   tower-tab-after-side Agent Tower in the side bar, then an Agent Tower tab opened, the side bar then clicked: from
 *                        the side bar's box
 *   tower-side-after-tab an Agent Tower tab, then Agent Tower's side bar shown, the tab then clicked: from the tab's box
 *   groups-from-official an Agent Tower tab and a Claude Code tab in two editor groups, the Claude Code tab's group
 *                        taken by a click in its box with no tab of that group changing: from that box
 *   panel-from-official  Claude Code's view moved into the bottom panel (vscode.moveViews), an Agent Tower tab: from
 *                        Claude Code's box; where VS Code cannot move the view the case says so and is not checked
 *
 * With AGENT_TOWER_CHAT_ESC_CONTEXT=1 the step also notes which of a few context keys hold while each page's box has
 * the keyboard, through keys of its own written into the window's keybindings.json for the time (CONTEXT_KEYS).
 */
const fs = require('fs');
const path = require('path');
const cc = require('./cc-compare');
const cx = require('./cx-compare');
const { until, sleep } = require('./window');
const { sideLeftAsFound } = require('./editor-room');

const I = cc.internals;
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const KEY = process.platform === 'darwin' ? 'Meta+Escape' : process.platform === 'win32' ? 'Alt+y' : 'Control+Escape';
const PANEL = '#workbench\\.parts\\.panel';
const OFFICIAL_VIEWS = ['claudeVSCodeSidebarSecondary', 'claudeVSCodeSidebar'];
/* The context keys noted with AGENT_TOWER_CHAT_ESC_CONTEXT=1, each on a key of its own. */
const CONTEXT_KEYS = [
  ["view of Claude Code's", OFFICIAL_VIEWS.map((v) => `view == '${v}'`).join(' || ')],
  ["view of Agent Tower's", "view == 'agentTower.chat.sidebarSecondary' || view == 'agentTower.chat.sidebar'"],
  ["focusedView of Claude Code's", OFFICIAL_VIEWS.map((v) => `focusedView == '${v}'`).join(' || ')],
  ["focusedView of Agent Tower's", "focusedView == 'agentTower.chat.sidebarSecondary' || focusedView == 'agentTower.chat.sidebar'"],
  ['any focusedView', 'focusedView'],
  ['auxiliaryBarFocus', 'auxiliaryBarFocus'],
  ['sideBarFocus', 'sideBarFocus'],
  ['panelFocus', 'panelFocus'],
  ['textInputFocus or inputFocus', 'textInputFocus || inputFocus'],
  ['claude-vscode.sideBarActive', 'claude-vscode.sideBarActive'],
  ["activeWebviewPanelId of Claude Code's", "activeWebviewPanelId == 'claudeVSCodePanel'"],
  ['always', 'true'],
];
const PROBE_COMMAND = 'agentTowerTest.escContext';

const exec = (t, command, ...a) => t.call(`await vscode.commands.executeCommand(${JSON.stringify(command)}, ...arg); return true;`, a);
const setting = (t, key, value) => t.call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
const towerTabs = (t) => t.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat").map((x) => x.input.uri.path.split("/")[1]);').catch(() => []);
const officialTabs = (t) => t.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /claudeVSCodePanel$/.test((x.input && x.input.viewType) || "")).length;').catch(() => -1);

/* In a page: whether it has the keyboard, and whether its message box does. */
function boxFocus() {
  const a = document.activeElement;
  const box = !!a && (a.id === 'input' || a.getAttribute('aria-label') === 'Message input' || a.isContentEditable === true);
  return { has: document.hasFocus(), box };
}

/* Where the window's keyboard is: the text editor, the box of one of `frames` ({ name: frame }), or what else. */
async function where(t, frames) {
  const wb = await t.page.evaluate(() => {
    const a = document.activeElement;
    return { editor: !!a && !!a.closest && !!a.closest('.monaco-editor'), tag: a ? a.tagName.toLowerCase() : '', cls: a ? String(a.className || '').slice(0, 60) : '' };
  }).catch((e) => ({ editor: false, tag: `not read: ${e.message}` }));
  if (wb.editor) return 'the text editor';
  for (const [name, f] of Object.entries(frames)) {
    if (!f) continue;
    const s = await f.evaluate(boxFocus).catch(() => null);
    if (s && s.has) return s.box ? `${name}'s box` : `${name}'s page, not its box`;
  }
  return `the workbench (${wb.tag}${wb.cls ? ` .${wb.cls}` : ''})`;
}

/* Clicks the lowest message box of page `f`. */
async function intoBox(t, f) {
  await cx.dismissDialogs(t.page).catch(() => {});
  const ok = await f.evaluate(() => {
    const all = [...document.querySelectorAll('#input, [contenteditable]:not([contenteditable="false"]), textarea')].filter((e) => e.getClientRects().length);
    all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
    for (const e of document.querySelectorAll('[data-esc-box]')) e.removeAttribute('data-esc-box');
    if (all[0]) all[0].setAttribute('data-esc-box', '');
    return !!all[0];
  }).catch(() => false);
  if (ok) await f.click('[data-esc-box]', { timeout: 8000 }).catch(() => {});
  await sleep(500);
  return ok;
}

/* The file the key takes the keyboard to, open beside the chat pages. */
async function openFile(t, file) {
  await t.call('const d = await vscode.workspace.openTextDocument(arg); await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }); return true;', file).catch(() => {});
  await sleep(600);
}

async function officialSide(t) {
  await setting(t, 'claudeCode.preferredLocation', 'sidebar');
  await exec(t, 'claude-vscode.sidebar.open').catch(() => {});
  await exec(t, 'claude-vscode.sideBar.newSession').catch(() => {});
  return I.shown(t, 'official', await I.regionOf(t, I.PLACES.side), '', 60000);
}
async function officialTab(t, column) {
  await setting(t, 'claudeCode.preferredLocation', 'panel');
  await t.call('await vscode.commands.executeCommand("claude-vscode.editor.open", undefined, undefined, arg, undefined, undefined, { programmatic: "pin-to-panel" }); return true;', column).catch(() => {});
  return I.shown(t, 'official', await I.regionOf(t, I.PLACES.mid), '', 60000);
}
async function towerTab(t) {
  await t.call('await vscode.commands.executeCommand("agentTower.chat.newClaudeConversation"); return true;').catch(() => {});
  return I.shown(t, 'tower', await I.regionOf(t, I.PLACES.mid), '', 60000);
}
async function towerSide(t) {
  await t.call('await vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar"); return true;').catch(() => {});
  return I.shown(t, 'tower', await I.regionOf(t, I.PLACES.side), '', 60000);
}

/* Notes the context keys of CONTEXT_KEYS that hold while page `f`'s box has the keyboard. */
async function noteContext(t, label, f, kb) {
  if (!kb) return;
  await intoBox(t, f);
  await t.call('globalThis.__escContext.length = 0; return true;');
  for (let i = 0; i < CONTEXT_KEYS.length; i++) { await t.page.keyboard.press(`Control+Alt+Shift+F${i + 1}`); await sleep(200); }
  const hits = await t.call('return globalThis.__escContext.slice();').catch(() => []);
  console.log(`  note  claude-esc-official: with ${label}'s box focused these hold: ${JSON.stringify(hits)}`);
}

/* The window's keybindings.json given the context keys' keys for the time; resolves to a function putting it back. */
async function contextKeys(t, user) {
  const file = path.join(user, 'User', 'keybindings.json');
  let was = null;
  try { was = fs.readFileSync(file, 'utf8'); } catch (_) { was = null; }
  await t.call(`if (!globalThis.__escContext) { globalThis.__escContext = []; vscode.commands.registerCommand(${JSON.stringify(PROBE_COMMAND)}, (a) => { globalThis.__escContext.push(a); }); } return true;`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(CONTEXT_KEYS.map(([name, when], i) => ({ key: `ctrl+alt+shift+f${i + 1}`, command: PROBE_COMMAND, args: name, when })), null, 1));
  await sleep(2500);
  return () => { if (was === null) fs.writeFileSync(file, '[]\n'); else fs.writeFileSync(file, was); };
}

/* A finder of `side`'s page ('official' or 'tower') at `place` ('side', 'tab' or 'panel'). */
const pageAt = (t, side, place) => async () => I.shown(t, side, place === 'panel' ? { sel: PANEL, box: null } : await I.regionOf(t, place === 'side' ? I.PLACES.side : I.PLACES.mid), '', 15000);

/* t: { page, call, check, shot, out, prepared, user } */
async function run(t) {
  const { check, prepared: prep } = t;
  if (!prep) { console.log('  note  claude-esc-official is taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since it installs Claude Code\'s extension from the marketplace'); return; }
  const installed = await t.call('const e = vscode.extensions.getExtension("anthropic.claude-code"); return e ? e.packageJSON.version : "";').catch(() => '');
  if (!check(!!installed, "claude-esc-official: Claude Code's own extension is installed beside Agent Tower", installed)) return;
  console.log(`  note  claude-esc-official: Claude Code ${installed} beside Agent Tower; the key is ${KEY}`);
  const trust = await t.call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, prep.folder).catch((e) => String(e));
  check(trust === true, 'claude-esc-official: the folder is trusted in Claude Code\'s own record, so that its panel does not ask', trust);
  const was = {
    channels: await t.call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;').catch(() => undefined),
    engine: await t.call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.engine").globalValue;').catch(() => undefined),
    location: await t.call('return vscode.workspace.getConfiguration().inspect("claudeCode.preferredLocation").globalValue;').catch(() => undefined),
  };
  await setting(t, 'agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_STAND_IN_LOG: prep.logs.tower, T7_BG_GATES: prep.gates.tower, CLAUDE_STAND_IN_PROFILE: 'claude-midturn' } }]);
  await setting(t, 'agentTower.chat.engine', 'claude');
  const file = path.join(prep.folder, 'esc-keys.js');
  fs.writeFileSync(file, Array.from({ length: 10 }, (_, i) => `const part${i + 1} = text.split("\\n");`).join('\n') + '\n');
  const putKeys = process.env.AGENT_TOWER_CHAT_ESC_CONTEXT === '1' && t.user ? await contextKeys(t, t.user).catch((e) => { console.log(`  note  claude-esc-official: the context keys were not set: ${e.message}`); return null; }) : null;
  const results = [];
  let pictured = false;
  /* Presses the key twice from `from`'s box and checks both landings; `pages` names the pages that can have it, each
     found where it is at the start of the case (a page can be built again while a conversation starts). */
  const round = async (name, pages, from, back = from) => {
    const findAll = async () => { const o = {}; for (const [k, find] of Object.entries(pages)) o[k] = await find(); return o; };
    let frames = await findAll();
    if (!check(!!frames[from], `${name}: ${from}'s page is open`, Object.keys(frames).filter((k) => !!frames[k]))) return;
    /* The keyboard put in `from`'s box, and the key pressed only once it is there: a page opened just before (Claude
       Code's side bar starting its session, a conversation starting in Agent Tower's) can still be built again or take
       the keyboard back after the click, and the click then leaves it where it was. The page is found again and clicked
       again while it is not there, three times at most. */
    const missed = [];
    for (let i = 0; i < 3; i++) {
      if (frames[from]) await intoBox(t, frames[from]);
      if (await until(async () => ((await where(t, frames)) === `${from}'s box` ? true : null), 3000, 200)) break;
      missed.push(await where(t, frames));
      frames = await findAll();
    }
    if (missed.length) console.log(`  note  claude-esc-official ${name}: a click in ${from}'s box left the keyboard in ${missed.join(', then ')} at first`);
    const start = await where(t, frames);
    const tabs = await towerTabs(t);
    const offs = await officialTabs(t);
    await t.page.keyboard.press(KEY); await sleep(900);
    const one = await where(t, frames);
    await t.page.keyboard.press(KEY); await sleep(1200);
    let two = await until(async () => { const w = await where(t, frames); return w === `${back}'s box` ? w : null; }, 4000, 200) || await where(t, frames);
    if (two !== `${back}'s box`) { frames = await findAll(); two = await where(t, frames); }
    const tabsAfter = await towerTabs(t);
    const offsAfter = await officialTabs(t);
    results.push({ name, start, one, two, tabs: [tabs.length, tabsAfter.length], officialTabs: [offs, offsAfter] });
    console.log(`  note  claude-esc-official ${name}: ${start} -> ${one} -> ${two}`);
    check(start === `${from}'s box`, `${name}: the keyboard starts in ${from}'s box`, start);
    check(one === 'the text editor', `${name}: the first ${KEY} takes it to the text editor`, one);
    check(two === `${back}'s box`, `${name}: the second ${KEY} brings it back to ${back}'s box, as Claude Code's panel alone goes back to the chat used last`, two);
    check(tabsAfter.length === tabs.length && offsAfter === offs, `${name}: and no conversation opens`, { tower: [tabs, tabsAfter], official: [offs, offsAfter] });
    if (!pictured && name === 'side-from-official' && two === `${back}'s box`) {
      pictured = true;
      await t.shot('claude-esc-official-01-back-in-side-bar', { features: ['claude-esc-official'], part: '#workbench\\.parts\\.auxiliarybar',
        expect: "Claude Code's own panel in the secondary side bar, its message box focused (its border lit), after Ctrl+Esc went to the editor and Ctrl+Esc came back.",
        avoid: 'A new Agent Tower conversation in front, or the message box unfocused.' });
    }
  };
  try {
    /* Claude Code in the secondary side bar, an Agent Tower tab. */
    await I.layout(t, I.PLACES.mid);
    const tab = await towerTab(t);
    await openFile(t, file);
    await I.sideWidth(t, 320);
    const side = await officialSide(t);
    if (tab) await intoBox(t, tab);
    await noteContext(t, "Agent Tower's tab", tab, putKeys);
    await noteContext(t, "Claude Code's side bar", side, putKeys);
    const sideCase = { "Claude Code's side bar": pageAt(t, 'official', 'side'), "Agent Tower's tab": pageAt(t, 'tower', 'tab') };
    await round('side-from-official', sideCase, "Claude Code's side bar");
    await round('side-from-tower', sideCase, "Agent Tower's tab");

    /* A Claude Code tab, Agent Tower in the side bar. */
    await I.layout(t, I.PLACES.mid);
    const offTab = await officialTab(t, 1);
    await openFile(t, file);
    await I.sideWidth(t, 320);
    const tSide = await towerSide(t);
    if (offTab) await intoBox(t, offTab);
    await noteContext(t, "Claude Code's tab", offTab, putKeys);
    await noteContext(t, "Agent Tower's side bar", tSide, putKeys);
    if (offTab) await intoBox(t, offTab);
    const tabCase = { "Agent Tower's side bar": pageAt(t, 'tower', 'side'), "Claude Code's tab": pageAt(t, 'official', 'tab') };
    await round('tab-from-tower-side', tabCase, "Agent Tower's side bar");
    await round('tab-from-official', tabCase, "Claude Code's tab");

    /* Agent Tower's side bar, then an Agent Tower tab coming to the front after it: the side bar clicked. */
    await I.layout(t, I.PLACES.mid);
    await I.sideWidth(t, 320);
    const tSide2 = await towerSide(t);
    const tab2 = await towerTab(t);
    await openFile(t, file);
    if (check(!!tSide2 && !!tab2, 'tower-tab-after-side: both pages opened', { side: !!tSide2, tab: !!tab2 })) {
      await round('tower-tab-after-side', { "Agent Tower's side bar": pageAt(t, 'tower', 'side'), "Agent Tower's tab": pageAt(t, 'tower', 'tab') }, "Agent Tower's side bar");
    }

    /* An Agent Tower tab, then Agent Tower's side bar shown after it: the tab clicked. */
    await I.layout(t, I.PLACES.mid);
    const tab5 = await towerTab(t);
    await openFile(t, file);
    await I.sideWidth(t, 320);
    const tSide5 = await towerSide(t);
    if (check(!!tSide5 && !!tab5, 'tower-side-after-tab: both pages opened', { side: !!tSide5, tab: !!tab5 })) {
      await round('tower-side-after-tab', { "Agent Tower's side bar": pageAt(t, 'tower', 'side'), "Agent Tower's tab": pageAt(t, 'tower', 'tab') }, "Agent Tower's tab");
    }

    /* An Agent Tower tab and a Claude Code tab in two groups: the Claude Code tab's group taken by a click in its box. */
    await I.layout(t, I.PLACES.mid);
    const tab3 = await towerTab(t);
    const offTab3 = await officialTab(t, 2);
    await openFile(t, file);
    if (offTab3) await intoBox(t, offTab3);
    if (tab3) await intoBox(t, tab3);
    await round('groups-from-official', { "Claude Code's tab": pageAt(t, 'official', 'tab'), "Agent Tower's tab": pageAt(t, 'tower', 'tab') }, "Claude Code's tab");

    /* Claude Code's view in the bottom panel, an Agent Tower tab. */
    await I.layout(t, I.PLACES.mid);
    const tab4 = await towerTab(t);
    await openFile(t, file);
    const moved = await t.call(`await vscode.commands.executeCommand("vscode.moveViews", { viewIds: ${JSON.stringify(OFFICIAL_VIEWS.slice(0, 1))}, destinationId: "workbench.panel.output" }); return true;`)
      .catch((e) => `not moved: ${e.message}`);
    if (moved === true) {
      await setting(t, 'claudeCode.preferredLocation', 'sidebar');
      await exec(t, 'claude-vscode.sidebar.open').catch(() => {});
      await exec(t, 'claude-vscode.sideBar.newSession').catch(() => {});
      const inPanel = await I.shown(t, 'official', { sel: PANEL, box: null }, '', 60000);
      if (tab4) await intoBox(t, tab4);
      await noteContext(t, "Claude Code's view in the panel", inPanel, putKeys);
      await round('panel-from-official', { "Claude Code's panel view": pageAt(t, 'official', 'panel'), "Agent Tower's tab": pageAt(t, 'tower', 'tab') }, "Claude Code's panel view");
    } else console.log(`  note  claude-esc-official panel-from-official: Claude Code's view could not be moved into the panel (${moved}); not checked`);
  } finally {
    if (putKeys) putKeys();
    await t.call('try { await vscode.commands.executeCommand("workbench.action.resetViewLocations"); } catch (_) {} return true;').catch(() => {});
    await setting(t, 'agentTower.chat.claude.channels', was.channels).catch(() => {});
    await setting(t, 'agentTower.chat.engine', was.engine).catch(() => {});
    await setting(t, 'claudeCode.preferredLocation', was.location).catch(() => {});
    await t.call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
    if (t.out) { fs.mkdirSync(path.join(t.out, 'claude-esc-official'), { recursive: true }); fs.writeFileSync(path.join(t.out, 'claude-esc-official', 'results.json'), JSON.stringify(results, null, 1)); }
  }
}

module.exports = { run: sideLeftAsFound(run), CONTEXT_KEYS, KEY };
