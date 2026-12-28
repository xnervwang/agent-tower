// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The effort slider of a Claude Code conversation's model popup as the Claude Code panel's new look draws it, measured
 * in the window (getComputedStyle and the parts' boxes) for test/vscode/chat/run.js, on the stand-in claude program
 * (helper/claude-stand-in.js) with the profile whose models take the five efforts, Medium applied
 * (helper/stand-in-profiles/claude-look-sizes.js), in Dark Modern, Light Modern and Default High Contrast. Every colour
 * is compared with the colour the panel's own formula gives from the theme's colours, worked out in the page apart from
 * the page's CSS, a channel off by one at most; positions within half a pixel.
 *
 *   the track   a long rounded bar inside the popup, clear of its right edge and its foot, on the strong hairline
 *               (framed in the contrast border and not filled in high contrast)
 *   the fill    from the track's left end up to and round the knob, in the page's fill, the deeper orange of Agent
 *               Tower's icon, palette.css's deep orange (the active option colour in high contrast), as a switch that is on beside it
 *   the marks   one small round dot a level, all alike and evenly apart on the track's middle, those under the fill in
 *               the button's text colour at 55% and the others in the menu's quiet ink at 40% (the page's colour and the
 *               contrast border in high contrast)
 *   the knob    round, larger than the dots, on the mark of the level, on the track's middle and inside it, in the
 *               button's text colour inside a ring of the page's colour at 60%
 *   a press     on High's dot takes High: the knob slides onto High's dot and the fill up to it, each a transition that ends
 *   the keys    with the keys on the slider a ring of the accent outside it; Right, Home, Left at the first, End and
 *               Left move the level as the panel's slider does, the slider keeping the keys, named Effort with the
 *               level's place and name
 *   forced colours  the track framed in the text colour, the marks in it, the fill in the selection colour and the
 *               knob on it in the selection's text colour inside a ring of the selection colour
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const SP = require('./screen-px');
const palette = require('../../../../chat/test/ui/palette');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
const LEVELS = Object.freeze(['Low', 'Medium', 'High', 'Extra high', 'Max']);

/* The panel's colours of the slider, as formulas of the theme's colours for inks() (claude-styleset.js). */
const accentOf = (name) => EXPECT[name].accent;
const FORMULAS = Object.freeze({
  dark: { P: EXPECT.dark.P, quiet: EXPECT.dark.quiet, track: EXPECT.dark.hairline, edge: 'transparent', accent: accentOf('dark'),
    fill: palette.page('Claude Code', 'dark').fill,
    mark: 'color-mix(in srgb, oklab(from $QUIET calc(l + .03) a b) 40%, transparent)', passed: 'color-mix(in srgb, var(--vscode-button-foreground) 55%, transparent)',
    knob: 'var(--vscode-button-foreground)', ring: 'color-mix(in srgb, $G 60%, transparent)' },
  light: { P: EXPECT.light.P, quiet: EXPECT.light.quiet, track: EXPECT.light.hairline, edge: 'transparent', accent: accentOf('light'),
    fill: palette.page('Claude Code', 'light').fill,
    mark: 'color-mix(in srgb, oklab(from $QUIET min(l, .5) a b) 40%, transparent)', passed: 'color-mix(in srgb, var(--vscode-button-foreground) 55%, transparent)',
    knob: 'var(--vscode-button-foreground)', ring: 'color-mix(in srgb, $G 60%, transparent)' },
  hc: { P: 'var(--vscode-foreground)', track: 'transparent', edge: 'var(--vscode-contrastBorder)', accent: 'var(--vscode-focusBorder)',
    fill: 'var(--vscode-inputOption-activeBorder)', mark: 'var(--vscode-contrastBorder)', passed: '$G',
    knob: 'var(--vscode-button-foreground)', ring: 'color-mix(in srgb, $G 60%, transparent)' },
});

/* In the page: the model popup's slider and its parts, as the page lays them out. */
function readSlider() {
  const menu = document.getElementById('modelMenu');
  if (!menu || menu.hidden || !menu.getClientRects().length) return { open: false };
  const s = menu.querySelector('.model-effort-box .model-effort-steps');
  if (!s || !s.getClientRects().length) return { open: true, slider: null };
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  /* The colour of a one-shadow box-shadow, and what follows it. */
  const shadow = (v) => { const i = v.lastIndexOf(')'); const ink = i >= 0 ? v.slice(0, i + 1) : v.split(' ')[0]; return { ink: rgba(ink), rest: v.slice(ink.length).trim() }; };
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
  const sb = box(s), cs = getComputedStyle(s);
  const kids = [...s.children].map((k) => { const b = box(k), c = getComputedStyle(k);
    return { cls: k.className, x: b.x - sb.x, y: b.y - sb.y, w: b.w, h: b.h, cx: b.x + b.w / 2 - sb.x, cy: b.y + b.h / 2 - sb.y, bg: rgba(c.backgroundColor), radius: c.borderRadius,
      passed: k.hasAttribute('data-passed'), effort: k.dataset.effort || '', transition: c.transition, shadow: c.boxShadow === 'none' ? null : shadow(c.boxShadow) }; });
  return { open: true, menu: box(menu), label: (menu.querySelector('.model-effort-label') || {}).textContent || '', pill: (document.querySelector('#model') || {}).textContent || '',
    slider: { ...sb, radius: cs.borderRadius, bg: rgba(cs.backgroundColor), edge: shadow(cs.boxShadow), overflow: cs.overflow, cursor: cs.cursor,
      role: s.getAttribute('role'), label: s.getAttribute('aria-label'), min: s.getAttribute('aria-valuemin'), max: s.getAttribute('aria-valuemax'),
      now: s.getAttribute('aria-valuenow'), text: s.getAttribute('aria-valuetext'), title: s.getAttribute('data-tip') ?? s.title, tab: s.tabIndex,
      focused: document.activeElement === s, ring: s.matches(':focus-visible') ? { style: cs.outlineStyle, width: cs.outlineWidth, ink: rgba(cs.outlineColor), offset: cs.outlineOffset } : null },
    kids };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A colour with nothing of it showing, whatever its channels. */
const clear = (a) => !!a && a[3] === 0;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* The width of the first of `marks`: two dots further apart than this do not touch. */
const m0 = (marks) => (marks[0] ? marks[0].w : 0);
/* Whether part `p` of slider `s` (positions from the track's top left) lies inside the track. */
const inTrack = (p, s) => !!p && p.x >= -tol(0.5) && p.y >= -tol(0.5) && p.x + p.w <= s.w + tol(0.5) && p.y + p.h <= s.h + tol(0.5);
/* Whether the knob of slider `x` stands on the mark of level `effort`, the fill running up to it from the track's left
   end, the marks before it under the fill. */
const onLevel = (x, effort) => {
  const marks = x.kids.filter((p) => /\beffort-step\b/.test(p.cls));
  const fill = x.kids.find((p) => /\beffort-fill\b/.test(p.cls)), knob = x.kids.find((p) => /\beffort-thumb\b/.test(p.cls));
  const at = marks.find((m) => m.effort === effort);
  return !!at && !!fill && !!knob && near(knob.cx, at.cx, 1) && near(fill.x, 0) && fill.w >= knob.cx - tol(0.5) && fill.w <= knob.x + knob.w * 1.5;
};

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-effort-slider.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in effort', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const named = await until(async () => /Medium/.test(await f.evaluate(() => (document.querySelector('#model .model-effort') || {}).textContent || '')) || null, 30000, 300);
    check(!!named, 'the model button names the effort the program applies, Medium', await f.evaluate(() => (document.querySelector('#model') || {}).textContent));
    const opened = async () => {
      const x = await f.evaluate(readSlider);
      if (!x.open) { await page.mouse.move(5, 5); await f.click('#model'); }
      return until(async () => { const y = await f.evaluate(readSlider); return y.open && y.slider ? y : null; }, 15000, 300);
    };

    // ES1. The slider at Medium in each theme: its track, fill, marks and knob where and as the panel draws them.
    const pictures = { dark: (o) => shot('effort-slider-01-dark', o), light: (o) => shot('effort-slider-02-light', o), hc: (o) => shot('effort-slider-03-hc', o) };
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      await sleep(400);
      const x = await opened();
      if (!check(!!x, `(${name}) the model button opens the popup with Effort's slider under the models`, x || await f.evaluate(readSlider))) continue;
      const want = await f.evaluate(inks, FORMULAS[name]);
      const s = x.slider;
      const marks = x.kids.filter((p) => /\beffort-step\b/.test(p.cls));
      const fill = x.kids.find((p) => /\beffort-fill\b/.test(p.cls));
      const knob = x.kids.find((p) => /\beffort-thumb\b/.test(p.cls));
      check(s.w > 3 * s.h && s.h > 0 && parseFloat(s.radius) > 0 && s.overflow === 'hidden' && s.cursor === 'pointer',
        `(${name}) the track is a long rounded bar, several times longer than it is high`, s);
      check(x.menu.right - s.right > 0 && x.menu.bottom - s.bottom > 0 && s.x > x.menu.x && s.y > x.menu.y,
        `(${name}) the track inside the popup, clear of its right edge and its foot`, { menu: x.menu, slider: s });
      check((name === 'hc' ? clear(s.bg) : same(s.bg, want.track)) && (name === 'hc' ? same(s.edge.ink, want.edge) : clear(s.edge.ink)) && /inset/.test(s.edge.rest),
        `(${name}) ${name === 'hc' ? 'not filled, framed in the contrast border' : 'on the strong hairline, with no edge'}`, { bg: s.bg, edge: s.edge, want: { track: want.track, edge: want.edge } });
      check(x.kids.length === 7 && /\beffort-fill\b/.test(x.kids[0].cls) && /\beffort-thumb\b/.test(x.kids[6].cls) && marks.length === 5,
        `(${name}) the fill first, a mark for each of the five levels, the knob last`, x.kids.map((p) => p.cls));
      check(!!fill && onLevel(x, 'medium') && near(fill.h, s.h) && same(fill.bg, want.fill) && /width 0\.15s/.test(fill.transition),
        `(${name}) the fill from the track's left end up to and round the knob, as high as the track, in ${name === 'hc' ? "the theme's active option colour" : name === 'light' ? 'the accent' : "a tenth of the theme's active option colour over the accent"}, sliding with it`,
        { fill, knob, want: want.fill });
      const steps = marks.slice(1).map((m, i) => m.cx - marks[i].cx);
      check(marks.every((m) => inTrack(m, s) && near(m.cy, s.h / 2) && near(m.w, marks[0].w) && near(m.w, m.h) && m.w < s.h && m.radius === '50%') && steps.every((d) => d > m0(marks) && near(d, steps[0])),
        `(${name}) a small round dot a level, all alike, evenly apart and clear of each other, half way down the track and inside it`, marks.map((m) => [m.effort, m.cx, m.cy, m.w]));
      check(marks.map((m) => m.passed).join() === 'true,false,false,false,false' && same(marks[0].bg, want.passed) && marks.slice(1).every((m) => same(m.bg, want.mark)),
        `(${name}) the dot under the fill in ${name === 'hc' ? "the page's colour" : "the button's text colour at 55%"}, the others in ${name === 'hc' ? 'the contrast border' : "the menu's quiet ink at 40%"}`,
        { marks: marks.map((m) => [m.passed, m.bg]), want: { passed: want.passed, mark: want.mark } });
      const spread = knob && knob.shadow ? /^0px 0px 0px ([\d.]+)px$/.exec(knob.shadow.rest) : null;
      check(!!knob && inTrack(knob, s) && near(knob.cy, s.h / 2) && near(knob.w, knob.h) && knob.w > marks[0].w && knob.radius === '50%' && same(knob.bg, want.knob)
        && !!knob.shadow && same(knob.shadow.ink, want.ring) && !!spread && Number(spread[1]) > 0 && /left 0\.15s/.test(knob.transition),
      `(${name}) the knob round, larger than the dots, inside the track on its middle, on Medium, in the button's text colour inside a ring of the page's colour at 60%, sliding`, { knob, want: { knob: want.knob, ring: want.ring } });
      await pictures[name]({ features: ['claude-effort-slider'], part: EDITOR,
        expect: `The model popup open over the message box in ${idOf}. Under its list a thin line, then "Effort (Medium)" at the left and at the right end of the row a slim rounded track about as long as the word "Effort" twice, with five small round dots evenly along it. ${name === 'hc'
          ? 'The track is a thin outline in the theme\'s contrast colour with nothing filled inside it except a light blue part from its left end up to a white round knob on the second dot; the dots after the knob are light blue, the first one, under the blue part, black.'
          : `From its left end up to and round the knob on the second dot the track is filled ${name === 'light' ? 'in Claude\'s deeper orange' : 'in Claude\'s orange'}; the knob is a white circle a little smaller than the track is high; the dot under the orange part is pale white, the three after the knob grey on the ${name === 'light' ? 'light grey' : 'dark grey'} rest of the track.`} There are no square cells or boxes between the dots and no dot larger than the others except the knob. Then "Ultracode" with a switch under it.` });
    }

    // ES2. A press on High's dot takes High: the knob and the fill slide there, each a transition that runs to its end.
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    await opened();
    await f.evaluate(() => {
      window.__effortSlides = [];
      const keep = (e) => { if (e.target.closest && e.target.closest('.model-effort-steps')) window.__effortSlides.push([e.type, e.propertyName, e.target.className]); };
      for (const type of ['transitionrun', 'transitionend']) document.getElementById('modelMenu').addEventListener(type, keep, true);
    });
    await f.click('#modelMenu .model-effort-steps .effort-step[data-effort="high"]');
    const ended = (x) => x.some((e) => e[0] === 'transitionend' && e[1] === 'left' && /effort-thumb/.test(e[2])) && x.some((e) => e[0] === 'transitionend' && e[1] === 'width' && /effort-fill/.test(e[2]));
    const slid = await until(async () => { const x = await f.evaluate(() => window.__effortSlides); return ended(x) ? x : null; }, 15000, 200);
    const high = await until(async () => { const x = await f.evaluate(readSlider); return x.slider && x.slider.text === 'High' ? x : null; }, 10000, 200);
    const hk = high && high.kids.find((p) => /\beffort-thumb\b/.test(p.cls));
    const hf = high && high.kids.find((p) => /\beffort-fill\b/.test(p.cls));
    check(!!high && /High/.test(high.label) && /High/.test(high.pill) && !!hk && !!hf && onLevel(high, 'high')
      && high.kids.filter((p) => p.passed).map((p) => p.effort).join() === 'low,medium',
    'a press on High\'s dot takes High: Effort (High), the model button naming it, the knob on High\'s dot, the fill up to it, the two dots before it under the fill',
    high ? { label: high.label, pill: high.pill, knob: hk, fill: hf } : await f.evaluate(readSlider));
    check(!!slid, 'the knob and the fill slide to High, each a transition that runs to its end, as the panel\'s', slid || await f.evaluate(() => window.__effortSlides));
    await shot('effort-slider-04-high', { features: ['claude-effort-slider'], part: EDITOR,
      expect: 'The same model popup in Default Dark Modern, now "Effort (High)": the orange part of the track runs from its left end up to and round the white knob on the third of the five dots, the two dots before it pale white on the orange, the two after it grey. The model button under the message box ends in "High". No square cells between the dots.' });

    // ES3. The keys: a ring of the accent with the keys on it; the level moved as the panel's slider moves it.
    const sel = '#modelMenu .model-effort-steps';
    await f.focus('#modelMenu').catch(() => {});
    for (let i = 0; i < 8 && !(await f.evaluate((q) => document.activeElement === document.querySelector(q), sel)); i++) await page.keyboard.press('Tab');
    const ringed = await f.evaluate(readSlider);
    const accent = (await f.evaluate(inks, FORMULAS.dark)).accent;
    /* The ring drawn outside the track, clear of the knob and the dots. */
    check(!!ringed.slider && ringed.slider.focused && !!ringed.slider.ring && ringed.slider.ring.style === 'solid' && parseFloat(ringed.slider.ring.width) > 0
      && parseFloat(ringed.slider.ring.offset) >= 0 && same(ringed.slider.ring.ink, accent),
    'Tab reaches the slider, ringed outside it in the accent, as the panel rings it', { ring: ringed.slider && ringed.slider.ring, focused: ringed.slider && ringed.slider.focused, accent });
    check(!!ringed.slider && ringed.slider.role === 'slider' && ringed.slider.label === 'Effort' && ringed.slider.min === '1' && ringed.slider.max === '5'
      && ringed.slider.now === '3' && ringed.slider.text === 'High' && ringed.slider.title === 'Click or drag to set effort level' && ringed.slider.tab === 0,
    'it is a slider named Effort, its value the level\'s place and name, with the panel\'s tooltip', ringed.slider);
    await shot('effort-slider-05-keys', { features: ['claude-effort-slider'], part: EDITOR,
      expect: 'The same model popup, "Effort (High)", the slider\'s rounded track now inside a thin blue ring that follows its rounded shape just outside it; the knob on the third dot. Nothing else in the popup is ringed or lit differently from before.' });
    const steps = [['ArrowRight', 4], ['Home', 1], ['ArrowLeft', 1], ['End', 5], ['ArrowLeft', 4], ['ArrowLeft', 3], ['ArrowLeft', 2]];
    const seen = [];
    let kept = true;
    for (const [key, at] of steps) {
      await page.keyboard.press(key);
      const x = await until(async () => { const y = await f.evaluate(readSlider); return y.slider && y.slider.now === String(at) ? y : null; }, 10000, 200);
      seen.push([key, x ? [x.slider.now, x.slider.text, x.slider.focused, x.pill.trim()] : null]);
      if (!x || x.slider.text !== LEVELS[at - 1] || !x.slider.focused || !x.pill.includes(LEVELS[at - 1])) kept = false;
    }
    check(kept, 'Right goes to Extra high, Home to Low, Left at Low stays, End to Max, Left back down to Medium, the slider keeping the keys and the model button naming each, as the panel\'s', seen);

    // ES4. With the system's forced colours: the panel's system colours, the fill and the knob still seen.
    await f.focus('#input').catch(() => {});
    await page.emulateMedia({ forcedColors: 'active' });
    try {
      const forced = await until(() => f.evaluate(() => {
        if (!matchMedia('(forced-colors: active)').matches) return null;
        const s = document.querySelector('#modelMenu .model-effort-steps');
        if (!s) return null;
        const probe = document.createElement('span');
        probe.style.forcedColorAdjust = 'none';
        document.body.append(probe);
        const sys = (c) => { probe.style.color = c; return getComputedStyle(probe).color; };
        const want = { text: sys('CanvasText'), lit: sys('Highlight'), litText: sys('HighlightText') };
        probe.remove();
        const bg = (q) => getComputedStyle(s.querySelector(q)).backgroundColor;
        const cs = getComputedStyle(s), knob = getComputedStyle(s.querySelector('.effort-thumb'));
        return { want, fill: bg('.effort-fill'), knob: knob.backgroundColor, knobRing: `${knob.outlineStyle} ${knob.outlineWidth} ${knob.outlineColor}`,
          marks: [...s.querySelectorAll('.effort-step')].map((m) => getComputedStyle(m).backgroundColor), track: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} ${cs.outlineOffset}`,
          knobLine: [knob.outlineStyle, knob.outlineWidth, knob.outlineColor], trackLine: [cs.outlineStyle, cs.outlineWidth, cs.outlineColor, cs.outlineOffset] };
      }), 10000, 200);
      /* Each line drawn, the track's inside it. */
      const line = (l, ink) => !!l && l[0] === 'solid' && parseFloat(l[1]) > 0 && l[2] === ink;
      check(!!forced && forced.fill === forced.want.lit && forced.knob === forced.want.litText && line(forced.knobLine, forced.want.lit)
        && forced.marks.every((m) => m === forced.want.text) && line(forced.trackLine, forced.want.text) && parseFloat(forced.trackLine[3]) <= 0,
      "with the system's forced colours the track is framed in the text colour, the marks in it, the fill in the selection colour and the knob on it in the selection's text colour inside a ring of the selection colour, as the panel's", forced);
    } finally {
      await page.emulateMedia({ forcedColors: null });
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readSlider, FORMULAS };
