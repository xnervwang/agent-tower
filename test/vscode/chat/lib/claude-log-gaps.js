// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Rows of a Claude Code page's log, placed as in the Claude Code panel's new look (chat/media/claude-log-gaps.css), for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js). First an Edit is declined with
 * words typed in its card (the turn stand-in-turns/claude-stopped-request.js): the words show under the call in a box
 * of your message's fill with a hairline edge and rounded corners, as far in at the top as at the bottom and at the
 * left as at the right, nothing in it cut, in the strong ink at the chat's size, "You:" before them for a screen reader
 * only, and not in its OUT box. Then, after a first reply, an Artifact call
 * (stand-in-turns/claude-log-gaps-artifact.js) reads "Created: Open artifact ↗" in its body over its output, the link
 * in code type, not in the row's head. A /compact the program refuses (stand-in-turns/claude-log-gaps-compact.js) says
 * "Not enough messages to compact." as a reply, its time row over its words as every reply's on a Claude Code page and
 * a copy button, not as a grey line; and /copy leaves "Copied to clipboard (5 characters, 1 line)" as a grey line in
 * the log, a dash before it and no time, nothing over the message box. Then, in Dark 2026 and Light 2026, the test adds
 * rows to the log, built as the page builds them, after a message of yours, and reads them for a clean layout rather
 * than for the panel's pixels: no row over the one before it, no row set far from it (no gap past twice the log's
 * words' size), and
 *   the switched-model line  its words a button inside the line and level with it, lit to the chat's ink under the
 *                            pointer; two such lines clear of each other and close
 *   a background command     less room under its open box before a reply than any other call keeps
 *   a failed reply           Copy and Try again on one line, Copy before Try again and clear of it, inside the reply;
 *                            Try again no larger than the chat's size, as much room at its left as at its right, on the
 *                            secondary button's ground in Light 2026, rgb(234, 234, 234)
 *   a hook's block           as much room over its title as under its last line, its title and the hook's name at
 *                            one left edge, the warning sign before the title and clear of it, level with its line
 *   the worktree bar         a card as far in from each side, on the page's ground with a hairline edge, Open level
 *                            with its middle and inside it, with as much room after it as the sign has before it, on
 *                            the controls' faint fill at weight 500, the tree's name in code type; its sign the
 *                            panel's branch drawing, square, in the quiet ink, its words after it and clear of it
 * Colours are compared as the page resolves them, sizes to 0.5px. The rows put in are taken out again, the theme and
 * the tab put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
/* Whether a computed width is a 1px edge: 1px, or a little more on a scaled display (1.44px on a display scaled by
   1.44). */
const hair = (v) => { const n = parseFloat(v); return n >= 1 && n < 1.5; };
const COPIED = 'Copied to clipboard (5 characters, 1 line)';
const DENY_WORDS = 'Change only the first line instead';
const ARTIFACT_URL = require('../helper/stand-in-turns/claude-log-gaps-artifact').ART.url;
const { REFUSED } = require('../helper/stand-in-turns/claude-log-gaps-compact');
const SP = require('./screen-px');
const LP = require('./log-place');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

/* In the page: puts the rows in, reads them, and leaves them in for the shot (lgClear takes them out). */
function lgBuild() {
  const log = document.getElementById('log');
  const status = document.getElementById('status');
  const mk = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const user = (w) => mk(`<div class="msg user lg-probe"><div class="user-box">${w}</div></div>`);
  const line = () => mk('<div class="switch-line lg-probe"><span class="switch-wave"></span><span class="switch-label openable">Switched to Sonnet 5.5 with a long name<span class="switch-chevron"></span></span><span class="switch-wave"></span></div>');
  const rows = [
    user('before the switch'), line(), line(),
    user('before the calls'),
    mk('<div class="tool open lg-probe lg-bg" data-next="reply"><div class="tool-body" style="display:block"><div class="started-line">Started in the background</div></div></div>'),
    mk('<div class="tool open lg-probe lg-other" data-next="reply"><div class="tool-body" style="display:block"><pre>out</pre></div></div>'),
    user('before the error'),
    mk('<div class="notice level-error turn-error tl last-fail lg-probe lg-err"><span class="meta"></span><span class="error-words"><span class="error-head">API Error:</span> Connection refused</span><div class="error-ways"><button type="button" class="reply-act error-copy" aria-label="Copy error"><i class="codicon codicon-copy" aria-hidden="true"></i></button><button type="button" class="error-way">Try again</button></div></div>'),
    user('before the compaction'),
    mk('<div class="compaction status-completed lg-probe lg-cmp"><div class="compaction-line"><span class="compaction-label">Compacted · manual</span></div></div>'),
    user('before the hook'),
    mk('<div class="notice level-warning prompt-blocked lg-probe lg-hook"><div class="blocked-head"><i class="codicon codicon-warning" aria-hidden="true"></i><span class="blocked-words"><span class="blocked-title">A hook blocked the prompt:</span> <span class="blocked-reason">not allowed here</span></span></div><div class="blocked-source">UserPromptSubmit</div></div>'),
  ];
  for (const r of rows) log.insertBefore(r, status && status.parentElement === log ? status : null);
  /* A message of yours right over the working line. */
  const lastUser = user('right over the working line');
  if (status && status.parentElement === log) log.insertBefore(lastUser, status);
  const bar = document.getElementById('worktreeBar');
  if (bar) {
    bar.dataset.lgWas = bar.hidden ? 'hidden' : '';
    bar.replaceChildren(mk('<i class="codicon codicon-git-branch" aria-hidden="true"></i>'), mk('<span class="worktree-words">In worktree</span>'),
      mk('<span class="worktree-name">feature-tree</span>'), mk('<button type="button" class="worktree-open" aria-label="Open worktree">Open</button>'));
    bar.hidden = false;
  }
  return true;
}

