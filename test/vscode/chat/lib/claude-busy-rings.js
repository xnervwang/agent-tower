// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's Permission rules dialog while a change it asked for is on its way, as the Claude Code panel's new look
 * draws it, measured in the window (getComputedStyle and the parts' boxes) for test/vscode/chat/run.js, on the stand-in
 * claude program of a channel whose profile (helper/stand-in-profiles/t1-menu-mcp.js) lists two allow rules; once the
 * dialog is open, the program's answers to list_permission_rules wait (CLAUDE_STAND_IN_HOLD) until the step lets them
 * go, so that the change is seen while it waits. In the theme the window has, Dark Modern:
 *
 *   settled   with its rules drawn the dialog is settled (data-settled) and keeps the height it has
 *             (--cl-settled-height), which it keeps while it loads again
 *   at rest   Remove on a rule asks Remove allow rule? with Remove rule and Cancel
 *   working   Remove rule pressed says Removing… after the turning ring the panel's new look draws before what its
 *             dialogs mark as working: open at its top, turning, in Claude's orange; the button as wide as it was at
 *             rest; the row of buttons drawn as buttons that cannot be pressed, dashed, the one that works in the error
 *             label, the other in the words of a button that cannot be pressed
 *
 * The channel setting is put back as it was.
 */
const fs = require('fs');
const path = require('path');
const { kit } = require('./t1-menu');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const BOX = '.cl-cover > .cl-dialog-box.cl-settings-box';
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');

/* In the page: the Permission rules dialog, its height and whether it is settled, its list of rules, and the panel
   that asks before a rule is removed, its buttons, the ring of the one that works and the colours its words are to
   have; null while it is not open. */
function readRules(box) {
  const b = document.querySelector(box);
  if (!b || !b.getClientRects().length) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data]; };
  /* The colour a token of the page gives, read from a part put in the dialog for the moment. */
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
  /* The program's list_permission_rules answers wait while this file is not there: there at first, so that the dialog
     opens with its rules, taken away before Remove rule is pressed. */
  const letGo = path.join(root, 'claude-busy-rings-rules');
  fs.writeFileSync(letGo, '');
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in busy rings', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: 't1-menu-mcp', CLAUDE_STAND_IN_HOLD: `list_permission_rules=${letGo}` } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await f.fill('#input', '/permissions');
    await f.press('#input', 'Enter');
    const list = await until(async () => { const x = await f.evaluate(readRules, BOX); return x && x.rules === 2 && x.settled ? x : null; }, 30000, 300);
    const listSeen = list || await f.evaluate(readRules, BOX);
    if (!check(!!list, '/permissions opens Permission rules with the program\'s two rules, the dialog settled once they are drawn', listSeen)) return;
    check(near(list.kept, list.height, 1), 'the dialog keeps the height it has with its rules drawn', { kept: list.kept, height: list.height });

    await f.locator(`${BOX} .cl-rule-remove`).first().click({ timeout: 5000 });
    const ask = await until(async () => { const x = await f.evaluate(readRules, BOX); return x && x.buttons.length === 2 && x.buttons[0].text === 'Remove rule' ? x : null; }, 5000, 100);
    if (!check(!!ask && ask.title === 'Remove allow rule?' && !ask.busy && !ask.buttons[0].ring, 'Remove on a rule asks Remove allow rule? with Remove rule and Cancel, nothing working',
      ask || await f.evaluate(readRules, BOX))) return;
    const rest = ask.buttons[0].width;

    fs.unlinkSync(letGo);
    await f.locator(`${BOX} .cl-rule-panel > .cl-rule-buttons > button`).first().click({ timeout: 5000 });
    const busy = await until(async () => { const x = await f.evaluate(readRules, BOX); return x && x.busy && x.buttons[0].text === 'Removing\u2026' ? x : null; }, 10000, 100);
    const busySeen = busy || await f.evaluate(readRules, BOX);
    if (check(!!busy, 'Remove rule pressed says Removing… while the program is asked, the row of buttons busy', busySeen)) {
      const b = busy.buttons[0], r = b.ring;
      check(b.rest === 'Remove rule' && !!r && r.content === '""' && r.width >= 8 && r.width === r.height && r.top === 0 && r.animation === 'cl-working-turn' && r.state === 'running'
        && (!busy.dark || r.ink === '217,119,87'),
      'Removing… after the panel\'s turning ring, open at its top, in Claude\'s orange', b);
      check(near(b.width, rest), 'Remove rule stays as wide as it was at rest while it says Removing…', { rest, working: b.width });
      check(busy.buttons.every((x) => x.border === 'dashed' && x.pointer === 'none'), 'both buttons are drawn as buttons that cannot be pressed, dashed, and take no press', busy.buttons);
      check(b.color === busy.error && busy.buttons[1].color === busy.off, 'Removing… in the error label, Cancel in the words of a button that cannot be pressed', { buttons: busy.buttons, error: busy.error, off: busy.off });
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
