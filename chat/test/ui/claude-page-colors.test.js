// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of a Claude Code page that its own sheets draw in the page's colours, which chat.css takes from the orange
 * of Agent Tower's icon (--at-page-mark, --at-page-fill, --cc-mark, --cc-clay and the main button's colours), and not
 * in the theme's blue or in the orange the Claude Code panel uses for its own figures (--cc-orange): a switch that is
 * on and the effort slider's fill beside it (claude-look.css), in the page's fill outside a high contrast theme; in a
 * high contrast theme, the context ring's arc (claude-composer-footer.css) and the mark of a running row
 * (claude-running-rows.css), in the page's mark, which chat.css leaves undefined there; the sign-in page's busy mark
 * and its main sign-in button (claude-signin.css); and the Send button of an MCP server's form
 * (claude-mcp-form-card.css), in the main button's colours, its white text at a contrast of 4.5 to 1 or more at rest
 * and under the pointer. The window step claude-page-colors reads the same colours on a Claude Code page in four
 * themes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const pageFiles = require('../../src/ui/page-files');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const CHAT = rulesOf(read('chat.css'));
const LOOK = rulesOf(read('claude-look.css'));
const SLIDER = rulesOf(read('effort-slider.css'));
const FOOTER = rulesOf(read('claude-composer-footer.css'));
const RUNNING = rulesOf(read('claude-running-rows.css'));
const SIGNIN = rulesOf(read('claude-signin.css'));
const MCP = rulesOf(read('claude-mcp-form-card.css'));

const CC = '[data-agent="Claude Code"]';
/* The page's colours on a Claude Code page, as chat.css sets them. */
const MARK = { dark: of(CHAT, `body${CC}`)['--at-page-mark'], light: of(CHAT, `body:is(.vscode-light, .vscode-high-contrast-light)${CC}`)['--at-page-mark'] };
const PAGE = of(CHAT, `body${CC}:is(.vscode-dark, .vscode-light)`);
const OUTSIDE_HC = of(CHAT, `body${CC}:not(.vscode-high-contrast)`);

/* WCAG's contrast of two sRGB colours given as [r, g, b] in 0-255. */
const lum = (c) => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/* color-mix(in srgb, <h> <p>%, black). */
const toBlack = (h, p) => hex(h).map((v) => v * p / 100);

test('the page\'s colours these parts are drawn in: the icon\'s orange, a deeper one in a light theme, the deeper one under white words', () => {
  assert.deepEqual(MARK, { dark: '#ff8a5b', light: '#c35422' });
  assert.equal(PAGE['--at-page-fill'], '#c35422');
  assert.equal(OUTSIDE_HC['--cc-mark'], '#ff8a5b');
  assert.equal(OUTSIDE_HC['--cc-clay'], '#c35422');
  assert.equal(OUTSIDE_HC['--cc-orange'], '#d97757', 'Claude\'s own orange, kept for the panel\'s own figures');
});

test('a switch that is on, and the effort slider\'s fill beside it, are in the page\'s fill outside a high contrast theme', () => {
  const on = 'body:not([data-agent="Codex"]) .switch-track.on:not(.ultracode)';
  assert.equal(of(LOOK, on).background, 'var(--at-page-fill)');
  const hcOn = 'body.vscode-high-contrast:not([data-agent="Codex"]) .switch-track.on:not(.ultracode)';
  const hcFill = 'var(--vscode-inputOption-activeBorder, var(--at-accent))';
  assert.equal(of(LOOK, hcOn).background, hcFill, 'a high contrast theme keeps the theme\'s colour for an active option');
  /* Every other rule for the track is less specific, or a high contrast one, or Ultracode's. */
  for (const r of LOOK.filter((x) => /\.switch-track\.on(:not\(\.ultracode\))?$/.test(x.selector) && x.decl.background && x.selector !== on && x.selector !== hcOn)) {
    assert.ok(/ultracode|forced|high-contrast/.test(r.selector) || compare(specificity(r.selector), specificity(on)) < 0, r.selector);
  }
  /* The slider in the same menu takes the same fill, and the same high contrast one. */
  const slider = 'body:not([data-agent="Codex"]) .model-effort-steps[role="slider"]';
  assert.equal(of(SLIDER, slider)['--effort-fill'], 'var(--at-page-fill)');
  assert.deepEqual(SLIDER.filter((x) => x.decl['--effort-fill']).map((x) => x.selector), [slider, `body.vscode-high-contrast:not([data-agent="Codex"]) .model-effort-steps[role="slider"]`]);
  assert.equal(of(SLIDER, `body.vscode-high-contrast:not([data-agent="Codex"]) .model-effort-steps[role="slider"]`)['--effort-fill'], hcFill);
  const at = (f) => pageFiles.STYLES.findIndex(([, name]) => name === f);
  assert.ok(at('chat.css') < at('claude-look.css') && at('claude-look.css') < at('effort-slider.css'));
});

