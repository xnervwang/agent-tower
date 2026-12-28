// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Ultracode's switch in a Claude Code page's command menu, as the Claude Code panel's command menu draws it (its switch
 * has Ultracode's tone there), measured in the window (getComputedStyle and the parts' boxes) for
 * test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js) with the profile that offers
 * Ultracode, off (helper/stand-in-profiles/claude-look-sizes.js), in Dark Modern, Light Modern and Default High
 * Contrast. Each colour is compared with the colour the panel's own formula gives, worked out in the page from the
 * theme's colours apart from the page's CSS, a channel off by one at most; every length within half a pixel.
 *
 *   off      with only the slash typed, Ultracode's track is the page's well with the control's edge 1px inside it, as
 *            every switch that is off (no well and the contrast border in high contrast)
 *   on       picking its row turns Ultracode on and leaves the menu open: its track in Ultracode's colour, the theme's
 *            purple chart colour, with the edge of a control's fill 1px inside it (the contrast border in high
 *            contrast), its knob as every switch's that is on; the model popup's Ultracode track has the same colour;
 *            a switch of the command menu that is on and is not Ultracode's is not in that colour
 *   off      picking the row again turns it off, its track the well inside the control's edge again
 *
 * The command menu is opened only once the model popup has Ultracode's switch, the program having said what it offers.
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { inks } = require('./claude-styleset');
const { readSwitches, FORMULAS } = require('./claude-switch-parts');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
/* Each theme: its name for the step, its id, the class VS Code puts on the page's body and its editor background. */
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark', '#1f1f1f'], ['light', 'Default Light Modern', 'vscode-light', '#ffffff'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast', '#000000']]);
/* Ultracode's colour as the panel works it out: its --app-ultracode-color, its fifth chart colour, the theme's purple. */
const ULTRACODE = 'var(--vscode-charts-purple, #a855f7)';
/* What each theme's picture of the command menu with Ultracode on shows. */
const EXPECT = Object.freeze({
  dark: 'The command menu open over the message box, which holds "/", in Default Dark Modern, its Model section showing Ultracode\'s row turned on: a light purple track with a white round knob at its right end. The "Thinking" and "Switch models when a message is flagged" switches below it stay in Claude\'s orange; Ultracode\'s is not orange and not a grey bar.',
  light: 'The same command menu in Default Light Modern with Ultracode turned on: a dark purple track with a white round knob at its right end. It is not the orange of an ordinary switch that is on.',
  hc: 'The same command menu in Default High Contrast with Ultracode turned on: a purple track with a thin line of the theme\'s contrast colour (light blue) round its inside edge and a white round knob at its right end. The track is not black, nor lost against the black page.',
});

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
/* A 1px edge drawn inside (`inset`) or round a part, in colour `colour`. */
const edge = (s, colour, inset) => !!s && !!s.offset && s.inset === inset && near(s.spread, 1) && near(s.blur, 0) && near(s.offset[0], 0) && near(s.offset[1], 0) && same(s.color, colour);
const sized = (x) => near(x.track.w, 32) && near(x.track.h, 18);
/* A switch that is off: its track in the well inside the control's edge, nothing round its knob. */
const offLook = (x, want) => sized(x) && same(x.track.bg, want.well) && edge(x.track.shadow, want.edge, true) && !x.track.frame && !x.knob.shadow;
/* Ultracode's switch that is on: its track in Ultracode's colour with the fill's edge inside it, its knob whole at the
   right in the button's text colour inside the ring. */
