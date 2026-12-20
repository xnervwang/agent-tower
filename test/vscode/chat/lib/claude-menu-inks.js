// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's model menu and mode menu drawn as the Claude Code panel's new look draws them, for
 * test/vscode/chat/run.js, on the stand-in claude program with the profile whose models are more than the menu shows at
 * once (helper/stand-in-profiles/claude-look-sizes.js), in Dark Modern and Default High Contrast:
 *   model menu   the model in use named in the menu's strong ink and the row under the pointer in the menu's ink; the
 *                pointer over the effort slider lights the Effort row and no row of models; the model in use checked
 *                with a drawn check; in high contrast the lit row's line drawn whole and the list fading at neither end
 *   mode menu    a menu's shadow, as much room over its first row as under its last; names and lines on evenly spaced
 *                lines, names in the menu's ink, the mode in use's in the strong ink, lines in the quiet ink; no wider
 *                than the message box; "Mode" and the keys no larger than the chat's size at weight 500 in the quiet ink;
 *                the icons of the modes not in use in the quiet ink, the one in use and its check in the strong ink;
 *                Plan's icon drawn; the message box keeping its focus edge while it is open, ringed in high contrast
 * Colours are compared with the page's own variables resolved in the same place.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'dark'], ['hc', 'Default High Contrast', 'high-contrast']]);

/* In the page: the two menus' parts as drawn, and the page's menu inks resolved inside each menu. */
function readMenus() {
  const resolve = (host, v) => {
    if (!host) return '';
    const s = document.createElement('span');
    s.style.color = v;
    host.append(s);
    const c = getComputedStyle(s).color;
    s.remove();
    return c;
  };
  const cs = (e, p) => (e ? getComputedStyle(e, p || null) : null);
  const theme = document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  const mm = document.getElementById('modelMenu');
  const mOpen = !!mm && !mm.hidden && mm.getClientRects().length > 0;
  const rows = mm ? [...mm.querySelectorAll('.model-list .menu-item')] : [];
  const cur = rows.find((r) => r.classList.contains('current')) || null;
  const lit = rows.find((r) => r.classList.contains('active')) || null;
  const name = (r) => (r ? cs(r.querySelector('.menu-name')).color : '');
  const label = mm ? mm.querySelector('.model-effort-label') : null;
  const list = mm ? mm.querySelector('.model-list') : null;
  const model = mOpen ? {
    ink: resolve(mm, 'var(--cc-menu-ink)'), strong: resolve(mm, 'var(--cc-menu-strong)'),
    current: cur ? cur.dataset.model || cur.textContent.trim() : '', currentName: name(cur), lit: lit ? lit.textContent.trim() : '', litIsCurrent: lit === cur, litName: name(lit),
    litDescOpacity: lit && lit.querySelector('.menu-desc') ? cs(lit.querySelector('.menu-desc')).opacity : '',
    effortLit: !!label && label.classList.contains('active'), anyModelLit: !!lit,
    check: cur ? (cur.querySelector('.model-check') ? 'drawn' : cur.querySelector('.codicon-check') ? 'codicon' : 'none') : 'none',
    checkInk: cur && cur.querySelector('.model-check') ? cs(cur.querySelector('.model-check')).color : '',
    mask: list ? cs(list).maskImage : '', rowOther: rows.find((r) => r !== cur && !r.classList.contains('active')) ? 1 : 0,
  } : null;
  const md = document.querySelector('.mode-menu');
  const dOpen = !!md && !md.hidden && md.getClientRects().length > 0;
  let mode = null;
  if (dOpen) {
    const mrows = [...md.querySelectorAll('.mode-row:not(.off)')];
    const mc = mrows.find((r) => r.classList.contains('current')) || null;
    const other = mrows.find((r) => r !== mc) || null;
    const head = md.querySelector('.mode-menu-head');
    const kbd = md.querySelector('.mode-menu-keys kbd');
    const plan = md.querySelector('.mode-row[data-mode="plan"]');
    const box = document.getElementById('composer');
    const first = mrows[0];
    const last = mrows[mrows.length - 1];
    const mb = md.getBoundingClientRect();
    mode = {
      ink: resolve(md, 'var(--cc-menu-ink)'), strong: resolve(md, 'var(--cc-menu-strong)'), quiet: resolve(md, 'var(--cc-menu-quiet)'),
      shadow: cs(md).boxShadow, shadowWant: (() => { const s = document.createElement('div'); s.style.boxShadow = 'var(--cc-menu-shadow)'; md.append(s); const v = getComputedStyle(s).boxShadow; s.remove(); return v; })(),
      padTop: first ? first.getBoundingClientRect().top - (head ? head.getBoundingClientRect().top : mb.top) : null,
      padBottom: last ? mb.bottom - 1 - last.getBoundingClientRect().bottom : null,
      menuPad: [cs(md).paddingTop, cs(md).paddingBottom],
      width: mb.width, boxWidth: md.offsetParent ? md.offsetParent.clientWidth : null, em: parseFloat(cs(md).fontSize),
      nameLine: other ? cs(other.querySelector('.menu-name')).lineHeight : '', descLine: other && other.querySelector('.menu-desc') ? cs(other.querySelector('.menu-desc')).lineHeight : '',
      nameSize: other ? parseFloat(cs(other.querySelector('.menu-name')).fontSize) : 0, descSize: other && other.querySelector('.menu-desc') ? parseFloat(cs(other.querySelector('.menu-desc')).fontSize) : 0,
      boxRight: md.offsetParent ? md.offsetParent.getBoundingClientRect().right : null, right: mb.right,
      otherName: other ? cs(other.querySelector('.menu-name')).color : '', currentName: mc ? cs(mc.querySelector('.menu-name')).color : '',
      desc: other && other.querySelector('.menu-desc') ? [cs(other.querySelector('.menu-desc')).color, cs(other.querySelector('.menu-desc')).opacity] : [],
      head: head ? [cs(head).fontSize, cs(head).fontWeight, cs(head).color] : [], kbd: kbd ? [cs(kbd).fontWeight, cs(kbd).color] : [],
      chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
      otherIcon: other ? cs(other.firstElementChild).color : '', currentIcon: mc ? cs(mc.firstElementChild).color : '',
      currentCheck: mc && mc.querySelector('.model-check') ? cs(mc.querySelector('.model-check')).color : '',
      planDrawn: !!plan && plan.firstElementChild && plan.firstElementChild.tagName.toLowerCase() === 'svg',
      boxEdge: box ? cs(box).borderTopColor : '', boxWant: box ? (() => { const s = document.createElement('div'); s.style.color = 'var(--box-mode)'; box.append(s); const v = getComputedStyle(s).color; s.remove(); return v; })() : '',
      boxOutline: box ? [cs(box).outlineStyle, cs(box).outlineWidth] : [], focusIn: !!box && box.contains(document.activeElement),
    };
  }
  return { theme, model, mode };
}

