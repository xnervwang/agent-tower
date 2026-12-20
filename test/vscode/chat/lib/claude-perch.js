// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figure on the top edge of Claude Code's open request card, as the Claude Code panel's new look draws it
 * (media/claude-perch.js and .css), for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-perch.js), which fills the log with forty lines, asks to run a command, then asks a
 * question. As the panel draws it:
 *   the figure    12 cells by 9, a cell 3px rounded to whole screen pixels (36 by 27 at a scale of 1): in the picture of
 *                 its stage each cell of the body and the raised hand in Claude's orange, the two eyes dark, the rest
 *                 not; the orange and the eyes as the page resolves them, Claude's orange (palette.css) and #20110a
 *   its place     right before the card, hidden from screen readers; its stage's right edge 20px in from the card's,
 *                 its foot on the card's top; the strip it stands on as wide as the card, 31px high, fading in over 8px
 *                 into the page's background
 *   in the log    the card 35px under the row above it (the panel's 28px and the strip's 7px), less up to a pixel the
 *                 card is held over its place in the log's flow (claude-card-gap.css), 28px where the figure is
 *                 not drawn; over the message box the strip adds 7px over the card
 *   its motion    a command's figure climbs after 4s and a question's after .26s, in four steps of a quarter of its
 *                 height over .24s, then its hand goes down a cell and back twice, .36s each, starting .36s later
 *   not drawn     in Default High Contrast; under a view of 600px; on a card that takes the room at the top
 *   with motion reduced (VS Code's setting) it shows whole without moving; answered, it goes
 * in Dark 2026 and Light 2026. Lengths within half a pixel, or a screen pixel where the window is zoomed out, where the
 * pictures are cut out of a picture of the whole window and the view of 600px is reached by whole screen pixels from
 * above; colours within one step. The animations are read by seeking them, not by waiting on a clock. The theme and the window's size
 * are put back as they were.
 */
const pixels = require('../../lib/pixels');
const SP = require('./screen-px');
const palette = require('../../../../chat/test/ui/palette');
const C = require('./t2-cards');
const { cutOut } = require('./claude-answer-arrow');
const { FIGURE } = require('../../../../chat/media/claude-perch.js');

const MESSAGE = '[turn:claude-perch] Run the command, then ask.';
const THEMES = Object.freeze([['Dark 2026', 'vscode-dark', 'dark'], ['Light 2026', 'vscode-light', 'light']]);
const ORANGE = palette.rgb(palette.colour('claude-code', 'orange'));
const EYE = [32, 17, 10];
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether the card is `room` pixels under the row above it, or less by up to the pixel the card is held over its place
   in the log's flow, its figure held with it (claude-card-gap.css). */
const under = (gap, room) => typeof gap === 'number' && near(Math.min(gap, room), gap) && gap >= room - 1 - 0.5;

/* In the page: the figure and its card as they are laid out and styled. */
function readPerch() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), bottom: r2(b.bottom), width: r2(b.width), height: r2(b.height) }; };
  const rgb = (c) => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const out = { theme: document.body.className, perch: null };
  const p = document.querySelector('.cc-perch');
  if (!p) return out;
  const card = p.nextElementSibling;
  const stage = p.querySelector('.cc-perch-stage');
  const svg = stage.querySelector('svg');
  const hand = svg.querySelector('.cc-perch-hand');
  const eyes = svg.querySelector('.cc-perch-eyes');
  const pb = p.getBoundingClientRect();
  const b4 = getComputedStyle(p, '::before');
  const timing = (e) => e.getAnimations().map((a) => { const t = a.effect.getTiming(); return { name: a.animationName, delay: t.delay, duration: t.duration, iterations: t.iterations, fill: t.fill }; });
  const log = document.getElementById('log');
  const prev = p.parentElement === log ? p.previousElementSibling : null;
  out.perch = {
    parent: p.parentElement.id, hidden: p.getAttribute('aria-hidden'), off: p.dataset.off || '', room: r2(pb.height),
    cell: window.ClaudePerch.cellOf(window.devicePixelRatio), view: parseFloat(getComputedStyle(card).getPropertyValue('--view')) || 0,
    card: box(card), cardIsAsk: card.matches('.permission:not(.settled), .question:not(.settled)'),
    stage: box(stage), late: stage.hasAttribute('data-late'), seen: getComputedStyle(stage).visibility === 'visible' && !stage.hasAttribute('data-cut'),
    strip: { top: r2(pb.bottom - parseFloat(b4.height)), bottom: r2(pb.bottom - (parseFloat(b4.bottom) || 0)), left: r2(pb.left + parseFloat(b4.left)), right: r2(pb.right - parseFloat(b4.right)),
      image: b4.backgroundImage, seen: b4.visibility === 'visible' },
    bg: getComputedStyle(document.body).backgroundColor, fill: rgb(getComputedStyle(svg).fill), eyes: rgb(getComputedStyle(eyes).fill),
    climb: timing(svg), wave: timing(hand), steps: getComputedStyle(svg).animationTimingFunction, waveSteps: getComputedStyle(hand).animationTimingFunction,
    above: prev ? box(prev).bottom : null,
  };
  return out;
}
/* In the page: the figure's animations sought to each of `times` (ms), the svg's and the hand's transform at each, then
   both finished. */
function seek(times) {
  const svg = document.querySelector('.cc-perch-stage > svg');
  const hand = svg && svg.querySelector('.cc-perch-hand');
  if (!svg) return null;
  const [climb] = svg.getAnimations();
  const [wave] = hand.getAnimations();
  if (!climb || !wave) return { climb: !!climb, wave: !!wave };
  climb.pause();
  wave.pause();
  const ty = (e) => { const m = new DOMMatrixReadOnly(getComputedStyle(e).transform === 'none' ? undefined : getComputedStyle(e).transform); return Math.round(m.f * 100) / 100; };
  const out = times.map((t) => { climb.currentTime = t; wave.currentTime = t; return { t, svg: ty(svg), hand: ty(hand) }; });
  climb.finish();
  wave.finish();
  return out;
}
/* In the page: scrolls the log to its end, then waits two frames. */
function toEnd() {
  const log = document.getElementById('log');
  log.scrollTop = log.scrollHeight;
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
}

const sameRgb = (a, b, d = 1) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= d);
/* Each cell of the picture of the stage `img` (`cell` CSS pixels a cell, `scale` image pixels a CSS pixel, the stage's
   top left `dx` and `dy` CSS pixels in from the picture's) read at its middle: 'o' orange, 'e' an eye, '.' anything
   else, as lines of the figure. */
