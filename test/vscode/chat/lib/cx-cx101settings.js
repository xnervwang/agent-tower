// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's suggestion of settings on a Codex page, for test/vscode/chat/run.js on the fake backend: a new Codex
 * conversation in a tab on the stand-in app-server (lib/cx-timeline-rows.js), with a turn that asks for settings
 * posted to its page the way the extension posts one, then the same turn with the question answered.
 *
 *   cx-cx101settings  the card waits under Work locally, in the message box's place: the box's words out of the page,
 *                     the information and sound buttons and the context ring under the card at its left edge, as tall
 *                     as each other and level, none over another; the
 *                     card's words as Codex's page words them; in the log "codex_settings requests information" while
 *                     it waits and "codex_settings requested information" once answered, as Codex's page draws a line
 *                     for each MCP server's form; then an MCP server's own form (docs) in the same place with the same
 *                     row under it, and two forms waiting at once: one card over the box, the latest, the other's line
 *                     in the log until the first is answered; a question of Codex's own and an approval waiting at
 *                     once: one card at a time, the question first, the approval once it is answered; over the box,
 *                     the question exactly as wide as the box, its × whole on the page with nothing over its middle,
 *                     on pages 262, 393 and 541 pixels wide and as wide as the editor, in a dark and a light theme;
 *                     the row of the command whose approval is held back behind the question with no word of the
 *                     command broken across lines, the command given all the room the row leaves it (readCallRows)
 *                     and crossing neither Command nor the arrow, and on the page 262 pixels wide, with the pointer
 *                     on the row, its Copy command clear of both; then on that page the rows of a read, a search, a
 *                     command that printed nothing, a long command and a failed one, each the same (rowRoomy,
 *                     copyClear), its Copy command clear of its exit code too
 */
const cx = require('./cx-timeline-rows');

const EDITOR = '#workbench\\.parts\\.editor';

/* In the page: where the settings card, Work locally, the message box's parts and the tools row under it are, and the
   form's line in the log. */
function readSettings() {
  const box = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); const s = getComputedStyle(n); return { left: Math.round(r.left), top: Math.round(r.top), bottom: Math.round(r.bottom), right: Math.round(r.right), height: Math.round(r.height), width: Math.round(r.width), shown: s.display !== 'none' && s.visibility !== 'hidden' && r.height > 0 && !n.hidden }; };
  const dock = document.getElementById('dock');
  const card = dock ? dock.querySelector(':scope > .question.cx-settings') : null;
  const where = dock ? dock.querySelector(':scope > .cx-where') : null;
  const composer = document.getElementById('composer');
  const tools = document.getElementById('tools');
  const inRow = (id) => { const n = document.getElementById(id); return n ? { id, hidden: n.hidden, ...box(n) } : null; };
  const kept = ['infoBtn', 'sound', 'ring'].map(inRow);
  const others = tools ? [...tools.children].filter((n) => !['infoBtn', 'sound', 'ring'].includes(n.id) && !n.hidden).map((n) => ({ id: n.id || n.className, shown: box(n).shown })) : [];
  const lines = [...document.querySelectorAll('#log .cx-form-wait, #log .cx-form-line')].filter((n) => box(n).shown).map((n) => n.textContent.trim());
  /* Where the line's text starts compared with the text of Codex's reply, and whether the line's row has a timeline
     dot. */
  const lineAt = (() => { const n = [...document.querySelectorAll('#log .cx-form-wait .cx-line-label, #log .cx-form-line .cx-line-label')].find((x) => box(x).shown); return n ? Math.round(n.getBoundingClientRect().left) : null; })();
  const replyAt = (() => { const n = [...document.querySelectorAll('#log .msg.reply .md')].pop(); return n ? Math.round(n.getBoundingClientRect().left) : null; })();
  const done = document.querySelector('#log .question.cx-form-done');
  const dot = done ? getComputedStyle(done, '::before').display : null;
  const sub = card ? card.querySelector('.cx-settings-sub') : null;
  const title = card ? card.querySelector('.cx-settings-title') : null;
  return {
    card: box(card), where: box(where), composer: box(composer), input: box(document.getElementById('input')),
    order: dock ? [...dock.children].filter((n) => n === card || n === where || n === composer).map((n) => (n === card ? 'card' : n === where ? 'where' : 'box')) : [],
    kept, others, lines,
    title: title ? title.textContent : null, sub: sub ? sub.textContent : null,
    /* Where the card is: the dock's children and the card's ancestors. */
    dockKids: dock ? [...dock.children].map((n) => `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}.${String(n.className).trim().replace(/\s+/g, '.')}${n.hidden ? '[hidden]' : ''}`) : [],
    cardPath: (() => { const c = document.querySelector('.cx-settings-card'); const out = []; for (let n = c; n && n !== document.body; n = n.parentElement) out.push(`${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}.${String(n.className).trim().replace(/\s+/g, '.')}`); return out; })(),
    slots: [...document.querySelectorAll('#log .q-slot')].map((n) => ({ hidden: n.hidden, cls: n.className, text: n.textContent.trim() })),
    lineAt, replyAt, dot,
    sideways: document.scrollingElement ? document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth : 0,
  };
}

