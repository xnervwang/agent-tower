// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command's answer drawn as a note and a recorded command's name, as in the Claude Code panel's new look, for
 * test/vscode/chat/run.js on the stand-in claude program (turn stand-in-turns/claude-p9-notes.js, which plays a command
 * the program ran by itself and writes its transcript as Claude Code 2.1.347 does), in Dark Modern and Light Modern
 * (chat/media/claude-command-note.css, chat.js fillOther and notesOnly, src/engines/claude/mapper.js localCommandOf):
 *   N1 live, the answer the program gives as a note is a short dash 7px long 3px in, then its words 20px in at 12/13 of
 *   the chat's size, line height 1.5, weight 400, in the quiet ink, 11.5px under the box
 *      of the message before it; with no delay before them, and no figures under the turn;
 *   N2 in a copy of the conversation (/fork), read from its transcript before its program starts: the same note, and
 *      the command the transcript records (a name no list of commands has) with its name in the command font;
 *   N3 the note's time, as the panel stamps a reply ("10:33 AM"), at the right of a 24px row 3px under its words, and
 *      its one button, Copy message, at the row's start 5px left of the words: shown at rest while the note is the
 *      conversation's last reply, and with a turn after it only while the pointer is over it.
 *   N4 a command's answer in none of the note forms is a reply of its own: after the same dash, its words in a reply's
 *   size,
 *      on its lines and in its reading ink, 20px in and 22.5px under your message, its turn with no figures, and its
 *      time and Copy message as a note's.
 *   N5 a note in the form note_and_more draws the words before its first " · " with the "· " in the quiet ink and the
 *      more after it in a span of its own in the reading ink.
 * Sizes within half a pixel, colours as the page resolves the theme's variables. The channel setting, the theme and the
 * tabs are put back.
 */
const path = require('path');
const { kit, litRow, readMenu, sentIn, STAND_IN, EDITOR } = require('./t1-menu');
const { P9_NOTES } = require('../helper/stand-in-turns/claude-p9-notes');
const { pointerAway } = require('./pointer-away');

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
const near = (a, b, by = 0.5) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= by;

/* In the page: the note with `words`, its style and dash, whether a time or delay shows in it, the figures shown for its
   turn, and the message whose words start with `/<command>`, with the name it draws in the command font. */
