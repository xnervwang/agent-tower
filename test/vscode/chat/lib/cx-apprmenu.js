// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The approval mode's menu on a Codex conversation's page in an editor tab, for test/vscode/chat/run.js, drawn no
 * rougher than Codex's permissions dropdown: inside the page, set off from it by an edge or a shadow, its surface
 * opaque or blurring what it stands over; no word cut short in its question, in each mode's name or in the
 * description under the name, which starts at the name's left edge and wraps where the page is narrow; Full access
 * in a colour of its own that reads on the menu; each mode's icon Codex's own drawing (lib/cx-icons.js), all of one
 * size in one column and ending before the words; the words of every row starting at the same left edge; rows of
 * one line of description all of one height; the mode in use checked with Codex's checkmark, inside its row and clear
 * of its words; and, when a click opens it, no row lit and the arrows still moving through the rows. The button that
 * opens it is drawn as Codex's permissions button: its name alone at 541px and Codex's hand alone at 262px, square and
 * in the button's middle. At 541 pixels the menu opens again with Agent Tower's plan bar over the message box, and
 * covers the bar's "to decide" and supervisor label at the bar's right end: the menu is the element on top there,
 * and its surface hides them (lib/menu-over-bar.js). Then, 541px wide, in Dark 2026, Light 2026 and the two high
 * contrast themes, the same checks of the menu's edge and surface and of Full access's colour. The conversation is a
 * new Codex conversation on the stand-in app-server (lib/cx-timeline-rows.js).
 */
const cx = require('./cx-timeline-rows');
const { sideBarAway } = require('./editor-room');
const ICONS = require('./cx-icons');
const OB = require('./menu-over-bar');

const EDITOR = '#workbench\\.parts\\.editor';
const SP = require('./screen-px');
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

/* In the page: the open approval mode menu, its rows (each part's box and whether its words are cut) and what the focus
   is on. */
function readMenu() {
  const box = document.querySelector('.cx-pop.cx-modes');
  if (!box) return null;
  const cs = (e) => getComputedStyle(e);
  /* A colour in any of the ways the page writes one (rgb(), color(srgb ...), oklab()) as rgba(), as a canvas paints it;
     '' where the canvas does not take it. */
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const ink = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    ink.clearRect(0, 0, 1, 1);
    ink.fillStyle = '#010203';
    ink.fillStyle = c;
    if (ink.fillStyle === '#010203' && !/^#010203$/i.test(String(c))) return '';
    ink.fillRect(0, 0, 1, 1);
    const d = ink.getImageData(0, 0, 1, 1).data;
    return `rgba(${d[0]}, ${d[1]}, ${d[2]}, ${Math.round(d[3] / 255 * 1000) / 1000})`;
  };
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
    const R = (n) => { if (!n || !n.getClientRects().length) return null; const q = n.getBoundingClientRect(); return { left: q.left, right: q.right, top: q.top, bottom: q.bottom }; };
    return {
      box: { row: R(b), mark: R(mark), words: R(words), name: R(name), desc: R(desc), tick: R(tick) }, nameCut: !!name && name.scrollWidth > name.clientWidth + 1,
      mark: svg ? svg.outerHTML : '', markBox: at(mark), markOpacity: mark ? cs(mark).opacity : '', wordsX: words ? at(words)[0] : null,
      codicon: !!b.querySelector('.codicon'),
      tick: tickSvg ? tickSvg.outerHTML : '', tickBox: tick ? [Math.round((r.right - tick.getBoundingClientRect().right) * 10) / 10, Math.round(tick.getBoundingClientRect().width * 10) / 10, Math.round(tick.getBoundingClientRect().height * 10) / 10] : null,
      tickOpacity: tick ? cs(tick).opacity : '',
      name: name ? name.textContent : '', h: Math.round(b.getBoundingClientRect().height * 10) / 10,
      current: b.classList.contains('current'), warn: b.classList.contains('warn'), bg: cs(b).backgroundColor,
      nameSize: name ? cs(name).fontSize : '', nameColour: name ? cs(name).color : '', nameRgb: name ? rgba(cs(name).color) : '', descRgb: desc ? rgba(cs(desc).color) : '',
      descSize: desc ? cs(desc).fontSize : '', descColour: desc ? cs(desc).color : '', descOpacity: desc ? cs(desc).opacity : '',
      descCut: desc ? desc.scrollWidth > desc.clientWidth + 1 : false,
      descLines: desc ? Math.round(desc.getBoundingClientRect().height / parseFloat(cs(desc).lineHeight)) : 0,
    };
  });
  const a = document.activeElement;
  return {
    page: innerWidth, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, left: Math.round(r.left * 10) / 10, right: Math.round((innerWidth - r.right) * 10) / 10,
    border: s.borderTopWidth, radius: s.borderTopLeftRadius, bg: s.backgroundColor, bgRgb: rgba(s.backgroundColor), titleSize: title ? cs(title).fontSize : '',
    shadow: s.boxShadow, blur: s.backdropFilter || s.webkitBackdropFilter || '', titleCut: !!title && title.scrollWidth > title.clientWidth + 1,
    descColour, rows, focus: a === box ? 'menu' : a && a.classList && a.classList.contains('cx-pop-item') ? (a.querySelector('.cx-pop-name') || a).textContent : a ? a.tagName : '',
    kind: ['vscode-high-contrast-light', 'vscode-high-contrast', 'vscode-light', 'vscode-dark'].find((k) => document.body.classList.contains(k)) || '',
  };
}

