// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The marks on a Claude Code call's row, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-call-marks.js), as the Claude Code panel's new look draws
 * them (chat/media/claude-call-marks.css, claude-shell-failure.js; the failed output, which starts with its exit code,
 * by claude-failed-out.js; here its error part is the whole last line): a Python command that fails and a command of
 * one long line. In Dark Modern, Light Modern and Default High Contrast: the failed row's "Exit code 1" is a pill of
 * weight 500, its ends round, 12/13 of the chat's text, in the panel's failure label on its error mark (a ring of the
 * error text in high contrast); its output is three lines, the last in the error text's colour and the others not; in
 * high contrast its box's edge is the error text's colour. The long command's rows after its first start under its
 * first word, with an arrow before each; its row's "Bash" is followed by 3px and a space before "Count lines", the two
 * one run of words from the row's start, whose second line would start under "Bash". Colours as the theme's variables
 * resolve, sizes within half a pixel. The theme and the tab are put back.
 */
const common = require('./t3-replies-common');
const { OUT } = require('../helper/stand-in-turns/claude-call-marks');
const { pointerAway } = require('./pointer-away');

const THEMES = Object.freeze([['Default Dark Modern', 'vscode-dark'], ['Default Light Modern', 'vscode-light'], ['Default High Contrast', 'vscode-high-contrast']]);
const SLACK = 0.5;

/* In the page: the failed row and the long row, their parts and the inks they should be drawn in, resolved. */
function readMarks(cmds) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const probe = (css) => { const p = document.createElement('span'); p.style.cssText = `position:absolute;visibility:hidden;${css}`; p.textContent = 'x'; document.body.append(p); const s = getComputedStyle(p); const out = { color: s.color, bg: s.backgroundColor }; p.remove(); return out; };
  const err = probe('color:var(--cc-error-text)');
  const label = probe('color:var(--ef-error-label);background:color-mix(in srgb, var(--ef-error-mark) var(--share), transparent)'.replace('var(--share)', document.body.classList.contains('vscode-light') ? '15%' : '24%'));
  const row = (cmd) => [...document.querySelectorAll('#log .tool.cc-shell')].find((x) => (x.querySelector('.tool-in pre') || {}).textContent === cmd) || null;
  const chat = parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const f = row(cmds.failed);
  let failed = null;
  if (f) {
    const ex = f.querySelector('.tool-head > .exit-code');
    const es = getComputedStyle(ex);
    const b = ex.getBoundingClientRect();
    /* Each line of the output, drawn by claude-shell-failure.js or claude-failed-out.js, in the colour its words are
       drawn in: the colour of the part in the error ink when that part is the whole line (`partly` when it is less). */
    const lines = [...f.querySelectorAll('.tool-out pre > :is(.fail-line, .out-fail)')].map((s) => {
      const e = s.querySelector('.out-error');
      const whole = !!e && e.textContent === s.textContent.replace(/\n$/, '');
      return { cls: s.className, text: s.textContent, color: getComputedStyle(whole ? e : s).color, partly: !!e && !whole };
    });
    failed = { exit: { text: ex.textContent, hidden: ex.hidden, weight: es.fontWeight, size: parseFloat(es.fontSize), radius: es.borderTopLeftRadius, h: r2(b.height),
      color: es.color, bg: es.backgroundColor, outline: es.outlineColor, outlineStyle: es.outlineStyle }, lines,
    edge: getComputedStyle(f.querySelector('.tool-body')).borderTopColor, out: (f.querySelector('.tool-out pre') || {}).textContent || '' };
  }
  const l = row(cmds.long);
  let long = null;
  if (l) {
    const pre = l.querySelector('.tool-in pre');
    const ps = getComputedStyle(pre);
    const a = getComputedStyle(pre, '::after');
    const range = document.createRange();
    range.selectNodeContents(pre);
    /* Each row of the command, its top and where its words start. */
    const byTop = new Map();
    for (const x of range.getClientRects()) { const k = r2(x.top); byTop.set(k, Math.min(byTop.has(k) ? byTop.get(k) : Infinity, r2(x.left))); }
    const rects = [...byTop].sort((p, q) => p[0] - q[0]).map(([top, left]) => ({ top, left }));
    const pb = pre.getBoundingClientRect();
    const name = l.querySelector('.tool-head .tool-name').getBoundingClientRect();
    const sum = l.querySelector('.tool-head .tool-summary');
    const sr = document.createRange();
    sr.selectNodeContents(sum);
    const words = [...sr.getClientRects()][0];
    const ss = getComputedStyle(sum);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `${ss.fontWeight} ${ss.fontSize} ${getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-family') || ss.fontFamily}`;
    const space = ctx.measureText(' ').width;
    long = { cls: l.querySelector('.tool-in').className, lh: parseFloat(ps.lineHeight), padLeft: parseFloat(ps.paddingLeft), preLeft: r2(pb.left), rows: rects,
      after: { content: a.content, mask: a.maskImage || a.webkitMaskImage, bg: a.backgroundColor, width: parseFloat(a.width), top: parseFloat(a.top) },
      nameRight: r2(name.right), wordsLeft: words ? r2(words.left) : null, space: r2(space), chat,
      /* The row's name and words as one run: the lead a block from the name's start, its words inline in it, so that a
         second line of them starts under the name. */
      lead: (() => { const ld = l.querySelector('.tool-head > .tool-lead'); const b = ld.getBoundingClientRect(); return { display: getComputedStyle(ld).display, left: r2(b.left), nameLeft: r2(name.left), words: ss.display }; })() };
  }
  return { classes: [...document.body.classList], err, label, failed, long, chat };
}

