// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reads a chat page's agent map pill and its row under the message box on every frame, for the window steps that check
 * that neither is drawn for a frame in a state the page does not settle on (lib/turn-end-pill.js,
 * lib/narrow-row-frames.js). In the page, startRows() reads after each frame's layout and before it is painted: a 1px
 * probe off the page changes its width on each animation frame, and its ResizeObserver, made after the page's own, reads
 * the page then, as lib/cx-composer-steady.js reads it. Each reading has the page's width, the name the step last gave
 * (rowsMark), the words the pill draws ('' while it is not drawn) and the row's shape: on how many lines its parts sit,
 * its height, whether the send button is off the buttons' line, the parts whose words are cut short, the steps the
 * row's fitting took (composer-fit.js data-lowered) and whether the sub-agent filter is shown.
 *
 * In the test, pillBreaks() and shapeBreaks() read the readings back.
 */

/* ---- in the page ---- */

/* Starts reading every frame; window.__rows keeps the readings. */
function startRows() {
  if (window.__rows && window.__rows.on) window.__rows.on = false;
  const st = { on: true, mark: '', samples: [] };
  window.__rows = st;
  const $ = (id) => document.getElementById(id);
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
  const nameOf = (e) => e.id || [...e.classList].slice(0, 2).join('.') || e.tagName.toLowerCase();
  const half = (v) => Math.round(v * 2) / 2;
  /* The pixels of `e`'s words cut short, in it or in anything inside it laid out in the flow. */
  const cut = (e) => [e, ...e.querySelectorAll('*')].some((x) => x instanceof HTMLElement && getComputedStyle(x).display !== 'inline'
    && getComputedStyle(x).position !== 'absolute' && x.scrollWidth - x.clientWidth > 1);
  function read() {
    const tools = $('tools'), composer = $('composer');
    if (!tools || !composer) return;
    const parts = [...tools.children].filter((e) => shown(e) && !e.classList.contains('spacer') && getComputedStyle(e).position !== 'absolute');
    const mids = parts.map((e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; }).sort((a, b) => a - b);
    let lines = 0;
    for (let i = 0; i < mids.length; i++) if (i === 0 || mids[i] - mids[i - 1] > 8) lines++;
    const group = tools.querySelector('.send-group');
    const first = parts.find((e) => e !== group && Number(getComputedStyle(e).order) === 0);
    let off = false;
    if (shown(group) && first) {
      const g = group.getBoundingClientRect(), f = first.getBoundingClientRect();
      off = g.top >= f.bottom - 1 || g.bottom <= f.top + 1;
    }
    const bg = $('background');
    const pill = shown(bg) && !bg.classList.contains('solo') ? (bg.querySelector('summary') || bg).innerText.replace(/\s+/g, ' ').trim() : '';
    const box = composer.getBoundingClientRect();
    st.samples.push({ at: Math.round(performance.now()), mark: st.mark, width: innerWidth, pill, lines, height: half(tools.getBoundingClientRect().height),
      box: half(box.height), off, cut: parts.filter(cut).map(nameOf).join(' '), lowered: tools.dataset.lowered || '', sub: shown($('subBtn')) });
    if (st.samples.length > 20000) st.samples.splice(0, 10000);
  }
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px;pointer-events:none;visibility:hidden';
  document.body.append(probe);
  const ro = new ResizeObserver(() => { if (st.on) read(); });
  ro.observe(probe);
  let w = 1;
  const tick = () => {
    if (!st.on) { ro.disconnect(); probe.remove(); return; }
    w = 3 - w;
    probe.style.width = `${w}px`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
/* Names what the step does next; returns how many readings there are, or -1 where nothing is read. */
function rowsMark(name) {
  const st = window.__rows;
  if (!st || !st.on) return -1;
  st.mark = name;
  return st.samples.length;
}
/* How many readings there are, or -1. */
function rowsCount() {
  const st = window.__rows;
  return st && st.on ? st.samples.length : -1;
}
/* Stops reading and returns the readings, or null. */
function rowsStop() {
  const st = window.__rows;
  if (!st) return null;
  st.on = false;
  return st.samples;
}

/* ---- in the test ---- */

/* The row's shape in a reading, which stays the same while nothing changes in the row or the page's width. */
const shapeOf = (s) => `${s.lines} lines, ${s.height}px high, the box ${s.box}px${s.off ? ', the send button off its line' : ''}${s.cut ? `, cut: ${s.cut}` : ''}${s.lowered ? `, steps: ${s.lowered}` : ''}`;

/*
 * The frames on which the pill, from the first frame it was drawn on in `samples`, is drawn otherwise than on the frames
 * before and after it: with other words or not at all, and then again as it was. Each is { at, mark, was, then, back }.
 */
function pillBreaks(samples) {
  const runs = [];
  for (const s of samples) {
    if (!runs.length && !s.pill) continue;
    const last = runs[runs.length - 1];
    if (last && last.pill === s.pill) last.n++;
    else runs.push({ pill: s.pill, at: s.at, mark: s.mark, n: 1 });
  }
  const out = [];
  for (let i = 1; i + 1 < runs.length; i++) {
    if (runs.slice(i + 1).some((r) => r.pill === runs[i - 1].pill)) out.push({ at: runs[i].at, mark: runs[i].mark, was: runs[i - 1].pill, then: runs[i].pill, frames: runs[i].n, back: true });
  }
  return out;
}

/*
 * The frames on which the row's shape differs from the one it then settles on while the page keeps its width and the
 * sub-agent filter stays as it is: a run of readings with the same width and filter whose shape changes. Readings whose
 * mark is in `skip` are left out. Each is { mark, width, sub, from, to, frames } (`frames` how many readings had `from`).
 */
function shapeBreaks(samples, skip = []) {
  const out = [];
  let run = null;
  for (const s of samples) {
    if (skip.includes(s.mark)) { run = null; continue; }
    const key = `${s.width}|${s.sub}`;
    if (!run || run.key !== key) { run = { key, shape: shapeOf(s), n: 1 }; continue; }
    const shape = shapeOf(s);
    if (shape === run.shape) { run.n++; continue; }
    out.push({ mark: s.mark, width: s.width, sub: s.sub, from: run.shape, to: shape, frames: run.n });
    run.shape = shape;
    run.n = 1;
  }
  return out;
}

module.exports = { startRows, rowsMark, rowsCount, rowsStop, shapeOf, pillBreaks, shapeBreaks };
