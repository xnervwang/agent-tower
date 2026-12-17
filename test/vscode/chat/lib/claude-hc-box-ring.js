// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ring round the request card's box for other words and round the question card's box for an answer of one's own
 * while the focus is in them, as the Claude Code panel's new look draws it (media/claude-look.css), for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-hc-box-ring.js), in Default High
 * Contrast and Default High Contrast Light, with Dark Modern and Light Modern alongside:
 *   rest     the focus elsewhere: in a high contrast theme each box framed by the theme's contrast border, no ring
 *   focus    the focus in the box, empty and holding words: its 1px edge in the focus colour inside a 2px ring of it
 *            1px over its edge, so that the window draws the focus colour from 1px outside the box to 1px inside it
 *            and not further in; the box keeps its place and size. In Dark Modern and Light Modern the edge and a 1px
 *            ring over it in the page's accent, nothing drawn outside the box
 * then the request is allowed and the words written in the question card's box are the answer the turn gets. An
 * OpenCode page's request card, the same card on the fake backend's first turn, has the box for other words too, its
 * words going to OpenCode as the next message (chat-panel.js DENY_MESSAGE_ENGINES), and in either high contrast theme
 * it is framed and ringed as the Claude Code card's box is. Colours are compared as the card resolves the theme's
 * variables, a channel off by one at most (by 24 for a pixel of the window); lengths within half a pixel. The theme
 * and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const pixels = require('../../lib/pixels');
const { kit } = require('./t1-menu');
const { RING } = require('../helper/stand-in-turns/claude-hc-box-ring');
const { pointerAway } = require('./pointer-away');

/* [name, theme, the class the page's body takes, high contrast] */
const THEMES = Object.freeze([
  ['hc', 'Default High Contrast', 'vscode-high-contrast', true],
  ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light', true],
  ['dark', 'Default Dark Modern', 'vscode-dark', false],
  ['light', 'Default Light Modern', 'vscode-light', false],
]);
const CARD = '.permission:not(.settled)';
const DENY = `${CARD} .perm-deny-row`;
const DENY_INPUT = `${DENY} .perm-deny`;
const ASK = '.question.cc-ask.docked:not(.settled)';
const OTHER = `${ASK} .q-field:not([hidden]) .q-other-row .q-other`;
const WORDS = 'Mango';
/* The OpenCode fake backend's first turn asks to edit a file (chat/test/ui/fake-conversation.js). */
const OPENCODE_MESSAGE = 'Hello there, please fix the failing test';

/* In the page: the box `sel` finds (the element that draws its edge), its edge, ring and place, and the colours the
   theme gives the focus, the contrast border and the page's accent as the box's card resolves them; null when no box. */
function readBox(sel) {
  const box = document.querySelector(sel);
  if (!box || !box.getClientRects().length) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = box.closest('.permission, .question') || document.body;
  const ink = (value) => { const p = document.createElement('span'); p.style.color = value; card.appendChild(p); const v = getComputedStyle(p).color; p.remove(); return rgba(v); };
  const s = getComputedStyle(box), b = box.getBoundingClientRect();
  return {
    focused: box.matches(':focus-within'), lit: box.hasAttribute('data-lit'),
    value: (box.querySelector('input') || box).value,
    edge: [s.borderTopColor, s.borderRightColor, s.borderBottomColor, s.borderLeftColor].map(rgba), edgeW: parseFloat(s.borderTopWidth), edgeStyle: s.borderTopStyle,
    ring: { style: s.outlineStyle, w: parseFloat(s.outlineWidth), color: rgba(s.outlineColor), offset: parseFloat(s.outlineOffset) },
    rect: { x: b.left, y: b.top, w: b.width, h: b.height },
    want: { focus: ink('var(--vscode-focusBorder)'), contrast: ink('var(--vscode-contrastBorder)'), accent: ink('var(--at-accent)') },
  };
}

const same = (a, b, d = 1) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= d) && (a.length < 4 || b.length < 4 || Math.abs(a[3] - b[3]) <= 0.01);
const SP = require('./screen-px');
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const sameRect = (a, b) => !!a && !!b && near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'hc-box-ring');
  if (!c) return;
  const EDITOR = common.EDITOR;
  const k = kit(t);
  let ocId = '';
  /* The page the checks below read: the Claude Code page, then the OpenCode one. */
  let fr = c.f;
  try {
    const follow = (id, kind, hc) => theme(id).then(() => until(async () => (await fr.evaluate(([k, h]) => document.body.classList.contains(k)
      && (h || !document.body.classList.contains('vscode-high-contrast')) && (k === 'vscode-high-contrast-light' || !document.body.classList.contains('vscode-high-contrast-light')), [kind, hc])) || null, 15000, 200));
    const read = (sel, want, ms = 20000) => until(async () => { const r = await fr.evaluate(readBox, sel); return r && want(r) ? r : null; }, ms, 150);
    const blur = () => fr.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
    /* The pointer onto the left margin of the page being read, away from the cards (lib/pointer-away.js). */
    const away = () => pointerAway(page, fr, until);
    /* The window's pixels about the box `sel`: one screen pixel just outside its left edge at its middle height and its
       top edge at its middle width, the first one on that edge, and the first one inside all that is drawn inward from it
       (`deep` page pixels: its edge, or its ring where that reaches further in). The screenshot has a pixel a screen
       pixel, 1 / PX of them a page pixel. */
    const edgePixels = async (sel, deep = 1) => {
      const bb = await fr.locator(sel).first().boundingBox();
      const img = pixels.decode(await page.screenshot());
      const at = (x, y) => { const i = (Math.floor(y / PX) * img.width + Math.floor(x / PX)) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
      const midX = bb.x + bb.width / 2, midY = bb.y + bb.height / 2, half = PX / 2, in2 = deep + half;
      if (PX <= 1) return { outside: [at(bb.x - half, midY), at(midX, bb.y - half)], on: [at(bb.x + half, midY), at(midX, bb.y + half)], inside: [at(bb.x + in2, midY), at(midX, bb.y + in2)] };
      /* A zoomed-out window lays the edge on the screen pixel nearest the box's side, which can be the one after the
         pixel the side falls in: there the edge is the first screen pixel from one before the side to one after it that
         is not the ground just outside, the pixel before it outside and the one past all drawn inward from it inside. */
      const step = (x, y, dx, dy) => [x + dx * PX, y + dy * PX];
      const side = (x, y, dx, dy) => {
        const ground = at(...step(x, y, -2 * dx, -2 * dy));
        let p = [x + dx * half, y + dy * half];
        for (let i = -1; i <= 1; i++) { const q = step(p[0], p[1], i * dx, i * dy); if (!same(at(...q), ground, 24)) { p = q; break; } }
        return { outside: at(...step(p[0], p[1], -dx, -dy)), on: at(...p), inside: at(p[0] + dx * deep, p[1] + dy * deep) };
      };
      const l = side(bb.x, midY, 1, 0), t2 = side(midX, bb.y, 0, 1);
      return { outside: [l.outside, t2.outside], on: [l.on, t2.on], inside: [l.inside, t2.inside] };
    };
    /* Checks the box `sel` at rest and with the focus in it, `what` naming it, `focus()` putting the focus in it,
       `fill(words)` writing in it; `look` a screenshot to take with words in it. */
    const box = async (name, hc, what, sel, focus, fill, look) => {
      await fill('');
      await blur();
      await away();
      const rest = await read(sel, (r) => !r.focused && !r.lit);
      if (!check(!!rest, `${name}: ${what} with the focus elsewhere`, rest)) return;
      if (hc) {
        check(rest.edge.every((e) => same(e, rest.want.contrast)) && SP.isEdge(rest.edgeW, 1, PX) && (rest.ring.style === 'none' || rest.ring.w === 0),
          `${name}: with the focus elsewhere, ${what} is framed by the contrast border, no ring`, { edge: rest.edge, ring: rest.ring, want: rest.want.contrast });
      }
      await focus();
      await away();
      const lit = await read(sel, (r) => r.focused);
      if (!check(!!lit, `${name}: a click puts the focus in ${what}`, lit)) return;
      const colour = hc ? lit.want.focus : lit.want.accent;
      const ringed = (x) => x.edge.every((e) => same(e, colour)) && SP.isEdge(x.edgeW, 1, PX) && x.edgeStyle === 'solid'
        && x.ring.style === 'solid' && SP.isEdge(x.ring.w, hc ? 2 : 1, PX) && same(x.ring.color, colour) && near(x.ring.offset, -SP.edge(1, PX));
      check(ringed(lit), `${name}: with the focus in ${what}, its edge in the ${hc ? 'focus colour' : "page's accent"} inside a ${hc ? 2 : 1}px ring of it 1px over the edge`,
        { edge: lit.edge, edgeW: lit.edgeW, ring: lit.ring, want: colour });
      check(sameRect(lit.rect, rest.rect), `${name}: ${what} keeps its place and size with the focus`, { focus: lit.rect, rest: rest.rect });
      const px = await edgePixels(sel, Math.max(lit.edgeW, -lit.ring.offset));
      const ink = colour.slice(0, 3);
      const drawn = (p) => same(p, ink, 24);
      /* The ring reaches out past the box where it is wider than it is pulled in: a 2px ring 1px in, in high contrast.
         A zoomed-out window draws both in whole screen pixels, and there the 2px ring of one screen pixel pulled in by one
         stays on the edge. */
      const out = lit.ring.w + lit.ring.offset > 0.01;
      check(px.on.every(drawn) && px.inside.every((p) => !drawn(p)) && (out ? px.outside.every(drawn) : px.outside.every((p) => !drawn(p))),
        `${name}: the window draws the ${hc ? 'focus colour from 1px outside' : "accent on the edge of"} ${what}${hc ? ' to 1px inside it' : ', not outside it'}, and not further in`, { px, ink });
      await fill(WORDS);
      await away();
      const words = await read(sel, (r) => r.focused && r.value === WORDS);
      if (check(!!words, `${name}: the words go into ${what}`, words && { focused: words.focused, value: words.value })) {
        check(ringed(words), `${name}: holding words, ${what} keeps that edge and ring`, { edge: words.edge, ring: words.ring, want: colour });
        if (look) await look();
      }
      await fill('');
    };

    await pointerAway(page, c.f, until);
    await c.send('[turn:claude-hc-box-ring] Read the problems.');
    const asked = await read(DENY, () => true, 30000);
    if (!check(!!asked, `the turn asks to call ${RING.tool}, its card with the box for other words`, asked || await c.f.evaluate(() => document.body.innerText.slice(-400)))) return;
    const denyBox = c.f.locator(DENY_INPUT).first();
    for (const [name, id, kind, hc] of THEMES) {
      if (!check(!!(await follow(id, kind, hc)), `the page follows ${id}`, await c.f.evaluate(() => document.body.className))) continue;
      const look = name === 'hc' ? () => shot('claude-hc-box-ring-01-deny-high-contrast', { features: ['claude-hc-box-ring'], part: EDITOR,
        expect: `A Claude Code chat tab in Default High Contrast on a black page, its request card for getDiagnostics: the answers "1 Yes", "2 Yes, allow ..." and "3 No" each framed by a thin light blue line, and under them the box for other words holding "${WORDS}" framed by an orange ring as thick as two of those lines, the box's own edge orange too. Not: a light blue line inside the orange ring, or a ring no thicker than the answers' frames.` })
        : name === 'hcl' ? () => shot('claude-hc-box-ring-02-deny-high-contrast-light', { features: ['claude-hc-box-ring'], part: EDITOR,
          expect: `The same card in Default High Contrast Light on a white page: the answers framed by a thin dark blue line, the box for other words holding "${WORDS}" framed by a brighter blue ring as thick as two of those lines. Not: a dark blue line inside the bright blue ring, or a ring no thicker than the answers' frames.` }) : null;
      await box(name, hc, 'the box for other words', DENY, () => denyBox.click(), (w) => c.f.fill(DENY_INPUT, w), look);
    }

    /* Allowed, the turn asks its question; Other picked opens its box. */
    await blur();
    await c.f.locator(`${CARD} .perm-actions > button[data-decision="allowOnce"]`).first().click();
    const question = await until(async () => (await c.f.evaluate((s) => !!document.querySelector(s), ASK)) || null, 30000, 200);
    if (!check(!!question, `the request allowed, the turn asks ${RING.questions[0].question}`, await c.f.evaluate(() => document.body.innerText.slice(-400)))) return;
    await c.f.locator(`${ASK} .q-field:not([hidden]) label.q-other-row`).first().click();
    const opened = await read(OTHER, (r) => r.focused);
    if (!check(!!opened, 'picking Other opens its box with the focus in it', opened)) return;
    const otherBox = c.f.locator(OTHER).first();
    for (const [name, id, kind, hc] of THEMES) {
      if (!check(!!(await follow(id, kind, hc)), `the page follows ${id}`, await c.f.evaluate(() => document.body.className))) continue;
      const look = name === 'hcl' ? () => shot('claude-hc-box-ring-03-other-high-contrast-light', { features: ['claude-hc-box-ring'], part: EDITOR,
        expect: `A Claude Code chat tab in Default High Contrast Light, the question card asking "Which fruit?" with "Apple", "Banana" and "Other", Other picked and "${WORDS}" written in its box, which is framed by a bright blue ring two lines thick; Other's row not filled and not framed by a dashed line. Not: a thin dark blue edge round the box, or no ring.` }) : null;
      await box(name, hc, "Other's box", OTHER, () => otherBox.click(), (w) => c.f.fill(OTHER, w), look);
    }

    /* The words written in Other's box are the answer the turn gets. */
    await follow('Default Dark Modern', 'vscode-dark', false);
    await c.f.fill(OTHER, WORDS);
    await read(OTHER, (r) => r.value === WORDS);
    await c.f.locator(`${ASK} .perm-actions button.q-submit`).first().click();
    const ended = await c.ended(`${RING.done} ${WORDS}`);
    check(!!ended, `submitting sends "${WORDS}" as the answer and the turn ends`, ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the boxes ringed with the focus');

    /* An OpenCode page's request card is the same card with the box for other words, its words sent to OpenCode as the
       next message (chat-panel.js DENY_MESSAGE_ENGINES): the same frame at rest and ring with the focus in it, in
       either high contrast theme. */
    const known = ((await k.tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");');
    ocId = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    const oc = ocId ? await until(() => k.pageOf(ocId), 30000) : null;
    if (!check(!!oc && (await oc.evaluate(() => document.body.dataset.agent)) === 'OpenCode', 'New OpenCode Conversation opens an OpenCode chat page in a tab of its own', ocId)) return;
    fr = oc;
    await oc.fill('#input', OPENCODE_MESSAGE);
    await oc.press('#input', 'Enter');
    const answers = `${CARD} .perm-actions > button[data-decision]`;
    const ocAsked = await until(async () => (await oc.evaluate((sel) => document.querySelectorAll(sel).length, answers)) >= 3 || null, 30000, 200);
    if (!check(!!ocAsked, 'the OpenCode turn stops at its request to edit a file, with its three answers', await oc.evaluate(() => document.body.innerText.slice(-400)))) return;
    const ocBox = oc.locator(DENY_INPUT).first();
    for (const [name, id, kind, hc] of THEMES.filter((x) => x[3])) {
      if (!check(!!(await follow(id, kind, hc)), `the OpenCode page follows ${id}`, await oc.evaluate(() => document.body.className))) continue;
      const look = name === 'hc' ? () => shot('claude-hc-box-ring-04-opencode-high-contrast', { features: ['claude-hc-box-ring'], part: EDITOR,
        expect: `An OpenCode chat tab in Default High Contrast on a black page, its request card to edit sum.js with the answers "1 Allow once", "2 Allow in this project" and "3 Deny", each framed by a thin light blue line, and under them a fourth row whose box holds "${WORDS}", framed by an orange ring as thick as two of those lines, the box's own edge orange too. Not: a light blue line inside the orange ring, or no box under Deny.` }) : null;
      await box(`OpenCode ${name}`, hc, 'the box for other words', DENY, () => ocBox.click(), (w) => oc.fill(DENY_INPUT, w), look);
    }
    await fr.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
    await follow('Default Dark Modern', 'vscode-dark', false);
    await oc.locator(answers).first().click();
    const ocDone = await until(async () => (await oc.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!ocDone, 'the OpenCode turn ends once the edit is allowed', await oc.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (ocId) await k.close(ocId);
    await c.close();
  }
}

module.exports = { run, readBox };
