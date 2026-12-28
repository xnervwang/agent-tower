// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Your message on a Claude Code page, drawn as in the Claude Code panel's new look (chat/media/claude-own-message.css),
 * for test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js). A one-line message and a long
 * one with code in it, in a dark and a light theme:
 *   OM1 the box: as much room over its words as under them and some after them inside a hairline edge, the bar wider
 *       than that edge and the words some way after it, its height its line's and that room's, filled with the bar's
 *       blue over the text colour a tenth (a light theme: 7%) of the way into the page's colour; the first row of the
 *       log, the one-line message, has its box a little under the log's top;
 *   OM2 folded, the long one's Show more is over the right end of its last, faded line, taking no row of its own,
 *       inside the box and about a line high, in the text colour on the box's own fill (the bar's blue in it), with the
 *       panel's caret in thin lines about the words' size, turned down, room alike at its sides; opened, the box is
 *       held to part of the window, several lines high, its words scrolling in it by a thin bar with a rounded thumb
 *       inset from its edges and a track clear of the corners, Show less at its foot with the caret turned up and the
 *       words to its left faded under shadows of its fill; folded again it is as it was;
 *   OM3 the code in it is in the strong ink a little smaller than the words; OM4 pointed at, the one-line message
 *   shows Fork or rewind as a square button inside the box at its right, on the message's fill;
 *   OM5 the pinned copy keeps room at its right for its arrow, and closed runs its words on as one paragraph;
 *   OM6 in a high contrast theme the folded message's last lines do not fade, Show more is on a row of its own under
 *       them and its underline is under its words alone, its arrow drawn without a character; on a screen of one device pixel to the CSS pixel the plus of
 *       the message box sits half a pixel right of and below the middle of its button.
 * Colours are compared as the page resolves the theme's variables, lengths for a clean layout rather than for the
 * panel's pixels, to 0.5px; the box's height, which a zoomed-out
 * window lays on whole screen pixels with its edges, measured from the edges as drawn, to a screen pixel in that case
 * (lib/screen-px.js). The theme is put back.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light']];
const LONG = ['Reply with the single word LONG', ...Array.from({ length: 24 }, (_, i) => `line ${i + 1} of a long message with \`code ${i + 1}\` in it`)].join('\n');

/* In the page: your two messages' boxes, Show more and Show less, the code, the button and the pinned copy, with the
   colours the theme's variables resolve to. */
