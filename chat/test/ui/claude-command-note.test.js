// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code and OpenCode pages use the Claude Code panel's note style (media/claude-command-note.css, media/chat.js
 * fillOther and notesOnly): a command response such as /rename's "Session renamed to: ..." appears as a short dash
 * followed by small, muted text, with no time, delay or figures below the turn; when the text of /clear was not sent,
 * the line below it uses the same note style, and /clear appears as a user message with no fork, rewind or edit action
 * (showRewind; index.js nothingToFork). And a message the program recorded as a command it ran has its name in the
 * command font before the page knows the program's commands (media/page-extras.js sentCommandName, chat.js userWords).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/page-extras.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'media', 'claude-command-note.css'), 'utf8');
const P = 'body:not([data-agent="Codex"]) .notice.level-local.note-form';

/* The declarations of the rule whose selector is `sel`. */
function rule(sel) {
  const i = css.indexOf(`\n${sel} {`);
  assert.ok(i >= 0, `a rule ${sel}`);
  return css.slice(i + sel.length + 3, css.indexOf('}', i)).replace(/\s+/g, ' ').trim();
}

test('a note\'s text is indented 20px, at 12/13 of the chat font size with a 1.5 line height, in the quiet text colour, 3.5px under your message and 21px above the next', () => {
  assert.equal(rule(P), 'position: relative; margin: 3.5px 0 21px; padding-left: 20px; font-size: calc(var(--vscode-chat-font-size, 13px) * 12 / 13); line-height: 1.5; color: var(--at-ink-quiet);');
});

test('a short dash 3px in, 7px long and 1.5px thick, level with the middle of the first line', () => {
  assert.equal(rule(`${P}::before`), 'content: ""; position: absolute; left: 3px; top: calc(var(--vscode-chat-font-size, 13px) * 12 / 13 * 0.75 - 0.75px); width: 7px; height: 0; border-top: 1.5px solid currentColor;');
});

test('a note in columns has its first line quiet and the rest in the text\'s colour', () => {
  assert.equal(rule(`${P}[data-note-form="columns"]`), 'color: var(--at-fg);');
  assert.equal(rule(`${P}[data-note-form="columns"]::first-line`), 'color: var(--at-ink-quiet);');
});

test('the line under a /clear has 5px over and under its words, the dash moved down with them, and is not pulled up', () => {
  assert.equal(rule(`${P}.cleared-note`), 'margin-top: 6.5px; padding-top: 5px; padding-bottom: 5px;');
  assert.equal(rule(`${P}.cleared-note::before`), 'top: calc(5px + var(--vscode-chat-font-size, 13px) * 12 / 13 * 0.75 - 0.75px);');
});

test('the sheet comes after chat.css, whose rules for a command\'s line it replaces, and before the page\'s last sheet', () => {
  assert.ok(at('chat.css') >= 0 && at('chat.css') < at('claude-command-note.css'));
  assert.ok(at('claude-command-note.css') < at('claude-view-under.css'));
});

test('the page hands a command\'s line to claude-command-note.js, and stamps only a line of no kind', () => {
  assert.match(PAGE, /const noted = NEW_LOOK && AGENT !== 'Codex' && CN \? CN\.kindOf\(item\) : '';\n\s*if \(CN\) CN\.paint\(entry, item, noted, \{ el, actButton, stamp \}\);\n\s*if \(!noted\) \{\n\s*entry\.lineTime\.hidden = rewound;\n\s*if \(!rewound\) stampIn\(entry\.lineTime, item\);\n\s*\}/);
  assert.match(PAGE, /const CN = AGENT !== 'Codex' && window\.ClaudeCommandNote \? window\.ClaudeCommandNote : null;/);
  assert.ok(at('page-extras.js') < at('claude-command-note.js') && at('claude-command-note.js') < at('chat.js'), 'after page-extras.js, before chat.js');
});

