// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words a call's count has before its numbers on a Claude Code page, as the Claude Code panel's new look writes
 * them, for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-count-lead.js; chat/media/claude-count-lead.js and .css, src/engines/claude/
 * edit-patch.js, src/ui/view-model.js lineOps):
 * - a Write over a .env file that was there counts "3 lines · +1 −2" and its row shows the three lines written,
 *   numbered 1 to 3, as a whole file, with none of the file's earlier lines; the same Write over settings.txt counts
 *   "+1 −2" with no words before it and shows its lines changed;
 * - an Edit that reverses 700 lines, too many to compare in full, counts "Up to +700 −700" on its request card and on
 *   its row once allowed, its lines read out with "up to".
 * The words before the numbers are in the colour --cc-quiet resolves to there and at 12/13 of the chat's text, the
 * numbers in those of --cc-added-text and --cc-removed-text; colours are compared as the theme resolves them, each
 * channel within 1, sizes within 0.5px. In a dark and a light theme. The theme and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-count-lead] Write the settings and reverse big.txt.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const MINUS = '−';

/* The row whose summary names `name`: its count's text and the code points of it; the words before the numbers
   (.n-lead): their text, colour [r, g, b], size and figures; the numbers' texts and colours; what --cc-quiet,
   --cc-added-text and --cc-removed-text resolve to there and 12/13 of the chat's text; the lines drawn under it,
   whether as a whole file, the columns of its numbers, each line's kind, number and text, and the name of their box.
   Null when no such row shows. */
function readRow(name) {
  const cv = document.createElement('canvas');
  cv.width = 1;
  cv.height = 1;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const row = [...document.querySelectorAll('#log .tool')].find((r) => ((r.querySelector('.tool-summary') || {}).textContent || '').includes(name));
  const state = row && row.querySelector('.tool-state');
  if (!state) return null;
  const probe = (css) => { const s = document.createElement('span'); s.style.cssText = css; state.append(s); const c = getComputedStyle(s).color; s.remove(); return rgb(c); };
  const lead = state.querySelector('.n-lead');
  const add = state.querySelector('.n-add');
  const del = state.querySelector('.n-del');
  const box = row.querySelector('.tool-diff');
  const list = box && box.querySelector('.diff-rows');
  const chat = parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const lines = list ? [...list.querySelectorAll('.diff-row')].map((r) => ({ k: r.classList.contains('d-add') ? '+' : r.classList.contains('d-del') ? '-' : ' ',
    n: (r.querySelector('.diff-n') || {}).textContent || '', t: (r.querySelector('.diff-text') || {}).textContent || '' })) : [];
  return {
    text: state.textContent, codes: [...state.textContent].map((c) => c.codePointAt(0).toString(16)).join(' '),
    lead: lead && { t: lead.textContent, color: rgb(getComputedStyle(lead).color), size: parseFloat(getComputedStyle(lead).fontSize), figures: getComputedStyle(lead).fontVariantNumeric },
    add: add && { t: add.textContent, color: rgb(getComputedStyle(add).color) }, del: del && { t: del.textContent, color: rgb(getComputedStyle(del).color) },
    want: { quiet: probe('color: var(--cc-quiet)'), added: probe('color: var(--cc-added-text)'), removed: probe('color: var(--cc-removed-text)'), size: chat * 12 / 13 },
    whole: !!list && list.classList.contains('whole-file'), digits: list ? list.style.getPropertyValue('--digits') : '', lines: lines.slice(0, 8), count: lines.length,
    group: box ? box.getAttribute('aria-label') : null, light: document.body.classList.contains('vscode-light'),
  };
}

/* The open request card's line of what the change does and its counts: its text, and whether "Up to" stands in it as
   words of its own before the numbers. Null with no open card. */
function readCard() {
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find((c) => !c.hidden && c.getClientRects().length > 0);
  const effect = card && card.querySelector('.cc-file-effect');
  if (!effect) return null;
  const words = [...effect.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent);
  return { text: effect.textContent, words, light: document.body.classList.contains('vscode-light') };
}

