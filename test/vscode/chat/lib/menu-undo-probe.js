// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the keyboard's focus goes as the Command Palette closes over a chat page, for test/vscode/chat/run.js beside
 * lib/menu-undo.js: in the window lib/cc-compare.js prepares, Claude Code's own panel in an editor tab, Agent Tower's
 * Claude Code page and Agent Tower's Codex page each get words in their message box, then the palette's Undo and Redo
 * (TRIES times each, in turn), then the palette opened and closed with Escape and words typed after it. A note after
 * each gives what the box held and a time line of the focus in three places: the window (W), the webview's frame that
 * holds the page (H) and the page (P), with the moments the step pressed its keys, and the editing commands the page ran
 * and the focus() it asked for, each with whether its frame and the frame that holds it had the focus then. Then each extension's side bar: Claude
 * Code's panel in front with the focus in its side bar view's box, and an Agent Tower chat tab in front with the focus
 * in the box of Agent Tower's side bar new conversation page, each given words and the palette's Undo. The probes judge
 * nothing. Taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since run.js then installs Claude Code's extension.
 */
const path = require('path');
const cc = require('./cc-compare');
const cx = require('./cx-compare');
const { keysOf, pressRaw } = require('./box-edit-keys');
const { until, sleep } = require('./window');
const { front } = require('./window-front');

const I = cc.internals;
const KEYS = keysOf(process.platform);
const WORDS = 'one two';
const TRIES = 5;
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');

/* In a frame: a record of its focus from `t0` (Date.now() of the step), as `layer`: the window's focus and blur, the
   focus moving in its document, its active element and hasFocus() whenever they change (looked at every 15 ms), and in
   a page the Undo or Redo the host tells it of. Started again on a second call. */
function watch([t0, layer]) {
  const w = window.__muProbe;
  if (w) { w.t0 = t0; w.events = []; w.last = ''; return true; }
  const r = window.__muProbe = { t0, events: [], last: '' };
  const desc = (e) => (!e ? '-' : `${e.tagName}${e.id ? `#${e.id}` : ''}`);
  const push = (what) => r.events.push([Date.now() - r.t0, layer, what]);
  const state = () => `${desc(document.activeElement)}${document.hasFocus() ? '+' : '-'}`;
  window.addEventListener('focus', () => push('focus'));
  window.addEventListener('blur', () => push('blur'));
  document.addEventListener('focusin', (e) => push(`in ${desc(e.target)}`), true);
  document.addEventListener('focusout', (e) => push(`out ${desc(e.target)}`), true);
  window.addEventListener('message', (e) => { if (e.data && e.data.type === 'editHistory') push(`told-${e.data.command}`); });
  /* In a page, each editing command run and each focus() asked for, with what came of it: what the page did. */
  const held = () => { try { return window.parent !== window && window.parent.document.hasFocus(); } catch (_) { return null; } };
  const where = () => `${document.hasFocus() ? '+frame' : ''}${held() ? '+held' : ''}`;
  const exec = document.execCommand.bind(document);
  document.execCommand = (c, ...a) => { const w0 = where(); const ok = exec(c, ...a); push(`exec ${c}${w0}=${ok}`); return ok; };
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (...a) { const w0 = where(); focus.apply(this, a); push(`focus() ${desc(this)}${w0} -> ${desc(document.activeElement)}${document.hasFocus() ? '+' : '-'}`); };
  setInterval(() => { const s = state(); if (s !== r.last) { r.last = s; push(s); } }, 15);
  r.last = state();
  push(r.last);
  return true;
}
const takeWatch = () => (window.__muProbe ? window.__muProbe.events.slice() : []);

/* In a page: the message box marked, Agent Tower's #input or #homeInput, else the lowest editable element shown. */
function markBox() {
  const own = document.getElementById('input') || document.getElementById('homeInput');
  const all = own ? [own] : [...document.querySelectorAll('[contenteditable]:not([contenteditable="false"]), textarea')].filter((e) => e.getClientRects().length);
  all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
  for (const e of document.querySelectorAll('[data-mup-box]')) e.removeAttribute('data-mup-box');
  if (all[0]) all[0].setAttribute('data-mup-box', '');
  return !!all[0];
}
function boxText() {
  const b = document.querySelector('[data-mup-box]');
  return !b ? null : b.tagName === 'TEXTAREA' || b.tagName === 'INPUT' ? b.value : (b.innerText || '').replace(/\n+$/, '');
}

/* t: { page, call, check, shot, out, prepared } */
async function run(t) {
  const { page, call, check, prepared: prep } = t;
  if (!prep) { console.log('  note  menu-undo-probe is taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since it installs Claude Code\'s extension from the marketplace'); return; }
  const installed = await call('const e = vscode.extensions.getExtension("anthropic.claude-code"); return e ? e.packageJSON.version : "";').catch(() => '');
  if (!check(!!installed, "menu-undo-probe: Claude Code's own extension is installed beside Agent Tower", installed)) return;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const read = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key).catch(() => undefined);
  const was = { claude: await read('agentTower.chat.claude.channels'), codex: await read('agentTower.chat.codex.channels'), engine: await read('agentTower.chat.engine'), location: await read('claudeCode.preferredLocation') };
  const cdp = KEYS.mac ? await page.context().newCDPSession(page) : null;
  const press = async (combo) => { if (cdp && KEYS.raw.includes(combo)) await pressRaw(cdp, combo); else await page.keyboard.press(combo); };
  const focused = () => call('return vscode.window.state.focused === true;').catch(() => null);
  const exec = (id) => call('await vscode.commands.executeCommand(arg); return true;', id).catch(() => false);
  console.log(`  note  menu-undo-probe: Claude Code ${installed} beside Agent Tower`);

  /* The step's own moments, in the time line as layer S. */
  let t0 = Date.now();
  const mine = [];
  const mark = (what) => mine.push([Date.now() - t0, 'S', what]);
  const start = async (f) => {
    t0 = Date.now();
    mine.length = 0;
    await page.evaluate(watch, [t0, 'W']).catch(() => {});
    const host = f.parentFrame();
    if (host && host.parentFrame()) await host.evaluate(watch, [t0, 'H']).catch(() => {});
    await f.evaluate(watch, [t0, 'P']).catch(() => {});
  };
  const line = async (f) => {
    const all = [...mine];
    for (const fr of [page.mainFrame(), f.parentFrame(), f]) if (fr) all.push(...(await fr.evaluate(takeWatch).catch(() => [])));
    all.sort((a, b) => a[0] - b[0]);
    return all.map(([ms, l, w]) => `${l}:${w}@${ms}`).join(' ');
  };
  const typed = async (f) => {
    await f.click('[data-mup-box]', { timeout: 8000 }).catch(() => {});
    await press(KEYS.selectAll);
    await page.keyboard.press('Backspace');
    await sleep(200);
    await page.keyboard.type(WORDS, { delay: 10 });
    await until(async () => (await f.evaluate(boxText).catch(() => null)) === WORDS, 3000, 50);
  };
  /* The palette's command `label`, its row lit with the arrow keys and taken with Enter; with `label` null, the
     palette closed with Escape. */
  const palette = async (label) => {
    mark('F1');
    await page.keyboard.press('F1');
    const open = await until(() => page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('.quick-input-widget')), 5000, 30);
    if (!open) return 'the Command Palette did not open';
    mark('open');
    if (label === null) { await sleep(300); mark('Escape'); await page.keyboard.press('Escape'); return ''; }
    await page.keyboard.type(label, { delay: 10 });
    const lit = () => page.evaluate((l) => {
      const rows = [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')];
      const on = rows.find((r) => r.classList.contains('focused'));
      return { any: rows.some((r) => ((r.querySelector('.label-name') || {}).textContent || '').trim() === l), on: on ? ((on.querySelector('.label-name') || {}).textContent || '').trim() : '' };
    }, label);
    if (!(await until(async () => ((await lit()).any ? true : null), 5000, 50))) { await page.keyboard.press('Escape'); return `no row "${label}"`; }
    for (let n = 0; n < 40 && (await lit()).on !== label; n++) await page.keyboard.press('ArrowDown');
    if ((await lit()).on !== label) { await page.keyboard.press('Escape'); return `"${label}" not lit`; }
    mark('Enter');
    await page.keyboard.press('Enter');
    return '';
  };
  /* One probe of `what` on page `f`. */
  const probe = async (name, f, what, how) => {
    if ((await focused()) !== true) await front(page, null, focused, 5000);
    const before = await f.evaluate(boxText).catch(() => null);
    await start(f);
    const failed = await how();
    await sleep(2500);
    mark('end');
    const after = await f.evaluate(boxText).catch(() => null);
    console.log(`  note  menu-undo-probe: ${name}: ${what}: ${JSON.stringify(before)} -> ${JSON.stringify(after)}${failed ? ` (${failed})` : ''}; ${await line(f)}`);
    return after;
  };
  const rounds = async (name, f) => {
    if (!(await f.evaluate(markBox).catch(() => false))) { console.log(`  note  menu-undo-probe: ${name}: no message box`); return; }
    await typed(f);
    for (let i = 1; i <= TRIES; i++) {
      await probe(name, f, `palette Undo ${i}`, () => palette('Undo'));
      await probe(name, f, `palette Redo ${i}`, () => palette('Redo'));
    }
    await probe(name, f, 'palette closed with Escape, then "xyz" typed', async () => {
      const failed = await palette(null);
      await sleep(600);
      mark('type');
      await page.keyboard.type('xyz', { delay: 20 });
      return failed;
    });
  };

  try {
    await I.layout(t, I.PLACES.mid);
    /* Claude Code's panel in an editor tab. */
    await setting('claudeCode.preferredLocation', 'panel');
    await call('await vscode.commands.executeCommand("claude-vscode.editor.open", undefined, undefined, vscode.ViewColumn.One, undefined, undefined, { programmatic: "pin-to-panel" }); return true;').catch(() => {});
    const off = await I.shown(t, 'official', await I.regionOf(t, I.PLACES.mid), '', 60000);
    await cx.dismissDialogs(page).catch(() => {});
    if (check(!!off, "menu-undo-probe: Claude Code's panel opens in an editor tab")) await rounds('Claude Code panel', off);

    /* Claude Code's side bar view with its panel in front. */
    if (off) {
      await setting('claudeCode.preferredLocation', 'sidebar');
      await exec('claude-vscode.sidebar.open');
      await exec('claude-vscode.sideBar.newSession');
      const side = await I.shown(t, 'official', await I.regionOf(t, I.PLACES.side), '', 30000);
      const tab = await call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x ? x.label : "";').catch(() => '');
      if (side && (await side.evaluate(markBox).catch(() => false))) {
        await typed(side);
        await probe(`Claude Code side bar view (in front: ${tab})`, side, 'palette Undo', () => palette('Undo'));
      } else console.log(`  note  menu-undo-probe: Claude Code's side bar view did not open (in front: ${tab})`);
    }
    await exec('workbench.action.closeAllEditors');
    await exec('workbench.action.closeSidebar');
    await exec('workbench.action.closeAuxiliaryBar');

    /* Agent Tower's Claude Code page. */
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: prep.logs.tower } }]);
    await setting('agentTower.chat.engine', 'claude');
    await exec('agentTower.chat.newClaudeConversation');
    const cl = await I.shown(t, 'tower', await I.regionOf(t, I.PLACES.mid), '', 60000);
    if (check(!!cl, "menu-undo-probe: Agent Tower's Claude Code page opens in an editor tab")) await rounds('Agent Tower Claude Code page', cl);

    /* Agent Tower's side bar new conversation page with the Claude Code tab in front. */
    if (cl) {
      await exec('agentTower.chat.openSidebar');
      const home = await until(async () => {
        for (const fr of page.frames()) { try { if (await fr.evaluate(() => !!document.getElementById('homeInput') && document.getElementById('homeInput').getClientRects().length > 0)) return fr; } catch (_) { /* not ready */ } }
        return null;
      }, 30000, 300);
      const tab = await call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x ? x.label : "";').catch(() => '');
      if (home && (await home.evaluate(markBox).catch(() => false))) {
        await typed(home);
        await probe(`Agent Tower side bar new conversation page (in front: ${tab})`, home, 'palette Undo', () => palette('Undo'));
      } else console.log(`  note  menu-undo-probe: Agent Tower's side bar new conversation page did not show (in front: ${tab})`);
    }
    await exec('workbench.action.closeAllEditors');

    /* Agent Tower's Codex page. */
    await setting('agentTower.chat.codex.channels', [{ name: 'Probe stand-in', program: process.execPath, args: [FAKE_CODEX],
      env: { CODEX_HOME: path.join(t.out, 'menu-undo-probe-codex'), FAKE_CODEX_LOG: path.join(t.out, 'menu-undo-probe-codex.jsonl') } }]);
    await exec('agentTower.chat.newCodexConversation');
    const cxf = await until(async () => {
      for (const fr of page.frames()) { try { if (await fr.evaluate(() => document.body.dataset.agent === 'Codex' && !!document.getElementById('input'))) return fr; } catch (_) { /* not ready */ } }
      return null;
    }, 30000, 300);
    if (check(!!cxf, "menu-undo-probe: Agent Tower's Codex page opens in an editor tab")) await rounds('Agent Tower Codex page', cxf);
    await t.shot('mup1-probe-end', { features: ['Undo and Redo from the menus, probed'], part: '#workbench\\.parts\\.editor',
      expect: "Agent Tower's Codex page in an editor tab after the probes of the Command Palette's Undo and Redo, its message box holding what the probes left in it." });
  } finally {
    await exec('workbench.action.closeAllEditors');
    await setting('agentTower.chat.claude.channels', was.claude).catch(() => {});
    await setting('agentTower.chat.codex.channels', was.codex).catch(() => {});
    await setting('agentTower.chat.engine', was.engine).catch(() => {});
    await setting('claudeCode.preferredLocation', was.location).catch(() => {});
    if (cdp) await cdp.detach().catch(() => {});
  }
}

module.exports = { run, watch, takeWatch, markBox, boxText };