function cellsOf(img, cell, scale, dx = 0, dy = 0) {
  const lines = [];
  for (let y = 0; y < 9; y++) {
    let line = '';
    for (let x = 0; x < 12; x++) {
      const px = Math.min(img.width - 1, Math.floor((dx + (x + 0.5) * cell) * scale));
      const py = Math.min(img.height - 1, Math.floor((dy + (y + 0.5) * cell) * scale));
      const i = (py * img.width + px) * 4;
      const c = [img.data[i], img.data[i + 1], img.data[i + 2]];
      line += sameRgb(c, ORANGE, 20) ? 'o' : sameRgb(c, EYE, 12) ? 'e' : '.';
    }
    lines.push(line);
  }
  return lines;
}
/* The figure's lines with its body and hand as 'o'. */
const FIGURE_SEEN = (figure) => figure.map((l) => l.replace(/[bh]/g, 'o'));

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const { PERCH } = C.turnOf('claude-perch');
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  /* A picture of the page's element `sel`: in a zoomed-out window a picture of the element alone is taken from
     somewhere else, and it is cut out of the picture of the whole window, one screen pixel to its pixel
     (lib/claude-answer-arrow.js). { img, scale, dx, dy }: image pixels to a CSS pixel, the element's top left in it. */
  const pictureOf = async (sel) => {
    const at = f.locator(sel);
    if (PX > 1) {
      const img = cutOut(pixels.decode(await page.screenshot()), await at.boundingBox(), PX);
      return { img, scale: 1 / PX, dx: img.dx, dy: img.dy };
    }
    const img = pixels.decode(await at.screenshot());
    return { img, scale: 0, dx: 0, dy: 0 };
  };
  /* The window is sized through screen-px.js's sizer, which keeps its device scale (page.setViewportSize would reset it
     to 1); the sizer first restores the window's own size and scale, which an earlier step may have changed. */
  const size = await SP.sizer(page, check);
  await size.back();
  const sized = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
  let changedTheme = false;
  const conv = await C.open(t, { channel: 'Stand-in perch' });
  if (!conv) return;
  const { f } = conv;
  const read = () => f.evaluate(readPerch);
  const once = async (test, ms = 20000) => (await until(async () => { const x = await read(); return test(x) ? x : null; }, ms, 100)) || read();
  const theme = async (name, kind) => {
    changedTheme = true;
    await setTheme(name);
    await until(async () => (await f.evaluate((k) => document.body.classList.contains(k) && (k.includes('high-contrast') || !document.body.classList.contains('vscode-high-contrast')), kind)) || null, 15000, 200);
    await f.evaluate(toEnd);
  };
  const figureOf = (lines) => FIGURE_SEEN(lines);
  try {
    await C.send(f, MESSAGE);
    const first = await once((x) => !!x.perch && x.perch.parent === 'log', 30000);
    const p0 = first.perch;
    if (!check(!!p0 && p0.cardIsAsk, 'the command\'s request card comes with a figure right before it in the log', first)) return;
    check(p0.hidden === 'true', 'the figure is hidden from screen readers', p0.hidden);
    const [climb] = p0.climb, [wave] = p0.wave;
    check(p0.late && !!climb && climb.name === 'cc-perch-climb' && climb.delay === 4000 && climb.duration === 240 && climb.iterations === 1 && climb.fill === 'backwards'
      && /^steps\(4(, end)?\)$/.test(p0.steps),
      'a command\'s figure climbs after 4s, in four steps over .24s, out of sight until then', { late: p0.late, climb, steps: p0.steps });
    check(!!wave && wave.name === 'cc-perch-wave' && wave.delay === 4360 && wave.duration === 360 && wave.iterations === 2 && /^(step-end|steps\(1(, end)?\))$/.test(p0.waveSteps),
      'then its hand waves twice, .36s each, starting .36s after the climb', { wave, steps: p0.waveSteps });
    const cell = p0.cell;
    const H = 9 * cell;
    const sought = await f.evaluate(seek, [0, 4001, 4061, 4121, 4181, 4361, 4541, 4721, 4901]);
    const at = (ms) => (sought || []).find((s) => s.t === ms) || {};
    check(!!sought && near(at(0).svg, H) && near(at(4001).svg, H) && near(at(4061).svg, H * 0.75) && near(at(4121).svg, H * 0.5) && near(at(4181).svg, H * 0.25),
      `the figure stays ${H}px down, below the stage's foot, until 4s, then climbs a quarter of its height each 60ms`, sought);
    check(!!sought && at(4361).hand === 0 && at(4541).hand === 1 && at(4721).hand === 0 && at(4901).hand === 1,
      'its hand is down a cell (one unit of the figure) for the second half of each wave, up for the first', sought);

    for (const [name, kind, tag] of THEMES) {
      await theme(name, kind);
      const x = await once((v) => !!v.perch && v.theme.includes(kind));
      const p = x.perch;
      const w = `${name}`;
      check(near(p.stage.width, 12 * cell) && near(p.stage.height, 9 * cell), `${w}: the stage is 12 cells by 9 (${12 * cell} by ${9 * cell}px)`, p.stage);
      check(near(p.card.right - p.stage.right, 20) && near(p.stage.bottom, p.card.top), `${w}: its right edge is 20px in from the card's, its foot on the card's top`, { stage: p.stage, card: p.card });
      check(near(p.strip.left, p.card.left) && near(p.strip.right, p.card.right) && near(p.strip.bottom, p.card.top) && near(p.strip.bottom - p.strip.top, 31) && p.strip.seen
        && p.strip.image.includes(p.bg) && /^linear-gradient\(rgba\(0, 0, 0, 0\)/.test(p.strip.image),
        `${w}: the strip it stands on is as wide as the card and 31px high, fading in over 8px into the page's background (${p.bg})`, { strip: p.strip, card: p.card, bg: p.bg });
      check(p.above !== null && under(p.card.top - p.above, 35) && near(p.room, 35), `${w}: the card is 35px under the row above it, the figure's room`, { above: p.above, card: p.card.top, room: p.room });
      check(sameRgb(p.fill, ORANGE) && sameRgb(p.eyes, EYE), `${w}: the figure is in Claude's orange (${palette.colour('claude-code', 'orange')}), its eyes #20110a`, { fill: p.fill, eyes: p.eyes });
      const pic = await pictureOf('.cc-perch-stage');
      const seen = cellsOf(pic.img, cell, pic.scale || pic.img.width / (12 * cell), pic.dx, pic.dy);
      check(seen.join('\n') === figureOf(FIGURE).join('\n'), `${w}: in the picture each cell of the body and the hand is orange, the two eyes dark, the rest neither`,
        { seen, want: figureOf(FIGURE) });
      const look = { features: ['claude-perch'], part: C.EDITOR };
      const card = `then the Bash row, then the open card "Allow this bash command?". On the card's top edge near its right end sits a small orange pixel figure, 36 by 27 pixels: a block body with two dark eyes, a short arm at its left, four legs standing on the card's edge and a raised hand at its top right. Under the row above there is clear space before the figure's strip. Not: the figure over the card's border or inside the card, a figure at the card's left, the Bash row's words cut by the strip, a line or box around the figure.`;
      if (tag === 'dark') await shot('claude-perch-01-dark', { ...look, expect: `A Claude Code chat tab in Dark 2026: the log's forty "row N" lines, ${card}` });
      else await shot('claude-perch-02-light', { ...look, expect: `The same tab in Light 2026: the log's forty "row N" lines, ${card}` });
    }

    /* High contrast: the figure is not drawn and the card keeps the panel's 28px under the row above. */
    await theme('Default High Contrast', 'vscode-high-contrast');
    const hc = await once((v) => !!v.perch && v.theme.includes('vscode-high-contrast'));
    check(!hc.perch.seen && !hc.perch.strip.seen && under(hc.perch.card.top - hc.perch.above, 28),
      'Default High Contrast: the figure and its strip are not drawn, the card 28px under the row above', hc.perch);
    const hcImg = (await pictureOf('.cc-perch')).img;
    let orange = 0;
    for (let i = 0; i < hcImg.data.length; i += 4) if (sameRgb([hcImg.data[i], hcImg.data[i + 1], hcImg.data[i + 2]], ORANGE, 20)) orange++;
    check(orange === 0, 'Default High Contrast: no orange in the room over the card', { orange });
    await shot('claude-perch-03-high-contrast', { features: ['claude-perch'], part: C.EDITOR,
      expect: 'The same tab in the black high contrast theme: the open card "Allow this bash command?" framed in the theme\'s border colour with empty black space above it. Not: an orange pixel figure anywhere on or above the card.' });
    await theme('Dark 2026', 'vscode-dark');

    /* A card that takes the room at the top, and a view under 600px: no figure drawn, the room 28px. */
    await f.evaluate(() => { document.querySelector('#log .permission:not(.settled)').dataset.commandTakes = 'room top'; });
    const tall = await once((v) => !!v.perch && v.perch.off === 'tall');
    check(tall.perch.off === 'tall' && !tall.perch.seen && near(tall.perch.room, 28), 'a card that takes the room at the top has no figure drawn, its room 28px', tall.perch);
    await f.evaluate(() => { delete document.querySelector('#log .permission:not(.settled)').dataset.commandTakes; });
    const back = await once((v) => !!v.perch && !v.perch.off && v.perch.seen);
    check(!back.perch.off && back.perch.seen, 'without that room the figure is drawn again', back.perch);
    const view = back.perch.view;
    await size.to(sized[0], sized[1] - (view - 590));
    const short = await once((v) => !!v.perch && v.perch.view > 0 && v.perch.view < 600 && v.perch.off === 'view');
    check(short.perch.off === 'view' && !short.perch.seen && near(short.perch.room, 28), `under a view of 600px (${short.perch.view}px) no figure is drawn, its room 28px`, short.perch);
    /* A zoomed-out window's height is whole screen pixels: one more of them keeps the view from falling short of 600. */
    await size.to(sized[0], sized[1] - (view - 600) + (PX > 1 ? PX : 0));
    const tall600 = await once((v) => !!v.perch && v.perch.view >= 600 && !v.perch.off);
    check(!tall600.perch.off && tall600.perch.seen, `on a view of ${tall600.perch.view}px the figure is drawn`, tall600.perch);
    await size.back();
    await until(async () => near(await page.evaluate(() => window.innerHeight), sized[1]) || null, 5000, 100);

    /* With motion reduced the figure does not move. */
    const still = await f.evaluate(() => {
      document.body.classList.add('vscode-reduce-motion');
      const svg = document.querySelector('.cc-perch-stage > svg');
      const out = { duration: getComputedStyle(svg).animationDuration, hand: getComputedStyle(svg.querySelector('.cc-perch-hand')).animationName };
      document.body.classList.remove('vscode-reduce-motion');
      return out;
    });
    check(still.duration === '0s' && still.hand === 'none', 'with motion reduced the figure climbs in no time and its hand does not wave', still);

    /* Answered, the figure goes; the question's card over the message box has its own, climbing soon. */
    await C.tap(f, '#log .permission:not(.settled) button[data-decision="allowOnce"]');
    const q = await once((v) => !!v.perch && v.perch.parent === 'dock', 30000);
    const pq = q.perch;
    check(!!pq && pq.parent === 'dock' && (await f.evaluate(() => document.querySelectorAll('.cc-perch').length)) === 1,
      'answered, the command\'s figure goes, and the question\'s card over the message box comes with one', q);
    if (pq) {
      const [qc] = pq.climb;
      check(!pq.late && !!qc && qc.delay === 260 && pq.wave[0] && pq.wave[0].delay === 620, 'a question\'s figure climbs after .26s, its hand waving from .62s', { climb: pq.climb, wave: pq.wave });
      await f.evaluate(seek, [0]);
      const q2 = (await read()).perch;
      check(near(q2.card.right - q2.stage.right, 20) && near(q2.stage.bottom, q2.card.top) && near(q2.room, 7),
        'over the message box its stage is 20px in from the card\'s right edge with its foot on the card\'s top, the strip 7px over the card', q2);
      await shot('claude-perch-04-question-dark', { features: ['claude-perch'], part: C.EDITOR,
        expect: 'The same tab in Dark 2026: the question\'s card "Which colour comes next?" right above the message box, with the same small orange pixel figure standing on its top edge near its right end. The command\'s card above is gone, its row now the finished Bash row. Not: two figures, a figure on the Bash row.' });
    }
    await f.locator('.question.cc-ask.docked label.q-option', { hasText: PERCH.question.options[0].label }).first().click().catch(() => {});
    await C.tap(f, '.question.cc-ask.docked .q-submit');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(PERCH.done) ? r : null; }, 30000, 300);
    const gone = await read();
    check(!!ended && !gone.perch && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'answered, the question\'s figure goes and the turn ends, the page logging no error',
      ended && { perch: gone.perch, broken: ended.broken, errors: ended.errors });
  } finally {
    await size.close();
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await conv.close();
  }
}
module.exports = { run, readPerch, cellsOf };
