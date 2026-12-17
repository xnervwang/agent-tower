// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the second answer of Claude Code's request card shortens a long rule's name, for test/vscode/chat/run.js on the
 * stand-in claude program (helper/stand-in-turns/claude-rule-name-cut.js): a Bash request whose rule is a python3 -c
 * command of 171 characters, the card 314 and 230 pixels wide, in Dark Modern and Light Modern. As the Claude Code
 * panel's new look shortens and breaks it (media/claude-rule-name.js, media/claude-name-breaks.js):
 *   the name      "Yes, allow " then the command's first 28 and last 22 characters with " … " between them, in bold, the
 *                 command in full its tooltip, marked long so that it runs on with the words around it
 *   its words     each word of up to 14 characters, the "…" among them, on one line, and the first end's last word kept
 *                 whole on one line
 *   the answer    its lines one line height apart, none past its words' right edge, the name short of the arrow at the
 *                 answer's end, "for this project (just you)" after the name
 *   the ink       the name in the strong ink the theme gives (--at-ink-strong)
 * Every length within half a pixel. The theme, the layout, the place the grant is kept in, the channel setting and the
 * tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { CUT } = require('../helper/stand-in-turns/claude-rule-name-cut');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-rule-name-cut] Print the two words.';
const WIDTHS = Object.freeze([314, 230]);
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
const PLACE = 'this project (just you)';
/* Where the page keeps the place last chosen for a grant (media/chat.js keptPlace). */
const PLACE_KEY = 'agent-tower-claude-permission-destination';

/* In the page, once two frames have been drawn: the open request card's width, the second answer's lines and the box
   of its words, its bold name with its words kept whole and its lines, the arrow, and the strong ink resolved. */
async function readCut() {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const card = [...document.querySelectorAll('.permission:not(.settled)')].find(vis);
  if (!card) return null;
  /* The lines `el`'s text is drawn on, each with its text, its middle and its right edge. */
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
    return out.map((l) => ({ text: l.text.trim(), right: l.right, mid: l.mid }));
  };
  const answer = card.querySelectorAll('.perm-actions > button[data-decision]')[1];
  if (!answer) return { card: card.getBoundingClientRect().width, innerWidth };
  const words = answer.querySelector('.perm-words');
  const bold = words && words.querySelector('b');
  const arrow = answer.querySelector('.perm-more');
  const wc = getComputedStyle(words), wb = words.getBoundingClientRect();
  const kept = bold ? [...bold.querySelectorAll('.cc-rule-word, .cc-rule-row')].map((s) => {
    const c = getComputedStyle(s);
    return { text: s.textContent, cls: s.className, display: c.display, whiteSpace: c.whiteSpace, rects: s.getClientRects().length };
  }) : [];
  const probe = document.createElement('span');
  probe.style.color = 'var(--at-ink-strong)';
  card.appendChild(probe);
  const strong = getComputedStyle(probe).color;
  probe.remove();
  return {
    card: card.getBoundingClientRect().width, innerWidth,
    words: { right: wb.right - parseFloat(wc.paddingRight), lineHeight: parseFloat(wc.lineHeight), lines: linesOf(words) },
    bold: bold ? { text: bold.textContent, title: bold.title, long: bold.hasAttribute('data-long'), display: getComputedStyle(bold).display,
      color: getComputedStyle(bold).color, lines: linesOf(bold), right: Math.max(...[...bold.getClientRects()].map((r) => r.right)), kept } : null,
    arrow: arrow && vis(arrow) ? arrow.getBoundingClientRect().left : null,
    answerTitle: answer.title,
    strong,
  };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const r2 = (v) => Math.round(v * 100) / 100;
