// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The track of a switch that is on, on a Claude Code page, as the Claude Code panel's new look fills its switches,
 * measured in the window for test/vscode/chat/run.js on the stand-in claude program with the profile that offers
 * Thinking and Ultracode, both on (helper/stand-in-profiles/claude-switch-on.js), in Dark Modern, Light Modern,
 * Default High Contrast and Default High Contrast Light. Each track's colour, once its change of colour has finished,
 * is compared with the panel's fill worked out in the page from the theme's colours apart from the page's CSS, a
 * channel off by one at most:
 *
 *   dark             the theme's focus border at a lightness of .64 to .8, then of at most .66, with a tenth of the
 *                    theme's colour for an active option mixed in
 *   light            the focus border at a lightness of .4 to .56, then of at most .66
 *   high contrast    the theme's colour for an active option
 *   Ultracode's      the theme's purple chart colour
 *
 * Thinking's switch in the model menu and in the command menu, and the model menu's effort slider's fill, are that
 * fill; Ultracode's switch in both menus is Ultracode's colour. The theme and the channel setting are put back as they
 * were.
 */
const path = require('path');
const { kit } = require('./t1-menu');

const EDITOR = '#workbench\\.parts\\.editor';
/* Each theme: its name for the step, its id and the class VS Code puts on the page's body for it. */
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast'], ['hc-light', 'Default High Contrast Light', 'vscode-high-contrast-light']]);
/* The panel's fill of a switch that is on, from the theme's colours alone: its accent is the focus border (else the
   button's colour) held to a lightness band and made opaque, its fill colour the colour for an active option. */
const ACCENT = { dark: 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(.64, l, .8) a b / 1)',
  light: 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(.4, l, .56) a b / 1)' };
const FILL = Object.freeze({
  dark: `color-mix(in oklab, var(--vscode-inputOption-activeBorder) 10%, oklab(from ${ACCENT.dark} min(l, .66) a b))`,
  light: `oklab(from ${ACCENT.light} min(l, .66) a b)`,
  hc: 'var(--vscode-inputOption-activeBorder)',
  'hc-light': 'var(--vscode-inputOption-activeBorder)',
});
const ULTRACODE = 'var(--vscode-charts-purple, #a855f7)';

/* In the page, once every change of colour under way has finished: the switches of the open model menu (`where`
   'model') or of the open command menu ('slash') by name, each with whether it is on and its track's colour; the
   model menu's effort fill; and `formulas` worked out from the theme's colours, each as [r, g, b, a]. */