/* In the page: the approval mode's button, its name and its icon as they show, and how far the icon's middle is from
   the button's. */
function readButton() {
  const b = document.querySelector('#tools .cx-mode');
  if (!b) return null;
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  const words = b.querySelector('.cx-mode-words');
  const mark = b.querySelector('.cx-mode-mark');
  const svg = mark && mark.querySelector('svg');
  const br = b.getBoundingClientRect(), mr = shown(mark) ? mark.getBoundingClientRect() : null;
  return { words: shown(words) ? words.textContent : '', mark: shown(mark) && svg ? svg.outerHTML : '', markBox: mr ? [Math.round(mr.width * 10) / 10, Math.round(mr.height * 10) / 10] : null,
    markOff: mr ? [mr.left + mr.width / 2 - (br.left + br.width / 2), mr.top + mr.height / 2 - (br.top + br.height / 2)] : null,
    codicon: !!b.querySelector('.codicon') };
}

/* A computed colour's red, green and blue, 0 to 255, and its alpha, whether it is written rgb() or color(srgb ...). */
function channels(c) {
  const s = String(c || '');
  let m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  m = /^color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)(?: \/ ([-\d.e]+))?/.exec(s);
  return m ? [...[m[1], m[2], m[3]].map((x) => Number(x) * 255), m[4] === undefined ? 1 : Number(m[4])] : null;
}
const alphaOf = (c) => { const m = /\/\s*([\d.]+)\)$|rgba\([^)]*,\s*([\d.]+)\)$/.exec(String(c || '')); return m ? Number(m[1] || m[2]) : 1; };
const clear = (c) => /^rgba\(0, 0, 0, 0\)$|^transparent$/.test(String(c || ''));
/* Whether colour `a`, laid over colour `b` with `a`'s alpha, can be told from `b`: some channel more than 1 apart on
   the 0-255 scale. */
