// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A call's box and row on a Claude Code page as the Claude Code panel's new look draws them, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-call-box.js;
 * chat/media/claude-call-box.css), in Dark Modern, Light Modern and Default High Contrast, in an editor tab:
 *   CB1 the MCP call's box and the problems' box have the edge the shell box has (--cc-well-border as the page
 *       resolves it), start clear under their row, as far under it as each other, and have no line across their top
 *       over the result.
 *   CB2 the MCP call's result has no OUT column in sight and no fill, is in the page's font at about the text's size on
 *       even lines, set in from the box's edge; the tool's words are not bold; Request is no larger than the text and
 *       whole, underlined in high contrast only.
 *   CB3 narrowed to 180px, the failed command's words wrap under themselves with the exit code on their first line,
 *       and the MCP call's and the problems' words go under the tool's name, none of them cut, the MCP call's Request
 *       staying at the end of the first line.
 * Colours are compared as the page resolves its variables, lengths within half a pixel. The theme, the rows' widths
 * and the channel setting are put back.
 */
const { kit, sentIn } = require('./t1-menu');
const { BOX } = require('../helper/stand-in-turns/claude-call-box');
const path = require('path');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
const NARROW = 180;
const EDITOR = '#workbench\\.parts\\.editor';
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* In the page: the three rows' boxes, heads and words, and the values the page resolves its variables to. Null until
   all three rows are drawn and the turn has ended. */
function readRows() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
  const probe = (prop, value) => { const p = document.createElement('div'); p.style.setProperty(prop, value); document.body.append(p); const v = getComputedStyle(p).getPropertyValue(prop); p.remove(); return v; };
  const rect = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const lines = (e) => { if (!e) return []; const rg = document.createRange(); rg.selectNodeContents(e); const tops = [...rg.getClientRects()].map((r) => Math.round(r.top)); return [...new Set(tops)]; };
  const row = (sel) => { const all = [...document.querySelectorAll(sel)].filter((r) => r.getClientRects().length); return all[all.length - 1] || null; };
  const read = (el) => {
    if (!el) return null;
    const head = el.querySelector(':scope > .tool-head');
    const body = el.querySelector(':scope > .tool-body');
    const name = head && head.querySelector(':scope > .tool-name, :scope > .tool-lead > .tool-name');
    const words = head && head.querySelector('.tool-summary');
    const out = body && body.querySelector(':scope > .tool-out');
    const label = out && out.querySelector(':scope > .tool-row-label');
    const pre = out && out.querySelector('pre');
    const req = head && head.querySelector(':scope > .tool-request');
    const reqWords = req && req.querySelector('.tool-request-words');
    const exit = head && head.querySelector(':scope > .exit-code');
    const bs = body && getComputedStyle(body);
    const ps = pre && getComputedStyle(pre);
    let textLeft = null;
    if (pre && pre.firstChild) { const rg = document.createRange(); rg.selectNodeContents(pre); const r = rg.getClientRects()[0]; textLeft = r ? r.left : null; }
    return {
      classes: el.className,
      head: rect(head), body: rect(body), name: rect(name), words: rect(words), wordsText: words ? words.textContent : '',
      wordLines: lines(words), cut: words ? words.scrollWidth > words.clientWidth + 1 : null,
      edge: bs ? { top: parseFloat(bs.borderTopWidth), left: parseFloat(bs.borderLeftWidth), style: bs.borderTopStyle, color: rgba(bs.borderTopColor), margin: parseFloat(bs.marginTop) } : null,
      weight: words ? getComputedStyle(words).fontWeight : '',
      out: out ? { padding: getComputedStyle(out).padding, line: parseFloat(getComputedStyle(out).borderTopWidth), rect: rect(out) } : null,
      label: label ? { rect: rect(label), clip: getComputedStyle(label).clipPath, text: label.textContent } : null,
      pre: ps ? { family: ps.fontFamily, size: parseFloat(ps.fontSize), line: parseFloat(ps.lineHeight), fill: rgba(ps.backgroundColor), text: pre.textContent } : null,
      textLeft,
      req: req && req.getClientRects().length ? { size: parseFloat(getComputedStyle(req).fontSize), deco: reqWords ? getComputedStyle(reqWords).textDecorationLine : '', rect: rect(req),
        cut: req.scrollWidth > req.clientWidth + 1 } : null,
      exit: rect(exit),
    };
  };
  const shell = read(row('.tool.cc-shell'));
  const mcp = read(row('.tool.mcp-row:not(.diag-row)'));
  const diag = read(row('.tool.diag-row'));
  const status = document.body.dataset.status || '';
  if (!shell || !mcp || !diag || !shell.exit || !mcp.pre || !diag.pre || status !== 'idle') return null;
  const theme = document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  return { theme, shell, mcp, diag, well: rgba(probe('color', 'var(--cc-well-border)')), pageFont: probe('font-family', 'var(--at-page-font)'),
    em: parseFloat(probe('font-size', 'var(--vscode-chat-font-size, 13px)')) };
}

