// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's context ring, the box over it and its Context usage dialog, for test/vscode/chat/run.js
 * on the fake backend, as the Claude Code panel draws them. The stand-in claude program (helper/claude-stand-in.js)
 * runs with the profile stand-in-profiles/t4-context-models.js, whose model counts in a window of 200,000 tokens and
 * compacts at 167,000, and a turn of stand-in-turns/t4-context-usage.js leaves 26,000 tokens in the context. Then the
 * ring's name says 13% of the window, as do the figures under the reply, until the program's account names where it
 * compacts; hovered, the account comes, the ring's name says 16% of those 167,000 and the box 84% is left until the program
 * compacts (26,000 of 167,000), "Click to see what fills the context. You can compact from there." and the count "26.0k / 200.0k tokens (13%)", with no
 * Compact now or cost of its own; a click on the ring opens the Context usage dialog with the model, "26k / 200k tokens
 * (13%)", a bar, the table of the program's categories with the buffer last, the CLAUDE.md read and Compact; Esc
 * closes it and puts the keyboard back in the message box; /context typed in the box opens the same dialog and sends
 * the program nothing.
 */
const fs = require('fs');
const path = require('path');
const { openClaude, hoverRing, openDialog, closeDialog, EDITOR } = require('./t4-context');
const { pointerAway } = require('./pointer-away');

