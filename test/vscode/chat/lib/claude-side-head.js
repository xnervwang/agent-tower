// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The header of a Claude Code conversation in the sidebar, as the Claude Code panel's new look draws it there
 * (chat/src/ui/claude-page-head.js with sideBar, chat/media/claude-side-head.css). For test/vscode/chat/run.js on the
 * stand-in claude program, on a new conversation in the secondary side bar.
 *
 * In Dark 2026: before the conversation has a title the header is not shown, keeping its room. Once the host has renamed it, the header
 * is drawn first on the page with the title in bold in the strong ink from the column's left edge, and Bookmarks alone
 * after it: no Session history or New session (the view's title bar has them), no hairline under the header, which
 * holds its title and Bookmarks and is no higher than Bookmarks and a line of the title's words; Bookmarks a square
 * about one to two and a half of the title's letters high, on the header's middle line, at the column's right end, its
 * corners round, its mark square in its middle drawn in thin lines. Under the pointer Bookmarks takes the ghost
 * button's fill and the strong ink; a click opens the Bookmarks panel and a second click closes it. A click on the
 * title opens a box named Session name holding the title, all of it selected, where the title was, inside the header
 * and ending a little before Bookmarks, not over it; Escape leaves the title, Enter renames the conversation (the
 * page's title follows the host's) and leaving the box renames it too. Then the same header in Light 2026, its
 * Bookmarks as wide as in Dark 2026. Colours are compared as the page resolves the panel's tokens, lengths that should
 * match within half a pixel. The engine for new conversations, the theme and the channel setting are put
 * back as they were.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const { NEW_IN_SIDEBAR } = require('./window');
const path = require('path');
const { kit } = require('./t1-menu');
const { rgba } = require('./claude-diff-sides');
const { pointerAway } = require('./pointer-away');
const { sideLeftAsFound } = require('./editor-room');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const SIDE = '#workbench\\.parts\\.auxiliarybar';
const VIEW = 'agentTower.chat.sidebarSecondary';
const NEAR = 0.5;
const SAME_INK = 0.004;
const near = (a, b) => SP.near(a, b, PX, NEAR);
const sameInk = (a, b) => { const x = rgba(a), y = rgba(b); return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= SAME_INK); };
const FIRST = 'Side bar header';
const SECOND = 'Renamed in the side bar';
const THIRD = 'Renamed by leaving';

/* In the page: the header as it draws it, its title's parts, its buttons and the Bookmarks panel, with the panel's
   tokens resolved. */
function readSide() {
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right }; };
  const probe = (value, prop = 'color') => { const s = document.createElement('span'); s.style[prop] = value; document.body.appendChild(s); const c = getComputedStyle(s)[prop]; s.remove(); return c; };
  const b = document.body.classList;
  const out = { place: document.documentElement.dataset.place || '', conversation: document.body.dataset.conversation || '', title: document.title,
    theme: b.contains('vscode-high-contrast') ? 'hc' : b.contains('vscode-light') ? 'light' : 'dark' };
  const head = document.getElementById('pageHead');
  if (!head) return { ...out, head: null };
  const k = (e) => e && getComputedStyle(e);
  const hs = k(head);
  const text = head.querySelector('.title-text');
  const inner = head.querySelector('.title-inner');
  const box = head.querySelector('.title-input');
  const panel = document.getElementById('marksPanel');
  const col = Math.max(parseFloat(getComputedStyle(document.body).getPropertyValue('--chat-edge')) || 16, (head.clientWidth - (parseFloat(getComputedStyle(document.body).getPropertyValue('--dock')) || 1280)) / 2);
  return {
    ...out, first: document.body.firstElementChild === head, sideBar: head.hasAttribute('data-side-bar'), display: hs.display, visibility: hs.visibility, rect: r(head), col,
    border: hs.borderBottomWidth, padTop: hs.paddingTop, padBottom: hs.paddingBottom,
    tokens: { ghost: probe('var(--cc-ghost-hover)', 'backgroundColor'), strong: probe('var(--cc-ink-strong)') },
    text: text ? { rect: r(text), named: text.hasAttribute('data-named'), opacity: k(text).opacity, color: k(text).color } : null,
    inner: inner ? { rect: r(inner), words: inner.textContent, weight: k(inner).fontWeight, size: parseFloat(k(inner).fontSize) } : null,
    box: box ? { rect: r(box), label: box.getAttribute('aria-label'), value: box.value, focused: document.activeElement === box, all: box.selectionStart === 0 && box.selectionEnd === box.value.length } : null,
    buttons: [...head.querySelectorAll('.head-btn')].map((x) => ({ id: x.id, title: x.title, rect: r(x), radius: k(x).borderTopLeftRadius, bg: k(x).backgroundColor, color: k(x).color,
      pressed: x.getAttribute('aria-pressed'), mark: r(x.querySelector('svg')), stroke: x.querySelector('svg') ? k(x.querySelector('svg')).strokeWidth : '' })),
    marks: !!panel && !panel.hidden && panel.getClientRects().length > 0,
  };
}

