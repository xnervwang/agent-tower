// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where Claude Code's request card for an MCP tool wraps, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-mcp-wrap.js): the question "Allow MCP tool getDiagnostics from claude-vscode?" and the
 * second answer "Yes, allow mcp__claude-vscode__getDiagnostics for this project (just you)", with the card 230, 300 and
 * 393 pixels wide, in Dark Modern and Light Modern. As the Claude Code panel's new look breaks them
 * (media/claude-name-breaks.js, media/claude-look.css):
 *   the question    the tool, and "from" with the server, are each one box (an inline block, its lines balanced): a box
 *                   goes on the line of the words before it when it fits there, and otherwise starts the next line at
 *                   the title's left; "from" never ends a line: "from claude-vscode?" is one line, as high as a line of
 *                   its fonts (oneLineBox), which is a pixel over the title's line height on Windows
 *   the answer      the rule's name may wrap after each "__" (a <wbr> a screen reader skips) or after a hyphen, and
 *                   nowhere else; no line of the answer's words runs past its words' right edge, and the name stops
 *                   short of the arrow at the answer's end; at 230 the name takes more than one line
 *   the ink         the question and the name in the strong ink the theme gives (--at-ink-strong)
 * Every length within half a pixel. The theme, the layout, the place the grant is kept in, the channel setting and the
 * tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { WRAP } = require('../helper/stand-in-turns/claude-mcp-wrap');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-mcp-wrap] Read the problems.';
const WIDTHS = Object.freeze([230, 300, 393]);
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
/* Where the page keeps the place last chosen for a grant (media/chat.js keptPlace). */
const PLACE_KEY = 'agent-tower-claude-permission-destination';

/* In the page: the open request card's width, its question's lead words and its two boxes, the title's line height and
   its words' edges, the second answer's lines, its bold name's lines and the arrow; the strong ink resolved. */
function readWrap() {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const card = [...document.querySelectorAll('.permission:not(.settled)')].find(vis);
  if (!card) return null;
  const at = (r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, mid: (r.top + r.bottom) / 2 });
  /* The lines `el`'s text is drawn on, each with its text and its right edge. */
  const linesOf = (el) => {
    const out = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      for (let i = 0; i < n.data.length; i++) {
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        const b = [...r.getClientRects()].find((x) => x.width > 0);
        if (!b) { if (out.length) out[out.length - 1].text += n.data[i]; continue; }
        const last = out[out.length - 1];
        if (last && Math.abs((b.top + b.bottom) / 2 - last.mid) < 6) { last.text += n.data[i]; last.right = Math.max(last.right, b.right); } else out.push({ text: n.data[i], right: b.right, mid: (b.top + b.bottom) / 2 });
      }
    }
    return out.map((l) => ({ text: l.text.trim(), right: l.right }));
  };
  const title = card.querySelector('.perm-title');
  const tc = getComputedStyle(title), tb = title.getBoundingClientRect();
  const label = title.querySelector('.perm-label');
  const lead = label && label.firstChild && label.firstChild.nodeType === 3 ? label.firstChild : null;
  let leadBox = null, space = 0;
  if (lead) {
    const words = lead.data.trimEnd().length;
    const r = document.createRange();
    r.setStart(lead, 0);
    r.setEnd(lead, words);
    const rects = [...r.getClientRects()].filter((x) => x.width > 0);
    leadBox = rects.length ? at(rects[rects.length - 1]) : null;
    if (lead.data.length > words) { r.setStart(lead, words); r.setEnd(lead, words + 1); space = r.getBoundingClientRect().width; }
  }
  /* A copy of box `b` that may not wrap, out of the flow in the title: the height of one line of the box's fonts. */
  const oneLine = (b) => {
    const copy = b.cloneNode(true);
    copy.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;text-wrap:nowrap;left:0;top:0';
    title.appendChild(copy);
    const h = copy.getBoundingClientRect().height;
    copy.remove();
    return h;
  };
  const blocks = [...title.querySelectorAll('[data-tool-name]')].map((b) => {
    const c = getComputedStyle(b);
    return { text: b.textContent, display: c.display, wrap: c.textWrap || c.textWrapStyle || '', rects: b.getClientRects().length, ...at(b.getBoundingClientRect()),
      lines: linesOf(b).map((l) => l.text), oneLine: oneLine(b) };
  });
  const answer = card.querySelectorAll('.perm-actions > button[data-decision]')[1];
  const ac = answer ? getComputedStyle(answer) : null;
  const ab = answer ? answer.getBoundingClientRect() : null;
  const bold = answer ? answer.querySelector('.perm-words b') : null;
  const words = answer ? answer.querySelector('.perm-words') : null;
  const arrow = answer ? answer.querySelector('.perm-more') : null;
  const probe = document.createElement('span');
  probe.style.color = 'var(--at-ink-strong)';
  card.appendChild(probe);
  const strong = getComputedStyle(probe).color;
  probe.remove();
  return {
    card: at(card.getBoundingClientRect()), innerWidth,
    title: { left: tb.left + parseFloat(tc.paddingLeft), right: tb.right - parseFloat(tc.paddingRight), lineHeight: parseFloat(tc.lineHeight), color: tc.color, text: label ? label.textContent : '' },
    lead: leadBox, space, blocks,
    answer: answer ? { right: ab.right - parseFloat(ac.paddingRight), lines: linesOf(words), overflowWrap: ac.overflowWrap } : null,
    bold: bold ? { text: bold.textContent, color: getComputedStyle(bold).color, lines: linesOf(bold), right: Math.max(...[...bold.getClientRects()].map((r) => r.right)),
      breaks: bold.querySelectorAll('wbr').length, hidden: bold.querySelectorAll('wbr[aria-hidden="true"]').length } : null,
    arrow: arrow && vis(arrow) ? at(arrow.getBoundingClientRect()) : null,
    strong,
  };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const r2 = (v) => Math.round(v * 100) / 100;