/* The events of the turn that asks for the settings; with `action`, the same turn after the answer. */
function events(at, action) {
  const fields = { scope: { type: 'string', title: 'Scope', oneOf: [{ const: 'now', title: 'Now' }, { const: 'save', title: 'Save' }, { const: 'no', title: 'No' }] },
    max_concurrent_subagents: { type: 'integer', title: 'Subagent limit', default: 3, minimum: 1, maximum: 12 } };
  const out = [
    { type: 'userMessage', text: 'Set the subagent limit to 3 for this session.', at: at(1) }, { type: 'turnStart', turnId: 's1', at: at(1) },
    { type: 'text', delta: 'I’ll propose the setting.', at: at(2) },
    { type: 'question', requestId: 'set1', server: 'codex_settings', message: 'Update my settings?\n\nSubagent limit · 3 → 3',
      schema: { type: 'object', required: Object.keys(fields), properties: fields }, at: at(3) },
  ];
  if (action) out.push({ type: 'questionSettled', requestId: 'set1', action, at: at(4) });
  return out;
}

/* In the page: the request cards over the message box, Work locally, the box and its row, the forms' lines in the log
   and how many forms' cards the log shows. */
function readForms() {
  const box = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); const s = getComputedStyle(n); return { left: Math.round(r.left), top: Math.round(r.top), bottom: Math.round(r.bottom), right: Math.round(r.right), height: Math.round(r.height), width: Math.round(r.width), shown: s.display !== 'none' && s.visibility !== 'hidden' && r.height > 0 && !n.hidden }; };
  const dock = document.getElementById('dock');
  const cards = dock ? [...dock.children].filter((n) => n.classList.contains('question') && box(n).shown) : [];
  const card = cards[0] || null;
  const where = dock ? dock.querySelector(':scope > .cx-where') : null;
  const composer = document.getElementById('composer');
  const tools = document.getElementById('tools');
  const inRow = (id) => { const n = document.getElementById(id); return n ? { id, hidden: n.hidden, ...box(n) } : null; };
  const heading = card ? card.querySelector('.perm-heading, .cx-settings-title') : null;
  return {
    cards: cards.map((n) => ({ cls: String(n.className), ...box(n) })), card: box(card), where: box(where), composer: box(composer),
    input: box(document.getElementById('input')), heading: heading ? heading.textContent.trim() : null,
    order: dock ? [...dock.children].filter((n) => n === card || n === where || n === composer).map((n) => (n === card ? 'card' : n === where ? 'where' : 'box')) : [],
    kept: ['infoBtn', 'sound', 'ring'].map(inRow),
    others: tools ? [...tools.children].filter((n) => !['infoBtn', 'sound', 'ring'].includes(n.id) && !n.hidden).map((n) => ({ id: n.id || n.className, shown: box(n).shown })) : [],
    lines: [...document.querySelectorAll('#log .cx-form-wait, #log .cx-form-line')].filter((n) => box(n).shown).map((n) => n.textContent.trim()),
    inLog: [...document.querySelectorAll('#log .question.cx-form, #log .question.cx-settings')].filter((n) => box(n).shown && !n.classList.contains('cx-form-done')).length,
    sideways: document.scrollingElement ? document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth : 0,
  };
}

/* A turn that asks with an MCP server's form (docs). With `two`, Codex's suggestion of settings is asked first; with
   `answered`, the form has been answered. */
function formEvents(at, { two = false, answered = false } = {}) {
  const fields = { scope: { type: 'string', title: 'Scope', oneOf: [{ const: 'now', title: 'Now' }, { const: 'save', title: 'Save' }, { const: 'no', title: 'No' }] },
    max_concurrent_subagents: { type: 'integer', title: 'Subagent limit', default: 3, minimum: 1, maximum: 12 } };
  const out = [
    { type: 'userMessage', text: 'Open the page on settings in the docs.', at: at(1) }, { type: 'turnStart', turnId: 'f1', at: at(1) },
    { type: 'text', delta: 'I’ll ask the docs server.', at: at(2) },
  ];
  if (two) out.push({ type: 'question', requestId: 'set2', server: 'codex_settings', message: 'Update my settings?\n\nSubagent limit · 3 → 3',
    schema: { type: 'object', required: Object.keys(fields), properties: fields }, at: at(3) });
  out.push({ type: 'question', requestId: 'doc1', server: 'docs', message: 'Which page should I open?',
    schema: { type: 'object', required: ['page'], properties: { page: { type: 'string', title: 'Page' } } }, at: at(4) });
  if (answered) out.push({ type: 'questionSettled', requestId: 'doc1', action: 'decline', at: at(5) });
  return out;
}

/* In the page: the waiting requests that are shown (in the dock or in the log), those held back in the log, the
   log's rows, and the text in the message box. */
