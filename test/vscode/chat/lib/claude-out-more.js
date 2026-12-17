// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command output's foot and PowerShell output on a Claude Code page, for test/vscode/chat/run.js on the stand-in
 * claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-out-more.js), as the Claude Code panel's new
 * look draws them (chat/media/claude-out-lines.js, claude-out-fold.css). In Dark Modern, Light Modern and Default High
 * Contrast: a listing's twelve lines show five, then 3px under them a row a row and a half of its font high with
 * "7 more lines" and Open in editor; the count under the pointer takes the text colour and no fill, in high contrast a
 * dashed line 1px inside it. A PowerShell listing of twelve lines folds the same way; a PowerShell script of twelve lines
 * folds over its middle with "4 more lines". A copy of the listing's box has its twelve lines; a press of its count shows
 * them all, Show less and Open in editor under them. The theme is put back.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { OUT } = require('../helper/stand-in-turns/claude-out-more');
const { pointerAway } = require('./pointer-away');

const THEMES = Object.freeze([['Default Dark Modern', 'vscode-dark'], ['Default Light Modern', 'vscode-light'], ['Default High Contrast', 'vscode-high-contrast']]);
/* How far a measured size may be from the expected one. */
const SLACK = 0.5;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out, an edge a whole number
   of screen pixels (screen-px.js). */
let PX = 1;
const COPY_KEY = process.platform === 'darwin' ? 'Meta+C' : 'Control+C';
const COPIED_EOL = process.platform === 'win32' ? '\r\n' : '\n';
const call = (key) => OUT.calls.find((c) => c.key === key);
const linesOf = (key) => call(key).output.split('\n');
const near = (a, b, d = SLACK) => SP.near(a, b, PX, d);
/* Whether a computed outline (its style and width) is a dashed one of 1px as a screen of pixel `px` draws it. */
const dashedHairline = (o, px) => { const m = /^dashed ([0-9.]+)px$/.exec(String(o || '')); return !!m && SP.isEdge(Number(m[1]), 1, px); };
/* The height of the count under a box, its words `size` high: a row and a half of them and 8px, 3px over and under
   its words inside a 1px edge that shows nothing (claude-row-look.css), the edge as a screen of pixel `px` draws it. */
const footMoreHigh = (size, px) => 1.5 * size + 6 + 2 * SP.edge(1, px);

/* In the page: each call's box whose output starts with one of `firsts`, its lines, its row of a fold, its foot with
   the place of its count, and the theme's text colour resolved. */