/* Whether each of `items` (the lead words, then the boxes) is on the line of the one before it, or else starts the next
   line at the title's left because it does not fit after it: [] when all are, else what each that is not shows. */
function placed(x) {
  const items = [x.lead, ...x.blocks];
  const out = [];
  for (let i = 1; i < items.length; i++) {
    const prev = items[i - 1], cur = items[i];
    if (!prev || !cur) { out.push({ i, missing: true }); continue; }
    if (Math.abs(cur.mid - prev.mid) < 6) continue;
    const fits = prev.right + x.space + cur.width <= x.title.right + 0.5;
    if (!near(cur.left, x.title.left) || fits) out.push({ i, left: r2(cur.left), titleLeft: r2(x.title.left), prevRight: r2(prev.right), width: r2(cur.width), titleRight: r2(x.title.right), fits });
  }
  return out;
}

/* What keeps box `b` of the question (readWrap's blocks) from being one line under title `title`: [] when its words
   are all on one line, which is the box's text, the box is no wider than the title and as high as one line of its own
   fonts (`oneLine`, a copy that may not wrap), else what each failing part shows. Not the title's line height: where
   the title's font and the editor's font put their baselines at different heights in a line of that height (Segoe UI
   and Consolas on Windows), a line holding both is a pixel taller, in the Claude Code panel's box as in this one. */