function readAsks() {
  const shown = (n) => { if (!n) return false; const r = n.getBoundingClientRect(); const s = getComputedStyle(n); return s.display !== 'none' && s.visibility !== 'hidden' && r.height > 0 && !n.hidden; };
  const dock = document.getElementById('dock');
  const open = [...document.querySelectorAll('#dock > .question, #log .question, #log .permission')].filter((n) => !n.classList.contains('settled') && shown(n));
  return {
    open: open.map((n) => ({ cls: String(n.className), inDock: n.parentElement === dock, words: n.innerText.replace(/\s+/g, ' ').trim().slice(0, 90) })),
    held: [...document.querySelectorAll('#log .permission, #log .question')].filter((n) => !n.classList.contains('settled') && n.hidden).length,
    rows: [...document.querySelectorAll('#log .tool.tl')].filter(shown).map((r) => ((r.querySelector('.tool-name') || {}).textContent || '').trim()),
    input: shown(document.getElementById('input')),
  };
}
function readAskFit() {
  const box = (n) => { const r = n.getBoundingClientRect(); return { left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10, top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10 }; };
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const named = (n) => `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}${typeof n.className === 'string' && n.className.trim() ? `.${n.className.trim().split(/\s+/).join('.')}` : ''}`;
  const card = document.querySelector('#dock > .question.cc-ask.docked:not(.settled)');
  const composer = document.getElementById('composer');
  /* While the question waits it stands in for the message box (codex-chrome.css #bottom[data-cx-approval]). To read
     where the box will come back, the bar's attribute is taken off and put back before the next frame is drawn. */
  const bar = document.getElementById('bottom');
  const boxOut = !shown(composer);
  const marked = !!bar && bar.hasAttribute('data-cx-approval');
  if (marked) bar.removeAttribute('data-cx-approval');
  const boxAt = shown(composer) ? box(composer) : null;
  if (marked) bar.setAttribute('data-cx-approval', '');
  const close = card ? card.querySelector('.q-card-close') : null;
  const x = shown(close) ? box(close) : null;
  const at = x ? document.elementFromPoint((x.left + x.right) / 2, (x.top + x.bottom) / 2) : null;
  const kind = ['vscode-high-contrast-light', 'vscode-high-contrast', 'vscode-light', 'vscode-dark'].find((k) => document.body.classList.contains(k)) || '';
  return {
    page: innerWidth, kind, card: shown(card) ? box(card) : null, box: boxAt, boxOut: boxOut && marked, close: x,
    closeWhole: !!x && x.left >= 0 && x.right <= innerWidth && x.top >= 0 && x.bottom <= innerHeight,
    closeOwn: !!at && (at === close || close.contains(at)), at: at ? named(at) : null,
    sideways: document.scrollingElement ? document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth : 0,
  };
}
/* A × cut by the page's side still has its middle on the page until half of it is past the side, so finding nothing
   over its middle (closeOwn) does not alone show it whole. */
const askFits = (r) => !!r && !!r.card && !!r.box && r.boxOut && Math.abs(r.card.left - r.box.left) <= 1 && Math.abs(r.card.right - r.box.right) <= 1 && r.closeWhole && r.closeOwn;
/* The pages the question is read on: 0 for the editor's own width. */
const ASK_WIDTHS = [262, 393, 541, 0];
const ASK_THEMES = [['Dark 2026', 'vscode-dark'], ['Light 2026', 'vscode-light']];
const ASK = 'Which date format should the report use?';
const ASK_SCHEMA = { type: 'object', properties: { date_format: { type: 'string', title: 'Date format', description: ASK,
  oneOf: [{ const: 'ISO 8601', title: 'ISO 8601', description: 'Dates like 2024-03-09' }, { const: 'US', title: 'US', description: 'Dates like 03/09/2024' }] } } };
const CHOICES = [{ id: 'accept', label: 'Allow once' }, { id: 'decline', label: 'Deny' }, { id: 'cancel', label: 'Deny and stop the turn' }];
/* A turn that asks to run a command, then asks Codex's own question (request_user_input). With `answered`, the
   question has been answered. */
function askEvents(at, { answered = false } = {}) {
  const out = [
    { type: 'userMessage', text: 'Write the monthly report.', at: at(1) }, { type: 'turnStart', turnId: 'q1', at: at(1) },
    { type: 'toolCall', id: 'cxst-cmd', name: 'shell', input: { command: 'touch report.md' }, at: at(2) },
    { type: 'permission', requestId: 'cxst-perm', toolId: 'cxst-cmd',
      request: { kind: 'command', tool: 'shell', title: 'Create the report file', summary: 'touch report.md', command: 'touch report.md', cwd: '/w', choices: CHOICES }, at: at(2) },
    { type: 'question', requestId: 'cxst-ask', message: ASK, schema: ASK_SCHEMA, source: 'requestUserInput', toolId: 'cxst-ask-call', blocking: true, at: at(3) },
  ];
  if (answered) out.push({ type: 'questionSettled', requestId: 'cxst-ask', action: 'accept', answer: { date_format: 'ISO 8601' }, at: at(4) });
  return out;
}

const level = (kept) => kept.length > 0 && kept.every((k) => Math.abs(k.height - kept[0].height) <= 1
  && Math.abs((k.top + k.height / 2) - (kept[0].top + kept[0].height / 2)) <= 1);
/* In the page: each call's row in the log and the room it leaves its words (`.tool-summary`): from where the words
   start to the inner right edge of the row's head (`.tool-head`), less the gap before each part laid out after them
   (one with no words, say an empty state, still has its gap) and the widths of the ones shown. A part laid out but not
   shown (a visibility: hidden button) counts no width, so a hidden part that still takes up space leaves the words
   narrower than this room. */
function readCallRows() {
  const box = (n) => { const r = n.getBoundingClientRect(); return { left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10, top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, width: Math.round(r.width * 10) / 10 }; };
  const drawn = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0;
  const seen = (n) => drawn(n) && getComputedStyle(n).visibility !== 'hidden';
  const named = (n) => `${n.tagName.toLowerCase()}${typeof n.className === 'string' && n.className.trim() ? `.${n.className.trim().split(/\s+/).join('.')}` : ''}`;
  const rows = [...document.querySelectorAll('#log .tool.tl')].filter((n) => seen(n) && n.querySelector(':scope > .tool-head > .tool-summary'));
  return rows.map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const summary = head.querySelector(':scope > .tool-summary');
    const hs = getComputedStyle(head);
    const at = box(head);
    const end = at.right - parseFloat(hs.paddingRight || '0') - parseFloat(hs.borderRightWidth || '0');
    const gap = parseFloat(hs.columnGap) || 0;
    /* Each character's line, by the top of its box. */
    const lines = [];
    const range = document.createRange();
    const walk = document.createTreeWalker(summary, NodeFilter.SHOW_TEXT);
    let textWidth = 0;
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      for (let i = 0; i < t.data.length; i++) {
        range.setStart(t, i); range.setEnd(t, i + 1);
        const r = range.getClientRects()[0];
        if (!r) continue;
        textWidth += r.width;
        let line = lines.find((l) => Math.abs(l.top - r.top) <= 2);
        if (!line) { line = { top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, text: '' }; lines.push(line); }
        line.text += t.data[i];
      }
    }
    lines.sort((a, b) => a.top - b.top);
    const words = summary.textContent.trim().split(/\s+/).filter(Boolean);
    const sum = box(summary);
    const parts = [...head.children].map((n) => {
      const c = getComputedStyle(n);
      return { part: named(n), text: n.textContent.trim().slice(0, 24), hidden: n.hidden, drawn: drawn(n), seen: seen(n), ...box(n),
        display: c.display, visibility: c.visibility, order: c.order, flex: `${c.flexGrow} ${c.flexShrink} ${c.flexBasis}`, minWidth: c.minWidth,
        marginLeft: c.marginLeft, whiteSpace: c.whiteSpace, overflowWrap: c.overflowWrap, textOverflow: c.textOverflow };
    });
    const kids = [...head.children];
    const place = (n) => [Number(getComputedStyle(n).order) || 0, kids.indexOf(n)];
    const [so, si] = place(summary);
    const after = kids.filter((n) => {
      if (n === summary || !n.getClientRects().length || getComputedStyle(n).position === 'absolute') return false;
      const [o, i] = place(n);
      return o > so || (o === so && i > si);
    });
    const room = end - sum.left - after.reduce((w, n) => w + gap + (seen(n) ? n.getBoundingClientRect().width : 0), 0);
    const own = [['words', summary], ['state', head.querySelector(':scope > .tool-state')], ['arrow', head.querySelector(':scope > .chev')]].filter(([, n]) => seen(n));
    const overlaps = [];
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) {
      const a = own[i][1].getBoundingClientRect(), b = own[j][1].getBoundingClientRect();
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) overlaps.push(`${own[i][0]}/${own[j][0]}`);
    }
    const copyNode = head.querySelector(':scope > .tool-copy:not([hidden])');
    const copy = copyNode && seen(copyNode) ? (() => {
      const c = copyNode.getBoundingClientRect();
      const hit = document.elementFromPoint((c.left + c.right) / 2, (c.top + c.bottom) / 2);
      const crosses = [['state', head.querySelector(':scope > .tool-state')], ['arrow', head.querySelector(':scope > .chev')], ['exit code', head.querySelector(':scope > .exit-code')]]
        .filter(([, n]) => seen(n)).filter(([, n]) => { const b = n.getBoundingClientRect(); return Math.min(c.right, b.right) - Math.max(c.left, b.left) > 0.5 && Math.min(c.bottom, b.bottom) - Math.max(c.top, b.top) > 0.5; }).map(([w]) => w);
      return { ...box(copyNode), own: !!hit && (hit === copyNode || copyNode.contains(hit)), inside: c.left >= at.left - 0.5 && c.right <= at.right + 0.5, crosses };
    })() : null;
    const mid = (at.top + at.bottom) / 2;
    return {
      cls: String(row.className), name: (head.querySelector(':scope > .tool-name') || {}).textContent || '', words: summary.textContent.trim(),
      page: innerWidth, head: at, end: Math.round(end * 10) / 10, gap, summary: sum, textWidth: Math.round(textWidth * 10) / 10, room: Math.round(room * 10) / 10,
      lines: lines.map((l) => l.text), wordsWhole: lines.map((l) => l.text.trim()).filter(Boolean).join(' ') === words.join(' '),
      overlaps, parts, copy,
      log: (() => { const l = document.getElementById('log'); if (!l) return null; const c = getComputedStyle(l); return { ...box(l), paddingRight: c.paddingRight, scrollbar: l.offsetWidth - l.clientWidth }; })(),
      rightOf: document.elementsFromPoint(Math.min(innerWidth - 1, at.right + 6), mid).slice(0, 3).map(named),
    };
  });
}
const rowRoomy = (r) => !!r && r.wordsWhole && r.summary.width >= Math.min(r.textWidth, r.room) - 1 && r.overlaps.length === 0;
const COMMAND = 'touch report.md';
const rowOf = (rows, words) => (Array.isArray(rows) ? rows.find((r) => r.words === words) || null : null);
const commandRow = (rows) => rowOf(rows, COMMAND);
const copyClear = (r) => !!r && !!r.copy && r.copy.own && r.copy.inside && r.copy.crosses.length === 0;
const LONG = 'python3 scripts/build_monthly_report.py --month 2024-03 --out report.md';
const FAILED = 'ls missing-report-folder';
const CALL_ROWS = [['read', 'monthly-report.md'], ['search', 'for quarterly_total in src/reports'], ['command that printed nothing', COMMAND], ['long command', LONG], ['failed command', FAILED]];
function callRowEvents(at) {
  const run = (id, command, actions, content, isError = false) => [
    { type: 'toolCall', id, name: 'shell', input: { command, ...(actions ? { commandActions: actions } : {}) }, at: at(2) },
    { type: 'toolResult', id, content, isError, at: at(2) }];
  return [
    { type: 'userMessage', text: 'Write the monthly report.', at: at(1) }, { type: 'turnStart', turnId: 'cr1', at: at(1) },
    ...run('cr-read', "/bin/bash -lc 'cat docs/reports/monthly-report.md'", [{ type: 'read', command: 'cat docs/reports/monthly-report.md', name: 'monthly-report.md', path: 'docs/reports/monthly-report.md' }], '# Report\n'),
    ...run('cr-search', 'rg quarterly_total src/reports', [{ type: 'search', command: 'rg quarterly_total src/reports', query: 'quarterly_total', path: 'src/reports' }], 'src/reports/total.py:3:quarterly_total = 0\n'),
    ...run('cr-done', COMMAND, null, ''),
    ...run('cr-long', LONG, null, 'built\n'),
    ...run('cr-fail', FAILED, null, "ls: cannot access 'missing-report-folder': No such file or directory\nExit code: 2", true),
  ];
}
async function pointAtRow(chat, until, words) {
  const i = await chat.evaluate((w) => [...document.querySelectorAll('#log .tool.tl > .tool-head')].findIndex((h) => { const s = h.querySelector(':scope > .tool-summary'); return !!s && s.textContent.trim() === w; }), words).catch(() => -1);
  if (i < 0) return null;
  await chat.locator('#log .tool.tl > .tool-head').nth(i).hover({ timeout: 5000 }).catch(() => {});
  return await until(async () => { const r = rowOf(await chat.evaluate(readCallRows), words); return r && r.copy ? r : null; }, 3000, 100)
    || rowOf(await chat.evaluate(readCallRows).catch(() => null), words);
}

