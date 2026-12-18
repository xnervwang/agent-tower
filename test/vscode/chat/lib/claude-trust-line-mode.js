// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The edge of a Claude Code page's line about a folder Claude Code does not trust follows the message box's permission
 * mode, as the Claude Code panel's new look draws its docked lines with the edge of the box under them, for
 * test/vscode/chat/run.js on the stand-in claude program. The window is reloaded first and the folder's record made
 * untrusted; the side bar's page asks, Cancel docks the line, and each mode is then picked in the mode menu, Manual,
 * Accept edits, Plan and Bypass permissions, in Dark Modern, Light Modern, Default High Contrast and Default High
 * Contrast Light:
 *   at rest     the line's edge at its top and sides is the box's: Claude's orange (its clay in a light theme) 30%
 *               into the raised surface, the theme's accent 30% into it in plan mode
 *   the focus   with the focus in the box the two take the mode's colour together: Claude's orange in Manual, the text
 *               colour with edits accepted, the theme's accent in plan mode, the panel's error red with permissions
 *               bypassed; the box's top under the line stays the hairline
 *   high contrast  the line keeps the warning colour in every mode, at rest and with the focus in the box
 *   a button    with a button in the box focused from the keyboard the box's edge and the line's are their edge at rest
 *               again, out of high contrast
 *   light       in Light Modern the box's ground is white 40% into the editor's ground, in the side bar too, and the
 *               line's edge at rest in plan mode is worked out from that same ground
 * Colours are compared with what the page makes of the theme's tokens by the panel's formulas. The theme, the engine for
 * new conversations, the channel setting, the setting that allows Bypass permissions, the mode and the folder's record
 * are put back as they were.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { sideLeftAsFound } = require('./editor-room');

const PART = '#workbench\\.parts\\.auxiliarybar';
const TRUST = 'Trust this folder in Claude Code?';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast'], ['light high contrast', 'Default High Contrast Light', 'vscode-high-contrast-light']]);
const MODES = Object.freeze([['default', 'Manual'], ['acceptEdits', 'Accept edits'], ['plan', 'Plan'], ['bypassPermissions', 'Bypass permissions']]);

/* In the page: the mode, the line's edge, the box's edge, and what the theme's tokens make of the colours the panel
   gives each mode, worked out on a probe inside the box. */
function readEdges() {
  const line = document.querySelector('#dock > .trust-line');
  const form = document.getElementById('composer');
  const sel = document.getElementById('mode');
  const shown = !!line && !line.hidden && line.getClientRects().length > 0;
  const out = { mode: sel ? sel.value : '', shown, focused: !!form && form.matches(':focus-within'),
    hc: document.body.classList.contains('vscode-high-contrast'), menu: !!document.querySelector('.mode-menu:not([hidden])') };
  if (!shown || !form) return out;
  const probe = document.createElement('span');
  form.appendChild(probe);
  const ink = (expr) => { probe.style.color = ''; probe.style.color = expr; return getComputedStyle(probe).color; };
  const c = getComputedStyle(line), f = getComputedStyle(form);
  const lb = line.getBoundingClientRect(), fb = form.getBoundingClientRect();
  out.line = { top: c.borderTopColor, left: c.borderLeftColor, right: c.borderRightColor, width: parseFloat(c.borderTopWidth), bottom: parseFloat(c.borderBottomWidth) };
  out.box = { left: f.borderLeftColor, right: f.borderRightColor, bottom: f.borderBottomColor, top: f.borderTopColor };
  out.joined = { lineBottom: lb.bottom, boxTop: fb.top, lineLeft: lb.left, boxLeft: fb.left, lineRight: lb.right, boxRight: fb.right };
  const act = document.activeElement;
  out.button = act && act.tagName === 'BUTTON' && form.contains(act)
    ? { visible: act.matches(':focus-visible'), name: act.getAttribute('aria-label') || act.textContent.trim().slice(0, 40) } : null;
  out.bg = f.backgroundColor;
  out.light = document.body.classList.contains('vscode-light');
  const raised = 'var(--at-raised)';
  out.want = {
    hairline: ink('var(--at-hairline-strong)'),
    rest: ink(`color-mix(in srgb, var(--at-page-mark) 30%, ${raised})`),
    mark: ink('var(--cc-warning-mark)'),
    planRest: ink(`color-mix(in srgb, var(--at-accent) 30%, ${raised})`),
    default: ink('var(--cc-edge)'),
    acceptEdits: ink('var(--cc-primary)'),
    plan: ink('var(--at-accent)'),
    bypassPermissions: ink('oklch(from var(--cc-error-mark) l c calc(h - clamp(0, h - 20, 40) * clamp(0, 61 - h, 1)))'),
    editorRaised: ink('color-mix(in srgb, white 40%, var(--vscode-editor-background))'),
    sideRaised: ink('color-mix(in srgb, white 40%, var(--vscode-sideBar-background))'),
    planRestEditor: ink('color-mix(in srgb, var(--at-accent) 30%, color-mix(in srgb, white 40%, var(--vscode-editor-background)))'),
  };
  probe.remove();
  return out;
}

