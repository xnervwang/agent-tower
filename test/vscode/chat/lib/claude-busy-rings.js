// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's Permission rules dialog while a rule change made in it is in progress, as the new look of the Claude
 * Code panel draws it. Measured in the window (getComputedStyle and the parts' boxes) for test/vscode/chat/run.js, with
 * a stand-in claude program channel whose profile (helper/stand-in-profiles/t1-menu-mcp.js) lists two allow rules. Once
 * the dialog is open, the program holds back its answers to list_permission_rules (CLAUDE_STAND_IN_HOLD) until the
 * step releases them, so the in-progress state stays on screen. In the window's theme, Dark Modern:
 *
 *   settled   once its rules are drawn, the dialog is marked settled (data-settled) and records its height
 *             (--cl-settled-height), which it keeps while it reloads
 *   at rest   Remove on a rule asks "Remove allow rule?" with Remove rule and Cancel
 *   working   after Remove rule is pressed, the button says Removing…, preceded by the spinning ring that the panel's
 *             new look puts before anything its dialogs mark as working: open at the top, in Claude's orange. The button
 *             keeps its width, and both buttons are drawn disabled with dashed edges, the working one's text in the
 *             error label colour and Cancel's in the disabled text colour
 *
 * The channel setting is restored afterwards.
 */
const fs = require('fs');
const path = require('path');
const { kit } = require('./t1-menu');
const SP = require('./screen-px');
const palette = require('../../../../chat/test/ui/palette');

const EDITOR = '#workbench\\.parts\\.editor';
const BOX = '.cl-cover > .cl-dialog-box.cl-settings-box';
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');

/* In the page: the Permission rules dialog's height and whether it is settled, its rules, and the confirmation panel
   shown before a rule is removed, with its buttons, the working button's ring and the colours its text should have.
   Null while the dialog is closed. */
function readRules(box) {
  const b = document.querySelector(box);
  if (!b || !b.getClientRects().length) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data]; };
  /* The colour the page's CSS variable `token` resolves to, read from a temporary element added to the dialog. */
  const ink = (token) => { const p = document.createElement('span'); p.style.color = `var(${token})`; b.append(p); const c = rgba(getComputedStyle(p).color).slice(0, 3).join(); p.remove(); return c; };
  const cs = getComputedStyle(b);
  const row = b.querySelector('.cl-rule-panel > .cl-rule-buttons');
  const buttons = row ? [...row.querySelectorAll(':scope > button')] : [];
  const one = (n) => {
    const s = getComputedStyle(n);
    const work = n.querySelector('[data-working]');
    const r = work ? getComputedStyle(work, '::before') : null;
    return { text: n.textContent, width: n.getBoundingClientRect().width, rest: n.querySelector('[data-at-rest]') ? n.querySelector('[data-at-rest]').getAttribute('data-at-rest') : '',
      border: s.borderTopStyle, pointer: s.pointerEvents, color: rgba(s.color).slice(0, 3).join(),
      ring: r && { content: r.content, width: parseFloat(r.width), height: parseFloat(r.height), ink: rgba(r.borderRightColor).slice(0, 3).join(), top: rgba(r.borderTopColor)[3], animation: r.animationName, state: r.animationPlayState } };
  };
  return { height: b.getBoundingClientRect().height, settled: b.hasAttribute('data-settled'), kept: parseFloat(cs.getPropertyValue('--cl-settled-height')) || 0,
    rules: b.querySelectorAll('.cl-rule-remove').length, title: (b.querySelector('.cl-rule-panel-title') || {}).textContent || '',
    busy: !!row && row.hasAttribute('data-busy'), buttons: buttons.map(one), error: ink('--ef-error-label'), off: ink('--cc-disabled-text'),
    dark: document.body.classList.contains('vscode-dark') };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const PX = await SP.screenPx(t.page);
  const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
  const { page, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const log = path.join(root, 'claude-busy-rings.jsonl');
  /* The file whose presence lets the list_permission_rules answers through: it exists at first, so the dialog opens
     with its rules, and is removed just before Remove rule is pressed. */
  const letGo = path.join(root, 'claude-busy-rings-rules');
  fs.writeFileSync(letGo, '');
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in busy rings', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: 't1-menu-mcp', CLAUDE_STAND_IN_HOLD: `list_permission_rules=${letGo}` } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'Claude Code\'s own record marks the workspace folder as trusted', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await f.fill('#input', '/permissions');
    await f.press('#input', 'Enter');
    const list = await until(async () => { const x = await f.evaluate(readRules, BOX); return x && x.rules === 2 && x.settled ? x : null; }, 30000, 300);
    const listSeen = list || await f.evaluate(readRules, BOX);
    if (!check(!!list, '/permissions opens Permission rules with the program\'s two rules, the dialog settled once they are drawn', listSeen)) return;
    check(near(list.kept, list.height, 1), 'the dialog\'s recorded height matches its height with the rules drawn', { kept: list.kept, height: list.height });

    await f.locator(`${BOX} .cl-rule-remove`).first().click({ timeout: 5000 });
    const ask = await until(async () => { const x = await f.evaluate(readRules, BOX); return x && x.buttons.length === 2 && x.buttons[0].text === 'Remove rule' ? x : null; }, 5000, 100);
    if (!check(!!ask && ask.title === 'Remove allow rule?' && !ask.busy && !ask.buttons[0].ring, 'Remove on a rule asks Remove allow rule? with Remove rule and Cancel, and nothing is busy yet',
      ask || await f.evaluate(readRules, BOX))) return;
    const rest = ask.buttons[0].width;

    fs.unlinkSync(letGo);
    await f.locator(`${BOX} .cl-rule-panel > .cl-rule-buttons > button`).first().click({ timeout: 5000 });
    const busy = await until(async () => { const x = await f.evaluate(readRules, BOX); return x && x.busy && x.buttons[0].text === 'Removing\u2026' ? x : null; }, 10000, 100);
    const busySeen = busy || await f.evaluate(readRules, BOX);
    if (check(!!busy, 'pressing Remove rule shows Removing… while the program handles the request, and the button row is busy', busySeen)) {
      const b = busy.buttons[0], r = b.ring;
      check(b.rest === 'Remove rule' && !!r && r.content === '""' && r.width >= 8 && r.width === r.height && r.top === 0 && r.animation === 'cl-working-turn' && r.state === 'running'
        && (!busy.dark || r.ink === palette.rgb(palette.colour('claude-code', 'orange')).join()),
      'Removing… follows the panel\'s spinning ring, open at the top, in Claude\'s orange', b);
      check(near(b.width, rest), 'Remove rule stays as wide as it was at rest while it says Removing…', { rest, working: b.width });
      check(busy.buttons.every((x) => x.border === 'dashed' && x.pointer === 'none'), 'both buttons are drawn disabled, with dashed edges, and ignore clicks', busy.buttons);
      check(b.color === busy.error && busy.buttons[1].color === busy.off, 'Removing… is in the error label colour, and Cancel in the disabled text colour', { buttons: busy.buttons, error: busy.error, off: busy.off });
      check(near(busy.height, ask.height, 1), 'the dialog keeps its height while it works', { before: ask.height, working: busy.height });
      await shot('claude-busy-rings-01-removing', { features: ['claude-busy-rings'], part: EDITOR,
        expect: 'The page dimmed under the Permission rules dialog showing "Remove allow rule?" with a rule and its source under it, a grey note, then two buttons with dashed edges on a faint grey fill: the first one says "Removing…" in red after a small orange ring open at its top, centred in a button as wide as "Remove rule" would make it, and "Cancel" is in grey. Nothing in the dialog is faded but those two buttons.' });
    }
    fs.writeFileSync(letGo, '');
    check(!!await until(async () => { const x = await f.evaluate(readRules, BOX); return x && !x.busy ? x : null; }, 30000, 300), 'once the program has answered, the buttons are no longer busy', await f.evaluate(readRules, BOX));
    await page.keyboard.press('Escape');
    await until(async () => !(await f.evaluate((s) => !!document.querySelector(s), BOX)) || null, 5000);
  } finally {
    if (!fs.existsSync(letGo)) fs.writeFileSync(letGo, '');
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readRules };