async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  PX = await SP.screenPx(page);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const ids = [];
  try {
    await k.standIn('Stand-in menu inks', 'claude-look-sizes', path.join(root, 'claude-menu-inks.jsonl'));
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code', trust);
    const c = await k.open();
    if (c.id) ids.push(c.id);
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page', c.id)) return;
    await until(async () => (await f.evaluate(() => (document.querySelector('#model .model-effort') || {}).textContent || '')) || null, 30000, 300);
    const read = () => f.evaluate(readMenus);
    const when = (ok, ms = 15000) => until(async () => { const x = await read().catch(() => null); return x && ok(x) ? x : null; }, ms, 200);
    const esc = async () => { await page.keyboard.press('Escape').catch(() => {}); await when((x) => !x.model && !x.mode, 5000); };

    for (const [name, id, kind] of THEMES) {
      await theme(id);
      await when((x) => x.theme === kind);
      await esc();
      await pointerAway(page, f, until);

      // The model menu.
      await f.click('#model');
      const o = await when((x) => !!x.model && !!x.model.current);
      if (!check(!!o, `${name}: a click on the model button opens the model menu`, o)) continue;
      check(o.model.check === 'drawn', `${name}: the model in use is checked with a drawn check`, o.model);
      check(o.model.checkInk === o.model.strong, `${name}: the check in the menu's strong ink`, o.model);
      check(o.model.currentName === o.model.strong, `${name}: the model in use named in the menu's strong ink`, o.model);
      await f.hover('#modelMenu .model-list .menu-item:not(.current)');
      const h = await when((x) => !!x.model && !!x.model.lit && !x.model.litIsCurrent);
      if (kind !== 'high-contrast') {
        check(!!h && h.model.litName === h.model.ink && h.model.currentName === h.model.strong,
          `${name}: the row under the pointer keeps the menu's ink and the model in use the strong ink`, h || await read());
      } else {
        check(!!h && h.model.litDescOpacity === '1', `${name}: the lit row's line drawn whole`, h || await read());
        check(!!h && h.model.mask === 'none', `${name}: the list fades at neither end`, h || await read());
      }
      const look0 = { expect: 'The model menu with a row of models under the pointer on its fill, its name in the menu\'s ink, the model in use named in the strong ink with a drawn check at its right; in high contrast the lit row\'s line as bright as its name and no fade at the list\'s foot.', note: 'No codicon check, and the lit row\'s name no brighter than the model in use\'s.' };
      if (name === 'dark') await shot('claude-menu-inks-01-model-dark', look0);
      else await shot('claude-menu-inks-01-model-hc', look0);
      await f.hover('#modelMenu .model-effort-steps');
      const e = await when((x) => !!x.model && x.model.effortLit);
      check(!!e && !e.model.anyModelLit, `${name}: the pointer over the effort slider lights the Effort row and no row of models`, e || await read());
      const look1 = { expect: 'The Effort row on the list\'s fill with the pointer over its slider, no row of models filled.', note: 'The model in use\'s row still filled is wrong.' };
      if (name === 'dark') await shot('claude-menu-inks-02-effort-dark', look1);
      else await shot('claude-menu-inks-02-effort-hc', look1);
      await esc();

      // The mode menu.
      await f.click('.mode-pick:has(#mode)');
      const m = await when((x) => !!x.mode);
      if (!check(!!m, `${name}: a click on the mode pill opens the mode menu`, m)) continue;
      const d = m.mode;
      check(d.shadow === d.shadowWant, `${name}: the mode menu has a menu's shadow`, d);
      /* As much room over its head as under its last row, more than none and no more than its words' size. */
      check(d.menuPad[0] === d.menuPad[1] && parseFloat(d.menuPad[0]) > 0 && parseFloat(d.menuPad[0]) <= d.em, `${name}: as much room over its head as under its last row`, d);
      /* Lines 1.1 to 1.8 times their words' size. */
      const spaced = (line, size) => size > 0 && parseFloat(line) >= size * 1.1 && parseFloat(line) <= size * 1.8;
      check(spaced(d.nameLine, d.nameSize) && spaced(d.descLine, d.descSize), `${name}: names and lines on evenly spaced lines`, d);
      check(d.boxWidth !== null && d.width <= d.boxWidth + tol(0.5) && (d.boxRight === null || d.right <= d.boxRight + tol(0.5)) && d.width >= Math.min(d.boxWidth - 2, 20 * d.em) - tol(0.5),
        `${name}: the mode menu no wider than the message box and inside its right end`, d);
      check(d.otherName === d.ink && d.currentName === d.strong, `${name}: names in the menu's ink, the mode in use's in the strong ink`, d);
      check(d.desc[0] === d.quiet && d.desc[1] === '1', `${name}: a mode's line in the quiet ink, drawn whole`, d);
      check(parseFloat(d.head[0]) <= d.chat && parseFloat(d.head[0]) >= d.chat * 0.75 && d.head[1] === '500' && d.head[2] === d.quiet, `${name}: "Mode" no larger than the chat's size, at weight 500 in the quiet ink`, d);
      check(d.kbd[0] === '500' && d.kbd[1] === d.quiet, `${name}: the keys at weight 500 in the quiet ink`, d);
      check(d.otherIcon === d.quiet && d.currentIcon === d.strong && d.currentCheck === d.strong, `${name}: icons in the quiet ink, the mode in use's and its check in the strong ink`, d);
      check(d.planDrawn, `${name}: Plan's icon is drawn`, d);
      check(d.boxEdge === d.boxWant, `${name}: the message box keeps its focus edge while the menu is open`, d);
      if (kind === 'high-contrast') check(d.boxOutline[0] === 'solid' && parseFloat(d.boxOutline[1]) >= SP.edge(1, PX) - 0.02, `${name}: and its ring`, d);
      const look2 = { expect: 'The mode menu over the message box with a menu\'s soft shadow, "Mode" and the Shift and Tab keys in the quiet ink, each mode\'s name over its line, the mode in use named brighter with a bright check, Plan\'s icon a page with lines across it; the message box keeps its coloured focus edge.', note: 'The message box\'s edge turned grey, or a heavy dialog shadow, is wrong.' };
      if (name === 'dark') await shot('claude-menu-inks-03-mode-dark', look2);
      else await shot('claude-menu-inks-03-mode-hc', look2);
      await esc();
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    for (const id of ids) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readMenus };
