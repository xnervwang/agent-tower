// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A call's row and box on a Claude Code page, drawn as in the Claude Code panel's new look, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-call-heads.js;
 * chat/media/claude-call-heads.js, claude-call-heads.css, tool-file-row.js), in Dark Modern and Light Modern, in an
 * editor tab:
 *   CH1 the MCP call's row: the dot at the end of the name's run, the tool's words kept together, then what the call
 *       works on in a part of its own, 3px and a space after them, 12px at 13px, weight 400, in the name's ink; the
 *       problems' row names its file the same way; the Read's folder writes its zero width space as \u{200B} in a box
 *       of the odd character's colour, its hover the same; the PowerShell call is open on its command after "> ",
 *       its output under it and Copy command on its row, as a Bash call is.
 *   CH2 narrowed to 214px, the failed command's words wrap from the row's left with its exit code at the end of the
 *       first line only; in the MCP call's row and the problems' row the tool's words stay whole on one line, after
 *       the dot where the name's line has room for them or from the row's left on the next, the dot staying at the
 *       end of the name's line, and what the call works on follows them on their line or starts the next one from the
 *       row's left; Request stays at the end of the first line, clear of the words on it.
 *   CH3 Request opened: no IN and no OUT in sight, both still read out; the input a field to a line, the names in the
 *       page's font and the quiet ink, the values in one column 2ch past the longest name, in the panel's primary ink,
 *       no colon; a copy of the input has a name, a space and its value on a line; Request's caret level with
 *       Request's words.
 *   CH4 a second turn (helper/stand-in-turns/claude-call-fields.js): a name of 17 to 28 plain ASCII characters stands
 *       in the column on a wide page, a longer one and one not plain ASCII run into their value's line; an input of 62
 *       fields shows its first 4 over "56 more fields" and Open in editor, each value on one row, the second value's
 *       new line and tab written as control pictures (" \u2424 ", "\u2409"), the count unfolding the first 60 and an
 *       ellipsis, then reading Show less, which folds them again.
 * Colours are compared as the page resolves its variables, lengths within half a pixel. The theme, the rows' widths
 * and the channel setting are put back.
 */
const { kit, sentIn } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { HEADS } = require('../helper/stand-in-turns/claude-call-heads');
const { FIELDS } = require('../helper/stand-in-turns/claude-call-fields');
const path = require('path');

const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light']]);
const NARROW = 214;
const EDITOR = '#workbench\\.parts\\.editor';
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
const same = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= 1);

/* In the page: the rows of the turn, their parts' boxes, lines and inks, and the values the page resolves its
   variables to. Null until the five rows are drawn and the turn has ended. */