const onLook = (x, want) => sized(x) && same(x.track.bg, want.ultracode) && edge(x.track.shadow, want.fillEdge, true) && !x.track.frame
  && near(x.knob.x, 16) && near(x.knob.w, 14) && same(x.knob.bg, want.knob) && edge(x.knob.shadow, want.ring, false);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-slash-ultracode.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in slash Ultracode', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The page in theme `kind`: its body's class and the theme's editor background on the page. */
    const themed = (kind, ground) => until(async () => (await f.evaluate(([x, g]) => document.body.classList.contains(x)
      && getComputedStyle(document.documentElement).getPropertyValue('--vscode-editor-background').trim().toLowerCase() === g, [kind, ground])) || null, 15000, 200);
    const read = () => f.evaluate(readSwitches, false);
    const isOpen = () => f.evaluate(() => [...document.querySelectorAll('#modelMenu, #menu')].some((m) => !m.hidden && m.getClientRects().length));
    const shut = async () => {
      if (await f.evaluate(() => !!document.getElementById('input').value)) await f.fill('#input', '');
      if (await isOpen()) await page.keyboard.press('Escape');
      return !!await until(async () => !(await isOpen()) || null, 10000, 200);
    };
    /* The command menu's switches once Ultracode's is drawn in it at its whole size in state `want`. */
    const slashWith = (want) => until(async () => {
      const x = await read();
      const rows = x.list.filter((s) => s.where === 'slash');
      const u = rows.find((s) => s.name === 'Ultracode');
      return u && u.checked === want && u.on === (want === 'true') && rows.every(sized) ? { rows, u } : null;
    }, 15000, 200);
    const pick = () => f.locator('#menu .menu-item.menu-switch', { hasText: 'Ultracode' }).first().click();
    /* The model popup with Ultracode's switch drawn in it, state `want`, at its whole size. */
    const modelWith = async (want) => {
      await pointerAway(page, f, until);
      await f.click('#model');
      return until(async () => { const x = await read(); const u = x.list.find((s) => s.where === 'model' && s.name === 'Ultracode'); return u && u.checked === want && sized(u) ? u : null; }, 15000, 200);
    };

    // SU0. The program has said what it offers: the model popup has Ultracode's switch, off. The command menu lists the
    // switches the page knows of when it opens, so it is opened only after this.
    const ready = await modelWith('false');
    if (!check(!!ready, 'the model popup has Ultracode\'s switch, off, once the program has said what it offers', ready || await read())) return;
    check(await shut(), 'Escape closes the model popup');

    for (const [name, idOf, kind, ground] of THEMES) {
      await theme(idOf);
      if (!check(!!await themed(kind, ground), `(${name}) the page takes ${idOf}`, await f.evaluate(() => document.body.className))) continue;
      const want = await f.evaluate(inks, { ...FORMULAS[name], ultracode: ULTRACODE });

      // SU1. Only the slash typed: Ultracode's switch is off, drawn as every switch that is off.
      await f.fill('#input', '/');
      const off = await slashWith('false');
      if (!check(!!off, `(${name}) typing / opens the command menu with Ultracode's switch, off`, off || await read())) { await shut(); continue; }
      check(offLook(off.u, want), `(${name}) Ultracode's track that is off is the page's well${name === 'hc' ? ', none in high contrast,' : ''} with the control's edge 1px inside it`,
        { track: off.u.track, knob: off.u.knob, want: { well: want.well, edge: want.edge } });

      // SU2. Picking its row turns it on and leaves the menu open: its track in Ultracode's colour with the fill's edge
      // inside it; no other switch that is on is in that colour.
      await pick();
      const on = await slashWith('true');
      if (check(!!on, `(${name}) picking Ultracode's row turns it on and the command menu stays open`, on || await read())) {
        check(onLook(on.u, want), `(${name}) Ultracode's track that is on is in Ultracode's colour, the theme's purple chart colour, with the edge of a control's fill 1px inside it${name === 'hc' ? ', the contrast border' : ', which shows nothing'}; its knob whole at the right in the button's text colour inside the ring`,
          { track: on.u.track, knob: on.u.knob, want: { ultracode: want.ultracode, fillEdge: want.fillEdge, knob: want.knob, ring: want.ring } });
        const others = on.rows.filter((s) => s.on && s.name !== 'Ultracode');
        check(others.every((s) => !same(s.track.bg, want.ultracode)), `(${name}) no other switch of the command menu that is on is in Ultracode's colour`,
          others.map((s) => ({ name: s.name, bg: s.track.bg })));
        await f.evaluate(() => { const r = [...document.querySelectorAll('#menu .menu-item.menu-switch')].find((e) => /Ultracode/.test(e.textContent)); if (r) r.scrollIntoView({ block: 'nearest' }); });
        const look = { features: ['claude-slash-ultracode'], part: EDITOR, expect: EXPECT[name] };
        if (name === 'dark') await shot('claude-slash-ultracode-01-dark', look);
        else if (name === 'light') await shot('claude-slash-ultracode-02-light', look);
        else await shot('claude-slash-ultracode-03-hc', look);

        // SU3. The model popup's Ultracode track, on, has the same colour.
        check(await shut(), `(${name}) the command menu closes once the box is empty`);
        const model = await modelWith('true');
        check(!!model && same(model.track.bg, on.u.track.bg), `(${name}) the model popup's Ultracode track, on, has the command menu's colour`, model ? { model: model.track.bg, command: on.u.track.bg } : await read());
        check(await shut(), `(${name}) Escape closes the model popup`);
        await f.fill('#input', '/');
        const again = await slashWith('true');
        check(!!again, `(${name}) the command menu opens again with Ultracode on`, again || await read());
      }

      // SU4. Picking the row again turns it off: the well inside the control's edge again.
      await pick();
      const back = await slashWith('false');
      check(!!back && offLook(back.u, want), `(${name}) picking the row again turns it off: its track is the well inside the control's edge again`, back ? back.u.track : await read());
      check(await shut(), `(${name}) the command menu closes once the box is empty`);
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run };