test('in a high contrast theme the context ring\'s arc and a running row\'s mark are the page\'s mark, written out', () => {
  const ring = (k) => of(FOOTER, `body.${k}${CC} #ring`)['--ring-mark'];
  assert.equal(ring('vscode-high-contrast'), MARK.dark);
  assert.equal(ring('vscode-high-contrast-light'), MARK.light);
  const mark = (k) => of(RUNNING, `body.${k}${CC}`)['--cc-working-mark'];
  assert.equal(mark('vscode-high-contrast'), MARK.dark);
  assert.equal(mark('vscode-high-contrast-light'), MARK.light);
  /* chat.css defines the page's orange outside a high contrast theme alone, which is why they are written out. */
  const sets = CHAT.filter((r) => r.decl['--cc-mark']).map((r) => r.selector);
  assert.deepEqual(sets, [`body${CC}:not(.vscode-high-contrast)`], sets.join(' | '));
});

test('the sign-in page\'s busy mark in a high contrast theme and its main sign-in button are in the page\'s orange, with white text on the button at 4.5 to 1 or more', () => {
  const hc = 'body.vscode-high-contrast .signin-root.cl-signin';
  assert.equal(of(SIGNIN, hc)['--signin-working-mark'], 'var(--cc-mark, #ff8a5b)');
  assert.equal(of(SIGNIN, 'body.vscode-high-contrast-light .signin-root.cl-signin')['--signin-working-mark'], 'var(--cc-clay, #c35422)');
  const main = of(SIGNIN, '.cl-signin .signin-method.main');
  assert.equal(main['background-color'], 'color-mix(in srgb, var(--cc-clay, #c35422) 92%, black)');
  assert.equal(main['--signin-ink-strong'], 'white');
  const ratio = contrast([255, 255, 255], toBlack('#c35422', 92));
  assert.ok(ratio >= 4.5, `white on the card: ${ratio.toFixed(2)} to 1`);
});

test('an MCP form\'s Send button is in the main button\'s colours: white text on the page\'s deeper orange, at 4.5 to 1 or more at rest and under the pointer', () => {
  const card = 'body:not([data-agent="Codex"]) .permission.cl-mcp-form-card:not(.settled) > .perm-actions > button.primary';
  assert.deepEqual(of(MCP, card), { color: 'var(--at-main-button-text)', background: 'var(--at-main-button-fill)', 'border-color': 'var(--at-main-button-fill)' });
  assert.deepEqual(of(MCP, `${card}:hover:not(:disabled)`), { background: 'var(--at-main-button-hover)', 'border-color': 'var(--at-main-button-hover)' });
  assert.equal(PAGE['--at-main-button-fill'], '#c35422');
  assert.equal(PAGE['--at-main-button-text'], '#ffffff');
  assert.equal(PAGE['--at-main-button-hover'], 'color-mix(in srgb, #c35422 88%, black)');
  for (const [what, fill] of [['at rest', hex('#c35422')], ['under the pointer', toBlack('#c35422', 88)]]) {
    const ratio = contrast(hex('#ffffff'), fill);
    assert.ok(ratio >= 4.5, `${what}: ${ratio.toFixed(2)} to 1`);
  }
  /* In a high contrast theme the main button keeps the theme's colours, which chat.css sets on the root. */
  assert.equal(of(CHAT, ':root')['--at-main-button-fill'], 'var(--vscode-button-background)');
});

test('these sheets do not write Claude\'s own orange for the page\'s parts', () => {
  for (const f of ['claude-composer-footer.css', 'claude-running-rows.css', 'claude-signin.css']) {
    const text = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(text, /#d97757|#c6613f/i, f);
  }
});
