// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the / list or the model menu floats over the conversation, as the Claude Code panel's new look stands its
 * menus over its message box, for the steps of test/vscode/chat/run.js that open one: read with the menu shut and
 * again with it open, the bottom bar is as high and as far down the page as it was, and the log keeps the room it had
 * under its last row, so the bar's fade does not grow under the menu and the conversation beside it stays in view; the
 * menu's foot is its gap over the top of the box's panel (the box, and on a Codex page Work locally and the goal bar
 * over it while they show), and the / list starts at the box's left end.
 */

/* In the page: the menu with id `id` (its box while it is open), the message box with the top of its panel and the top
   of its inside as a menu standing 100% of it over its foot finds it (`inner`: the inside's foot less its height, or
   less the whole pixels it is laid out at where those are more), the bottom bar and the log's room under its last row. */
function readFloat(id) {
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; };
  const m = document.getElementById(id);
  const open = !!m && !m.hidden && m.getClientRects().length > 0;
  const log = document.getElementById('log');
  const form = document.getElementById('composer');
  let top = form;
  for (let n = form && form.previousElementSibling; n && (n.classList.contains('cx-where') || n.classList.contains('goal-bar')); n = n.previousElementSibling) {
    if (n.getClientRects().length) top = n;
  }
  const panel = form ? { ...box(form), top: top.getBoundingClientRect().top, joined: top === form ? '' : top.className,
    inner: (() => {
      const r = form.getBoundingClientRect(), cs = getComputedStyle(form), bb = parseFloat(cs.borderBottomWidth) || 0;
      return r.bottom - bb - Math.max(r.height - (parseFloat(cs.borderTopWidth) || 0) - bb, form.clientHeight);
    })() } : null;
  return { open, menu: open ? box(m) : null, position: m ? getComputedStyle(m).position : '', box: panel,
    bar: box(document.getElementById('bottom')), room: log ? log.style.paddingBottom : '' };
}

/* Checks `open`, read with the menu open, against `shut`, read before it opened: `name` names the menu in the checks'
   words, `gap` is its gap over the message box, over the inside of the box's edge with `inside`, and `left` asks for
   its left edge on the box's. */
function checkFloat(check, shut, open, { name, gap, inside = false, left = false }) {
  const near = (a, b) => Math.abs(a - b) <= 0.5;
  const seen = { shut, open };
  const read = !!shut && !!open && open.open && !!open.menu && !!open.box && !!shut.bar && !!open.bar;
  if (!check(read && open.position === 'absolute', `${name} opens out of the bottom bar's flow`, seen)) return false;
  check(near(open.bar.height, shut.bar.height) && near(open.bar.top, shut.bar.top) && open.room === shut.room,
    `with ${name} open the bottom bar is as high as before (${Math.round(shut.bar.height)}px) and the log keeps its room under its last row, so the conversation beside the menu stays in view`, seen);
  if (inside) check(near(open.box.inner - open.menu.bottom, gap), `${name}'s foot is ${gap}px over the inside of the message box's edge`, seen);
  else check(near(open.box.top - open.menu.bottom, gap), `${name}'s foot is ${gap}px over the message box${open.box.joined ? ' and the parts joined to its top' : ''}`, seen);
  if (left) check(near(open.menu.left, open.box.left), `${name} starts at the message box's left end`, seen);
  return true;
}

module.exports = { readFloat, checkFloat };
