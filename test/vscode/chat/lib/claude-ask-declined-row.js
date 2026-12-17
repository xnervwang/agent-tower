// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code question cancelled from its card's close button, as the Claude Code panel's new look draws its row in
 * the log (media/chat.js marks it `q-declined`, media/claude-row-look.css), for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-ask-count.js). The turn stops there, "Interrupted" under the row and no
 * reply after it, as on the panel. While the card waits its question is wrapped pretty (no last line of one word alone)
 * and its answers stand 7px under it; in Default High Contrast and Default High Contrast Light 8px, and the header
 * shown keeps its 2px underline in its own ink with a 1px line inside it. Then in Dark Modern, Light Modern and Default
 * High Contrast:
 *   pill   "Declined" at the right of the title's line, on it, as a pill: the reading ink on 17% of itself (the strong
 *          ink on 15% in a light theme), round ends; in high contrast no fill, the contrast border round it
 *   dot    a ring in the quiet ink with nothing inside it, not the red of a failure
 *   box    framed 1px in the edge of a call's box and filled with its fill (no fill in high contrast), 8px by 10px inside
 *          that edge, holding only the two questions; no "Dismissed" line under the title, no Show all options
 *   size   the pill at 12/13 of the chat's text; the row's name and the questions in a weight of 500; the arrow after the
 *          pill pointing right while the box shows; nothing over the first question or under the last but the box's
 *          padding, and 8px between the two
 *   open   in Dark Modern, pressing the pill opens the row: its arrow points down and the box shows each question with
 *          all its answers; pressed again, the box holds only the questions and the arrow points right again
 * Colours are those the theme's variables come to in the page, within one of each channel; lengths within half a
 * pixel, or a screen pixel in a zoomed-out window, where the edges are whole screen pixels (lib/screen-px.js). The
 * theme and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { ASK } = require('../helper/stand-in-turns/claude-ask-count');
const { pointerAway } = require('./pointer-away');

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the page: the declined question's row, and what the theme's variables it is drawn with come to. */
function readRow() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const row = document.querySelector('.question.cc-ask.settled');
  if (!row) return null;
  const probe = (css, prop) => { const p = document.createElement('div'); p.style.cssText = css; document.body.append(p); const v = getComputedStyle(p)[prop]; p.remove(); return rgba(v); };
  const light = document.body.classList.contains('vscode-light');
  const hc = document.body.classList.contains('vscode-high-contrast');
  const title = row.querySelector('.perm-title');
  const state = row.querySelector('.q-state');
  const pill = state && state.firstElementChild;
  const result = row.querySelector('.perm-result');
  const box = row.querySelector('.q-box');
  const all = row.querySelector('.q-show-all');
  const dot = getComputedStyle(row, '::before');
  const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
  const t = title.getBoundingClientRect();
  const p = pill ? pill.getBoundingClientRect() : null;
  const b = box ? box.getBoundingClientRect() : null;
  const bs = box ? getComputedStyle(box) : null;
  const ps = pill ? getComputedStyle(pill) : null;
  const legendEls = box ? [...box.querySelectorAll('legend')].filter(shown) : [];
  const legends = legendEls.map((l) => l.textContent);
  const chev = state && state.querySelector('.chev');
  const label = title.querySelector('.perm-label');
  const lr = legendEls.map((l) => l.getBoundingClientRect());
  const sizeProbe = (() => { const q = document.createElement('div'); q.style.cssText = 'font-size: calc(var(--vscode-chat-font-size, 13px) * 12 / 13)'; document.body.append(q); const v = parseFloat(getComputedStyle(q).fontSize); q.remove(); return v; })();
  const options = box ? [...box.querySelectorAll('.q-option')].filter(shown).length : 0;
  return {
    cls: row.className, light, hc,
    pill: p ? { text: pill.textContent, left: p.left, right: p.right, top: p.top, bottom: p.bottom, bg: rgba(ps.backgroundColor), color: rgba(ps.color),
      radius: parseFloat(ps.borderTopLeftRadius), height: p.height, outline: ps.outlineStyle, outlineColor: rgba(ps.outlineColor), weight: ps.fontWeight } : null,
    title: { top: t.top, bottom: t.bottom, right: t.right },
    result: shown(result) ? result.textContent : null,
    showAll: shown(all),
    dot: { border: parseFloat(dot.borderTopWidth), borderColor: rgba(dot.borderTopColor), bg: rgba(dot.backgroundColor) },
    box: b ? { border: parseFloat(bs.borderTopWidth), borderColor: rgba(bs.borderTopColor), bg: rgba(bs.backgroundColor),
      pad: [parseFloat(bs.paddingTop), parseFloat(bs.paddingRight), parseFloat(bs.paddingBottom), parseFloat(bs.paddingLeft)], radius: parseFloat(bs.borderTopLeftRadius) } : null,
    legends, options,
    size: {
      pill: ps ? parseFloat(ps.fontSize) : null, want: sizeProbe,
      arrow: chev ? getComputedStyle(chev, '::before').content : null,
      label: label ? getComputedStyle(label).fontWeight : null,
      legend: legendEls.map((l) => getComputedStyle(l).fontWeight),
      over: b && lr.length ? lr[0].top - b.top - parseFloat(bs.borderTopWidth) - parseFloat(bs.paddingTop) : null,
      under: b && lr.length ? b.bottom - parseFloat(bs.borderBottomWidth) - parseFloat(bs.paddingBottom) - lr[lr.length - 1].bottom : null,
      between: lr.length > 1 ? lr[1].top - lr[0].bottom : null,
    },
    want: {
      pillBg: hc ? [0, 0, 0, 0] : probe(`background: color-mix(in srgb, var(${light ? '--cc-ink-strong' : '--cc-ink-read'}) ${light ? 15 : 17}%, transparent)`, 'backgroundColor'),
      pillInk: probe(`color: var(${light ? '--cc-ink-strong' : '--cc-ink-read'})`, 'color'),
      contrast: probe('color: var(--vscode-contrastBorder)', 'color'),
      quiet: probe('color: var(--cc-quiet, var(--at-ink-quiet))', 'color'),
      edge: probe('color: var(--cc-well-border)', 'color'),
      well: hc ? [0, 0, 0, 0] : probe('background: var(--cc-well)', 'backgroundColor'),
    },
  };
}