const bare = (s) => s.replace(/\s+/g, '');

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (sizes) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: arg.map((size) => ({ size })) }); return true;', sizes);
  const log = path.join(root, 'claude-rule-name-cut.jsonl');
  let id = '', f = null, placeWas;
  try {
    await k.standIn('Stand-in rule name cut', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The grant kept in the project's local settings, the place the request suggests, whatever an earlier step chose. */
    placeWas = await f.evaluate((key) => { const v = localStorage.getItem(key); localStorage.setItem(key, 'localSettings'); return v; }, PLACE_KEY);

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-rule-name-cut]'))), 'the message goes to the stand-in program', sentIn(log));
    const first = await until(async () => { const x = await f.evaluate(readCut); return x && x.bold ? x : null; }, 30000, 300);
    if (!check(!!first, 'the turn asks to run the command, its card naming the rule in its second answer', first || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    const margin = first.innerWidth - first.card;

    /* The chat's group as wide as makes its card `w` wide, an empty group beside it taking the rest of the editor area;
       once the page is that wide, the group is put right by what the card still misses. */
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    const widen = async (w) => {
      const put = async (left) => {
        await layout([left, Math.max(1, area - left)]);
        return until(async () => { const x = await f.evaluate(readCut); return x && Math.abs(x.innerWidth - left) <= 3 ? x : null; }, 10000, 200);
      };
      const got = await put(w + margin);
      if (!got || near(got.card, w, 1)) return got;
      return put(w + margin + (w - got.card));
    };

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      for (const w of WIDTHS) {
        await widen(w);
        const x = await f.evaluate(readCut);
        const at = `${name}, the card ${w}px wide`;
        if (!check(!!x && !!x.bold && near(x.card, w, 1), `${at}: the card is ${w} pixels wide`, x && { card: x.card, innerWidth: x.innerWidth })) continue;
        check(x.bold.text === CUT.shown && x.bold.title === CUT.command && x.answerTitle === '',
          `${at}: the rule's name reads its first 28 and last 22 characters with " … " between them, "${CUT.shown}", the command in full its tooltip and the answer none of its own`,
          { text: x.bold.text, title: x.bold.title, answerTitle: x.answerTitle });
        check(x.bold.long && x.bold.display === 'inline', `${at}: the name is marked long and runs on with the words around it`, { long: x.bold.long, display: x.bold.display });
        check(bare(x.words.lines.map((l) => l.text).join('')) === bare(`Yes, allow ${CUT.shown} for ${PLACE}`),
          `${at}: the answer reads "Yes, allow", the name, then "for ${PLACE}"`, x.words.lines.map((l) => l.text));
        const kept = x.bold.kept.map((s) => s.text).join('|');
        check(kept === `python3|-c|"print('alpha-bet|…` && x.bold.kept.every((s) => s.display === 'inline-block' && s.rects === 1)
          && x.bold.kept.filter((s) => s.cls === 'cc-rule-word').every((s) => s.whiteSpace === 'nowrap'),
        `${at}: "python3", "-c" and "…" are each a word kept whole on one line, and the first end's last word "print('alpha-bet one box on one line`, x.bold.kept);
        const gaps = x.words.lines.slice(1).map((l, i) => r2(l.mid - x.words.lines[i].mid));
        check(gaps.every((g) => near(g, x.words.lineHeight)), `${at}: the answer's lines are each ${x.words.lineHeight}px under the one before`, gaps);
        check(x.words.lines.every((l) => l.right <= x.words.right + 0.5) && x.arrow !== null && x.bold.right <= x.arrow + 0.5,
          `${at}: no line of the answer runs past its words' right edge, and the name stops short of the arrow`,
          { right: r2(x.words.right), arrow: x.arrow && r2(x.arrow), bold: r2(x.bold.right), lines: x.words.lines.map((l) => [l.text, r2(l.right)]) });
        check(x.bold.lines.length >= 2, `${at}: the name takes more than one line, so where it wraps is tested`, x.bold.lines.map((l) => l.text));
        check(x.bold.color === x.strong, `${at}: the name in the strong ink (--at-ink-strong, ${x.strong})`, { bold: x.bold.color, strong: x.strong });
        if (w === 314 && name === 'dark') {
          await shot('claude-rule-name-cut-01-314-dark', { features: ['claude-rule-name-cut'], part: EDITOR,
            expect: 'A Claude Code chat tab in Dark Modern, its request card about 314 pixels wide over the message box, asking "Allow this bash command?" for a long python3 -c command shown in a box of several lines marked with arrows. Under it the answers 1 Yes (highlighted), 2, 3 No and 4 Tell Claude what to do instead. Answer 2 reads "Yes, allow", then in bold python3 -c "print(\'alpha-bet, an ellipsis, a run of W and \')" (the run of W may wrap inside itself), then "for this project (just you)" with the place underlined: the bold name keeps only the start and the end of the command, none of gamma, delta or the other words of its middle, and it does not end in "alpha-beta-gamma-del…". A small down arrow sits at the right end of answer 2, clear of the words. No word runs under the arrow or past the card\'s right side.' });
        }
        if (w === 314 && name === 'light') {
          await shot('claude-rule-name-cut-02-314-light', { features: ['claude-rule-name-cut'], part: EDITOR,
            expect: 'The same request card in Light Modern, about 314 pixels wide, dark ink on a light card. Answer 2 reads "Yes, allow", the bold name python3 -c "print(\'alpha-bet, an ellipsis, a run of W and \')", then "for this project (just you)" with the place underlined, and a small down arrow at the answer\'s right end that no word reaches. None of gamma, delta or the other words from the middle of the command appear in answer 2.' });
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
  }
}

module.exports = { run, readCut };
