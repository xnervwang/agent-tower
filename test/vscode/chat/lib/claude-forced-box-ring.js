// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ring round the request card's box for other words and round Other's box on a question card while the focus is in
 * them, with the system's colours forced, on a Claude Code page, for test/vscode/chat/run.js, on the stand-in claude
 * program (lib/t3-replies-common.js, helper/stand-in-turns/claude-hc-box-ring.js), as the Claude Code panel's new look
 * rings them then (chat/media/claude-look.css): 2px of the selection colour, 1px over the box's edge, both in whole screen
 * pixels in a zoomed-out window (lib/screen-px.js). With the focus elsewhere neither has that ring. The forced colours are put back as they were, the request allowed, the question
 * answered and the turn ended.
 */
const common = require('./t3-replies-common');
const { RING } = require('../helper/stand-in-turns/claude-hc-box-ring');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');
const FM = require('./forced-marks');
const FS = require('./forced-sweep');

const CARD = '.permission:not(.settled)';
const DENY = `${CARD} .perm-deny-row`;
const DENY_INPUT = `${DENY} .perm-deny`;
const ASK = '.question.cc-ask.docked:not(.settled)';
const OTHER = `${ASK} .q-field:not([hidden]) .q-other-row .q-other`;
const WORDS = 'Kiwi';

/* In the page: whether colours are forced, the outline of the box `sel` finds and whether the focus is in it, and the
   selection colour as the page resolves it; null when no box. */
function readRing(sel) {
  const box = document.querySelector(sel);
  if (!box || !box.getClientRects().length) return null;
  const p = document.createElement('span');
  p.style.color = 'Highlight';
  document.body.append(p);
  const highlight = getComputedStyle(p).color;
  p.remove();
  const s = getComputedStyle(box);
  return { forced: matchMedia('(forced-colors: active)').matches, focused: box.matches(':focus-within'),
    ring: { style: s.outlineStyle, width: parseFloat(s.outlineWidth), colour: s.outlineColor, offset: parseFloat(s.outlineOffset) }, edge: s.borderTopColor, highlight };
}

/* t: { page, check, shot, until } */
async function run(t) {
  const { page, check, shot, until } = t;
  const PX = await SP.screenPx(page);
  const c = await common.open(t, 'forced-box-ring');
  if (!c) return;
  const read = (sel, want, ms = 20000) => until(async () => { const r = await c.f.evaluate(readRing, sel); return r && want(r) ? r : null; }, ms, 150);
  const blur = () => c.f.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5;
  const ringed = (r) => !!r && r.ring.style === 'solid' && SP.isEdge(r.ring.width, 2, PX) && r.ring.colour === r.highlight && near(r.ring.offset, -SP.edge(1, PX));
  try {
    await pointerAway(page, c.f, until);
    await c.send('[turn:claude-hc-box-ring] Read the problems.');
    const asked = await read(DENY, () => true, 30000);
    if (!check(!!asked, `the turn asks to call ${RING.tool}, its card with the box for other words`, asked || await c.f.evaluate(() => document.body.innerText.slice(-400)))) return;
    await page.emulateMedia({ forcedColors: 'active' });
    const forced = await read(DENY, (r) => r.forced, 10000);
    if (!check(!!forced, 'the page draws with the system\'s colours forced', forced)) return;

    await blur();
    const rest = await read(DENY, (r) => r.forced && !r.focused);
    check(!!rest && !ringed(rest), 'forced colours: the box for other words with the focus elsewhere has no such ring', rest);
    await c.f.locator(DENY_INPUT).first().click();
    const lit = await read(DENY, (r) => r.forced && r.focused);
    check(ringed(lit), 'forced colours: with the focus in the box for other words, a 2px ring of the selection colour 1px over its edge', lit);
    check(!!lit && !!rest && lit.edge === rest.edge && lit.edge !== lit.highlight, 'forced colours: its edge stays as it was without the focus, not the selection colour', { lit: lit && lit.edge, rest: rest && rest.edge });
    /* While the turn waits on the card, the message box shows its + and / and the stop button. */
    const marks = await c.f.evaluate(FM.read).catch(() => null);
    check(!!marks && marks.forced && !FM.off(marks, ['plus', 'slash', 'stop']).length,
      "forced colours: the message box's + and / and the stop button's square are drawn in the button text colour, not in the page's ground",
      marks && { off: FM.off(marks, ['plus', 'slash', 'stop']), ...marks });
    await FS.sweep({ page, check }, c.f, 'a request card waiting, its box for other words focused');
    await shot('claude-forced-box-ring-01-deny', { features: ['claude-forced-box-ring'], part: common.EDITOR,
      expect: 'A Claude Code conversation drawn in the system\'s forced colours. A request card for the editor\'s diagnostics tool; its row "Tell Claude what to do instead" has the focus and is framed by a ring twice as thick as a hairline in the selection colour. Under the message box the + and / buttons and, at the right end, the stop button\'s square are drawn in the text colour. Not: a hairline ring, no ring, or a gap where the +, the / or the stop button should be.' });
    await page.emulateMedia({ forcedColors: 'none' });
    await blur();

    await c.f.locator(`${CARD} .perm-actions > button[data-decision="allowOnce"]`).first().click();
    const question = await until(async () => (await c.f.evaluate((s) => !!document.querySelector(s), ASK)) || null, 30000, 200);
    if (!check(!!question, `the request allowed, the turn asks ${RING.questions[0].question}`, await c.f.evaluate(() => document.body.innerText.slice(-400)))) return;
    await c.f.locator(`${ASK} .q-field:not([hidden]) label.q-other-row`).first().click();
    await page.emulateMedia({ forcedColors: 'active' });
    await blur();
    const other = await read(OTHER, (r) => r.forced && !r.focused);
    check(!!other && !ringed(other), 'forced colours: Other\'s box with the focus elsewhere has no such ring', other);
    await c.f.locator(OTHER).first().click();
    const otherLit = await read(OTHER, (r) => r.forced && r.focused);
    check(ringed(otherLit), 'forced colours: with the focus in Other\'s box, a 2px ring of the selection colour 1px over its edge', otherLit);
    check(!!otherLit && !!rest && otherLit.edge === rest.edge && otherLit.edge !== otherLit.highlight,
      'forced colours: with the focus in it, Other\'s edge is the other box\'s, not the selection colour', { lit: otherLit && otherLit.edge, deny: rest && rest.edge, highlight: otherLit && otherLit.highlight });
    /* The card's buttons and marks: the picked option's round button keeps its dot, the main button its edge. */
    await FS.sweep({ page, check }, c.f, 'a question card, Other picked and its box focused');
    const submit = await c.f.evaluate((sel) => {
      const b = document.querySelector(sel);
      if (!b || !b.getClientRects().length) return null;
      const s = getComputedStyle(b);
      const edge = ['Top', 'Right', 'Bottom', 'Left'].every((k) => s[`border${k}Style`] !== 'none' && parseFloat(s[`border${k}Width`]) >= 1);
      const ring = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1;
      return { edge, ring, border: s.borderTopColor, outline: s.outlineColor, outlineStyle: s.outlineStyle, disabled: b.disabled, text: b.textContent.trim().slice(0, 30) };
    }, `${ASK} .perm-actions button.q-submit`).catch(() => null);
    check(!!submit && (submit.edge || submit.ring), "forced colours: the question's main button is framed, as a button is, its words not loose on the card", submit);
    await shot('claude-forced-box-ring-02-other', { features: ['claude-forced-box-ring'], part: common.EDITOR,
      expect: 'A Claude Code conversation drawn in the system\'s forced colours. A question card "Which fruit?" with Other picked; Other\'s box has the focus and is framed by a ring twice as thick as a hairline in the selection colour. Not: a hairline ring, or no ring.' });
    await page.emulateMedia({ forcedColors: 'none' });
    await c.f.fill(OTHER, WORDS);
    await c.f.locator(`${ASK} .perm-actions button.q-submit`).first().click();
    const ended = await c.ended(`${RING.done} ${WORDS}`);
    check(!!ended, `the question answered with ${WORDS}, the turn ends`, ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the cards');
  } finally {
    await page.emulateMedia({ forcedColors: 'none' }).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRing };
