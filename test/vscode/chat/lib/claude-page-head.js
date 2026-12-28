// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The header of a Claude Code conversation in a tab, as the Claude Code panel's new look draws it
 * (chat/src/ui/claude-page-head.js, chat/media/claude-page-head.js and .css). For test/vscode/chat/run.js on the
 * stand-in claude program, on a new conversation.
 *
 * In Dark 2026, checked for a clean layout rather than for the panel's pixels: the header holds its one button,
 * Bookmarks, a square inside it with rounded corners, its mark a square about the words' size drawn in thin lines in
 * its middle, ending near the column's right edge and inside the page, its hover "Bookmarks"; there is no Session
 * history or New session (the conversation list and the tab's title bar have those). Under the pointer the button
 * takes the ghost button's fill and the strong ink. Before the conversation has a title its "Untitled" button is not
 * drawn; under the pointer it shows "Untitled" and a pencil after it, just past the words, in the quiet ink. A click
 * opens a box named Session name holding "Untitled"; Escape leaves the title, a new title and Enter renames the
 * conversation, whose tab then takes the title, and the header shows it bold in the strong ink from the column's left
 * edge. Then the same in Light 2026 for a button under the pointer and the title. Last, a new OpenCode conversation on
 * the fake backend has the same header: "Untitled" not drawn at rest, with its pencil under the pointer, and a click
 * and Enter rename the conversation through OpenCode's own rename, its tab and its header taking the title. Colours
 * are compared as the page resolves the panel's tokens, lengths within half a pixel. The theme is put back as it was.
 */
const C = require('./t2-cards');
const { rgba } = require('./claude-diff-sides');
const { pointerAway } = require('./pointer-away');
const { kit } = require('./t1-menu');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const NEAR = 0.5;
const SAME_INK = 0.004;
const near = (a, b) => SP.near(a, b, PX, NEAR);
const sameInk = (a, b) => { const x = rgba(a), y = rgba(b); return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= SAME_INK); };
const TITLE = 'Header rename';
const OC_TITLE = 'OpenCode header rename';

