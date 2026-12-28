// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room Copy and Bookmark keep under the replies of a Claude Code page that are not the last one, as the Claude Code
 * panel's new look keeps their row there, for test/vscode/chat/run.js, on the stand-in claude program
 * (lib/t3-replies-common.js) with the profile stand-in-profiles/claude-switch-default.js. Three turns: READY, then NEXT,
 * then Sonnet picked from the model menu and THIRD. In a dark and a light theme:
 *   READY's reply   your next message right after it: its Copy and Bookmark hidden, a row 24px high 3px under its
 *                   words, the box of that message 37px under the words, as on the panel
 *   NEXT's reply    the line saying the model switched right after it: its Copy and Bookmark hidden, a row 20px high
 *                   3px into its words' line, the line 22px under the words, as on the panel
 *   THIRD's reply   the last: its Copy and Bookmark shown, a row 24px high 3px under its words, its room ending there,
 *                   27px under them, as on the panel
 * Each button is 24px wide and as high as its row up to 24px, its icon 16px, Copy and Bookmark at the row's right end,
 * and the time line, a line of its own over the words, starts at their left edge. On READY's reply, Copy and Bookmark show in the quiet ink of the
 * buttons when the pointer is over the reply, when its Copy has the focus and when the reply has a bookmark, while
 * nothing under them moves; with the bookmark taken off and the pointer and the focus away they are hidden again in the
 * same place. Colours are compared as the page resolves them, sizes to 0.5px. The channel setting, the theme and the
 * tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

