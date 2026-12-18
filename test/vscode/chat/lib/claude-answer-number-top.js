// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the number of a request card's answer stands when the answer's words wrap, for test/vscode/chat/run.js: on a
 * Claude Code page with the stand-in claude program (helper/stand-in-turns/claude-answer-number-top.js), the card for a
 * long Bash command and then the card for an MCP tool, each 393, 314, 230 and 188 pixels wide, in Dark Modern and Light
 * Modern; and on an OpenCode page with the fake backend, its first turn's card for an edit, 230 and 188 pixels wide in
 * Dark Modern with chat.fontSize at 20, which wraps its second answer. As the Claude Code panel's new look places it (media/claude-look.css): the number at the answer's top,
 * in the answer's 5px top padding, one line of the words high, so that it is level with the answer's first line
 * whether the words take one line, two or more.
 *   the layout   the number at the top of the answer's row (align-self flex-start), the first line of the words in the
 *                line that starts at the top padding, each length within half a pixel
 *   the drawing  in a picture of each answer, each row read against the answer's fill between the number and the
 *                words, the rows the number's figure is drawn in lie inside that first line and
 *                are the rows of the first letter of the words, and the same in each answer of the card, within one
 *                pixel (a row of the picture is a whole pixel, and a round figure can light one row more than a flat
 *                letter); in a zoomed-out window, as the macOS runners' is, within one screen pixel in an answer and two
 *                from one answer to another
 * Answers of one, two and three or more lines are all among those measured. The theme, the layout, the place the grant
 * is kept in, the channel setting and the tabs are put back as they were.
 */
const path = require('path');
const pixels = require('../../lib/pixels');
const { kit, sentIn } = require('./t1-menu');
const { TOP } = require('../helper/stand-in-turns/claude-answer-number-top');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-answer-number-top] Print the two words, then read the problems.';
const ANSWER = '#log .permission:not(.settled) .perm-actions > button[data-decision]';
const WIDTHS = Object.freeze([393, 314, 230, 188]);
const OPENCODE_WIDTHS = Object.freeze([230, 188]);
const OPENCODE_FONT = 20;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
/* Where the page keeps the place last chosen for a grant (media/chat.js keptPlace). */
const PLACE_KEY = 'agent-tower-claude-permission-destination';
/* The OpenCode fake backend's first turn asks to edit a file (chat/test/ui/fake-conversation.js). */
const OPENCODE_MESSAGE = 'Hello there, please fix the failing test';

/* In the page, once two frames have been drawn: the open request card's width and question, and each answer shown, its
   box, its top padding, border and line height, how its number is placed, the lines of its words and the box of their
   first letter, these relative to the answer's top left corner. */
