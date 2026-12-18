// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Rows of a Claude Code page's log, placed as in the Claude Code panel's new look (chat/media/claude-log-gaps.css), for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js). First an Edit is declined with
 * words typed in its card (the turn stand-in-turns/claude-stopped-request.js): the words show under the call in a box
 * of your message's fill, 1px edge, 12px corners, in the strong ink at the chat's size, "You:" before them for a screen
 * reader only, and not in its OUT box. Then, after a first reply, an Artifact call
 * (stand-in-turns/claude-log-gaps-artifact.js) reads "Created: Open artifact ↗" in its body over its output, the link
 * in code type, not in the row's head. A /compact the program refuses (stand-in-turns/claude-log-gaps-compact.js) says
 * "Not enough messages to compact." as a reply, its time row first and a copy button, not as a grey line; and /copy
 * leaves "Copied to clipboard (5 characters, 1 line)" as a grey line in the log, a dash before it and no time, nothing
 * over the message box. Then, in Dark 2026 and Light 2026, the test adds rows to the log, built as the page builds
 * them, after a message of yours, and read:
 *   the switched-model line 2px further under the row above, its words cut short; it is a button 26px high in a 34px
 *   line,
 *                            lit to the chat's ink under the pointer; two such lines 4px apart
 *   a background command     5px under its open box before a reply (20px for any other call)
 *   the working line         12.75px under your message while it retries, 11px while it compacts
 *   a failed reply           9.5px under your message; Try again at 12/13 of the chat's size, no room over and under its
 *                            words, on the secondary button's ground in Light 2026, rgb(234, 234, 234)
 *   a finished compaction    6.5px under your message
 *   a hook's block           14.5px under your message, 5px padding over its title and under its last line, its lines
 *                            20px in, the warning sign 15px wide, 1px out to the left, centred on the title's line
 *   the worktree bar         a card 16px in from each side, 36px high, 1px edge, 12px corners on the page's ground,
 *                            Open a button 24px high with 6px corners on the controls' faint fill
 *                            at weight 500, the tree's name in code type
 *                            its sign the panel's branch drawing, 16px square in the quiet ink, 12px in, its words 36px in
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
  return {
    theme,
    switch: lines.length === 2 ? { line1: box(lines[0]), line2: box(lines[1]), label: box(label), marginTop: cs(lines[0]).marginTop,
      color: cs(label).color, quiet: probe('color', 'var(--at-ink-quiet)'), ink: probe('color', 'var(--at-fg)') } : null,
    bg: cs(q('#log .lg-bg')) && cs(q('#log .lg-bg')).paddingBottom, other: cs(q('#log .lg-other')) && cs(q('#log .lg-other')).paddingBottom,
    marks,
    err: err ? { marginTop: cs(err).marginTop, fontSize: cs(way).fontSize, wantSize: probe('font-size', 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)'),
      padding: cs(way).padding, bg: cs(way).backgroundColor, secondary: probe('background-color', 'var(--vscode-button-secondaryBackground)'), height: box(way).height,
      wayIn: box(way).left - box(err).left, copyIn: err.querySelector('.error-copy') ? box(err.querySelector('.error-copy')).left - box(err).left : null,
      copyW: err.querySelector('.error-copy') ? box(err.querySelector('.error-copy')).width : null } : null,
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
    edge: s.borderTopWidth, padding: s.padding, fontSize: s.fontSize, color: s.color, fontFamily: s.fontFamily, mono: getComputedStyle(row.querySelector('.tool-in pre') || box).fontFamily,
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
    left: text.getBoundingClientRect().left - document.getElementById('log').getBoundingClientRect().left, timeShown: !!timeRow && timeRow.getClientRects().length > 0, timeUnder: !!timeRow && text !== r && !!(text.compareDocumentPosition(timeRow) & Node.DOCUMENT_POSITION_FOLLOWING),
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
          check(r.bg === r.want.bg && r.radius === '12px' && hair(r.edge) && r.padding === '7px 11px' && r.fontSize === r.want.fontSize && r.color === r.want.color && r.fontFamily !== r.mono,
            `the box is your message's fill ${r.want.bg} (${r.bg}), 1px edge, 12px corners, 7px 11px in, the strong ink ${r.want.color} (${r.color}) at the chat's size, not the command's type`, r);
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
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5;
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
    check(!!look && !look.error && !look.timeShown && look.color === look.quiet && Math.abs(look.fontSize - look.size * 12 / 13) <= 0.5 && Math.abs(look.wordsIn - 20) <= 0.5,
      'the /copy line has no time, its words in the quiet ink at 12/13 of the chat\'s size, 20px in, as the panel\'s own notes', look);
    check(!!look && look.dash && look.dash.content === '""' && Math.abs(look.dash.left - 3) <= 0.5 && Math.abs(look.dash.width - 7) <= 0.5 && hair(look.dash.border) && / solid$/.test(look.dash.border),
      'and a 7px dash before them in the column of the dots', look && look.dash);
    const copied = await call('return vscode.env.clipboard.readText();');
    check(copied === 'READY', `the clipboard holds the reply (${JSON.stringify(copied)})`, copied);

    // LG10. A /compact the program refuses is a reply, not a grey line.
    await c.send('[turn:claude-log-gaps-compact] Compact now.');
    check(!!(await c.ended(REFUSED)), 'the stand-in refuses the compaction', await c.state().catch(() => null));
    const no = await until(async () => { const x = await c.f.evaluate(lgReply, REFUSED).catch(() => null); return x && x.reply ? x : null; }, 15000, 200) || await c.f.evaluate(lgReply, REFUSED).catch(() => null);
    check(!!no && no.reply && !no.line && no.color !== no.quiet && no.timeShown && no.timeUnder && no.copy,
      `"${REFUSED}" is a reply with its time row under its words, as every reply's, and a copy button, in the reply's ink (${no && no.color}), not a grey line`, no);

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
      // LG2. The switched-model line.
      const s = r.switch;
      if (check(!!s, `${tag}: the two switched-model lines are in the log`, r)) {
        check(s.marginTop === '2px' && near(s.line1.height, 34) && near(s.label.height, 26), `${tag}: the line stands 2px further down, 34px high, its cut words a button 26px high (${s.line1.height}px, ${s.label.height}px)`, s);
        check(near(s.line2.top - s.line1.bottom, 4), `${tag}: two such lines are 4px apart (${(s.line2.top - s.line1.bottom).toFixed(1)}px)`, s);
        check(s.color === s.quiet, `${tag}: away from the pointer the words are in the quiet ink ${s.quiet} (${s.color})`, s);
        await c.f.hover('#log .switch-line.lg-probe .switch-label');
        const h = await c.f.evaluate(lgRead);
        check(!!h.switch && h.switch.color === h.switch.ink && h.switch.ink !== h.switch.quiet, `${tag}: under the pointer they light to the chat's ink ${h.switch && h.switch.ink} (${h.switch && h.switch.color})`, h.switch);
        await pointerAway(page, c.f, until);
      }
      // LG3. A background command and another call.
      /* Another call's box keeps the 14.5px gap that claude-box-foot.css leaves before a reply's words. */
      check(r.bg === '5px' && r.other === '14.5px', `${tag}: a background command keeps 5px under its box before a reply (${r.bg}), another call 14.5px (${r.other})`, r);
      // LG4. The working line.
      check(r.marks.retryAfterUser && r.marks.retry === '12.75px' && r.marks.compacting === '11px' && r.marks.plain === '4px',
        `${tag}: the working line stands 12.75px under your message while it retries (${r.marks.retry}), 11px while it compacts (${r.marks.compacting}), 4px otherwise (${r.marks.plain})`, r.marks);
      // LG5. A failed reply and Try again.
      const e = r.err;
      if (check(!!e, `${tag}: the failed reply is in the log`, r)) {
        check(e.marginTop === '9.5px', `${tag}: a failed reply stands 9.5px under your message (${e.marginTop})`, e);
        check(e.fontSize === e.wantSize && e.padding === '0px 8px', `${tag}: Try again is ${e.wantSize} (${e.fontSize}) with no room over and under its words (${e.padding})`, e);
        check(near(e.height, 24) && near(e.copyIn, 15) && near(e.copyW, 24) && near(e.wayIn, 43),
          `${tag}: Copy and Try again placed as in the panel: Copy 24px wide, 15px in from the log's edge; Try again 24px high, 43px in (${[e.copyIn, e.copyW, e.height, e.wayIn].join(', ')})`, e);
        if (tag === 'light') check(e.bg === e.secondary && e.bg === 'rgb(234, 234, 234)', `light: Try again is on the secondary button's ground rgb(234, 234, 234) (${e.bg}, the theme's ${e.secondary})`, e);
        else check(e.bg === 'rgba(0, 0, 0, 0)', `dark: Try again has no ground of its own (${e.bg})`, e);
      }
      // LG6. A finished compaction's line.
      check(r.cmp === '6.5px', `${tag}: a finished compaction's line stands 6.5px under your message (${r.cmp})`, r);
      // LG7. A hook's block.
      const k = r.hook;
      if (check(!!k, `${tag}: the hook's block is in the log`, r)) {
        check(k.padTop === '5px' && near(k.signMid, k.titleMid), `${tag}: the block has 5px over its title, the warning sign centred on the title's line (${k.signMid}, ${k.titleMid})`, k);
        check(k.padBottom === '5px' && near(k.underUser, 14.5) && near(k.titleIn, 20) && near(k.sourceIn, 20) && near(k.signIn, -1) && near(k.signWidth, 15),
          `${tag}: the block stands 14.5px under your message with 5px under its lines, its title and the hook's name 20px in, the sign 15px wide and 1px out to the left, as in the panel (${[k.underUser, k.padBottom, k.titleIn, k.sourceIn, k.signIn, k.signWidth].join(', ')})`, k);
      }
      // LG8. The worktree bar.
      const b = r.bar;
      if (check(!!b, `${tag}: the worktree bar shows`, r)) {
        check(near(b.box.left - b.parent.left, 16) && near(b.parent.right - b.box.right, 16) && near(b.box.height, 34 + 2 * parseFloat(b.edge)) && b.radius === '12px' && hair(b.edge),
          `${tag}: the worktree bar is a card 16px in from each side, 36px high, 1px edge, 12px corners (${b.box.left - b.parent.left}, ${b.parent.right - b.box.right}, ${b.box.height}, ${b.radius}, ${b.edge})`, b);
        check(near(b.open.height, 24) && px(b.openWeight) === 500 && hair(b.openEdge) && !!b.mono && b.nameFont.includes(b.mono.split(',')[0].replace(/["']/g, '').trim()),
          `${tag}: Open is a bordered button 24px high at weight 500 (${b.open.height}px, ${b.openWeight}); the tree's name in code type (${b.nameFont})`, b);
        check(b.bgColor === b.page && b.ink === b.wantInk,
          `${tag}: the card is on the page's own ground (${b.bgColor}), its words 75% quiet ink and 25% strong ink (${b.ink})`, b);
        check(b.openRadius === '6px' && b.openPad === '8px 8px' && b.openBg === b.fill && b.openInk === b.read && near(b.openRight, 11),
          `${tag}: Open has 6px corners, 8px at its sides, the controls' faint fill and the reading ink, its right edge 11px in from the card's, as the panel's (${b.openRadius}, ${b.openPad}, ${b.openBg}, ${b.openRight})`, b);
        const g = b.sign;
        check(!!g && near(g.box.width, 16) && near(g.box.height, 16) && near(g.inBar, 12) && near(g.words, 36) && near(g.mid, g.wordsMid),
          `${tag}: the card's branch sign is 16px square, 12px in from the card's edge, centred on its words, which start 36px in, as the panel's (${g && [g.box.width, g.box.height, g.inBar, g.words, g.mid, g.wordsMid].join(', ')})`, g);
        check(!!g && g.color === g.quiet && g.fill === g.quiet && g.opacity === '1' && /^url\("data:image\/svg\+xml,/.test(g.mask) && /GitBranch|4\.25/.test(decodeURIComponent(g.mask)) && (g.glyph === 'none' || g.glyph === 'normal'),
          `${tag}: the sign is the panel's branch drawing in the quiet ink, not the codicon glyph (${g && [g.color, g.fill, g.glyph].join(', ')})`, g);
      }
      const look = { features: ['claude-log-gaps'], part: common.EDITOR,
        expect: `A Claude Code chat tab in ${name}: at the top, under the page's header, a rounded card with an edge reading "In worktree feature-tree" after a grey branch sign of three small rings joined by a line, and a bordered Open button at its right, 16px in from both sides of the page. In the log, after READY and two grey lines "Copied to clipboard (5 characters, 1 line)", each with a short dash before it and no time: your message, two wavy lines "Switched to Sonnet 5.5 …" one right under the other; your message, a call box saying Started in the background with little room under it, a second call box; your message, a red "API Error: Connection refused" with a small Try again button${tag === 'light' ? ' on a light grey ground' : ''}; your message, a wavy line "Compacted · manual"; your message, a warning sign on the same line as "A hook blocked the prompt:" with "not allowed here" under it. No row overlaps another, no box runs past the page's edge.` };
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