function lgRead() {
  const q = (s) => document.querySelector(s);
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height, width: b.width }; };
  const cs = (e) => (e ? getComputedStyle(e) : null);
  const probe = (prop, value) => {
    const p = document.createElement('div');
    p.style.cssText = `position:absolute;visibility:hidden;${prop}:${value}`;
    document.getElementById('log').append(p);
    const s = getComputedStyle(p);
    const v = prop === 'font-size' ? s.fontSize : prop === 'color' ? s.color : s.backgroundColor;
    p.remove();
    return v;
  };
  const theme = document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  const lines = [...document.querySelectorAll('#log .switch-line.lg-probe')];
  const label = lines[0] && lines[0].querySelector('.switch-label');
  const status = q('#status');
  /* The working line's room while it retries and while it compacts; the mark is put on, then taken off. */
  const marks = {};
  if (status) {
    const hid = status.hidden;
    status.hidden = false;
    status.setAttribute('data-retry-note', '');
    marks.retry = cs(status).marginTop;
    marks.retryAfterUser = !!(status.previousElementSibling && status.previousElementSibling.matches('.msg.user'));
    status.removeAttribute('data-retry-note');
    status.setAttribute('data-compacting', '');
    marks.compacting = cs(status).marginTop;
    status.removeAttribute('data-compacting');
    marks.plain = cs(status).marginTop;
    status.hidden = hid;
  }
  const err = q('#log .lg-err'), way = err && err.querySelector('.error-way');
  const hook = q('#log .lg-hook'), sign = hook && hook.querySelector('.codicon'), title = hook && hook.querySelector('.blocked-title');
  const titleLine = title ? title.getClientRects()[0] : null;
  const bar = q('#worktreeBar'), open = bar && bar.querySelector('.worktree-open'), name = bar && bar.querySelector('.worktree-name');
  const barParent = bar && bar.parentElement;
  const copy = err && err.querySelector('.error-copy');
  const mid = (b) => (b ? (b.top + b.bottom) / 2 : null);
  return {
    theme, font: parseFloat(cs(document.getElementById('log')).fontSize),
    switch: lines.length === 2 ? { line1: box(lines[0]), line2: box(lines[1]), label: box(label), marginTop: cs(lines[0]).marginTop,
      color: cs(label).color, quiet: probe('color', 'var(--at-ink-quiet)'), ink: probe('color', 'var(--at-fg)') } : null,
    bg: cs(q('#log .lg-bg')) && cs(q('#log .lg-bg')).paddingBottom, other: cs(q('#log .lg-other')) && cs(q('#log .lg-other')).paddingBottom,
    marks,
    err: err ? { marginTop: cs(err).marginTop, fontSize: cs(way).fontSize, chatSize: probe('font-size', 'var(--vscode-chat-font-size, 13px)'),
      padding: cs(way).padding, padSides: [parseFloat(cs(way).paddingLeft), parseFloat(cs(way).paddingRight)],
      bg: cs(way).backgroundColor, secondary: probe('background-color', 'var(--vscode-button-secondaryBackground)'), height: box(way).height,
      way: box(way), wayMid: mid(box(way)), copy: box(copy), copyMid: mid(box(copy)), box: box(err) } : null,
    cmp: cs(q('#log .lg-cmp')) && cs(q('#log .lg-cmp')).marginTop,
    hook: hook ? { padTop: cs(hook).paddingTop, padBottom: cs(hook).paddingBottom, title: title ? title.getBoundingClientRect().top - hook.getBoundingClientRect().top : null,
      underUser: hook.previousElementSibling && hook.previousElementSibling.matches('.msg.user') ? hook.getBoundingClientRect().top - hook.previousElementSibling.querySelector('.user-box').getBoundingClientRect().bottom : null,
      titleIn: title ? title.getBoundingClientRect().left - hook.getBoundingClientRect().left : null,
      sourceIn: hook.querySelector('.blocked-source') ? hook.querySelector('.blocked-source').getBoundingClientRect().left - hook.getBoundingClientRect().left : null,
      signIn: sign ? sign.getBoundingClientRect().left - hook.getBoundingClientRect().left : null, signWidth: sign ? sign.getBoundingClientRect().width : null,
      signMid: sign ? (sign.getBoundingClientRect().top + sign.getBoundingClientRect().bottom) / 2 : null,
      titleMid: titleLine ? (titleLine.top + titleLine.bottom) / 2 : null } : null,
    bar: bar && !bar.hidden ? { box: box(bar), parent: box(barParent), radius: cs(bar).borderTopLeftRadius, edge: cs(bar).borderTopWidth,
      open: box(open), openWeight: cs(open).fontWeight, openEdge: cs(open).borderTopWidth, nameFont: cs(name).fontFamily,
      top: box(bar).top - (bar.previousElementSibling ? bar.previousElementSibling.getBoundingClientRect().bottom : box(barParent).top),
      bgColor: cs(bar).backgroundColor, page: probe('background-color', 'var(--page-bg)'), ink: cs(bar).color,
      wantInk: probe('color', 'color-mix(in oklab, var(--at-ink-quiet) 75%, var(--at-ink-strong))'),
      openRadius: cs(open).borderTopLeftRadius, openPad: cs(open).paddingLeft + ' ' + cs(open).paddingRight, openBg: cs(open).backgroundColor,
      fill: probe('background-color', 'var(--at-fill-control)'), openInk: cs(open).color, read: probe('color', 'var(--at-ink-read)'),
      openRight: box(bar).right - box(open).right,
      sign: (() => { const g = bar.querySelector('.codicon-git-branch'), w = bar.querySelector('.worktree-words'); if (!g || !w) return null;
        const gs = cs(g); return { box: box(g), inBar: box(g).left - box(bar).left, words: box(w).left - box(bar).left, mid: (box(g).top + box(g).bottom) / 2,
          wordsMid: (box(w).top + box(w).bottom) / 2, color: gs.color, quiet: probe('color', 'var(--at-ink-quiet)'), fill: gs.backgroundColor,
          mask: gs.maskImage || gs.webkitMaskImage || '', glyph: getComputedStyle(g, '::before').content, opacity: gs.opacity }; })(),
      mono: probe('font-size', '1px') && getComputedStyle(document.body).getPropertyValue('--mono').trim() } : null,
  };
}