const near = (a, b, d = SLACK) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call: api, check, shot, until } = t;
  const themeWas = await api('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => api('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'call-marks');
  if (!c) return;
  const cmds = { failed: OUT.failed.command, long: OUT.long.command };
  try {
    // CM1. The turn's two commands.
    await c.send('[turn:claude-call-marks] Run the two commands.');
    const ended = await c.ended(OUT.done);
    check(!!ended, 'the turn of two commands ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'a failed command and a long one');

    for (const [name, cls] of THEMES) {
      await theme(name);
      const v = await until(async () => {
        const x = await c.f.evaluate(readMarks, cmds).catch(() => null);
        return x && x.classes.includes(cls) && x.failed && x.failed.lines.length && x.long ? x : null;
      }, 20000, 200) || await c.f.evaluate(readMarks, cmds);
      const tag = name.replace(/^Default /, '');
      if (!check(v.classes.includes(cls) && !!v.failed && !!v.long, `${tag}: the page is drawn in the theme with both rows`, { classes: v.classes, failed: !!v.failed, long: !!v.long })) continue;
      const high = cls === 'vscode-high-contrast';

      // CM2. The exit code's pill.
      const e = v.failed.exit;
      check(!e.hidden && e.text === 'Exit code 1' && e.weight === '500' && near(e.size, v.chat * 12 / 13) && e.radius === `${e.size}px`,
        `${tag}: "Exit code 1" is a pill of weight 500, 12/13 of the chat's text, its ends round`, e);
      if (high) check(e.color === v.err.color && e.outline === v.err.color && e.outlineStyle === 'solid' && e.bg === 'rgba(0, 0, 0, 0)',
        `${tag}: the pill is a ring of the error text's colour around the word in that colour, with no fill`, { e, err: v.err });
      else check(e.color === v.label.color && e.bg === v.label.bg, `${tag}: the pill's word is in the failure label's colour on the error mark`, { e, label: v.label });

      // CM3. The output's lines, the last in the error ink; the box's edge in high contrast.
      const ls = v.failed.lines;
      check(ls.length === 3 && !ls.some((l) => l.partly) && ls[2].color === v.err.color && ls[0].color !== v.err.color && ls[1].color !== v.err.color,
        `${tag}: the output is three lines, only the last in the error text's colour`, { ls, err: v.err });
      check(v.failed.out === OUT.failed.output, `${tag}: the box keeps the output's words as they are, without the exit code`, v.failed.out);
      if (high) check(v.failed.edge === v.err.color, `${tag}: the failed box's edge is the error text's colour`, { edge: v.failed.edge, err: v.err });

      // CM4. The long command's rows after its first under its first word, an arrow before each.
      const L = v.long;
      const tops = [...new Set(L.rows.map((r) => r.top))];
      const first = L.rows[0];
      const later = L.rows.filter((r) => r.top > first.top);
      check(L.cls.split(' ').includes('one-line') && tops.length >= 2, `${tag}: the command of one line wraps onto more rows`, { cls: L.cls, rows: L.rows.length });
      check(later.length > 0 && later.every((r) => near(r.left, L.preLeft + L.padLeft)), `${tag}: its rows after the first start where its first word does, after "$ "`, { later, start: L.preLeft + L.padLeft });
      check(L.after.content === '""' && /svg/.test(String(L.after.mask)) && tops.length >= 2 && near(L.after.top, tops[1] - tops[0], 1),
        `${tag}: an arrow is drawn before each row after the first, from the second row down`, { after: L.after, tops });

      // CM5. "Bash" and "Count lines".
      check(L.wordsLeft != null && near(L.wordsLeft - L.nameRight, 3 + L.space),
        `${tag}: "Bash" is followed by 3px and a space in the chat's font before what the command does`, { gap: L.wordsLeft - L.nameRight, space: L.space });
      check(!!L.lead && L.lead.display === 'block' && L.lead.words === 'inline' && near(L.lead.left, L.lead.nameLeft),
        `${tag}: "Bash" and the command's description are one run of words from the row's start, so that their second line starts under "Bash"`, L.lead);
      /* The row is held narrow for a moment so that the command's description wraps and its second line starts under
         "Bash". The width that makes it wrap depends on the font, so the row is narrowed 4px at a time from its own
         width until the description takes two lines. */
      if (cls === 'vscode-dark') {
        const wrap = await c.f.evaluate((cmd) => {
          const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((x) => (x.querySelector('.tool-in pre') || {}).textContent === cmd);
          const head = r.querySelector('.tool-head');
          r.scrollIntoView({ block: 'center' });
          const range = document.createRange();
          range.selectNodeContents(head.querySelector('.tool-summary'));
          const read = () => [...range.getClientRects()].filter((x) => x.width > 0).map((x) => ({ left: Math.round(x.left * 100) / 100, top: Math.round(x.top * 100) / 100 }));
          let width = Math.floor(head.getBoundingClientRect().width);
          while (width > 40 && new Set(read().map((x) => x.top)).size < 2) { width -= 4; head.style.maxWidth = `${width}px`; }
          const name = head.querySelector('.tool-name').getBoundingClientRect();
          return { width, nameLeft: Math.round(name.left * 100) / 100, nameTop: Math.round(name.top * 100) / 100, lines: read() };
        }, OUT.long.command);
        const second = wrap.lines.filter((x) => x.top > wrap.nameTop + 2);
        check(second.length > 0 && second.every((x) => near(x.left, wrap.nameLeft)), `${tag}: held narrow, the command's description wraps onto lines that start under "Bash"`, wrap);
        await pointerAway(page, c.f, until);
        await shot('claude-call-marks-04-wrapped', { features: ['claude-bash-row-run'], part: common.EDITOR,
          expect: `A Claude Code conversation in Dark Modern with a call row held narrow: "Bash ${OUT.long.description}" on two or more short lines, every line after the first starting right under the B of "Bash", at the row's left edge. Not: the lines after the first starting under the first word after "Bash", indented.` });
        await c.f.evaluate((cmd) => { const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((x) => (x.querySelector('.tool-in pre') || {}).textContent === cmd); r.querySelector('.tool-head').style.maxWidth = ''; }, OUT.long.command);
      }

      await c.f.evaluate((cmd) => { const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((x) => (x.querySelector('.tool-in pre') || {}).textContent === cmd); r.scrollIntoView({ block: 'start' }); }, OUT.failed.command);
      await pointerAway(page, c.f, until);
      const expect = `A Claude Code conversation in ${tag}. The row "Bash Import a missing module" with a round-ended "Exit code 1" pill at its right in a soft red${high ? ' ring' : ''}; its box: "$ python3 -c ..." then "Traceback (most recent call last):", "  File ..., in <module>" and, in red, "ModuleNotFoundError: No module named 'nosuchmodule'"${high ? ', the box edged in red' : ''}. Under it "Bash Count lines" whose command "$ wc -l expenses/module_1.py ..." wraps, each row after the first starting under "wc" with a small arrow before it. Not: the exit code as a square tag, every output line in red, rows of the command starting under "$".`;
      if (cls === 'vscode-dark') await shot('claude-call-marks-01-dark', { features: ['claude-call-marks'], part: common.EDITOR, expect });
      else if (cls === 'vscode-light') await shot('claude-call-marks-02-light', { features: ['claude-call-marks'], part: common.EDITOR, expect });
      else await shot('claude-call-marks-03-high-contrast', { features: ['claude-call-marks'], part: common.EDITOR, expect });
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readMarks };