function oneLineBox(b, title) {
  const out = [];
  if (!b) return ['no box'];
  if (!Array.isArray(b.lines) || b.lines.length !== 1 || b.lines[0] !== b.text.trim()) out.push({ lines: b.lines });
  if (!(b.width <= title.right - title.left + 0.5)) out.push({ width: r2(b.width), titleWidth: r2(title.right - title.left) });
  if (!near(b.height, b.oneLine)) out.push({ height: r2(b.height), oneLine: r2(b.oneLine) });
  return out;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-mcp-wrap.jsonl');
  let id = '', f = null, placeWas;
  try {
    await k.standIn('Stand-in MCP wrap', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The grant kept in the project's local settings, the place the request suggests, whatever an earlier step chose. */
    placeWas = await f.evaluate((key) => { const v = localStorage.getItem(key); localStorage.setItem(key, 'localSettings'); return v; }, PLACE_KEY);

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-mcp-wrap]'))), 'the message goes to the stand-in program', sentIn(log));
    const first = await until(async () => { const x = await f.evaluate(readWrap); return x && x.bold && x.blocks.length === 2 ? x : null; }, 30000, 300);
    if (!check(!!first, 'the turn asks to call getDiagnostics, its card naming the tool and the rule', first || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    check(first.title.text === 'Allow MCP tool getDiagnostics from claude-vscode?' && first.bold.text === WRAP.tool,
      'the question reads "Allow MCP tool getDiagnostics from claude-vscode?" and the second answer names mcp__claude-vscode__getDiagnostics', { title: first.title.text, bold: first.bold.text });
    const margin = first.innerWidth - first.card.width;

    /* The chat's group the share of the editor area that makes its card `w` wide, an empty group beside it. */
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    const widen = async (w) => {
      let share = area > 0 ? Math.min(0.8, Math.max(0.15, (w + margin) / area)) : 0.3;
      for (let i = 0; i < 6; i++) {
        await layout(share);
        const got = await until(async () => { const x = await f.evaluate(readWrap); return x && Math.abs(x.innerWidth - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(readWrap);
        if (got && near(got.card.width, w)) return got;
        share = Math.min(0.85, Math.max(0.1, share + (w - (got ? got.card.width : 0)) / area));
      }
      return f.evaluate(readWrap);
    };

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      for (const w of WIDTHS) {
        await widen(w);
        await sleep(400);
        const x = await f.evaluate(readWrap);
        const at = `${name}, the card ${w}px wide`;
        if (!check(!!x && near(x.card.width, w, 1), `${at}: the card is ${w} pixels wide`, x && { card: x.card.width, innerWidth: x.innerWidth })) continue;
        check(x.blocks.map((b) => b.text).join('|') === 'getDiagnostics|from claude-vscode?' && x.blocks.every((b) => b.display === 'inline-block' && /balance/.test(b.wrap) && b.rects === 1),
          `${at}: the question's tool, and "from" with the server, are each one inline block, its lines balanced`, x.blocks.map((b) => ({ text: b.text, display: b.display, wrap: b.wrap, rects: b.rects })));
        check(oneLineBox(x.blocks[1], x.title).length === 0,
          `${at}: "from claude-vscode?" is on one line, as high as one line of its fonts, so "from" does not end a line`, { off: oneLineBox(x.blocks[1], x.title), block: x.blocks[1], title: x.title });
        const off = placed(x);
        check(off.length === 0, `${at}: each box of the question follows the words before it on their line when it fits, and otherwise starts the next line at the title's left`, off);
        check(x.bold.breaks === 3 && x.bold.hidden === 3, `${at}: the rule's name has a place to wrap after each "__" and at its end, each hidden from a screen reader`, { breaks: x.bold.breaks, hidden: x.bold.hidden });
        check(x.bold.lines.slice(0, -1).every((l) => /(__|-)$/.test(l.text)),
          `${at}: the rule's name wraps only after a "__" or a hyphen`, x.bold.lines.map((l) => l.text));
        check(x.answer.lines.every((l) => l.right <= x.answer.right + 0.5) && !!x.arrow && x.bold.right <= x.arrow.left + 0.5,
          `${at}: no line of the second answer runs past its words' right edge, and the name stops short of the arrow`,
          { right: r2(x.answer.right), arrow: x.arrow && r2(x.arrow.left), bold: r2(x.bold.right), lines: x.answer.lines.map((l) => [l.text, r2(l.right)]) });
        if (w === WIDTHS[0]) check(x.bold.lines.length >= 2, `${at}: the rule's name takes more than one line, so where it wraps is tested`, x.bold.lines.map((l) => l.text));
        check(x.title.color === x.strong && x.bold.color === x.strong, `${at}: the question and the rule's name in the strong ink (--at-ink-strong, ${x.strong})`,
          { title: x.title.color, bold: x.bold.color, strong: x.strong });
        if (name === 'dark' && w === 230) {
          await shot('claude-mcp-wrap-01-230-dark', { features: ['claude-mcp-wrap'], part: EDITOR,
            expect: 'A Claude Code chat tab in Dark Modern, its request card about 230 pixels wide over the message box. The card\'s bold title is three lines: "Allow MCP tool", then "getDiagnostics" in a monospace font, then "from claude-vscode?" with claude-vscode in monospace; "from" is at the start of the third line, not at the end of the second, and "from claude-vscode?" is not split over two lines. Under it the answers 1 Yes (highlighted), 2 and 3 No. Answer 2 names mcp__claude-vscode__getDiagnostics in bold over more than one line, each line of the name ending after "__" or a hyphen (on Linux "Yes, allow mcp__", "claude-vscode__", "getDiagnostics for", "this project (just you)"; on Windows "Yes, allow mcp__claude-", "vscode__getDiagnostics", "for this project (just you)"), never in the middle of a word; a small down arrow sits at the right end of answer 2, clear of the words. No word runs under the arrow or past the card\'s right side.' });
        }
        if (name === 'light' && w === 393) {
          await shot('claude-mcp-wrap-02-393-light', { features: ['claude-mcp-wrap'], part: EDITOR,
            expect: 'A Claude Code chat tab in Light Modern, its request card about 393 pixels wide. The bold title is two lines, "Allow MCP tool getDiagnostics" then "from claude-vscode?", the tool and the server in monospace, in dark ink, "from claude-vscode?" whole on the second line. Answer 2 is two lines, the name in bold and broken, if at all, only after "__" (on Linux "Yes, allow mcp__claude-vscode__" then "getDiagnostics for this project (just you)"; on Windows "Yes, allow mcp__claude-vscode__getDiagnostics for" then "this project (just you)"), with a small down arrow at its right end that no word reaches.' });
        }
      }
    }
    await theme('Default Dark Modern');
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the call is allowed', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    if (f && placeWas !== undefined) await f.evaluate(([key, v]) => { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); }, [PLACE_KEY, placeWas]).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readWrap, placed, oneLineBox };