async function readAnswers() {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find(vis);
  if (!card) return null;
  const label = card.querySelector('.perm-label') || card.querySelector('.perm-title');
  const answers = [...card.querySelectorAll(':scope > .perm-actions > button[data-decision]')].map((b, index) => ({ b, index })).filter(({ b }) => vis(b)).map(({ b, index }) => {
    const r = b.getBoundingClientRect(), s = getComputedStyle(b), n = getComputedStyle(b, '::before');
    /* The characters of the answer's words, the arrow at its end left out, each with its box. */
    const chars = [];
    const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT, { acceptNode: (t) => (t.parentElement && t.parentElement.closest('.perm-more') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      for (let i = 0; i < t.data.length; i++) {
        if (!t.data[i].trim()) continue;
        const range = document.createRange();
        range.setStart(t, i);
        range.setEnd(t, i + 1);
        const box = [...range.getClientRects()].find((x) => x.width > 0);
        if (box) chars.push({ ch: t.data[i], left: box.left - r.left, right: box.right - r.left, top: box.top - r.top, bottom: box.bottom - r.top });
      }
    }
    const lines = [];
    for (const c of chars) {
      const mid = (c.top + c.bottom) / 2;
      if (!lines.length || Math.abs(mid - lines[lines.length - 1]) > 6) lines.push(mid);
    }
    return { index, decision: b.dataset.decision, key: b.dataset.key, words: chars.map((c) => c.ch).join('').slice(0, 60),
      width: r.width, height: r.height, padTop: parseFloat(s.paddingTop), borderTop: parseFloat(s.borderTopWidth), padLeft: parseFloat(s.paddingLeft),
      lineHeight: parseFloat(s.lineHeight), fontSize: parseFloat(s.fontSize), display: s.display, alignItems: s.alignItems,
      number: { content: n.content, alignSelf: n.alignSelf, width: parseFloat(n.width), lineHeight: parseFloat(n.lineHeight), fontSize: parseFloat(n.fontSize) },
      lines: lines.length, first: chars[0] || null };
  });
  return { card: card.getBoundingClientRect().width, innerWidth, agent: document.body.dataset.agent, question: label ? label.textContent.trim() : '', answers };
}

/* The rows of picture `img` (scale device pixels to a CSS pixel) in which something is drawn between x0 and x1 (CSS
   pixels from the picture's left) and between y0 and y1, against the ground in the same row at column gx (CSS pixels
   from the picture's left, 3 unless given): { top, bottom } in CSS pixels from the picture's top, or null when nothing
   is. A row counts when its strongest pixel is at least half as far from the ground as the strongest of all. */
function inkRows(img, scale, x0, x1, y0 = 0, y1 = img.height / scale, gx = 3) {
  const X0 = Math.max(0, Math.round(x0 * scale)), X1 = Math.min(img.width, Math.round(x1 * scale));
  const Y0 = Math.max(0, Math.floor(y0 * scale)), Y1 = Math.min(img.height, Math.ceil(y1 * scale));
  const ref = Math.min(img.width - 1, Math.max(0, Math.floor(gx * scale)));
  const rows = [];
  let most = 0;
  for (let y = Y0; y < Y1; y++) {
    const g = (y * img.width + ref) * 4;
    let row = 0;
    for (let x = X0; x < X1; x++) {
      const i = (y * img.width + x) * 4;
      row = Math.max(row, Math.abs(img.data[i] - img.data[g]) + Math.abs(img.data[i + 1] - img.data[g + 1]) + Math.abs(img.data[i + 2] - img.data[g + 2]));
    }
    rows.push([y, row]);
    most = Math.max(most, row);
  }
  if (most < 60) return null;
  const inked = rows.filter(([, v]) => v >= most / 2).map(([y]) => y);
  return { top: inked[0] / scale, bottom: (inked[inked.length - 1] + 1) / scale };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const r2 = (v) => Math.round(v * 100) / 100;

/* The part of decoded picture `img` from (x0, y0), w by h of its pixels, as a picture of its own. */
function cut(img, x0, y0, w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const from = ((y0 + y) * img.width + x0) * 4;
    img.data.copy(data, y * w * 4, from, from + w * 4);
  }
  return { width: w, height: h, data };
}

/* A picture of answer `n` of page `f`'s open card, its pixels to a page pixel, and how far, in page pixels, the picture
   starts left of and over the answer's top left corner. In a zoomed-out window a picture of the answer alone is taken
   from the answer's place in page pixels read as screen pixels, which is somewhere else; there the answer is cut out of
   the picture of the whole window, which has the window's screen pixels from its top left, once the answer is scrolled
   into view as the picture of the answer alone would scroll it. The cut starts at the screen pixel the corner is in,
   up to one screen pixel before the corner, and that part is taken off what is read in it, so that answers whose tops
   fall at different places in their screen pixels are read from their own tops. */
async function pictureOf(page, f, n, width) {
  const one = f.locator(ANSWER).nth(n);
  if (PX <= 1) {
    const img = pixels.decode(await one.screenshot());
    return { img, scale: img.width / width, shift: { x: 0, y: 0 } };
  }
  await one.scrollIntoViewIfNeeded();
  return cutAnswer(pixels.decode(await page.screenshot()), await one.boundingBox(), PX);
}

/* The answer whose box is `bb` (page pixels) cut out of decoded picture `all` of a window whose screen pixel is `px`
   page pixels, as pictureOf takes it: { img, scale, shift }. */
function cutAnswer(all, bb, px) {
  const x0 = Math.max(0, Math.floor(bb.x / px)), y0 = Math.max(0, Math.floor(bb.y / px));
  const w = Math.min(all.width - x0, Math.ceil((bb.x + bb.width) / px) - x0), h = Math.min(all.height - y0, Math.ceil((bb.y + bb.height) / px) - y0);
  return { img: cut(all, x0, y0, w, h), scale: 1 / px, shift: { x: bb.x - x0 * px, y: bb.y - y0 * px } };
}

/* In picture `pic` of answer `a` (pictureOf, readAnswers) in a window whose screen pixel is `px` page pixels, the rows
   its number is drawn in and those of the first letter of its words, in page pixels from the answer's top. The
   number is looked for in its column over the first line, a screen pixel more each way where the window is zoomed out
   (half a pixel where it is not) and never in the answer's top or bottom 2px: the lit answer's 1px ring and the
   keyboard's focus ring are drawn in those, inside its edge. Each row is read against the answer's fill in that row
   midway between the number and the words, where nothing is drawn. Those rings follow the answer's 6px corners, so a
   column a few pixels in from the answer's left edge crosses them in the rows next to its top and bottom, and in a
   zoomed-out window, where the picture starts at the screen pixel that edge is in, such a column can be one screen
   pixel from the edge and on the ring: read against it, the fill in those rows counts as ink. */
function inkOfAnswer(pic, a, px) {
  const { img, scale, shift } = pic;
  const lineTop = a.borderTop + a.padTop;
  const right = a.padLeft + a.number.width;
  const ground = a.first ? (right + a.first.left) / 2 : right + 3;
  const rows = (x0, x1, y0, y1) => {
    const r = inkRows(img, scale, x0 + shift.x, x1 + shift.x, y0 + shift.y, y1 + shift.y, ground + shift.x);
    return r && { top: r.top - shift.y, bottom: r.bottom - shift.y };
  };
  /* A row of the picture is one screen pixel, more than a page pixel where the window is zoomed out. */
  const slack = px > 1 ? px : 0.5;
  const number = rows(a.padLeft, right, Math.max(2, lineTop - slack), Math.min(a.height - 2, lineTop + a.lineHeight + slack));
  const letter = a.first ? rows(a.first.left, a.first.right, a.first.top, a.first.bottom) : null;
  return { lineTop, slack, number, letter };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const chatFont = (size) => call('await vscode.workspace.getConfiguration().update("chat.fontSize", arg, vscode.ConfigurationTarget.Global); return true;', size);
  const layout = (sizes) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: arg.map((size) => ({ size })) }); return true;', sizes);
  const inTheme = async ([, idOf, kind], f) => {
    await theme(idOf);
    return until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
  };
  const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
  /* The chat's group as wide as makes the card of page `f` `w` wide, an empty group beside it taking the rest of the
     editor area; once the page is that wide, the group is put right by what the card still misses. In a zoomed-out
     window the room beside the card can change by a few pixels between the two widths, so the card can still miss;
     there the group is tried a screen pixel or a few wider and narrower until the card is that wide. */
  const widen = async (f, w, margin) => {
    const put = async (left) => {
      await layout([left, Math.max(1, area - left)]);
      return until(async () => { const x = await f.evaluate(readAnswers); return x && Math.abs(x.innerWidth - left) <= 3 ? x : null; }, 10000, 200);
    };
    const got = await put(w + margin);
    if (!got || near(got.card, w, 1)) return got;
    const left = w + margin + (w - got.card);
    const again = await put(left);
    if (PX <= 1 || (again && near(again.card, w, 1))) return again;
    for (const d of [1, -1, 2, -2, 3, -3]) {
      const x = await put(left + d * PX);
      if (x && near(x.card, w, 1)) return x;
    }
    return again;
  };
  const seen = { 'Claude Code': new Set(), OpenCode: new Set() };

  /* Every answer of the open card of page `f` measured, `at` naming the card, its theme and width. */
  const measure = async (f, at) => {
    await pointerAway(page, f, until);
    const x = await f.evaluate(readAnswers);
    if (!check(!!x && x.answers.length >= 3, `${at}: the card shows its three answers`, x)) return null;
    const out = [];
    for (const a of x.answers) {
      const { lineTop, slack, number, letter } = inkOfAnswer(await pictureOf(page, f, a.index, a.width), a, PX);
      out.push({ ...a, lineTop, ink: { number, letter } });
      seen[x.agent].add(Math.min(a.lines, 3));
      const what = `${at}, answer ${a.key} (${a.lines} line${a.lines === 1 ? '' : 's'}, "${a.words.slice(0, 24)}")`;
      check(a.display === 'flex' && a.alignItems === 'center' && a.number.alignSelf === 'flex-start' && [`"${a.key}"`, 'attr(data-key)'].includes(a.number.content),
        `${what}: the answer is a row with its words in its middle and its number ${a.key} at its top`,
        { display: a.display, alignItems: a.alignItems, number: a.number });
      check(near(lineTop, 5) && near(a.number.lineHeight, a.lineHeight) && !!a.first && near((a.first.top + a.first.bottom) / 2, lineTop + a.lineHeight / 2),
        `${what}: the number is one line of ${a.lineHeight}px high and the words' first line starts 5px under the answer's top, where the panel puts its number`,
        { lineTop: r2(lineTop), lineHeight: a.lineHeight, numberLine: a.number.lineHeight, first: a.first && [a.first.ch, r2(a.first.top), r2(a.first.bottom)] });
      check(!!number && !!letter && number.top >= lineTop - slack && number.bottom <= lineTop + a.lineHeight + slack
        && near(number.top, letter.top, 1) && near(number.bottom, letter.bottom, 1),
      `${what}: the number is drawn inside the first line, in the rows of its first letter "${a.first && a.first.ch}"`,
      { number: number && [r2(number.top), r2(number.bottom)], letter: letter && [r2(letter.top), r2(letter.bottom)], line: [r2(lineTop), r2(lineTop + a.lineHeight)], height: r2(a.height) });
    }
    const one = out.find((a) => a.lines === 1 && a.ink.number);
    /* Within one pixel; within two screen pixels where the window is zoomed out, where each answer's figure falls on
       whole screen pixels and its top row is lit past the half of the strongest or not as the screen draws its edge,
       so that each of the two readings can be a screen pixel off. A number in the middle of an answer of two lines or
       more is half a line and more lower. */
    const across = PX > 1 ? 2 * PX : 1;
    check(!!one && out.every((a) => a.ink.number && Math.abs(a.ink.number.top - one.ink.number.top) <= across + 1e-6),
      `${at}: each answer's number is drawn as far under the answer's top as that of a one-line answer`,
      out.map((a) => [a.key, a.lines, a.ink.number && r2(a.ink.number.top), r2(a.height)]));
    return out;
  };

  const log = path.join(root, 'claude-answer-number-top.jsonl');
  let id = '', f = null, placeWas, ocId = '', fontWas, fontSet = false;
  try {
    await k.standIn('Stand-in answer number', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The grant kept in the project's local settings, the place the requests suggest, whatever an earlier step chose. */
    placeWas = await f.evaluate((key) => { const v = localStorage.getItem(key); localStorage.setItem(key, 'localSettings'); return v; }, PLACE_KEY);
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-answer-number-top]'))), 'the message goes to the stand-in program', sentIn(log));

    for (const [card, question] of [['the command\'s card', 'Allow this bash command?'], ['the MCP tool\'s card', 'Allow MCP tool getDiagnostics from claude-vscode?']]) {
      const first = await until(async () => { const x = await f.evaluate(readAnswers); return x && x.question === question && x.answers.length >= 3 ? x : null; }, 30000, 300);
      if (!check(!!first, `the turn asks with ${card}, "${question}"`, first || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
      const margin = first.innerWidth - first.card;
      for (const th of THEMES) {
        const [name] = th;
        if (!check(!!await inTheme(th, f), `${card}, ${name}: the page follows the theme`, name)) continue;
        for (const w of WIDTHS) {
          const got = await widen(f, w, margin);
          const at = `${card}, ${name}, the card ${w}px wide`;
          if (!check(!!got && near(got.card, w, 1) && got.question === question, `${at}: the card is ${w} pixels wide and still open`, got && { card: got.card, innerWidth: got.innerWidth })) continue;
          await measure(f, at);
          if (name === 'dark' && w === 314 && question === 'Allow this bash command?') {
            await shot('claude-answer-number-top-01-command-314-dark', { features: ['claude-answer-number-top'], part: EDITOR,
              expect: 'A Claude Code chat tab in Dark Modern, its request card about 314 pixels wide over the message box, asking "Allow this bash command?" for a long python3 -c command. Under it the answers 1 Yes (highlighted), 2, 3 No with Esc at its right, and 4 Tell Claude what to do instead. Answer 2 reads "Yes, allow" and a bold shortened python3 -c command, then "for this project (just you)", over three or more lines; its number 2 sits at the left of its first line, level with "Yes, allow", not halfway down the answer beside a later line. The small down arrow at the right end of answer 2 stays in the middle of its height, and Esc stays at the middle of No.' });
          }
          if (name === 'light' && w === 230 && question !== 'Allow this bash command?') {
            await shot('claude-answer-number-top-02-mcp-230-light', { features: ['claude-answer-number-top'], part: EDITOR,
              expect: 'A Claude Code chat tab in Light Modern, its request card about 230 pixels wide, asking "Allow MCP tool getDiagnostics from claude-vscode?" in bold over three lines. Answer 2 reads "Yes, allow", the bold rule name mcp__claude-vscode__getDiagnostics and "for this project (just you)" over three or more lines, dark ink on the light card; its number 2 sits at the left of the first of those lines, beside "Yes, allow", not beside a later line of the rule\'s name. Numbers 1 and 3 sit beside Yes and No on their single lines.' });
          }
        }
      }
      await theme('Default Dark Modern');
      await f.locator(ANSWER).first().click();
    }
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    const said = done ? await f.evaluate((w) => document.getElementById('log').innerText.includes(w), TOP.done) : false;
    check(!!done && said, `the turn ends once both calls are allowed, with "${TOP.done}"`, await f.evaluate(() => document.body.innerText.slice(-300)));
    check(seen['Claude Code'].has(1) && seen['Claude Code'].has(2) && seen['Claude Code'].has(3),
      'answers of one line, of two lines and of three or more lines were all measured on the Claude Code page', [...seen['Claude Code']].sort());

    /* The OpenCode page shows the same card, with the answers "Allow once", "Allow in this project" and "Deny". */
    const known = ((await k.tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");');
    ocId = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    const oc = ocId ? await until(() => k.pageOf(ocId), 30000) : null;
    if (!check(!!oc && (await oc.evaluate(() => document.body.dataset.agent)) === 'OpenCode', 'New OpenCode Conversation opens an OpenCode chat page in a tab of its own', ocId)) return;
    await oc.fill('#input', OPENCODE_MESSAGE);
    await oc.press('#input', 'Enter');
    const asked = await until(async () => { const x = await oc.evaluate(readAnswers); return x && x.answers.length >= 3 ? x : null; }, 30000, 300);
    if (!check(!!asked, 'the OpenCode turn stops at its request to edit a file, with its three answers', asked || await oc.evaluate(() => document.body.innerText.slice(-400)))) return;
    /* "Allow in this project" fits on one line of a card as narrow as an editor group can be at 13px; chat.fontSize
       at OPENCODE_FONT wraps it; the page takes the new size at once (src/ui/chat-fonts.js). */
    fontWas = await call('return vscode.workspace.getConfiguration().inspect("chat.fontSize").globalValue;');
    fontSet = true;
    await chatFont(OPENCODE_FONT);
    const big = await until(async () => { const x = await oc.evaluate(readAnswers); return x && x.answers.length >= 3 && x.answers.every((a) => a.fontSize === OPENCODE_FONT) ? x : null; }, 15000, 200);
    check(!!big, `the OpenCode page's answers take chat.fontSize ${OPENCODE_FONT}`, big && big.answers.map((a) => a.fontSize));
    if (big && await inTheme(THEMES[0], oc)) {
      const margin = big.innerWidth - big.card;
      for (const w of OPENCODE_WIDTHS) {
        const got = await widen(oc, w, margin);
        const at = `the OpenCode page's card, dark, ${w}px wide`;
        if (!check(!!got && near(got.card, w, 1), `${at}: the card is ${w} pixels wide`, got && { card: got.card, innerWidth: got.innerWidth })) continue;
        await measure(oc, at);
        if (w === 188) {
          await shot('claude-answer-number-top-03-opencode-188-dark', { features: ['claude-answer-number-top'], part: EDITOR,
            expect: 'An OpenCode chat tab in Dark Modern, its text larger than usual, its request card about 188 pixels wide asking to edit sum.js. Under it the answers 1 Allow once (highlighted), 2 Allow in this project and 3 Deny; "Allow in this project" wraps onto two lines and its number 2 sits beside its first line, level with "Allow in", not between the two lines.' });
        }
      }
    }
    check(seen.OpenCode.has(1) && seen.OpenCode.has(2), 'answers of one line and of two lines were measured on the OpenCode page', [...seen.OpenCode].sort());
    await oc.locator(ANSWER).first().click();
    const ocDone = await until(async () => (await oc.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!ocDone, 'the OpenCode turn ends once the edit is allowed', await oc.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    if (f && placeWas !== undefined) await f.evaluate(([key, v]) => { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); }, [PLACE_KEY, placeWas]).catch(() => {});
    if (fontSet) await chatFont(fontWas).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (ocId) await k.close(ocId);
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readAnswers, inkRows, cutAnswer, inkOfAnswer };