const standsOut = (a, b) => { const x = channels(a), y = channels(b); return !!x && !!y && [0, 1, 2].some((i) => Math.abs(x[3] * x[i] + (1 - x[3]) * y[i] - y[i]) > 1); };
const overlap = (a, b) => !!a && !!b && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
/* Whether the menu `m` has an edge or a shadow round it, and a surface that is opaque or blurs what is under it. */
const setOff = (m) => !!m && (parseFloat(m.border) > 0 || (!!m.shadow && m.shadow !== 'none')) && (alphaOf(m.bg) >= 0.999 || /blur\(\s*[1-9]/.test(m.blur));

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  /* A step before this one can leave the secondary side bar shown, a column beside the editor area that leaves it too
     narrow for a page 541 pixels wide; it is closed for the step and shown again after it. */
  const putSide = await sideBarAway(t);
  const opened = await cx.codexPage(t);
  if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab, for its approval mode menu')) { await putSide(); return; }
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
      const px = await SP.screenPx(chat);
      const level = (a, b) => typeof a === 'number' && typeof b === 'number' && SP.near(a, b, px, 1);
      /* The button as Codex's permissions button: its name alone where the row has room for it, else Codex's hand alone. */
      const btn = await until(async () => { const x = await chat.evaluate(readButton); return x && (want > 440 ? x.words : x.mark) ? x : null; }, 8000) || await chat.evaluate(readButton);
      if (want > 440) {
        check(!!btn && btn.words === 'Ask for approval' && !btn.mark && !btn.codicon, `${want} wide: the approval mode's button is its name alone, "Ask for approval", with no icon before it, as on Codex's page`, btn);
      } else {
        const hand = btn && { ...ICONS.against(btn.mark, 'hand'), box: btn.markBox, off: btn.markOff, words: btn.words, codicon: btn.codicon };
        check(!!hand && hand.same && !!hand.box && hand.box[0] > 0 && level(hand.box[0], hand.box[1]) && !!hand.off && hand.off.every((d) => Math.abs(d) <= Math.max(1, px))
          && hand.words === '' && !hand.codicon,
          `${want} wide: the approval mode's button is Codex's hand alone, square and in the button's middle, with no name and no codicon`, hand);
      }
      await chat.click('#tools .cx-mode', { timeout: 5000 }).catch(() => {});
      const m = await until(async () => { const x = await chat.evaluate(readMenu); return x && x.rows.length >= 3 ? x : null; }, 8000) || await chat.evaluate(readMenu);
      const rows = (m && m.rows) || [];
      const plain = rows.filter((r) => !r.warn);
      const full = rows.find((r) => r.warn);
      check(!!m && Math.abs(m.page - want) <= 3, `a Codex page ${want} pixels wide in an editor tab opens its approval mode menu on a click`, m);
      if (!m) continue;
      check(setOff(m) && m.left >= -0.5 && m.right >= -0.5,
        `${want} wide: the menu is inside the page, set off from it by an edge or a shadow, and its surface is opaque or blurs what is under it`,
        { border: m.border, shadow: m.shadow, bg: m.bg, blur: m.blur, left: m.left, right: m.right });
      check(!m.titleCut && rows.length >= 3 && rows.every((r) => !r.nameCut && r.box.name && r.box.desc && r.box.desc.top >= r.box.name.bottom - 0.5 && level(r.box.desc.left, r.box.name.left)
        && standsOut(r.descRgb, m.bgRgb)),
        `${want} wide: its question and each mode's name are whole, each name is over its description and starts at the same left edge, and the description reads on the menu`,
        { title: m.titleCut, bg: m.bgRgb, rows: rows.map((r) => [r.name, r.nameCut, r.box.name, r.box.desc, r.descRgb]) });
      check(!!full && plain.length >= 2 && plain.every((r) => standsOut(full.nameRgb, r.nameRgb)) && standsOut(full.nameRgb, m.bgRgb) && standsOut(full.descRgb, m.bgRgb),
        `${want} wide: Full access and its description in a colour that differs from the other modes' names and reads on the menu`, { full: full && [full.nameRgb, full.descRgb], plain: plain.map((r) => r.nameRgb), bg: m.bgRgb });
      check(rows.every((r) => !r.descCut), `${want} wide: no description is cut short with an ellipsis`, rows.map((r) => [r.name, r.descCut, r.descLines]));
      check(rows.every((r) => clear(r.bg)) && m.focus === 'menu', `${want} wide: opened by a click no row is lit, the current one only checked, and the menu holds the focus`, { focus: m.focus, bg: rows.map((r) => r.bg) });
      const drawn = rows.map((r) => ({ name: r.name, ...ICONS.against(r.mark, ICON_OF[r.name] || ''), box: r.markBox, words: r.wordsX, opacity: r.markOpacity, codicon: r.codicon }));
      check(drawn.length >= 3 && drawn.every((d) => d.same && !d.codicon), `${want} wide: each mode's icon is Codex's own drawing, its frame and paths (a hand, a shield with a prompt, a shield with an exclamation mark), no codicon in its place`,
        drawn.map((d) => [d.name, d.same, d.viewBox, d.paths, d.digest, d.codicon]));
      const first = drawn[0];
      check(drawn.every((d) => d.box && first.box && d.box[1] > 0 && level(d.box[1], first.box[1]) && level(d.box[2], first.box[2]) && level(d.box[0], first.box[0])
        && typeof d.words === 'number' && level(d.words, first.words) && d.box[0] + d.box[1] <= d.words + 0.5 && Number(d.opacity) > 0)
        && rows.every((r) => r.box.mark && r.box.mark.top >= r.box.row.top - 0.5 && r.box.mark.bottom <= r.box.row.bottom + 0.5),
        `${want} wide: the icons are all of one size in one column inside their rows, each ending before its row's words, and every row's words start at the same left edge`,
        drawn.map((d) => [d.name, d.box, d.words, d.opacity]));
      const ticked = rows.filter((r) => r.tick);
      const tick = ticked[0] && { name: ticked[0].name, current: ticked[0].current, ...ICONS.against(ticked[0].tick, 'tick'), box: ticked[0].tickBox, opacity: ticked[0].tickOpacity };
      const tickRow = ticked[0] && ticked[0].box;
      check(ticked.length === 1 && !!tick && tick.current && tick.name === 'Ask for approval' && tick.same && tick.box[0] > 0.5 && Number(tick.opacity) > 0
        && !!tickRow && !!tickRow.tick && tickRow.tick.top >= tickRow.row.top - 0.5 && tickRow.tick.bottom <= tickRow.row.bottom + 0.5
        && !overlap(tickRow.tick, tickRow.name) && !overlap(tickRow.tick, tickRow.desc),
        `${want} wide: the mode in use alone is checked, with Codex's checkmark, inside its row, clear of the menu's right edge and of the row's words`, { ticked: ticked.length, tick, box: tickRow });
      if (want === 541) {
        console.log(`  note  approval menu 541 wide: ${m.w} wide, rows ${JSON.stringify(rows.map((r) => r.h))} high`);
        check(rows.every((r) => r.descLines === 1) && rows.every((r) => level(r.h, rows[0].h)),
          '541 wide: each description on one line, and the rows all of one height', { w: m.w, h: m.h, rows: rows.map((r) => [r.name, r.h, r.descLines]) });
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
        const plain = m ? m.rows.filter((r) => !r.warn) : [];
        check(!!m && m.kind === kind && setOff(m),
          `${name}: the menu is set off from the page by an edge or a shadow, and its surface is opaque or blurs what is under it`,
          { kind: m && m.kind, border: m && m.border, shadow: m && m.shadow, bg: m && m.bg, blur: m && m.blur, surface: want.surface });
        check(!!full && plain.length >= 2 && plain.every((r) => standsOut(full.nameRgb, r.nameRgb)) && standsOut(full.nameRgb, m.bgRgb) && standsOut(full.descRgb, m.bgRgb),
          `${name}: Full access and its description in a colour that differs from the other modes' names and reads on the menu`,
          full && { name: full.nameRgb, desc: full.descRgb, plain: plain.map((r) => r.nameRgb), bg: m.bgRgb, orange: want.orange });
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
    await putSide();
  }
}

module.exports = { run, readMenu, readButton, channels };
