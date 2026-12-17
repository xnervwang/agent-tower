// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The header of a Claude Code conversation in a tab, as the Claude Code panel's new look draws it
 * (chat/src/ui/claude-page-head.js, chat/media/claude-page-head.js and .css). For test/vscode/chat/run.js on the
 * stand-in claude program, on a new conversation.
 *
 * In Dark 2026: the header is 35px high; Bookmarks, Session history and New session are 28px squares 3px under its top,
 * 2px apart, with corners of 6px, their marks 16px squares drawn in lines in their middle, the last one ending 7px past
 * the column's right edge, and their hovers are "Bookmarks", "Session history" and "New session". Under the pointer a
 * button takes the ghost button's fill and the strong ink. Before the conversation has a title its "Untitled" button is
 * not drawn; under the pointer it shows "Untitled" and a pencil after it, 6px past the words, in the quiet ink. A click
 * opens a box named Session name holding "Untitled"; Escape leaves the title, a new title and Enter renames the
 * conversation, whose tab then takes the title, and the header shows it bold in the strong ink from the column's left
 * edge. Then the same in Light 2026 for a button under the pointer and the title. Last, a new OpenCode conversation on
 * the fake backend has the same header: "Untitled" not drawn at rest, with its pencil under the pointer, and a click and
 * Enter rename the conversation through OpenCode's own rename, its tab and its header taking the title. Colours are
 * compared as the page resolves the panel's tokens, lengths within half a pixel. The theme is put back as it was.
 */
const C = require('./t2-cards');
const { rgba } = require('./claude-diff-sides');
const { pointerAway } = require('./pointer-away');
const { kit } = require('./t1-menu');

