// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The marks of the row under the message box of a new Claude Code conversation, and the keyboard's focus on that row,
 * on the stand-in claude program (lib/t3-replies-common.js), as the Claude Code panel's new look draws them: the add
 * button's plus, the commands button's slash in its box and the send button's arrow are lines cut out of the button's
 * ink in a mark's size, the font's glyphs gone; with nothing to send the arrow is the mode colour 70% over the box's
 * raised ground, (213,135,100) in Light 2026, the page's clay (palette.css's deep orange, from Agent Tower's icon) over white. In a light
 * theme the box is white 40% into the editor's background whatever the page's ground. Tab from the typing goes to the
 * row, whose button shows its focus with a whole ring that runs over none of the row's other parts; the box's edge is
 * then the resting one, the mode's colour coming back once the typing has the focus again. In Dark 2026 and Light 2026;
 * sizes within half a pixel. The theme is put back as it was.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
const NEAR = 0.5;
let PX = 1;

/* In the page: each mark's box, mask and ink, the glyph before it, the box's ground and edge, and the theme. */
function readMarks() {
  const mark = (sel) => {
    const e = document.querySelector(sel);
    if (!e || !e.getClientRects().length || e.closest('[hidden]')) return null;
    const s = getComputedStyle(e);
    const b = e.getBoundingClientRect();
    return { w: b.width, h: b.height, mask: s.maskImage || s.webkitMaskImage || '', ink: s.backgroundColor, glyph: getComputedStyle(e, '::before').content,
      border: s.borderTopWidth, size: s.fontSize };
  };
  const box = document.getElementById('composer');
  const cls = document.body.classList;
  return { theme: cls.contains('vscode-light') ? 'light' : cls.contains('vscode-dark') ? 'dark' : '', plus: mark('#attach > .codicon'),
    slash: mark('#slashBtn > span'), arrow: mark('#send > .codicon'), empty: document.getElementById('send').classList.contains('empty'),
    sendOpacity: getComputedStyle(document.getElementById('send')).opacity, ground: getComputedStyle(box).backgroundColor,
    edge: getComputedStyle(box).borderTopColor, icon: parseFloat(getComputedStyle(document.body).getPropertyValue('--cc-icon')) || 16 };
}

/* In the page: the box's ground with the page's own ground made the side bar's of Light 2026, as on a side bar page. */
function groundOnSideBar() {
  const box = document.getElementById('composer');
  const was = box.style.getPropertyValue('--page-bg');
  box.style.setProperty('--page-bg', 'rgb(250, 250, 253)');
  const got = getComputedStyle(box).backgroundColor;
  if (was) box.style.setProperty('--page-bg', was); else box.style.removeProperty('--page-bg');
  return got;
}

/* In the page: the element with the focus, its ring, and the box's edge; for a part of the row, how far its ring runs
   past the inner edge of a box round it that hides what runs past it (`cut`) and over another part of the row the
   keyboard reaches (`over`, the most of the two lengths either way, with that part's id). */
