// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room a long message of yours takes under its last words when it is folded and when it is opened, on every
 * agent's page (chat/media/claude-own-message.css, chat.js foldButton), for test/vscode/chat/run.js on the stand-ins:
 * a Claude Code conversation on the stand-in claude (lib/t3-replies-common.js), a Codex one on the stand-in app-server
 * (lib/cx-timeline-rows.js) and an OpenCode one on the fake backend, each in a tab in turn, posted a made-up
 * conversation the way the extension posts one (chat/src/ui/view-model.js). In a dark and a light theme:
 *
 *   folded   the box ends at most one line under the last words that show, Show more lying on that last line, which
 *            fades out, at the box's right, over no word of the lines above it
 *   opened   with the box scrolled to its foot, the box ends at most one line under the message's last words, Show
 *            less lying on that last line, clear of its words (8px clear, where its fade starts)
 *   blank    a message whose fold hides only runs of blank lines, its words all shown, has Show more over none of them
 *   clicks   Show more opens the message and Show less folds it again as it was; with the keyboard, Enter on Show more
 *            opens it and gives Show less the focus, and Space on Show less folds it and gives Show more the focus
 *
 * A line is the message's line height as the page computes it, so the checks hold at any font size. The theme is put
 * back and the tabs closed.
 */
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const cx = require('./cx-timeline-rows');
const t3 = require('./t3-replies-common');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light']];
/* A long message: lines of different lengths, some of which wrap, then a short last line. */
const LONG_START = 'Line 1 of a long message';
const LONG = [
  `${LONG_START} about the October rows.`,
  ...Array.from({ length: 22 }, (_, i) => (i % 3 === 0
    ? `Line ${i + 2}: the October rows and the November rows are checked against the totals of the month, `.repeat(3).trim()
    : `Line ${i + 2} of a long message about the October rows.`)),
  'That is all.',
].join('\n');
/* A message whose fold hides only its runs of blank lines: its three lines of words all show when it is folded. */
const BLANK_START = 'First line of words';
const BLANK = [`${BLANK_START}.`, '', '', '', '', '', 'Second line of words.', '', '', '', '', 'Third line of words.'].join('\n');

/* The conversation posted to a page of `engine`: a short message, the long one and the one with blank lines, each
   answered. */
function viewFor(engine) {
  const t0 = Date.now() - 60000;
  const events = [{ type: 'ui.agent', engine }];
  [['Reply with the single word ONE', 'ONE'], [LONG, 'LONG'], [BLANK, 'BLANK']].forEach(([text, reply], i) => {
    const at = t0 + i * 10000;
    events.push({ type: 'userMessage', text, at }, { type: 'turnStart', turnId: `fr${i}`, at },
      { type: 'text', delta: reply, at: at + 2000 }, { type: 'turnEnd', turnId: `fr${i}`, reason: 'endTurn', at: at + 3000 });
  });
  return vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 40000));
}

/* In the page: your message whose words start with `start`, its box and fold, the rectangles of its words that show
   (in its fold and, where the box scrolls, in the box), its last line of them, and Show more and Show less. */
