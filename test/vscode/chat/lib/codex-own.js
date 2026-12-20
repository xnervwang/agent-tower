// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation shows that other agents' do not, for test/vscode/chat/run.js after its other steps: the
 * view model's items for a made-up Codex turn (chat/src/ui/view-model.js), posted to the page of a new Codex
 * conversation the way the extension posts them. The conversation is a Codex one whose program is the stand-in
 * app-server (lib/cx-timeline-rows.js codexPage, with Codex's settings methods of test/fake-codex/settings.js), so that
 * its page is a Codex page, drawn as Codex's own page is.
 * Codex's own rows (a warning; a whole turn's change card; the image it looked at; a command automatic review let run,
 * with no row of the review's own), its proposed plan as the row "Codex's plan <title>" whose title opens the plan's
 * tab, a review as a line across the log, the warning the turn's hooks gave above the message box with the turn's Hook
 * stats, the folded hook feedback, whose Hook feedback link opens the Codex settings at the layer of the hook that gave
 * it, and a message a UserPromptSubmit hook blocked with the hook's warning line; then an Agent Tower notice, the
 * wake-up badge, a plan update's explanation, and a permission request with Codex's
 * answers in its order, which a number key answers. Last, the row of a reply Codex holds back for a safety check, in
 * a turn still running: its Dismiss opens a menu drawn whole in the page's body by Dismiss, not in the row the log
 * clips, which stays open and whole with the pointer away, keeps by Dismiss as the log scrolls, and is put away by Esc
 * on one of its options (the focus back on Dismiss), by a click elsewhere on the page and by the focus moving to the
 * message box.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const { REFRONT_MS } = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'host', 'plan-preview.js'));
const { codexPage, dropStandIn, pngOf } = require('./cx-timeline-rows');
const PA = require('./pointer-away');
const ICONS = require('./cx-icons');

const WAKEUP = '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything waiting for one.]\n';
const DIFF = ['diff --git a/note.txt b/note.txt', '--- a/note.txt', '+++ b/note.txt', '@@ -1 +1,2 @@', ' a', '+b',
  'diff --git a/src/x.js b/src/x.js', '--- a/src/x.js', '+++ b/src/x.js', '@@ -3 +3 @@', '-old();', '+fresh();'].join('\n');
/* The files of the turn's diff, as the engine names them with the diff (src/engines/codex/mapper.js). */
const DIFF_FILES = [{ path: 'note.txt', kind: 'update', added: 1, removed: 0 }, { path: 'src/x.js', kind: 'update', added: 1, removed: 1 }];
const PLAN = '# Fix x.js\n\n1. Fix `x.js`\n2. Run the tests';
/* Why a UserPromptSubmit hook blocked a message. */
const BLOCKED_REASON = 'The prompt names a secret.';
/* The text of the hook feedback that a second turn continues from. */
const HOOK_FEEDBACK = 'Stop hook: the lint still fails.\nRun npm run lint and fix it.';
/* The hook runs reported as the first turn ends: one that blocked a command, and the user's Stop hook, which warned as
   the turn ended and gave the feedback the next turn continues from. */
const HOOK_RUNS = [
  { id: 'h1', eventName: 'preToolUse', source: 'project', status: 'blocked', statusMessage: 'Checking the command', entries: [{ kind: 'feedback', text: 'rm -rf is not allowed here' }], durationMs: 12 },
  { id: 'h2', eventName: 'stop', source: 'user', status: 'completed', statusMessage: null,
    entries: [{ kind: 'warning', text: 'The tests were not run before the turn ended.' }, { kind: 'feedback', text: HOOK_FEEDBACK }], durationMs: 30 },
];
const CHOICES = [
  { id: 'accept', label: 'Yes' },
  { id: 'acceptForSession', label: 'Yes, and allow this for the rest of the conversation' },
  { id: 'acceptWithExecpolicyAmendment', label: "Yes, and don't ask again for commands that start with git push", description: 'Codex adds this rule to its own settings' },
  { id: 'decline', label: 'No, and let Codex carry on' },
  { id: 'cancel', label: 'No, and stop the turn' },
];

/* The view of a Codex conversation with two turns, the second waiting on a permission request; with `first`, only
   the first turn, whose rows the open request would otherwise cover. `image` is the file the first turn looks at. */
function viewOf(now, first = false, image = '/w/shot.png') {
  const at = (s) => now - 120000 + s * 1000;
  const events = [
    { type: 'userMessage', text: 'Fix the failing test and review the change.', at: at(1) },
    { type: 'turnStart', turnId: 'cx1', at: at(1) },
    { type: 'other', kind: 'warning', title: 'The Interrupt hook timeout was cut to 3 seconds', id: 'warning:0', status: 'done', at: at(2) },
    { type: 'toolCall', id: 'cxu1', name: 'todowrite', input: { todos: [{ content: 'Read the test', status: 'completed' }, { content: 'Fix x.js', status: 'in_progress' }] }, at: at(3) },
    { type: 'toolResult', id: 'cxu1', content: 'Starting with the failing assertion in x.js.', isError: false, at: at(3) },
    { type: 'other', kind: 'hook/completed', title: 'Pre tool use hook blocked: rm -rf is not allowed here', id: 'hook:h1', status: 'failed', text: 'stop: rm -rf is not allowed here', at: at(4) },
    { type: 'toolCall', id: 'cxv1', name: 'read', input: { path: image }, at: at(4) },
    { type: 'toolResult', id: 'cxv1', content: '', isError: false, at: at(4) },
    { type: 'other', kind: 'plan', title: 'Proposed plan', id: 'plan:p1', status: 'done', text: PLAN, at: at(5) },
    { type: 'other', kind: 'enteredReviewMode', title: 'Code review: current changes', id: 'review:v1', status: 'running', at: at(6) },
    { type: 'other', kind: 'exitedReviewMode', title: 'Code review: current changes', id: 'review:v1', status: 'done', at: at(8) },
    /* A command automatic review let run: Codex gives it with its shell, and the review's verdict. */
    { type: 'toolCall', id: 'cxt1', name: 'shell', input: { command: "/bin/bash -lc 'npm test'", commandActions: [{ type: 'unknown', command: "/bin/bash -lc 'npm test'" }] }, at: at(8) },
    { type: 'other', kind: 'item/autoApprovalReview/completed', id: 'autoReview:rv1', title: 'Auto-review approved', text: 'npm test\nLow risk: it runs the tests.', status: 'done', at: at(8),
      detail: { action: { type: 'command', command: "/bin/bash -lc 'npm test'" }, review: { status: 'approved' }, targetItemId: 'cxt1' } },
    { type: 'toolResult', id: 'cxt1', content: '1 passing', isError: false, at: at(9) },
    { type: 'text', delta: 'I fixed `x.js`; the test passes now.', at: at(9) },
    { type: 'other', kind: 'turn/diff/updated', title: 'Changed 2 files (+2 -1)', id: 'diff:cx1', status: 'done', text: DIFF, detail: { files: DIFF_FILES }, at: at(10) },
    { type: 'turnEnd', turnId: 'cx1', reason: 'endTurn', at: at(11), hookRuns: HOOK_RUNS },
  ];
  /* Before them, a message a UserPromptSubmit hook blocked, which Codex keeps no item of: the page shows it as sent, and
     the engine's row for the hook's run (src/engines/codex/native.js). */
  const blocked = [
    { type: 'userMessage', text: 'Print the deploy key.', at: at(-10) },
    { type: 'turnStart', turnId: 'cx0', at: at(-10) },
    { type: 'other', kind: 'promptBlocked', title: `A UserPromptSubmit hook blocked this message: ${BLOCKED_REASON}`, id: 'hook:hb', status: 'failed',
      detail: { reason: BLOCKED_REASON, sourcePath: '/w/.codex/hooks.json' }, at: at(-10) },
    { type: 'turnEnd', turnId: 'cx0', reason: 'endTurn', at: at(-9) },
  ];
  const second = [
    { type: 'userMessage', text: HOOK_FEEDBACK, synthetic: true, hook: true, at: at(20) },
    { type: 'userMessage', text: 'Agent Tower notice, not a message from the user:\nThe command `make serve` this conversation left running has ended.', synthetic: true, at: at(20) },
    { type: 'userMessage', text: `${WAKEUP}Check the build again.`, at: at(20) },
    { type: 'turnStart', turnId: 'cx2', at: at(20) },
    { type: 'toolCall', id: 'cxc9', name: 'shell', input: { command: 'git push origin dev' }, at: at(21) },
    { type: 'permission', requestId: 'cx-perm-1', toolId: 'cxc9', request: { kind: 'command', tool: 'shell', summary: 'git push origin dev', command: 'git push origin dev', cwd: '/w/repo', choices: CHOICES } },
  ];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduceAll(first ? [...blocked, ...events] : [...blocked, ...events, ...second], s, now);
  return vm.toView(s);
}

/* What the page drew, read from its log: the rows shown, not those the page leaves out. */
function readPage() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getBoundingClientRect().height > 0;
  const rows = [...document.querySelectorAll('#log .tool.other')].filter(shown).map((r) => ({
    name: text(r.querySelector('.tool-name')), summary: text(r.querySelector('.tool-summary')), open: r.classList.contains('open'),
    warn: r.classList.contains('other-warn'), state: (r.className.match(/\bstate-(\w+)/) || [])[1] || '' }));
  const plans = [...document.querySelectorAll('#log .plan-row')].filter(shown).map((p) => ({ name: text(p.querySelector('.tool-name')), link: text(p.querySelector('.plan-link')) }));
  const cards = document.querySelectorAll('#log .plan-card').length;
  const reviews = [...document.querySelectorAll('#log .review-start')].filter(shown).map((r) => ({ label: text(r.querySelector('.compaction-label')), status: (r.className.match(/\bstatus-(\w+)/) || [])[1] || '' }));
  const changes = [...document.querySelectorAll('#log .changes-card')].filter(shown).map((c) => ({ title: text(c.querySelector('.changes-title')), counts: text(c.querySelector('.changes-counts')),
    files: [...c.querySelectorAll('.changes-files .changes-file')].map((f) => text(f)) }));
  const calls = [...document.querySelectorAll('#log .tool.tl:not(.other)')].filter(shown).map((r) => ({ name: text(r.querySelector('.tool-name')), summary: text(r.querySelector('.tool-summary')),
    photo: !!r.querySelector('.tool-head > .cx-photos svg') }));
  /* Each aside's folded line: a hook's feedback's label; Agent Tower's notice, which every page draws as Agent Tower's
     card (chat.js towerCard), its name and its line of what happened, and whether it is folded with that line shown. */
  const asides = [...document.querySelectorAll('#log details.aside')].map((d) => {
    const s = d.querySelector(':scope > summary');
    if (!d.classList.contains('tower-notice')) return { label: text(s && s.querySelector('.label')) };
    const words = s && s.querySelector('.tn-words');
    return { name: text(s && s.querySelector('.tn-name')), words: text(words), folded: !d.open, lineShown: shown(words) };
  });
  const wake = text(document.querySelector('#log .wake-badge'));
  const note = text(document.querySelector('#log .todo-note'));
  const req = [...document.querySelectorAll('.permission:not(.settled)')].filter(shown).pop();
  const answers = req ? [...req.querySelectorAll('.perm-actions button[data-decision]')].map((b) => ({ key: b.dataset.key, id: b.dataset.decision, label: text(b), off: b.disabled })) : [];
  const banner = document.querySelector('.hook-banner');
  const hookWarning = banner && !banner.hidden ? text(banner.querySelector('.hook-text')) : '';
  const hint = req && req.querySelector('.prompt-hint');
  const blocked = [...document.querySelectorAll('#log .prompt-blocked')].filter(shown).map((b) => text(b));
  return { rows, plans, cards, reviews, changes, calls, asides, wake, note, answers, hookWarning, blocked, seen: (document.getElementById('log').innerText || ''),
    title: text(req && req.querySelector('.perm-label')), hint: shown(hint) ? text(hint) : '', where: text(req && req.querySelector('.perm-path')) };
}

/* The view of a Codex conversation of twelve short turns and a thirteenth still running, whose reply Codex holds back
   for a safety check: the log scrolls, and the held reply's row is at its end. */
function heldView(now) {
  const at = (s) => now - 60000 + s * 1000;
  const events = [];
  for (let i = 0; i < 12; i++) {
    events.push({ type: 'userMessage', text: `Earlier message ${i + 1}.`, at: at(i) }, { type: 'turnStart', turnId: `ch${i}`, at: at(i) },
      { type: 'text', delta: `Answer ${i + 1}.`, at: at(i) }, { type: 'turnEnd', turnId: `ch${i}`, reason: 'endTurn', at: at(i) });
  }
  events.push({ type: 'userMessage', text: 'Check the build again.', at: at(20) }, { type: 'turnStart', turnId: 'chx', at: at(20) },
    { type: 'other', kind: 'model/safetyBuffering/updated', title: 'Giving this request a little extra thought', id: 'buffering:chx', status: 'running', at: at(21),
      detail: { model: 'gpt-test', reasons: [], useCases: [] } });
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* The held reply's row and its Dismiss menu as drawn: where Dismiss and the menu are, whether the menu is in the row or
   in the page's body, whether each of its corners, 3px in, is the menu's own at that point (so nothing cuts or covers
   it), its title, and where the focus is. */
function heldLook() {
  const row = [...document.querySelectorAll('#log .cx-nudge.cx-buffering')].find((r) => !r.hidden);
  const btn = row && row.querySelector('button.cx-menu-btn');
  const menu = [...document.querySelectorAll('.cx-pop-menu')].find((m) => !m.hidden);
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  const m = box(menu);
  const own = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && !!menu && menu.contains(e); };
  const label = menu && menu.querySelector('.model-group-label');
  const at = document.activeElement;
  return { row: !!row, open: !!menu, inRow: !!menu && !!row && row.contains(menu), inBody: !!menu && menu.parentElement === document.body,
    btn: box(btn), menu: m, view: { w: window.innerWidth, h: window.innerHeight },
    corners: m ? [own(m.x + 3, m.y + 3), own(m.x + m.w - 3, m.y + 3), own(m.x + 3, m.y + m.h - 3), own(m.x + m.w - 3, m.y + m.h - 3)] : [],
    title: label ? label.textContent.trim() : '', focus: !at ? '' : at === btn ? 'dismiss' : at.id || at.className || at.tagName };
}