async function readOn([where, formulas]) {
  for (const e of document.querySelectorAll('.switch-track, .effort-fill')) getComputedStyle(e).backgroundColor;
  await Promise.all(document.getAnimations().filter((a) => a.transitionProperty).map((a) => a.finished.catch(() => null)));
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('i');
  probe.style.display = 'none';
  document.body.append(probe);
  const want = {};
  for (const [k, v] of Object.entries(formulas)) { probe.style.backgroundColor = ''; probe.style.backgroundColor = v; want[k] = probe.style.backgroundColor ? rgba(getComputedStyle(probe).backgroundColor) : null; }
  probe.remove();
  const menu = document.getElementById(where === 'model' ? 'modelMenu' : 'menu');
  const out = { theme: document.body.dataset.vscodeThemeId || '', classes: document.body.className, want, open: !!menu && !menu.hidden && menu.getClientRects().length > 0, switches: {} };
  if (!out.open) return out;
  const rows = where === 'model' ? [...menu.querySelectorAll('button.model-switch')].map((r) => [r.querySelector('.model-switch-name'), r])
    : [...menu.querySelectorAll('.menu-item.menu-switch')].map((r) => [r.querySelector('.menu-name'), r]);
  for (const [name, row] of rows) {
    const track = row.querySelector(':scope > .switch-track');
    if (!name || !track || !track.getClientRects().length) continue;
    out.switches[name.textContent.trim()] = { on: track.classList.contains('on'), ultracode: track.classList.contains('ultracode'), checked: row.getAttribute('aria-checked'), bg: rgba(getComputedStyle(track).backgroundColor) };
  }
  const fill = where === 'model' && menu.querySelector('.model-effort-steps[role="slider"] > .effort-fill');
  if (fill && fill.getClientRects().length) out.effort = rgba(getComputedStyle(fill).backgroundColor);
  return out;
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-switch-on.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in switch on', 'claude-switch-on', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const named = await until(async () => /Medium/.test(await f.evaluate(() => (document.querySelector('#model') || {}).textContent || '')) || null, 30000, 300);
    check(!!named, 'the stand-in program runs for it: the model button names the effort it applies, Medium', await f.evaluate(() => (document.querySelector('#model') || {}).textContent));
    /* The page in theme `idOf`, whose body has class `kind`; VS Code names the theme with or without the word Default. */
    const themed = async (idOf, kind) => {
      await theme(idOf);
      return until(() => f.evaluate(([i, x]) => ([i, i.replace(/^Default /, '')].includes(document.body.dataset.vscodeThemeId) && document.body.classList.contains(x)) || null, [idOf, kind]), 15000, 200);
    };
    const formulas = (name) => ({ fill: FILL[name], ultracode: ULTRACODE, button: 'var(--vscode-button-background)' });
    /* The model menu open with Thinking's and Ultracode's switches drawn in it, both on. */
    const modelOpen = async (name) => {
      if (!(await f.evaluate(readOn, ['model', formulas(name)])).open) { await page.mouse.move(5, 5); await f.click('#model'); }
      return until(async () => { const x = await f.evaluate(readOn, ['model', formulas(name)]); const s = x.switches; return s.Thinking && s.Ultracode && s.Thinking.on && s.Ultracode.on ? x : null; }, 15000, 300);
    };
    /* The command menu open on `typed`, with the switch named `row` drawn in it. */
    const slashOn = (name, typed, row) => until(async () => {
      if ((await f.evaluate(() => document.getElementById('input').value)) !== typed) await f.fill('#input', typed);
      const x = await f.evaluate(readOn, ['slash', formulas(name)]);
      return x.switches[row] ? x : null;
    }, 15000, 300);
    const shut = async (where) => {
      if (!(await f.evaluate(readOn, [where, {}])).open) return true;
      await page.keyboard.press('Escape');
      return !!await until(async () => !(await f.evaluate(readOn, [where, {}])).open || null, 10000, 200);
    };

    for (const [name, idOf, kind] of THEMES) {
      if (!check(!!await themed(idOf, kind), `(${name}) the page takes ${idOf}`, await f.evaluate(() => [document.body.className, document.body.dataset.vscodeThemeId]))) continue;

      // SO1. The model menu: Thinking's switch, on, is filled as the panel fills it, the effort slider's fill the same;
      // Ultracode's, on, in Ultracode's colour.
      const x = await modelOpen(name);
      if (check(!!x, `(${name}) the model button opens the popup with Thinking's and Ultracode's switches, both on`, x || await f.evaluate(readOn, ['model', formulas(name)]))) {
        const s = x.switches;
        check(!!x.want.fill && same(s.Thinking.bg, x.want.fill) && !s.Thinking.ultracode,
          `(${name}) Thinking's switch, on, is filled as the panel fills a switch that is on in this theme`, { got: s.Thinking.bg, want: x.want.fill, button: x.want.button });
        check(same(x.effort, x.want.fill), `(${name}) the effort slider's fill is the same colour`, { effort: x.effort, want: x.want.fill });
        check(s.Ultracode.ultracode && same(s.Ultracode.bg, x.want.ultracode), `(${name}) Ultracode's switch, on, is in Ultracode's colour, the theme's purple`, { got: s.Ultracode.bg, want: x.want.ultracode });
        if (name === 'dark') {
          await shot('claude-switch-on-01-dark', { features: ['claude-switch-on'], part: EDITOR,
            expect: 'The model popup open over the message box in Default Dark Modern, under the efforts two rows with a switch at the right, both on with the knob at the right end: "Ultracode", its track purple, and "Thinking", its track a mid blue, the same blue as the effort slider\'s fill above it and a little lighter than the theme\'s blue button colour. Neither on track is grey, and the two are clearly different colours.' });
        } else if (name === 'hc') {
          await shot('claude-switch-on-02-hc', { features: ['claude-switch-on'], part: EDITOR,
            expect: 'The same model popup in Default High Contrast: Thinking\'s switch on, its track filled in the theme\'s light cyan blue, the colour of the effort slider\'s fill; Ultracode\'s switch on, its track purple. No on track is black or invisible against the black popup.' });
        }
      }
      check(await shut('model'), `(${name}) Escape closes the popup`);

      // SO2. The command menu: Thinking's switch and Ultracode's, each on, the same as in the model menu.
      const th = await slashOn(name, '/thinking', 'Thinking');
      if (check(!!th, `(${name}) typing /thinking shows Thinking in the command menu with its switch`, th || await f.evaluate(readOn, ['slash', formulas(name)]))) {
        const s = th.switches.Thinking;
        check(s.on && s.checked === 'true' && !s.ultracode && same(s.bg, th.want.fill), `(${name}) Thinking's switch in the command menu, on, is filled as in the model menu`, { got: s, want: th.want.fill });
        if (name === 'light') {
          await shot('claude-switch-on-03-light-command-menu', { features: ['claude-switch-on'], part: EDITOR,
            expect: 'The command menu open over the message box, which holds "/thinking", in Default Light Modern: under the heading Model a row reading "Thinking" with its switch on at the right, the track filled in the theme\'s blue, the knob at the right end. The track is not purple and not grey.' });
        }
      }
      const uc = await slashOn(name, '/ultracode', 'Ultracode');
      if (check(!!uc, `(${name}) typing /ultracode shows Ultracode in the command menu with its switch`, uc || await f.evaluate(readOn, ['slash', formulas(name)]))) {
        const s = uc.switches.Ultracode;
        check(s.on && s.checked === 'true' && s.ultracode && same(s.bg, uc.want.ultracode),
          `(${name}) Ultracode's switch in the command menu, on, is in Ultracode's colour, as the panel's command menu draws it`, { got: s, want: uc.want.ultracode });
        if (name === 'dark') {
          await shot('claude-switch-on-04-command-menu-ultracode', { features: ['claude-switch-on'], part: EDITOR,
            expect: 'The command menu over the message box, which holds "/ultracode", in Default Dark Modern: under the heading Model a row reading "Ultracode" with its switch on at the right, the track purple, the same purple as Ultracode\'s switch in the model popup, the knob at the right end. The track is not blue.' });
        }
      }
      await f.fill('#input', '');
      check(await shut('slash'), `(${name}) the command menu closes once the box is empty or Escape is pressed`);
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run, readOn, FILL };