function readHeads() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
  const probe = (prop, value) => { const p = document.createElement('div'); p.style.setProperty(prop, value); document.body.append(p); const v = getComputedStyle(p).getPropertyValue(prop); p.remove(); return v; };
  const rect = (e) => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const lines = (e) => { if (!e) return []; const rg = document.createRange(); rg.selectNodeContents(e); return [...rg.getClientRects()].filter((r) => r.width > 0).map((r) => ({ left: r.left, top: r.top, right: r.right })); };
  const boxes = (e) => (e ? [...e.getClientRects()].map((r) => ({ left: r.left, top: r.top, right: r.right })) : []);
  const row = (sel) => { const all = [...document.querySelectorAll(sel)].filter((r) => r.getClientRects().length); return all[all.length - 1] || null; };
  const status = document.body.dataset.status || '';
  const parts = (el) => {
    if (!el) return null;
    const head = el.querySelector(':scope > .tool-head');
    const name = head.querySelector('.tool-name');
    const summary = head.querySelector('.tool-summary');
    const about = head.querySelector('.tool-about');
    const req = head.querySelector(':scope > .tool-request');
    const caret = req && req.querySelector('.thought-caret');
    const exit = head.querySelector(':scope > .exit-code');
    const after = getComputedStyle(name, '::after');
    /* The line box of the first words in `e`. */
    const wordsOf = (e) => {
      if (!e) return null;
      const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (!n.textContent.trim()) continue;
        const rg = document.createRange();
        rg.selectNodeContents(n);
        const r = [...rg.getClientRects()].find((x) => x.width > 0);
        if (r) return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }
      return null;
    };
    return {
      classes: el.className, head: rect(head), name: rect(name), nameBoxes: boxes(name), nameLines: lines(name), nameInk: rgba(getComputedStyle(name).color),
      dot: { content: after.content, ink: rgba(after.color) },
      summary: rect(summary), summaryText: summary.textContent, summaryLines: lines(summary), together: summary.hasAttribute('data-together'),
      about: about && !about.hidden ? { rect: rect(about), text: about.textContent, size: parseFloat(getComputedStyle(about).fontSize), weight: getComputedStyle(about).fontWeight, ink: rgba(getComputedStyle(about).color) } : null,
      req: req && !req.hidden && req.getClientRects().length ? rect(req) : null, reqWords: wordsOf(req), caret: rect(caret),
      exit: exit && !exit.hidden ? rect(exit) : null,
    };
  };
  const shell = row('.tool.cc-shell.state-error');
  /* The first turn's MCP call; the second turn's calls (CH4) come after it. */
  const mcp = [...document.querySelectorAll('#log .tool.mcp-row:not(.diag-row)')].filter((r) => r.getClientRects().length)[0] || null;
  const diag = row('.tool.diag-row');
  const readRow = row('.tool[data-tool="Read"]');
  const ps = row('.tool[data-tool="PowerShell"]');
  if (!shell || !mcp || !diag || !readRow || !ps || status !== 'idle') return null;
  const dir = readRow.querySelector('.tool-dir');
  const odd = dir && dir.querySelector('[data-odd]');
  const psIn = ps.querySelector(':scope > .tool-body > .tool-in pre');
  const psOut = ps.querySelector(':scope > .tool-body > .tool-out');
  const copy = ps.querySelector(':scope > .tool-head > .tool-copy');
  const space = (() => { const s = document.createElement('span'); s.style.cssText = 'position:absolute;white-space:pre;font:inherit'; s.textContent = ' '; mcp.querySelector('.tool-lead').append(s); const w = s.getBoundingClientRect().width; s.remove(); return w; })();
  const theme = document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  return {
    theme, em: parseFloat(probe('font-size', 'var(--vscode-chat-font-size, 13px)')), space,
    quiet: rgba(probe('color', 'var(--cc-quiet, var(--at-ink-quiet))')), primary: rgba(probe('color', 'var(--cc-primary)')), oddInk: rgba(probe('color', 'var(--cc-odd-character-border)')),
    shell: parts(shell), mcp: parts(mcp), diag: parts(diag),
    folder: dir ? { title: dir.title, text: dir.textContent, odd: odd ? { text: odd.textContent, outline: getComputedStyle(odd).outlineStyle, width: parseFloat(getComputedStyle(odd).outlineWidth), ink: rgba(getComputedStyle(odd).outlineColor) } : null } : null,
    ps: { classes: ps.className, open: ps.classList.contains('open'), prompt: psIn ? getComputedStyle(psIn, '::before').content : '', command: psIn ? psIn.textContent : '', output: psOut && !psOut.hidden ? psOut.textContent : '', copy: !!copy && !copy.hidden },
  };
}

/* In the page: the input and result under the Request of the `at`-th MCP call row in the log (the last for -1), once it
   is open. Null until it is. */