function lgClear() {
  for (const e of document.querySelectorAll('#log .lg-probe')) e.remove();
  const bar = document.getElementById('worktreeBar');
  if (bar && bar.dataset.lgWas !== undefined) { bar.replaceChildren(); bar.hidden = bar.dataset.lgWas === 'hidden'; delete bar.dataset.lgWas; }
  return true;
}

/* In the page: the grey lines of the log, and what shows over the message box. */
function lgCopied() {
  const lines = [...document.querySelectorAll('#log .notice.level-local')].map((e) => e.textContent.replace(/\s+/g, ' ').trim());
  const notes = [...document.querySelectorAll('#note, .note, #notice')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()).filter(Boolean);
  return { lines, notes };
}

/* In the page: the last /copy line's time, words and dash, and the quiet ink and chat size the page resolves. */
function lgCopiedLook() {
  const row = [...document.querySelectorAll('#log .notice.level-local.panel-note')].pop();
  if (!row) return null;
  const time = row.querySelector('.time');
  const words = row.querySelector('.notice-text');
  const dash = getComputedStyle(row, '::before');
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--at-ink-quiet);font-size:var(--vscode-chat-font-size, 13px)';
  row.append(probe);
  const quiet = getComputedStyle(probe).color, size = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  const r = row.getBoundingClientRect(), w = words.getBoundingClientRect();
  return { timeShown: !!(time && !time.hidden && time.getClientRects().length), color: getComputedStyle(row).color, quiet, size, fontSize: parseFloat(getComputedStyle(row).fontSize),
    wordsIn: w.left - r.left, dash: { content: dash.content, left: parseFloat(dash.left), top: parseFloat(dash.top), width: parseFloat(dash.width), border: dash.borderTopWidth + ' ' + dash.borderTopStyle } };
}

/* In the page: the declined row's box of your words, its OUT box, and what the page's variables resolve to there. */
function lgDeclined() {
  const box = [...document.querySelectorAll('#log .declined-words')].find((e) => !e.hidden && e.getClientRects().length);
  if (!box) return null;
  const row = box.closest('.tool');
  const out = row && row.querySelector('.tool-out');
  const probe = (prop, value) => {
    const p = document.createElement('div');
    p.style.cssText = `position:absolute;visibility:hidden;${prop}:${value}`;
    box.parentElement.append(p);
    const s = getComputedStyle(p);
    const v = prop === 'font-size' ? s.fontSize : prop === 'color' ? s.color : s.backgroundColor;
    p.remove();
    return v;
  };
  const s = getComputedStyle(box), lead = box.querySelector('.declined-lead');
  const light = document.body.classList.contains('vscode-light');
  return { text: box.textContent, words: (box.querySelector('.declined-text') || {}).textContent || '', bg: s.backgroundColor, radius: s.borderTopLeftRadius,
    edge: s.borderTopWidth, padding: s.padding, pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat),
    h: box.getBoundingClientRect().height, cut: box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1, fontSize: s.fontSize, color: s.color, fontFamily: s.fontFamily, mono: getComputedStyle(row.querySelector('.tool-in pre') || box).fontFamily,
    leadClip: lead ? getComputedStyle(lead).clipPath : '', outShown: !!out && !out.hidden && out.getClientRects().length > 0, outText: out ? out.textContent : '',
    want: { bg: probe('background-color', `color-mix(in srgb, var(--at-fg) ${light ? 7 : 10}%, var(--page-bg))`), color: probe('color', 'var(--at-ink-strong)'),
      fontSize: probe('font-size', 'var(--vscode-chat-font-size, 13px)') } };
}