function readNote({ words, command }) {
  const n = [...document.querySelectorAll('#log .notice.level-local')].find((x) => (x.querySelector('.notice-text') || x).textContent === words) || null;
  const probe = (css) => { const s = document.createElement('span'); s.style.cssText = css; document.getElementById('log').append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const cs = n ? getComputedStyle(n) : null;
  const dash = n ? getComputedStyle(n, '::before') : null;
  const rows = [...document.querySelectorAll('#log .figures-row')].filter((r) => r.getClientRects().length > 0 && getComputedStyle(r).display !== 'none');
  const after = n ? rows.filter((r) => n.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING).map((r) => r.textContent.trim()) : [];
  const user = [...document.querySelectorAll('#log .msg.user')].find((u) => ((u.querySelector('.bubble') || u).textContent || '').startsWith(`/${command}`)) || null;
  /* How far the note starts under the box of the message before it. */
  const above = n ? [...document.querySelectorAll('#log .msg.user .user-box')].filter((u) => u.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING).pop() : null;
  const gap = above ? n.getBoundingClientRect().top - above.getBoundingClientRect().bottom : null;
  const name = user ? user.querySelector('.sent-cmd[data-command-name]') : null;
  /* Its time and Copy: where they are, how opaque, their words. */
  const opac = (x) => { if (!x) return null; let o = 1; for (let y = x; y && y !== n.parentElement; y = y.parentElement) o *= parseFloat(getComputedStyle(y).opacity); return Math.round(o * 100) / 100; };
  const box = (x) => { if (!x) return null; const b = x.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
  const t = n ? n.querySelector(':scope > .time') : null, copy = n ? n.querySelector(':scope > .reply-acts > .reply-copy') : null;
  const said = n ? n.querySelector('.notice-text') : null;
  const wr = said ? said.getClientRects() : [];
  const ts = t ? getComputedStyle(t) : null;
  const tail = { noteBox: box(n), wordsLeft: wr.length ? wr[0].left : null, wordsBottom: wr.length ? wr[wr.length - 1].bottom : null,
    time: t ? { ...box(t), text: t.textContent, title: t.title, hidden: t.hidden, size: parseFloat(ts.fontSize), color: ts.color, opacity: opac(t) } : null,
    copy: copy ? { ...box(copy), title: copy.title, name: copy.getAttribute('aria-label'), opacity: opac(copy), buttons: copy.parentElement.querySelectorAll('button').length } : null,
    last: !!n && n.classList.contains('last-reply'), answer: !!n && n.classList.contains('command-answer'),
    padTop: cs ? parseFloat(cs.paddingTop) : 0, read: probe('color:var(--at-ink-read)') };
  return { ...tail, found: !!n, note: !!n && n.classList.contains('note-form'), form: n ? n.dataset.noteForm || '' : '',
    font: cs ? parseFloat(cs.fontSize) : 0, line: cs ? parseFloat(cs.lineHeight) : 0, weight: cs ? cs.fontWeight : '', color: cs ? cs.color : '',
    padLeft: cs ? parseFloat(cs.paddingLeft) : 0,
    dash: dash ? { content: dash.content, width: parseFloat(dash.width), left: parseFloat(dash.left), top: parseFloat(dash.top), line: parseFloat(dash.borderTopWidth), color: dash.borderTopColor } : null,
    stamped: !!n && [...n.querySelectorAll('.time, .elapsed')].some((e) => !e.hidden && e.getClientRects().length > 0),
    figuresAfter: after, gap, quiet: probe('color:var(--at-ink-quiet)'),
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    user: user ? (user.querySelector('.bubble') || user).textContent : '', name: name ? name.textContent : '', nameFont: name ? getComputedStyle(name).fontWeight : '',
    theme: document.body.classList.contains('vscode-light') ? 'light' : 'dark' };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, root, folder } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-p9-notes.jsonl');
  const want = { words: P9_NOTES.printed, command: P9_NOTES.command };
  const opened = [];
  /* N1's checks on a note read by readNote, in theme `tag`; `where` names the page. */
  const noteChecks = (r, tag, where) => {
    check(r.found && r.note && r.form === 'note', `${where} (${tag}): what the command printed, "${want.words}", is a note`, r);
    check(near(r.font, r.chat * 12 / 13) && near(r.line, r.font * 1.5) && r.weight === '400' && r.color === r.quiet && near(r.padLeft, 20),
      `${where} (${tag}): its words are ${(r.chat * 12 / 13).toFixed(1)}px with a line height of 1.5, weight 400, in the quiet ink ${r.quiet}, 20px in`, r);
    check(!!r.dash && r.dash.content === '""' && near(r.dash.width, 7) && near(r.dash.left, 3) && r.dash.line > 0 && r.dash.color === r.quiet
      && near(r.dash.top, r.font * 0.75 - 0.75), `${where} (${tag}): a short dash 7px long 3px in, in the same ink, level with the middle of its line`, r.dash);
    check(!!r.time && !r.time.hidden && /^\d{1,2}:\d{2} (AM|PM)$/.test(r.time.text) && !!r.time.title && !!r.copy,
      `${where} (${tag}): it has its time as the panel stamps a reply ("10:33 AM"), the full one in its title, and no delay before its words`, r.time);
    check(near(r.gap, 11.5), `${where} (${tag}): it starts 11.5px under the box of the message before it, as the panel's note does`, r.gap);
  };
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in p9 notes', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: 't1-menu-picks', CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    if (c.id) opened.push(c.id);
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    check(await k.send(f, log, '[turn:claude-p9-notes] go'), 'a message goes to the stand-in program', sentIn(log));
    const idle = await until(async () => { const r = await f.evaluate(readNote, want); return r.found && (await f.evaluate(() => document.body.dataset.status)) === 'idle' ? r : null; }, 30000, 300);
    if (!check(!!idle, 'the turn of the command ends with what it printed in the log', await f.evaluate(() => document.body.innerText.slice(-300)))) return;

    // N1. Live.
    for (const [tag, id, kind] of THEMES) {
      await theme(id);
      const r = await until(async () => { const x = await f.evaluate(readNote, want); return x.theme === tag ? x : null; }, 15000, 200)
        || await f.evaluate(readNote, want);
      noteChecks(r, tag, 'live');
      check(r.figuresAfter.length === 0, `live (${tag}): the turn shows no figures under the note, as the panel shows none for a command's answer`, r.figuresAfter);
      const look = { features: ['claude-p9-notes'], part: EDITOR,
        expect: `A Claude Code chat tab in ${tag === 'dark' ? 'Dark Modern' : 'Light Modern'}: the message "[turn:claude-p9-notes] go" and under it a small grey line "${want.words}" with a short dash before it, a little smaller than the message's words.`,
        avoid: 'No time or "0s" before the grey line, no line of figures (ctx, cost, model) under it, and no red error card.' };
      if (tag === 'dark') await shot('claude-p9-notes-01-live-dark', look);
      else await shot('claude-p9-notes-02-live-light', look);
    }

    // N3. Its time and Copy: shown under the conversation's last reply; on another, only while the pointer is over it.
    await theme(THEMES[0][1]);
    const lastOne = await until(async () => { const x = await f.evaluate(readNote, want); return x.theme === 'dark' ? x : null; }, 15000, 200) || await f.evaluate(readNote, want);
    check(lastOne.last && lastOne.time.opacity === 1 && lastOne.copy.opacity === 1, 'the note is the conversation\'s last reply: its time and Copy show at rest, as the panel shows them under the last one', lastOne);
    check(await k.send(f, log, '[turn:echo] After the note.'), 'another message goes to the stand-in program', sentIn(log));
    await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle' && document.getElementById('log').innerText.includes('After the note.\n'))) || null, 30000, 300);
    await pointerAway(page, f, until);
    const rest = await until(async () => { const x = await f.evaluate(readNote, want); return !x.last ? x : null; }, 15000, 200) || await f.evaluate(readNote, want);
    check(!rest.last && rest.time.opacity === 0 && rest.copy.opacity === 0, 'with a turn after it, its time and Copy do not show at rest, keeping their place', rest);
    await f.locator('#log .notice.said-note').first().hover();
    const on = await until(async () => { const x = await f.evaluate(readNote, want); return x.time && x.time.opacity === 1 && x.copy.opacity === 1 ? x : null; }, 5000, 100) || await f.evaluate(readNote, want);
    const cp = on.copy, tm = on.time;
    check(!!cp && cp.opacity === 1 && cp.buttons === 1 && cp.title === 'Copy message' && cp.name === 'Copy message to clipboard' && near(cp.width, 24) && near(cp.height, 24)
      && near(cp.left, on.wordsLeft - 5) && near(cp.top, on.noteBox.top + on.line + 3),
      'with the pointer over it, its one button, Copy message (Copy message to clipboard for a screen reader), 24px square, shows under its words, 5px left of them and 3px under them', { copy: cp, wordsLeft: on.wordsLeft, noteBox: on.noteBox, line: on.line });
    check(!!tm && tm.opacity === 1 && near(tm.right, on.noteBox.right) && near(tm.size, on.chat * 0.85) && tm.color === on.quiet && near((tm.top + tm.bottom) / 2, (cp.top + cp.bottom) / 2, 1),
      `and its time at the right of that row, ${(on.chat * 0.85).toFixed(2)}px in the quiet ink`, { time: tm, noteBox: on.noteBox, copy: cp });
    await shot('claude-p9-notes-04-pointed-dark', { features: ['claude-p9-notes'], part: EDITOR,
      expect: `The pointer on the grey line "${want.words}": under its words at their left a small copy button, and at the right end of that row its time, such as "10:33 AM", in small grey letters.`,
      avoid: 'No time before the grey line\'s words, no bookmark button, and no line of figures under it.' });
    await pointerAway(page, f, until);

    // N4. A command's answer in none of the note forms: a reply of its own after the dash.
    const ans = { words: P9_NOTES.answer.printed, command: P9_NOTES.answer.command };
    check(await k.send(f, log, '[turn:claude-p9-notes] answer'), 'a message for a command whose answer is in none of the note forms goes to the stand-in program', sentIn(log));
    const a1 = await until(async () => { const x = await f.evaluate(readNote, ans); return x.found && (await f.evaluate(() => document.body.dataset.status)) === 'idle' ? x : null; }, 30000, 300)
      || await f.evaluate(readNote, ans);
    check(a1.found && a1.answer && !a1.note && a1.form === '', `what the command printed, "${ans.words.split('\n')[0]}", is a command's answer, not a note`, a1);
    check(near(a1.font, a1.chat) && near(a1.line, a1.chat * 1.5) && a1.weight === '400' && a1.color === a1.read && near(a1.padLeft, 20),
      `its words are a reply's: ${a1.chat}px on lines half as tall again, weight 400, in the reading ink ${a1.read}, 20px in`, a1);
    check(!!a1.dash && near(a1.dash.width, 7) && near(a1.dash.left, 3) && a1.dash.color === a1.quiet && near(a1.dash.top, a1.padTop + a1.chat * 0.75 - 0.75),
      'after a short dash 7px long 3px in, in the quiet ink, level with the middle of its first line', a1.dash);
    check(near(a1.gap + a1.padTop, 22.5), 'its words start 22.5px under the box of the message before it, as a reply\'s', { gap: a1.gap, padTop: a1.padTop });
    check(a1.figuresAfter.length === 0 && a1.last && a1.time.opacity === 1 && a1.copy.opacity === 1 && a1.copy.title === 'Copy message',
      'its turn shows no figures, and as the conversation\'s last reply it shows its time and Copy message', a1);
    await shot('claude-p9-notes-05-answer-dark', { features: ['claude-p9-notes'], part: EDITOR,
      expect: `Under the message "[turn:claude-p9-notes] answer" a short grey dash and, after it, two lines in the reply's text colour and size: "${ans.words.split('\n')[0]}" and "${ans.words.split('\n')[1]}"; under them a small copy button at their left and a time at the right.`,
      avoid: 'No small grey line with a time and "0s" in front, no line of figures (ctx, cost, model) under the answer, and no red error card.' });

    // N5. A note in the form note_and_more: its more, after the first " · ", in a span of its own in the reading ink.
    const mo = P9_NOTES.more;
    check(await k.send(f, log, '[turn:claude-p9-notes] more'), 'a message for a command answered in the form note_and_more goes to the stand-in program', sentIn(log));
    const readMore = (w) => {
      const n = [...document.querySelectorAll('#log .notice.note-form')].find((x) => (x.querySelector('.notice-text') || x).textContent.startsWith(w));
      if (!n) return null;
      const span = n.querySelector('.notice-text > .note-more');
      const head = n.querySelector('.notice-text').firstChild;
      const probe = (css) => { const e = document.createElement('span'); e.style.cssText = css; document.getElementById('log').append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
      return { form: n.dataset.noteForm, words: n.querySelector('.notice-text').textContent, head: head && head.nodeType === 3 ? head.textContent : '', more: span ? span.textContent : '',
        moreColor: span ? getComputedStyle(span).color : '', color: getComputedStyle(n).color, read: probe('color:var(--at-ink-read)'), quiet: probe('color:var(--at-ink-quiet)') };
    };
    const m1 = await until(async () => { const x = await f.evaluate(readMore, mo.head); return x && (await f.evaluate(() => document.body.dataset.status)) === 'idle' ? x : null; }, 30000, 300)
      || await f.evaluate(readMore, mo.head);
    check(!!m1 && m1.form === 'note_and_more' && m1.head === `${mo.head}\u00a0\u00b7 ` && m1.more === mo.more && m1.words === `${mo.head}\u00a0\u00b7 ${mo.more}`,
      `a note in the form note_and_more draws "${mo.head}" and "· " before its more, "${mo.more}", in a span of its own`, m1);
    check(!!m1 && m1.color === m1.quiet && m1.moreColor === m1.read && m1.read !== m1.quiet, 'its words in the quiet ink and its more in the reading ink', m1);
    await shot('claude-p9-notes-06-more-dark', { features: ['claude-p9-notes'], part: EDITOR,
      expect: `A short grey dash and the small line "${mo.head} · ${mo.more}", where "${mo.head} ·" is grey and "${mo.more}" is brighter, the colour of a reply's words.`,
      avoid: 'The whole line in one grey, a time before it, or a line of figures under it.' });

    // N2. The copy, read from its transcript.
    const tabsBefore = ((await k.tabs()) || []).map((x) => x.id);
    const fork = await k.menuFor(f, '/fork', (x) => x.open && (litRow(x) || {}).name === '/fork', 15000);
    if (!check(!!fork, '"/fork" lights the page\'s /fork', fork || await f.evaluate(readMenu))) return;
    await f.press('#input', 'Enter');
    const copy = await until(async () => { const x = ((await k.tabs()) || []).find((y) => !tabsBefore.includes(y.id)); return x ? x.id : null; }, 30000, 300);
    if (copy) opened.push(copy);
    if (!check(!!copy, 'the copy of the conversation opens in a tab of its own', { before: tabsBefore, now: await k.tabs() })) return;
    const cf = await until(() => k.pageOf(copy), 30000);
    const r = cf ? await until(async () => { const x = await cf.evaluate(readNote, want); return x.found && x.user ? x : null; }, 30000, 300) : null;
    if (!check(!!r, 'the copy shows the command the transcript records and what it printed', cf ? await cf.evaluate(readNote, want) : copy)) return;
    noteChecks(r, 'light', 'the copy');
    check(r.user === `/${P9_NOTES.command} ${P9_NOTES.args}` && r.name === `/${P9_NOTES.command}` && r.nameFont === '600',
      `the copy (light): the command the transcript records, "/${P9_NOTES.command}", which no list of commands has, starts its message in the command font`, r);
    await shot('claude-p9-notes-03-copy-light', { features: ['claude-p9-notes'], part: EDITOR,
      expect: `The copy that /fork made, in Light Modern: the message "/${P9_NOTES.command} ${P9_NOTES.args}" with "/${P9_NOTES.command}" in bold fixed-width letters, and under it the small grey line "${want.words}" with a short dash before it.`,
      avoid: `"/${P9_NOTES.command}" in the normal font, a time before the grey line, a line of figures under it, or a red error card.` });
  } finally {
    for (const id of opened.reverse()) await k.close(id);
    await k.putBack(was);
    await theme(themeWas);
  }
}

module.exports = { run, readNote };
