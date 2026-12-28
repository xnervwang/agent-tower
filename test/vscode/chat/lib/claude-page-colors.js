// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of a Claude Code page that its own style sheets paint in the page's colours, the orange of Agent Tower's
 * icon (chat.css --at-page-mark, --at-page-fill, the main button's colours), for test/vscode/chat/run.js on the
 * stand-in claude program (lib/t3-replies-common.js), in Default Dark Modern, Default Light Modern, Default High
 * Contrast and Default High Contrast Light. The context ring's arc and the page's mark of a running row are read off
 * the page itself; a switch that is on, the effort slider's fill, the sign-in page's main button and its busy mark,
 * and an MCP form's Send are read off copies added to the page with the classes the page's scripts give them, so that
 * one page serves every theme:
 *
 *   switch, slider  the page's fill outside a high contrast theme (claude-look.css); the theme's colour for an active option in
 *                   one
 *   ring, running   in a high contrast theme the page's mark, the icon's orange in a dark one and its deeper orange in a light one
 *                   (claude-composer-footer.css, claude-running-rows.css)
 *   sign-in         its main button the page's deeper orange made a shade darker, in every theme, its white text at a contrast of 4.5
 *                   to 1 or more; its busy mark in a high contrast theme the page's mark (claude-signin.css)
 *   MCP Send        the main button's colours: a deeper orange fill and edge with white text outside a high contrast theme,
 *                   the theme's button colours in one; its text at a contrast of 4.5 to 1 or more against its fill, at
 *                   rest and under the pointer (claude-mcp-form-card.css)
 *
 * Colours are read as the 8-bit sRGB a canvas paints them in, a channel off by two at most. The theme is put back.
 */
const t3 = require('./t3-replies-common');
const palette = require('../../../../chat/test/ui/palette');

const THEMES = [['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast'], ['hc-light', 'Default High Contrast Light', 'vscode-high-contrast-light']];
/* The page's colours as palette.css gives a Claude Code page: its fill, and its mark in each theme. */
const DEEP = palette.rgb(palette.page('Claude Code', 'dark').fill);
const MARK = Object.fromEntries(['dark', 'light', 'hc', 'hc-light'].map((k) => [k, palette.rgb(palette.page('Claude Code', k).mark)]));

/* In the page, once any colour transition has finished: the parts above as painted, and the theme's colours they fall
   back to, each [r, g, b, a]. */
async function readColours() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const x = cv.getContext('2d', { willReadFrequently: true });
  const paint = (c) => { if (!c) return null; x.clearRect(0, 0, 1, 1); x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const probe = (host, prop, expr) => { const p = document.createElement('span'); p.style.setProperty(prop, expr); host.append(p); const v = getComputedStyle(p).getPropertyValue(prop); p.remove(); return paint(v); };
  let box = document.getElementById('cpc-parts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'cpc-parts';
    box.style.cssText = 'position:fixed;left:16px;top:96px;z-index:9999;display:flex;align-items:center;gap:14px;padding:10px;background:var(--page-bg);';
    box.innerHTML = '<span class="switch-track on" role="switch" aria-checked="true"><span class="switch-thumb"></span></span>'
      + '<div class="model-effort-steps" role="slider" style="display:block"><div class="effort-fill" style="width:60%"></div></div>'
      + '<div class="signin-root cl-signin" style="position:static;inset:auto;z-index:auto;flex:none;width:22em;height:auto;min-height:0;padding:0;overflow:visible;background:none">'
      /* The main sign-in card as the sign-in page builds it (media/claude-signin.js the page's first step, and
         media/signin-page.js methods): the step, the cards, the main card, the button in it that holds the words, and
         its note. */
      + '<div class="signin-page start"><div class="signin-methods"><div class="signin-method main">'
      + '<button type="button" class="signin-way" aria-describedby="cpc-signin-note">Claude.ai subscription</button>'
      + '<p class="signin-note" id="cpc-signin-note">Individual, Team, or Enterprise</p></div></div></div></div>'
      + '<div class="permission cl-mcp-form-card" style="margin:0"><div class="perm-actions"><button type="button" class="primary" id="cpc-send">Send</button></div></div>';
    document.body.append(box);
  }
  for (const e of box.querySelectorAll('*')) getComputedStyle(e).backgroundColor;
  /* Transitions alone: the page's spinners run on and never finish. Two seconds at most. */
  const eased = Promise.all(document.getAnimations().filter((a) => a.transitionProperty).map((a) => a.finished.catch(() => null)));
  await Promise.race([eased, new Promise((done) => setTimeout(done, 2000))]);
  const s = (sel) => getComputedStyle(box.querySelector(sel));
  const ring = document.querySelector('#ring circle.fill');
  const send = s('#cpc-send');
  const main = s('.signin-method.main');
  return {
    classes: [...document.body.classList].filter((c) => /^vscode-/.test(c)),
    page: paint(getComputedStyle(document.body).backgroundColor),
    switchOn: paint(s('.switch-track.on').backgroundColor),
    slider: paint(s('.model-effort-steps > .effort-fill').backgroundColor),
    ring: ring ? paint(getComputedStyle(ring).stroke) : null,
    running: probe(document.body, 'color', 'var(--cc-working-mark)'),
    /* The words as they are drawn on the card: its button's colour, and its note's. */
    signinMain: { bg: paint(main.backgroundColor), ink: paint(s('.signin-method.main > .signin-way').color), note: paint(s('.signin-method.main > .signin-note').color) },
    signinBusy: probe(box.querySelector('.signin-root'), 'color', 'var(--signin-working-mark)'),
    send: { bg: paint(send.backgroundColor), ink: paint(send.color), edge: paint(send.borderTopColor) },
    theme: { active: probe(document.body, 'color', 'var(--vscode-inputOption-activeBorder)'), button: probe(document.body, 'color', 'var(--vscode-button-background)'),
      buttonInk: probe(document.body, 'color', 'var(--vscode-button-foreground)'), buttonHover: probe(document.body, 'color', 'var(--vscode-button-hoverBackground)') },
    themeId: document.body.dataset.vscodeThemeId || '',
  };
}

const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [p, q] = [lum(a), lum(b)].sort((m, n) => n - m); return (p + 0.05) / (q + 0.05); };
const same = (a, b, d = 2) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= d) && (a[3] === undefined || a[3] === 255);
const rgb = (c) => (c ? `rgb(${c.slice(0, 3).join(', ')})${c[3] !== undefined && c[3] !== 255 ? ` a${c[3]}` : ''}` : 'none');
/* The colour text sits on: the fill, or the page's colour where the fill is fully transparent. */
const under = (fill, page) => (fill && fill[3] === 0 ? page : fill);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await t3.open(t, 'page-colors');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    for (const [kind, name, cls] of THEMES) {
      await theme(name);
      /* The page names the theme by its label, which leaves out "Default " for some. */
      const named = (v) => !!v && (v.themeId === name || v.themeId === name.replace(/^Default /, '')) && v.classes.includes(cls) && (cls !== 'vscode-high-contrast' || !v.classes.includes('vscode-high-contrast-light'));
      const r = await until(async () => { const v = await c.f.evaluate(readColours).catch(() => null); return named(v) ? v : null; }, 20000, 300)
        || await c.f.evaluate(readColours).catch(() => null);
      const at = `page colours, ${name}`;
      if (!check(named(r), `${at}: the Claude Code page is in the theme`, r && { theme: r.themeId, classes: r.classes })) continue;
      const hc = kind === 'hc' || kind === 'hc-light';
      console.log(`  note  ${at}: switch ${rgb(r.switchOn)}, slider ${rgb(r.slider)}, ring ${rgb(r.ring)}, running ${rgb(r.running)}, sign-in ${rgb(r.signinMain.bg)} / ${rgb(r.signinMain.ink)} busy ${rgb(r.signinBusy)}, `
        + `Send ${rgb(r.send.bg)} / ${rgb(r.send.ink)} edge ${rgb(r.send.edge)}; theme active ${rgb(r.theme.active)}, button ${rgb(r.theme.button)} / ${rgb(r.theme.buttonInk)}`);
      // The switch and the slider.
      const fill = hc ? r.theme.active : DEEP;
      check(same(r.switchOn, fill), `${at}: a switch that is on shows ${hc ? "the theme's colour for an active option" : `the page's fill ${rgb(DEEP)}`} (${rgb(r.switchOn)})`, { got: r.switchOn, want: fill });
      check(same(r.slider, fill), `${at}: the effort slider's fill is the same colour (${rgb(r.slider)})`, { got: r.slider, want: fill });
      // The ring and a running row's mark.
      if (hc) {
        check(same(r.ring, MARK[kind]), `${at}: the context ring's arc is the page's mark ${rgb(MARK[kind])} (${rgb(r.ring)})`, { got: r.ring, want: MARK[kind] });
        check(same(r.running, MARK[kind]), `${at}: a running row's mark is the page's mark ${rgb(MARK[kind])} (${rgb(r.running)})`, { got: r.running, want: MARK[kind] });
        check(same(r.signinBusy, MARK[kind]), `${at}: the sign-in page's busy mark is the page's mark ${rgb(MARK[kind])} (${rgb(r.signinBusy)})`, { got: r.signinBusy, want: MARK[kind] });
      }
      // The sign-in page's main button.
      const card = DEEP.map((v) => Math.round(v * 0.92));
      const cardRatio = contrast(r.signinMain.ink, r.signinMain.bg);
      check(same(r.signinMain.bg, card) && same(r.signinMain.ink, [255, 255, 255]) && same(r.signinMain.note, [255, 255, 255]) && cardRatio >= 4.5,
        `${at}: the sign-in page's main card is ${rgb(DEEP)} made a shade darker, ${rgb(card)}, its button's words and its note white at a contrast of ${cardRatio.toFixed(2)} to 1`, r.signinMain);
      // An MCP form's Send, at rest.
      const sendFill = hc ? r.theme.button : DEEP;
      const sendInk = hc ? r.theme.buttonInk : [255, 255, 255];
      check(same(r.send.bg, sendFill) && same(r.send.ink, sendInk) && same(r.send.edge, sendFill),
        `${at}: an MCP form's Send is ${hc ? "the theme's button colours" : `a ${rgb(DEEP)} fill and edge with white text`} (${rgb(r.send.bg)} / ${rgb(r.send.ink)})`, { send: r.send, fill: sendFill, ink: sendInk });
      const sendRatio = contrast(r.send.ink, under(r.send.bg, r.page));
      check(sendRatio >= 4.5, `${at}: its text has a contrast of ${sendRatio.toFixed(2)} to 1 against its fill`, { send: r.send, page: r.page });
      // Under the pointer.
      await c.f.hover('#cpc-send');
      /* Read until two reads agree, so that the button's change of colour has finished. */
      let last = null;
      const h = await until(async () => {
        const v = await c.f.evaluate(() => getComputedStyle(document.getElementById('cpc-send')).backgroundColor).catch(() => null);
        const settled = v && v === last ? v : null;
        last = v;
        return settled;
      }, 5000, 250) || last;
      const hover = await c.f.evaluate((v) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d'); x.fillStyle = v; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; }, h);
      const hoverWant = hc ? r.theme.buttonHover : DEEP.map((v) => Math.round(v * 0.88));
      const hoverRatio = contrast(r.send.ink, under(hover, r.page));
      check(same(hover, hoverWant) && hoverRatio >= 4.5, `${at}: under the pointer Send is ${hc ? "the theme's button hover colour" : `${rgb(DEEP)} a shade darker`} (${rgb(hover)}), its text at a contrast of ${hoverRatio.toFixed(2)} to 1`,
        { hover, want: hoverWant });
      await c.f.hover('#log', { position: { x: 4, y: 24 } }).catch(() => {});
      const look = { features: ['claude page colours'], part: c.EDITOR,
        expect: `A Claude Code chat tab in ${name} with a row of controls near its top left: a switch that is on, an effort slider partly filled, the sign-in page's main card "Claude.ai subscription" with "Individual, Team, or Enterprise" under it, and a "Send" button. `
          + (hc ? "The switch and the slider's fill are the theme's colour for an active option; the sign-in card is a deep orange with white words; Send has the theme's button colours."
            : 'The switch, the slider\'s fill and Send are the same deep orange; the sign-in card is that orange a shade darker. The card\'s words and Send\'s are white.') };
      if (kind === 'dark') await shot('claude-page-colors-01-dark', look);
      else if (kind === 'light') await shot('claude-page-colors-02-light', look);
      else if (kind === 'hc') await shot('claude-page-colors-03-hc', look);
      else await shot('claude-page-colors-04-hc-light', look);
    }
  } finally {
    await c.f.evaluate(() => { const b = document.getElementById('cpc-parts'); if (b) b.remove(); }).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readColours };