function readOwn() {
  const theme = document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  const rect = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width, height: b.height }; };
  const msgs = [...document.querySelectorAll('#log > .msg.user')];
  const resolve = (host, css) => {
    const p = document.createElement('div');
    p.style.cssText = `position:absolute;visibility:hidden;${css}`;
    host.append(p);
    const s = getComputedStyle(p);
    const out = { bg: s.backgroundColor, color: s.color };
    p.remove();
    return out;
  };
  const one = (m) => {
    if (!m) return null;
    const box = m.querySelector('.user-box');
    const bs = getComputedStyle(box);
    const more = m.querySelector('.fold-more'), less = m.querySelector('.fold-less'), clip = m.querySelector('.fold-clip');
    const code = m.querySelector('.bubble code');
    const fork = m.querySelector('button.fork.msg-actions');
    const caret = (b) => { const c = b.querySelector(':scope > svg.fold-caret'); if (!c) return null; const s = getComputedStyle(c);
      return { shown: s.display !== 'none', width: c.getBoundingClientRect().width, rotate: s.rotate, line: parseFloat(s.strokeWidth), stroke: s.stroke, fill: s.fill }; };
    const btn = (b) => (b && !b.hidden ? { rect: rect(b), position: getComputedStyle(b).position, color: getComputedStyle(b).color, bg: getComputedStyle(b).backgroundColor,
      arrow: !!caret(b) && caret(b).shown, caret: caret(b), codicon: !!b.querySelector('.codicon'),
      focused: document.activeElement === b, ring: getComputedStyle(b).outlineStyle, ringOffset: getComputedStyle(b).outlineOffset,
      arrowSides: b.querySelector(':scope > svg.fold-caret') ? [getComputedStyle(b.querySelector(':scope > svg.fold-caret')).marginLeft, getComputedStyle(b.querySelector(':scope > svg.fold-caret')).marginRight] : [],
      shadow: getComputedStyle(b).boxShadow, clipPath: getComputedStyle(b).clipPath, deco: getComputedStyle(b).textDecorationLine,
      /* The arrow is drawn with lines (chat.js thoughtCaret), with no icon-font character beside it. */
      arrowCut: !!b.querySelector(':scope > svg.fold-caret') && !b.querySelector('.codicon') } : null);
    const bar = getComputedStyle(box, '::-webkit-scrollbar'), thumb = getComputedStyle(box, '::-webkit-scrollbar-thumb'), track = getComputedStyle(box, '::-webkit-scrollbar-track');
    return {
      words: (m.querySelector('.bubble') || {}).textContent || '',
      box: rect(box), pad: [bs.paddingTop, bs.paddingRight, bs.paddingBottom, bs.paddingLeft].map(parseFloat), radius: parseFloat(bs.borderTopRightRadius),
      size: parseFloat(getComputedStyle(m.querySelector('.bubble')).fontSize),
      edge: [bs.borderTopWidth, bs.borderRightWidth, bs.borderBottomWidth, bs.borderLeftWidth].map(parseFloat),
      bg: bs.backgroundColor, overflowY: bs.overflowY, scrolls: box.scrollHeight > box.clientHeight + 1,
      line: parseFloat(getComputedStyle(m.querySelector('.bubble')).lineHeight), clip: rect(clip), fade: getComputedStyle(clip).maskImage,
      bar: { width: bar.width, thumb: [thumb.borderTopWidth, thumb.borderTopStyle, thumb.borderRadius, thumb.backgroundClip, thumb.minHeight], track: [track.marginTop, track.marginBottom] },
      more: btn(more), less: btn(less),
      code: code ? { color: getComputedStyle(code).color, size: parseFloat(getComputedStyle(code).fontSize), words: parseFloat(getComputedStyle(m.querySelector('.bubble')).fontSize) } : null,
      fork: fork ? { rect: rect(fork), bg: getComputedStyle(fork).backgroundColor, shown: getComputedStyle(fork).visibility === 'visible' } : null,
      want: Object.assign(resolve(m, 'background:var(--own-bg);color:var(--at-ink-strong)'), {
        fill: resolve(m, 'background:color-mix(in srgb, var(--at-fg) ' + (theme === 'light' ? '7%' : '10%') + ', var(--page-bg))').bg,
        tint: resolve(m, 'background:color-mix(in srgb, var(--own) ' + (theme === 'light' ? '12%' : '18%') + ', color-mix(in srgb, var(--at-fg) ' + (theme === 'light' ? '7%' : '10%') + ', var(--page-bg)))').bg,
        read: resolve(m, 'color:var(--at-fg)').color,
      }),
    };
  };
  const pin = document.getElementById('pinned');
  const ps = pin && getComputedStyle(pin);
  const pm = pin && pin.querySelector('.pin-more');
  const pt = pin && pin.querySelector('.pinned-text');
  const plus = document.querySelector('#attach > .codicon');
  const log = document.getElementById('log');
  const firstBox = msgs[0] && log.firstElementChild === msgs[0] ? msgs[0].querySelector('.user-box') : null;
  return { theme: document.body.classList.contains('vscode-high-contrast') ? 'hc' : theme, height: window.innerHeight, short: one(msgs[0]), long: one(msgs[1]),
    firstTop: firstBox ? firstBox.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop : null,
    plus: plus ? { translate: getComputedStyle(plus).translate, oneToOne: matchMedia('(max-resolution: 1.1dppx)').matches } : null,
    pinned: pin ? { pad: [ps.paddingTop, ps.paddingRight, ps.paddingBottom, ps.paddingLeft].map(parseFloat), open: pin.classList.contains('open'),
      words: pt ? getComputedStyle(pt).whiteSpace : '',
      more: pm ? { position: getComputedStyle(pm).position, width: parseFloat(getComputedStyle(pm).width), height: parseFloat(getComputedStyle(pm).height) } : null,
      size: parseFloat(ps.fontSize) } : null };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'own-message');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const read = () => c.f.evaluate(readOwn);
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const near = (a, b) => SP.near(a, b, PX);
  const away = async () => {
    await c.f.hover('#input');
    await c.f.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
  };
  try {
    await c.send('Reply with the single word ONE');
    check(!!(await c.ended('ONE')), 'the stand-in answers a one-line message', await c.state().catch(() => null));
    await c.send(LONG);
    check(!!(await c.ended('LONG')), 'the stand-in answers a long message', await c.state().catch(() => null));
    for (const [name, tag] of THEMES) {
      await theme(name);
      await away();
      const r = await when((x) => x.theme === tag && x.short && x.long && x.long.more);
      if (!check(!!r, `${tag}: your two messages, the long one folded with Show more`, r || await read())) continue;
      const { short: s, long: l } = r;
      // OM1. The box.
      /* As much room over the words as under them, each a quarter of their size to one and a half, some at both sides. */
      check(near(s.pad[0], s.pad[2]) && s.pad[0] >= s.size / 4 && s.pad[0] <= s.size * 1.5 && s.pad[1] > 0 && s.pad[3] > 0, `${tag}: the box as far over its words as under them, some room after them and after the bar (${s.pad.join('/')})`, s);
      /* Hairline edges alike over, after and under the words; the bar twice as wide at least and no wider than half the
         words' size. */
      check(near(s.edge[0], 1) && near(s.edge[1], 1) && near(s.edge[2], 1) && s.edge[3] >= 2 * s.edge[0] && s.edge[3] <= s.size / 2, `${tag}: its edge a hairline, the bar wider (${s.edge.join('/')})`, s);
      check(SP.near(s.box.height, s.edge[0] + s.pad[0] + s.line + s.pad[2] + s.edge[2], PX), `${tag}: a one-line message's box is its line, its room and its edges high (${s.box.height.toFixed(1)}px)`, s);
      check(r.firstTop > 0 && r.firstTop <= 3 * s.size, `${tag}: the box of the one-line message, the log's first row, is a little under the log's top (${r.firstTop}px)`, { firstTop: r.firstTop });
      check(s.bg === s.want.tint && s.bg === s.want.bg, `${tag}: it is filled with the bar's colour over the text colour ${tag === 'light' ? '7%' : 'a tenth'} of the way into the page's colour, ${s.want.tint}`, { bg: s.bg, want: s.want });
      // OM2. Folded.
      check(!!l.more.arrow && l.more.position === 'absolute', `${tag}: Show more has its arrow, taking no row of its own`, l.more);
      /* On the last line: its top no higher than a line over the words' foot, its foot inside the box, a line high with
         no more than half the words' size more. */
      check(l.more.rect.top >= l.clip.bottom - l.line - tol(1) && l.more.rect.bottom <= l.box.bottom + tol(0.5) && l.more.rect.height >= l.line - tol(0.5) && l.more.rect.height <= l.line + l.size / 2,
        `${tag}: Show more is over the end of the last, faded line, inside the box, about a line high`, { more: l.more.rect, clip: l.clip, line: l.line, box: l.box });
      const sides = l.more.arrowSides.map(parseFloat);
      check(sides.length === 2 && sides[0] >= 0 && sides[0] === sides[1], `${tag}: Show more's arrow has as much room at either side`, l.more.arrowSides);
      /* At the box's right, inside its edge by no more than its padding and the words' size. */
      const moreIn = l.box.right - l.more.rect.right;
      check(moreIn >= 0 && moreIn <= l.edge[1] + l.pad[1] + l.size, `${tag}: Show more is at the box's right`, { more: l.more.rect, box: l.box });
      check(l.more.color === l.want.read && l.more.bg === l.want.bg && l.more.bg === l.bg, `${tag}: Show more is in the text colour ${l.want.read} on the box's own fill ${l.want.bg}, the bar's colour in it`, { more: l.more, want: l.want, box: l.bg });
      const lc = l.more.caret;
      /* The caret 0.8 to 1.4 times the words' size, in lines a thirteenth to a sixth of that thick. */
      check(!!lc && !l.more.codicon && lc.width >= l.size * 0.8 && lc.width <= l.size * 1.4 && lc.rotate === '90deg' && lc.line >= l.size / 13 - 0.05 && lc.line <= l.size / 6
        && lc.fill === 'none' && !!lc.stroke && lc.stroke !== 'none',
        `${tag}: Show more's arrow is the panel's caret in thin lines in its words' colour, about their size, turned to point down`, l.more);
      // OM3. Code.
      check(!!l.code && l.code.color === l.want.color && l.code.size <= l.code.words && l.code.size >= l.code.words * 0.75, `${tag}: the code in it is in the strong ink ${l.want.color}, no larger than the words and not much smaller`, l.code);
      const look = { features: ['claude-own-message'], part: common.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme: the message "Reply with the single word ONE" in a filled box with a bar of Claude's orange at its left and a faint orange fill, its reply ONE, then the long message folded to about eight lines whose last lines fade out, and at the right end of the last, faded line a small "Show more" button with a down arrow, the box ending just under that line. The button covers no words of the lines above the faded one, and there is no empty strip under the faded line. The code words in the message are in small code boxes.` };
      if (tag === 'dark') await shot('claude-own-message-01-folded-dark', look);
      else await shot('claude-own-message-02-folded-light', look);
      // OM2. Opened.
      await c.f.locator('#log > .msg.user').nth(1).locator('.fold-more').click();
      const o = await when((x) => x.long && x.long.less && !x.long.more);
      if (check(!!o, `${tag}: Show more opens the long message, Show less taking its place`, o || await read())) {
        const ol = o.long;
        /* Held to half the window at most, several lines high at least, its words scrolling in it. */
        check(ol.box.height <= o.height * 0.5 && ol.box.height >= 4 * ol.line && ol.scrolls && ol.overflowY === 'auto', `${tag}: opened, the box is held to part of the window, several lines high (${ol.box.height.toFixed(1)}px for ${o.height}px), its words scrolling in it`, ol);
        /* A bar a quarter of the words' size to one wide; its thumb inset from the bar's edges by a clear border, rounded,
           at least the words' size long; the track clear of the box's corners at each end. */
        const [tw, ts, tr, tc, tm] = ol.bar.thumb;
        check(parseFloat(ol.bar.width) >= ol.size / 4 && parseFloat(ol.bar.width) <= ol.size && parseFloat(tw) > 0 && ts === 'solid' && parseFloat(tr) > 0 && tc === 'padding-box' && parseFloat(tm) >= ol.size
          && ol.bar.track.every((v) => parseFloat(v) > 0),
          `${tag}: it scrolls by a thin bar, its thumb rounded and inset from its edges, the track clear of the box's corners`, ol.bar);
        check(!!ol.less.arrow && ol.less.rect.bottom <= ol.box.bottom + 0.5 && ol.less.rect.top >= ol.box.top, `${tag}: Show less has its arrow and is in the box, at its foot`, { less: ol.less, box: ol.box });
        check(!!ol.less.caret && ol.less.caret.rotate === '-90deg' && !!lc && near(ol.less.caret.width, lc.width), `${tag}: Show less's caret points up, Show more's size`, ol.less.caret);
        /* The words beside it fade out under shadows of its fill cast to its left, which its clip lets show there, as the
           panel's Show less. */
        const fill = ol.less.bg;
        const cast = ol.less.shadow.split(`${fill} `).slice(1).map((v) => parseFloat(v));
        const clipLeft = /^inset\(0px 0px 0px (-[\d.]+)px\)$/.exec(ol.less.clipPath);
        check(cast.length >= 2 && cast.every((x) => x < 0) && !!clipLeft && -parseFloat(clipLeft[1]) >= -Math.min(...cast),
          `${tag}: Show less fades out the words to its left under shadows of its fill ${fill}`, ol.less);
        if (tag === 'dark') {
          await shot('claude-own-message-03-opened-dark', { features: ['claude-own-message'], part: common.EDITOR,
            expect: 'The same tab with the long message opened: its box is about two fifths of the window high with a scrollbar at its right, its lines scrolling inside it, and a "Show less" button with an up arrow held at the foot of the box. The box does not run the whole message down the page.' });
        }
        /* After a pointer click the focus does not move to the button that replaces the clicked one, so no focus ring
           shows, as on the Claude Code panel's fold button. */
        check(!ol.less.focused, `${tag}: after the click Show less does not take the focus, and draws no focus ring`, ol.less);
        await c.f.locator('#log > .msg.user').nth(1).locator('.fold-less').click();
        const back = await when((x) => x.long && x.long.more && !x.long.less);
        check(!!back && near(back.long.box.height, l.box.height), `${tag}: Show less folds it back as it was`, back && back.long);
        check(!!back && !back.long.more.focused, `${tag}: nor does Show more after the click on Show less`, back && back.long.more);
        /* With the keyboard, the button that takes the focus draws the ring inside its edge, as the panel's does. */
        await c.f.locator('#log > .msg.user').nth(1).locator('.fold-more').press('Enter');
        const keyed = await when((x) => x.long && x.long.less && x.long.less.focused);
        check(!!keyed && keyed.long.less.ring !== 'none' && parseFloat(keyed.long.less.ringOffset) < 0,
          `${tag}: Enter on Show more opens it and Show less takes the focus with its ring inside its edge`, keyed && keyed.long.less);
        await c.f.locator('#log > .msg.user').nth(1).locator('.fold-less').press('Enter');
        await when((x) => x.long && x.long.more && !x.long.less);
      }
      // OM4. Fork or rewind on pointing.
      await c.f.locator('#log > .msg.user').first().locator('.user-box').hover();
      const h = await when((x) => x.short && x.short.fork && x.short.fork.shown);
      if (check(!!h, `${tag}: pointed at, your message shows Fork or rewind`, h || await read())) {
        const f = h.short.fork, b = h.short.box;
        const sz = h.short.size;
        check(near(f.rect.width, f.rect.height) && f.rect.width >= sz * 1.4 && f.rect.width <= sz * 2.4, `${tag}: Fork or rewind is a square button (${f.rect.width}x${f.rect.height})`, f);
        const fin = b.right - f.rect.right;
        check(f.rect.top >= b.top - tol(0.5) && f.rect.bottom <= b.bottom + tol(0.5) && fin > 0 && fin <= sz, `${tag}: it is inside the box, just in from its right`, { fork: f.rect, box: b });
        check(f.bg === h.short.want.fill, `${tag}: it is on the message's fill ${h.short.want.fill}`, { bg: f.bg });
        if (tag === 'dark') {
          await shot('claude-own-message-04-pointer-dark', { features: ['claude-own-message'], part: common.EDITOR,
            expect: 'The pointer on the one-line message: a small square button with a curved arrow shows inside the box at its right, not over its top edge.' });
        }
      }
      await away();
      // OM5. The pinned copy.
      /* Room at its right for its arrow, a button 1.4 to 2.4 times its words' size, placed out of the words' flow. */
      check(!!r.pinned && !!r.pinned.more && r.pinned.pad[1] >= r.pinned.more.width && r.pinned.pad[0] > 0 && r.pinned.more.position === 'absolute'
        && r.pinned.more.width >= r.pinned.size * 1.4 && r.pinned.more.width <= r.pinned.size * 2.4,
        `${tag}: the pinned copy keeps room at its right for its arrow`, r.pinned);
      check(!!r.pinned && !r.pinned.open && r.pinned.words === 'normal',
        `${tag}: closed, the pinned copy runs its words on as one paragraph (white-space normal), so its cut ends in the ellipsis after the last letter`, r.pinned);
    }
    // OM6. A high contrast theme, and the plus of the message box.
    await theme('Default High Contrast');
    await away();
    const hc = await when((x) => x.theme === 'hc' && x.long && x.long.more);
    if (check(!!hc, 'high contrast: the long message folded with Show more', hc || await read())) {
      check(hc.long.fade === 'none', 'high contrast: the folded message\'s last lines are shown whole, with no fade', { fade: hc.long.fade });
      check(hc.long.more.position === 'static' && hc.long.more.rect.top >= hc.long.clip.bottom - 1.5, 'high contrast: with no fade to lie over, Show more is on a row of its own under the lines', { more: hc.long.more.rect, clip: hc.long.clip });
      check(hc.long.more.deco === 'underline' && hc.long.more.arrowCut, 'high contrast: Show more\'s words are underlined and its arrow is drawn without a character, so that the underline is under the words alone', hc.long.more);
      await shot('claude-own-message-05-folded-hc', { features: ['claude-own-message'], part: common.EDITOR,
        expect: 'The same tab in the Default High Contrast theme: the long message folded, its last shown lines in full white with no fade toward the bottom, and under them at the box\'s right "Show more" with a line under the words only and a short bold down arrow after them with no line under the arrow.' });
    }
    const pr = await read();
    check(!!pr.plus && pr.plus.translate === (pr.plus.oneToOne ? '0.5px 0.5px' : 'none'),
      `the plus of the message box is moved half a pixel right and down on a screen of one device pixel to the CSS pixel, and not on a denser one (${pr.plus && pr.plus.oneToOne ? 'one to one' : 'denser'})`, pr.plus);
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readOwn };
