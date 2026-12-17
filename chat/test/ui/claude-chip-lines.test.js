// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The selection's pill on the narrow box's lines under the message box of a Claude Code or OpenCode page
 * (media/claude-composer-footer.css): 6px further from the model's name than the row's gap, as the Claude Code panel's
 * new look places its chip at its footer's fit stage 2, where the chip shares a line with the model's name. A Codex
 * page keeps its own row.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-composer-footer.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const RULES = css.rulesOf(SHEET);
const P = 'body:not([data-agent="Codex"])';
const LINES = '@container composer (max-width: 400px) or style(--fit-lines: 1)';

/* The rules inside the sheet's blocks headed `head`, as rulesOf() reads a sheet, with where each block starts. */
function inside(text, head) {
  const flat = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (let at = flat.indexOf(head); at >= 0; at = flat.indexOf(head, at + 1)) {
    const open = flat.indexOf('{', at);
    let depth = 1, j = open + 1;
    while (j < flat.length && depth) { if (flat[j] === '{') depth++; else if (flat[j] === '}') depth--; j++; }
    out.push({ at, rules: css.rulesOf(flat.slice(open + 1, j - 1)) });
  }
  return out;
}

test('on the narrow box\'s lines the pill is 6px further from the model\'s name than the row\'s gap, 8px in all, as the panel\'s chip at its fit stage 2', () => {
  const blocks = inside(SHEET, LINES);
  const set = blocks.flatMap((b) => b.rules.filter((r) => r.selector === `${P} #ctxPill`).map((r) => ({ ...r, at: b.at })));
  assert.equal(set.length, 1, 'one rule for the pill on the lines');
  assert.equal(set[0].decl['margin-left'], '6px');
  /* After the pill's own margin, which has the same specificity, so that it wins on the lines. */
  const flat = SHEET.replace(/\/\*[\s\S]*?\*\//g, '');
  const base = flat.indexOf(`${P} #ctxPill {`);
  assert.ok(base >= 0 && base < set[0].at, 'after the pill\'s own rule');
  assert.equal(css.of(RULES, `${P} #ctxPill`).margin, '0 0 0 2px', 'on one line it stands 2px past the gap, as the panel\'s chip after its divider');
  /* The row's gap (chat.css #tools) and the margin: 8px, as the panel's 340px side bar has its chip 8px after the
     model's name (its name ends at 131.72px, the chip starts at 139.72px). */
  const gap = Number((CHAT_CSS.match(/\n#tools \{[^}]*\n\s*gap: (\d+)px;/) || [])[1]);
  assert.equal(gap + 6, 8);
  assert.equal(Math.round((139.72 - 131.72) * 100) / 100, 8);
  /* The squeezed row's pill is against its neighbours: a row wider than the narrow box is never on the lines and squeezed
     at once (composer-fit.js clears data-fit before it marks the lines). */
  assert.equal(css.of(RULES, `${P} #tools[data-fit="1"] #ctxPill`).margin, '0');
});
