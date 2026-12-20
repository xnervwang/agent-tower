// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The context ring under the message box of a Claude Code or OpenCode page (media/claude-composer-footer.css and
 * chat.js applyHead), drawn as the Claude Code panel's new look draws its ring: strokes of 1.75px on a circle 6/16 of a
 * mark's size across, the track the text colour at 16%, the share in use in the panel's working mark from the top, at
 * least 6 hundredths of the circle once anything is used and flat at its ends, the error red once the window is full;
 * in high contrast a 0.75px track in the contrast border. A Codex page keeps its own ring.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const css = require('./css-rules');
const { page, resolve } = require('./palette');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'claude-composer-footer.css');
const CHAT_CSS = chatText.style();
const PAGE = chatText.script();
const RULES = css.rulesOf(CSS);
const of = (selector) => css.of(RULES, selector);
const P = 'body[data-look="panel"]';
const HC = 'body.vscode-high-contrast[data-look="panel"]';

test("a Claude Code or OpenCode page's ring is a circle 6/16 of a mark across in strokes of 1.75px, its track the text colour at 16%, its share in the working mark with flat ends", () => {
  assert.deepEqual(of(`${P} #ring circle`), { r: 'calc(var(--cc-icon) * 6 / 16)', 'stroke-width': '1.75' });
  assert.deepEqual(of(`${P} #ring .track`), { stroke: 'color-mix(in srgb, var(--cc-primary) 16%, transparent)' });
  assert.deepEqual(of(`${P} #ring .fill`), { stroke: 'var(--ring-mark)', 'stroke-linecap': 'butt' });
  assert.deepEqual(of(`${P} #ring svg`), { overflow: 'visible' }, 'a larger mark is not clipped by the 16px picture');
  /* The panel's working mark: the page's edge, Claude's orange or its clay, half into the faint light that lifts a
     middling dark page, made opaque; an OpenCode page has the message box's own edge colour in its place. */
  assert.deepEqual(of(`${P} #ring`), { '--ring-mark': 'rgb(from color-mix(in srgb, var(--cc-edge, var(--at-accent)), var(--cc-lift)) r g b / 1)' });
  assert.match(CHAT_CSS, /--box-mode: var\(--cc-edge, var\(--at-accent\)\);/, "the same colour as the box's edge with the focus in it");
});

test('in high contrast the track is the contrast border 0.75px wide, and the share the page\'s mark, the orange of Agent Tower\'s icon, its deeper orange in a light theme, or the accent', () => {
  assert.deepEqual(of(`${HC} #ring .track`), { stroke: 'var(--vscode-contrastBorder)', 'stroke-width': '0.75' });
  assert.deepEqual(of(`${HC} #ring`), { '--ring-mark': 'var(--at-accent)' });
  assert.deepEqual(Object.keys(of('body.vscode-high-contrast[data-agent="Claude Code"] #ring')), ['--ring-mark']);
  assert.equal(resolve(of('body.vscode-high-contrast[data-agent="Claude Code"] #ring')['--ring-mark']), page('Claude Code', 'hc').mark);
  assert.equal(resolve(of('body.vscode-high-contrast-light[data-agent="Claude Code"] #ring')['--ring-mark']), page('Claude Code', 'hc-light').mark);
  /* Over chat.css's high contrast ring, which a Codex page keeps. */
  for (const [mine, theirs] of [[`${HC} #ring .track`, 'body.vscode-high-contrast .ring .track'], [`${P} #ring .fill`, 'body.vscode-high-contrast .ring .fill']]) {
    assert.ok(css.compare(css.specificity(mine), css.specificity(theirs)) > 0, `${mine} wins over ${theirs}`);
  }
});

test('a full window draws the share in the error red, and no other share changes colour', () => {
  assert.deepEqual(of(`${P} #ring.full .fill`), { stroke: 'var(--box-error)' });
  assert.match(PAGE, /ring\.classList\.toggle\('full', LOOK === 'panel' && pct != null && Math\.round\(pct\) >= 100\);/);
  assert.doesNotMatch(PAGE, /classList\.toggle\('high'/, 'no warning colour from 85% on');
  assert.doesNotMatch(CHAT_CSS, /\.ring\.high/);
  /* The rule for a full window comes after those that colour the share by theme, which it overrides. */
  const last = (sel) => RULES.map((r) => r.selector).lastIndexOf(sel);
  assert.ok(last(`${P} #ring.full .fill`) > last(`${P} #ring .fill`));
});

test('the share is drawn in hundredths of the circle, at least 6 of them, also before anything is used, as the panel draws a new conversation\'s ring; a Codex page keeps its dash shortened by its round caps, and none while nothing is used', () => {
  assert.match(PAGE, /const RING_LEAST = 6;/);
  assert.match(PAGE, /if \(LOOK === 'codex'\) ringFill\.setAttribute\('stroke-dasharray', `\$\{pct \? Math\.max\(0, \(pct \/ 100\) \* RING - RING_CAPS\) : 0\} \$\{RING\}`\);\n\s*else \{\n\s*ringFill\.setAttribute\('pathLength', '100'\);\n\s*ringFill\.setAttribute\('stroke-dasharray', `\$\{Math\.max\(pct \|\| 0, RING_LEAST\)\} 100`\);\n\s*\}/);
  assert.match(PAGE, /ringFill\.style\.visibility = pct \|\| LOOK === 'panel' \? '' : 'hidden';/, 'drawn on a Claude Code or OpenCode page with nothing used');
  /* The same dash worked out as the page does for a few shares, none known (a new conversation's) the first; the panel
     draws "6 100" on a new conversation's page, its ring titled "0% context used". */
  const dash = (pct) => `${Math.max(pct || 0, 6)} 100`;
  assert.deepEqual([null, 0, 1, 2, 6, 7, 50, 100].map(dash), ['6 100', '6 100', '6 100', '6 100', '6 100', '7 100', '50 100', '100 100']);
  const shown = (pct, agent) => !!(pct || agent !== 'Codex');
  assert.deepEqual([[null, 'Claude Code'], [0, 'OpenCode'], [null, 'Codex'], [0, 'Codex'], [3, 'Codex']].map(([p, a]) => shown(p, a)), [true, true, false, false, true]);
});

test('the sheet comes after chat.css and claude-look.css, whose rules and inks it uses, and nothing in it reaches a Codex page', () => {
  assert.ok(at('claude-composer-footer.css') > at('chat.css') && at('claude-composer-footer.css') > at('claude-look.css'));
  for (const r of RULES) assert.match(r.selector, /^body(\.[\w-]+)*(\[data-look="panel"\]|\[data-agent="(Claude Code|OpenCode)"\])/, r.selector);
});