/* t: { page, call, ext, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, ext, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const engine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  const rename = (id, title) => call('return vscode.commands.executeCommand("agentTower.chat.renameConversation", arg[0], arg[1]);', [id, title]);
  const log = path.join(root, 'claude-side-head.jsonl');
  /* The frame of conversation `id`'s page whose webview lies over the side bar. */
  const inSide = (id, ms) => until(async () => {
    const area = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.conversation || '')) !== id) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  try {
    await k.standIn('Stand-in side head', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await engine('claude');
    await theme('Dark 2026');
    await call(`await vscode.commands.executeCommand("${VIEW}.focus"); return true;`).catch(() => {});
    const before = ((await ext('return api.test.sidebar();')) || {}).current || '';
    await call(NEW_IN_SIDEBAR);
    const side = await until(async () => { const s = (await ext('return api.test.sidebar();')) || {}; return s.current && s.current !== before ? s.current : null; }, 30000);
    const f = side ? await inSide(side, 30000) : null;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code',
      'New Conversation in Side Bar shows a new Claude Code conversation in the secondary side bar', await ext('return api.test.sidebar();'))) return;
    const read = () => f.evaluate(readSide);
    const away = () => pointerAway(page, f, until);
    /* A hover label of the workbench's left standing over the page's header (that of the view's title bar, where the
       pointer rested as the side bar opened, say: the workbench hears nothing of a move into a chat page, and a label
       under the pointer stays) taken away before the pointer goes onto a button there: the pointer onto a spot of the
       activity bar with no icon, then until no label is shown. */
    const benchQuiet = async () => {
      const spot = await page.evaluate(() => {
        const bar = document.querySelector('.activitybar');
        if (!bar) return null;
        const b = bar.getBoundingClientRect(), x = Math.round(b.left + b.width / 2);
        for (let y = Math.round(b.bottom - 140); y > b.top; y -= 8) {
          const e = document.elementFromPoint(x, y);
          if (e && bar.contains(e) && !e.closest('.action-item')) return { x, y };
        }
        return null;
      }).catch(() => null);
      if (spot) await page.mouse.move(spot.x, spot.y);
      return until(() => page.evaluate(() => ![...document.querySelectorAll('.monaco-hover, .context-view .hover-contents')]
        .some((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.hidden'))).then((x) => x || null), 5000, 100);
    };
    const inTheme = (kind) => until(async () => { const r = await read(); return r && r.theme === kind ? r : null; }, 20000, 300);

    // SH1. Before a title: the header is there, marked as the sidebar's, and not drawn.
    const u = await inTheme('dark') || await read();
    check(u.place === 'sidebar' && !!u.rect && u.sideBar && u.first, 'the page in the side bar has the panel\'s header there, first on the page', u);
    check(u.buttons.map((b) => b.id).join() === 'headMarks', 'its one button is Bookmarks: Session history and New session are the view\'s title bar\'s', u.buttons);
    check(u.visibility === 'hidden' && u.display !== 'none' && !!u.rect && u.rect.h > 0 && !!u.text && !u.text.named,
      'before the conversation has a title the header is hidden but still takes its room, so that the page under it does not move down when the title comes',
      { display: u.display, visibility: u.visibility, rect: u.rect, text: u.text });

    // SH2. The host renames the conversation: the header shows the title and Bookmarks.
    const id = u.conversation;
    await rename(id, FIRST);
    const n = await until(async () => { const x = await read(); return x && x.visibility === 'visible' && x.text && x.text.named && x.inner.words === FIRST ? x : null; }, 20000, 200) || await read();
    if (!check(n.visibility === 'visible' && near(n.rect.y, u.rect.y) && near(n.rect.h, u.rect.h) && !!n.text && n.text.named && n.inner.words === FIRST,
      `once the conversation is named "${FIRST}" the header shows that title in the space it kept, as high as it was`, { now: n, before: u.rect })) return;
    await away();
    const r = await until(async () => { const x = await read(); return x && x.text && x.text.opacity === '1' ? x : null; }, 5000, 100) || await read();
    /* What would make the header `x` rough: a hairline under it, Bookmarks or the title not inside it, or the header
       higher than Bookmarks and a line of the title's words. */
    const headRough = (x) => {
      const b = x.buttons[0], rough = [];
      const inside = (e) => !!e && e.y >= x.rect.y - tol(NEAR) && e.y + e.h <= x.rect.y + x.rect.h + tol(NEAR) && e.x >= x.rect.x - tol(NEAR) && e.right <= x.rect.right + tol(NEAR);
      if (x.border !== '0px') rough.push({ what: 'a hairline under it', border: x.border });
      if (!inside(b && b.rect) || !inside(x.inner && x.inner.rect)) rough.push({ what: 'Bookmarks or the title not inside it', head: x.rect, mark: b && b.rect, title: x.inner && x.inner.rect });
      if (!b || x.rect.h > b.rect.h + x.inner.size + tol(NEAR)) rough.push({ what: 'too high', h: x.rect.h });
      return rough;
    };
    const hr = headRough(r);
    check(hr.length === 0, 'the header holds its title and Bookmarks, no hairline under it, no higher than Bookmarks and a line of the title\'s words', { rough: hr, head: r });
    check(Number(r.inner.weight) >= 600 && sameInk(r.text.color, r.tokens.strong) && near(r.inner.rect.x, r.col), 'the title is bold in the strong ink from the column\'s left edge',
      { inner: r.inner, color: r.text.color, strong: r.tokens.strong, col: r.col });
    const m = r.buttons[0];
    const mid = (e) => e.y + e.h / 2;
    check(!!m && m.title === 'Bookmarks' && Math.abs(m.rect.w - m.rect.h) <= tol(NEAR) && m.rect.h >= r.inner.size && m.rect.h <= r.inner.size * 2.5 && Math.abs(mid(m.rect) - mid(r.rect)) <= tol(1)
      && parseFloat(m.radius) > 0 && parseFloat(m.radius) <= m.rect.h / 2,
      'Bookmarks is a square on the header\'s middle line, its corners round', m);
    check(!!m && !!m.mark && Math.abs(m.mark.w - m.mark.h) <= tol(NEAR) && m.mark.x >= m.rect.x - tol(NEAR) && m.mark.right <= m.rect.right + tol(NEAR) && Math.abs(mid(m.mark) - mid(m.rect)) <= tol(1)
      && Math.abs(m.mark.x + m.mark.w / 2 - (m.rect.x + m.rect.w / 2)) <= tol(1) && parseFloat(m.stroke) >= 0.5 && parseFloat(m.stroke) <= 2.5, 'its mark square in its middle, drawn in thin lines', m);
    check(!!m && Math.abs(m.rect.right - (r.rect.right - r.col)) <= m.rect.w / 2, 'Bookmarks at the column\'s right end', { right: m.rect.right, head: r.rect, col: r.col });
    await shot('claude-side-head-01-dark', { features: ['claude-side-head'], part: SIDE,
      expect: `A new Claude Code conversation in the secondary side bar, Dark 2026: at the top of the page "${FIRST}" in bold at the left and one line-drawn bookmark at the right, in a low strip with no line under it. Not: a clock or a plus beside the bookmark, a line under the strip, or an empty strip.` });

    // SH3. Bookmarks under the pointer, then opening and closing the Bookmarks panel.
    await benchQuiet();
    await f.locator('#headMarks').hover();
    const bh = await until(async () => { const x = await read(); return x && sameInk(x.buttons[0].bg, x.tokens.ghost) ? x : null; }, 5000, 100) || await read();
    check(sameInk(bh.buttons[0].bg, bh.tokens.ghost) && sameInk(bh.buttons[0].color, bh.tokens.strong), 'under the pointer Bookmarks takes the ghost button\'s fill and the strong ink', { button: bh.buttons[0], tokens: bh.tokens });
    await f.locator('#headMarks').click();
    const op = await until(async () => { const x = await read(); return x && x.marks && x.buttons[0].pressed === 'true' ? x : null; }, 5000, 100) || await read();
    check(op.marks && op.buttons[0].pressed === 'true', 'a click on Bookmarks opens the Bookmarks panel', { marks: op.marks, button: op.buttons[0] });
    await f.locator('#headMarks').click();
    const cl = await until(async () => { const x = await read(); return x && !x.marks && x.buttons[0].pressed !== 'true' ? x : null; }, 5000, 100) || await read();
    check(!cl.marks, 'a second click closes it', { marks: cl.marks, button: cl.buttons[0] });
    await away();

    // SH4. Rename from the header: Escape leaves it, Enter renames, leaving the box renames.
    const openBox = async () => {
      await f.locator('#pageHead .title-text').click();
      return until(async () => { const x = await read(); return x && x.box && x.box.focused ? x : null; }, 5000, 100) || read();
    };
    const b1 = await openBox();
    check(!!b1.box && b1.box.label === 'Session name' && b1.box.value === FIRST && b1.box.all && b1.display !== 'none', 'a click on the title opens a box named Session name holding the title, all of it selected', b1.box);
    const boxGap = b1.box ? b1.buttons[0].rect.x - b1.box.rect.right : NaN;
    check(!!b1.box && near(b1.box.rect.x, r.text.rect.x) && b1.box.rect.h >= r.inner.size && b1.box.rect.y >= b1.rect.y - tol(NEAR) && b1.box.rect.y + b1.box.rect.h <= b1.rect.y + b1.rect.h + tol(NEAR)
      && boxGap >= -tol(NEAR) && boxGap <= r.inner.size,
      'the box starts where the title did, inside the header, and ends a little before Bookmarks, not over it', { box: b1.box && b1.box.rect, title: r.text.rect, mark: b1.buttons[0].rect, head: b1.rect });
    await shot('claude-side-head-02-box', { features: ['claude-side-head'], part: SIDE,
      expect: `The same side bar with the title's box open at the top: "${FIRST}" selected in a box with a focus ring that reaches the bookmark at the right. Not: a VS Code input box at the top of the window, or the strip gone.` });
    await f.locator('#pageHead .title-input').fill('Not kept');
    await f.locator('#pageHead .title-input').press('Escape');
    const esc = await until(async () => { const x = await read(); return x && !x.box ? x : null; }, 5000, 100) || await read();
    check(!esc.box && esc.inner.words === FIRST, 'Escape closes the box and leaves the title', { box: esc.box, inner: esc.inner });
    await openBox();
    await f.locator('#pageHead .title-input').fill(SECOND);
    await f.locator('#pageHead .title-input').press('Enter');
    const en = await until(async () => { const x = await read(); return x && !x.box && x.title === SECOND && x.inner.words === SECOND ? x : null; }, 20000, 200) || await read();
    check(!en.box && en.title === SECOND && en.inner.words === SECOND, `Enter renames the conversation: the host gives the page "${SECOND}"`, { title: en.title, inner: en.inner, box: en.box });
    await openBox();
    await f.locator('#pageHead .title-input').fill(THIRD);
    await f.locator('#input').click();
    const lv = await until(async () => { const x = await read(); return x && !x.box && x.title === THIRD && x.inner.words === THIRD ? x : null; }, 20000, 200) || await read();
    check(!lv.box && lv.title === THIRD && lv.inner.words === THIRD, `leaving the box renames it too: "${THIRD}"`, { title: lv.title, inner: lv.inner, box: lv.box });

    // SH5. Light 2026.
    await theme('Light 2026');
    await away();
    const lt = await inTheme('light') || await read();
    const lr = lt.theme === 'light' ? headRough(lt) : ['not light'];
    check(lt.theme === 'light' && lr.length === 0 && sameInk(lt.text.color, lt.tokens.strong) && Number(lt.inner.weight) >= 600,
      'Light 2026: the header holds its title and Bookmarks with no hairline, the title bold in the light theme\'s strong ink', lt && { rough: lr, rect: lt.rect, border: lt.border, color: lt.text.color, strong: lt.tokens.strong });
    await benchQuiet();
    await f.locator('#headMarks').hover();
    const lh = await until(async () => { const x = await read(); return x && sameInk(x.buttons[0].bg, x.tokens.ghost) ? x : null; }, 5000, 100) || await read();
    check(sameInk(lh.buttons[0].bg, lh.tokens.ghost) && sameInk(lh.buttons[0].color, lh.tokens.strong) && near(lh.buttons[0].rect.w, m.rect.w),
      'Light 2026: under the pointer Bookmarks takes the ghost button\'s fill and the strong ink', { button: lh.buttons[0], tokens: lh.tokens });
    await shot('claude-side-head-03-light', { features: ['claude-side-head'], part: SIDE,
      expect: `The side bar in Light 2026 with the pointer on the bookmark: "${THIRD}" in bold dark ink at the top left, the bookmark on a faint grey rounded square at the right, no line under the strip. Not: a clock or a plus beside the bookmark, or a pale title.` });
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await engine(engineWas).catch(() => {});
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), readSide };