/* The header as the page draws it: its box, its title's parts and its buttons, with the panel's tokens resolved. */
function readHead() {
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right }; };
  const probe = (value, prop = 'color') => { const s = document.createElement('span'); s.style[prop] = value; document.body.appendChild(s); const c = getComputedStyle(s)[prop]; s.remove(); return c; };
  const head = document.getElementById('pageHead');
  if (!head) return null;
  const text = head.querySelector('.title-text');
  const inner = head.querySelector('.title-inner');
  const edit = head.querySelector('.title-edit');
  const box = head.querySelector('.title-input');
  const k = (e) => e && getComputedStyle(e);
  const b = document.body.classList;
  const col = Math.max(parseFloat(getComputedStyle(document.body).getPropertyValue('--chat-edge')) || 16, (head.clientWidth - (parseFloat(getComputedStyle(document.body).getPropertyValue('--dock')) || 1280)) / 2);
  return {
    theme: b.contains('vscode-high-contrast') ? 'hc' : b.contains('vscode-light') ? 'light' : 'dark',
    cc: head.classList.contains('cc-head'), head: r(head), width: head.clientWidth, col, font: parseFloat(getComputedStyle(head).fontSize),
    tokens: { ghost: probe('var(--cc-ghost-hover)', 'backgroundColor'), strong: probe('var(--cc-ink-strong)'), quiet: probe('var(--cc-quiet)') },
    text: text ? { rect: r(text), disabled: text.disabled, named: text.hasAttribute('data-named'), opacity: k(text).opacity, visibility: k(text).visibility, color: k(text).color, title: text.title } : null,
    inner: inner ? { rect: r(inner), words: inner.textContent, weight: k(inner).fontWeight } : null,
    edit: edit ? { rect: r(edit), display: k(edit).display, color: k(edit).color } : null,
    box: box ? { label: box.getAttribute('aria-label'), value: box.value, focused: document.activeElement === box } : null,
    buttons: [...head.querySelectorAll('.head-btn')].map((x) => ({ id: x.id, title: x.title, label: x.getAttribute('aria-label'), rect: r(x), radius: k(x).borderTopLeftRadius,
      bg: k(x).backgroundColor, color: k(x).color, mark: r(x.querySelector('svg')), codicon: !!x.querySelector('.codicon'), stroke: x.querySelector('svg') ? k(x.querySelector('svg')).strokeWidth : '',
      view: x.querySelector('svg') ? x.querySelector('svg').getAttribute('viewBox') : '',
      paths: [...x.querySelectorAll('svg path')].map((q) => { const g = q.getBBox(); return { d: (q.getAttribute('d') || '').split(' ').slice(0, 2).join(' '), x: g.x, y: g.y, w: g.width, h: g.height }; }) })),
    pencil: edit ? [...edit.querySelectorAll('path')].map((q) => (q.getAttribute('d') || '').split(' ').slice(0, 2).join(' ')) : [],
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const conf = (key) => call('return vscode.workspace.getConfiguration("workbench").inspect(arg).globalValue;', key);
  const put = (key, value) => call(`await vscode.workspace.getConfiguration("workbench").update(arg[0], arg[1] === null ? undefined : arg[1], vscode.ConfigurationTarget.Global);
    return true;`, [key, value === undefined ? null : value]);
  const themeWas = await conf('colorTheme');
  const conv = await C.open(t, { channel: 'Stand-in page head' });
  if (!conv) return;
  const { f } = conv;
  const read = () => f.evaluate(readHead);
  const inTheme = (theme) => until(async () => { const r = await read(); return r && r.theme === theme ? r : null; }, 20000, 300);
  const away = () => pointerAway(page, f, until);
  const tabLabels = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
  let changed = false;
  try {
    changed = true;
    await put('colorTheme', 'Dark 2026');
    await away();
    const r = await inTheme('dark') || await read();
    if (!check(!!r && r.cc, 'the Claude Code page in a tab has the panel\'s header', r && { cc: r.cc })) return;

    // PH1. The header and its one button.
    const fs = r.font;
    /* The header holds its button, with no more than its words' size to spare. */
    const b0 = r.buttons[0];
    check(!!b0 && r.head.h >= b0.rect.h - tol(NEAR) && r.head.h - b0.rect.h <= fs, 'the header holds its button with little to spare', { head: r.head, button: b0 && b0.rect, font: fs });
    check(r.buttons.map((b) => [b.id, b.title, b.label]).join() === 'headMarks,Bookmarks,Bookmarks',
      'Bookmarks alone, as the panel names it', r.buttons.map((b) => [b.id, b.title, b.label]));
    for (const b of r.buttons) {
      /* A square 1.6 to 2.6 times the words' size inside the header, rounded less than half its height. */
      check(near(b.rect.w, b.rect.h) && b.rect.h >= fs * 1.6 && b.rect.h <= fs * 2.6 && b.rect.y >= r.head.y - tol(NEAR) && b.rect.y + b.rect.h <= r.head.y + r.head.h + tol(NEAR)
        && parseFloat(b.radius) > 0 && parseFloat(b.radius) < b.rect.h / 2, `${b.label}: a square inside the header with rounded corners`, b);
      /* The mark square, 0.9 to 1.6 times the words' size, in the button's middle, in lines a thirteenth to a sixth of
         that size wide. */
      check(!b.codicon && !!b.mark && near(b.mark.w, b.mark.h) && b.mark.w >= fs * 0.9 && b.mark.w <= fs * 1.6 && near(b.mark.x - b.rect.x, (b.rect.w - b.mark.w) / 2)
        && near(b.mark.y - b.rect.y, (b.rect.h - b.mark.h) / 2) && parseFloat(b.stroke) >= fs / 13 - 0.05 && parseFloat(b.stroke) <= fs / 6,
        `${b.label}: its mark a square in its middle, drawn in thin lines`, b);
    }
    const m = r.buttons[0] || { rect: {}, paths: [] };
    /* The marks are the drawings of the panel's new look: its bookmark on a 20px grid seen through the square at 2,2,
       and the rename pencil. */
    check(m.view === '2 2 16 16' && !!m.paths[0] && m.paths[0].d === 'M12.175 3.625L7.825',
      'Bookmarks: the panel\'s bookmark, drawn on its 20px grid', { view: m.view, paths: m.paths });
    check(r.pencil.length === 1 && r.pencil[0] === 'M5.915 12.52L3.825', 'the rename pencil is the panel\'s', r.pencil);
    /* Inside the page, ending within the words' size of the column's right edge. */
    check(m.rect.right <= r.width + tol(NEAR) && Math.abs((r.width - m.rect.right) - r.col) <= fs, 'Bookmarks ends near the column\'s right edge, inside the page', { right: m.rect.right, width: r.width, col: r.col });

    // PH2. "Untitled": not drawn at rest; under the pointer with its pencil.
    check(!!r.text && !r.text.disabled && !r.text.named && r.text.opacity === '0' && r.inner.words === 'Untitled' && r.edit.display === 'none',
      'before the conversation has a title its "Untitled" button is there but not drawn', r.text && { text: r.text, inner: r.inner, edit: r.edit });
    await f.locator('#pageHead .title-group').hover();
    const hv = await until(async () => { const x = await read(); return x && x.text.opacity === '1' && x.edit.display === 'block' ? x : null; }, 5000, 100) || await read();
    /* The pencil 0.9 to 1.6 times the words' size, after them by more than none and no more than that size. */
    const pg = hv.edit.rect.x - hv.inner.rect.right;
    check(hv.text.opacity === '1' && hv.edit.display === 'block' && hv.edit.rect.w >= fs * 0.9 && hv.edit.rect.w <= fs * 1.6 && pg > 0 && pg <= fs && sameInk(hv.edit.color, hv.tokens.quiet),
      'under the pointer "Untitled" shows, a pencil in the quiet ink just after it', { text: hv.text, inner: hv.inner, edit: hv.edit, quiet: hv.tokens.quiet });
    check(near(hv.inner.rect.x, r.col), 'the title\'s words start at the column\'s left edge', { x: hv.inner.rect.x, col: r.col });
    await shot('claude-page-head-01-untitled', { features: ['claude-page-head'], part: C.EDITOR,
      expect: 'A new Claude Code conversation in a tab, Dark 2026, the pointer on the left of the header: "Untitled" in the header\'s top left with a small grey pencil after it, and at the right one line-drawn bookmark in a small square, the header empty between them. Not: an empty header with no "Untitled" under the pointer, bold "Untitled", the icon font\'s thinner mark, a clock or a plus beside the bookmark, or a gap at the right where buttons were.' });

    // PH3. The button under the pointer.
    await f.locator('#headMarks').hover();
    const bh = await until(async () => { const x = await read(); return x && x.buttons[0] && sameInk(x.buttons[0].bg, x.tokens.ghost) ? x : null; }, 5000, 100) || await read();
    check(!!bh.buttons[0] && sameInk(bh.buttons[0].bg, bh.tokens.ghost) && sameInk(bh.buttons[0].color, bh.tokens.strong), 'under the pointer Bookmarks takes the ghost button\'s fill and the strong ink',
      { button: bh.buttons[0], tokens: bh.tokens });
    await away();

    // PH4. Rename from the header: Escape leaves it, Enter renames.
    await f.locator('#pageHead .title-text').click();
    const op = await until(async () => { const x = await read(); return x && x.box && x.box.focused ? x : null; }, 5000, 100) || await read();
    check(!!op.box && op.box.label === 'Session name' && op.box.value === 'Untitled', 'a click opens a box named Session name holding "Untitled", with the focus', op.box);
    await f.locator('#pageHead .title-input').fill('Not kept');
    await f.locator('#pageHead .title-input').press('Escape');
    const esc = await until(async () => { const x = await read(); return x && !x.box ? x : null; }, 5000, 100) || await read();
    check(!esc.box && esc.inner.words === 'Untitled' && !esc.text.named, 'Escape closes the box and leaves the conversation untitled', { box: esc.box, inner: esc.inner });
    await f.locator('#pageHead .title-text').click();
    await until(async () => { const x = await read(); return x && x.box && x.box.focused ? x : null; }, 5000, 100);
    await f.locator('#pageHead .title-input').fill(TITLE);
    await f.locator('#pageHead .title-input').press('Enter');
    const tab = await until(async () => { const l = await tabLabels(); return (l || []).some((x) => String(x).startsWith(TITLE)) ? l : null; }, 20000, 300);
    check(!!tab, `Enter renames the conversation: its tab takes "${TITLE}"`, tab || await tabLabels());
    await away();
    const nm = await until(async () => { const x = await read(); return x && x.text.named && x.inner.words === TITLE ? x : null; }, 10000, 200) || await read();
    check(nm.text.named && nm.inner.words === TITLE && nm.text.opacity === '1' && nm.inner.weight === '600' && sameInk(nm.text.color, nm.tokens.strong) && near(nm.inner.rect.x, nm.col),
      'the header shows the title bold in the strong ink from the column\'s left edge', { text: nm.text, inner: nm.inner, strong: nm.tokens.strong });
    await shot('claude-page-head-02-named', { features: ['claude-page-head'], part: C.EDITOR,
      expect: `The same conversation after its title was changed in the header, Dark 2026: "${TITLE}" in bold in the header's top left, no pencil (the pointer is away), the tab named "${TITLE}". Not: "Untitled", a box still open in the header, or a VS Code input box at the top of the window.` });

    // PH5. Light 2026.
    await put('colorTheme', 'Light 2026');
    const lt = await inTheme('light') || await read();
    check(!!lt && lt.theme === 'light' && sameInk(lt.text.color, lt.tokens.strong), 'Light 2026: the title in the light theme\'s strong ink', lt && { color: lt.text.color, strong: lt.tokens.strong });
    await f.locator('#headMarks').hover();
    const lh = await until(async () => { const x = await read(); return x && x.buttons[0] && sameInk(x.buttons[0].bg, x.tokens.ghost) ? x : null; }, 5000, 100) || await read();
    check(!!lh.buttons[0] && sameInk(lh.buttons[0].bg, lh.tokens.ghost) && sameInk(lh.buttons[0].color, lh.tokens.strong), 'Light 2026: under the pointer Bookmarks takes the ghost button\'s fill and the strong ink',
      { button: lh.buttons[0], tokens: lh.tokens });
    await shot('claude-page-head-03-light', { features: ['claude-page-head'], part: C.EDITOR,
      expect: `The conversation in Light 2026 with the pointer on Bookmarks: "${TITLE}" in bold dark ink at the header's left, the bookmark on a faint grey rounded square at the right, nothing beside it. Not: a white header with no fill under the pointer, or a pale title.` });
    await away();

    // PH6. An OpenCode conversation's header: the same title button, renaming through OpenCode.
    const k = kit(t);
    const known = ((await k.tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");');
    const ocId = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    try {
      const of = ocId ? await until(() => k.pageOf(ocId), 30000) : null;
      if (!check(!!of && (await of.evaluate(() => document.body.dataset.agent)) === 'OpenCode', 'PH6: New OpenCode Conversation opens an OpenCode page in a tab', ocId)) return;
      const oread = () => of.evaluate(readHead);
      await pointerAway(page, of, until);
      const o = await until(async () => { const x = await oread(); return x && x.text ? x : null; }, 10000, 200) || await oread();
      check(!!o && o.cc && !!o.text && !o.text.named && o.text.opacity === '0' && o.inner.words === 'Untitled' && o.edit.display === 'none'
        && o.buttons.map((b) => b.label).join() === 'Bookmarks',
        'PH6: the OpenCode page has the same header, its "Untitled" title button there but not drawn, then Bookmarks alone', o && { cc: o.cc, text: o.text, inner: o.inner, buttons: o.buttons.map((b) => b.label) });
      await of.locator('#pageHead .title-group').hover();
      const oh = await until(async () => { const x = await oread(); return x && x.text && x.text.opacity === '1' && x.edit.display === 'block' ? x : null; }, 5000, 100) || await oread();
      check(!!oh && oh.text.opacity === '1' && oh.edit.display === 'block' && sameInk(oh.edit.color, oh.tokens.quiet), 'PH6: under the pointer "Untitled" shows with its pencil in the quiet ink',
        oh && { text: oh.text, edit: oh.edit });
      await of.locator('#pageHead .title-text').click();
      const ob = await until(async () => { const x = await oread(); return x && x.box && x.box.focused ? x : null; }, 5000, 100) || await oread();
      check(!!ob.box && ob.box.label === 'Session name' && ob.box.value === 'Untitled', 'PH6: a click opens the box named Session name holding "Untitled"', ob.box);
      await of.locator('#pageHead .title-input').fill(OC_TITLE);
      await of.locator('#pageHead .title-input').press('Enter');
      const otab = await until(async () => { const l = await tabLabels(); return (l || []).some((x) => String(x).startsWith(OC_TITLE)) ? l : null; }, 20000, 300);
      check(!!otab, `PH6: Enter renames the OpenCode conversation: its tab takes "${OC_TITLE}"`, otab || await tabLabels());
      await pointerAway(page, of, until);
      const on = await until(async () => { const x = await oread(); return x && x.text && x.text.named && x.inner.words === OC_TITLE ? x : null; }, 10000, 200) || await oread();
      check(!!on && on.text.named && on.inner.words === OC_TITLE && on.text.opacity === '1' && on.inner.weight === '600' && sameInk(on.text.color, on.tokens.strong),
        'PH6: the OpenCode page\'s header shows the title bold in the strong ink', on && { text: on.text, inner: on.inner });
      await shot('claude-page-head-04-opencode', { features: ['claude-page-head'], part: C.EDITOR,
        expect: `An OpenCode conversation in a tab, Light 2026, renamed from its header: "${OC_TITLE}" in bold dark ink at the header's left, the tab named "${OC_TITLE}", and at the right the same line-drawn bookmark alone. Not: an empty header, a clock or a plus beside the bookmark, a VS Code input box at the top of the window, or "Untitled".` });
    } finally {
      await k.close(ocId);
    }
  } finally {
    await away().catch(() => {});
    if (changed) await put('colorTheme', themeWas).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readHead };