const PROFILE = 'claude-switch-default';
const SONNET = 'claude/us.anthropic.claude-sonnet-5-5';
const THEMES = [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light']];

/* In the page: each reply's words, Copy and Bookmark, mark and the box of the row after it. */
function readRooms() {
  const theme = document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, height: b.height }; };
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--at-ink-quiet)';
  document.getElementById('log').append(probe);
  const faint = getComputedStyle(probe).color;
  probe.remove();
  const replies = [...document.querySelectorAll('#log > .msg.reply')].filter((r) => r.querySelector(':scope > .reply-acts'));
  return { theme, faint, menuOpen: !!document.getElementById('modelMenu') && !document.getElementById('modelMenu').hidden,
    switches: [...document.querySelectorAll('#log .switch-line')].map((e) => e.textContent.trim()),
    replies: replies.map((r) => {
      const ps = r.querySelectorAll('.md p');
      const acts = r.querySelector(':scope > .reply-acts');
      const md = r.querySelector('.md');
      const next = r.nextElementSibling;
      const after = next && (next.matches('.msg.user') ? next.querySelector('.user-box') : next.matches('.switch-line') ? next : null);
      return { words: r.querySelector('.md') ? r.querySelector('.md').textContent.trim() : '', room: r.dataset.actsRoom || '', last: r.classList.contains('last-reply'),
        p: box(ps[ps.length - 1]), reply: box(r), acts: box(acts), after: box(after), afterKind: after ? (after.classList.contains('switch-line') ? 'switch' : 'user') : '',
        opacity: [...acts.children].map((b) => getComputedStyle(b).opacity), colors: [...acts.children].map((b) => getComputedStyle(b).color),
        marked: !!acts.querySelector('.reply-mark.on'),
        buttons: [...acts.children].map((b) => { const x = b.getBoundingClientRect(); const i = b.querySelector('.codicon'); return { left: x.left, width: x.width, height: x.height, icon: i ? i.getBoundingClientRect().width : 0 }; }),
        wordsLeft: md ? md.getBoundingClientRect().left : 0, replyRight: r.getBoundingClientRect().right, lineLeft: (() => {
          const meta = r.querySelector(':scope > .meta');
          if (!meta) return null;
          const range = document.createRange();
          range.selectNodeContents(meta);
          const rs = [...range.getClientRects()].filter((x) => x.width > 0);
          return rs.length ? Math.min(...rs.map((x) => x.left)) : null;
        })() };
    }) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const log = path.join(t.root, 'claude-reply-room-control.jsonl');
  const moved = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).model); } catch (_) { return []; } };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'reply-room', { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_DEFAULT_LABEL_LOG: log });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const read = () => c.f.evaluate(readRooms);
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5;
  /* Where the rows under READY's words stand, from the top of those words, so that a scroll of the log does not count. */
  const places = (r) => { const base = r.replies[0].p.top; return r.replies.flatMap((x) => [x.acts.top - base, x.reply.bottom - base, x.after ? x.after.top - base : 0]); };
  const same = (a, b) => { const x = places(a), y = places(b); return x.length === y.length && x.every((v, i) => near(v, y[i])); };
  /* The pointer onto the message box, in the page itself: moved to the window's corner it leaves the page's last hover
     where it was. The focus out of the log. */
  const away = async () => {
    await c.f.hover('#input');
    await c.f.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
  };
  try {
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY')), 'the stand-in answers a first message', await c.state().catch(() => null));
    await c.send('Reply with the single word NEXT');
    check(!!(await c.ended('NEXT')), 'the stand-in answers a second message', await c.state().catch(() => null));
    await away();
    await c.f.click('#model');
    check(!!(await when((r) => r.menuOpen)), 'the model menu opens', await read());
    const before = moved().length;
    await c.f.click(`#modelMenu .model-row[data-model-id="${SONNET}"]`);
    await until(() => (moved().slice(before).includes(SONNET.replace(/^claude\//, '')) ? true : null), 15000, 200);
    check(!!(await when((r) => !r.menuOpen && r.switches.length === 1)), 'Sonnet picked after the second reply draws the line saying the model switched', await read());
    await c.send('Reply with the single word THIRD');
    check(!!(await c.ended('THIRD')), 'the stand-in answers the message after the switch', await c.state().catch(() => null));

    for (const [name, tag] of THEMES) {
      await theme(name);
      await away();
      const r = await when((x) => x.theme === tag && x.replies.length === 3 && x.replies.every((y) => y.p && y.acts)
        && x.replies[0].opacity.every((o) => o === '0') && x.replies[2].opacity.every((o) => o === '1'));
      if (!check(!!r, `${tag}: three replies with Copy and Bookmark, the first hidden at rest and the last shown`, r || await read())) continue;
      const [ready, next, third] = r.replies;
      check(ready.words === 'READY' && next.words === 'NEXT' && third.words === 'THIRD', `${tag}: the replies READY, NEXT and THIRD`, r);
      // RR1. READY's reply, your next message right after it.
      check(ready.room === 'turn-end' && !ready.last && ready.afterKind === 'user', `${tag}: READY's reply is marked turn-end, your message right after it`, ready);
      check(near(ready.acts.top - ready.p.bottom, 3) && near(ready.acts.height, 24), `${tag}: READY's Copy and Bookmark are 3px under its words, 24px high (${(ready.acts.top - ready.p.bottom).toFixed(1)}px)`, ready);
      check(ready.buttons.every((b) => near(b.width, 24) && near(b.height, 24) && near(b.icon, 16)) && near(ready.buttons[1].left + 24, ready.replyRight)
        && near(ready.buttons[1].left, ready.buttons[0].left + 24), `${tag}: READY's buttons are 24 by 24, their icons 16px, next to each other at the row's right end`, { buttons: ready.buttons, right: ready.replyRight });
      check(r.replies.every((x) => near(x.lineLeft, x.wordsLeft)), `${tag}: each reply's time line starts at its words' left edge`, r.replies.map((x) => ({ line: x.lineLeft, words: x.wordsLeft })));
      check(near(ready.reply.bottom, ready.acts.bottom), `${tag}: READY's reply ends with its Copy and Bookmark`, ready);
      check(near(ready.after.top - ready.p.bottom, 37), `${tag}: the box of your message after READY is 37px under its words, as on the panel (${(ready.after.top - ready.p.bottom).toFixed(1)}px)`, ready);
      // RR2. NEXT's reply, the switch line right after it.
      check(next.room === 'in-turn' && !next.last && next.afterKind === 'switch', `${tag}: NEXT's reply is marked in-turn, the switch line right after it`, next);
      check(near(next.acts.top - next.p.bottom, -3) && near(next.acts.height, 20) && near(next.reply.bottom - next.acts.bottom, 5),
        `${tag}: NEXT's Copy and Bookmark are a row 20px high 3px into its words' line, its reply 5px under them (3px, and 2px for the switch line's room over it)`, next);
      check(next.buttons.every((b) => near(b.width, 24) && near(b.height, 20)), `${tag}: NEXT's buttons are 24 by 20`, next.buttons);
      check(near(next.after.top - next.p.bottom, 22), `${tag}: the switch line after NEXT is 22px under its words, as on the panel (${(next.after.top - next.p.bottom).toFixed(1)}px)`, next);
      check(next.opacity.every((o) => o === '0'), `${tag}: NEXT's Copy and Bookmark are hidden at rest`, next);
      // RR3. THIRD's reply, the last: the room under the last row of the resting turn.
      check(third.room === 'last' && third.last && near(third.acts.top - third.p.bottom, 3) && near(third.acts.height, 24) && near(third.reply.bottom - third.p.bottom, 27),
        `${tag}: THIRD's reply, the last, has its Copy and Bookmark 24px high 3px under its words and its room ending with them, 27px`, third);
      check(third.buttons.every((b) => near(b.width, 24) && near(b.height, 24)), `${tag}: THIRD's buttons are 24 by 24`, third.buttons);
      check(third.colors.every((x) => x === r.faint), `${tag}: the last reply's Copy and Bookmark are in the buttons' quiet ink, ${r.faint}`, third);
      const look = { features: ['claude-reply-room'], part: common.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme: the message "Reply with the single word READY" and the reply READY, then the message "Reply with the single word NEXT" right under it and its reply NEXT, then a wavy line "Switched to Sonnet 5.5" close under NEXT, then the message for THIRD and the reply THIRD with its grey time line on a line of its own over it, starting over the T of THIRD, and the copy and bookmark icons at the right end of the row under it. Under READY and NEXT there are no icons and no tall empty gap: READY's next message box starts about a line and a half under the word READY, and the switch line about a line under NEXT.` };
      if (tag === 'dark') await shot('claude-reply-room-01-dark', look);
      else await shot('claude-reply-room-02-light', look);

      // RR4. The pointer on READY's reply shows its Copy and Bookmark and moves nothing.
      await c.f.locator('#log > .msg.reply').first().locator('.md p').first().hover();
      const hov = await when((x) => x.replies[0] && x.replies[0].opacity.every((o) => o === '1'));
      check(!!hov && same(hov, r) && hov.replies[0].colors.every((x) => x === r.faint),
        `${tag}: the pointer on READY's reply shows its Copy and Bookmark in the quiet ink, nothing under them moving`, { at: hov && places(hov), was: places(r), colors: hov && hov.replies[0].colors });
      if (tag === 'dark') {
        await shot('claude-reply-room-03-pointer-dark', { features: ['claude-reply-room'], part: common.EDITOR,
          expect: 'The same tab with the pointer on the word READY: the copy and bookmark icons show under READY, in grey, in the room that was empty a moment before; the message box under them and everything below stand where they stood, nothing pushed down.' });
      }
      // RR5. The focus on its Copy, then a bookmark on it: shown, nothing moving.
      await away();
      await c.f.evaluate(() => [...document.querySelectorAll('#log > .msg.reply')][0].querySelector(':scope > .reply-acts > .reply-copy').focus());
      const foc = await when((x) => x.replies[0] && x.replies[0].opacity.every((o) => o === '1'));
      check(!!foc && same(foc, r), `${tag}: the focus on READY's Copy shows Copy and Bookmark, nothing under them moving`, { at: foc && places(foc), was: places(r) });
      await c.f.evaluate(() => [...document.querySelectorAll('#log > .msg.reply')][0].querySelector(':scope > .reply-acts > .reply-mark').click());
      await away();
      const mark = await when((x) => x.replies[0] && x.replies[0].marked && x.replies[0].opacity.every((o) => o === '1'));
      check(!!mark && same(mark, r), `${tag}: bookmarked, READY's Copy and Bookmark show at rest, nothing under them moving`, { at: mark && places(mark), was: places(r) });
      await c.f.evaluate(() => [...document.querySelectorAll('#log > .msg.reply')][0].querySelector(':scope > .reply-acts > .reply-mark').click());
      await away();
      const back = await when((x) => x.replies[0] && !x.replies[0].marked && x.replies[0].opacity.every((o) => o === '0'));
      check(!!back && same(back, r), `${tag}: the bookmark taken off and the pointer and the focus away, they are hidden again in the same place`, { at: back && places(back), was: places(r) });
    }
  } finally {
    await pointerAway(page, c.f, until).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRooms };
