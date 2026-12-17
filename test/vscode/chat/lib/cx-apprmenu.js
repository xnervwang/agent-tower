// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The approval mode's menu on a Codex conversation's page in an editor tab, for test/vscode/chat/run.js, as Codex's
 * permissions dropdown draws it: the input surface at 90% with no border and a 16px radius, its question at 12px,
 * each mode's name at 12px over its description at 11px in the description colour, wrapping where the page is narrow
 * rather than cut short, Full access in Codex's warm yellow, rows about 38px high, and, opened by a click, no row lit
 * and the arrows still moving through the rows. At 541 pixels it opens again with Agent Tower's plan bar over the
 * message box, and covers the bar's "to decide" and supervisor label at the bar's right end: the element on top there
 * the menu's, and its surface, 90% over an 8px blur as Codex's dropdowns, hiding them (lib/menu-over-bar.js). The
 * conversation is a new Codex conversation on the stand-in app-server (lib/cx-timeline-rows.js).
 */
const cx = require('./cx-timeline-rows');
const OB = require('./menu-over-bar');

const EDITOR = '#workbench\\.parts\\.editor';
/* Codex's warm yellow for Full access in a dark theme, as its page reads in Dark 2026. */
const WARM_DARK = 'rgb(230, 195, 141)';

/* In the page: the open approval mode menu, its rows and what the focus is on. */
function readMenu() {
  const box = document.querySelector('.cx-pop.cx-modes');
  if (!box) return null;
  const cs = (e) => getComputedStyle(e);
  const probe = document.createElement('span');
  probe.style.color = 'var(--vscode-descriptionForeground)';
  document.body.append(probe);
  const descColour = cs(probe).color;
  probe.remove();
  const r = box.getBoundingClientRect();
  const s = cs(box);
  const title = box.querySelector('.cx-pop-title');
  const rows = [...box.querySelectorAll('.cx-pop-item')].map((b) => {
    const name = b.querySelector('.cx-pop-name');
    const desc = b.querySelector('.cx-pop-desc');
    return {
      name: name ? name.textContent : '', h: Math.round(b.getBoundingClientRect().height * 10) / 10,
      current: b.classList.contains('current'), warn: b.classList.contains('warn'), bg: cs(b).backgroundColor,
      nameSize: name ? cs(name).fontSize : '', nameColour: name ? cs(name).color : '',
      descSize: desc ? cs(desc).fontSize : '', descColour: desc ? cs(desc).color : '', descOpacity: desc ? cs(desc).opacity : '',
      descCut: desc ? desc.scrollWidth > desc.clientWidth + 1 : false,
      descLines: desc ? Math.round(desc.getBoundingClientRect().height / parseFloat(cs(desc).lineHeight)) : 0,
    };
  });
  const a = document.activeElement;
  return {
    page: innerWidth, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10,
    border: s.borderTopWidth, radius: s.borderTopLeftRadius, bg: s.backgroundColor, titleSize: title ? cs(title).fontSize : '',
    descColour, rows, focus: a === box ? 'menu' : a && a.classList && a.classList.contains('cx-pop-item') ? (a.querySelector('.cx-pop-name') || a).textContent : a ? a.tagName : '',
    kind: ['vscode-high-contrast-light', 'vscode-high-contrast', 'vscode-light', 'vscode-dark'].find((k) => document.body.classList.contains(k)) || '',
  };
}