const USED = 26000;
const PROFILE = 't4-context-models';

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot } = t;
  /* The page asks for the program's account while a turn runs, as the panel reads it during the first turn it sees, so
     the program holds back its answers (CLAUDE_STAND_IN_HOLD) until this file exists: the ring is read before the
     account on every system, however soon the request goes out, and the box over it after. */
  const accountGate = path.join(t.root, 't4-context-ring-account');
  fs.rmSync(accountGate, { force: true });
  const conv = await openClaude(t, { CLAUDE_STAND_IN_PROFILE: PROFILE, T4_CONTEXT_LOG: path.join(t.root, 't4-context-ring-control.jsonl'),
    CLAUDE_STAND_IN_HOLD: `get_context_usage=${accountGate}` }, 't4-context-ring');
  if (!conv) return;
  try {
    const { f } = conv;
    // CR1. A turn that leaves 26,000 tokens in a window of 200,000: the ring's name and the figures under the reply say 13%.
    const ended = await conv.send(`[turn:t4-context-usage] ${USED}`, (r) => r.log.includes(`holds ${USED} tokens`) && !!r.last, 60000);
    if (!check(!!ended, "t4-context-ring: the stand-in's turn ends with its reply and the figures under it", ended || await conv.read())) return;
    const named = await t.until(async () => { const r = await conv.read(); return r.ring && r.ring.label === '13% context used. Opens the context breakdown' ? r : null; }, 15000) || await conv.read();
    check(!!named.ring && named.ring.label === '13% context used. Opens the context breakdown' && named.ring.shown && !named.ring.empty && named.ring.filled && named.ring.dash > 0,
      "the ring under a Claude Code conversation's message box fills and, before the program's account names where it compacts, is named for the share of the window in use: 13% context used. Opens the context breakdown", named.ring);
    check(/\bctx 13%/.test(named.last), "the figures under the reply give the same share, ctx 13%", named.last);

    // CR2. Hovered, the box over the ring: what is left until the program compacts, what a click does, and the count.
    fs.writeFileSync(accountGate, 'go');
    const box = await hoverRing(t, f, (b) => b.remaining.some((l) => /until auto-compact/.test(l)));
    check(!!box && box.remaining[0] === '84% of context remaining until auto-compact.' && box.remaining[1] === 'Click to see what fills the context. You can compact from there.',
      'hovered, the box over the ring says 84% of context remaining until auto-compact. and Click to see what fills the context. You can compact from there.', box);
    check(!!box && box.figures === '26.0k / 200.0k tokens (13%)' && !!box.model,
      'its head line names the model and counts 26.0k / 200.0k tokens (13%) of the window', box && { model: box.model, figures: box.figures });
    const counted = await t.until(async () => { const r = await conv.read(); return r.ring && r.ring.label === '16% context used. Opens the context breakdown' ? r : null; }, 15000) || await conv.read();
    check(!!counted.ring && counted.ring.label === '16% context used. Opens the context breakdown',
      "with the account the ring is named for the share of the 167,000 where the program compacts, 16%, the rest of which the box's first line gives", counted.ring);
    check(!!box && !/Compact now|Cost so far/.test(box.text) && !box.buttons.length, 'the box has no Compact now button and no cost of its own', box && { text: box.text, buttons: box.buttons });
    check(!!box && box.rows.includes('Messages') && box.rows.includes('Free space'), "under the head line the box lists the program's categories", box && box.rows);
    await shot('t4ctx-ring-hover', { features: ['claude-context-usage'], part: EDITOR,
      expect: 'A Claude Code chat tab with the reply "The context now holds 26000 tokens.", the reply\'s line starting with its time and grey figures that include "ctx 13%". Over the left part of the message box, a framed box whose first lines read "84% of context remaining until auto-compact." and "Click to see what fills the context. You can compact from there." in grey, then a bold line with the model\'s id at its left and "26.0k / 200.0k tokens (13%)" at its right, a thin coloured bar, and rows of categories, each with a colour square, its tokens and its share: "Free space" (no square) first, then "Autocompact buffer", "System tools", "Messages", "System prompt" and "Memory files"; under them a "Memory files" heading over "CLAUDE.md". The box has no "Compact now" button and no "Cost so far" line. In the row under the message box, the context ring sits between the "/" button and the model\'s name "Stand-in"; the message box, which has the keyboard, has the orange edge of a Claude Code page.' });

    // CR3. A click on the ring opens the Context usage dialog.
    const dialog = await openDialog(t, f, (d) => d.rows.length > 0 && !!d.figures);
    check(!!dialog && dialog.title === 'Context usage' && dialog.figures === '26k / 200k tokens (13%)' && dialog.model === 'Stand-in',
      'a click on the ring opens the Context usage dialog, headed by the model, Stand-in, and 26k / 200k tokens (13%)', dialog && { title: dialog.title, model: dialog.model, figures: dialog.figures });
    const rows = dialog ? dialog.rows.map((r) => r.name) : [];
    check(!!dialog && dialog.head.join('|').startsWith('Category|Tokens') && rows.join('|') === 'System prompt|System tools|Memory files|Messages|Free space|Autocompact buffer'
      && dialog.rows.find((r) => r.name === 'Messages').tokens === '10.0k' && dialog.rows.find((r) => r.name === 'Free space').free && /sw-buffer/.test(dialog.rows[dialog.rows.length - 1].swatch),
    "its table has the program's categories in the program's order with their tokens, the free space uncoloured and the buffer kept for compacting last and grey", dialog && { head: dialog.head, rows: dialog.rows });
    check(!!dialog && dialog.segments >= 4 && dialog.sections.includes('Memory files') && dialog.details.includes('CLAUDE.md') && dialog.compact === 'Compact',
      'over the table a bar of the categories in use; under it the memory file the program read, CLAUDE.md, and a Compact button', dialog && { segments: dialog.segments, sections: dialog.sections, details: dialog.details, compact: dialog.compact });
    await shot('t4ctx-ring-dialog', { features: ['claude-context-usage'], part: EDITOR,
      expect: 'Over the Claude Code chat tab, near the top and centred, a dialog titled "Context usage" with a close button at its top right. Under the title, the model\'s name "Stand-in" and under it "26k / 200k tokens (13%)" in bold, with a "Compact" button at the right of those two lines; then a thin bar whose coloured segments, the last of them grey, fill under a third of its width; then a table headed "Category", "Tokens" and "%", whose rows read in this order "System prompt", "System tools", "Memory files", "Messages", each with a colour square of its own, "Free space" in dimmer text with its square left dark, and "Autocompact buffer" last with a grey square; under the table a "Memory files" section listing "CLAUDE.md" with "1.0k". Nothing in the dialog is cut off.' });
    const closed = await closeDialog(t, f);
    const after = await conv.read();
    check(closed && after.focus === 'input', 'Esc closes the dialog and puts the keyboard back in the message box', { closed, focus: after.focus });

    // CR4. /context in the message box opens the same dialog and sends the program nothing.
    const sent = conv.received().length;
    await f.fill('#input', '/context');
    await f.press('#input', 'Enter');
    const again = await t.until(async () => { const r = await conv.read(); return r.dialog && r.dialog.figures ? r.dialog : null; }, 15000);
    await t.sleep(1000);
    check(!!again && again.title === 'Context usage' && again.figures === '26k / 200k tokens (13%)' && conv.received().length === sent,
      '/context typed in the message box opens the same Context usage dialog, and no message goes to the program', { again, received: conv.received().slice(sent) });
    await closeDialog(t, f);
  } finally {
    await pointerAway(t.page, conv.f, t.until).catch(() => {});
    await conv.close();
  }
}

module.exports = { run };
