// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room under a Claude Code page's call boxes and the edge of a declined command's box, as the Claude Code panel's
 * new look draws them, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-box-foot.js; chat/media/claude-box-foot.css, claude-call-marks.css), in an editor tab
 * with the times and figures over the rows turned off, since the panel shows none:
 *   BF1 in Dark 2026, under the edit's box the next row starts 9.5px down, its name's line 14.5px down (its words 16.5px
 *       down where the name's font is the panel's) and its dot's middle 24px down; under the declined command's box the
 *       next row starts 9.5px down too; under the failed command's box the reply's row starts 14.5px down and its first
 *       paragraph 24.5px down (its words 26.5px). Lengths are read from the layout, not from the words' boxes, which
 *       take their height from the machine's font.
 *   BF2 in Default High Contrast, the declined command's box has the theme's contrast border as its edge and the failed
 *       command's (exit code 1) the error text's colour; in Dark 2026 both have the shell box's edge (--cc-well-border).
 * Colours are compared as the page resolves its variables, lengths within half a pixel. The theme, the times and
 * figures and the channel setting are put back.
 */
const { kit, sentIn } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { FOOT } = require('../helper/stand-in-turns/claude-box-foot');
const path = require('path');

const THEMES = Object.freeze([['Dark 2026', 'dark'], ['Default High Contrast', 'high-contrast']]);
const SETTINGS = Object.freeze(['agentTower.chat.timestamps', 'agentTower.chat.turnFigures']);
const EDITOR = '#workbench\\.parts\\.editor';
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
const same = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= 1);

/* In the page: the four call rows of the turn and its reply, for each row the box (the change's box where it draws the
   edge), the edge, the name's text and the dot; and the values the page resolves its variables to; null until they are
   all drawn, the turn has ended and the rows show no times or figures. */
function readFoot(words) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
  const probe = (prop, value) => { const p = document.createElement('div'); p.style.setProperty(prop, value); document.body.append(p); const v = getComputedStyle(p).getPropertyValue(prop); p.remove(); return v; };
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  const textTop = (e) => { if (!e) return null; const rg = document.createRange(); rg.selectNodeContents(e); const r = [...rg.getClientRects()].find((x) => x.width > 0); return r ? r.top : null; };
  const rows = [...document.querySelectorAll('#log > .tool.tl')].filter(shown);
  const byName = (name, say) => rows.find((r) => r.dataset.tool === name && (!say || ((r.querySelector('.tool-summary') || {}).textContent || '').includes(say))) || null;
  const read = (row) => {
    if (!row) return null;
    let box = row.querySelector(':scope > .tool-body');
    if (!shown(box)) return null;
    if (parseFloat(getComputedStyle(box).borderTopWidth) === 0) { const d = box.querySelector(':scope > .tool-diff.cc-row'); if (shown(d)) box = d; }
    const b = box.getBoundingClientRect();
    const s = getComputedStyle(box);
    const d = getComputedStyle(row, '::before');
    const meta = row.querySelector(':scope > .meta');
    return { top: row.getBoundingClientRect().top, boxTop: b.top, boxBottom: b.bottom, edge: { width: parseFloat(s.borderTopWidth), style: s.borderTopStyle, color: rgba(s.borderTopColor) },
      name: textTop(row.querySelector(':scope > .tool-head .tool-name')), dot: row.getBoundingClientRect().top + parseFloat(d.top) + parseFloat(d.height) / 2,
      next: row.dataset.next || '', meta: meta ? meta.getBoundingClientRect().height : 0, state: (row.querySelector(':scope > .tool-head > .tool-state') || {}).className || '' };
  };
  const nameOf = (row) => {
    if (!row) return null;
    const head = row.querySelector(':scope > .tool-head');
    const name = head && head.querySelector('.tool-name');
    const d = getComputedStyle(row, '::before');
    return { top: row.getBoundingClientRect().top, line: head ? head.getBoundingClientRect().top : null, lineHeight: name ? getComputedStyle(name).lineHeight : '',
      dot: row.getBoundingClientRect().top + parseFloat(d.top) + parseFloat(d.height) / 2 };
  };
  const edit = byName('Edit');
  const readRow = byName('Read');
  const declined = byName('Bash', words.declined);
  const failed = byName('Bash', words.failed);
  const reply = [...document.querySelectorAll('#log > .msg.reply')].filter(shown).find((r) => (r.textContent || '').includes(words.done));
  const status = document.body.dataset.status || '';
  if (!edit || !readRow || !declined || !failed || !reply || status !== 'idle') return null;
  const theme = document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  return { theme, edit: read(edit), read: nameOf(readRow), declined: read(declined), failed: read(failed), afterDeclined: nameOf(failed),
    reply: { top: reply.getBoundingClientRect().top, first: (() => { const p = reply.querySelector('.md > :first-child'); return p ? p.getBoundingClientRect().top : null; })() }, well: rgba(probe('color', 'var(--cc-well-border)')), contrast: rgba(probe('color', 'var(--vscode-contrastBorder)')),
    error: rgba(probe('color', 'var(--cc-error-text)')) };
}