function readFold(start) {
  const m = [...document.querySelectorAll('#log > .msg.user')].find((n) => ((n.querySelector('.bubble') || {}).textContent || '').startsWith(start));
  if (!m) return null;
  const box = m.querySelector('.user-box'), clip = m.querySelector('.fold-clip'), bubble = m.querySelector('.bubble');
  const rect = (e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width, height: b.height }; };
  const bs = getComputedStyle(box);
  const b = rect(box);
  const inner = { top: b.top + parseFloat(bs.borderTopWidth), bottom: b.bottom - parseFloat(bs.borderBottomWidth),
    left: b.left + parseFloat(bs.borderLeftWidth), right: b.right - parseFloat(bs.borderRightWidth) };
  const c = rect(clip);
  const view = { top: Math.max(c.top, inner.top), bottom: Math.min(c.bottom, inner.bottom) };
  const range = document.createRange();
  range.selectNodeContents(bubble);
  const words = [...range.getClientRects()].filter((x) => x.width > 0.5 && x.height > 0.5 && x.bottom > view.top + 0.5 && x.top < view.bottom - 0.5)
    .map((x) => ({ top: x.top, bottom: Math.min(x.bottom, view.bottom), left: x.left, right: x.right }));
  const line = parseFloat(getComputedStyle(bubble).lineHeight);
  const lastBottom = words.length ? Math.max(...words.map((x) => x.bottom)) : null;
  const onLast = words.filter((x) => x.bottom > lastBottom - line / 2);
  const last = words.length ? { top: Math.min(...onLast.map((x) => x.top)), bottom: lastBottom, right: Math.max(...onLast.map((x) => x.right)) } : null;
  const above = last ? words.filter((x) => x.bottom <= last.top + 1) : [];
  const meets = (x, r, room = 0) => x.left < r.right - 0.5 && x.right > r.left - room + 0.5 && x.top < r.bottom - 0.5 && x.bottom > r.top + 0.5;
  const btn = (e) => {
    if (!e || e.hidden || getComputedStyle(e).display === 'none') return null;
    const r = rect(e);
    return { rect: r, focused: document.activeElement === e, ring: e.matches(':focus-visible'),
      overAbove: above.filter((x) => meets(x, r)).length, overWords: words.filter((x) => meets(x, r, 8)).length };
  };
  return { line, folded: clip.classList.contains('folded'), allShown: clip.classList.contains('all-shown'),
    scrolls: box.scrollHeight > box.clientHeight + 1, atFoot: box.scrollTop + box.clientHeight >= box.scrollHeight - 1,
    box: b, inner, clip: c, words: words.length, last, gap: last ? inner.bottom - last.bottom : null,
    more: btn(m.querySelector('.fold-more')), less: btn(m.querySelector('.fold-less')) };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

  /* The pictures, each page folded and opened in each theme. */
  const picture = (key, opts) => {
    switch (key) {
      case 'claude dark folded': return shot('own-fold-room-01-claude-dark-folded', opts);
      case 'claude dark opened': return shot('own-fold-room-02-claude-dark-opened', opts);
      case 'claude light folded': return shot('own-fold-room-03-claude-light-folded', opts);
      case 'claude light opened': return shot('own-fold-room-04-claude-light-opened', opts);
      case 'codex dark folded': return shot('own-fold-room-05-codex-dark-folded', opts);
      case 'codex dark opened': return shot('own-fold-room-06-codex-dark-opened', opts);
      case 'codex light folded': return shot('own-fold-room-07-codex-light-folded', opts);
      case 'codex light opened': return shot('own-fold-room-08-codex-light-opened', opts);
      case 'opencode dark folded': return shot('own-fold-room-09-opencode-dark-folded', opts);
      case 'opencode dark opened': return shot('own-fold-room-10-opencode-dark-opened', opts);
      case 'opencode light folded': return shot('own-fold-room-11-opencode-light-folded', opts);
      default: return shot('own-fold-room-12-opencode-light-opened', opts);
    }
  };

  const pages = [
    { engine: 'claude', agent: 'Claude Code',
      open: async () => { const c = await t3.open(t, 'fold-room'); return c ? { id: c.id, done: () => c.close() } : null; } },
    { engine: 'codex', agent: 'Codex',
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        const got = await cx.codexPage(t, {}, 'Fold room stand-in');
        const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
        return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(call); } } : null;
      } },
    { engine: 'opencode', agent: 'OpenCode',
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
        const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
        return id ? { id, done: () => closeChat(id) } : null;
      } },
  ];

  try {
    for (const p of pages) {
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `fold room: a new ${p.agent} conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      try {
        const chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
        if (!check(!!chat, `fold room: the ${p.agent} conversation's page`, opened.id)) continue;
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), viewFor(p.engine));
        const read = (start) => chat.evaluate(readFold, start).catch(() => null);
        const when = (start, ok, ms = 8000) => until(async () => { const r = await read(start); return r && ok(r) ? r : null; }, ms, 200);
        const long = () => chat.locator('#log > .msg.user', { hasText: LONG_START });
        const toFoot = () => chat.evaluate((start) => {
          const m = [...document.querySelectorAll('#log > .msg.user')].find((n) => ((n.querySelector('.bubble') || {}).textContent || '').startsWith(start));
          const box = m && m.querySelector('.user-box');
          if (box) box.scrollTop = box.scrollHeight;
          if (m) m.scrollIntoView({ block: 'center' });
          return !!box;
        }, LONG_START).catch(() => false);
        const away = () => chat.hover('#log', { position: { x: 4, y: 24 }, timeout: 5000 }).catch(() => {});
        for (const [name, tag] of THEMES) {
          await theme(name);
          const at = `fold room, ${p.agent} page, ${tag} theme`;
          const ready = await until(() => chat.evaluate((want) => document.body.classList.contains(want) || null, tag === 'light' ? 'vscode-light' : 'vscode-dark').catch(() => null), 15000, 200);
          check(!!ready, `${at}: the page is in the ${tag} theme`, ready);

          // Folded.
          const f = await when(LONG_START, (x) => x.folded && !!x.more && !!x.last);
          if (!check(!!f, `${at}: the long message is folded with Show more`, f || await read(LONG_START))) continue;
          await chat.evaluate((start) => { const m = [...document.querySelectorAll('#log > .msg.user')].find((n) => ((n.querySelector('.bubble') || {}).textContent || '').startsWith(start)); if (m) m.scrollIntoView({ block: 'center' }); }, LONG_START);
          await away();
          const mid = (r) => (r.top + r.bottom) / 2;
          console.log(`  note  ${at}: folded, line ${f.line}px, box ${JSON.stringify(f.box)}, last words ${JSON.stringify(f.last)}, room under them ${f.gap}px, Show more ${JSON.stringify(f.more.rect)}`);
          check(f.gap <= f.line + 0.5, `${at}: folded, the box ends at most one line (${f.line}px) under the last words that show (${f.gap.toFixed(1)}px)`, { gap: f.gap, last: f.last, box: f.box, more: f.more.rect });
          check(mid(f.more.rect) >= f.last.top - 0.5 && mid(f.more.rect) <= f.last.bottom + 0.5 + f.line / 4 && f.more.rect.bottom <= f.box.bottom + 0.5 && f.more.rect.right <= f.box.right + 0.5,
            `${at}: folded, Show more lies on the last line that shows, in the box`, { more: f.more.rect, last: f.last, box: f.box });
          check(f.more.overAbove === 0, `${at}: folded, Show more is over no word of the lines above the last one`, f.more);
          await picture(`${p.engine} ${tag} folded`, { features: ['own message fold room'], part: EDITOR,
            expect: `A ${p.agent} chat tab in a ${tag} theme: your long message "Line 1 of a long message…" folded to a few lines in its box, the last of them fading out, and "Show more" with a small down arrow at the right end of that last faded line, the box ending just under it. Not: an empty strip under the faded line with Show more alone in it.` });

          // Opened by a click.
          await long().locator('.fold-more').click();
          const o0 = await when(LONG_START, (x) => !x.folded && !!x.less && !x.more);
          if (check(!!o0, `${at}: Show more opens the long message, Show less taking its place`, o0 || await read(LONG_START))) {
            await toFoot();
            const o = await when(LONG_START, (x) => !!x.less && x.atFoot && !!x.last) || await read(LONG_START);
            await away();
            console.log(`  note  ${at}: opened, scrolls ${o && o.scrolls}, box ${o && JSON.stringify(o.box)}, last words ${o && JSON.stringify(o.last)}, room under them ${o && o.gap}px, Show less ${o && o.less && JSON.stringify(o.less.rect)}`);
            check(!!o && !!o.last && o.gap <= o.line + 0.5, `${at}: opened and scrolled to its foot, the box ends at most one line (${o && o.line}px) under the message's last words (${o && o.gap !== null ? o.gap.toFixed(1) : '?'}px)`,
              o && { gap: o.gap, last: o.last, box: o.box, less: o.less && o.less.rect });
            check(!!o && !!o.less && !!o.last && mid(o.less.rect) >= o.last.top - 0.5 && mid(o.less.rect) <= o.last.bottom + 0.5 + o.line / 4 && o.less.rect.bottom <= o.box.bottom + 0.5,
              `${at}: opened, Show less lies on the message's last line, in the box`, o && { less: o.less && o.less.rect, last: o.last, box: o.box });
            check(!!o && !!o.less && o.less.overWords === 0, `${at}: opened, Show less is clear of the message's words, 8px clear where its fade starts`, o && o.less);
            await picture(`${p.engine} ${tag} opened`, { features: ['own message fold room'], part: EDITOR,
              expect: `The same tab with the long message opened and its box scrolled to its foot: the last line "That is all." at the bottom of the box and "Show less" with a small up arrow at the right end of that same line, the box ending just under it. Not: an empty strip under "That is all." with Show less alone in it, or Show less over any words.` });
            await long().locator('.fold-less').click();
            const back = await when(LONG_START, (x) => x.folded && !!x.more && !x.less);
            check(!!back && near(back.box.height, f.box.height), `${at}: Show less folds it back as it was`, back && { now: back.box, was: f.box });
          }

          // The keyboard: Enter on Show more, Space on Show less.
          await long().locator('.fold-more').press('Enter');
          const k1 = await when(LONG_START, (x) => !x.folded && !!x.less && x.less.focused);
          check(!!k1, `${at}: Enter on Show more opens the message and gives Show less the focus`, k1 || await read(LONG_START));
          await long().locator('.fold-less').press('Space');
          const k2 = await when(LONG_START, (x) => x.folded && !!x.more && x.more.focused);
          check(!!k2, `${at}: Space on Show less folds it and gives Show more the focus`, k2 || await read(LONG_START));
          await chat.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); }).catch(() => {});

          // A fold that hides only blank lines.
          const bl = await when(BLANK_START, (x) => x.folded && !!x.more);
          if (check(!!bl, `${at}: the message with runs of blank lines is folded with Show more`, bl || await read(BLANK_START))) {
            console.log(`  note  ${at}: blank lines, all shown ${bl.allShown}, last words ${JSON.stringify(bl.last)}, Show more ${JSON.stringify(bl.more.rect)}`);
            check(bl.more.overWords === 0, `${at}: its Show more is over none of its words${bl.allShown ? ', which all show' : ''}`, bl.more);
          }
        }
      } finally {
        await opened.done();
      }
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  }
}

module.exports = { run, readFold, viewFor };