/* In the page: rows narrowed to `w` pixels (0 to put them back). */
function narrow(w) {
  for (const sel of ['.tool.cc-shell', '.tool.mcp-row:not(.diag-row)', '.tool.diag-row']) {
    const all = [...document.querySelectorAll(sel)];
    const el = all[all.length - 1];
    if (el) el.style.maxWidth = w ? `${w}px` : '';
  }
  return true;
}

const same = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= 1);

async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const log = path.join(root, 'claude-call-box.jsonl');
  let id = '';
  let f = null;
  try {
    await theme(THEMES[0][0]);
    await k.standIn('Stand-in call box', 'claude-call-box', log);
    await k.trust(folder);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, '[turn:claude-call-box] boxes');
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-call-box]'))), 'the message goes to the stand-in program', sentIn(log));
    for (const [name, kind] of THEMES) {
      await theme(name);
      const v = await until(async () => { const x = await f.evaluate(readRows); return x && x.theme === kind ? x : null; }, 60000, 300);
      if (!check(!!v, `${kind}: the turn draws the failed command, the MCP call with its result and the editor's problems`, v || await f.evaluate(readRows))) continue;
      // CB1. The shell box's edge on the MCP call's box and the problems' box, each as far under its row as the other.
      const gaps = [v.mcp, v.diag].map((r) => r.body.top - r.head.bottom);
      for (const [what, r] of [['the MCP call\'s box', v.mcp], ['the problems\' box', v.diag]]) {
        check(r.edge.top > 0 && near(r.edge.top, v.shell.edge.top) && near(r.edge.left, r.edge.top) && r.edge.style === 'solid' && same(r.edge.color, v.well),
          `${kind}: ${what} has the shell box's solid edge, as wide and in its colour (--cc-well-border)`, { edge: r.edge, shell: v.shell.edge, well: v.well });
        check(r.body.top - r.head.bottom >= -tol(0.5) && r.body.top - r.head.bottom <= v.em, `${kind}: ${what} starts clear under its row, less than a line under it`, { head: r.head, body: r.body, em: v.em });
        check(!!r.out && r.out.line === 0, `${kind}: no line runs across the top of ${what} over its result`, r.out);
      }
      check(near(gaps[0], gaps[1], 1), `${kind}: the MCP call's box and the problems' box are as far under their rows as each other`, gaps);
      // CB2. The MCP call's result, its words and Request.
      const m = v.mcp;
      check(!!m.label && m.label.rect.width <= 1 && m.label.clip === 'inset(50%)' && m.label.text === 'OUT', `${kind}: the MCP call's result shows no OUT column, OUT still there to be read out`, m.label);
      check(m.pre.family === v.pageFont && m.pre.size >= v.em * 0.85 && m.pre.size <= v.em * 1.15 && m.pre.line >= m.pre.size * 1.15 && m.pre.line <= m.pre.size * 2 && m.pre.fill[3] === 0,
        `${kind}: the result is in the page's font at about the text's size on even lines, with no fill`, { pre: m.pre, pageFont: v.pageFont, em: v.em });
      check(m.textLeft - m.body.left > 0.5 && m.textLeft - m.body.left <= 2 * v.em && m.out.rect.left >= m.body.left - tol(0.5) && m.out.rect.right <= m.body.right + tol(0.5),
        `${kind}: the result is set in from the box's edge, by less than two letters, and inside the box`, { out: m.out, textLeft: m.textLeft, box: m.body, em: v.em });
      check(m.pre.text.includes('rate: 0.07'), `${kind}: the result is the tool's`, m.pre.text);
      check(Number(m.weight) >= 400 && Number(m.weight) <= 600, `${kind}: the MCP tool's words are in a regular or medium weight, not bold`, m.weight);
      if (check(!!m.req, `${kind}: the MCP row shows Request`, m.req)) {
        check(m.req.size >= v.em * 0.75 && m.req.size <= v.em + 0.05 && !m.req.cut && m.req.rect.right <= m.head.right + tol(0.5), `${kind}: Request is no larger than the text, whole, inside its row`, { req: m.req, em: v.em, head: m.head });
        check(kind === 'high-contrast' ? /underline/.test(m.req.deco) : !/underline/.test(m.req.deco), `${kind}: Request is underlined ${kind === 'high-contrast' ? '' : 'only '}in high contrast`, m.req);
      }
      if (kind === 'dark') {
        await shot('claude-call-box-01-boxes-dark', { features: ['claude-call-box'], part: EDITOR,
          expect: 'A Claude Code chat tab after one turn in Dark Modern: a Bash row "Import a missing module" with a red "Exit code 1" at its right and a box under it with the command and the Python traceback; then a row "Rates MCP · lookup rate" with "Request" at its right and a box under it listing "category: groceries", "rate: 0.07", "currency: USD", "updated: 2026-12-01" in the same proportional font as the reply text, set in a little from the box\'s left edge; then "Claude-vscode MCP · get diagnostics" with a smaller grey "bad.ts" and a box with "bad.ts" and "1:7 Error Type \'string\' is not assignable to type \'number\'. ts 2322". Every box has the same edge as the Bash box, which does not show against Dark Modern\'s page. No grey "OUT" column and no darker block inside the MCP box, and no line across the top inside the MCP box or the problems\' box.' });
      }
      // CB3. Narrowed, the words wrap rather than being cut.
      await f.evaluate(narrow, NARROW);
      const n = await until(async () => { const x = await f.evaluate(readRows); return x && x.mcp.head.width <= NARROW + 8.5 ? x : null; }, 10000, 100);
      if (check(!!n, `${kind}: the rows narrow to ${NARROW}px`, n && n.mcp.head)) {
        check(n.shell.wordLines.length >= 2 && !n.shell.cut && near(n.shell.exit.top, n.shell.words.top, 4) && n.shell.wordsText === BOX.description,
          `${kind}: the failed command's words wrap under themselves, not cut, its exit code on their first line`, { lines: n.shell.wordLines, cut: n.shell.cut, exit: n.shell.exit, words: n.shell.words });
        for (const [what, r] of [['the MCP call\'s', n.mcp], ['the problems\'', n.diag]]) {
          check(r.words.top >= r.name.bottom - 1 && near(r.words.left, r.name.left, 1) && !r.cut,
            `${kind}: ${what} words go under the tool's name, from the row's left, not cut`, { name: r.name, words: r.words, cut: r.cut, text: r.wordsText });
        }
        check(!!n.mcp.req && n.mcp.req.rect.top < n.mcp.name.bottom && n.mcp.req.rect.right <= n.mcp.head.right + 0.5 && n.mcp.req.rect.left > n.mcp.name.right,
          `${kind}: the MCP call's Request stays at the end of the row's first line`, { req: n.mcp.req, name: n.mcp.name, head: n.mcp.head });
        if (kind === 'dark') {
          await shot('claude-call-box-02-narrow-dark', { features: ['claude-call-box'], part: EDITOR,
            expect: 'The same turn with its Bash and MCP rows narrowed to about 180 pixels: the Bash row reads "Bash Import a" with "Exit code 1" at its right and "missing module" on the line under it; the MCP row reads "Rates MCP ·" with "Request" at the right end of that first line, and "lookup rate" on the next one, from the row\'s left; the problems\' row reads "Claude-vscode MCP ·" and under it "get diagnostics" with a smaller grey "bad.ts". No "…" at the end of any of these rows, no line starting with "·".' });
        }
      }
      await f.evaluate(narrow, 0);
    }
  } finally {
    if (f) await f.evaluate(narrow, 0).catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readRows, narrow };