function readRequest(at = -1) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
  const box = (n) => { if (!n) return null; const rg = document.createRange(); rg.selectNodeContents(n); const r = [...rg.getClientRects()].find((x) => x.width > 0); return r ? { left: r.left, right: r.right, top: r.top } : null; };
  const rows = [...document.querySelectorAll('#log .tool.mcp-row:not(.diag-row)')].filter((r) => r.getClientRects().length);
  const el = rows[at < 0 ? rows.length + at : at];
  if (!el || !el.classList.contains('req-open')) return null;
  const inBox = el.querySelector(':scope > .tool-body > .tool-in');
  const outBox = el.querySelector(':scope > .tool-body > .tool-out');
  const pre = inBox && inBox.querySelector('pre[data-fields]');
  if (!pre || inBox.hidden) return null;
  const label = (b) => { const l = b && b.querySelector(':scope > .tool-row-label'); return l ? { text: l.textContent, width: l.getBoundingClientRect().width, clip: getComputedStyle(l).clipPath } : null; };
  const mono = (() => { const s = document.createElement('span'); s.style.cssText = 'position:absolute;white-space:pre'; s.textContent = '00'; pre.append(s); const w = s.getBoundingClientRect().width; s.remove(); return w; })();
  const fields = [...pre.querySelectorAll(':scope > .field:not(.field-more)')].map((f) => {
    const n = f.querySelector('.field-name');
    const words = n.firstElementChild;
    const value = f.lastChild && f.lastChild.nodeType === 3 ? f.lastChild : null;
    return { name: words.textContent, value: value ? value.textContent : '', shown: f.getClientRects().length > 0, past: f.hasAttribute('data-past'), one: f.hasAttribute('data-one'),
      height: f.getBoundingClientRect().height, row: parseFloat(getComputedStyle(f).lineHeight),
      nameBox: box(words), valueBox: box(value), nameInk: rgba(getComputedStyle(n).color), valueInk: rgba(getComputedStyle(f).color), nameFont: getComputedStyle(words).fontFamily };
  });
  const foot = inBox.querySelector(':scope > .in-foot');
  const sel = getSelection();
  sel.removeAllRanges();
  const rg = document.createRange();
  rg.selectNodeContents(pre);
  sel.addRange(rg);
  const copied = sel.toString();
  sel.removeAllRanges();
  return { inLabel: label(inBox), outLabel: label(outBox), outText: outBox ? outBox.textContent : '', mono, fields, copied, text: pre.textContent,
    more: !!pre.querySelector(':scope > .field-more') && pre.querySelector(':scope > .field-more').getClientRects().length > 0,
    foot: foot && !foot.hidden ? [...foot.children].map((b) => b.textContent) : null,
    pageFont: (() => { const p = document.createElement('div'); p.style.fontFamily = 'var(--at-page-font)'; document.body.append(p); const v = getComputedStyle(p).fontFamily; p.remove(); return v; })() };
}

/* In the page: the turn's rows narrowed to `w` pixels (0 to put them back). */
function narrow(w) {
  for (const el of document.querySelectorAll('#log .tool')) el.style.maxWidth = w ? `${w}px` : '';
  return true;
}