/* ---- claude-command-note.js on a DOM of its own ---- */
function dom() {
  const make = (tag) => {
    const n = { tagName: tag.toUpperCase(), children: [], attrs: {}, dataset: {}, hidden: false, textContent: '', title: '', parentElement: null,
      classList: { set: new Set(), toggle(c, on) { if (on === undefined) on = !this.set.has(c); if (on) this.set.add(c); else this.set.delete(c); return on; }, contains(c) { return this.set.has(c); }, add(c) { this.set.add(c); } },
      setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; if (k === 'title') this.title = ''; },
      append(...kids) { for (const k of kids) { if (k.parentElement) k.remove(); k.parentElement = this; this.children.push(k); } },
      remove() { const p = this.parentElement; if (p) p.children.splice(p.children.indexOf(this), 1); this.parentElement = null; },
      get lastElementChild() { return this.children[this.children.length - 1] || null; },
      get nextElementSibling() { const p = this.parentElement; return p ? p.children[p.children.indexOf(this) + 1] || null : null; } };
    return n;
  };
  const el = (tag, cls) => { const n = make(tag); for (const c of String(cls || '').split(' ').filter(Boolean)) n.classList.add(c); return n; };
  const actButton = (cls, name, label) => { const b = el('button', `reply-act ${cls}`); b.title = label; b.setAttribute('aria-label', label); return b; };
  const row = el('div', 'notice level-local');
  const time = el('span', 'time');
  const body = el('span', 'notice-text');
  row.append(time, body);
  return { entry: { el: row, lineTime: time, lineBody: body }, d: { el, actButton, stamp: (ms) => `stamp ${ms}` }, el };
}

test('a note the program gives has its time as the panel stamps a reply, the full one in its title, and a Copy message button under its words', () => {
  const CN = require('../../media/claude-command-note.js');
  const at0 = new Date(2026, 11, 17, 10, 33, 5).getTime();
  const item = { otherKind: 'localCommand', noteForm: 'note', state: 'done', at: at0, text: 'Session renamed to: x' };
  assert.equal(CN.kindOf(item), 'note');
  const { entry, d, el } = dom();
  entry.el.append(el('span', 'elapsed'));
  entry.el.children.splice(entry.el.children.indexOf(entry.lineTime) + 1, 0, entry.el.children.pop());
  CN.paint(entry, item, CN.kindOf(item), d);
  const row = entry.el;
  assert.ok(row.classList.contains('note-form') && row.classList.contains('said-note') && !row.classList.contains('cleared-note'));
  assert.equal(row.dataset.noteForm, 'note');
  assert.equal(entry.lineTime.hidden, false);
  assert.equal(entry.lineTime.textContent, '10:33 AM');
  assert.equal(entry.lineTime.title, `stamp ${at0}`);
  assert.ok(!row.children.some((c) => c.classList.contains('elapsed')), 'no delay after it');
  const acts = row.lastElementChild;
  assert.ok(acts === entry.noteActs && acts.classList.contains('reply-acts') && acts.classList.contains('note-acts'));
  const copy = acts.children[0];
  assert.deepEqual([acts.children.length, copy.classList.contains('reply-copy'), copy.title, copy.attrs['aria-label'], copy.dataset.words, copy.dataset.name],
    [1, true, 'Copy message', 'Copy message to clipboard', 'Copy message', 'Copy message to clipboard']);
  CN.paint(entry, item, CN.kindOf(item), d);
  assert.equal(row.children.filter((c) => c.classList.contains('note-acts')).length, 1, 'painted again, still one row');
});

test('the line under a /clear has no time and no Copy, and a line of no kind loses what a note had', () => {
  const CN = require('../../media/claude-command-note.js');
  const cleared = { otherKind: 'localCommand', noteForm: 'note', cleared: true, state: 'done', at: 5 };
  assert.equal(CN.kindOf(cleared), 'cleared');
  const { entry, d } = dom();
  CN.paint(entry, cleared, 'cleared', d);
  assert.ok(entry.el.classList.contains('cleared-note') && entry.el.classList.contains('note-form') && !entry.el.classList.contains('said-note'));
  assert.equal(entry.lineTime.hidden, true);
  assert.equal(entry.noteActs, undefined);
  const note = { otherKind: 'localCommand', noteForm: 'note', state: 'done', at: 5 };
  CN.paint(entry, note, 'note', d);
  CN.paint(entry, { otherKind: 'localCommand', state: 'done', at: 5 }, '', d);
  assert.ok(!entry.el.classList.contains('note-form') && !entry.el.classList.contains('said-note') && entry.el.dataset.noteForm === undefined && entry.noteActs === null);
  assert.equal(CN.kindOf({ otherKind: 'localCommand', noteForm: 'note', state: 'error' }), '', 'not what a command wrote as an error');
  assert.equal(CN.kindOf({ otherKind: 'localCommand', noteForm: 'note', level: 'warning' }), '', 'nor a warning');
  assert.equal(CN.kindOf({ otherKind: 'codeRewind', noteForm: 'note' }), '', 'nor another kind of line');
});