/* How a hook's feedback is drawn (chat/media/codex-timeline.css). */
function hookLook() {
  const row = [...document.querySelectorAll('#log details.aside.cx-hook')].find((d) => !d.classList.contains('cx-notice'));
  if (!row) return null;
  const box = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  const fold = row.querySelector('.cx-fold-line');
  const link = row.querySelector('.cx-hook-link');
  const svg = row.querySelector('.cx-hook-anchor svg');
  const copy = row.querySelector('.cx-hook-copy');
  const time = row.querySelector('.cx-hook-time');
  const word = link && link.lastElementChild;
  const fs = fold ? getComputedStyle(fold) : {};
  const ls = link ? getComputedStyle(link) : {};
  return {
    dot: getComputedStyle(row, '::before').display, rail: getComputedStyle(row, '::after').display,
    row: box(row), fold: box(fold), foldWhite: fs.whiteSpace, foldOverflow: fs.textOverflow, color: fs.color,
    time: time ? { text: time.textContent, hidden: time.hidden, display: getComputedStyle(time).display, font: getComputedStyle(time).fontFamily, box: box(time) } : null,
    link: box(link), linkPad: ls.padding, linkRadius: ls.borderRadius, labelColor: ls.color, wordSize: word ? getComputedStyle(word).fontSize : '',
    word: box(word), wordCut: !!word && word.scrollWidth > word.clientWidth + 1, px: 1 / window.devicePixelRatio,
    linkTag: link ? link.tagName : '', linkHref: link ? link.getAttribute('href') : null, underline: ls.textDecorationLine,
    svg: box(svg), svgMark: svg ? svg.outerHTML : '', copy: box(copy), copyLabel: copy ? copy.getAttribute('aria-label') : '', copyVis: copy ? getComputedStyle(copy).visibility : '',
  };
}

/* A click on the page `chat` where its log has nothing of its own, as a user clicks to put the focus in the page:
   down the log's left edge, below the message pinned over the log's top (#pinned, which is not in the log and takes a
   click there). Gives '' once clicked, else why not. */
async function clickLog(chat, ms) {
  const at = await chat.evaluate(() => {
    const log = document.getElementById('log');
    if (!log) return null;
    const r = log.getBoundingClientRect();
    for (let y = 8; y < r.height - 2; y += 8) for (const x of [2, 4, 6]) if (document.elementFromPoint(r.x + x, r.y + y) === log) return { x, y };
    return null;
  }).catch(() => null);
  if (!at) return 'no point of the log with nothing on it';
  return chat.click('#log', { position: at, timeout: ms }).then(() => '', (e) => String((e && e.message) || e).split('\n')[0]);
}

/* Where a turn's change card stands in its turn's column (chat/media/codex-timeline.css .changes-box): `card` the card's
   left and right edges; `column` the left and right edges of the content of the log's row it is in, the reply, whose
   other blocks (its words, a code block) reach both; `clip` the part of the page the card's ancestors, up to and with
   the log, let it be painted in: the inner box of each that cuts what runs past it (overflow other than visible, paint
   containment, or content-visibility other than visible, which a drawn row of the log has); and `hit`, whether the
   point 2px inside the card's right edge, halfway down the part of it in sight, is the card's: past its 1px border,
   since the card's box takes the pointer in its border box snapped to whole pixels, which on a page laid out in
   fractions of a pixel, as on macOS, can end a pixel short of its edge. `drawn` is whether the row is marked drawn
   (chat.js), from when it may be skipped while out of sight. */
function changesEdge() {
  const log = document.getElementById('log');
  const box = log && log.querySelector('.changes-card .changes-box');
  const row = box && [...log.children].find((r) => r.contains(box));
  if (!row) return null;
  const b = box.getBoundingClientRect();
  const rs = getComputedStyle(row);
  const rr = row.getBoundingClientRect();
  const column = { left: rr.left + parseFloat(rs.borderLeftWidth) + parseFloat(rs.paddingLeft), right: rr.right - parseFloat(rs.borderRightWidth) - parseFloat(rs.paddingRight) };
  const clip = { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity, by: [] };
  for (let n = box.parentElement; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    const cv = s.contentVisibility || 'visible';
    if (s.overflowX !== 'visible' || s.overflowY !== 'visible' || /paint|strict|content/.test(s.contain) || cv !== 'visible') {
      const r = n.getBoundingClientRect();
      clip.left = Math.max(clip.left, r.left + n.clientLeft);
      clip.right = Math.min(clip.right, r.left + n.clientLeft + n.clientWidth);
      clip.top = Math.max(clip.top, r.top + n.clientTop);
      clip.bottom = Math.min(clip.bottom, r.top + n.clientTop + n.clientHeight);
      clip.by.push(`${n.id ? `#${n.id}` : n.tagName.toLowerCase()}${n.classList.length ? `.${[...n.classList].join('.')}` : ''} (overflow ${s.overflowX}, contain ${s.contain}, content-visibility ${cv})`);
    }
    if (n === log) break;
  }
  const top = Math.max(b.top, clip.top);
  const bottom = Math.min(b.bottom, clip.bottom);
  const at = document.elementFromPoint(b.right - 2, (top + bottom) / 2);
  return { card: { left: b.left, right: b.right }, column, clip, drawn: row.hasAttribute('data-drawn'), rowCv: rs.contentVisibility || 'visible',
    hit: bottom > top && !!at && at.closest('.changes-box') === box, hitName: at ? `${at.tagName.toLowerCase()}.${[...at.classList].join('.')}` : '' };
}

/* What of a drawn row of the log, one that is skipped while out of sight and so cuts what runs past it, reaches past
   the room the row paints in: its sides and the room it keeps beside them (overflow-clip-margin, codex-timeline.css
   #log > *); an element in sight with a box of its own, not inside one that scrolls; each named once with the pixels
   it reaches past at the left and at the right. */
function pastRows() {
  const log = document.getElementById('log');
  const out = [];
  if (!log) return out;
  for (const row of log.children) {
    const rs = getComputedStyle(row);
    if ((rs.contentVisibility || 'visible') === 'visible') continue;
    const m = /(-?[\d.]+)px/.exec(String(rs.overflowClipMargin || ''));
    const keep = m ? Number(m[1]) : 0;
    const rr = row.getBoundingClientRect();
    const left = rr.left + row.clientLeft - keep;
    const right = rr.left + row.clientLeft + row.clientWidth + keep;
    for (const e of row.querySelectorAll('*')) {
      const r = e.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) continue;
      let inScroll = false;
      for (let n = e.parentElement; n && n !== row; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.overflowX !== 'visible') { inScroll = true; break; }
      }
      if (inScroll) continue;
      const l = left - r.left;
      const g = r.right - right;
      if (l > 0.5 || g > 0.5) out.push(`${e.tagName.toLowerCase()}.${[...e.classList].join('.')} in ${row.tagName.toLowerCase()}.${[...row.classList].join('.')}: ${l > 0.5 ? `${Math.round(l)}px past the left` : ''}${l > 0.5 && g > 0.5 ? ', ' : ''}${g > 0.5 ? `${Math.round(g)}px past the right` : ''}`);
    }
  }
  return [...new Set(out)];
}

