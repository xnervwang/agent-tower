// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a menu opened from a page's message box covers Agent Tower's plan bar, for the steps of
 * test/vscode/chat/run.js that open one (lib/narrow-menus.js, lib/cx-apprmenu.js). show() hands the page a plan
 * summary as Agent Tower's core gives one ('planBar'), so that the bar draws its bubbles at its left and "to decide" and
 * the supervisor label at its right; read() takes, with the menu open, each capsule of the bar the menu overlaps, and at
 * the middle of the overlap the element on top (elementFromPoint) and the menu's surface over it, from that element up
 * to the menu: how much of what is behind the surface its layers let through, and the blur over it. check() wants the
 * element on top to be the menu's, and the surface to hide the capsule: opaque, or blurring what it lets through by at
 * least BLUR pixels, as Codex's dropdowns are its surface at 90% over an 8px blur; a capsule seen sharp through a
 * surface at 90% is what the bar's "to decide" was over the approval mode menu. hide() takes the bar away again.
 */

/* Rows in four states and a question for the user: four bubbles, "1 to decide" and a lead supervisor's label. */
const SUMMARY = Object.freeze({
  total: 6, done: 1, questions: 1,
  counts: { doing: 1, waiting: 1, discussing: 2, todo: 1, done: 1 },
  asking: { discussing: 1 },
  current: { number: '1', title: 'List the files' },
  asks: [{ number: '4', question: 'Amber or yellow for the warnings?' }],
  open: [
    { number: '1', title: 'List the files', state: 'doing', depth: 1 },
    { number: '2', title: 'Wait for the build', state: 'waiting', depth: 1 },
    { number: '3', title: 'Which month to default to', state: 'discussing', depth: 1 },
    { number: '4', title: 'Colours', state: 'discussing', depth: 1, asks: true },
    { number: '5', title: 'Docs', state: 'todo', depth: 1 },
  ],
  supervisors: { lead: { sourceId: 'claude-code', sessionId: 'menu-over-bar-lead', title: 'Steward', open: true } },
});
/* The least blur, in CSS pixels, that keeps a capsule's words from showing through a surface that lets some through. */
const BLUR = 4;
const CAPSULES = '.apb-b, .apb-q, .apb-sup';

/* In the page: the bar, if it shows, with its capsules' words. */
function readBar(sel) {
  const b = document.querySelector('[data-agent-tower-plan-bar]');
  if (!b || b.style.display === 'none' || !b.getClientRects().length) return null;
  return { text: b.textContent, capsules: [...b.querySelectorAll(sel)].filter((c) => c.getClientRects().length).map((c) => c.className) };
}

/* Posts the summary and waits until the bar draws it with "to decide": the bar, or null. */
async function show(f, until) {
  await f.evaluate((s) => window.postMessage({ type: 'planBar', summary: s }, '*'), SUMMARY);
  return until(async () => { const b = await f.evaluate(readBar, CAPSULES); return b && b.capsules.some((c) => /\bapb-q\b/.test(c)) ? b : null; }, 10000);
}

/* Posts no summary, which takes the bar away, and waits until it has gone: true, or null. */
async function hide(f, until) {
  await f.evaluate(() => window.postMessage({ type: 'planBar', summary: null }, '*'));
  return until(async () => ((await f.evaluate(readBar, CAPSULES)) ? null : true), 10000);
}

/* In the page: the open menu `sel` over the bar, as { menu, bar, capsules: [{ kind, text, x, y, hit, mine, through,
   blur }] } for the capsules it overlaps by two pixels each way at least, `through` being the share of what is behind
   the surface that its layers let through (0 for an opaque one) and `blur` the largest backdrop blur among them; null
   without the menu or the bar. */
