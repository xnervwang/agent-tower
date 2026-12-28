// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tracks of a Claude Code page's switches and the knob of one that is on, as the Claude Code panel's new look draws
 * all its switches, measured in the window (getComputedStyle and the parts' boxes) for test/vscode/chat/run.js, on the
 * stand-in claude program (helper/claude-stand-in.js) with the profile that offers Ultracode, off
 * (helper/stand-in-profiles/claude-look-sizes.js), in Dark Modern, Light Modern and Default High Contrast. Each colour
 * is compared with the colour the panel's own formula gives, worked out in the page from the theme's colours apart
 * from the page's CSS, a channel off by one at most; every length within half a pixel.
 *
 *   off            Ultracode's track in the model menu, and every switch's track in the command menu, in the page's
 *                  well with the control's edge 1px inside it (no well and the contrast border in high contrast)
 *   the row's end  each switch in the command menu ends 7px from its row's right edge
 *   on             a press turns Ultracode on: its knob in the button's text colour inside a 1px ring of the page's
 *                  colour at 60%, its track with the edge of a control's fill 1px inside it, which only high contrast
 *                  gives a colour (the contrast border); a second press turns it off again
 *   forced         with the system's forced colours (emulated) in Dark Modern: the track framed 1px inside its edge in
 *                  CanvasText and the knob in CanvasText; on, the track in Highlight and the knob in HighlightText
 *                  inside a 1px frame of Highlight
 *
 * The theme, the forced colours and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const SP = require('./screen-px');
const FS = require('./forced-sweep');

const EDITOR = '#workbench\\.parts\\.editor';
/* Each theme: its name for the step, its id, the class VS Code puts on the page's body and its editor background. */
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark', '#1f1f1f'], ['light', 'Default Light Modern', 'vscode-light', '#ffffff'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast', '#000000']]);
/* The panel's colours for a switch, as formulas of the theme's colours for inks() (claude-styleset.js): its well in a
   tab and a control's edge, the edge of a control's fill, the knob of a switch that is on and the ring round it. */
const RING = 'color-mix(in srgb, var(--vscode-editor-background) 60%, transparent)';
const FORMULAS = Object.freeze({
  dark: { P: EXPECT.dark.P, quiet: EXPECT.dark.quiet, well: '#ffffff0b', edge: 'color-mix(in srgb, $QUIET 75%, transparent)', fillEdge: 'transparent', knob: 'var(--vscode-button-foreground)', ring: RING },
  light: { P: EXPECT.light.P, quiet: EXPECT.light.quiet, well: '#00000008', edge: 'color-mix(in srgb, $QUIET 75%, transparent)', fillEdge: 'transparent', knob: 'var(--vscode-button-foreground)', ring: RING },
  hc: { P: 'var(--vscode-foreground)', quiet: 'var(--vscode-descriptionForeground)', well: 'transparent', edge: 'var(--vscode-contrastBorder)', fillEdge: 'var(--vscode-contrastBorder)',
    knob: 'var(--vscode-button-foreground)', ring: RING },
});

/* In the page: every switch drawn in the open model menu or command menu, its track's and knob's colours, frames,
   edges drawn inside or round them and boxes, and how far it ends from its row's right edge; and with `system` the
   system colours CanvasText, Highlight and HighlightText as the page draws them. */
function readSwitches(system) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  /* A box-shadow of one shadow: its colour, its spread and whether it is drawn inside. */
  const shadow = (s) => {
    if (!s || s === 'none') return null;
    const m = /^(.*\)|[a-z]+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px(\s+inset)?$/.exec(s.trim());
    return m ? { color: rgba(m[1]), offset: [Number(m[2]), Number(m[3])], blur: Number(m[4]), spread: Number(m[5]), inset: !!m[6] } : { raw: s };
  };
  const frame = (c) => (c.outlineStyle === 'none' ? null : { width: parseFloat(c.outlineWidth), style: c.outlineStyle, color: rgba(c.outlineColor), offset: parseFloat(c.outlineOffset) });
  const list = [];
  for (const [where, menu] of [['model', document.getElementById('modelMenu')], ['slash', document.getElementById('menu')]]) {
    if (!menu || menu.hidden || !menu.getClientRects().length) continue;
    for (const track of menu.querySelectorAll('.switch-track')) {
      const knob = track.querySelector(':scope > .switch-thumb');
      const row = track.closest('.model-switch, .menu-item');
      if (!knob || !row || !track.getClientRects().length) continue;
      const t = track.getBoundingClientRect(), k = knob.getBoundingClientRect(), r = row.getBoundingClientRect();
      const tc = getComputedStyle(track), kc = getComputedStyle(knob);
      const name = row.querySelector('.model-switch-name, .menu-name');
      list.push({ where, name: name ? name.textContent.trim() : '', checked: row.getAttribute('aria-checked'), on: track.classList.contains('on'),
        end: r.right - t.right, track: { w: t.width, h: t.height, bg: rgba(tc.backgroundColor), shadow: shadow(tc.boxShadow), frame: frame(tc) },
        knob: { x: k.left - t.left, y: k.top - t.top, w: k.width, h: k.height, bg: rgba(kc.backgroundColor), shadow: shadow(kc.boxShadow), frame: frame(kc) } });
    }
  }
  let colours = null;
  if (system) {
    const probe = document.createElement('span');
    probe.style.forcedColorAdjust = 'none';
    document.body.append(probe);
    colours = {};
    for (const c of ['CanvasText', 'Highlight', 'HighlightText']) { probe.style.backgroundColor = c; colours[c] = rgba(getComputedStyle(probe).backgroundColor); }
    probe.remove();
  }
  return { forced: matchMedia('(forced-colors: active)').matches, list, colours };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* A 1px edge drawn inside (`inset`) or round a part, in colour `colour`. */
const edge = (s, colour, inset) => !!s && !!s.offset && s.inset === inset && near(s.spread, 1) && near(s.blur, 0) && near(s.offset[0], 0) && near(s.offset[1], 0) && same(s.color, colour);
const sized = (x) => near(x.track.w, 32) && near(x.track.h, 18);
/* A switch that is off: its track in the well inside the control's edge, nothing round its knob. */
const offLook = (x, want) => sized(x) && same(x.track.bg, want.well) && edge(x.track.shadow, want.edge, true) && !x.track.frame && !x.knob.shadow;
/* A switch that is on: its knob whole at the right in the button's text colour inside the ring, the fill's edge inside
   its track. */
const onLook = (x, want) => sized(x) && near(x.knob.x, 16) && near(x.knob.y, 2) && near(x.knob.w, 14) && near(x.knob.h, 14)
  && same(x.knob.bg, want.knob) && edge(x.knob.shadow, want.ring, false) && !x.knob.frame && edge(x.track.shadow, want.fillEdge, true);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-switch-parts.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in switch parts', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The page in theme `kind`: its body's class and the theme's editor background on the page. */
    const themed = (kind, ground) => until(async () => (await f.evaluate(([x, g]) => document.body.classList.contains(x)
      && getComputedStyle(document.documentElement).getPropertyValue('--vscode-editor-background').trim().toLowerCase() === g, [kind, ground])) || null, 15000, 200);
    const read = (system = false) => f.evaluate(readSwitches, system);
    const ultracode = (x, where) => x.list.find((s) => s.where === where && s.name === 'Ultracode');
    const isOpen = () => f.evaluate(() => [...document.querySelectorAll('#modelMenu, #menu')].some((m) => !m.hidden && m.getClientRects().length));
    const shut = async () => {
      if (!(await isOpen())) return true;
      await page.keyboard.press('Escape');
      return !!await until(async () => !(await isOpen()) || null, 10000, 200);
    };
    /* The model menu open with Ultracode's switch drawn in it, at its whole size (the menu has settled). */
    const opened = async (want, system = false) => {
      if (!ultracode(await read(), 'model')) { await page.mouse.move(5, 5); await f.click('#model'); }
      return until(async () => { const x = await read(system); const u = ultracode(x, 'model'); return u && u.checked === want && sized(u) ? { x, u } : null; }, 15000, 200);
    };
    const press = () => f.click('#modelMenu button.model-switch[data-option="ultracode"]');

    // SP1. In each theme: Ultracode off in the model menu, its track in the well inside the control's edge; a press turns
    // it on, its knob in the button's text colour inside the ring and the fill's edge inside its track; a second press
    // turns it off again.
    for (const [name, idOf, kind, ground] of THEMES) {
      await theme(idOf);
      if (!check(!!await themed(kind, ground), `(${name}) the page takes ${idOf}`, await f.evaluate(() => document.body.className))) continue;
      const want = await f.evaluate(inks, FORMULAS[name]);
      const off = await opened('false');
      if (!check(!!off, `(${name}) the model button opens the popup with Ultracode's switch, off`, off || await read())) continue;
      check(offLook(off.u, want), `(${name}) the track of the switch that is off is the page's well${name === 'hc' ? ', none in high contrast,' : ''} with the control's edge 1px inside it, and its knob has no ring`,
        { track: off.u.track, knob: off.u.knob, want: { well: want.well, edge: want.edge } });
      await press();
      const on = await opened('true');
      if (check(!!on && on.u.on, `(${name}) a press turns Ultracode on`, on || await read())) {
        check(onLook(on.u, want), `(${name}) the knob of the switch that is on is 14px round at 16px in the button's text colour, inside a 1px ring of the page's colour at 60%; the track has the edge of a control's fill 1px inside it${name === 'hc' ? ', the contrast border' : ', which shows nothing'}`,
          { track: on.u.track, knob: on.u.knob, want: { knob: want.knob, ring: want.ring, fillEdge: want.fillEdge } });
        if (name === 'dark') {
          await shot('claude-switch-parts-01-on-dark', { features: ['claude-switch-parts'], part: EDITOR,
            expect: 'The model popup open over the message box in Default Dark Modern with Ultracode turned on: at the right of its last row a purple track with a white round knob at its right end, a thin dark ring round the knob setting it off from the purple. The knob is white, not light grey.' });
        } else if (name === 'light') {
          await shot('claude-switch-parts-02-on-light', { features: ['claude-switch-parts'], part: EDITOR,
            expect: 'The same model popup in Default Light Modern with Ultracode on: a purple track with a white round knob at its right end. The knob is white, not dark grey or black.' });
        } else {
          await shot('claude-switch-parts-03-on-hc', { features: ['claude-switch-parts'], part: EDITOR,
            expect: 'The same model popup in Default High Contrast with Ultracode on: a purple track drawn with a thin line of the theme\'s contrast colour (light blue) all round its inside edge, and a white round knob at its right end.' });
        }
      }
      await press();
      const back = await opened('false');
      check(!!back && offLook(back.u, want), `(${name}) a second press turns it off: the track is the well inside the control's edge again`, back ? back.u.track : await read());
      check(await shut(), `(${name}) Escape closes the popup`);
    }

    // SP2. The command menu with only the slash typed, in Dark Modern: every switch that is off has the same track as the
    // model menu's, and every switch ends 7px from its row's right edge.
    await theme('Default Dark Modern');
    check(!!await themed('vscode-dark', '#1f1f1f'), 'the page takes Default Dark Modern again');
    const want = await f.evaluate(inks, FORMULAS.dark);
    await f.fill('#input', '/');
    const slash = await until(async () => { const x = await read(); const rows = x.list.filter((s) => s.where === 'slash'); return rows.some((s) => s.name === 'Ultracode') && rows.every(sized) ? rows : null; }, 15000, 200);
    if (check(!!slash, 'typing / opens the command menu with its switches, Ultracode\'s among them', slash || await read())) {
      const off = slash.filter((s) => !s.on);
      check(off.length >= 2 && off.every((s) => offLook(s, want)), "every switch that is off in the command menu has its track in the page's well with the control's edge 1px inside it, as the model menu's",
        off.map((s) => ({ name: s.name, track: s.track, knob: s.knob })));
      check(slash.every((s) => near(s.end, 7)), "every switch in the command menu ends 7px from its row's right edge", slash.map((s) => ({ name: s.name, end: s.end })));
      await f.evaluate(() => { const r = [...document.querySelectorAll('#menu .menu-item.menu-switch')].find((e) => /Ultracode/.test(e.textContent)); if (r) r.scrollIntoView({ block: 'nearest' }); });
      await shot('claude-switch-parts-04-command-menu', { features: ['claude-switch-parts'], part: EDITOR,
        expect: 'The command menu open over the message box, which holds "/", in Default Dark Modern, its Model section with rows that end in a switch: Ultracode\'s off, a dark track with a thin grey line round its inside edge and a small grey knob near its left end, not a solid grey bar; Thinking and Switch models when a message is flagged on, each a track in Claude\'s orange with a white knob at its right end. Both switches end the same small distance from their rows\' right edge as Effort\'s slider above them.' });
    }
    await f.fill('#input', '');
    check(await shut(), 'the command menu closes once the box is empty or Escape is pressed');

    // SP3. The system's forced colours, emulated, in Dark Modern: the track framed in CanvasText and the knob in
    // CanvasText; on, the track in Highlight and the knob in HighlightText inside a frame of Highlight.
    await page.emulateMedia({ forcedColors: 'active' });
    try {
      const off = await opened('false', true);
      if (check(!!off && off.x.forced, 'with the forced colours the page matches (forced-colors: active) and the model popup opens with Ultracode off', off || await read(true))) {
        const sys = off.x.colours;
        const framed = (x) => !!x.track.frame && near(x.track.frame.width, 1) && x.track.frame.style === 'solid' && near(x.track.frame.offset, -1) && same(x.track.frame.color, sys.CanvasText);
        check(framed(off.u) && same(off.u.knob.bg, sys.CanvasText) && !off.u.knob.frame,
          'the track of the switch that is off is framed 1px inside its edge in CanvasText and its knob is in CanvasText', { track: off.u.track, knob: off.u.knob, sys });
        await press();
        const on = await opened('true', true);
        check(!!on && framed(on.u) && same(on.u.track.bg, sys.Highlight) && same(on.u.knob.bg, sys.HighlightText)
          && !!on.u.knob.frame && near(on.u.knob.frame.width, 1) && on.u.knob.frame.style === 'solid' && same(on.u.knob.frame.color, sys.Highlight),
        'a press turns it on: the track in Highlight, still framed in CanvasText, its knob in HighlightText inside a 1px frame of Highlight', on ? { track: on.u.track, knob: on.u.knob, sys } : await read(true));
        await shot('claude-switch-parts-05-forced', { features: ['claude-switch-parts'], part: EDITOR,
          expect: 'The model popup with the system\'s forced colours emulated, in the forced palette\'s own colours rather than the theme\'s (a white page, black text): Ultracode turned on, its track filled in the palette\'s selection colour (dark blue) with a thin frame in the text colour, and its knob at the right end in the selection\'s text colour (white) inside a thin frame of the selection colour. No purple track and no knob that blends into its track.' });
        /* The popup's marks with colours forced: the model in use's check, the effort's track and steps, the switches. */
        await FS.sweep({ page, check }, f, 'the model popup open, Ultracode on');
        await press();
        check(!!await opened('false', true), 'a second press turns it off again');
      }
      check(await shut(), 'Escape closes the popup');
    } finally {
      await page.emulateMedia({ forcedColors: 'none' }).catch(() => {});
    }
    check(!(await f.evaluate(() => matchMedia('(forced-colors: active)').matches)), 'the forced colours are put back');
  } finally {
    await page.emulateMedia({ forcedColors: 'none' }).catch(() => {});
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run, readSwitches, FORMULAS };