function readFocus() {
  const e = document.activeElement;
  const s = e ? getComputedStyle(e) : null;
  let cut = 0, over = 0, overWhat = '';
  if (e && e.closest('#tools') && s.outlineStyle !== 'none') {
    const b = e.getBoundingClientRect();
    const grow = (parseFloat(s.outlineOffset) || 0) + (parseFloat(s.outlineWidth) || 0);
    const ring = { left: b.left - grow, top: b.top - grow, right: b.right + grow, bottom: b.bottom + grow };
    for (let a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const c = getComputedStyle(a);
      const hides = (v) => v === 'hidden' || v === 'clip';
      const r = a.getBoundingClientRect();
      const l = r.left + a.clientLeft, t = r.top + a.clientTop;
      if (hides(c.overflowX)) cut = Math.max(cut, l - ring.left, ring.right - (l + a.clientWidth));
      if (hides(c.overflowY)) cut = Math.max(cut, t - ring.top, ring.bottom - (t + a.clientHeight));
    }
    for (const o of document.getElementById('tools').querySelectorAll('button, select, summary, input, a[href], [tabindex]')) {
      if (o === e || o.contains(e) || e.contains(o) || o.closest('[hidden]') || !o.getClientRects().length) continue;
      const q = o.getBoundingClientRect();
      const w = Math.min(ring.right, q.right) - Math.max(ring.left, q.left), h = Math.min(ring.bottom, q.bottom) - Math.max(ring.top, q.top);
      if (w > 0 && h > 0 && Math.min(w, h) > over) { over = Math.min(w, h); overWhat = o.id || o.className; }
    }
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  return { id: e ? e.id || e.className || e.tagName : '', inTools: !!(e && e.closest('#tools')), outline: s ? s.outlineStyle : '', width: s ? s.outlineWidth : '',
    offset: s ? s.outlineOffset : '', cut: r2(cut), over: r2(over), overWhat, edge: getComputedStyle(document.getElementById('composer')).borderTopColor };
}

/* A computed colour's red, green and blue from 0 to 255: rgb() gives them so, color(srgb …), what color-mix() resolves
   to, from 0 to 1. */
/* In the page: the message box made `w` pixels wide (0 puts it back), and, three frames on, once the page has fitted
   the row to the new width (composer-fit.js fits it in the frame after the box's size is seen), the row's parts the
   keyboard reaches in the order they are seen, each by id or class, with whether the model's name is over the add
   button. Parts whose middles are within 8px of the first on a line are on that line, as claude-footer-tab.js has it,
   so that a part whose middle a zoomed-out window lays a fraction of a pixel higher stays in its place from the left. */
function narrowRow(w) {
  const box = document.getElementById('composer');
  if (w) box.style.width = `${w}px`; else box.style.removeProperty('width');
  const read = () => {
    const tools = document.getElementById('tools');
    const parts = [...tools.querySelectorAll('button, select, summary, input, a[href], [tabindex]')].filter((e) => !e.disabled && e.tabIndex >= 0
      && e.type !== 'file' && !e.closest('[hidden]') && e.getClientRects().length && e.getBoundingClientRect().width > 0)
      .map((e) => { const b = e.getBoundingClientRect(); return { id: e.id || e.className, mid: b.top + b.height / 2, left: b.left }; });
    parts.sort((a, b) => a.mid - b.mid);
    const lines = [];
    for (const x of parts) { const l = lines[lines.length - 1]; if (l && x.mid - l.mid <= 8) l.parts.push(x); else lines.push({ mid: x.mid, parts: [x] }); }
    const seen = lines.flatMap((l) => l.parts.sort((a, b) => a.left - b.left).map((x) => x.id));
    const model = document.getElementById('model');
    const add = document.getElementById('attach');
    const over = !!model && !!add && !add.hidden && model.getBoundingClientRect().bottom <= add.getBoundingClientRect().top + 1;
    return { width: box.getBoundingClientRect().width, seen, over };
  };
  return new Promise((done) => {
    let frames = 3;
    const next = () => { if (--frames > 0) requestAnimationFrame(next); else done(read()); };
    requestAnimationFrame(next);
  });
}

const rgb = (v) => {
  const s = String(v);
  const n = (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  return /^color\(srgb/.test(s) ? n.map((x) => x * 255) : n;
};
const close = (a, b, d = 1) => a.length === 3 && b.length === 3 && a.every((x, i) => Math.abs(x - b[i]) <= d);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'footer-marks');
  if (!c) return;
  try {
    for (const [name, tag] of THEMES) {
      await theme(name);
      const got = await until(async () => { const v = await c.f.evaluate(readMarks).catch(() => null); return v && v.theme === tag && v.arrow ? v : null; }, 20000, 200);
      if (!check(!!got, `${name}: the page is in the theme with its send button`, await c.f.evaluate(readMarks).catch((e) => String(e)))) continue;
      const drawn = (m, what) => check(!!m && /data:image\/svg/.test(m.mask) && m.glyph === 'none' && Math.abs(m.w - got.icon) <= NEAR && Math.abs(m.h - got.icon) <= NEAR && m.size === '0px' && m.border === '0px',
        `${name}: ${what} is a mark of lines ${got.icon}px square cut from the button's ink, the font's glyph gone`, m);
      drawn(got.arrow, "the send button's arrow");
      if (got.plus) drawn(got.plus, "the add button's plus");
      if (got.slash) drawn(got.slash, "the commands button's slash in its box");
      check(!!got.plus || !!got.slash, `${name}: the add or the commands button is in the row`, got);
      check(got.empty && got.sendOpacity === '1', `${name}: with nothing to send the send button is whole, not dimmed`, got);
      if (tag === 'light') {
        check(close(rgb(got.arrow.ink), [213, 135, 100]), `${name}: the empty send arrow is the page's clay 70% over the white box, (213,135,100)`, got.arrow.ink);
        check(close(rgb(got.ground), [255, 255, 255]), `${name}: the message box is white`, got.ground);
        const side = await c.f.evaluate(groundOnSideBar);
        check(close(rgb(side), [255, 255, 255]), `${name}: on the side bar's ground (250,250,253) the box is still white 40% into the editor's white`, side);
      }

      /* Tab from the typing to the row, and back. */
      await c.f.focus('#input', { timeout: 5000 });
      const typing = await c.f.evaluate(readFocus);
      await c.f.press('#input', 'Tab', { timeout: 5000 });
      const onRow = await until(async () => { const v = await c.f.evaluate(readFocus); return v.inTools ? v : null; }, 5000, 100);
      if (check(!!onRow, `${name}: Tab from the typing goes to a button of the row`, await c.f.evaluate(readFocus))) {
        /* At least one screen pixel wide (lib/screen-px.js), cut by no box round it, over no other part of the row. */
        check(onRow.outline === 'solid' && parseFloat(onRow.width) >= SP.edge(1, PX) - 0.02 && onRow.cut <= 0.5 && onRow.over <= 0.5,
          `${name}: its focus ring is solid and whole, over none of the row's other parts`, onRow);
        check(onRow.edge !== typing.edge, `${name}: the box's edge leaves the mode's colour while the row has the focus`, { typing: typing.edge, row: onRow.edge });
        const opts = { features: ['claude-footer-marks'], part: common.EDITOR,
          expect: `${name}. A new Claude Code conversation, nothing sent. Under the message box, at the left a thin plus and a slash in a small box with round corners, drawn in thin lines of one weight, not font glyphs; at the right end the send button, a ${tag === 'dark' ? 'faint orange' : 'pale orange'} square holding an up arrow drawn in lines of a medium weight with a straight shaft and an open head, not a thin folded glyph. The first button of the row has a thin ring, whole and touching none of the buttons beside it, and the message box's edge is the plain grey of a box at rest, not orange. No red error card.` };
        if (tag === 'dark') await shot('claude-footer-marks-01-dark', opts);
        else await shot('claude-footer-marks-02-light', opts);
      }
      await c.f.focus('#input', { timeout: 5000 });
      const back = await until(async () => { const v = await c.f.evaluate(readFocus); return v.id === 'input' ? v : null; }, 5000, 100);
      check(!!back && back.edge === typing.edge, `${name}: with the typing focused again the box's edge is the mode's colour again`, { back, typing: typing.edge });
    }
    /* A box 340px wide, the model's name on a line over the buttons: Tab from the typing goes to it first, as in the
       panel's footer, the next Tab to what is seen after it, and Shift+Tab there back to the typing. */
    await c.f.evaluate(narrowRow, 340);
    const row = await until(async () => { const v = await c.f.evaluate(narrowRow, 340); return v.over && v.seen.length >= 3 ? v : null; }, 10000, 100);
    if (check(!!row, "340px wide, the model's name is on a line over the add button", await c.f.evaluate(narrowRow, 340))) {
      await c.f.focus('#input', { timeout: 5000 });
      await c.f.press('#input', 'Tab', { timeout: 5000 });
      const first = await until(async () => { const v = await c.f.evaluate(readFocus); return v.inTools ? v : null; }, 5000, 100);
      check(!!first && first.id === 'model' && row.seen[0] === 'model', "340px wide, Tab from the typing goes first to the model's name", { first, seen: row.seen });
      await page.keyboard.press('Tab');
      const second = await until(async () => { const v = await c.f.evaluate(readFocus); return v.id !== 'model' ? v : null; }, 5000, 100);
      check(!!second && second.id === row.seen[1], `340px wide, the next Tab goes to ${row.seen[1]}, the part seen after it`, { second, seen: row.seen });
      await c.f.focus('#model', { timeout: 5000 });
      await page.keyboard.press('Shift+Tab');
      const back = await until(async () => { const v = await c.f.evaluate(readFocus); return v.id === 'input' ? v : null; }, 5000, 100);
      check(!!back, "340px wide, Shift+Tab on the model's name goes back to the typing", await c.f.evaluate(readFocus));
    }
    await c.f.evaluate(narrowRow, 0);
    common.drewCleanly(check, await c.state(), 'the conversation whose footer marks were read');
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readMarks, narrowRow };