/* The window as the step needs it before it opens its page: no editor open, the editor area one group, and the
   secondary side bar closed. The widths the question is read at are made by splitting the editor area, so they need
   all the room the window has beside the primary side bar; a step before this one, in the whole run or in any run of
   some steps, may leave the secondary side bar open with the chat view in it (cx-cxreview shows a Codex page there),
   and an editor area it narrows to some 430 pixels cannot give the conversation's group 393 or 541 pixels beside an
   empty group, nor even 262. */
const BARE = 'await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;';
const EDITORS = 'return { groups: vscode.window.tabGroups.all.length, tabs: vscode.window.tabGroups.all.reduce((n, g) => n + g.tabs.length, 0) };';
const AUX = '#workbench\\.parts\\.auxiliarybar';
/* The window's editors and whether the secondary side bar takes room in it: { groups, tabs, aux }. */
async function bareness(page, call) {
  const e = await call(EDITORS).catch(() => null);
  const aux = await page.evaluate((s) => { const a = document.querySelector(s); return !!a && !!a.offsetParent && a.getBoundingClientRect().width > 0; }, AUX).catch(() => null);
  return { groups: e ? e.groups : null, tabs: e ? e.tabs : null, aux };
}
const bare = (b) => !!b && b.groups === 1 && b.tabs === 0 && b.aux === false;

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  await call(BARE).catch(() => {});
  const found = await until(async () => { const b = await bareness(page, call); return bare(b) ? b : null; }, 10000, 100) || await bareness(page, call);
  check(bare(found), 'before its page opens, no editor is open, the editor area is one group and the secondary side bar is closed, whatever a step before it left', found);
  try {
    const opened = await cx.codexPage(t, {}, 'Settings card stand-in');
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = opened.chat;
    /* Post the turn only after the page has the conversation's own view, which would otherwise be drawn over it. A page
       that is opening shows its row of buttons only when the models arrive (chat.js opened()). */
    const settled = await cx.pageSettled(t, chat);
    if (!check(settled.script && settled.answered && settled.listed && settled.row,
      'the new page has the stand-in\'s models from the extension and shows its row of buttons', settled)) return;
    const post = (v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
    const now = Date.now();
    const at = (s) => now - 60000 + s * 1000;
    await post(cx.viewOf(events(at, null), now));

    const w = await until(async () => { const s = await chat.evaluate(readSettings); return s && s.card && s.card.shown ? s : null; }, 8000) || await chat.evaluate(readSettings);
    /* Work locally and the box form one panel, the box over the bottom edge of Work locally (codex-chrome.css
       .cx-where). The card sits on Work locally the same way and is as wide as the box once the box is back. */
    check(!!w.card && w.card.shown && w.order.join(' ') === 'where card box' && !!w.where && w.card.top > w.where.top + w.where.height / 2 && w.card.top <= w.where.bottom + 1,
      'the settings card waits under Work locally, in the message box\'s place', { order: w.order, card: w.card, where: w.where });
    check(!!w.input && !w.input.shown && w.others.every((o) => !o.shown),
      'the message box\'s input and the rest of its row are hidden while the card waits', { input: w.input, others: w.others });
    const shown = w.kept.filter((k) => k && !k.hidden);
    check(shown.some((k) => k.id === 'ring') && shown.every((k) => k.shown && k.top >= w.card.bottom - 1 && k.left >= w.card.left - 1 && k.right <= w.card.left + 140)
      && shown.every((k, i) => i === 0 || k.left >= shown[i - 1].right - 1) && level(shown),
      'under the card stay the information and sound buttons and the context ring, in that order at its left edge, as tall as each other and level, none over another or over the card', w.kept);
    check(w.title === 'Update settings for better results?' && w.sub === 'ChatGPT suggested these changes based on your request.',
      'the card says "Update settings for better results?" over "ChatGPT suggested these changes based on your request.", as on Codex\'s page', { title: w.title, sub: w.sub });
    check(w.lines.includes('codex_settings requests information') && !w.lines.includes('codex_settings requested information'),
      'while it waits the log says codex_settings requests information', w.lines);
    console.log(`  note  Codex settings card waiting ${JSON.stringify(w)}`);
    await cx.pointerAway(chat);
    await shot('cxst-1-settings-waiting', { features: ['codex settings card'], part: EDITOR,
      expect: 'A Codex conversation in a tab: your message, a reply line, then a grey line "codex_settings requests information" with no icon. At the foot: Work locally, under it the card "Update settings for better results?" / "ChatGPT suggested these changes based on your request." with Subagent limit 3 → [3], Make this my default, Cancel and Update for this session; under the card at its left edge only the ℹ and ♪ buttons and the context ring. Not there: the message box\'s text area, its + and / buttons, the model pill and the send button.' });

    await post(cx.viewOf(events(at, 'decline'), now));
    const a = await until(async () => { const s = await chat.evaluate(readSettings); return s && s.lines.includes('codex_settings requested information') ? s : null; }, 8000) || await chat.evaluate(readSettings);
    check(a.lines.includes('codex_settings requested information') && !a.lines.includes('codex_settings requests information'),
      'once answered the log says codex_settings requested information', a.lines);
    check(a.dot === 'none' && w.lineAt != null && a.lineAt != null && Math.abs(w.lineAt - a.lineAt) <= 1 && (w.replyAt == null || Math.abs(w.lineAt - w.replyAt) <= 2),
      'the line has no timeline dot and starts where the reply\'s words do, both while it waits and once it is answered', { dot: a.dot, waiting: w.lineAt, answered: a.lineAt, reply: w.replyAt });
    check(!(a.card && a.card.shown) && !!a.input && a.input.shown, 'once answered, the card leaves the box\'s place and the message box comes back', { card: a.card, input: a.input });
    check(!!w.card && !!a.composer && Math.abs(w.card.left - a.composer.left) <= 1 && Math.abs(w.card.right - a.composer.right) <= 1 && w.sideways <= 0
      && Math.abs((w.card.top - w.where.bottom) - (a.composer.top - a.where.bottom)) <= 1,
      'the card was where the box is now, as wide as the box and over the bottom edge of Work locally like it, and the page did not scroll sideways',
      { card: w.card, box: a.composer, sideways: w.sideways, whereThen: w.where, whereNow: a.where });
    console.log(`  note  Codex settings card answered ${JSON.stringify(a)}`);
    await cx.pointerAway(chat);
    await shot('cxst-2-settings-answered', { features: ['codex settings card'], part: EDITOR,
      expect: 'The same conversation: under the reply line a grey row "codex_settings requested information"; the card is gone and the message box is back under Work locally with its row of buttons. Not there: the line "codex_settings requests information".' });

    /* An MCP server's own form. */
    await post(cx.viewOf(formEvents(at), now));
    const f = await until(async () => { const s = await chat.evaluate(readForms); return s && s.card && s.card.shown && s.lines.includes('docs requests information') ? s : null; }, 8000) || await chat.evaluate(readForms);
    check(f.cards.length === 1 && /\bcx-form\b/.test(f.cards[0].cls) && f.order.join(' ') === 'where card box' && !!f.where && f.card.top > f.where.top + f.where.height / 2 && f.card.top <= f.where.bottom + 1,
      'an MCP server\'s form waits under Work locally, in the message box\'s place, as the settings card does', { order: f.order, cards: f.cards, where: f.where });
    check(f.inLog === 0 && f.lines.includes('docs requests information'), 'in the log only its line: docs requests information', { lines: f.lines, inLog: f.inLog });
    const fk = f.kept.filter((k) => k && !k.hidden);
    check(!!f.input && !f.input.shown && f.others.every((o) => !o.shown) && fk.some((k) => k.id === 'ring')
      && fk.every((k) => k.shown && k.top >= f.card.bottom - 1 && k.left >= f.card.left - 1 && k.right <= f.card.left + 140) && level(fk),
      'under the form only the information and sound buttons and the context ring show, at its left edge, level with each other and clear of the form, and the box\'s input is hidden', { input: f.input, others: f.others, kept: f.kept });
    check(!!w.card && Math.abs(f.card.left - w.card.left) <= 1 && Math.abs(f.card.right - w.card.right) <= 1 && f.sideways <= 0,
      'the form is as wide as the settings card was, and the page does not scroll sideways', { form: f.card, settings: w.card, sideways: f.sideways });
    console.log(`  note  MCP form waiting ${JSON.stringify(f)}`);
    await cx.pointerAway(chat);
    await shot('cxst-3-form-waiting', { features: ['codex settings card'], part: EDITOR,
      expect: 'A Codex conversation: your message, "I’ll ask the docs server.", then a grey line "docs requests information". At the foot: Work locally, under it the form card headed MCP server “docs” asks for your input with "Which page should I open?", a Page box, Send and Decline; under the card at its left edge only the ℹ and ♪ buttons and the context ring. Not there: the message box\'s text area, its + and / buttons, the model pill and the send button, and any form card in the log.' });

    /* Two forms waiting at once. */
    await post(cx.viewOf(formEvents(at, { two: true }), now));
    const two = await until(async () => { const s = await chat.evaluate(readForms); return s && s.lines.includes('codex_settings requests information') && s.lines.includes('docs requests information') ? s : null; }, 8000) || await chat.evaluate(readForms);
    check(two.cards.length === 1 && /\bcx-form\b/.test(two.cards[0].cls) && !/\bcx-settings\b/.test(two.cards[0].cls) && two.inLog === 0,
      'two forms waiting: one card over the box, the latest (docs), none in the log', { cards: two.cards, inLog: two.inLog });
    check(two.lines.indexOf('codex_settings requests information') >= 0 && two.lines.indexOf('codex_settings requests information') < two.lines.indexOf('docs requests information'),
      'each has its line in the log where it was asked, in order', two.lines);
    console.log(`  note  two forms waiting ${JSON.stringify(two)}`);
    await cx.pointerAway(chat);
    await shot('cxst-4-two-waiting', { features: ['codex settings card'], part: EDITOR,
      expect: 'The log shows two grey lines, "codex_settings requests information" then "docs requests information". At the foot one card only, the docs form (MCP server “docs” asks for your input), with ℹ, ♪ and the context ring under it. Not there: the settings card, two cards stacked, or a form card in the log.' });
    await post(cx.viewOf(formEvents(at, { two: true, answered: true }), now));
    const next = await until(async () => { const s = await chat.evaluate(readForms); return s && s.lines.includes('docs requested information') && s.card && s.card.shown ? s : null; }, 8000) || await chat.evaluate(readForms);
    check(next.cards.length === 1 && /\bcx-settings\b/.test(next.cards[0].cls) && next.heading === 'Update settings for better results?' && next.order.join(' ') === 'where card box',
      'the docs form answered: the settings card takes the box\'s place', { cards: next.cards, heading: next.heading, order: next.order });
    check(next.lines.includes('docs requested information') && next.lines.includes('codex_settings requests information') && !next.lines.includes('docs requests information') && next.inLog === 0,
      'the log says docs requested information, and still says codex_settings requests information', { lines: next.lines, inLog: next.inLog });
    console.log(`  note  next form over the box ${JSON.stringify(next)}`);

    /* Codex's page shows a turn's question before its approval. */
    await post(cx.viewOf(askEvents(at), now));
    const both = await until(async () => { const s = await chat.evaluate(readAsks); return s && s.open.some((o) => o.inDock && o.words.includes(ASK)) ? s : null; }, 8000) || await chat.evaluate(readAsks);
    check(both.open.length === 1 && both.open[0].inDock && both.open[0].words.includes(ASK) && both.held === 1,
      'a question of Codex\'s own and an approval waiting at once: only the question is over the box and the approval is held back', both);
    check(both.rows.includes('Question'), 'the log keeps the question\'s Question row while it waits', both.rows);
    console.log(`  note  question and approval waiting ${JSON.stringify(both)}`);
    await cx.pointerAway(chat);
    await shot('cxst-5-ask-first', { features: ['codex-request-one-at-a-time'], part: EDITOR,
      expect: `A Codex conversation: your message "Write the monthly report.", then the turn's rows, including one named "Question". At the foot, one card only where the message box would be, with nothing under it but the Work locally strip: Codex's question "${ASK}" with its answers ISO 8601 and US. Not there: a second card, the command request "Create the report file" with Allow once and Deny, anywhere on the page.` });
    /* The question read at each width in a dark and a light theme, each width set by splitting the editor into the
       conversation's group and an empty group beside it. */
    const full = await chat.evaluate(() => innerWidth);
    const all = await page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const widthNear = (want) => until(() => chat.evaluate((n) => (Math.abs(innerWidth - n) <= 2 ? innerWidth : null), want).catch(() => null), 3000, 100);
    const pageAt = async (want) => {
      if (!want) { await single(); return widthNear(full); }
      let share = all > 0 ? Math.min(0.85, Math.max(0.1, want / all)) : 0.45;
      for (let i = 0; i < 4; i++) {
        await layout(share);
        if (await widthNear(want)) return true;
        const w = await chat.evaluate(() => innerWidth).catch(() => 0);
        if (w) share = Math.min(0.85, Math.max(0.1, share * want / w));
      }
      return false;
    };
    const themeWas = await call('const i = vscode.workspace.getConfiguration("workbench").inspect("colorTheme"); return { set: i ? i.globalValue : undefined };').catch(() => null);
    const setTheme = (name) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
    try {
      for (const [theme, kind] of ASK_THEMES) {
        await setTheme(theme);
        if (!check(!!(await until(() => chat.evaluate((k) => (document.body.classList.contains(k) ? true : null), kind).catch(() => null), 10000)),
          `the Codex page takes ${theme}`, await chat.evaluate(() => document.body.className).catch(() => null))) continue;
        for (const want of ASK_WIDTHS) {
          const sized = await pageAt(want);
          const wide = want || full;
          const where = `${want ? `${want}px` : `the editor's width, ${full}px`}, ${theme}`;
          if (!check(!!sized, `${where}: the Codex page is that wide`, await chat.evaluate(() => innerWidth).catch(() => null))) continue;
          await cx.pointerAway(chat);
          const r = await until(async () => { const x = await chat.evaluate(readAskFit); return x && Math.abs(x.page - wide) <= 2 && x.kind === kind && askFits(x) ? x : null; }, 5000, 100)
            || await chat.evaluate(readAskFit);
          console.log(`  note  question over the box, ${where}: ${JSON.stringify(r)}`);
          check(!!r && !!r.card && !!r.box && r.boxOut && Math.abs(r.card.left - r.box.left) <= 1 && Math.abs(r.card.right - r.box.right) <= 1,
            `${where}: the question takes the message box's place, the box out of the page, and has its left and right sides within 1px of where the box is`, r && { card: r.card, box: r.box, boxOut: r.boxOut, page: r.page });
          check(!!r && !!r.close && r.closeWhole && r.closeOwn, `${where}: the question's × is whole on the page with nothing over its middle`, r && { close: r.close, at: r.at, page: r.page });
          /* The row of the command whose approval is held back behind the question: its words have the room the row
             leaves them, whole words on each line, clear of Command and of the arrow at its right. */
          const row = await until(async () => { const x = commandRow(await chat.evaluate(readCallRows)); return x && Math.abs(x.page - wide) <= 2 && rowRoomy(x) ? x : null; }, 3000, 100)
            || commandRow(await chat.evaluate(readCallRows).catch(() => null));
          console.log(`  note  command row behind the question, ${where}: ${JSON.stringify(row)}`);
          check(rowRoomy(row), `${where}: the row of the command whose approval is held back behind the question breaks no word of the command across lines, the command has the room its row leaves it, and it crosses neither Command nor the arrow`,
            row && { lines: row.lines, summary: row.summary, room: row.room, textWidth: row.textWidth, overlaps: row.overlaps });
          if (want === 262) {
            const pointed = await pointAtRow(chat, until, COMMAND);
            check(copyClear(pointed), `${where}: with the pointer on that row, its Copy command is inside the row with nothing over its middle, clear of Command and of the arrow`, pointed && { copy: pointed.copy, parts: pointed.parts.filter((x) => x.seen).map((x) => `${x.part} ${x.left}-${x.right}`) });
            await cx.pointerAway(chat);
          }
          if (want === 262) {
            const look = { features: ['codex-request-one-at-a-time'], part: EDITOR,
              expect: `A Codex conversation whose page is 262px wide at the editor's left, in the ${theme} theme, an empty group beside it. At the foot, over Work locally and the message box, Codex's question "${ASK}" in a card exactly as wide as the message box under it, its left and right edges in line with the box's; in its top right corner the whole ×, with nothing over it; its answers ISO 8601 and US and their descriptions in full, wrapped rather than cut off. No card runs past the page's right side.` };
            if (kind === 'vscode-light') await shot('cxst-5c-ask-262-light', look);
            else await shot('cxst-5b-ask-262-dark', look);
          }
        }
      }
      /* The rows of other calls on a page 262 pixels wide, with no question over the box: rowRoomy for each, then
         copyClear with the pointer on each. */
      await post(cx.viewOf(callRowEvents(at), now));
      for (const [theme, kind] of ASK_THEMES) {
        await setTheme(theme);
        if (!check(!!(await until(() => chat.evaluate((k) => (document.body.classList.contains(k) ? true : null), kind).catch(() => null), 10000)),
          `the Codex page takes ${theme} again`, await chat.evaluate(() => document.body.className).catch(() => null))) continue;
        if (!check(!!(await pageAt(262)), `262px, ${theme}: the Codex page with the other calls' rows is that wide`, await chat.evaluate(() => innerWidth).catch(() => null))) continue;
        await cx.pointerAway(chat);
        const all = await until(async () => { const x = await chat.evaluate(readCallRows); return CALL_ROWS.every(([, w]) => rowRoomy(rowOf(x, w))) ? x : null; }, 5000, 100)
          || await chat.evaluate(readCallRows).catch(() => null);
        for (const [what, w] of CALL_ROWS) {
          const r = rowOf(all, w);
          console.log(`  note  ${what}'s row, 262px, ${theme}: ${JSON.stringify(r)}`);
          check(rowRoomy(r), `262px, ${theme}: the row of a ${what} breaks no word across lines, its words have the room the row leaves them, and they cross neither its state nor its arrow`,
            r ? { lines: r.lines, summary: r.summary, room: r.room, textWidth: r.textWidth, overlaps: r.overlaps } : { words: w, rows: (all || []).map((x) => x.words) });
        }
        for (const [what, w] of CALL_ROWS) {
          const pointed = await pointAtRow(chat, until, w);
          check(copyClear(pointed), `262px, ${theme}: with the pointer on the row of a ${what}, its Copy command is inside the row with nothing over its middle, clear of its state, its arrow and its exit code`,
            pointed ? { copy: pointed.copy, parts: pointed.parts.filter((x) => x.seen).map((x) => `${x.part} ${x.left}-${x.right}`) } : { words: w });
        }
        await cx.pointerAway(chat);
        const look = { features: ['codex-call-rows-narrow'], part: EDITOR,
          expect: `A Codex conversation whose page is 262px wide at the editor's left, in the ${theme} theme, an empty group beside it: rows "Read monthly-report.md" (its folder after it), "Searched for quarterly_total in src/reports", "Shell touch report.md" with No output at its right, "Shell python3 scripts/build_monthly_report.py …" and "Shell ls missing-report-folder" with Exit code 2 at its right, each on one line, its words cut short with an ellipsis where the row is too narrow for them, and what is at its right shown in full. No row has words broken one or two letters to a line, or running into what is at its right.` };
        if (kind === 'vscode-light') await shot('cxst-7b-rows-262-light', look);
        else await shot('cxst-7-rows-262-dark', look);
      }
    } finally {
      await single();
      await setTheme(themeWas ? themeWas.set : undefined).catch(() => {});
      await widthNear(full);
    }
    await post(cx.viewOf(askEvents(at, { answered: true }), now));
    const after = await until(async () => { const s = await chat.evaluate(readAsks); return s && s.open.length === 1 && /\bpermission\b/.test(s.open[0].cls) ? s : null; }, 8000) || await chat.evaluate(readAsks);
    check(after.open.length === 1 && /\bpermission\b/.test(after.open[0].cls) && after.open[0].words.includes('Create the report file') && after.held === 0,
      'the question answered: the approval\'s card, alone', after);
    console.log(`  note  approval after the question ${JSON.stringify(after)}`);
    await cx.pointerAway(chat);
    await shot('cxst-6-approval-next', { features: ['codex-request-one-at-a-time'], part: EDITOR,
      expect: 'The same conversation: the question answered, and one request card only, "Create the report file" with touch report.md, Allow once, Deny and Deny and stop the turn. Not there: the question\'s card with ISO 8601 and US.' });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readSettings, readForms, readAsks };