/* The waiting request's card on the page (the oldest not answered, as chat.js openPermission). */
const CARD = '.permission:not(.settled)';

/* A click on the waiting request's card in the page `chat`, at a point with nothing of its own to press: down the
   card's left edge, on the card itself or its text, not on a button, a link, a field or a label. Returns '' once
   clicked, else the reason it was not. */
async function clickCard(chat, ms) {
  const at = await chat.evaluate((sel) => {
    const card = document.querySelector(sel);
    if (!card) return null;
    const r = card.getBoundingClientRect();
    const plain = (n) => {
      for (let x = n; x && x !== card; x = x.parentElement) {
        if (x.matches('button, a[href], input, textarea, select, summary, label, [role="button"], [role="link"], [contenteditable], [tabindex]')) return false;
      }
      return n === card || card.contains(n);
    };
    for (let y = 4; y < r.height - 2; y += 4) for (const x of [2, 4, 6]) { const n = document.elementFromPoint(r.x + x, r.y + y); if (n && plain(n)) return { x, y }; }
    return null;
  }, CARD).catch(() => null);
  if (!at) return 'no empty point on the card';
  return chat.click(CARD, { position: at, timeout: ms }).then(() => '', (e) => String((e && e.message) || e).split('\n')[0]);
}

/* Presses `key` with the focus on the waiting request's card in the page `chat`, outside its text fields: a Codex page
   takes the number keys that answer a request only there (chat.js numberInCard), as Codex's own page does. Returns
   true once pressed, false when the card does not get the focus within `ms`. VS Code gives a tab's page the focus in
   two steps, the frame around the page first and the page a moment later, and after a tab in front of it closes, the
   second step sometimes never comes and the key goes to the frame around the page. So the card is clicked where it
   has nothing to press (clickCard), as a user would click to focus it; on Codex's page too, such a click leaves the
   focus on the card. */
async function pressInPage({ page, until }, chat, key, ms = 5000) {
  await clickCard(chat, ms);
  const ready = await until(() => chat.evaluate((sel) => {
    const at = document.activeElement;
    const card = document.querySelector(sel);
    const typing = !!at && (/^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName || '') || at.isContentEditable === true);
    return document.hasFocus() && !!card && !!at && card.contains(at) && !typing ? true : null;
  }, CARD), ms);
  if (!ready) return false;
  await page.keyboard.press(key);
  return true;
}

/*
 * Before a click on the page `chat` that opens a tab in another editor group, gives the page keyboard focus and waits
 * until VS Code has noticed it. VS Code checks every 250 milliseconds whether a webview's page has keyboard focus
 * (trackFocus in its webview's own page), and makes the page's group active when it finds that it does. A page that
 * took the focus by itself just before such a click, as the Hook stats box does when a script opens it, may be
 * noticed only after the new tab has made its own group active, and VS Code then makes the conversation's group active
 * again. So the empty file `file` first opens beside the conversation and takes the focus, until the page has none and
 * VS Code has nothing left to notice; then a click where the page's log has nothing (clickLog) focuses the page, and
 * the conversation's tab `uri` becoming the active group's tab shows that VS Code has noticed. The file's tab then
 * closes, leaving the focus where it is. Returns { found, beside, held, click }: `found` when VS Code saw the page
 * holding the focus, `beside` when the file had it, `held` whether the page holds it at the end, and `click` why the
 * click on the log did not happen ('' once it did).
 */