const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const clear = (a) => !!a && a[3] === 0;
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  PX = await SP.screenPx(t.page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'ask-declined-row');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    await theme('Default Dark Modern');
    await c.send('[turn:claude-ask-count] Ask two questions.');
    const waiting = await until(async () => (await c.f.evaluate(() => !!document.querySelector('.question.cc-ask.docked:not(.settled) .q-card-close'))) || null, 30000, 150);
    if (!check(!!waiting, 'the turn asks two questions on the card over the message box', waiting)) return;
    /* While it waits, in Dark Modern its question is wrapped pretty, as are the answers' descriptions, and the answers
       stand 7px under it. */
    const wrap = await c.f.evaluate(() => {
      const lg = document.querySelector('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) legend');
      const hint = document.querySelector('.question.cc-ask.docked:not(.settled) .q-option .q-hint');
      const style = (e) => e ? getComputedStyle(e).textWrapStyle || getComputedStyle(e).textWrap : null;
      return { legend: style(lg), hint: hint ? style(hint) : 'none here', gap: lg ? parseFloat(getComputedStyle(lg).marginBottom) : null };
    });
    check(!!wrap && /pretty/.test(wrap.legend) && (wrap.hint === 'none here' || /pretty/.test(wrap.hint)) && near(wrap.gap, 7),
      'Dark Modern: the question and the answers\' descriptions are wrapped pretty, the answers 7px under the question', wrap);
    /* In a dark and a light high contrast theme the header shown keeps its 2px underline with a 1px line inside it. */
    for (const [id, kind] of [['Default High Contrast', 'vscode-high-contrast'], ['Default High Contrast Light', 'vscode-high-contrast-light']]) {
      await theme(id);
      const tab = await until(async () => c.f.evaluate((k) => {
        if (!document.body.classList.contains(k)) return null;
        const cv = document.createElement('canvas');
        cv.width = cv.height = 1;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        const rgba = (v) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = v; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
        const t = document.querySelector('.question.cc-ask.docked:not(.settled) .q-tab.active');
        if (!t) return null;
        const s = getComputedStyle(t);
        const m = /^(rgba?\([^)]*\))\s+0px\s+-1px\s+0px\s+0px\s+inset$/.exec(s.boxShadow) || /^inset\s+0px\s+-1px\s+0px\s+0px\s+(rgba?\([^)]*\))$/.exec(s.boxShadow);
        const lg = document.querySelector('.question.cc-ask.docked:not(.settled) .q-field:not([hidden]) legend');
        return { width: parseFloat(s.borderBottomWidth), style: s.borderBottomStyle, line: rgba(s.borderBottomColor), ink: rgba(s.color), shadow: s.boxShadow, inset: m ? rgba(m[1]) : null,
          height: t.getBoundingClientRect().height, legendGap: lg ? parseFloat(getComputedStyle(lg).marginBottom) : null };
      }, kind), 15000, 200);
      check(!!tab && SP.isEdge(tab.width, 2, PX) && tab.style === 'solid' && same(tab.line, tab.ink) && !!tab.inset && same(tab.inset, tab.ink),
        `${id}: the header shown keeps its 2px underline in its own ink, with a 1px line of that ink inside it`, tab);
      check(!!tab && near(tab.legendGap, 8), `${id}: the answers stand 8px under the question`, tab);
    }
    await theme('Default Dark Modern');
    await until(async () => (await c.f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    await c.f.locator('.question.cc-ask.docked:not(.settled) .q-card-close').first().click();
    /* The turn stops there, as on the Claude Code panel: "Interrupted" under the declined row, no reply after it. */
    const stopped = await until(async () => c.f.evaluate(() => {
      const row = document.querySelector('.question.cc-ask.settled');
      const cut = document.querySelector('.interrupted-row');
      const busy = !!document.querySelector('.question.cc-ask.docked:not(.settled)') || !!document.querySelector('.tl.state-running');
      if (!row || !cut || busy) return null;
      return { after: !!(row.compareDocumentPosition(cut) & Node.DOCUMENT_POSITION_FOLLOWING), words: cut.textContent.trim(), log: document.body.innerText.slice(-600) };
    }), 30000, 200);
    check(!!stopped && stopped.after && stopped.words === 'Interrupted', 'the close button stops the turn: "Interrupted" under the declined row', stopped);
    check(!!stopped && !stopped.log.includes(ASK.refused), 'and the model does not go on to reply', stopped && stopped.log);
    const ended = await c.ended('Interrupted', 10000).catch(() => null);

    for (const [name, id, kind] of THEMES) {
      await theme(id);
      const r = await until(async () => {
        const x = await c.f.evaluate(readRow);
        return x && x.cls.includes(kind === 'vscode-high-contrast' ? 'q-declined' : 'q-declined') && (await c.f.evaluate((k) => document.body.classList.contains(k), kind)) ? x : null;
      }, 15000, 200);
      if (!check(!!r, `${name}: the cancelled questions leave a declined row in the log`, r)) continue;
      await pointerAway(t.page, c.f, until);
      const p = r.pill;
      check(!!p && p.text === 'Declined' && p.weight === '500' && p.radius >= p.height / 2 - 0.5 && p.top >= r.title.top - 0.5 && p.bottom <= r.title.bottom + 0.5 && near(p.right, r.title.right, 20),
        `${name}: "Declined" at the right end of the title's line, a pill of round ends (corners at least half its height) in a weight of 500`, { pill: p, title: r.title });
      if (r.hc) check(!!p && clear(p.bg) && p.outline === 'solid' && same(p.outlineColor, r.want.contrast), `${name}: the pill has no fill and the contrast border round it`, { pill: p, want: r.want.contrast });
      else check(!!p && same(p.bg, r.want.pillBg) && same(p.color, r.want.pillInk), `${name}: the pill is the ${r.light ? 'strong ink on 15%' : 'reading ink on 17%'} of itself`, { pill: p, want: r.want });
      check(r.result === null && !r.showAll, `${name}: no "Dismissed" line under the title and no Show all options`, { result: r.result, showAll: r.showAll });
      /* 1.5px as the sheet sets it, which the page draws on whole device pixels: 1px at a zoom of 1. */
      check(r.dot.border >= 1 - 0.05 && r.dot.border <= 1.5 + 0.05 && same(r.dot.borderColor, r.want.quiet) && clear(r.dot.bg), `${name}: its dot is a ring in the quiet ink, empty inside`, { dot: r.dot, want: r.want.quiet });
      check(!!r.box && SP.isEdge(r.box.border, 1, PX) && same(r.box.borderColor, r.want.edge) && (r.hc ? clear(r.box.bg) : same(r.box.bg, r.want.well)),
        `${name}: its box is framed 1px in a call's box edge and ${r.hc ? 'not filled' : 'filled with its fill'}`, { box: r.box, want: r.want });
      check(!!r.box && near(r.box.pad[0], 8) && near(r.box.pad[1], 10) && near(r.box.pad[2], 8) && near(r.box.pad[3], 10) && near(r.box.radius, 8),
        `${name}: 8px by 10px inside the box's edge, its corners 8px`, r.box);
      check(r.legends.length === 2 && r.legends[0] === ASK.questions[0].question && r.legends[1] === ASK.questions[1].question && r.options === 0,
        `${name}: the box holds only the two questions, none of their answers`, { legends: r.legends, options: r.options });
      const z = r.size;
      check(near(z.pill, z.want, 0.05) && z.label === '500' && z.legend.length === 2 && z.legend.every((w) => w === '500'),
        `${name}: the pill at 12/13 of the chat's text, the row's name and the questions in a weight of 500`, z);
      check(z.arrow === '"' + String.fromCharCode(0xeab6) + '"', `${name}: the arrow after the pill points right while the box shows`, z.arrow);
      check(near(z.over, 0) && near(z.under, 0) && near(z.between, 8),
        `${name}: nothing over the first question or under the last but the box's padding, 8px between the two`, z);
      const what = { dark: 'Dark Modern', light: 'Light Modern', hc: 'Default High Contrast' }[name];
      const look = { features: ['claude-ask-declined-row'], part: EDITOR,
        expect: `A Claude Code tab in ${what}. In the log, the row "2 questions" with "Declined" at the right end of the same line in a small rounded pill${name === 'hc' ? ' drawn as an outline' : ' on a faint fill'}, and an arrow after it pointing right; the row's dot at its left is an empty grey ring. Under the title a framed box with a faint ${name === 'hc' ? 'outline only' : 'fill'} holding just "Which drink?" and "Which colour?" on two lines in a medium weight, the box no taller than those two lines and its padding. Under it a line "Interrupted", and no reply after it. Not: a reply "No answers.", an orange-red "Dismissed" line under the title, an orange-red dot, a "Show all options" link, or the answers Tea, Coffee, Red, Blue in the box.` };
      if (name === 'dark') {
        await shot('claude-ask-declined-row-01-dark', look);
        const opened = (want) => async () => {
          const x = await c.f.evaluate(() => {
            const row = document.querySelector('.question.cc-ask.settled.q-declined');
            const box = row && row.querySelector('.q-box');
            const chev = row && row.querySelector('.q-state .chev');
            const btn = row && row.querySelector('.q-state');
            const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
            return row && { shut: row.classList.contains('q-shut'), box: shown(box), arrow: chev ? getComputedStyle(chev, '::before').content : null,
              expanded: btn && btn.getAttribute('aria-expanded'), tip: btn && btn.getAttribute('title'), name: btn && btn.getAttribute('aria-label'),
              options: box ? [...box.querySelectorAll('.q-option')].filter(shown).map((o) => o.textContent.trim()) : [] };
          });
          return x && x.shut === want ? x : null;
        };
        const shut = await until(opened(false), 10000, 100);
        check(!!shut && shut.expanded === 'false' && shut.tip === null && shut.name === 'Declined \u00b7 2 questions',
          'dark: folded, its button says it is not expanded, has no tooltip and is named "Declined · 2 questions", as the panel\'s', shut);
        await c.f.locator('.question.cc-ask.settled.q-declined .q-state').first().click();
        const o = await until(opened(true), 10000, 100);
        check(!!o && o.expanded === 'true', 'dark: opened, its button says it is expanded', o);
        check(!!o && o.box && o.arrow === '"' + String.fromCharCode(0xeab4) + '"' && o.options.length === 4,
          'dark: pressed, the row opens: its arrow points down and the box shows the two questions with all four answers', o);
        await c.f.locator('.question.cc-ask.settled.q-declined .q-state').first().click();
        const back = await until(opened(false), 10000, 100);
        check(!!back && back.box && back.arrow === '"' + String.fromCharCode(0xeab6) + '"' && back.options.length === 0 && back.expanded === 'false',
          'dark: pressed again, the box holds only the questions, the arrow points right and its button is not expanded', back);
        await pointerAway(t.page, c.f, until);
      }
      else if (name === 'light') await shot('claude-ask-declined-row-02-light', look);
      else await shot('claude-ask-declined-row-03-hc', look);
    }
    if (ended) common.drewCleanly(check, ended, 'the declined question');
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRow };
