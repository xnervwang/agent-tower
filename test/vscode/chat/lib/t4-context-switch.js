// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation moved between a model and its [1m] version, whose windows differ, for
 * test/vscode/chat/run.js on the fake backend. The stand-in claude program (helper/claude-stand-in.js) runs with the
 * profile stand-in-profiles/t4-context-models.js, which lists Stand-in (a window of 200,000 tokens) and Stand-in (1M
 * context) (1,000,000), and a turn of stand-in-turns/t4-context-usage.js leaves 26,000 tokens in the context: 13%.
 * The page asks for the program's account while that turn runs, as lib/t4-context-ring.js says; the program holds
 * its answer back until the ring has been read at 13% of the window, and once it has answered, the ring is named for
 * 16% of the 167,000 where the program compacts.
 *
 * The model list from the button under the message box draws the model in use as the Claude Code panel's does: its
 * name in the weight of the other rows' names, and each row's line under its name at .85em of the row's text. Picked
 * from there with no message sent, Stand-in (1M context) has the program switch (set_model) and say its window again
 * (get_context_usage), and the ring's name says 3% at once; hovered, the box says 97% is left until the program
 * compacts (26,000 of 967,000) and counts "26.0k / 1.0M tokens (3%)"; the dialog a click on the ring opens is headed
 * "26k / 1M tokens (3%)" and lists what fills that window, asked again for it. The next reply's figures say ctx 3%. Back on Stand-in, the ring is
 * named for 16% of where the program compacts again, and the box and the dialog count 13% of the window.
 */
const fs = require('fs');
const path = require('path');
const { readContext, openClaude, hoverRing, openDialog, closeDialog, EDITOR } = require('./t4-context');
const { pointerAway } = require('./pointer-away');

const USED = 26000;
const PROFILE = 't4-context-models';
const PLAIN = 'claude/claude-stand-in-1';
const LONG = 'claude/claude-stand-in-1[1m]';

/* In the page: the model list as it is drawn, each row's name and line, whether it is checked, and the weight and size
   of its words. */
function readMenu() {
  const menu = document.getElementById('modelMenu');
  if (!menu || menu.hidden) return null;
  const px = (n) => (n ? parseFloat(getComputedStyle(n).fontSize) || 0 : 0);
  return [...menu.querySelectorAll('.model-row')].filter((r) => r.getClientRects().length).map((r) => {
    const name = r.querySelector('.menu-name'), desc = r.querySelector('.menu-desc');
    return { id: r.dataset.modelId || '', name: name ? name.textContent.trim() : '', desc: desc ? desc.textContent.trim() : '', current: r.classList.contains('current'),
      weight: name ? getComputedStyle(name).fontWeight : '', rowPx: px(r), namePx: px(name), descPx: px(desc) };
  });
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, until } = t;
  const control = path.join(t.root, 't4-context-switch-control.jsonl');
  const asked = () => { try { return fs.readFileSync(control, 'utf8').trim().split('\n').map((l) => JSON.parse(l)); } catch (_) { return []; } };
  /* The program's answers to get_context_usage wait until this file exists (CLAUDE_STAND_IN_HOLD), so that the ring is
     read before the account the page asks for during the first turn on every system, however soon it asks. */
  const accountGate = path.join(t.root, 't4-context-switch-account');
  fs.rmSync(accountGate, { force: true });
  const conv = await openClaude(t, { CLAUDE_STAND_IN_PROFILE: PROFILE, T4_CONTEXT_LOG: control, CLAUDE_STAND_IN_HOLD: `get_context_usage=${accountGate}` }, 't4-context-switch');
  if (!conv) return;
  const { f } = conv;
  const ringIs = (label) => until(async () => { const r = await conv.read(); return r.ring && r.ring.label === label ? r : null; }, 15000);
  /* Opens the model list from the button under the message box and reads it once both models are in it. The box the
     ring opens is let close first: it stays while the pointer is on the ring or the keyboard's focus is (Escape out of
     the Context usage dialog gives the focus back to the ring), and on a narrow page the button sits under it. */
  const openMenu = async () => {
    const shut = () => until(() => f.evaluate(() => { const b = document.getElementById('ctxBox'); return !b || b.hidden || null; }), 3000, 100);
    await pointerAway(t.page, f, t.until);
    await f.focus('#input').catch(() => {});
    /* Still open (kept by a click on the ring, or the pointer the window never moved off it): Escape on the ring closes
       it, as from the keyboard, and the focus goes back to the message box. */
    if (!await shut()) {
      await f.press('#ring', 'Escape').catch(() => {});
      await f.focus('#input').catch(() => {});
      await shut();
    }
    await f.click('#model');
    return until(async () => { const m = await f.evaluate(readMenu); return m && m.some((r) => r.id === PLAIN) && m.some((r) => r.id === LONG) ? m : null; }, 15000);
  };
  /* Picks the model `id` from the open list, and returns the control requests the program got since and whether a
     message went to it. */
  const pick = async (id) => {
    const before = asked().length, sent = conv.received().length;
    await f.click(`#modelMenu .model-row[data-model-id="${id}"]`);
    return { since: () => asked().slice(before), sent: () => conv.received().length - sent };
  };
  try {
    const ended = await conv.send(`[turn:t4-context-usage] ${USED}`, (r) => r.log.includes(`holds ${USED} tokens`) && !!r.last, 60000);
    if (!check(!!ended, "t4-context-switch: the stand-in's turn ends with its reply", ended || await conv.read())) return;
    const first = await ringIs('13% context used. Opens the context breakdown');
    check(!!first, 'on Stand-in, a window of 200,000 tokens, the ring is named for 13% in use before the program says where it compacts', first ? first.ring : await conv.read());
    /* The account comes, the one the page asked for during the turn, or the one the box over the ring asks for as it
       opens: the ring now counts in the 167,000 where the program compacts. It has come before a model is picked, so
       that no account of this model's arrives after the switch. */
    fs.writeFileSync(accountGate, 'go');
    await hoverRing(t, f, (b) => b.remaining.some((l) => /until auto-compact/.test(l)));
    const counted = await ringIs('16% context used. Opens the context breakdown');
    check(!!counted, "once the program's account comes, the ring is named for 16% of the 167,000 where it compacts", counted ? counted.ring : await conv.read());

    // CS1. The model list draws the model in use in the weight of the others, and each line under a name at .85em.
    const menu = await openMenu();
    const cur = menu ? menu.find((r) => r.current) : null, other = menu ? menu.find((r) => r.id === LONG) : null;
    check(!!cur && cur.id === PLAIN && cur.name === 'Stand-in' && !!other && !other.current && other.name === 'Stand-in (1M context)',
      'the model list from the button under the message box has Stand-in, checked, and Stand-in (1M context)', menu);
    check(!!cur && !!other && cur.weight === other.weight && Number(cur.weight) < 600,
      "the checked model's name is drawn in the weight of the other rows' names, not bold", menu && menu.map((r) => ({ name: r.name, weight: r.weight })));
    const lines = menu ? menu.filter((r) => r.desc) : [];
    check(!!cur && !!other && lines.includes(cur) && lines.includes(other) && lines.every((r) => r.rowPx > 0 && Math.abs(r.descPx / r.rowPx - 0.85) < 0.02),
      "each row's line under its name, the checked one's too, is .85em of the row's text", menu && menu.map((r) => ({ name: r.name, desc: r.desc, rowPx: r.rowPx, descPx: r.descPx })));
    await shot('t4ctx-model-menu-current', { features: ['claude-model-menu-current'], part: EDITOR,
      expect: 'Over the left part of the message box of a Claude Code chat tab, the model list titled "Model" in grey: the row "Stand-in", lit, with the smaller line "The stand-in model" under its name and a check mark at its right end, then the row "Stand-in (1M context)" with the smaller line "The stand-in model with a million tokens of context" under it. The checked row\'s name is drawn in the same weight as the other row\'s name, not in bold, and each line under a name is smaller than the name. Under the message box the model button reads "Stand-in".' });

    // CS2. Picked with no message sent, the [1m] version: the program switches and the ring counts in its window at once.
    const toLong = await pick(LONG);
    const long = await ringIs('3% context used. Opens the context breakdown');
    const said = toLong.since();
    const switched = said.findIndex((r) => r.subtype === 'set_model' && r.model === 'claude-stand-in-1[1m]');
    check(!!long && switched >= 0 && said.slice(switched + 1).some((r) => r.subtype === 'get_context_usage') && toLong.sent() === 0,
      'picked from the list with no message sent, Stand-in (1M context) has the program switch and say its window, and the ring is named for 3% at once',
      { ring: long ? long.ring : (await conv.read()).ring, control: said, messages: toLong.sent() });
    check(!!long && !!first && long.ring.filled && long.ring.dash < first.ring.dash, 'and the ring, still filled, fills less of its round than it did on Stand-in',
      { before: first && first.ring, after: long && long.ring });
    const box = await hoverRing(t, f, (b) => /26\.0k \/ 1\.0M/.test(b.figures));
    check(!!box && box.remaining[0] === '97% of context remaining until auto-compact.' && box.figures === '26.0k / 1.0M tokens (3%)',
      'hovered, the box over the ring counts in the new window: 97% of context remaining until auto-compact. and 26.0k / 1.0M tokens (3%)', box);
    await shot('t4ctx-switch-hover', { features: ['claude-context-model-switch'], part: EDITOR,
      expect: 'A Claude Code chat tab whose model button under the message box reads "Stand-in (1M context)". Over the left part of the message box, a framed box whose first line reads "97% of context remaining until auto-compact.", then "Click to see what fills the context. You can compact from there.", then a bold line with the model\'s id at its left and "26.0k / 1.0M tokens (3%)" at its right; the message box, which has the keyboard, has the orange edge of a Claude Code page. The log has one message and one reply, "The context now holds 26000 tokens.", whose figures still say "ctx 13%": no message has been sent since.' });
    const dialog = await openDialog(t, f, (d) => !!d.figures);
    check(!!dialog && dialog.figures === '26k / 1M tokens (3%)' && dialog.model === 'Stand-in',
      'the Context usage dialog a click on the ring opens is headed by the model and 26k / 1M tokens (3%)', dialog && { model: dialog.model, figures: dialog.figures, modelTitle: dialog.modelTitle });
    const listed = await t.until(async () => { const r = await f.evaluate(readContext); return r.dialog && r.dialog.rows.some((x) => x.name === 'Messages') ? r.dialog : null; }, 15000, 200);
    check(!!listed && listed.rows.some((x) => x.name === 'Free space'),
      'and it lists what fills the 1M window, Messages and Free space among its rows: the account of the other model is not taken as fresh', listed ? listed.rows.map((x) => x.name) : (await f.evaluate(readContext)).dialog);
    await shot('t4ctx-switch-dialog', { features: ['claude-context-model-switch'], part: EDITOR,
      expect: 'Over the Claude Code chat tab, near the top and centred, a dialog titled "Context usage" with a close button at its top right. Under the title, the model\'s name "Stand-in" and under it "26k / 1M tokens (3%)" in bold, with a "Compact" button at their right; under them a thin bar with a short coloured part at its left end, a few percent of its width. Under the bar, a table of categories with Messages and Free space among its rows.' });
    await closeDialog(t, f);

    // CS3. The next reply on the [1m] version: its figures give its share of the new window.
    const next = await conv.send(`[turn:t4-context-usage] ${USED}`, (r) => r.figures.length >= 2, 60000);
    check(!!next && /\bctx 3%/.test(next.last) && next.ring.label === '3% context used. Opens the context breakdown',
      'the next reply, on Stand-in (1M context), has ctx 3% in its figures, the share the ring is named for', next && { last: next.last, ring: next.ring });

    // CS4. Back on Stand-in: the ring, the box and the dialog count in a window of 200,000 again.
    const back = await openMenu();
    check(!!back && back.find((r) => r.current) && back.find((r) => r.current).id === LONG, 'the list now checks Stand-in (1M context)', back);
    const toPlain = await pick(PLAIN);
    const plain = await ringIs('16% context used. Opens the context breakdown');
    const box2 = await hoverRing(t, f, (b) => /26\.0k \/ 200\.0k/.test(b.figures));
    const dialog2 = await openDialog(t, f, (d) => /200k/.test(d.figures));
    check(!!plain && !!box2 && box2.remaining[0] === '84% of context remaining until auto-compact.' && box2.figures === '26.0k / 200.0k tokens (13%)'
      && !!dialog2 && dialog2.figures === '26k / 200k tokens (13%)' && toPlain.sent() === 0,
    'back on Stand-in, the ring is named for 16% of the 167,000 where the program compacts at once, the box says 84% of context remaining until auto-compact. and 26.0k / 200.0k tokens (13%), and the dialog 26k / 200k tokens (13%)',
    { ring: plain ? plain.ring : null, box: box2, dialog: dialog2 && dialog2.figures, control: toPlain.since(), messages: toPlain.sent() });
    await closeDialog(t, f);
  } finally {
    await pointerAway(t.page, f, t.until).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readMenu };