/* In the page: the Artifact call's row, where its link is and what goes before it. */
function lgArtifact() {
  const row = [...document.querySelectorAll('#log .tool')].find((e) => /Artifact/.test((e.querySelector('.tool-head') || {}).textContent || ''));
  if (!row) return null;
  const line = row.querySelector('.tool-artifact-line');
  const link = row.querySelector('a.tool-artifact');
  const out = row.querySelector('.tool-out');
  return { inHead: !!link && !!link.closest('.tool-head'), inLine: !!link && !!line && line.contains(link), lineShown: !!line && !line.hidden,
    text: line ? line.textContent.replace(/\s+/g, ' ').trim() : '', href: link ? link.getAttribute('href') : '',
    beforeOut: !!line && !!out && !!(line.compareDocumentPosition(out) & Node.DOCUMENT_POSITION_FOLLOWING),
    opacity: line ? getComputedStyle(line).opacity : '', linkFont: link ? getComputedStyle(link.parentElement).fontFamily : '',
    lineFont: line ? getComputedStyle(line).fontFamily : '', open: row.classList.contains('open') };
}

/* In the page: the last reply whose words are `words`, how it is drawn, and whether a grey line says them instead. */
function lgReply(words) {
  const replies = [...document.querySelectorAll('#log .msg.reply')].filter((e) => e.textContent.includes(words) && e.getClientRects().length);
  const r = replies[replies.length - 1];
  const line = [...document.querySelectorAll('#log .notice.level-local')].some((e) => e.textContent.includes(words) && e.getClientRects().length);
  if (!r) return { reply: false, line };
  const text = r.querySelector('.md') || r;
  const probe = (value) => { const p = document.createElement('div'); p.style.cssText = `position:absolute;visibility:hidden;color:${value}`; r.append(p); const v = getComputedStyle(p).color; p.remove(); return v; };
  const timeRow = r.querySelector('.meta');
  const copy = r.querySelector('.reply-copy') || (r.nextElementSibling && r.nextElementSibling.querySelector ? r.nextElementSibling.querySelector('.reply-copy') : null);
  return { reply: true, line, color: getComputedStyle(text).color, ink: probe('var(--vscode-foreground)'), quiet: probe('var(--at-ink-quiet)'),
    left: text.getBoundingClientRect().left - document.getElementById('log').getBoundingClientRect().left, timeShown: !!timeRow && timeRow.getClientRects().length > 0,
    timeOver: !!timeRow && text !== r && !!(timeRow.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING)
      && timeRow.getBoundingClientRect().bottom <= text.getBoundingClientRect().top + 1,
    copy: !!copy, classes: r.className };
}

/* t: { page, call, check, shot, until } */
/* The transcript of a conversation in which /compact was refused and /cost run, as the program keeps them: each command
   its record of a command's output (made-up ids). */
const REPLAY_COST = 'Total cost: $0.0000';
function replayLines(id, folder) {
  let at = Date.parse('2026-12-15T09:00:00.000Z');
  const uid = (n) => `00000000-6666-4666-8666-${String(n).padStart(12, '0')}`;
  const rec = (o) => JSON.stringify({ isSidechain: false, cwd: folder, sessionId: id, timestamp: new Date(at += 1000).toISOString(), ...o });
  const typed = (n, name) => rec({ type: 'user', uuid: uid(n), parentUuid: n > 1 ? uid(n - 1) : null,
    message: { role: 'user', content: `<command-name>/${name}</command-name>\n            <command-message>${name}</command-message>\n            <command-args></command-args>` } });
  const output = (n, name, text) => rec({ type: 'system', subtype: 'local_command', uuid: uid(n), parentUuid: uid(n - 1), level: 'info', isMeta: false,
    content: `<local-command-stdout>${text}</local-command-stdout>`, commandRun: { command: name, args: '' } });
  return [typed(1, 'compact'), output(2, 'compact', REFUSED), typed(3, 'cost'), output(4, 'cost', REPLAY_COST)];
}

/* In the page: whether the row holding each of `words` is a reply or a grey line. */
function lgReplayed(words) {
  const rowOf = (w) => { const e = [...document.querySelectorAll('#log .msg.reply, #log .notice.level-local')].find((x) => x.textContent.includes(w)); return e ? { reply: e.matches('.msg.reply'), line: e.matches('.notice.level-local') } : null; };
  return { refused: rowOf(words[0]), cost: rowOf(words[1]) };
}

