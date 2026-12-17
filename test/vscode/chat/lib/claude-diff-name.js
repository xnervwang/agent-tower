// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a screen reader calls a change's lines on Claude Code's request cards and on the calls' rows, as the Claude
 * Code panel's new look names its diff, for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-diff-name.js; chat/media/claude-diff-name.js): a card's box is a group "Proposed
 * change" holding a group named for the file, "New file report.js" for a Write of a new file and "Diff of total.js:
 * 1 line added, 1 removed" for an Edit; each row's box is a group named for its change, "New file report.js" once the
 * Write is allowed, "Not applied: " before the name of a declined call's change ("Text of extra.js" for a declined
 * Write) and "Stopped: " before that of a call stopped while it ran. Read as attributes and, where Playwright gives
 * it, in the page's accessibility tree, in a dark and a light theme. The theme and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-diff-name] Make the changes.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';

/* The names on the page: the open request card's box and the lines in it ({ role, label }, null with no open card),
   and each call row's box with a change, in order, with its tool's name and summary; whether the theme is light. */
function readNames() {
  const named = (n) => (n ? { role: n.getAttribute('role'), label: n.getAttribute('aria-label') } : null);
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const box = [...document.querySelectorAll('#log .permission:not(.settled) .perm-diff')].find(shown) || null;
  const lines = box ? [...box.children].find((c) => c.classList.contains('diff-rows')) || null : null;
  const rows = [...document.querySelectorAll('#log .tool:not(.other)')].map((r) => {
    const d = r.querySelector('.tool-diff');
    if (!d || d.hidden) return null;
    return { tool: (r.querySelector('.tool-name') || {}).textContent || '', summary: ((r.querySelector('.tool-summary') || {}).textContent || '').trim(), ...named(d) };
  }).filter(Boolean);
  return { card: box ? { box: named(box), lines: named(lines) } : null, rows, light: document.body.classList.contains('vscode-light'),
    proposed: document.querySelectorAll('[aria-label="Proposed change"]').length };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const { NEW, EDIT, EXTRA, DONE } = C.turnOf('claude-diff-name');
  C.putFiles(folder, { [EDIT.file]: EDIT.before });
  for (const f of [NEW.file, EXTRA.file]) fs.rmSync(path.join(folder, f), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const conv = await C.open(t, { channel: 'Stand-in diff names' });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  const read = () => f.evaluate(readNames);
  /* The page's accessibility tree under the log, as Playwright reads it; null where this Playwright has no
     ariaSnapshot. */
  const tree = async () => {
    const log = f.locator('#log');
    return typeof log.ariaSnapshot === 'function' ? log.ariaSnapshot() : null;
  };
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /* A group named `name` in the tree's YAML, which quotes the whole key when the name holds ": ". */
  const group = (name) => `- '?group "${escape(name)}"'?`;
  /* Whether the tree has a group named `outer` holding one named `inner`, the next group under it. */
  const nests = (yaml, outer, inner) => new RegExp(`^(\\s*)${group(outer)}:\\n\\1\\s+${group(inner)}`, 'm').test(yaml);
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision) => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  /* Reads the open card until its lines are named, in theme `kind`. */
  const cardIn = async (kind) => (await until(async () => { const v = await read(); return v.card && v.card.lines && v.card.lines.label && v.light === (kind === 'light') ? v : null; }, 20000, 300)) || read();
  /* The card's names: the box Proposed change and its lines `want`, in the attributes and in the tree. */
  const judgeCard = async (tag, kind, want) => {
    const v = await cardIn(kind);
    check(!!v.card && v.card.box.role === 'group' && v.card.box.label === 'Proposed change' && v.card.lines.role === 'group' && v.card.lines.label === want,
      `${tag}: the card's box is the group "Proposed change" and its lines the group "${want}"`, v.card);
    const yaml = await tree();
    if (yaml === null) console.log('  note  this Playwright has no ariaSnapshot; the accessibility tree is not read');
    else check(nests(yaml, 'Proposed change', want), `${tag}: the accessibility tree has the group "${want}" in the group "Proposed change"`, yaml.slice(0, 1500));
  };
  try {
    await C.send(f, MESSAGE);
    const w = await cardWith((c) => c.label === 'Allow write to' && c.tool === `${path.basename(NEW.file)}?`);
    if (!check(!!w, 'the Write of report.js asks with its card', await f.evaluate(C.readCards))) return;

    // DN1. A new file's card, dark and light.
    await judgeCard('the Write of a new file, dark', 'dark', 'New file report.js');
    await pointerAway(t.page, f, t.until);
    await shot('diff-name-01-card-dark', { features: ['claude-diff-name'], part: C.EDITOR,
      expect: 'Over the message box the card "Allow write to report.js?" with "Creates the file." under it, then a box of the three lines of the new file, each with its number 1 to 3 at the left and no plus sign: "const a = 1;", "const b = 2;", "module.exports = a + b;". At the right the diff tab of report.js the request opens. The names a screen reader reads ("Proposed change", "New file report.js") are not drawn. Not: an empty box in the card, a second box in it, or two columns.' });
    await theme(LIGHT);
    await judgeCard('the Write of a new file, light', 'light', 'New file report.js');
    await theme(DARK);
    await answer(w.request, 'allowOnce');

    // DN2. An edit's card, then a second new file's; both declined.
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === `${path.basename(EDIT.file)}?`);
    if (!check(!!e, 'the Edit of total.js asks with its card', await f.evaluate(C.readCards))) return;
    await judgeCard('the Edit, dark', 'dark', 'Diff of total.js: 1 line added, 1 removed');
    await answer(e.request, 'deny');
    const x = await cardWith((c) => c.label === 'Allow write to' && c.tool === `${path.basename(EXTRA.file)}?`);
    if (!check(!!x, 'the Write of extra.js asks with its card', await f.evaluate(C.readCards))) return;
    await judgeCard('the Write of another new file, dark', 'dark', 'New file extra.js');
    await answer(x.request, 'deny');

    // DN3. The rows once the turn has ended, dark and light.
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, NEW.file) === NEW.after && C.fileText(folder, EXTRA.file) === null && C.fileText(folder, EDIT.file) === EDIT.before,
      'report.js was written; extra.js was not, and total.js is as it was', { report: C.fileText(folder, NEW.file), extra: C.fileText(folder, EXTRA.file), total: C.fileText(folder, EDIT.file) });
    const rowsWant = ['New file report.js', 'Not applied: Diff of total.js: 1 line added, 1 removed', 'Not applied: Text of extra.js', 'Stopped: Diff of total.js: 2 lines added, 1 removed'];
    for (const kind of ['dark', 'light']) {
      if (kind === 'light') await theme(LIGHT);
      const v = (await until(async () => { const r = await read(); return r.light === (kind === 'light') && r.rows.length >= rowsWant.length ? r : null; }, 20000, 300)) || await read();
      check(v.rows.length === rowsWant.length && v.rows.every((r, i) => r.role === 'group' && r.label === rowsWant[i]),
        `${kind}: each row's box is a group named for its change: ${rowsWant.join('; ')}`, v.rows);
      check(v.proposed === 0 && !v.card, `${kind}: no answered card is left with a group "Proposed change"`, { proposed: v.proposed, card: v.card });
      const yaml = await tree();
      if (yaml !== null) {
        check(rowsWant.every((l) => new RegExp(group(l)).test(yaml)), `${kind}: the accessibility tree has a group for each row's change`, yaml.slice(0, 2500));
      }
      await pointerAway(t.page, f, t.until);
      if (kind === 'dark') {
        await shot('diff-name-02-rows-dark', { features: ['claude-diff-name'], part: C.EDITOR,
          expect: 'The conversation after the turn: the rows "Write report.js" (+3, its three numbered lines in colour), "Edit total.js" and "Write extra.js" each marked Declined with their lines drawn without colour, and a last "Edit total.js" marked Stopped whose lines (one removed, two added) are drawn without colour, then the reply "report.js is written; the other changes were not made." The names a screen reader reads are not drawn. Not: a card still open, or a row without its lines.' });
      } else {
        await shot('diff-name-03-rows-light', { features: ['claude-diff-name'], part: C.EDITOR,
          expect: 'The same rows in the light theme, on white: "Write report.js" with its lines in colour, the two declined calls and the stopped one with theirs without colour. Not: a card still open, or a row without its lines.' });
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readNames };