function readMore(firsts) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { const b = e.getBoundingClientRect(); return { top: r2(b.top), bottom: r2(b.bottom), left: r2(b.left), h: r2(b.height) }; };
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--vscode-foreground);outline:1px solid var(--vscode-focusBorder)';
  document.body.append(probe);
  const vars = { fg: getComputedStyle(probe).color, focus: getComputedStyle(probe).outlineColor };
  probe.remove();
  const chat = parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const out = {};
  for (const pre of document.querySelectorAll('#log .tool .tool-out pre')) {
    const first = firsts.find((f) => pre.textContent.startsWith(f));
    if (!first || !shown(pre)) continue;
    const lines = [...pre.children].filter((s) => s.classList.contains('out-line') && shown(s));
    const foot = pre.closest('.tool-out').querySelector('.out-foot');
    const more = foot && foot.querySelector('.out-more');
    out[first] = {
      text: lines.map((s) => s.textContent.replace(/\n$/, '')),
      fold: !!pre.querySelector('.out-fold'),
      foldMore: (pre.querySelector('.out-fold .out-more') || {}).textContent || '',
      rest: [...pre.querySelectorAll('.out-rest')].map((e) => ({ hidden: !!e.hidden, text: e.textContent })),
      last: lines.length ? box(lines[lines.length - 1]) : null,
      foot: foot && shown(foot) ? { ...box(foot), words: [...foot.children].filter(shown).map((b) => b.textContent) } : null,
      more: shown(more) ? { ...box(more), color: getComputedStyle(more).color, fill: getComputedStyle(more).backgroundColor,
        outline: `${getComputedStyle(more).outlineStyle} ${getComputedStyle(more).outlineWidth}`, outlineColor: getComputedStyle(more).outlineColor,
        size: parseFloat(getComputedStyle(more).fontSize) } : null,
    };
  }
  return { classes: [...document.body.classList], chat, vars, out };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call: api, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await api('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => api('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'out-more');
  if (!c) return;
  const firsts = OUT.calls.map((x) => linesOf(x.key)[0]);
  const [fList, fPsList, fPsRun] = firsts;
  try {
    // OM1. The turn's three calls, each with its box.
    await c.send('[turn:claude-out-more] Run the three commands.');
    const ended = await c.ended(OUT.done);
    check(!!ended, 'the turn of three calls ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the boxes of three calls');
    /* A PowerShell call's row opens on a press of its head, as any call's that is not Bash's. */
    await c.f.evaluate(() => { for (const t of document.querySelectorAll('#log .tool.tl:not(.open):not(.cc-shell)')) { const h = t.querySelector('.tool-head'); if (h) h.click(); } });

    for (const [name, cls] of THEMES) {
      await theme(name);
      const v = await until(async () => {
        const x = await c.f.evaluate(readMore, firsts).catch(() => null);
        return x && x.classes.includes(cls) && Object.keys(x.out).length === OUT.calls.length ? x : null;
      }, 20000, 200) || await c.f.evaluate(readMore, firsts);
      const tag = name.replace(/^Default /, '');
      if (!check(v.classes.includes(cls), `${tag}: the page is drawn in the theme`, v.classes)) continue;

      // OM2. The listing's foot: 3px under its last line, a row and a half of its font high, the count 3px over and under it.
      const l = v.out[fList];
      if (!check(!!l && l.text.length === 5 && !!l.foot && !!l.more, `${tag}: the listing shows five lines over its count`, l)) continue;
      check(l.foot.words.join('|') === '7 more lines|Open in editor', `${tag}: "7 more lines" and Open in editor under the box`, l.foot.words);
      /* The count's words 4px inside its button (3px padding and a 1px edge that shows nothing), as the panel's. */
      check(near(l.more.top + 4, l.last.bottom + 3), `${tag}: the count's row 3px under the last line`, { more: l.more.top, last: l.last.bottom });
      check(near(l.more.size, 0.85 * v.chat) && near(l.more.h, footMoreHigh(l.more.size, PX)), `${tag}: the count's row a row and a half of its font high, the font 0.85 of the chat's`, { h: l.more.h, size: l.more.size, chat: v.chat });
      check(near(l.foot.bottom, l.more.bottom - 4), `${tag}: the count's button 4px under the foot's row`, { more: l.more, foot: l.foot });

      // OM3. The count under the pointer: the text colour, no fill; in high contrast a dashed line inside it.
      await c.f.evaluate((first) => { const pre = [...document.querySelectorAll('#log .tool .tool-out pre')].find((p) => p.textContent.startsWith(first)); pre.closest('.tool').scrollIntoView({ block: 'center' }); }, fList);
      /* The listing's is the first count under a box in the conversation. */
      await c.f.locator('#log .tool .tool-out .out-foot > .out-more:not([hidden])').first().hover();
      const hov = await until(async () => { const x = (await c.f.evaluate(readMore, firsts)).out[fList]; return x && x.more && x.more.color === v.vars.fg ? x : null; }, 5000, 50) || (await c.f.evaluate(readMore, firsts)).out[fList];
      const high = cls === 'vscode-high-contrast';
      check(hov.more.color === v.vars.fg && /rgba\(0, 0, 0, 0\)|transparent/.test(hov.more.fill), `${tag}: the count under the pointer takes the text colour and no fill`, hov.more);
      check(high ? dashedHairline(hov.more.outline, PX) && hov.more.outlineColor === v.vars.focus : hov.more.outline.startsWith('none'),
        `${tag}: ${high ? 'a dashed line 1px inside it in the focus colour' : 'no line about it'}`, { more: hov.more, vars: v.vars });
      if (cls === 'vscode-dark') {
        await shot('claude-out-more-01-dark-hover', { features: ['claude-out-more'], part: common.EDITOR,
          expect: 'A Claude Code conversation in Dark Modern. The box of "cat twelve.txt": "row 1 of 12 prints a few words" to "row 5 of 12 …", under them "7 more lines" with a small down arrow under the pointer in the bright text colour, and "Open in editor" underlined at the right. Not: a filled pill behind "7 more lines", a gap of a whole row between the last line and the count.' });
      } else if (high) {
        await shot('claude-out-more-02-high-contrast-hover', { features: ['claude-out-more'], part: common.EDITOR,
          expect: 'The same conversation in Default High Contrast: "7 more lines" under the pointer underlined, with a dashed line in the focus colour about it. Not: a filled pill behind it.' });
      }
      await pointerAway(page, c.f, until);

      // OM4. PowerShell: a listing folds under its count, a script over its middle.
      const pl = v.out[fPsList];
      check(!!pl && pl.text.join('\n') === linesOf('ps-list').slice(0, 5).join('\n') && !pl.fold && !!pl.foot && pl.foot.words.join('|') === '7 more lines|Open in editor',
        `${tag}: a PowerShell listing of twelve lines shows five over "7 more lines"`, pl);
      const pr = v.out[fPsRun];
      const run12 = linesOf('ps-run');
      check(!!pr && pr.fold && pr.foldMore === '4 more lines' && pr.text.join('\n') === [...run12.slice(0, 3), ...run12.slice(7)].join('\n'),
        `${tag}: a PowerShell script of twelve lines shows three, "4 more lines" and the last five`, pr);
    }

    // OM5. A copy of the listing's box has its twelve lines.
    await theme('Default Dark Modern');
    await until(() => c.f.evaluate(() => document.body.classList.contains('vscode-dark')), 20000, 200);
    const restOk = (await c.f.evaluate(readMore, firsts)).out[fList];
    check(!!restOk && restOk.rest.length === 1 && restOk.rest[0].hidden && restOk.rest[0].text === linesOf('listing').slice(5).join('\n'),
      'the listing\'s seven lines left out are held hidden in its box', restOk && restOk.rest);
    await c.f.evaluate((first) => {
      const pre = [...document.querySelectorAll('#log .tool .tool-out pre')].find((p) => p.textContent.startsWith(first));
      if (document.activeElement) document.activeElement.blur();
      const range = document.createRange();
      range.selectNodeContents(pre);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }, fList);
    await api('await vscode.env.clipboard.writeText(""); return true;');
    await page.keyboard.press(COPY_KEY);
    const copied = await until(async () => { const x = await api('return vscode.env.clipboard.readText();'); return x ? x : null; }, 5000, 100);
    check(copied === linesOf('listing').join(COPIED_EOL), 'a copy of the listing\'s box has its twelve lines', JSON.stringify(copied));
    const rehidden = await until(async () => { const x = (await c.f.evaluate(readMore, firsts)).out[fList]; return x && x.rest[0] && x.rest[0].hidden && x.text.length === 5 ? true : null; }, 5000, 50);
    check(!!rehidden, 'and its seven lines are hidden again after it', rehidden);
    await c.f.evaluate(() => getSelection().removeAllRanges());

    // OM6. A press of the listing's count shows its seven lines left out, the twelve taking fewer rows than its cap of 44.
    await c.f.locator('#log .tool .tool-out .out-foot > .out-more:not([hidden])').first().click();
    const opened = await until(async () => { const x = (await c.f.evaluate(readMore, firsts)).out[fList]; return x && x.text.length === 12 ? x : null; }, 5000, 50);
    check(!!opened && opened.text.join('\n') === call('listing').output && opened.rest.length === 0 && opened.foot && opened.foot.words.join('|') === 'Show less|Open in editor',
      'a press of the listing\'s count shows its twelve lines, Show less and Open in editor under them', opened);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readMore, dashedHairline, footMoreHigh };