function readOver(arg) {
  const menu = document.querySelector(arg.sel);
  const bar = document.querySelector('[data-agent-tower-plan-bar]');
  if (!menu || !menu.getClientRects().length || !bar || bar.style.display === 'none') return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  /* A colour's alpha as the page resolves it, whatever its notation. */
  const alpha = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return cx.getImageData(0, 0, 1, 1).data[3] / 255; };
  const round = (n) => Math.round(n * 10) / 10;
  const name = (e) => (e ? `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).join('.')}` : ''}` : '');
  const m = menu.getBoundingClientRect();
  const b = bar.getBoundingClientRect();
  const capsules = [];
  for (const c of bar.querySelectorAll(arg.capsules)) {
    if (!c.getClientRects().length) continue;
    const r = c.getBoundingClientRect();
    const left = Math.max(r.left, m.left), right = Math.min(r.right, m.right), top = Math.max(r.top, m.top), bottom = Math.min(r.bottom, m.bottom);
    if (right - left < 2 || bottom - top < 2) continue;
    const x = (left + right) / 2, y = (top + bottom) / 2;
    const hit = document.elementFromPoint(x, y);
    const mine = !!hit && menu.contains(hit);
    /* The layers' fills one over the other, then the opacity of each layer, which fades all it holds. */
    let clear = 1, shown = 1, blur = 0;
    const layers = [];
    for (let e = mine ? hit : null; e; e = e === menu ? null : e.parentElement) {
      const s = getComputedStyle(e);
      const a = alpha(s.backgroundColor);
      const f = /blur\(([\d.]+)px\)/.exec(s.backdropFilter || s.webkitBackdropFilter || '');
      clear *= 1 - a;
      shown *= parseFloat(s.opacity);
      if (f) blur = Math.max(blur, parseFloat(f[1]));
      if (a > 0 || f || s.opacity !== '1') layers.push(`${name(e)} ${s.backgroundColor}${s.opacity !== '1' ? ` opacity ${s.opacity}` : ''}${f ? ` ${f[0]}` : ''}`);
    }
    const through = 1 - shown * (1 - clear);
    capsules.push({ kind: (/\bapb-(b|q|sup)\b/.exec(c.className) || [])[0] || c.className, text: c.textContent, x: round(x), y: round(y), hit: name(hit), mine,
      through: Math.round(through * 1000) / 1000, blur, layers });
  }
  return { menu: { left: round(m.left), right: round(m.right), top: round(m.top), bottom: round(m.bottom) },
    bar: { left: round(b.left), right: round(b.right), top: round(b.top), bottom: round(b.bottom) }, capsules };
}

const read = (f, sel) => f.evaluate(readOver, { sel, capsules: CAPSULES });

/* The checks on `seen` (read()) for the menu named `name`: it overlaps a capsule of the bar, and over each it overlaps
   the element on top is the menu's and its surface hides the capsule. With `reach` false, as for a hover box that
   may stay clear of the bar, a box over no capsule is only noted. */
function check(chk, seen, name, { reach = true } = {}) {
  const over = seen ? seen.capsules : [];
  if (!reach && seen && !over.length) {
    console.log(`  note  ${name} stays clear of the plan bar's capsules: its foot at ${seen.menu.bottom}, its top at ${seen.menu.top}, the bar from ${seen.bar.top} to ${seen.bar.bottom}`);
    return true;
  }
  if (!chk(over.length > 0, `${name} opens over the plan bar, overlapping at least one of its capsules`, seen)) return false;
  chk(over.every((c) => c.mine), `over each capsule of the plan bar it overlaps, the element on top is ${name}'s, not the bar's`, over.map((c) => [c.kind, c.text, c.hit]));
  chk(over.every((c) => c.mine && (c.through < 0.002 || c.blur >= BLUR)),
    `${name}'s surface hides the plan bar's capsules under it: opaque, or blurring by ${BLUR}px or more what it lets through`, over.map((c) => [c.kind, c.text, c.through, c.blur, c.layers]));
  return true;
}

module.exports = { SUMMARY, BLUR, show, hide, read, check, readOver };