async function run(t) {
  const { page, check, shot, until, folder, root, call } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const log = path.join(root, 'claude-call-heads.jsonl');
  let id = '';
  let f = null;
  try {
    await theme(THEMES[0][0]);
    await k.standIn('Stand-in call heads', 'claude-call-heads', log);
    await k.trust(folder);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, '[turn:claude-call-heads] heads');
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-call-heads]'))), 'the message goes to the stand-in program', sentIn(log));
    for (const [name, kind] of THEMES) {
      await theme(name);
      const v = await until(async () => { const x = await f.evaluate(readHeads); return x && x.theme === kind ? x : null; }, 60000, 300);
      if (!check(!!v, `${kind}: the turn draws the failed command, the MCP call, the problems, the Read and the PowerShell call`, v || await f.evaluate(readHeads))) continue;
      // CH1. The rows' words on a wide page.
      const m = v.mcp;
      check(m.dot.content.includes('·') && same(m.dot.ink, v.quiet), `${kind}: the MCP call's dot ends the name's run, in the quiet ink`, m.dot);
      check(m.summaryText === 'lookup rate' && m.together, `${kind}: the words of the MCP call's tool are a run of their own, kept together`, { text: m.summaryText, together: m.together });
      check(!!m.about && m.about.text === HEADS.mcpInput.query && near(m.about.size, v.em * 12 / 13, 0.05) && m.about.weight === '400' && same(m.about.ink, m.nameInk) && same(m.about.ink, v.quiet),
        `${kind}: what the MCP call works on is a part of its own, 12px at 13px, weight 400, in the name's quiet ink`, { about: m.about, name: m.nameInk, quiet: v.quiet });
      check(!!m.about && near(m.about.rect.left - m.summary.right, 3 + v.space), `${kind}: it starts 3px and a space after the tool's words`, { about: m.about && m.about.rect, words: m.summary, space: v.space });
      const d = v.diag;
      check(d.summaryText === 'get diagnostics' && !!d.about && d.about.text === HEADS.diagFile && d.dot.content.includes('·'), `${kind}: the problems' row names its file apart from "get diagnostics"`, { text: d.summaryText, about: d.about, dot: d.dot });
      const fo = v.folder;
      check(!!fo && fo.text === 'notes\\u{200B}dir' && fo.title === 'notes\\u{200B}dir', `${kind}: the Read's folder writes its zero width space as \\u{200B}, its hover too`, fo);
      check(!!fo && !!fo.odd && fo.odd.text === '\\u{200B}' && fo.odd.outline === 'solid' && near(fo.odd.width, 1) && same(fo.odd.ink, v.oddInk),
        `${kind}: the escape is in a 1px box of the odd character's colour`, { odd: fo && fo.odd, ink: v.oddInk });
      check(v.ps.classes.includes('cc-shell') && v.ps.open && v.ps.prompt === '"> "' && v.ps.command === HEADS.psCommand && v.ps.output.includes('Hello from PowerShell') && v.ps.copy,
        `${kind}: the PowerShell call is open on its command after "> " and its output, Copy command on its row, as a Bash call is`, v.ps);
      if (kind === 'dark') {
        await f.evaluate(() => { const r = document.querySelector('#log .tool.cc-shell.state-error'); if (r) (r.previousElementSibling || r).scrollIntoView({ block: 'start' }); });
        await shot('claude-call-heads-01-wide-dark', { features: ['claude-call-heads'], part: EDITOR,
          expect: 'A Claude Code chat tab after one turn in Dark Modern: a Bash row "Import a module that is not installed to see how a failed command reads" with a red "Exit code 1" pill at its right and its box; the row "Rates MCP · lookup rate" with a smaller grey "groceries" after it and "Request" at the right, its box with three result lines; the row "Claude-vscode MCP · get diagnostics" with a smaller grey "src/bad.ts" after it and its box with one problem; a Read row "todo.txt notes\\u{200B}dir" where "\\u{200B}" is drawn in a thin amber box; a PowerShell row "List the source folder" open on a box with "> Get-ChildItem src" and the lines "Hello from PowerShell", "sum.js", "table.js". No bare invisible gap in the folder, no "$" before the PowerShell command, no closed PowerShell row.' });
      }
      // CH2. Narrowed.
      await f.evaluate(narrow, NARROW);
      const n = await until(async () => { const x = await f.evaluate(readHeads); return x && x.mcp.head.right - x.mcp.head.left <= NARROW + 30 ? x : null; }, 10000, 100);
      if (check(!!n, `${kind}: the rows narrow to ${NARROW}px`, n && n.mcp.head)) {
        const s = n.shell;
        const sl = s.summaryLines;
        check(sl.length >= 3 && near(sl[1].left, s.name.left) && near(sl[2].left, s.name.left), `${kind}: the failed command's words wrap from the row's left, under its name`, { lines: sl, name: s.name });
        check(!!s.exit && sl.length >= 2 && s.exit.bottom <= sl[1].top + 1 && s.exit.left > sl[0].right && sl[1].right > s.exit.left,
          `${kind}: its exit code is at the end of the first line only, the lines under it reaching past it`, { exit: s.exit, lines: sl });
        /* Where a part goes once the row is narrow: after the part before it on that part's line, or on a line of its
           own under it from the row's left. Which of the two depends on the fonts' widths (a narrower font keeps the
           tool's words on the name's line), so either passes; a part split over two lines, starting a line anywhere but
           the row's left or drawn over the part before it does not. */
        const follows = (p, before, left) => (near(p.top, before.top, 4) && p.left >= before.right - 0.5) || (p.top > before.top + 5 && near(p.left, left));
        for (const [what, r] of [['the MCP call\'s', n.mcp], ['the problems\'', n.diag]]) {
          /* The name's boxes are on one line (its words and the dot after them may each have a box of their own). */
          const name = { left: r.name.left, top: r.nameBoxes.length ? r.nameBoxes[0].top : NaN, right: Math.max(...r.nameBoxes.map((b) => b.right)) };
          check(r.nameBoxes.length >= 1 && r.nameBoxes.every((b) => near(b.top, name.top)) && r.summaryLines.length === 1 && follows(r.summary, name, r.name.left),
            `${kind}: ${what} tool's words stay whole on one line, after the dot or from the row's left on the next line, the dot staying at the end of the name's line`, { name: r.nameBoxes, words: r.summary, lines: r.summaryLines });
          check(!!r.about && follows(r.about.rect, r.summary, r.name.left), `${kind}: what ${what === 'the MCP call\'s' ? 'it works on' : 'they are asked for'} follows the tool's words on their line, or starts the next one from the row's left`, { about: r.about, words: r.summary });
        }
        /* Request on the first line, after any of the row's words on that line, and inside the row. */
        const m = n.mcp;
        const firstRight = Math.max(m.name.right, near(m.summary.top, m.name.top, 4) ? m.summary.right : -Infinity,
          !!m.about && near(m.about.rect.top, m.name.top, 4) ? m.about.rect.right : -Infinity);
        check(!!m.req && m.req.top < m.name.bottom && m.req.bottom > m.name.top && m.req.left >= firstRight && m.req.right <= m.head.right + 0.5,
          `${kind}: the MCP call's Request stays at the end of the first line, clear of the words on it`, { req: m.req, name: m.name, words: m.summary, about: m.about && m.about.rect, head: m.head });
        if (kind === 'dark') {
          await f.evaluate(() => { const r = document.querySelector('#log .tool.cc-shell.state-error'); if (r) (r.previousElementSibling || r).scrollIntoView({ block: 'start' }); });
          await shot('claude-call-heads-02-narrow-dark', { features: ['claude-call-heads'], part: EDITOR,
            expect: 'The same turn with its rows narrowed to about 214 pixels: the Bash row reads "Bash Import a" with the red "Exit code 1" at the right of that first line, then "module that is not installed to see", "how a failed command reads" on lines starting under "Bash", the second line reaching past where the pill starts; the MCP row reads "Rates MCP ·" with "Request" at the right end, then "lookup rate groceries" on the next line from the row\'s left (with a narrower font "Rates MCP · lookup rate" and "Request" on the first line, "groceries" on the next); the problems\' row reads "Claude-vscode MCP ·" and then "get diagnostics src/bad.ts". No "…", no line that starts with "·", no words split between "lookup" and "rate", nothing drawn over "Request".' });
        }
      }
      await f.evaluate(narrow, 0);
      // CH3. Request opened, once, in the first theme.
      if (kind === 'dark') {
        await f.click('#log .tool.mcp-row:not(.diag-row) .tool-request');
        const r = await until(() => f.evaluate(readRequest, -1), 10000, 100);
        if (check(!!r, `${kind}: Request opens the MCP call's input as fields`, r)) {
          for (const [what, l] of [['IN', r.inLabel], ['OUT', r.outLabel]]) {
            check(!!l && l.text === what && l.width <= 1 && l.clip === 'inset(50%)', `${kind}: no ${what} in sight, ${what} still read out`, l);
          }
          check(r.fields.map((x) => [x.name, x.value]).join('|') === 'query,groceries|region,us-west|limit,3' && !r.text.includes(':'),
            `${kind}: the input is a field to a line, its name and its value, no colon`, r.fields.map((x) => [x.name, x.value]));
          const widest = Math.max(...r.fields.map((x) => x.nameBox.right));
          check(r.fields.every((x) => near(x.valueBox.left, r.fields[0].valueBox.left)) && near(r.fields[0].valueBox.left - widest, r.mono),
            `${kind}: the values are in one column 2ch past the longest name`, { fields: r.fields.map((x) => [x.nameBox, x.valueBox]), twoCh: r.mono });
          check(r.fields.every((x) => same(x.nameInk, v.quiet) && x.nameFont === r.pageFont && same(x.valueInk, v.primary)),
            `${kind}: the names are in the page's font and the quiet ink, the values in the panel's primary ink`, { fields: r.fields.map((x) => [x.nameInk, x.nameFont, x.valueInk]), quiet: v.quiet, primary: v.primary, pageFont: r.pageFont });
          check(r.copied === 'query groceries\nregion us-west\nlimit 3', `${kind}: a copy of the input has a name, a space and its value on a line`, r.copied);
          check(r.outText.includes('rate: 0.07'), `${kind}: the result is under the input`, r.outText);
          const h = await f.evaluate(readHeads);
          /* Level with Request's words: the caret's middle within 2px of theirs (it sits 1px lower, and the fonts' line
             boxes differ by a pixel or two from one system to another), and its top not above the first line's words. */
          const hc = h && h.mcp.caret, hw = h && h.mcp.reqWords, hl = h && h.mcp.nameLines[0];
          check(!!hc && !!hw && !!hl && near((hc.top + hc.bottom) / 2, (hw.top + hw.bottom) / 2, 2) && hc.top >= Math.min(hw.top, hl.top) - 0.5,
            `${kind}: Request's caret is level with its words, the caret's middle within 2px of theirs`, h && { caret: hc, words: hw, name: hl });
          await pointerAway(page, f, until);
          await f.evaluate(() => { const x = document.querySelector('#log .tool.mcp-row'); if (x) (x.previousElementSibling || x).scrollIntoView({ block: 'start' }); });
          await shot('claude-call-heads-03-request-dark', { features: ['claude-call-heads'], part: EDITOR,
            expect: 'The MCP row "Rates MCP · lookup rate groceries" with "Request" and a caret turned down at its right; under it one box: three lines "query groceries", "region us-west", "limit 3" with the names in grey proportional type and the values in brighter monospace lined up in one column, a thin line, then "category: groceries", "rate: 0.07", "currency: USD" in the reply\'s proportional font. No grey "IN" or "OUT" on the box\'s left, no colon after the names.' });
        }
        // CH4. Names too long for the column, and an input with more fields than the panel lists.
        const before = await f.evaluate(() => document.querySelectorAll('#log .tool.mcp-row:not(.diag-row)').length);
        const sent = await k.send(f, log, '[turn:claude-call-fields] fields');
        const all = await until(async () => { const x = await f.evaluate(() => ({ n: document.querySelectorAll('#log .tool.mcp-row:not(.diag-row)').length, idle: document.body.dataset.status === 'idle' })); return sent && x.idle && x.n >= before + 4 ? x.n : null; }, 60000, 300);
        if (check(!!all, `${kind}: the second turn draws four more MCP calls`, all)) {
          for (const at of [all - 2, all - 1]) {
            await f.evaluate((i) => { const r = [...document.querySelectorAll('#log .tool.mcp-row:not(.diag-row)')][i]; r.scrollIntoView({ block: 'center' }); r.querySelector('.tool-request').click(); }, at);
          }
          const names = await until(() => f.evaluate(readRequest, all - 2), 10000, 100);
          if (check(!!names && names.fields.length === 4, `${kind}: the input of four fields lists them all`, names)) {
            const [q, wide, far, odd] = names.fields;
            check(!q.past && wide.past && far.past && odd.past && near(wide.valueBox.left, q.valueBox.left),
              `${kind}: a name of 17 to 28 plain ASCII characters stands in the column where the page is wide, its value in the column`, { q, wide });
            check(far.valueBox.left > far.nameBox.right && far.valueBox.left > q.valueBox.left + 20 && odd.valueBox.left < q.valueBox.left - 20 && odd.valueBox.left > odd.nameBox.right,
              `${kind}: a longer name, and one not plain ASCII, run into their values' line, out of the column`, { far, odd, q });
          }
          const lots = await until(() => f.evaluate(readRequest, all - 1), 10000, 100);
          if (check(!!lots && lots.fields.length === 60, `${kind}: an input of 62 fields lists the first 60`, lots && lots.fields.length)) {
            check(lots.fields.filter((x) => x.shown).length === 4 && !lots.more && JSON.stringify(lots.foot) === JSON.stringify(['56 more fields', 'Open in editor']),
              `${kind}: it shows the first 4 over "56 more fields" and Open in editor`, { shown: lots.fields.filter((x) => x.shown).map((x) => x.name), foot: lots.foot });
            const two = lots.fields[1];
            check(lots.fields.every((x) => x.one) && two.value === FIELDS.lots.field2.replace('\n', ' \u2424 ').replace('\t', '\u2409') && two.height <= two.row + 0.5,
              `${kind}: each value on one row, the second value's new line and tab written as control pictures`, { value: two.value, height: two.height, row: two.row });
            await f.evaluate(() => { const r = [...document.querySelectorAll('#log .tool.mcp-row:not(.diag-row)')].pop(); r.scrollIntoView({ block: 'start' }); });
            await pointerAway(page, f, until);
            await shot('claude-call-heads-05-fields-dark', { features: ['claude-call-heads'], part: EDITOR,
              expect: 'Two MCP rows "Rates MCP · lookup rate" open under Request: the first box lists "query groceries" and "include_archived_rates true" with their values in one column, "a_name_far_too_long_for_any_column x" with its value right after the long name, and "r\u00e9gion ouest" with its value right after the name; the second lists "field1 value 1", then "field2 a value long enough to need more than one row" on a single row ending in "\u2424 \u2409and a second line" (or cut short with "\u2026" where it does not fit), then "field3 value 3" and "field4 value 4", over "56 more fields" with a caret at the left and "Open in editor" at the right. No colon after any name.' });
            await f.evaluate(() => [...document.querySelectorAll('#log .tool.mcp-row:not(.diag-row)')].pop().querySelector('.in-foot .out-more').click());
            const open = await until(async () => { const x = await f.evaluate(readRequest, all - 1); return x && x.fields.every((y) => y.shown) ? x : null; }, 5000, 100);
            check(!!open && open.more && open.foot && open.foot[0] === 'Show less', `${kind}: its count unfolds all 60 and the ellipsis, and reads Show less`, open && { foot: open.foot, more: open.more });
            await f.evaluate(() => [...document.querySelectorAll('#log .tool.mcp-row:not(.diag-row)')].pop().querySelector('.in-foot .out-more').click());
            const shut = await until(async () => { const x = await f.evaluate(readRequest, all - 1); return x && x.fields.filter((y) => y.shown).length === 4 ? x : null; }, 5000, 100);
            check(!!shut && shut.foot && shut.foot[0] === '56 more fields', `${kind}: Show less folds them again`, shut && shut.foot);
          }
        }
      }
      if (kind === 'light') {
        await f.evaluate(() => { const r = document.querySelector('#log .tool.cc-shell.state-error'); if (r) (r.previousElementSibling || r).scrollIntoView({ block: 'start' }); });
        await shot('claude-call-heads-04-wide-light', { features: ['claude-call-heads'], part: EDITOR,
          expect: 'The same turn in Light Modern: the MCP row "Rates MCP · lookup rate" with the smaller grey "groceries" after it, its box open on the fields and the result; the problems\' row with the smaller grey "src/bad.ts"; the Read row\'s "\\u{200B}" in a thin dark amber box; the PowerShell box with "> Get-ChildItem src". No dark page.' });
      }
    }
  } finally {
    if (f) await f.evaluate(narrow, 0).catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readHeads, readRequest, narrow };