async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const settingsWas = await call('return arg.map((key) => vscode.workspace.getConfiguration().inspect(key).globalValue);', SETTINGS);
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg[0], arg[1] === null ? undefined : arg[1], vscode.ConfigurationTarget.Global); return true;', [key, value === undefined ? null : value]);
  const log = path.join(root, 'claude-box-foot.jsonl');
  let id = '';
  let f = null;
  try {
    await setting('agentTower.chat.timestamps', false);
    await setting('agentTower.chat.turnFigures', false);
    await theme(THEMES[0][0]);
    await k.standIn('Stand-in box foot', 'claude-box-foot', log);
    await k.trust(folder);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, '[turn:claude-box-foot] boxes');
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-box-foot]'))), 'the message goes to the stand-in program', sentIn(log));
    const words = { declined: FOOT.declined.description, failed: FOOT.failed.description, done: FOOT.done };
    for (const [name, kind] of THEMES) {
      await theme(name);
      await pointerAway(page, f, until);
      const v = await until(async () => { const x = await f.evaluate(readFoot, words); return x && x.theme === kind && x.edit && x.declined && x.failed ? x : null; }, 60000, 300);
      if (!check(!!v, `${kind}: the turn draws the edit, the read, the declined command, the failed command and the reply`, v || await f.evaluate(readFoot, words))) continue;
      check([v.edit, v.declined, v.failed].every((r) => r.meta === 0), `${kind}: the rows show no time line, as the panel's rows have none`, [v.edit.meta, v.declined.meta, v.failed.meta]);
      if (kind === 'dark') {
        // BF1. The room under an open call's box.
        check(v.edit.next === 'row' && near(v.read.top - v.edit.boxBottom, 9.5) && near(v.read.line - v.edit.boxBottom, 14.5) && v.read.lineHeight === '19.5px',
          "dark: the row after the edit's box starts 9.5px under the box and its head, whose first line is its name's 19.5px line, 14.5px under it, so its words 16.5px under it as on the panel",
          { boxBottom: v.edit.boxBottom, row: v.read.top, line: v.read.line, lineHeight: v.read.lineHeight, next: v.edit.next });
        check(near(v.read.dot - v.edit.boxBottom, 24), "dark: and its dot's middle about 24px under the box (the panel's 24.25px)", { boxBottom: v.edit.boxBottom, dot: v.read.dot });
        check(v.declined.next === 'row' && near(v.afterDeclined.top - v.declined.boxBottom, 9.5) && near(v.afterDeclined.line - v.declined.boxBottom, 14.5),
          "dark: the row after the declined command's box starts 9.5px under the box, its head 14.5px under it",
          { boxBottom: v.declined.boxBottom, row: v.afterDeclined.top, line: v.afterDeclined.line, next: v.declined.next });
        check(v.failed.next === 'reply' && near(v.reply.top - v.failed.boxBottom, 14.5) && near(v.reply.first - v.failed.boxBottom, 24.5),
          "dark: the reply after the failed command's box starts 14.5px under the box, its first paragraph 24.5px under it, so its words 26.5px under it as on the panel",
          { boxBottom: v.failed.boxBottom, reply: v.reply, next: v.failed.next });
        // BF2, outside high contrast: the declined and the failed command share the shell box's edge.
        check(same(v.declined.edge.color, v.well) && same(v.failed.edge.color, v.well) && near(v.declined.edge.width, 1),
          "dark: the declined and the failed command's boxes have the shell box's 1px edge (--cc-well-border)", { declined: v.declined.edge, failed: v.failed.edge, well: v.well });
        await pointerAway(page, f, until);
        await shot('claude-box-foot-01-dark', { features: ['claude-box-foot'], part: EDITOR,
          expect: 'A Claude Code chat tab in Dark 2026 after one turn, no times or figures over the rows: "Edit colors.txt" with its change (red, green struck to teal, blue) in a box, and right under that box, as close as the rows above it are to one another, "Read animals.txt"; then "Bash Create an empty flag file" marked Declined with "$ touch foot/flag.txt" in its box, and close under it "Bash Show the missing file" with a red "Exit code 1" and its box; then the reply "The boxes are drawn." a little further under that box. Not: a gap under a box taller than the gap between the two rows above the Edit, or the reply pressed against the box.' });
      } else {
        // BF2. In high contrast only the failed command's edge has the error text's colour.
        check(same(v.declined.edge.color, v.contrast) && /\bdeclined\b/.test(v.declined.state), "high-contrast: the declined command's box has the theme's contrast border, as the panel's, not the error text's colour",
          { edge: v.declined.edge, contrast: v.contrast, error: v.error, state: v.declined.state });
        check(same(v.failed.edge.color, v.error) && !same(v.error, v.contrast), "high-contrast: the failed command's box (exit code 1) has the error text's colour",
          { edge: v.failed.edge, error: v.error, contrast: v.contrast });
        await pointerAway(page, f, until);
        await shot('claude-box-foot-02-high-contrast', { features: ['claude-box-foot'], part: EDITOR,
          expect: 'The same turn in Default High Contrast: the box of "Bash Create an empty flag file", marked Declined, has the same light blue edge as the Edit\'s box above it; only the box of "Bash Show the missing file", with "Exit code 1", has a red-pink edge. Not: a red-pink edge round the declined command\'s box.' });
      }
    }
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await setting('agentTower.chat.timestamps', settingsWas ? settingsWas[0] : undefined).catch(() => {});
    await setting('agentTower.chat.turnFigures', settingsWas ? settingsWas[1] : undefined).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readFoot };