const NEAR = 0.5;
const SAME_INK = 0.004;
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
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
    cc: head.classList.contains('cc-head'), head: r(head), width: head.clientWidth, col,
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

    // PH1. The header and its three buttons.
    check(near(r.head.h, 35), 'the header is 35px high', r.head);
    check(r.buttons.map((b) => [b.id, b.title, b.label]).join() === 'headMarks,Bookmarks,Bookmarks,headHistory,Session history,Session history,headNew,New session,New session',
      'Bookmarks, Session history and New session, as the panel names them', r.buttons.map((b) => [b.id, b.title, b.label]));
    for (const b of r.buttons) {
      check(near(b.rect.w, 28) && near(b.rect.h, 28) && near(b.rect.y - r.head.y, 3) && b.radius === '6px', `${b.label}: a 28px square 3px under the header's top, corners of 6px`, b);
      check(!b.codicon && !!b.mark && near(b.mark.w, 16) && near(b.mark.h, 16) && near(b.mark.x - b.rect.x, 6) && near(b.mark.y - b.rect.y, 6) && b.stroke === '1.25px',
        `${b.label}: its mark a 16px square in its middle, drawn in lines 1.25px wide`, b);
    }
    const [m, hi, nw] = r.buttons;
    /* The marks are the drawings of the panel's new look: its bookmark on a 20px grid seen through the square at 2,2,
       its clock with the arrow turning back, a plus whose arms run from 2.625 to 13.375, and the rename pencil. */
    check(m.view === '2 2 16 16' && !!m.paths[0] && m.paths[0].d === 'M12.175 3.625L7.825',
      'Bookmarks: the panel\'s bookmark, drawn on its 20px grid', { view: m.view, paths: m.paths });
    check(hi.view === '0 0 16 16' && hi.paths.map((q) => q.d).join('|') === 'M1.836 6.38C2.587|M1.625 3.375L1.625|M8 4.625L8',
      'Session history: the panel\'s clock with its arrow turning back', hi.paths);
    check(nw.view === '0 0 16 16' && !!nw.paths[0] && near(nw.paths[0].x, 2.625) && near(nw.paths[0].y, 2.625) && near(nw.paths[0].w, 10.75) && near(nw.paths[0].h, 10.75),
      'New session: the panel\'s plus, its arms from 2.625 to 13.375', nw.paths);
    check(r.pencil.length === 1 && r.pencil[0] === 'M5.915 12.52L3.825', 'the rename pencil is the panel\'s', r.pencil);
    check(near(hi.rect.x - m.rect.right, 2) && near(nw.rect.x - hi.rect.right, 2), 'the buttons 2px apart', r.buttons.map((b) => b.rect));
    check(near(r.width - nw.rect.right, r.col - 7), 'the last button ends 7px past the column\'s right edge', { right: nw.rect.right, width: r.width, col: r.col });

    // PH2. "Untitled": not drawn at rest; under the pointer with its pencil.
    check(!!r.text && !r.text.disabled && !r.text.named && r.text.opacity === '0' && r.inner.words === 'Untitled' && r.edit.display === 'none',
      'before the conversation has a title its "Untitled" button is there but not drawn', r.text && { text: r.text, inner: r.inner, edit: r.edit });
    await f.locator('#pageHead .title-group').hover();
    const hv = await until(async () => { const x = await read(); return x && x.text.opacity === '1' && x.edit.display === 'block' ? x : null; }, 5000, 100) || await read();
    check(hv.text.opacity === '1' && hv.edit.display === 'block' && near(hv.edit.rect.w, 16) && near(hv.edit.rect.x - hv.inner.rect.right, 6) && sameInk(hv.edit.color, hv.tokens.quiet),
      'under the pointer "Untitled" shows, a 16px pencil in the quiet ink 6px after it', { text: hv.text, inner: hv.inner, edit: hv.edit, quiet: hv.tokens.quiet });
    check(near(hv.inner.rect.x, r.col), 'the title\'s words start at the column\'s left edge', { x: hv.inner.rect.x, col: r.col });
    await shot('claude-page-head-01-untitled', { features: ['claude-page-head'], part: C.EDITOR,
      expect: 'A new Claude Code conversation in a tab, Dark 2026, the pointer on the left of the header: "Untitled" in the header\'s top left with a small grey pencil after it, and at the right three line-drawn marks (a bookmark, a clock with an arrow turning back, a plus) in 28px squares close together. Not: an empty header with no "Untitled" under the pointer, bold "Untitled", the icon font\'s thinner marks, or the buttons spread 6px apart.' });

    // PH3. A button under the pointer.
    await f.locator('#headHistory').hover();
    const bh = await until(async () => { const x = await read(); return x && sameInk(x.buttons[1].bg, x.tokens.ghost) ? x : null; }, 5000, 100) || await read();
    check(sameInk(bh.buttons[1].bg, bh.tokens.ghost) && sameInk(bh.buttons[1].color, bh.tokens.strong), 'under the pointer a button takes the ghost button\'s fill and the strong ink',
      { button: bh.buttons[1], tokens: bh.tokens });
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
    await f.locator('#headNew').hover();
    const lh = await until(async () => { const x = await read(); return x && sameInk(x.buttons[2].bg, x.tokens.ghost) ? x : null; }, 5000, 100) || await read();
    check(sameInk(lh.buttons[2].bg, lh.tokens.ghost) && sameInk(lh.buttons[2].color, lh.tokens.strong), 'Light 2026: under the pointer a button takes the ghost button\'s fill and the strong ink',
      { button: lh.buttons[2], tokens: lh.tokens });
    await shot('claude-page-head-03-light', { features: ['claude-page-head'], part: C.EDITOR,
      expect: `The conversation in Light 2026 with the pointer on New session: "${TITLE}" in bold dark ink at the header's left, the plus on a faint grey rounded square at the right. Not: a white header with no fill under the pointer, or a pale title.` });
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
        && o.buttons.map((b) => b.label).join() === 'Bookmarks,Session history,New session',
        'PH6: the OpenCode page has the same header, its "Untitled" title button there but not drawn, then Bookmarks, Session history and New session', o && { cc: o.cc, text: o.text, inner: o.inner, buttons: o.buttons.map((b) => b.label) });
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
        expect: `An OpenCode conversation in a tab, Light 2026, renamed from its header: "${OC_TITLE}" in bold dark ink at the header's left, the tab named "${OC_TITLE}", and at the right the same three line-drawn marks (a bookmark, a clock with an arrow turning back, a plus). Not: an empty header, a VS Code input box at the top of the window, or "Untitled".` });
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