test('a note\'s time and Copy are in a 24px row 3px under its words, the time at its right in the stamp\'s size and the quiet ink, shown on pointing or under the last reply', () => {
  assert.equal(rule('body:not([data-agent="Codex"]) .notice.level-local.said-note'), 'margin-bottom: -6px;');
  assert.equal(rule('body:not([data-agent="Codex"]) .notice.said-note > .reply-acts'), 'height: 24px; margin-top: 3px; white-space: normal;');
  assert.equal(rule('body:not([data-agent="Codex"]) .notice.said-note > .reply-acts > .reply-act'), 'margin-block: 0;');
  assert.equal(rule('body:not([data-agent="Codex"]) .notice.said-note > .time'), 'position: absolute; right: 0; bottom: 0; margin: 0; font-family: inherit; font-size: calc(var(--vscode-chat-font-size, 13px) * 0.85); line-height: 24px; color: var(--at-ink-quiet);');
  assert.match(css, /\.notice\.said-note > \.time,\nbody:not\(\[data-agent="Codex"\]\) \.notice\.said-note > \.reply-acts > \.reply-act \{\n {2}opacity: 0;\n\}/);
  assert.match(css, /\.notice\.said-note:is\(:hover, :focus-within, \.last-reply\) > \.time,\nbody:not\(\[data-agent="Codex"\]\) \.notice\.said-note:is\(:hover, :focus-within, \.last-reply\) > \.reply-acts > \.reply-act \{\n {2}opacity: 1;\n\}/);
  const tail = fs.readFileSync(path.join(ROOT, 'media', 'claude-reply-tail.css'), 'utf8');
  assert.match(tail, /body:not\(\[data-agent="Codex"\]\) :is\(\.msg\.reply, \.notice\.said-note\) > \.reply-acts > \.reply-copy > \.codicon-copy::before \{/, 'the reply\'s Copy button and icon');
  assert.match(PAGE, /const said = \(c\) => \(c\.contains\('msg'\) && c\.contains\('reply'\) && !c\.contains\('narration'\)\) \|\| c\.contains\('said-note'\);/, 'a note is a reply to markLines');
  assert.match(PAGE, /act\.title = act\.dataset\.words \|\| REPLY_COPY; act\.setAttribute\('aria-label', act\.dataset\.name \|\| REPLY_COPY_NAME\);/, 'Copy message gets its words back after it copied');
});

test('a note\'s time is the hour on a twelve-hour clock and the minutes', () => {
  assert.equal(X.noteTime(new Date(2026, 11, 17, 10, 33, 59).getTime()), '10:33 AM');
  assert.equal(X.noteTime(new Date(2026, 11, 17, 0, 5).getTime()), '12:05 AM');
  assert.equal(X.noteTime(new Date(2026, 11, 17, 18, 7).getTime()), '6:07 PM');
  assert.equal(X.noteTime(0), '');
  assert.equal(X.noteTime(undefined), '');
});

test('a turn whose command the program answered with a note shows no figures, as one that only compacted', () => {
  assert.match(PAGE, /if \(it\.kind !== 'compaction' && !\(it\.kind === 'other' && \(it\.otherKind === 'promptBlocked' \|\| \(it\.otherKind === 'localCommand' && \(!!it\.noteForm \|\| it\.commandAnswer === true \|\| it\.commandResult === true\)\)\)\)\) return false;/);
});

test('the /clear a new session shows offers nothing to fork, rewind or edit, and the session still has nothing to fork', () => {
  assert.match(PAGE, /if \(entry\.item && entry\.item\.cleared === true\) \{\n\s*for \(const b of \[entry\.rewindBtn, entry\.forkBtn, entry\.menuBtn, entry\.editBtn\]\) if \(b\) b\.hidden = true;\n\s*return;\n\s*\}/);
  assert.match(INDEX, /c\.state\.items\.some\(\(it\) => \(it\.kind === 'user' && it\.cleared !== true\) \|\| it\.kind === 'text'\)/);
  assert.match(PANEL, /clearedLines\(words, note\) \{\n\s*const t = String\(note \|\| ''\)\.trim\(\);\n\s*if \(t\) this\.dispatch\(\{ type: 'ui\.cleared', words: String\(words \|\| ''\), note: t, at: this\.now\(\) \}\);/);
});

test('a message the program recorded as a command it ran gives its name whether or not the lists have it', () => {
  assert.equal(X.sentCommandName('/p9-zz words', [[], []], true), '/p9-zz');
  assert.equal(X.sentCommandName('/p9-zz words', [[], []]), '', 'not without the record');
  assert.equal(X.sentCommandName('/p9-zz words', [[], []], 'yes'), '', 'only for true');
  assert.equal(X.sentCommandName('no slash', [[], []], true), '', 'a message with no name gives none');
  assert.match(PAGE, /entry\.body\.replaceChildren\(\.\.\.userWords\(item\.text, true, item\.command === true\)\);/);
  assert.match(PAGE, /X\.sentCommandName\(s, \[commands, hostCommands\], recorded\)/);
});

test('a command\'s answer in no form is drawn as a reply of its own: its time and Copy as a note\'s, no note form', () => {
  const CN = require('../../media/claude-command-note.js');
  const item = { otherKind: 'localCommand', commandAnswer: true, state: 'done', at: new Date(2026, 11, 17, 9, 4).getTime(), text: 'Estimated cost: $0.04' };
  assert.equal(CN.kindOf(item), 'answer');
  const { entry, d } = dom();
  CN.paint(entry, item, 'answer', d);
  const row = entry.el;
  assert.ok(row.classList.contains('command-answer') && row.classList.contains('said-note') && !row.classList.contains('note-form'));
  assert.equal(row.dataset.noteForm, undefined);
  assert.equal(entry.lineTime.textContent, '9:04 AM');
  assert.equal(entry.noteActs.children[0].title, 'Copy message');
  assert.equal(CN.kindOf({ ...item, noteForm: 'note' }), 'note', 'a note is a note');
});

test('its words are a reply\'s, 20px in, as far under your message as a reply\'s, after a dash in the quiet ink level with their first line, and its turn has no figures', () => {
  assert.equal(rule('body:not([data-agent="Codex"]) .notice.level-local.command-answer'), 'position: relative; margin-top: 0; padding: 14.5px 0 0 20px; font-size: var(--vscode-chat-font-size, 13px); line-height: 1.5; color: var(--at-ink-read);');
  assert.equal(rule('body:not([data-agent="Codex"]) .notice.level-local.command-answer::before'), 'content: ""; position: absolute; left: 3px; top: calc(14.5px + var(--vscode-chat-font-size, 13px) * 0.75 - 0.75px); width: 7px; height: 0; border-top: 1.5px solid var(--at-ink-quiet);');
  assert.match(PAGE, /it\.otherKind === 'localCommand' && \(!!it\.noteForm \|\| it\.commandAnswer === true \|\| it\.commandResult === true\)/);
});

test('an answer shows its lines without the spaces they start with, as the panel\'s Markdown does, the spaces between words kept; a note as said', () => {
  const CN = require('../../media/claude-command-note.js');
  assert.equal(CN.shown('answer', 'Usage by model:\n    claude-x:  1.0k input\nTotal:   3s'), 'Usage by model:\nclaude-x:  1.0k input\nTotal:   3s');
  assert.equal(CN.shown('note', '  Session renamed to: x'), '  Session renamed to: x');
  assert.equal(CN.shown('', '  x'), '  x');
  assert.match(PAGE, /else entry\.lineBody\.replaceChildren\(\.\.\.\(CN \? CN\.words\(noted, item, said, spans, el\) : spans\(said\)\)\);/);
});

test('a note_and_more splits its first paragraph at its first " · ": the text before it ends in a no-break space and "· ", and the rest of the paragraph goes into its more part', () => {
  assert.deepEqual(X.noteMoreParts('Set model to Sonnet · it is cheaper\nfor this session\n\nUse /model to change it'),
    { head: 'Set model to Sonnet · ', more: 'it is cheaper\nfor this session', rest: '\n\nUse /model to change it' });
  assert.deepEqual(X.noteMoreParts('One · two · three'), { head: 'One · ', more: 'two · three', rest: '' }, 'at the first one');
  assert.equal(X.noteMoreParts('No separator here'), null);
  assert.equal(X.noteMoreParts('First paragraph\n\nlater · not this one'), null, 'only in the first paragraph');
  assert.equal(X.noteMoreParts('Tight·dot'), null, 'only with a space either side');
});

test('the page draws a note_and_more\'s more in a span of its own in the reading ink; other notes and answers as they are', () => {
  const CN = require('../../media/claude-command-note.js');
  const { el } = dom();
  const spans = (t) => [{ text: t }];
  const item = { otherKind: 'localCommand', noteForm: 'note_and_more', state: 'done' };
  const out = CN.words('note', item, 'Done · and more words', spans, el);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { text: 'Done · ' });
  assert.ok(out[1].classList.contains('note-more'));
  assert.deepEqual(out[1].children.map((c) => c.text), ['and more words']);
  assert.deepEqual(CN.words('note', { ...item, noteForm: 'note' }, 'Done · and more', spans, el), [{ text: 'Done · and more' }], 'a note in the form note keeps its separator');
  assert.deepEqual(CN.words('answer', { otherKind: 'localCommand', commandAnswer: true }, '  a · b', spans, el), [{ text: 'a · b' }], 'an answer is not split');
  assert.equal(rule('body:not([data-agent="Codex"]) .notice.note-form[data-note-form="note_and_more"] .note-more'), 'color: var(--at-ink-read);');
});