const alphaOf = (c) => { const m = /\/\s*([\d.]+)\)$|rgba\([^)]*,\s*([\d.]+)\)$/.exec(String(c || '')); return m ? Number(m[1] || m[2]) : 1; };
const clear = (c) => /^rgba\(0, 0, 0, 0\)$|^transparent$/.test(String(c || ''));

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const opened = await cx.codexPage(t);
  if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab, for its approval mode menu')) return;
  let { chat } = opened;
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  try {
    await until(() => chat.evaluate(() => { const m = document.querySelector('#tools .cx-mode'); return m && !m.hidden ? true : null; }), 20000);
    const all = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    for (const want of [541, 262]) {
      let share = all > 0 ? Math.min(0.85, Math.max(0.1, want / all)) : 0.45;
      for (let i = 0; i < 4; i++) {
        await layout(share);
        chat = (await frameWith(page, 'body[data-agent="Codex"] #input', 20000)) || chat;
        const w = await until(() => chat.evaluate(() => (innerWidth > 0 ? innerWidth : null)), 5000);
        if (w && Math.abs(w - want) <= 2) break;
        if (w) share = Math.min(0.85, Math.max(0.1, share * want / w));
      }
      await cx.pointerAway(chat);
      await chat.click('#tools .cx-mode', { timeout: 5000 }).catch(() => {});
      const m = await until(async () => { const x = await chat.evaluate(readMenu); return x && x.rows.length >= 3 ? x : null; }, 8000) || await chat.evaluate(readMenu);
      const rows = (m && m.rows) || [];
      const plain = rows.filter((r) => !r.warn);
      const full = rows.find((r) => r.warn);
      check(!!m && Math.abs(m.page - want) <= 3, `a Codex page ${want} pixels wide in an editor tab opens its approval mode menu on a click`, m);
      if (!m) continue;
      check(m.border === '0px' && m.radius === '16px' && Math.abs(alphaOf(m.bg) - 0.9) < 0.02,
        `${want} wide: the menu has no border, a 16px radius and a 90% surface, as Codex's`, { border: m.border, radius: m.radius, bg: m.bg });
      check(m.titleSize === '12px' && plain.length >= 2 && plain.every((r) => r.nameSize === '12px' && r.descSize === '11px' && r.descColour === m.descColour && r.descOpacity === '1'),
        `${want} wide: its question at 12px, each mode's name at 12px over its description at 11px in the description colour ${m.descColour}`, { title: m.titleSize, plain });
      if (m.kind === 'vscode-dark') {
        check(!!full && full.nameColour === WARM_DARK && full.descColour === WARM_DARK, `${want} wide: Full access and its description in Codex's warm yellow ${WARM_DARK}`, full);
      }
      check(rows.every((r) => !r.descCut), `${want} wide: no description is cut short with an ellipsis`, rows.map((r) => [r.name, r.descCut, r.descLines]));
      check(rows.every((r) => clear(r.bg)) && m.focus === 'menu', `${want} wide: opened by a click no row is lit, the current one only checked, and the menu holds the focus`, { focus: m.focus, bg: rows.map((r) => r.bg) });
      if (want === 541) {
        const CW = require('./cx-apprmenu-width');
        const words = await chat.evaluate(CW.readWords, CW.CODEX_WORDS);
        const codexW = CW.codexMenuWidth(words, m.page);
        console.log(`  note  approval menu 541 wide: ${m.w} wide, Codex's for its words in this window's font ${codexW}; the words ${JSON.stringify(words)}`);
        check(CW.aboutCodexWidth(m.w, words, m.page) && rows.every((r) => Math.abs(r.h - 38) <= 1), `541 wide: the menu as wide as Codex's for its words in this window's font (407.6 in Linux's), within 12 pixels, with rows about 38 high`,
          { w: m.w, h: m.h, codex: codexW, words, rows: rows.map((r) => r.h) });
        await shot('cx-apprmenu-541', { features: ['codex-approval-menu-look'], part: EDITOR,
          expect: 'The editor area split in two: on the left a new Codex conversation about 541 pixels wide, its approval mode menu open over the message box\'s row with no border and round corners. At its top a grey "How should Codex actions be approved?" and an underlined "Learn more"; under it three rows, none with a coloured band behind it: "Ask for approval" with a check at its right, "Approve for me", and "Full access" in a warm pale yellow, each name over a smaller grey line of description, the Full access one yellow too.' });
      } else {
        check(rows.some((r) => r.descLines >= 2), '262 wide: a description too long for one line goes on to a second line, as Codex\'s', rows.map((r) => [r.name, r.descLines]));
        await shot('cx-apprmenu-262', { features: ['codex-approval-menu-look'], part: EDITOR,
          expect: 'A narrow Codex conversation about 262 pixels wide on the left of the editor area, its approval mode menu open as wide as the page allows. Each row\'s grey description wraps onto two lines where it does not fit on one, written in full with no "…" at its end; "Full access" and its description in a warm pale yellow.' });
      }
      /* The arrows still go through the rows: the first one from the menu itself. */
      await page.keyboard.press('ArrowDown');
      const next = await until(async () => { const x = await chat.evaluate(readMenu); return x && x.focus !== 'menu' ? x.focus : null; }, 3000);
      check(next === (rows[0] && rows[0].name), `${want} wide: ArrowDown in the menu opened by a click goes to its first row`, next);
      await page.keyboard.press('Escape');
      await until(() => chat.evaluate(() => (document.querySelector('.cx-pop.cx-modes') ? null : true)), 3000);
      await sleep(200);
      if (want !== 541) continue;
      /* With a plan bar over the message box, as in a conversation with a plan. */
      const bar = await OB.show(chat, until);
      if (!check(!!bar, '541 wide: with a plan summary the Codex page draws the plan bar with "to decide"', bar)) continue;
      await cx.pointerAway(chat);
      await chat.click('#tools .cx-mode', { timeout: 5000 }).catch(() => {});
      const over = await until(() => chat.evaluate(() => (document.querySelector('.cx-pop.cx-modes') ? true : null)), 8000);
      if (check(!!over, '541 wide: the approval mode menu opens again with the plan bar over the message box')) {
        OB.check(check, await OB.read(chat, '.cx-pop.cx-modes'), 'the 541-pixel page\'s approval mode menu');
        await cx.pointerAway(chat);
        await shot('cx-apprmenu-over-bar', { features: ['menus-over-plan-bar'], part: EDITOR,
          expect: `The Codex conversation about 541 pixels wide on the left of the editor area, a one-line plan bar right over the message box and its "Work locally" row, with bubbles at its left and a solid amber "1 to decide" and a grey label naming Steward at its right. The approval mode menu is open at the message box's right end and stands over the right part of the bar: where it overlaps the bar only a faint, soft-edged tint shows where the amber capsule is, its words and outline blurred away, and the menu's question and the rows' names and descriptions read clearly over it; no capsule, word or border of the bar is drawn sharp over the menu.` });
        await page.keyboard.press('Escape');
        await until(() => chat.evaluate(() => (document.querySelector('.cx-pop.cx-modes') ? null : true)), 3000);
      }
      /* The approval mode's hover box, over the button, is over the bar too where it reaches it. */
      await cx.pointerAway(chat);
      await chat.hover('#tools .cx-mode', { timeout: 5000 }).catch(() => {});
      const tip = await until(() => chat.evaluate(() => (document.querySelector('.cx-tip') ? true : null)), 5000);
      if (check(!!tip, '541 wide: the approval mode\'s hover box shows with the plan bar over the message box')) {
        OB.check(check, await OB.read(chat, '.cx-tip'), 'the 541-pixel page\'s approval mode hover box', { reach: false });
      }
      await cx.pointerAway(chat);
      check(!!(await OB.hide(chat, until)), '541 wide: the Codex page takes the plan bar away when the summary goes');
    }
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readMenu };
