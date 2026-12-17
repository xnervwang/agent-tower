// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The approval mode's menu on a Codex conversation's page in an editor tab, for test/vscode/chat/run.js, as Codex's
 * permissions dropdown draws it: the input surface at 90% opacity with no border and a 16px radius, its question at
 * 12px, each mode's name at 12px over its description at 11px in the description colour, wrapping where the page is
 * narrow rather than cut short, Full access in Codex's warm yellow, rows about 38px high, each mode's icon Codex's own
 * drawing (lib/cx-icons.js), 18px, 11px in from the menu's edge and 5px before the words, at three-quarter opacity, the
 * mode in use checked with Codex's 16px checkmark at three-quarter opacity, 12px in from the menu's right edge, and,
 * opened by a click, no row lit and the arrows still moving through the rows. The button that opens it is drawn as
 * Codex's permissions button: the mode's name alone on a 541px page, and Codex's 16px hand alone on a 262px page. At
 * 541 pixels the menu opens again with Agent Tower's plan bar over the message box and covers the bar's "to decide" and
 * supervisor label at the bar's right end: the element on top there is the menu's, and its surface, 90% over an 8px
 * blur as in Codex's dropdowns, hides them (lib/menu-over-bar.js). Then, 541px wide, in Dark 2026, Light 2026 and the
 * two high contrast themes, the menu has the theme's input surface at 90%, no border and a 16px radius, and Full access
 * is in the colour read from Codex's page in that theme. The step runs in a new Codex conversation on the stand-in
 * app-server (lib/cx-timeline-rows.js).
 */
const cx = require('./cx-timeline-rows');
const ICONS = require('./cx-icons');
const OB = require('./menu-over-bar');

const EDITOR = '#workbench\\.parts\\.editor';
/* Full access's colour as read from Codex's page in each theme (its approval menu 346 and 541 pixels wide). */
const WARM_OF = Object.freeze({ 'Dark 2026': 'rgb(230, 195, 141)', 'Light 2026': 'rgb(109, 70, 11)', 'Default High Contrast': 'rgb(213, 173, 128)',
  'Default High Contrast Light': 'rgb(8, 38, 69)', 'Dark Modern': 'rgb(232, 195, 139)' });
/* The body's class in each of those themes. */
const KIND_OF = Object.freeze({ 'Dark 2026': 'vscode-dark', 'Light 2026': 'vscode-light', 'Default High Contrast': 'vscode-high-contrast',
  'Default High Contrast Light': 'vscode-high-contrast-light', 'Dark Modern': 'vscode-dark' });
/* In the page: the theme's input surface at 90%, as the menu is to be drawn on it, and the theme's chart orange. */
function readSurface() {
  const probe = document.createElement('span');
  probe.style.backgroundColor = 'color-mix(in oklab, var(--vscode-input-background, var(--vscode-dropdown-background)) 90%, transparent)';
  probe.style.color = 'var(--vscode-charts-orange)';
  document.body.append(probe);
  const out = { surface: getComputedStyle(probe).backgroundColor, orange: getComputedStyle(probe).color };
  probe.remove();
  return out;
}
/* Each row's icon in lib/cx-icons.js, by the mode's name. */
const ICON_OF = Object.freeze({ 'Ask for approval': 'ask', 'Approve for me': 'autoReview', 'Full access': 'fullAccess', 'Custom (config.toml)': 'custom' });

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
    const mark = b.querySelector('.cx-pop-mark');
    const svg = mark && mark.querySelector('svg');
    const tick = b.querySelector('.cx-pop-tick');
    const tickSvg = tick && tick.querySelector('svg');
    const words = b.querySelector('.cx-pop-words');
    const at = (n) => { if (!n) return null; const q = n.getBoundingClientRect(); return [Math.round((q.left - r.left) * 10) / 10, Math.round(q.width * 10) / 10, Math.round(q.height * 10) / 10]; };
    return {
      mark: svg ? svg.outerHTML : '', markBox: at(mark), markOpacity: mark ? cs(mark).opacity : '', wordsX: words ? at(words)[0] : null,
      codicon: !!b.querySelector('.codicon'),
      tick: tickSvg ? tickSvg.outerHTML : '', tickBox: tick ? [Math.round((r.right - tick.getBoundingClientRect().right) * 10) / 10, Math.round(tick.getBoundingClientRect().width * 10) / 10, Math.round(tick.getBoundingClientRect().height * 10) / 10] : null,
      tickOpacity: tick ? cs(tick).opacity : '',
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
    page: innerWidth, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, left: Math.round(r.left * 10) / 10, right: Math.round((innerWidth - r.right) * 10) / 10,
    border: s.borderTopWidth, radius: s.borderTopLeftRadius, bg: s.backgroundColor, titleSize: title ? cs(title).fontSize : '',
    descColour, rows, focus: a === box ? 'menu' : a && a.classList && a.classList.contains('cx-pop-item') ? (a.querySelector('.cx-pop-name') || a).textContent : a ? a.tagName : '',
    kind: ['vscode-high-contrast-light', 'vscode-high-contrast', 'vscode-light', 'vscode-dark'].find((k) => document.body.classList.contains(k)) || '',
  };
}

/* In the page: the approval mode's button, its name and its icon as they show. */
function readButton() {
  const b = document.querySelector('#tools .cx-mode');
  if (!b) return null;
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  const words = b.querySelector('.cx-mode-words');
  const mark = b.querySelector('.cx-mode-mark');
  const svg = mark && mark.querySelector('svg');
  return { words: shown(words) ? words.textContent : '', mark: shown(mark) && svg ? svg.outerHTML : '', markBox: shown(mark) ? [Math.round(mark.getBoundingClientRect().width), Math.round(mark.getBoundingClientRect().height)] : null,
    codicon: !!b.querySelector('.codicon') };
}

/* A computed colour's red, green and blue, 0 to 255, whether it is written rgb() or color(srgb ...). */
function channels(c) {
  const s = String(c || '');
  let m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  m = /^color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)/.exec(s);
  return m ? [m[1], m[2], m[3]].map((x) => Number(x) * 255) : null;
}
/* Whether two colours match to within one step of each 0-255 channel. */
const sameColour = (a, b) => { const x = channels(a), y = channels(b); return !!x && !!y && x.every((v, i) => Math.abs(Math.round(v) - Math.round(y[i])) <= 1); };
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
  const themeWas = await call('const i = vscode.workspace.getConfiguration("workbench").inspect("colorTheme"); return { set: i ? i.globalValue : undefined, now: vscode.workspace.getConfiguration("workbench").get("colorTheme") };').catch(() => null);
  const nowName = themeWas && themeWas.now;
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
      /* The button as Codex's permissions button: the mode's name alone where the row under the message box has room
         for it, else Codex's hand alone. */
      const btn = await until(async () => { const x = await chat.evaluate(readButton); return x && (want > 440 ? x.words : x.mark) ? x : null; }, 8000) || await chat.evaluate(readButton);
      if (want > 440) {
        check(!!btn && btn.words === 'Ask for approval' && !btn.mark && !btn.codicon, `${want} wide: the approval mode's button is its name alone, "Ask for approval", with no icon before it, as on Codex's page`, btn);
      } else {
        const hand = btn && { ...ICONS.against(btn.mark, 'hand'), box: btn.markBox, words: btn.words, codicon: btn.codicon };
        check(!!hand && hand.same && !!hand.box && hand.box[0] === 16 && hand.box[1] === 16 && hand.words === '' && !hand.codicon,
          `${want} wide: the approval mode's button is Codex's 16px hand alone, with no name and no codicon`, hand);
      }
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
      if (WARM_OF[nowName]) {
        check(!!full && sameColour(full.nameColour, WARM_OF[nowName]) && sameColour(full.descColour, WARM_OF[nowName]),
          `${want} wide: Full access and its description in Codex's warm yellow ${WARM_OF[nowName]}, as read from Codex's page in ${nowName}`, full);
      }
      check(rows.every((r) => !r.descCut), `${want} wide: no description is cut short with an ellipsis`, rows.map((r) => [r.name, r.descCut, r.descLines]));
      check(rows.every((r) => clear(r.bg)) && m.focus === 'menu', `${want} wide: opened by a click no row is lit, the current one only checked, and the menu holds the focus`, { focus: m.focus, bg: rows.map((r) => r.bg) });
      const drawn = rows.map((r) => ({ name: r.name, ...ICONS.against(r.mark, ICON_OF[r.name] || ''), box: r.markBox, words: r.wordsX, opacity: r.markOpacity, codicon: r.codicon }));
      check(drawn.length >= 3 && drawn.every((d) => d.same && !d.codicon), `${want} wide: each mode's icon is Codex's own drawing, its frame and paths (a hand, a shield with a prompt, a shield with an exclamation mark), no codicon in its place`,
        drawn.map((d) => [d.name, d.same, d.viewBox, d.paths, d.digest, d.codicon]));
      check(drawn.every((d) => d.box && d.box[1] === 18 && d.box[2] === 18 && Math.abs(d.box[0] - 11) <= 1 && Math.abs(d.words - 34) <= 1 && d.opacity === '0.75'),
        `${want} wide: each icon 18px at three-quarter opacity, 11px in from the menu's edge, the words 34px in, as on Codex's page`, drawn.map((d) => [d.name, d.box, d.words, d.opacity]));
      const ticked = rows.filter((r) => r.tick);
      const tick = ticked[0] && { name: ticked[0].name, current: ticked[0].current, ...ICONS.against(ticked[0].tick, 'tick'), box: ticked[0].tickBox, opacity: ticked[0].tickOpacity };
      check(ticked.length === 1 && !!tick && tick.current && tick.name === 'Ask for approval' && tick.same && tick.box[1] === 16 && tick.box[2] === 16 && Math.abs(tick.box[0] - 12) <= 1 && tick.opacity === '0.75',
        `${want} wide: only the mode in use is checked, with Codex's 16px checkmark at three-quarter opacity, 12px in from the menu's right edge`, { ticked: ticked.length, tick });
      if (want === 541) {
        const CW = require('./cx-apprmenu-width');
        const words = await chat.evaluate(CW.readWords, CW.CODEX_WORDS);
        const codexW = CW.codexMenuWidth(words, m.page);
        console.log(`  note  approval menu 541 wide: ${m.w} wide, Codex's for its words in this window's font ${codexW}; the words ${JSON.stringify(words)}`);
        check(CW.aboutCodexWidth(m.w, words, m.page) && rows.every((r) => Math.abs(r.h - 38) <= 1), `541 wide: the menu as wide as Codex's for its words in this window's font (407.6 in Linux's), within 12 pixels, with rows about 38 high`,
          { w: m.w, h: m.h, codex: codexW, words, rows: rows.map((r) => r.h) });
        await shot('cx-apprmenu-541', { features: ['codex-approval-menu-look'], part: EDITOR,
          expect: 'The editor area split in two: on the left a new Codex conversation about 541 pixels wide, its approval mode menu open over the message box\'s row with no border and round corners. At its top a grey "How should Codex actions be approved?" and an underlined "Learn more"; under it three rows, none with a coloured band behind it, each led by a filled icon a little dimmer than its words: "Ask for approval" after a hand, with a thin check at the row\'s right end, as dim as the icons, "Approve for me" after a shield with a small prompt in it, and "Full access" after a shield with an exclamation mark, in a warm pale yellow, each name over a smaller grey line of description, the Full access one yellow too.' });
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
    /* The menu 541px wide in the other themes Codex's page was read in. */
    const setTheme = (name) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
    try {
      let share = all > 0 ? Math.min(0.85, Math.max(0.1, 541 / all)) : 0.45;
      for (let i = 0; i < 4; i++) {
        await layout(share);
        chat = (await frameWith(page, 'body[data-agent="Codex"] #input', 20000)) || chat;
        const w = await until(() => chat.evaluate(() => (innerWidth > 0 ? innerWidth : null)), 5000);
        if (w && Math.abs(w - 541) <= 2) break;
        if (w) share = Math.min(0.85, Math.max(0.1, share * 541 / w));
      }
      for (const name of ['Dark 2026', 'Light 2026', 'Default High Contrast', 'Default High Contrast Light'].filter((n) => n !== nowName)) {
        await setTheme(name);
        const kind = KIND_OF[name];
        chat = (await frameWith(page, 'body[data-agent="Codex"] #input', 20000)) || chat;
        await until(() => chat.evaluate((k) => (document.body.classList.contains(k) ? true : null), kind), 10000);
        await sleep(400);
        await cx.pointerAway(chat);
        await chat.click('#tools .cx-mode', { timeout: 5000 }).catch(() => {});
        const m = await until(async () => { const x = await chat.evaluate(readMenu); return x && x.rows.length >= 3 && x.kind === kind ? x : null; }, 8000) || await chat.evaluate(readMenu);
        const want = await chat.evaluate(readSurface);
        const full = m && m.rows.find((r) => r.warn);
        check(!!m && m.kind === kind && m.border === '0px' && m.radius === '16px' && Math.abs(alphaOf(m.bg) - 0.9) < 0.02 && m.bg === want.surface,
          `${name}: the menu has no border, a 16px radius and the theme's input surface at 90%, as on Codex's page`, { kind: m && m.kind, border: m && m.border, radius: m && m.radius, bg: m && m.bg, want: want.surface });
        check(!!full && sameColour(full.nameColour, WARM_OF[name]) && sameColour(full.descColour, WARM_OF[name]),
          `${name}: Full access and its description in ${WARM_OF[name]}, as read from Codex's page in that theme`, full && { name: full.nameColour, desc: full.descColour, orange: want.orange });
        console.log(`  note  approval menu, ${name}: surface ${m && m.bg}, Full access ${full && full.nameColour}, the theme's chart orange ${want.orange}`);
        await page.keyboard.press('Escape');
        await until(() => chat.evaluate(() => (document.querySelector('.cx-pop.cx-modes') ? null : true)), 3000);
      }
    } finally {
      await setTheme(themeWas ? themeWas.set : undefined).catch(() => {});
    }
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readMenu, readButton, channels, sameColour };
