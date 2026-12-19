// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code page draws what its dialogs mark as working, beyond the ring itself (96oi), and how its dialogs
 * come in while they load, as Claude Code 2.1.352's new look has them (media/claude-look.css):
 *   buttons   a button that works is no fainter for being off: its words in the text colour after the ring, a red
 *             one's in its error label, a dialog's button on the fill of one that cannot be pressed (dashed in high
 *             contrast); the agent map's Stop in a quiet button's words; Context usage's Compacting… too
 *   rest      Permission rules' two buttons keep the width of their words at rest while one says Adding… or
 *             Removing… (data-at-rest), the row drawn as buttons that cannot be pressed, dashed, the first in the text
 *             colour, Remove rule's in its error label
 *   switches  a switch's label that works has the ring at the end of its row, by the switch
 *   marks     an option being picked has the ring in the middle of its check mark's place, the option not faded
 *   add row   Exclude keeps 4px at its sides while it works, 5px after the ring
 *   opening   a dialog that loads is kept from shrinking to its loading words: at least the height it last had with
 *             nothing loading (--cl-settled-height); one that opens loading is seen 0.2s later, unless it has its
 *             data before then, and a dialog's loading foot (data-foot) comes in 0.2s late
 *   page      each rule is a Claude Code page's, so that a Codex or OpenCode page draws its dialogs as before
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const look = fs.readFileSync(path.join(root, 'chat', 'media', 'claude-look.css'), 'utf8');
  const P = 'body[data-agent="Claude Code"]:not([data-agent="Codex"])';
  const HC = 'body.vscode-high-contrast[data-agent="Claude Code"]:not([data-agent="Codex"])';
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /* The declarations of every rule whose last selector is `sel`. */
  const block = (sel) => [...look.matchAll(new RegExp(`\\n\\s*${esc(sel)} \\{([^}]*)\\}`, 'g'))].map((m) => m[1]).join('\n');
  const has = (sel, ...decls) => decls.map((d) => block(sel).includes(d));
  const all = (n) => Array(n).fill(true);

  /* ── buttons ── */
  {
    const d = `${P} [role="dialog"]`;
    eq(has(`${d} button[data-working]:disabled`, 'opacity: 1;', 'color: var(--cc-primary);'), all(2),
      'buttons: a button that works, off while it does, is not faded: its words in the text colour after the ring');
    eq(has(`${d} button.cl-action[data-working]:disabled`, 'border-color: transparent;', 'background: var(--cc-disabled-fill);'), all(2),
      'buttons: a dialog\'s button that works is on the fill of one that cannot be pressed, as the panel draws it');
    eq(has(`${HC} [role="dialog"] button.cl-action[data-working]:disabled`, 'border-style: dashed;', 'border-color: var(--vscode-contrastBorder);', 'background: transparent;'), all(3),
      'buttons: dashed, with no fill, in a high contrast theme');
    eq(has(`${d} button.removes[data-working]:disabled`, 'color: var(--ef-error-label);'), all(1), 'buttons: a red button\'s words in the error label while it works');
    eq(has(`${d} .map-stop[data-working]:disabled`, 'color: var(--at-quiet-button-text);'), all(1), 'buttons: the agent map\'s Stopping… in a quiet button\'s words');
    eq(has(`${d} .cu-compact[aria-disabled="true"][data-working]`, 'opacity: 1;', 'color: var(--cc-primary);'), all(2), 'buttons: Context usage\'s Compacting… not faded');
  }

  /* ── rest ── */
  {
    const d = `${P} [role="dialog"]`;
    eq(has(`${d} .cl-rule-buttons [data-at-rest]`, 'display: grid;', 'justify-items: center;'), all(2), 'rest: the words at rest and the words while it works in one place');
    eq(has(`${d} .cl-rule-buttons [data-at-rest]::after`, 'content: attr(data-at-rest) / "";', 'visibility: hidden;', 'height: 0;'), all(3),
      'rest: the words at rest unseen and unread, taking their room');
    eq(has(`${d} [data-at-rest] > [data-working]`, 'display: flex;', 'justify-content: center;', 'align-items: center;', 'width: 0;', 'white-space: nowrap;'), all(5),
      'rest: the words while it works, after the ring, take no room of their own: the button keeps its width');
    eq(has(`${d} .cl-rule-panel > .cl-rule-buttons[data-busy] > button`, 'border-style: dashed;', 'background: var(--cc-disabled-fill);', 'color: var(--cc-disabled-text);', 'pointer-events: none;'), all(4),
      'rest: while one works, the row\'s buttons cannot be pressed and look it, dashed');
    eq(has(`${d} .cl-rule-panel > .cl-rule-buttons[data-busy] > button:first-child`, 'color: var(--cc-primary);'), all(1), 'rest: the one that works in the text colour');
    eq(has(`${d} .cl-rule-panel:has(> .cl-rule-confirm) > .cl-rule-buttons[data-busy] > button:first-child`, 'color: var(--ef-error-label);'), all(1), 'rest: Removing… in the error label');
  }

  /* ── switches, marks, add row ── */
  {
    const d = `${P} [role="dialog"]`;
    eq(has(`${d} :is(.cl-switch-label, .cl-memory-label)[data-working]`, 'display: flex;', 'align-items: center;'), all(2), 'switches: the label lines its words and the ring up');
    eq(has(`${d} .cl-switch-row > .cl-switch-label[data-working]`, 'flex: 1;'), all(1), 'switches: the label reaches the switch');
    eq(has(`${d} :is(.cl-switch-row > .cl-switch-label, .cl-memory-row .cl-memory-label)[data-working]::before`, 'order: 1;', 'margin-inline: auto 1px;'), all(2),
      'switches: the ring at the end of the label\'s row, by the switch');
    eq(has(`${d} .cl-option-mark[data-working]`, 'display: grid;', 'place-items: center;'), all(2), 'marks: the ring in the middle of the check mark\'s place');
    eq(has(`${d} .cl-option-mark[data-working]::before`, 'margin: 0;'), all(1), 'marks: with no room at its sides');
    eq(has(`${d} .cl-option:disabled:has(> .cl-option-mark[data-working])`, 'opacity: 1;'), all(1), 'marks: the option being picked is not faded with the others');
    eq(has(`${d} .cl-add-row > button[data-working]`, 'padding-inline: 4px;'), all(1), 'add row: Exclude keeps 4px at its sides while it works');
    eq(has(`${d} .cl-add-row > button[data-working]::before`, 'margin-inline-end: 5px;'), all(1), 'add row: 5px after the ring');
  }

  /* ── opening ── */
  {
    const box = `${P} .cl-cover > [aria-modal="true"]`;
    eq([/@property --cl-while-opening \{\s*syntax: "<number>";\s*inherits: false;\s*initial-value: 1;\s*\}/.test(look),
      /@property --cl-settled-height \{\s*syntax: "<length>";\s*inherits: false;\s*initial-value: 0px;\s*\}/.test(look),
      /@keyframes cl-opening \{ 0%, to \{ --cl-while-opening: 0; \} \}/.test(look)], all(3), 'opening: what a dialog opening holds, 0 for its first 0.2s');
    eq(new RegExp(`\\n${esc(`${box}:not([data-settled])`)},\\n${esc(`${box} [data-foot][data-working]`)} \\{\\s*animation-name: cl-opening;\\s*animation-delay: \\.2s;\\s*animation-fill-mode: backwards;\\s*\\}`).test(look),
      true, 'opening: a dialog not settled yet, and a loading foot, wait 0.2s');
    eq(has(`${box}:has(:not(button, span)[data-working], .cl-usage-loading)`, 'min-height: min(var(--cl-settled-height), 100vh - var(--cl-top, 16px) - 8px);'), all(1),
      'opening: while it loads, a dialog is as high as it last was with nothing loading, within the view');
    eq(has(`${box} [data-foot][data-working]`, 'opacity: var(--cl-while-opening);'), all(1), 'opening: a loading foot shows 0.2s late');
    eq(has(`${box}:has(:not(button, span, [data-foot])[data-working])`, 'opacity: var(--cl-while-opening);'), all(1),
      'opening: a dialog that opens loading shows 0.2s later, unless it has settled');
  }

  /* ── page ── */
  {
    const text = look.replace(/\/\*[\s\S]*?\*\//g, '');
    const heads = [...text.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((m) => m[2].trim()).filter((h) => /data-working|data-at-rest|data-busy|data-settled|data-foot|cl-while-opening/.test(h));
    const loose = heads.flatMap((h) => h.split(/,\n/)).map((s) => s.trim()).filter((s) => !/^body(\.[a-z-]+)*\[data-agent="Claude Code"\]:not\(\[data-agent="Codex"\]\) /.test(s));
    eq(loose, [], 'page: every rule of these is a Claude Code page\'s, so a Codex or OpenCode page draws its dialogs as before');
  }
};