async function keyboardFound({ call, until }, chat, uri, file) {
  fs.writeFileSync(file, '');
  const arg = { file, uri };
  const FRONT = `const g = vscode.window.tabGroups.activeTabGroup; const i = g && g.activeTab && g.activeTab.input;
    return i instanceof vscode.TabInputText && i.uri.fsPath === vscode.Uri.file(arg.file).fsPath ? 'file' : i instanceof vscode.TabInputCustom && i.uri.toString() === arg.uri ? 'chat' : '';`;
  const front = () => call(FRONT, arg).catch(() => '');
  const held = () => chat.evaluate(() => document.hasFocus()).catch(() => null);
  let beside = false;
  try {
    /* The file takes the focus again if the conversation's group came forward in the meantime. The group is read only
       after the page is seen without the focus, so the reading includes anything VS Code noticed before. */
    for (let i = 0; i < 3 && !beside; i++) {
      await call(`const d = await vscode.workspace.openTextDocument(vscode.Uri.file(arg.file));
        const g = vscode.window.tabGroups.all.find((x) => x.tabs.some((y) => y.input instanceof vscode.TabInputText && y.input.uri.fsPath === vscode.Uri.file(arg.file).fsPath));
        await vscode.window.showTextDocument(d, { viewColumn: g ? g.viewColumn : vscode.ViewColumn.Beside, preserveFocus: false, preview: false });
        return true;`, arg).catch(() => {});
      beside = !!(await until(async () => ((await held()) === false && (await front()) === 'file' ? true : null), 5000));
    }
    if (!beside) return { found: false, beside, held: await held(), click: '' };
    const click = await clickLog(chat, 5000);
    const found = !click && await until(async () => ((await held()) === true && (await front()) === 'chat' ? true : null), 5000);
    return { found: !!found, beside, held: await held(), click };
  } finally {
    await call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath === vscode.Uri.file(arg.file).fsPath);
      if (t.length) await vscode.window.tabGroups.close(t, true); return t.length;`, arg).catch(() => {});
  }
}

/*
 * Records what the active group shows in front each time that changes, from the FRONTS call until FRONTS_STOP, as
 * [{ w, at }]: `w` is 'plan' for a plan tab, 'chat' for the conversation's tab `arg` (its uri) and 'other' for anything
 * else. FRONTS returns the conversation's tab's label, or ''.
 */
const FRONTS = `const g = globalThis.__codexOwnFronts = { seen: [], subs: [] };
  const read = () => { const a = vscode.window.tabGroups.activeTabGroup; const i = a && a.activeTab && a.activeTab.input;
    return i instanceof vscode.TabInputWebview && /planPreview/.test(i.viewType) ? 'plan' : i instanceof vscode.TabInputCustom && i.uri.toString() === arg ? 'chat' : 'other'; };
  const note = () => { const w = read(); const last = g.seen[g.seen.length - 1]; if (!last || last.w !== w) g.seen.push({ w, at: Date.now() }); };
  note();
  g.subs.push(vscode.window.tabGroups.onDidChangeTabGroups(note), vscode.window.tabGroups.onDidChangeTabs(note));
  const t = vscode.window.tabGroups.all.flatMap((x) => x.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.toString() === arg);
  return t ? t.label : '';`;
const FRONTS_READ = 'const g = globalThis.__codexOwnFronts; return g ? g.seen : [];';
const FRONTS_STOP = 'const g = globalThis.__codexOwnFronts; if (g) for (const s of g.subs) s.dispose(); delete globalThis.__codexOwnFronts; return true;';

/*
 * After a click on the plan's title in the page `chat`, does what VS Code does when it notices only after the plan's
 * tab came to the front that the page has keyboard focus (src/host/plan-preview.js REFRONT_MS): it makes the
 * conversation's group active again. Once the plan's tab has taken the focus from the page, a moment after coming to
 * the front, the conversation's tab `label`, in front of its group, is clicked in VS Code's tab bar, which makes that
 * group active at once. Any check VS Code makes on the page in the meantime finds the same state as before the click
 * on the title, so only the click on the tab makes the conversation's group active. Returns { taken, clicked }:
 * `taken` is true once the plan's tab had the focus, `clicked` once the conversation's tab was clicked.
 */
async function groupBack({ page, until }, chat, label) {
  const taken = !!(await until(() => chat.evaluate(() => (document.hasFocus() ? null : true)).catch(() => null), 5000, 10));
  if (!taken || !label) return { taken, clicked: false };
  const name = page.locator('.label-name').filter({ hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) });
  const box = await page.locator('.tabs-container .tab.active').filter({ has: name }).first().boundingBox().catch(() => null);
  if (!box) return { taken, clicked: false };
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  return { taken, clicked: true };
}

/* The window's plan tabs (src/host/plan-preview.js): label and whether in front. */
const PLAN_TABS = `return vscode.window.tabGroups.all.flatMap((g) => g.tabs.filter((x) => x.input instanceof vscode.TabInputWebview && /planPreview/.test(x.input.viewType))
  .map((x) => ({ label: x.label, active: x.isActive && g.isActive })));`;

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { call, check, shot, until } = t;
  /* The pointer off the rows, and a press on the page away from the held reply's menu, on the page's left margin where
     it has only the log or the body under the pointer (pointer-away.js): a fixed point near the log's top is under the
     pin of the message being read (chat.css #pinned, over the log but not part of it) once the log is scrolled, and
     the pin takes the pointer there, so neither the hover nor the press would reach the log. */
  const pointerAway = (f) => PA.pointerAway(t.page, f, until);
  const pressAway = async (f) => {
    const frame = await f.frameElement().catch(() => null);
    const box = frame && await frame.boundingBox().catch(() => null);
    const size = box && await f.evaluate(() => [innerWidth, innerHeight]).catch(() => null);
    const at = size && await f.evaluate(PA.quietPoint, PA.HEIGHTS.map((h) => [PA.MARGIN_X, Math.round(size[1] * h)])).catch(() => null);
    if (at) await t.page.mouse.click(box.x + at[0] * box.width / size[0], box.y + at[1] * box.height / size[1]);
    return !!at;
  };
  /* The window asks once in a dialog over the whole window to trust the work plan's hooks in Codex, when the first
     Codex conversation starts; nothing here is about it, so it is answered with Cancel before a click, as another step
     that meets it does, and when the step ends, so that the next step's clicks reach their page. */
  const unasked = async () => {
    const box = t.page.locator('.monaco-dialog-box', { hasText: 'Trust the work plan hooks in Codex?' }).first();
    if (!(await box.isVisible().catch(() => false))) return;
    await box.locator('.dialog-buttons .monaco-button', { hasText: /^Cancel$/ }).first().click().catch(() => {});
    await until(async () => !(await box.isVisible().catch(() => false)), 5000);
  };
  /* The stand-in answers Codex's settings methods too (test/fake-codex/settings.js), its user's and plugin's hooks trusted
     already, so that the Codex settings that Hook feedback opens list them. */
  const settingsFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'codex-own-')), 'settings.json');
  const SETTINGS = require(path.join(__dirname, '..', '..', '..', 'fake-codex', 'settings.js'));
  fs.writeFileSync(settingsFile, JSON.stringify({ config: { hooks: { state: { [SETTINGS.HOOK_KEY]: { trusted_hash: 'sha256:abc' }, 'user:hooks.json:stop:0:0': { trusted_hash: 'sha256:def' } } } } }));
  const opened = await codexPage(t, { FAKE_CODEX_EXTRA: [path.join(__dirname, 'cx-timeline-rows.js'), path.join(__dirname, '..', '..', '..', 'fake-codex', 'settings.js')].join(path.delimiter),
    FAKE_CODEX_SETTINGS_FILE: settingsFile });
  if (!check(!!opened, 'a new Codex conversation opens for the rows of a Codex conversation')) return;
  const { chat, uri } = opened;
  const folder = await call('return vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0] ? vscode.workspace.workspaceFolders[0].uri.fsPath : "";');
  const image = folder ? path.join(folder, 'codex-own-shot.png') : '/w/shot.png';
  if (folder) fs.writeFileSync(image, pngOf(64, 40));
  const now = Date.now();
  const post = (v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
  await post(viewOf(now, true, image));
  const seen = await until(async () => { const r = await chat.evaluate(readPage); return r.rows.length && r.plans.length && r.reviews.length && r.changes.length ? r : null; }, 10000);
  if (!check(!!seen, "the page draws Codex's own rows", seen || await chat.evaluate(readPage))) return;
  const byName = (n) => seen.rows.find((r) => r.name === n);
  check(seen.rows.length === 1 && !!byName('Warning') && byName('Warning').warn && !byName('Pre tool use hook blocked'),
    "Codex's warning is a row in the warning colour; a hook run is no row", seen.rows);
  check(seen.blocked.length === 1 && seen.blocked[0] === `A hook blocked the prompt: ${BLOCKED_REASON}` && seen.seen.includes('Print the deploy key.'),
    'a message a UserPromptSubmit hook blocked stays as sent, with the warning line of the hook and its reason under it', { blocked: seen.blocked });
  check(seen.changes.length === 1 && seen.changes[0].title === 'Edited 2 files' && seen.changes[0].counts === '+2 -1' && seen.changes[0].files.length === 2,
    "the turn's diff is a card of its two changed files, Edited 2 files with its counts", seen.changes);
  check(seen.plans.length === 1 && seen.plans[0].name === 'Codex’s plan' && seen.plans[0].link === 'Fix x.js' && seen.cards === 0,
    'the proposed plan is the row "Codex’s plan" and its title, not a card', { plans: seen.plans, cards: seen.cards });
  check(seen.reviews.length === 1 && seen.reviews[0].label === 'Code review: current changes' && seen.reviews[0].status === 'completed',
    'the review that started and ended is one line across the log, done', seen.reviews);
  const viewed = seen.calls.find((c) => c.name === 'Viewed an image');
  check(!!viewed && viewed.photo && !viewed.summary, 'the image it looked at is the row Viewed an image after the icon of a photo, with no file name', seen.calls);
  const ran = seen.calls.find((c) => /npm test/.test(c.summary));
  check(!!ran && ran.summary === 'npm test' && !/Auto-review/.test(seen.seen), 'a command automatic review let run is its row, named without its shell, and the review has no row of its own',
    { calls: seen.calls, review: /Auto-review/.test(seen.seen) });
  check(seen.hookWarning === 'The tests were not run before the turn ended.', "the warning the turn's hooks gave is above the message box", seen.hookWarning);
  await chat.evaluate(() => { const b = document.querySelector('.hook-banner .hook-stats-btn'); if (b) b.click(); });
  const stats = await until(() => chat.evaluate(() => {
    const box = document.querySelector('.hook-cover:not([hidden]) .hook-box');
    return box ? { counts: [...box.querySelectorAll('.hook-count')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()), runs: [...box.querySelectorAll('.hook-run summary')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()) } : null;
  }), 5000);
  check(!!stats && stats.counts.join(', ') === 'Runs2, Blocked1, Failed0' && stats.runs.join(', ') === 'BlockedPreToolUseProject, CompletedStopUser',
    "its Hook stats count the turn's two runs, one blocked, and list them in order", stats);
  await chat.evaluate(() => { const b = document.querySelector('.hook-cover .hook-close'); if (b) b.click(); });
  check(seen.note === 'Starting with the failing assertion in x.js.', "the plan update shows its explanation under the list", seen.note);
  /* The plan's title opens the same plan tab a Claude Code page opens. It is clicked in a page that VS Code already
     knows has the focus, as for a user who has been reading the conversation (keyboardFound). */
  await unasked();
  const convTab = await call(FRONTS, uri).catch(() => '');
  const keys = await keyboardFound(t, chat, uri, path.join(path.dirname(settingsFile), 'beside.txt'));
  check(keys.found, "VS Code has noticed the focus in the conversation's page before the plan's title is clicked", keys);
  await chat.click('#log .plan-row .plan-link', { timeout: 8000 }).catch(() => {});
  /* VS Code makes the conversation's group active again a moment after the plan's tab came to the front (groupBack),
     as it does when it notices the page's focus late, and the plan's tab then comes to the front again. The tab can
     exist a moment before it is in front, so the tabs are read until the plan's tab is in front. */
  const back = await groupBack(t, chat, convTab);
  let planTabs = [];
  let fronts = [];
  const order = (f) => { const i = f.findIndex((x) => x.w === 'plan'); const j = i < 0 ? -1 : f.findIndex((x, k) => k > i && x.w === 'chat');
    return { plan: i, chat: j, again: j < 0 ? -1 : f.findIndex((x, k) => k > j && x.w === 'plan') }; };
  const tab = await until(async () => { planTabs = await call(PLAN_TABS); fronts = await call(FRONTS_READ).catch(() => []);
    return planTabs.length === 1 && planTabs[0].active && order(fronts).again > 0 ? planTabs : null; }, 10000);
  await call(FRONTS_STOP).catch(() => {});
  const made = order(fronts);
  check(back.taken && back.clicked && made.chat > 0 && fronts[made.chat].at - fronts[made.plan].at < REFRONT_MS,
    `the plan's tab took the focus after coming to the front, and the conversation's group was active again within ${REFRONT_MS} ms of the plan's tab coming to the front`, { back, fronts });
  check(!!tab && tab[0].label === 'Fix x.js', "a click on the plan's title opens the plan's tab, Fix x.js, in front, and the tab is back in front after the conversation's group is made active a moment later",
    { tab: tab || planTabs, fronts });
  await call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputWebview && /planPreview/.test(x.input.viewType));
    if (t.length) await vscode.window.tabGroups.close(t); return true;`).catch(() => {});
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = 0; });
  await pointerAway(chat);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  await shot('cx1-codex-rows', { features: ['codex own rows'], part: '#workbench\\.parts\\.editor',
    expect: 'A Codex conversation, its log at its top: under the first message, a "Warning" row in the warning colour, an "Update plan 2 items · 1 done" row open on its two items with "Starting with the failing assertion in x.js." under them, a row "Viewed an image" after a small icon of a photo over a tilted card with a small picture under it, a row "Codex’s plan Fix x.js" with "Fix x.js" a blue link and no card of the plan, a line across the log "Code review: current changes", a row "Shell npm test" with no /bin/bash in it, and the reply. No row or line says Auto-review. Each row has its dot on the line down the left, and each call row its time over it; the change card that ends the turn may be below the part in view.' });
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
  /* The change card is as wide as the reply it closes, as Codex's own card is as wide as its turn's column: its right edge
     is the right edge of the reply's words and code blocks, the right edge of the log's content, within OFF pixels, and
     the whole of its edge is painted, not cut by the row it is in once that row is drawn and may be skipped out of
     sight. Read once the row is drawn. */
  const OFF = 2;
  const edge = await until(async () => { const e = await chat.evaluate(changesEdge); return e && e.drawn ? e : null; }, 5000)
    || await chat.evaluate(changesEdge);
  check(!!edge && edge.drawn && Math.abs(edge.card.right - edge.column.right) <= OFF && Math.abs(edge.card.left - edge.column.left) <= OFF,
    `the change card ends at the right edge of the reply's column, the log's content, as the reply's other blocks do, within ${OFF}px, and starts at its left edge`, edge);
  check(!!edge && edge.card.left >= edge.clip.left - 0.5 && edge.card.right <= edge.clip.right + 0.5 && edge.hit,
    "the change card's edges are painted whole, at its left and at its right: no row or box round it cuts them", edge);
  for (const past of await chat.evaluate(pastRows).catch(() => [])) console.log(`  note  reaches past its drawn row: ${past}`);
  await shot('cx1b-codex-turn-end', { features: ['codex own rows'], part: '#workbench\\.parts\\.editor',
    expect: 'The end of the same turn: the reply "I fixed x.js; the test passes now.", then a card "Edited 2 files" with +2 -1, Undo and a View changes button at its right, and two file rows, note.txt and src/x.js, with no dot of the timeline before the card; after it, above the message box, a warning-coloured banner "The tests were not run before the turn ended." with a pulse button and a close button at its right.' });
  await post(viewOf(now, false, image));
  const later = await until(async () => { const r = await chat.evaluate(readPage); return r.answers.length ? r : null; }, 10000);
  if (!check(!!later, "the page draws the second turn's request with its answers", await chat.evaluate(readPage))) return;
  const [feedback, notice] = later.asides;
  check(later.asides.length === 2 && !!feedback && /^Hook feedback: Stop hook: the lint still fails\.$/.test(feedback.label || '')
    && !!notice && notice.name === 'Agent Tower notice' && /^The command `make serve` this conversation left running has ended\.$/.test(notice.words) && notice.folded && notice.lineShown,
    "a hook's feedback is one folded line, and an Agent Tower notice is Agent Tower's card folded to its name over one line of what happened", later.asides);
  await pointerAway(chat);
  const hook = await chat.evaluate(hookLook);
  check(!!hook && hook.dot === 'none' && hook.rail === 'none', "a hook's feedback has no dot and no line of the turn's rows", hook);
  check(!!hook && hook.fold.x >= hook.row.x - 0.5 && hook.fold.x + hook.fold.w <= hook.row.x + hook.row.w + 0.5
    && hook.foldWhite === 'nowrap' && hook.foldOverflow === 'ellipsis',
    'its words stay inside its row, on one line cut with an ellipsis', hook && { row: hook.row, fold: hook.fold, white: hook.foldWhite, overflow: hook.foldOverflow });
  check(!!hook && !!hook.time && !hook.time.hidden && /\d\d:\d\d/.test(hook.time.text) && hook.time.display === 'block'
    && hook.time.box.y + hook.time.box.h <= hook.fold.y + 0.5 && /mono/i.test(hook.time.font),
    'its time is on a line of its own over its words, in the type of the page\'s other times', hook && { time: hook.time, fold: hook.fold });
  const d = Math.max(1, (hook && hook.px) || 1);
  const midOf = (b) => b.y + b.h / 2;
  check(!!hook && !!hook.link && !!hook.svg && !!hook.word && !hook.wordCut && hook.link.y >= hook.fold.y + hook.fold.h - 0.5
    && hook.svg.x >= hook.link.x - 0.5 && hook.word.x + hook.word.w <= hook.link.x + hook.link.w + 0.5 && hook.svg.x + hook.svg.w <= hook.word.x + 0.5
    && Math.abs(midOf(hook.svg) - midOf(hook.word)) <= d,
    'Hook feedback is below the feedback\'s words, with its icon and label inside it, the icon before the label and level with it, the label whole', hook && { link: hook.link, svg: hook.svg, word: hook.word, cut: hook.wordCut, fold: hook.fold });
  const hookIcon = hook && ICONS.against(hook.svgMark, 'hook');
  check(!!hookIcon && hookIcon.same, 'the icon before Hook feedback is Codex\'s hook, its frame and path', hookIcon);
  check(!!hook && !!hook.copy && hook.copy.w > 0 && hook.copyLabel === 'Copy message' && hook.copyVis === 'hidden'
    && hook.copy.x + hook.copy.w <= hook.link.x + 0.5 && Math.abs(midOf(hook.copy) - midOf(hook.link)) <= d,
    'a Copy message button is left of it and level with it, hidden while the pointer is away', hook && { copy: hook.copy, label: hook.copyLabel, vis: hook.copyVis, link: hook.link });
  check(!!hook && hook.color === hook.labelColor, 'its words are in the dim colour of Hook feedback', hook && { words: hook.color, label: hook.labelColor });
  check(!!hook && hook.linkTag === 'A' && hook.linkHref === '#' && hook.underline === 'none', 'Hook feedback is a link, as on Codex\'s page, with no line under its words',
    hook && { tag: hook.linkTag, href: hook.linkHref, underline: hook.underline });
  check(later.wake === 'Scheduled wake-up', "the wake-up's message has its badge", later.wake);
  check(later.answers.map((a) => `${a.key} ${a.id}`).join(', ') === CHOICES.map((c, i) => `${i + 1} ${c.id}`).join(', '),
    "the request offers Codex's five answers in its order, numbered 1 to 5", { answers: later.answers, title: later.title, hint: later.hint, where: later.where });
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  await pointerAway(chat);
  await shot('cx2-codex-answers', { features: ['codex own rows'], part: '#workbench\\.parts\\.editor',
    expect: 'At the right, in grey, "Stop hook: the lint still fails. · Run npm run lint and fix it." with a small hook icon and "Hook feedback" under it; then Agent Tower\'s notice, folded: Agent Tower\'s mark (a dark rounded square with three coloured parts) at its left, Agent Tower notice in the link colour and its time, and under them a grey bubble of one line, The command `make serve` this conversation left running has ended.; then the message "Check the build again." with a "Scheduled wake-up" badge at the top of its bubble, and the row "Shell git push origin dev" whose dot is blue with a ring. Right above the message box the request "Allow this command?" with "$ git push origin dev" in a box, "in repo /w" under it, and five numbered answers in Codex\'s order, Yes first and highlighted, Esc beside the fourth.' });
  const pressed = await pressInPage(t, chat, '3');
  const answered = pressed && await until(async () => { const r = await chat.evaluate(readPage); return !r.answers.length || r.answers.every((a) => a.off) ? r : null; }, 5000);
  check(!!answered, 'the key 3 answers the request with the third of its answers', answered || { pressed, page: await chat.evaluate(readPage) });
  /* A click on Hook feedback opens the Codex settings at Hooks, as the same link does on Codex's page; the feedback
     stays as it was, folded or not. */
  const SETTINGS_TABS = `return vscode.window.tabGroups.all.flatMap((g) => g.tabs.filter((x) => x.input instanceof vscode.TabInputWebview && /codexSettings/i.test(x.input.viewType))
    .map((x) => ({ label: x.label, viewType: x.input.viewType, active: x.isActive })));`;
  const settingsBefore = await call(SETTINGS_TABS).catch(() => []);
  const foldedBefore = await chat.evaluate(() => { const r = [...document.querySelectorAll('#log details.aside.cx-hook')].find((d) => !d.classList.contains('cx-notice')); return r ? r.classList.contains('cx-folded') : null; });
  await unasked();
  const clicked = await chat.click('#log details.aside.cx-hook:not(.cx-notice) .cx-hook-link', { timeout: 5000 }).then(() => true, () => false);
  const settingsOpen = clicked && await until(async () => { const tabs = await call(SETTINGS_TABS).catch(() => []); return tabs.length > settingsBefore.length ? tabs : null; }, 10000);
  const foldedAfter = await chat.evaluate(() => { const r = [...document.querySelectorAll('#log details.aside.cx-hook')].find((d) => !d.classList.contains('cx-notice')); return r ? r.classList.contains('cx-folded') : null; }).catch(() => null);
  check(!!settingsOpen && foldedAfter === foldedBefore, 'a click on Hook feedback opens the Codex settings, and the feedback stays as it was', { clicked, settingsOpen, settingsBefore, foldedBefore, foldedAfter });
  /* It opens them at the layer of the hook that gave the feedback, as Codex's link does: the user's Stop hook, one of
     the hooks that ran as the turn before ended. */
  const settingsTab = settingsOpen ? await t.frameWith(t.page, '.nav-fold', 20000) : null;
  const hookFolds = () => settingsTab.evaluate(() => {
    const text = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
    return { title: text(document.querySelector('header.head h1')), folds: [...document.querySelectorAll('main button.fold')].map((b) => [text(b.querySelector('.row-title')), b.getAttribute('aria-expanded')]) };
  }).catch(() => null);
  const layer = settingsTab ? await until(() => hookFolds().then((f) => (f && f.title === 'Hooks' && f.folds.length ? f : null)), 15000) : null;
  check(!!layer && layer.folds.some(([n, x]) => n === 'User config' && x === 'true') && layer.folds.filter(([n]) => n !== 'User config').every(([, x]) => x === 'false'),
    "the Codex settings open at Hooks with the user's hooks open, the layer of the Stop hook that gave the feedback, and the other layers folded", layer || (settingsTab && await hookFolds()));
  const closeSettings = () => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputWebview && /codexSettings/i.test(x.input.viewType));
      if (t.length) await vscode.window.tabGroups.close(t); return t.length;`).catch(() => {});
  if (settingsOpen) {
    await closeSettings();
    /* Opened again from a Settings entry, which names no section, the tab shows General, as each Settings entry of
       Codex's page goes to its General section: not Hooks, where Hook feedback left it. */
    await call('return vscode.commands.executeCommand("agentTower.chat.openCodexSettings");').catch(() => {});
    const again = await t.frameWith(t.page, '.nav-fold', 15000);
    const head = () => again.evaluate(() => { const h = document.querySelector('#main header.head h1'); const on = document.querySelector('.nav-item[aria-current="page"]');
      return { title: h ? h.textContent.trim() : '', on: on ? on.getAttribute('aria-label') : '' }; });
    const opened = again ? await until(async () => { const h = await head(); return h.title ? h : null; }, 10000) || await head() : null;
    check(!!opened && opened.title === 'General' && opened.on === 'General', 'Codex Settings opened again with no section asked for shows General, not Hooks, where Hook feedback left it', opened);
    await closeSettings();
  }
  /* The row of a reply Codex holds back for a safety check: Dismiss opens its menu as Codex's dropdown opens, in the
     page's body by Dismiss, whole wherever the row is, and put away by Esc, by a click elsewhere and by the focus
     moving on. */
  await unasked();
  await post(heldView(Date.now()));
  const held = await until(() => chat.evaluate(() => {
    const row = [...document.querySelectorAll('#log .cx-nudge.cx-buffering')].find((r) => !r.hidden);
    if (!row) return null;
    row.scrollIntoView({ block: 'center' });
    return true;
  }), 10000);
  if (check(!!held, "the held reply's row is drawn in the log while its turn runs", held || await chat.evaluate(heldLook))) {
    const dismissAt = '#log .cx-nudge.cx-buffering button.cx-menu-btn';
    const openNow = async () => {
      await chat.click(dismissAt, { timeout: 5000 }).catch(() => {});
      return until(async () => { const l = await chat.evaluate(heldLook); return l.open ? l : null; }, 5000);
    };
    const shut = async () => until(async () => { const l = await chat.evaluate(heldLook); return l.open ? null : l; }, 5000);
    const whole = (l) => !!l && !!l.menu && l.corners.length === 4 && l.corners.every(Boolean)
      && l.menu.x >= 0 && l.menu.y >= 0 && l.menu.x + l.menu.w <= l.view.w && l.menu.y + l.menu.h <= l.view.h;
    const byDismiss = (l) => !!l && !!l.btn && !!l.menu && Math.abs(l.menu.x + l.menu.w - (l.btn.x + l.btn.w)) <= 1.5
      && (Math.abs(l.menu.y - (l.btn.y + l.btn.h) - 4) <= 1.5 || Math.abs(l.btn.y - (l.menu.y + l.menu.h) - 4) <= 1.5);
    const open1 = await openNow();
    check(!!open1 && open1.inBody && !open1.inRow && open1.title === 'Dismiss' && whole(open1) && byDismiss(open1),
      "Dismiss opens its menu in the page's body, under or over Dismiss by 4px with their right edges together, drawn whole", open1 || await chat.evaluate(heldLook));
    await pointerAway(chat);
    const away = await chat.evaluate(heldLook);
    check(away.open && whole(away), 'with the pointer away from the row the menu stays open and whole, as Codex\'s does', away);
    await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop -= 60; });
    const scrolled = await until(async () => { const l = await chat.evaluate(heldLook); return l.open && byDismiss(l) ? l : null; }, 3000);
    check(!!scrolled, 'it keeps by Dismiss as the log scrolls', scrolled || await chat.evaluate(heldLook));
    /* Esc on its first option, which the page focuses (press() puts the focus on it before the key). */
    await chat.press('.cx-pop-menu:not([hidden]) .menu-item', 'Escape', { timeout: 5000 }).catch(() => {});
    const escaped = await shut();
    check(!!escaped && escaped.focus === 'dismiss', 'Esc on one of its options puts it away and gives the focus back to Dismiss', escaped || await chat.evaluate(heldLook));
    const open2 = await openNow();
    await pressAway(chat);
    const pressed = open2 && await shut();
    check(!!pressed, 'a click elsewhere on the page puts it away', pressed || { open2, now: await chat.evaluate(heldLook) });
    const open3 = await openNow();
    await chat.evaluate(() => { const b = document.getElementById('input'); if (b) b.focus(); });
    const moved = open3 && await shut();
    check(!!moved && moved.focus === 'input', 'the focus moving to the message box puts it away and stays there', moved || { open3, now: await chat.evaluate(heldLook) });
  }
  await call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.toString() === arg);
    if (t) await vscode.window.tabGroups.close(t); return true;`, uri).catch(() => {});
  await unasked();
  await dropStandIn(call);
}

module.exports = { run, viewOf, readPage, pressInPage, keyboardFound, groupBack, FRONTS, FRONTS_READ, FRONTS_STOP, CARD };