async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  // LG0. A call declined with words: the words get a box of their own under the call, in the text's type, and are not
  // shown as its output.
  const d = await common.open(t, 'log-gaps-deny', { CLAUDE_STAND_IN_PROFILE: 'claude-stopped-request', CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (d) {
    try {
      await d.send('[turn:claude-stopped-request] Count each item in the total.');
      const card = await until(async () => ((await d.f.evaluate(() => !!document.querySelector('.permission:not(.settled) .perm-deny')).catch(() => false)) ? true : null), 30000, 300);
      if (check(!!card, 'the Edit asks for permission with its card, which has a box for another answer', await d.state().catch(() => null))) {
        await d.f.fill('.permission:not(.settled) .perm-deny', DENY_WORDS);
        await d.f.press('.permission:not(.settled) .perm-deny', 'Enter');
        const r = await until(async () => { const x = await d.f.evaluate(lgDeclined).catch(() => null); return x && x.words === DENY_WORDS ? x : null; }, 30000, 300);
        if (check(!!r, `the declined call shows "${DENY_WORDS}" in a box of its own`, r || await d.f.evaluate(lgDeclined).catch(() => null))) {
          check(!r.outShown || !r.outText.includes(DENY_WORDS), 'the words are not written in the call\'s OUT box', r);
          /* Corners rounded less than half its height; as far in at the top as at the bottom and at the left as at the
             right, each a quarter of the words' size to one and a half; nothing in it cut. */
          const size = parseFloat(r.fontSize);
          const evenIn = Math.abs(r.pad[0] - r.pad[2]) <= tol(0.5) && Math.abs(r.pad[1] - r.pad[3]) <= tol(0.5) && r.pad.every((p) => p >= size / 4 && p <= size * 1.5);
          check(r.bg === r.want.bg && parseFloat(r.radius) > 0 && parseFloat(r.radius) < r.h / 2 && hair(r.edge) && evenIn && !r.cut
            && r.fontSize === r.want.fontSize && r.color === r.want.color && r.fontFamily !== r.mono,
            `the box is your message's fill ${r.want.bg} (${r.bg}) with a hairline edge and rounded corners, evenly padded, nothing cut, the strong ink ${r.want.color} (${r.color}) at the chat's size, not the command's type`, r);
          check(r.text.startsWith('You:') && r.leadClip === 'inset(50%)', '"You:" goes before the words for a screen reader only', r);
          await shot('claude-log-gaps-00-declined', { features: ['claude-log-gaps'], part: common.EDITOR,
            expect: `A Claude Code chat tab in Dark 2026: the message "[turn:claude-stopped-request] Count each item in the total.", "I will count each item in the total.", the row "Edit total.js" ending in Declined with its change, and under it a rounded box with a faint fill and a thin edge holding "${DENY_WORDS}" in ordinary text type. Not: the words in red, in a monospace type, or inside the change's box; no "You:" shown before them.` });
        }
      }
    } finally {
      await d.close();
    }
  }
  const c = await common.open(t, 'log-gaps');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const near = (a, b) => SP.near(a, b, PX);
  const px = (v) => parseFloat(v);
  try {
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY')), 'the stand-in answers a first message', await c.state().catch(() => null));

    // LG1. /copy leaves a grey line in the log, each time. Enter on the command menu's row puts "/copy " in the box (it
    // takes words); a second Enter, once the menu is shut, sends it.
    const copyOnce = async () => {
      await c.f.fill('#input', '/copy');
      await c.f.press('#input', 'Enter');
      await until(async () => ((await c.f.evaluate(() => { const m = document.getElementById('menu'); return !m || m.hidden || !m.getClientRects().length; }).catch(() => false)) ? true : null), 10000, 100);
      if ((await c.f.evaluate(() => document.getElementById('input').value).catch(() => '')).trim()) await c.f.press('#input', 'Enter');
    };
    await call('await vscode.env.clipboard.writeText(""); return true;');
    await copyOnce();
    const one = await until(async () => { const r = await c.f.evaluate(lgCopied).catch(() => null); return r && r.lines.some((l) => l.includes(COPIED)) ? r : null; }, 15000, 200);
    check(!!one && one.notes.every((n) => !n.includes('Copied to clipboard')), `/copy leaves "${COPIED}" as a grey line in the log and nothing over the message box`, one || await c.f.evaluate(lgCopied).catch(() => null));
    await copyOnce();
    const two = await until(async () => { const r = await c.f.evaluate(lgCopied).catch(() => null); return r && r.lines.filter((l) => l.includes(COPIED)).length === 2 ? r : null; }, 15000, 200);
    check(!!two, 'a second /copy leaves a second line', two || await c.f.evaluate(lgCopied).catch(() => null));
    const look = await c.f.evaluate(lgCopiedLook).catch((e) => ({ error: String(e) }));
    check(!!look && !look.error && !look.timeShown && look.color === look.quiet && look.fontSize <= look.size && look.fontSize >= look.size * 0.75,
      'the /copy line has no time, its words in the quiet ink, no larger than the chat\'s size and not much smaller', look);
    /* The dash inside the row, a quarter of the words' size to one long, ending before the words start. */
    check(!!look && look.dash && look.dash.content === '""' && look.dash.left >= 0 && look.dash.width >= look.fontSize / 4 && look.dash.width <= look.fontSize
      && look.dash.left + look.dash.width < look.wordsIn && hair(look.dash.border) && / solid$/.test(look.dash.border),
      'and a short dash before them, clear of them', look && look.dash);
    const copied = await call('return vscode.env.clipboard.readText();');
    check(copied === 'READY', `the clipboard holds the reply (${JSON.stringify(copied)})`, copied);

    // LG10. A /compact the program refuses is a reply, not a grey line.
    await c.send('[turn:claude-log-gaps-compact] Compact now.');
    check(!!(await c.ended(REFUSED)), 'the stand-in refuses the compaction', await c.state().catch(() => null));
    const no = await until(async () => { const x = await c.f.evaluate(lgReply, REFUSED).catch(() => null); return x && x.reply ? x : null; }, 15000, 200) || await c.f.evaluate(lgReply, REFUSED).catch(() => null);
    check(!!no && no.reply && !no.line && no.color !== no.quiet && no.timeShown && no.timeOver && no.copy,
      `"${REFUSED}" is a reply with its time row over its words, as every reply's on a Claude Code page, and a copy button, in the reply's ink (${no && no.color}), not a grey line`, no);

    // LG9. An Artifact call's link is in its body, over its output, after what the call did.
    await c.send('[turn:claude-log-gaps-artifact] Make the totals page.');
    check(!!(await c.ended('The artifact is ready.')), 'the stand-in makes an artifact', await c.state().catch(() => null));
    let art = await c.f.evaluate(lgArtifact).catch(() => null);
    if (art && !art.open) { await c.f.click('#log .tool:has(a.tool-artifact) .tool-head'); art = await until(async () => { const x = await c.f.evaluate(lgArtifact).catch(() => null); return x && x.open ? x : null; }, 10000, 200) || art; }
    check(!!art && !art.inHead && art.inLine && art.lineShown && art.text === 'Created: Open artifact \u2197' && art.href === ARTIFACT_URL && art.beforeOut
      && art.opacity === '0.5' && art.linkFont !== art.lineFont,
      `the Artifact call's body reads "Created: Open artifact \u2197" over its output, the link to ${ARTIFACT_URL} in code type, not in the row's head`, art);
    await shot('claude-log-gaps-03-artifact', { features: ['claude-log-gaps'], part: common.EDITOR,
      expect: 'A Claude Code chat tab in Dark 2026 with the row "Artifact" open: in its body, before its output, a dim line "Created: Open artifact \u2197", the link part in a monospace type in the link colour. Not: "Open artifact" at the right end of the row\'s head.' });

    for (const [name, tag] of THEMES) {
      await theme(name);
      await until(async () => ((await c.f.evaluate(() => document.body.classList.contains('vscode-light')).catch(() => null)) === (tag === 'light') ? true : null), 20000, 200);
      await c.f.evaluate(lgBuild);
      await pointerAway(page, c.f, until);
      const r = await c.f.evaluate(lgRead);
      /* A gap between a row and the one before it: none over the other, and none set far apart. */
      const room = (v) => typeof v === 'number' && v >= -tol(0.5) && v <= r.font * 2;
      // LG2. The switched-model line.
      const s = r.switch;
      if (check(!!s, `${tag}: the two switched-model lines are in the log`, r)) {
        const inLine = (l) => s.label.top >= l.top - tol(0.5) && s.label.bottom <= l.bottom + tol(0.5) && Math.abs((s.label.top + s.label.bottom) / 2 - (l.top + l.bottom) / 2) <= tol(1);
        check(room(px(s.marginTop)) && inLine(s.line1) && s.label.height >= r.font, `${tag}: the line's cut words are a button inside the line and level with it (${s.line1.height}px, ${s.label.height}px)`, s);
        check(room(s.line2.top - s.line1.bottom) && s.line2.top - s.line1.bottom <= r.font, `${tag}: two such lines are clear of each other and close (${(s.line2.top - s.line1.bottom).toFixed(1)}px)`, s);
        check(s.color === s.quiet, `${tag}: away from the pointer the words are in the quiet ink ${s.quiet} (${s.color})`, s);
        await c.f.hover('#log .switch-line.lg-probe .switch-label');
        const h = await c.f.evaluate(lgRead);
        check(!!h.switch && h.switch.color === h.switch.ink && h.switch.ink !== h.switch.quiet, `${tag}: under the pointer they light to the chat's ink ${h.switch && h.switch.ink} (${h.switch && h.switch.color})`, h.switch);
        await pointerAway(page, c.f, until);
      }
      // LG3. A background command and another call.
      /* Another call's box keeps the gap that claude-box-foot.css leaves before a reply's words; a background
         command's, less. */
      check(room(px(r.bg)) && room(px(r.other)) && px(r.bg) < px(r.other), `${tag}: a background command keeps less room under its box before a reply (${r.bg}) than another call (${r.other})`, r);
      // LG4. The working line.
      check(r.marks.retryAfterUser && room(px(r.marks.retry)) && room(px(r.marks.compacting)) && room(px(r.marks.plain)),
        `${tag}: the working line stands clear of your message and close under it while it retries (${r.marks.retry}), while it compacts (${r.marks.compacting}) and otherwise (${r.marks.plain})`, r.marks);
      // LG5. A failed reply and Try again.
      const e = r.err;
      if (check(!!e, `${tag}: the failed reply is in the log`, r)) {
        check(room(px(e.marginTop)), `${tag}: a failed reply stands clear of your message and close under it (${e.marginTop})`, e);
        const way = px(e.fontSize), chat = px(e.chatSize);
        check(way <= chat && way >= chat * 0.75 && near(e.padSides[0], e.padSides[1]) && e.padSides[0] >= way / 4 && e.padSides[0] <= way,
          `${tag}: Try again no larger than the chat's size (${e.fontSize}), as much room at its left as at its right (${e.padding})`, e);
        /* Copy and Try again level with each other, Copy first and clear of it, both inside the reply's box, each 1.4 to
           2.6 times Try again's size high. */
        check(!!e.copy && Math.abs(e.copyMid - e.wayMid) <= tol(1) && e.copy.right <= e.way.left + tol(0.5) && e.copy.left >= e.box.left - tol(0.5) && e.way.right <= e.box.right + tol(0.5)
          && e.height >= way * 1.4 && e.height <= way * 2.6 && e.copy.height >= way * 1.4 && e.copy.height <= way * 2.6,
          `${tag}: Copy and Try again on one line, Copy first and clear of Try again, inside the reply`, e);
        if (tag === 'light') check(e.bg === e.secondary && e.bg === 'rgb(234, 234, 234)', `light: Try again is on the secondary button's ground rgb(234, 234, 234) (${e.bg}, the theme's ${e.secondary})`, e);
        else check(e.bg === 'rgba(0, 0, 0, 0)', `dark: Try again has no ground of its own (${e.bg})`, e);
      }
      // LG6. A finished compaction's line.
      check(room(px(r.cmp)), `${tag}: a finished compaction's line stands clear of your message and close under it (${r.cmp})`, r);
      // LG7. A hook's block.
      const k = r.hook;
      if (check(!!k, `${tag}: the hook's block is in the log`, r)) {
        check(near(px(k.padTop), px(k.padBottom)) && px(k.padTop) >= r.font / 6 && px(k.padTop) <= r.font * 1.5 && Math.abs(k.signMid - k.titleMid) <= tol(1),
          `${tag}: the block has as much room over its title as under its lines, the warning sign level with the title's line (${k.padTop}, ${k.padBottom}; ${k.signMid}, ${k.titleMid})`, k);
        check(room(k.underUser) && near(k.titleIn, k.sourceIn) && k.signIn + k.signWidth <= k.titleIn + tol(0.5) && k.signWidth >= r.font * 0.8 && k.signWidth <= r.font * 1.6,
          `${tag}: the block stands clear of your message and close under it, its title and the hook's name at one left edge, the sign before the title and clear of it (${[k.underUser, k.titleIn, k.sourceIn, k.signIn, k.signWidth].join(', ')})`, k);
      }
      // LG8. The worktree bar.
      const b = r.bar;
      if (check(!!b, `${tag}: the worktree bar shows`, r)) {
        const inL = b.box.left - b.parent.left, inR = b.parent.right - b.box.right;
        const barMid = (b.box.top + b.box.bottom) / 2, openMid = (b.open.top + b.open.bottom) / 2;
        check(inL > 0 && near(inL, inR) && parseFloat(b.radius) > 0 && parseFloat(b.radius) < b.box.height / 2 && hair(b.edge)
          && b.open.top >= b.box.top && b.open.bottom <= b.box.bottom && Math.abs(openMid - barMid) <= tol(1),
          `${tag}: the worktree bar is a card as far in from each side, with a hairline edge and rounded corners, Open inside it and level with its middle (${inL}, ${inR}, ${b.box.height}, ${b.radius}, ${b.edge})`, b);
        const size = r.font;
        check(b.open.height >= size * 1.4 && b.open.height <= size * 2.6 && px(b.openWeight) === 500 && hair(b.openEdge) && !!b.mono && b.nameFont.includes(b.mono.split(',')[0].replace(/["']/g, '').trim()),
          `${tag}: Open is a bordered button at weight 500 (${b.open.height}px, ${b.openWeight}); the tree's name in code type (${b.nameFont})`, b);
        check(b.bgColor === b.page && b.ink === b.wantInk,
          `${tag}: the card is on the page's own ground (${b.bgColor}), its words 75% quiet ink and 25% strong ink (${b.ink})`, b);
        const g = b.sign;
        const sides = b.openPad.split(' ').map(parseFloat);
        /* Open's room after it within 2px of the sign's before it. */
        check(parseFloat(b.openRadius) > 0 && parseFloat(b.openRadius) < b.open.height / 2 && near(sides[0], sides[1]) && b.openBg === b.fill && b.openInk === b.read
          && b.openRight > 0 && !!g && Math.abs(b.openRight - g.inBar) <= tol(2),
          `${tag}: Open has rounded corners, as much room at each side, the controls' faint fill and the reading ink, as far in from the card's right edge as the sign is from its left (${b.openRadius}, ${b.openPad}, ${b.openBg}, ${b.openRight})`, b);
        check(!!g && near(g.box.width, g.box.height) && g.box.width >= size * 0.9 && g.box.width <= size * 1.6 && g.inBar > 0 && g.words >= g.inBar + g.box.width && Math.abs(g.mid - g.wordsMid) <= tol(1),
          `${tag}: the card's branch sign is square, inside the card, level with its words, which start after it and clear of it (${g && [g.box.width, g.box.height, g.inBar, g.words, g.mid, g.wordsMid].join(', ')})`, g);
        check(!!g && g.color === g.quiet && g.fill === g.quiet && g.opacity === '1' && /^url\("data:image\/svg\+xml,/.test(g.mask) && /GitBranch|4\.25/.test(decodeURIComponent(g.mask)) && (g.glyph === 'none' || g.glyph === 'normal'),
          `${tag}: the sign is the panel's branch drawing in the quiet ink, not the codicon glyph (${g && [g.color, g.fill, g.glyph].join(', ')})`, g);
      }
      const look = { features: ['claude-log-gaps'], part: common.EDITOR,
        expect: `A Claude Code chat tab in ${name}: at the top, under the page's header, a rounded card with an edge reading "In worktree feature-tree" after a grey branch sign of three small rings joined by a line, and a bordered Open button at its right, as far in from both sides of the page. `
          + (tag === 'dark'
            ? 'In the log, scrolled so that your message "before the switch" is at its top, under the message pinned there: under it two wavy lines "Switched to Sonnet 5.5 …" one right under the other; your message "before the calls", a call box saying Started in the background with little room under it, a second call box; your message "before the error", a red "API Error: Connection refused" with a small Try again button; the rows after these can be below the view. '
            : 'In the log, at its end: your message "before the error", a red "API Error: Connection refused" with a small Try again button on a light grey ground; your message "before the compaction", a wavy line "Compacted · manual"; your message "before the hook", a warning sign on the same line as "A hook blocked the prompt:" with "not allowed here" under it; last, your message "right over the working line"; the rows before these are above the view, your earlier message pinned at the top of the log. ')
          + 'No row overlaps another, no box runs past the page\'s edge.' };
      /* The rows put in are taller than the page: the dark picture from the first of them, the light one at the log's end. */
      if (tag === 'dark') {
        await c.f.evaluate((words) => { const m = [...document.querySelectorAll('#log .msg.user')].find((x) => x.textContent.includes(words)); if (m) m.scrollIntoView({ block: 'start' }); }, 'before the switch').catch(() => {});
        await new Promise((r) => setTimeout(r, 300));
      } else await LP.logAt(c.f, 'end');
      if (tag === 'dark') await shot('claude-log-gaps-01-dark', look);
      else await shot('claude-log-gaps-02-light', look);
      await c.f.evaluate(lgClear);
    }
  } finally {
    await c.f.evaluate(lgClear).catch(() => {});
    await pointerAway(page, c.f, until).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }

  // LG11. A conversation reopened from its transcript: the words of a refused /compact are a reply, as they were while
  // it ran and as the panel draws them again; /cost's output is a grey line.
  const o = await common.open(t, 'log-gaps-replay');
  if (o) {
    try {
      const inTabs = `vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)`;
      const uri = await call(`const x = ${inTabs}[0]; return x ? x.input.uri.toString() : "";`, o.id);
      await call(`await vscode.window.tabGroups.close(${inTabs}); return true;`, o.id);
      const shut = await until(async () => ((await call(`return ${inTabs}.length;`, o.id)) === 0 ? true : null), 15000, 300);
      check(!!uri && !!shut, 'the stand-in conversation\'s tab closes', { uri, shut });
      const where = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
        return { home: require("os").homedir(), project: require(require("path").join(e.extensionPath, "src", "engines", "claude", "sessions.js")).projectName(arg) };`, t.folder);
      const dir = path.join(where.home, '.claude', 'projects', where.project);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${o.id}.jsonl`), replayLines(o.id, t.folder).join('\n') + '\n');
      await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false }); return true;', uri);
      const f = await o.again();
      const read = () => (f ? f.evaluate(lgReplayed, [REFUSED, REPLAY_COST]).catch(() => null) : null);
      const got = await until(async () => { const x = await read(); return x && x.refused && x.cost ? x : null; }, 30000, 300) || await read();
      check(!!got && !!got.refused && got.refused.reply && !got.refused.line && !!got.cost && got.cost.line && !got.cost.reply,
        `opened again from its transcript, "${REFUSED}" is a reply and /cost's output "${REPLAY_COST}" a grey line`, got);
    } finally {
      await o.close();
    }
  }
}

module.exports = { run, lgBuild, lgRead, lgClear };