const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* t: { page, call, ext, check, shot, until, reload, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, reload, folder, root } = t;
  const k = kit(t);
  const log = path.join(root, 'claude-trust-line-mode.jsonl');
  const was = await k.channels();
  const engineWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.engine").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const bypassWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.allowDangerouslySkipPermissions").globalValue;');
  const trustWas = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).folderTrust(arg).trusted === true;`, folder);
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const trustBox = page.locator('.monaco-dialog-box', { hasText: TRUST });
  const boxUp = (ms) => until(async () => ((await trustBox.count()) > 0) || null, ms);
  const answer = async (label) => {
    await trustBox.locator('.monaco-button', { hasText: label }).first().click();
    return !!await until(async () => ((await trustBox.count()) === 0) || null, 5000);
  };
  /* The frame of the side bar's own Claude Code page. */
  const inView = (ms) => until(async () => {
    const area = await page.locator(PART).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.agent || '')) !== 'Claude Code') continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  let f = null;
  let modeWas = '';
  /* Picks `mode` in the mode menu, as a click on the pill and then on its row picks it; true once the page is in it. */
  const pick = async (mode) => {
    await f.locator('.send-group .mode-pick').first().click({ timeout: 5000 });
    const row = f.locator(`.mode-menu .mode-row[data-mode="${mode}"]`);
    if (!await until(async () => (await row.count()) > 0 || null, 5000, 100)) {
      await page.keyboard.press('Escape');
      return false;
    }
    await row.first().click({ timeout: 5000 });
    return !!await until(async () => { const x = await f.evaluate(readEdges); return x.mode === mode && !x.menu ? x : null; }, 5000, 100);
  };
  try {
    await k.standIn('Stand-in trust line mode', '', log);
    await k.setting('agentTower.chat.engine', 'claude');
    /* Bypass permissions is listed in the mode menu only while this setting allows it. */
    await k.setting('agentTower.chat.claude.allowDangerouslySkipPermissions', true);
    await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
    /* A window that holds no answer about the folder, whose record says it is not trusted. */
    await reload();
    await until(() => ext('return !!(api && api.test);').catch(() => false), 60000);
    const untrusted = trustWas ? await k.untrust(folder) : { trusted: false };
    check(!!untrusted && untrusted.trusted === false, "the workspace folder is not trusted in Claude Code's record", untrusted);
    await call('await vscode.commands.executeCommand("agentTower.chat.openSidebar"); return true;').catch(() => {});
    const asked = await boxUp(30000);
    f = await inView(30000);
    if (!check(!!asked && !!f, "the side bar's Claude Code page asks about the folder", { asked: !!asked, page: !!f })) return;
    check(await answer('Cancel'), 'Cancel puts the box away');
    const docked = await until(async () => { const x = await f.evaluate(readEdges); return x.shown ? x : null; }, 10000, 200);
    if (!check(!!docked, "the page's line about the folder shows on top of the message box", docked)) return;
    modeWas = docked.mode;
    const offered = await f.evaluate(() => [...document.getElementById('mode').options].map((o) => o.value));
    check(MODES.every(([m]) => offered.includes(m)), 'the mode menu offers Manual, Accept edits, Plan and Bypass permissions while the folder is not trusted', offered);

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      for (const [mode, label] of MODES) {
        if (!check(await pick(mode), `${label} is picked in the mode menu (${name})`, await f.evaluate(readEdges))) continue;
        /* At rest: the focus out of the box, the box's edge eased into its colour at rest. */
        await f.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
        const restOk = (y) => y.line && !y.focused && y.box.left === (y.hc ? y.want.hairline : mode === 'plan' ? y.want.planRest : y.want.rest);
        const rest = await until(async () => { const y = await f.evaluate(readEdges); return restOk(y) ? y : null; }, 3000, 100) || await f.evaluate(readEdges);
        const l = rest.line;
        if (!check(!!l, `the line shows (${name}, ${label})`, rest)) continue;
        check(near(rest.joined.lineBottom, rest.joined.boxTop) && near(rest.joined.lineLeft, rest.joined.boxLeft) && near(rest.joined.lineRight, rest.joined.boxRight),
          `the line and the message box are one box (${name}, ${label})`, rest.joined);
        if (rest.hc) {
          check(l.top === rest.want.mark && l.left === rest.want.mark && l.right === rest.want.mark,
            `at rest the line's edge is the warning colour in a high contrast theme, whatever the mode (${name}, ${label})`, { edge: l, mark: rest.want.mark });
        } else {
          const want = mode === 'plan' ? rest.want.planRest : rest.want.rest;
          check(l.top === want && l.left === want && l.right === want && rest.box.left === want && l.bottom === 0,
            `at rest the line's edge is the box's, ${mode === 'plan' ? "the theme's accent 30% into the raised surface" : "the page's orange 30% into the raised surface"} (${name}, ${label})`,
            { edge: l, box: rest.box, want, hairline: rest.want.hairline });
        }
        if (rest.light && !rest.hc && mode === 'default') {
          check(rest.bg === rest.want.editorRaised, `in Light Modern the box's ground is white 40% into the editor's ground, in the side bar too (${label})`,
            { bg: rest.bg, editor: rest.want.editorRaised, sideBar: rest.want.sideRaised });
        }
        if (rest.light && !rest.hc && mode === 'plan') {
          check(rest.line.top === rest.want.planRestEditor && rest.box.left === rest.want.planRestEditor,
            "in Light Modern the plan mode's edge at rest of the line and the box is the accent 30% into that same ground", { line: rest.line, box: rest.box, want: rest.want.planRestEditor });
        }
        /* With the focus in the box. */
        await f.locator('#input').focus();
        const want = rest.want[mode];
        const litOk = (y) => y.line && y.focused && (y.hc || y.box.left === want);
        const lit = await until(async () => { const y = await f.evaluate(readEdges); return litOk(y) ? y : null; }, 3000, 100) || await f.evaluate(readEdges);
        if (lit.hc) {
          check(!!lit.line && lit.line.top === lit.want.mark && lit.line.left === lit.want.mark,
            `with the focus in the box the line keeps the warning colour in a high contrast theme (${name}, ${label})`, lit.line && { edge: lit.line, mark: lit.want.mark });
        } else {
          check(!!lit.line && lit.focused && lit.line.top === want && lit.line.left === want && lit.line.right === want && lit.box.left === want && lit.box.top === lit.want.hairline,
            `with the focus in the box the line and the box take the mode's colour together, ${{ default: "Claude's orange", acceptEdits: 'the text colour', plan: "the theme's accent", bypassPermissions: "the panel's error red" }[mode]}, the box's top under the line the hairline (${name}, ${label})`,
            lit.line && { edge: lit.line, box: lit.box, want, focused: lit.focused });
        }
        /* A button in the box focused from the keyboard, after the message field: the box's edge and the line's go back
           to their edge at rest. The field matches :focus-visible, so the focus moved on from it does too. */
        if (!lit.hc) {
          await f.evaluate(() => { const b = [...document.querySelectorAll('#composer button')].find((x) => x.getClientRects().length > 0 && x.tabIndex >= 0 && !x.disabled); if (b) b.focus(); });
          const restWant = mode === 'plan' ? rest.want.planRest : rest.want.rest;
          const onBtn = await until(async () => { const y = await f.evaluate(readEdges); return y.button && y.line && y.box.left === restWant ? y : null; }, 3000, 100) || await f.evaluate(readEdges);
          check(!!onBtn.button && onBtn.button.visible && onBtn.box.left === restWant && !!onBtn.line && onBtn.line.top === restWant && onBtn.line.left === restWant,
            `with a button in the box focused from the keyboard the box's edge and the line's are their edge at rest again (${name}, ${label})`,
            { button: onBtn.button, box: onBtn.box, line: onBtn.line, want: restWant });
          if (name === 'light' && mode === 'plan') {
            await pointerAway(page, f, until);
            await shot('claude-trust-line-mode-05-light-button-focus', { part: PART, features: ['claude-box-light-focus'],
              expect: `The secondary side bar with the Claude Code page in Light Modern, in plan mode, a button in the message box (${onBtn.button ? onBtn.button.name : 'a button'}) with its keyboard focus ring. The message box's ground is pure white, not the light grey of the side bar around it. The amber-tinted line about the folder not being trusted sits on top of the box as one box with it, and the edge round both is the pale blue of plan mode at rest, not the stronger accent blue of a focused box.` });
          }
          await f.locator('#input').focus();
        }
        await pointerAway(page, f, until);
        if (name === 'dark' && mode === 'plan') {
          await f.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
          await until(async () => { const y = await f.evaluate(readEdges); return restOk(y) ? y : null; }, 3000, 100);
          await shot('claude-trust-line-mode-01-dark-plan', { part: PART, features: ['claude-trust-line-mode'],
            expect: 'The secondary side bar with the Claude Code page in Dark Modern, the message box not focused and in plan mode (its mode pill shows the plan icon). Joined to the top of the message box, as one box with rounded top corners, the amber-tinted line "This folder isn\'t trusted, so Claude Code doesn\'t start a session here." with Review trust and a close x. The edge round the line\'s top and sides and round the message box is a dim blue, the same on both, not grey and not orange; a thin grey line between the line and the box.' });
        } else if (name === 'dark' && mode === 'bypassPermissions') {
          await shot('claude-trust-line-mode-02-dark-bypass', { part: PART, features: ['claude-trust-line-mode'],
            expect: 'The secondary side bar with the Claude Code page in Dark Modern, the message box focused and in Bypass permissions. The amber-tinted line about the folder not being trusted sits on top of the message box as one box with it, and the edge round both is the same red, not orange; between the line and the box a thin grey line, not red.' });
        } else if (name === 'light' && mode === 'acceptEdits') {
          await shot('claude-trust-line-mode-03-light-accept-edits', { part: PART, features: ['claude-trust-line-mode'],
            expect: 'The secondary side bar with the Claude Code page in Light Modern, the message box focused and in Accept edits. The amber-tinted line about the folder not being trusted sits on top of the message box as one box with it, and the edge round both is the same dark grey of the text, not the clay orange of Manual; between the line and the box a thin light grey line.' });
        } else if (name === 'high contrast' && mode === 'plan') {
          await shot('claude-trust-line-mode-04-high-contrast-plan', { part: PART, features: ['claude-trust-line-mode'],
            expect: 'The secondary side bar with the Claude Code page in Default High Contrast, the message box focused and in plan mode. The line about the folder not being trusted, on black, has a pale amber edge at its top and sides; the message box under it has the theme\'s orange focus edge. The line\'s edge is not orange and not blue.' });
        }
      }
    }
  } finally {
    if (await trustBox.count().catch(() => 0)) await answer('Cancel').catch(() => {});
    if (f && modeWas) await pick(modeWas).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (trustWas) await k.trust(folder).catch(() => {});
    await k.setting('agentTower.chat.claude.allowDangerouslySkipPermissions', bypassWas).catch(() => {});
    await k.setting('agentTower.chat.engine', engineWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), readEdges };