/* Scrolls the log so that the row whose summary names `name` is in the middle. */
function bringIn(name) {
  const row = [...document.querySelectorAll('#log .tool')].find((r) => ((r.querySelector('.tool-summary') || {}).textContent || '').includes(name));
  if (row) row.scrollIntoView({ block: 'center' });
  return !!row;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const { ENV, PLAIN, BIG, DONE } = C.turnOf('claude-count-lead');
  C.putFiles(folder, { [ENV.file]: ENV.before, [PLAIN.file]: PLAIN.before, [BIG.file]: `${BIG.before}\n` });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const conv = await C.open(t, { channel: 'Stand-in count words' });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  const near = (a, b, d) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= d);
  /* The row of `name` once it is drawn in theme `light` with a count that `ready` takes. */
  const rowIn = async (name, light, ready) => (await until(async () => {
    const v = await f.evaluate(readRow, name);
    return v && v.light === light && ready(v) ? v : null;
  }, 20000, 300)) || f.evaluate(readRow, name);
  const inks = (tag, v, lead) => {
    const got = v && { lead: v.lead, add: v.add, del: v.del, want: v.want };
    if (lead) {
      check(!!v && !!v.lead && near(v.lead.color, v.want.quiet, 1), `${tag}: the words before the numbers are in the panel's quiet ink`, got);
      check(!!v && !!v.lead && Math.abs(v.lead.size - v.want.size) <= 0.5 && v.lead.figures === 'tabular-nums', `${tag}: they are at 12/13 of the chat's text, their figures all one width`, got);
    } else check(!!v && !v.lead, `${tag}: no words before the numbers`, got);
    check(!!v && !!v.add && !!v.del && near(v.add.color, v.want.added, 1) && near(v.del.color, v.want.removed, 1), `${tag}: the numbers are in the page's green and red`, got);
  };
  const judge = async (light) => {
    const tag = light ? 'light' : 'dark';
    const env = await rowIn('.env', light, (v) => /lines/.test(v.text));
    check(!!env && env.text === `3 lines · +1 ${MINUS}2` && env.codes === '33 20 6c 69 6e 65 73 20 b7 20 2b 31 20 2212 32' && !!env.lead && env.lead.t === '3 lines · ',
      `${tag}: the Write over .env counts "3 lines · +1 −2", a middle dot and a minus sign`, env && { text: env.text, codes: env.codes, lead: env.lead });
    check(!!env && env.whole && env.digits === '2' && env.count === 3 && env.lines.map((l) => `${l.k}${l.n} ${l.t}`).join('|') === ' 1 API_HOST=localhost| 2 API_PORT=9090| 3 LOG_LEVEL=info',
      `${tag}: its row shows the three lines written, numbered 1 to 3, as a whole file`, env && { whole: env.whole, digits: env.digits, lines: env.lines });
    check(!!env && !env.lines.some((l) => /8080|DEBUG/.test(l.t)) && env.group === 'Text of .env', `${tag}: none of the file's earlier lines, and its lines are the text of .env`, env && { lines: env.lines, group: env.group });
    inks(`${tag}, .env`, env, true);
    const plain = await rowIn('settings.txt', light, (v) => /\+1/.test(v.text));
    check(!!plain && plain.text === `+1 ${MINUS}2` && !plain.whole && plain.lines.some((l) => l.k === '-' && l.t === 'DEBUG=true'),
      `${tag}: the same Write over settings.txt counts "+1 −2" and shows its lines changed`, plain && { text: plain.text, whole: plain.whole, lines: plain.lines });
    inks(`${tag}, settings.txt`, plain, false);
    const big = await rowIn('big.txt', light, (v) => /Up to/.test(v.text));
    check(!!big && big.text === `Up to +700 ${MINUS}700` && !!big.lead && big.lead.t === 'Up to ', `${tag}: the Edit of 700 lines reversed counts "Up to +700 −700"`, big && { text: big.text, lead: big.lead });
    check(!!big && big.group === 'Diff of big.txt: up to 700 lines added, up to 700 removed', `${tag}: its lines are read out with "up to"`, big && big.group);
    inks(`${tag}, big.txt`, big, true);
  };
  try {
    await C.send(f, MESSAGE);
    const w = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.tool === `${path.basename(BIG.file)}?`) || null; }, 30000, 300);
    if (!check(!!w, 'the Edit of big.txt asks with its card', await f.evaluate(C.readCards))) return;
    // CL1. The card says "Up to" before its counts.
    const card = await until(async () => { const c = await f.evaluate(readCard); return c && /Up to/.test(c.text) ? c : null; }, 20000, 300) || await f.evaluate(readCard);
    check(!!card && /(^|\s)Up to \+700 −700$/.test(card.text) && card.words.includes('Up to'), 'the card counts "Up to +700 −700", "Up to" words of their own', card);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${w.request}"]`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, ENV.file) === ENV.after && C.fileText(folder, BIG.file) === `${BIG.after}\n`, 'the files were written', null);

    // CL2. The rows in a dark theme, then in a light one.
    await judge(false);
    await f.evaluate(bringIn, '.env');
    await pointerAway(page, f, until);
    await shot('count-lead-01-whole-dark', { features: ['claude-count-lead'], part: C.EDITOR,
      expect: 'In the conversation the row "Write .env" with "3 lines · +1 −2" at its right, "3 lines ·" in grey and "+1" green, "−2" red; open under it the three lines API_HOST=localhost, API_PORT=9090, LOG_LEVEL=info, numbered 1 to 3 in grey at the left, with no fill and no + or − before them. Below it the row "Write settings.txt" with "+1 −2" alone at its right and its lines changed, API_PORT=8080 and DEBUG=true removed. Not: API_PORT=8080 or DEBUG=true under the .env row, or a line count before the settings.txt counts.' });
    await f.evaluate(bringIn, 'big.txt');
    await pointerAway(page, f, until);
    await shot('count-lead-02-rough-dark', { features: ['claude-count-lead'], part: C.EDITOR,
      expect: 'The row "Edit big.txt" with "Up to +700 −700" at its right, "Up to" in grey, "+700" green, "−700" red; open under it lines entry 1, entry 2, … removed and entry 700, entry 699, … added. Not: "+700 −700" without "Up to" before it.' });
    await theme(LIGHT);
    await judge(true);
    await f.evaluate(bringIn, '.env');
    await pointerAway(page, f, until);
    await shot('count-lead-03-whole-light', { features: ['claude-count-lead'], part: C.EDITOR,
      expect: 'The window in a light theme. The row "Write .env" with "3 lines · +1 −2" at its right, "3 lines ·" in a mid grey, "+1" dark green and "−2" dark red; under it its three lines numbered 1 to 3 with no fill. The settings.txt row below with "+1 −2" alone. Not: API_PORT=8080 or DEBUG=true under the .env row.' });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await conv.close();
    for (const rel of [ENV.file, PLAIN.file, BIG.file]) fs.rmSync(path.join(folder, rel), { force: true });
  }
}

module.exports = { run, readRow, readCard };
