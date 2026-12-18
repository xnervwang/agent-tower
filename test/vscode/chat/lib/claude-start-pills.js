// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's model and mode buttons while VS Code's modal box asks whether Claude Code trusts the folder and
 * no program has started (media/claude-start-pills.js and .css), for test/vscode/chat/run.js on the stand-in claude
 * program (helper/claude-stand-in.js) with the profile stand-in-profiles/claude-fresh-first-send.js, whose model runs
 * auto mode. The channel names a new Claude Code folder (CLAUDE_CONFIG_DIR) and a name no conversation used before, so
 * no list of models is known for it and nothing names the mode; the window is reloaded first, so that it holds no
 * answer about the folder. As the Claude Code panel's new look draws them then:
 *   SP1  the model button reads "Model" in the quiet ink, with no effort after it
 *   SP2  the mode button reads "Mode" in the quiet ink, Manual's icon hidden in its room and the word moved back by
 *        half of it, its tooltip "The mode shows when Claude Code is ready"; it waits 3 seconds before it shows
 *   SP3  in a dark theme and a light one; colours are compared with what the page makes of its quiet ink
 *   SP4  once the folder is trusted the program starts, lists its model and is switched to auto mode, and the mode
 *        button goes from "Mode" to "Auto" without ever reading "Manual" between them
 * New conversations start in the mode picked in an earlier step's conversation (chat/src/host/claude-settings.js
 * noteChoice), and that would name the mode. So the step clears the remembered mode and restores it afterwards,
 * through the window tests' handle api.test.claudeLastMode when the window has it. The theme, the channel setting and
 * the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const { pointerAway } = require('./pointer-away');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CHANNEL = 'Stand-in start pills';
const PROFILE = 'claude-fresh-first-send';
const TRUST = 'Trust this folder in Claude Code?';
const TIP = 'The mode shows when Claude Code is ready';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
/* How long the program reads nothing after it starts, so that the switch to auto mode comes well after its start. */
const START_MS = 2000;
/* Pixels: what two measures of the same length may differ by. */
const PX = 0.5;

/* In the page: the two buttons as drawn, and the quiet ink as the page resolves it in the row under the box. */
function readPills() {
  const style = (n) => (n ? getComputedStyle(n) : null);
  const ink = (host, v) => { const s = document.createElement('span'); s.style.color = `var(${v})`; host.appendChild(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const btn = document.getElementById('model');
  const name = btn && btn.querySelector('.model-name');
  const pick = document.querySelector('.mode-pick:has(> #mode)');
  const sel = document.getElementById('mode');
  const icon = pick && pick.querySelector(':scope > .mode-icon');
  const box = (n) => { if (!n) return null; const b = n.getBoundingClientRect(); return { left: b.left, right: b.right, width: b.width }; };
  const tools = document.getElementById('tools');
  return {
    theme: (document.body.className.match(/vscode-(dark|light|high-contrast)/) || [])[1] || '',
    model: btn ? btn.textContent : '', name: name ? name.textContent : '', unknown: !!(name && name.hasAttribute('data-model-unknown')),
    effort: !!(btn && btn.querySelector('.model-effort')), nameInk: style(name) ? style(name).color : '',
    mode: sel ? sel.value : '', modeText: sel && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : '',
    pending: !!(pick && pick.hasAttribute('data-pending')), tip: sel ? sel.title : '', modeInk: style(pick) ? style(pick).color : '',
    shown: style(pick) ? style(pick).visibility : '', wait: style(pick) ? `${style(pick).animationName} ${style(pick).animationDelay}` : '',
    iconShown: style(icon) ? style(icon).visibility : '', iconMode: icon ? icon.dataset.mode || '' : '', translate: style(sel) ? style(sel).translate : '',
    icon: box(icon), word: box(sel), quiet: tools ? ink(tools, '--cc-quiet') : '', hovered: !!(pick && pick.matches(':hover')),
  };
}

/* In the page: from now on, each word the mode button shows, in order. */
function watchMode() {
  const sel = document.getElementById('mode');
  window.__startPillWords = [];
  const note = () => {
    const w = sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : '';
    const l = window.__startPillWords;
    if (l[l.length - 1] !== w) l.push(w);
  };
  note();
  new MutationObserver(note).observe(sel, { childList: true, subtree: true, attributes: true, characterData: true });
  sel.addEventListener('change', note);
  return true;
}

/* t: { page, call, ext, check, shot, until, reload, frameWith, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, reload, frameWith, root } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const lastWas = await ext('return typeof api.test.claudeLastMode === "function" ? api.test.claudeLastMode() : null;').catch(() => null);
  const home = fs.mkdtempSync(path.join(root, 'start-pills-home-'));
  const log = path.join(root, 'claude-start-pills.jsonl');
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const opened = [];
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  await setting('workbench.colorTheme', DARK);
  await setting('agentTower.chat.claude.channels', [{ name: CHANNEL, program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_CONFIG_DIR: home, CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_STAND_IN_START_MS: String(START_MS) } }]);
  try {
    if (lastWas) await ext('return api.test.claudeLastMode(arg);', '');
    /* A window that holds no answer about the folder: a step before may have answered the box in this one. */
    await reload();
    await until(() => ext('return !!(api && api.test);').catch(() => false), 60000);
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");').catch(() => {});
    const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    if (id) opened.push(id);
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (!check(!!f, `start pills: New Claude Code Conversation opens a Claude Code chat tab on the ${CHANNEL} channel`, { id })) return;

    const box = page.locator('.monaco-dialog-box', { hasText: TRUST });
    const asked = await until(async () => ((await box.count()) > 0 ? 'box' : (await f.evaluate(() => { const l = document.querySelector('.trust-line'); return !!l && !l.hidden; })) ? 'line' : null), 30000, 100);
    if (asked === 'line') {
      await f.click('.trust-line .trust-review').catch(() => {});
      await until(async () => ((await box.count()) > 0) || null, 15000, 100);
    }
    if (!check((await box.count()) > 0, `start pills: VS Code's modal box asks "${TRUST}" and no program has started`, { asked })) return;
    await pointerAway(page, f, until).catch(() => {});

    for (const [theme, tag] of [[DARK, 'dark'], [LIGHT, 'light']]) {
      if (theme !== DARK) await setting('workbench.colorTheme', theme);
      /* The mode button shows once its 3 seconds are over. */
      const p = await until(async () => { const r = await f.evaluate(readPills); return r.theme === tag && r.shown === 'visible' && r.name ? r : null; }, 30000, 100);
      if (!check(!!p, `start pills, ${tag}: the page draws both buttons in the ${tag} theme`, p || await f.evaluate(readPills))) continue;
      // SP1. "Model", quiet, no effort.
      check(p.name === 'Model' && p.unknown && !p.effort && p.model === 'Model' && p.nameInk === p.quiet,
        `start pills, ${tag}: the model button reads "Model" in the quiet ink (${p.quiet}) with no effort, as no model is known yet`, p);
      // SP2. "Mode", quiet, the icon hidden in its room, the word moved back by half of it.
      const back = p.icon && p.word ? p.icon.right + 4 - 8 - p.word.left : NaN;
      check(p.mode === '' && p.modeText === 'Mode' && p.pending && p.tip === TIP && p.modeInk === p.quiet && !p.hovered,
        `start pills, ${tag}: the mode button reads "Mode" in the quiet ink with the tooltip "${TIP}"`, p);
      check(p.iconShown === 'hidden' && p.iconMode === 'default' && p.translate === '-8px' && Math.abs(back) <= PX && /^cl-wait-for-mode 3s$/.test(p.wait),
        `start pills, ${tag}: Manual's icon is hidden in its room, the word starts half the icon's width back into it, and the button waited 3 s to show`, { ...p, back });
      const opts = { features: ['claude-start-pills'],
        expect: `A Claude Code chat tab in a ${tag} theme behind VS Code's modal box "${TRUST}" with Trust folder, Cancel and Don't trust. In the row under the empty message box, after the attach and slash buttons, the model button reads "Model" in grey, with no effort word after it; at the row's right end, before the send button, the mode button reads "Mode" in grey with no icon before the word. Not: "Default model", "Manual", "Auto" or a hand icon in the row.` };
      if (tag === 'dark') await shot('claude-start-pills-01-dark', opts);
      else await shot('claude-start-pills-02-light', opts);
    }

    // SP4. Trusted: "Mode" until the program says, then "Auto", never "Manual".
    await setting('workbench.colorTheme', DARK);
    await f.evaluate(watchMode);
    await box.locator('.monaco-button', { hasText: /^Trust folder$/ }).first().click();
    const auto = await until(async () => { const r = await f.evaluate(readPills); return r.mode === 'auto' && !r.pending ? r : null; }, 30000, 100);
    const words = await f.evaluate(() => window.__startPillWords || []);
    const switched = (() => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => typeof l.modeSet === 'string').map((l) => l.modeSet); } catch (_) { return []; } })();
    check(!!auto && auto.modeText === 'Auto' && words[0] === 'Mode' && words[words.length - 1] === 'Auto' && !words.includes('Manual') && switched.includes('auto'),
      'start pills: once the folder is trusted the program is switched to auto mode, and the mode button goes from "Mode" to "Auto" without reading "Manual" between', { auto, words, switched });
    check(!!auto && auto.name !== 'Model' && !auto.unknown && auto.model !== 'Default model',
      'start pills: and the model button names the model the program runs, no longer "Model"', auto);
  } finally {
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', opened).catch(() => false);
    await setting('agentTower.chat.claude.channels', was === undefined ? null : was).catch(() => {});
    await setting('workbench.colorTheme', themeWas === undefined ? null : themeWas).catch(() => {});
    if (lastWas) await ext('return api.test.claudeLastMode(arg);', lastWas).catch(() => {});
  }
}

module.exports = { run, readPills };
