// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How much room the working line takes at the log's end, compared with the room the log keeps there after the turn
 * (media/chat.css): when the line goes away at the turn's end with the log scrolled to its end, the log's height stays
 * the same, so that the turn's rows stay where they were, as the Claude Code panel puts its row of Copy and Bookmark in
 * its spinner row's place. On a Claude Code or OpenCode page the plain line under a reply takes the 16px the reply
 * keeps under it at rest (data-log-end), and its other looks (a retry's note under it, compacting) keep their words
 * where the plain line has them against the rows over it, 10px higher than under any other row, so that a note or a
 * compaction coming and going moves the line's words and those rows together. The line ends where the log's rows end,
 * never reaching into the bar under them. On a Codex page the turn's figures that replace the line take up the same
 * room as the line, and a reply that ends its turn, whose time line carries the figures, keeps under it, at rest, the
 * room the line took.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const sheet = (f) => css.rulesOf(fs.readFileSync(path.join(MEDIA, f), 'utf8'));
const CHAT = sheet('chat.css');
const ROOM = sheet('claude-reply-room.css');
const GAPS = sheet('claude-log-gaps.css');
const NOTE = sheet('retry-note.css');
const HINT = sheet('claude-stop-hint.css');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const NOT_CODEX = 'body:not([data-agent="Codex"])';
const LINE = 'body #log > #status';
const UNDER = `${NOT_CODEX} #log > .msg.reply:not(.remark):not([hidden]) + #status`;
/* The same line with a reply's row between them that is kept out of sight until its first words are drawn. */
const PAST_HIDDEN = (sel) => sel.replace(' + #status', ' + .msg.reply[hidden] + #status');
const PLAIN = `${UNDER}:not([data-retry-note]):not([data-compacting])`;
const RETRY = `${UNDER}[data-retry-note]:not([data-compacting])`;
const COMPACT = `${UNDER}[data-compacting]`;
const CODEX_LINE = 'body[data-agent="Codex"] #log > #status';
const px = (v) => parseFloat(v);

/* A margin shorthand's four sides in pixels, [top, right, bottom, left]. */
function sides(v) {
  const p = String(v).split(/\s+/).map((x) => parseFloat(x));
  return [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]];
}
/* The line as `extra` (a rule's declarations) sets it over chat.css's own: its top margin, min-height and
   bottom margin, in pixels. */
function lineWith(extra) {
  const base = css.of(CHAT, LINE);
  const [top, , bottom] = sides(base.margin);
  return { top: 'margin-top' in extra ? px(extra['margin-top']) : top, height: px(extra['min-height'] || base['min-height']),
    bottom: 'margin-bottom' in extra ? px(extra['margin-bottom']) : bottom };
}

test('the working line is a row 24px high, 4px under the row before it', () => {
  assert.deepEqual(css.of(CHAT, LINE), { 'min-height': '24px', margin: '4px 0 0' });
});

test("under a reply the plain line takes the 16px the reply keeps under it after the turn, so the turn's rows do not move when the line goes", () => {
  assert.deepEqual(css.of(CHAT, PLAIN), { 'min-height': '20px', 'margin-top': '-4px' });
  assert.ok(css.compare(css.specificity(PLAIN), css.specificity(LINE)) > 0, "over the line's own room");
  const l = lineWith(css.of(CHAT, PLAIN));
  const rest = px(css.of(CHAT, `${NOT_CODEX} #log > [data-log-end]:not(#status)`)['margin-bottom']);
  assert.equal(l.top + l.height + l.bottom, 16);
  assert.equal(l.top + l.height + l.bottom, rest, "while the turn runs, the line takes the room the reply keeps at its end afterwards");
  /* While the turn runs, the reply ends with the row Copy and Bookmark keep (claude-reply-room.css), with nothing
     under it, the same as at rest. */
  const reply = 'body:not([data-agent="Codex"]) .msg.reply.tl:is([data-acts-room], .last-reply)';
  assert.equal(css.of(ROOM, reply)['padding-bottom'], '0');
  assert.equal(css.of(ROOM, reply)['--acts-below'], '0px');
  assert.equal(css.of(ROOM, `${reply} > .meta`).margin, 'var(--acts-gap) var(--meta-end) calc(var(--acts-below) + var(--line-room, 0px)) 0');
  /* A row 20px high holds the line's words (the log's line-height of 1.5 at the chat's 13px font) and the Esc to stop
     hint. */
  assert.equal(css.of(CHAT, '#log')['line-height'], '1.5');
  assert.ok(13 * 1.5 <= l.height);
  assert.equal(css.of(HINT, 'body[data-agent="Claude Code"] #status.working .stop-hint').height, 'calc(var(--vscode-chat-font-size, 13px) * 1.5)');
  /* A reply other than a remark is marked as the log's end at rest, and the rows are marked again when the line shows
     or hides. */
  assert.ok(PAGE.includes("const rests = !!c && ((c.contains('msg') && c.contains('reply') && !c.contains('remark'))"));
  assert.ok(PAGE.includes('if (was !== statusEl.hidden && !resetting) markLines();'));
});

test("under a reply, in each of the line's looks its words sit 10px higher relative to the rows above, and the line ends where the log's rows end", () => {
  /* The distance from the reply's end to the middle of the line's first line: half a plain row, or, with a retry's
     note under it, the note's top padding plus half its line (retry-note.css: the row keeps 0.175 of the chat's size
     over its words, on lines 1.5 of it). Both come to 12px, as in a plain 24px row. */
  const NOTE_LINE = 'body:not([data-agent="Codex"]) #log > #status[data-retry-note]';
  assert.equal(css.of(NOTE, NOTE_LINE)['padding-block'], '0.175em');
  const noteMiddle = 0.175 * 13 + (13 * 1.5) / 2;
  assert.ok(Math.abs(noteMiddle - 12) < 0.1);
  const plainBase = lineWith({}), plain = lineWith(css.of(CHAT, PLAIN));
  const middle = (l) => l.top + l.height / 2;
  assert.equal(middle(plainBase) - middle(plain), 10, 'the plain line');
  const retryBase = lineWith({}), retry = lineWith(css.of(CHAT, RETRY));
  assert.equal(retryBase.top - retry.top, 10, 'with a retry\'s note under it');
  assert.ok(Math.abs((retry.top + noteMiddle) - middle(plain)) < 0.1, "the words where the plain line has them, as the note comes and goes");
  const compactBase = px(css.of(GAPS, `${NOT_CODEX} #log > #status[data-compacting]`)['margin-top']);
  assert.equal(compactBase, 11, 'claude-log-gaps.css puts a compacting line 11px under any other row');
  assert.equal(compactBase - px(css.of(CHAT, COMPACT)['margin-top']), 10, 'while it compacts');
  for (const sel of [RETRY, COMPACT]) {
    assert.ok(css.compare(css.specificity(sel), css.specificity(`${NOT_CODEX} #log > #status[data-compacting]`)) > 0, `${sel} over claude-log-gaps.css`);
    assert.ok(css.compare(css.specificity(sel), css.specificity(NOTE_LINE)) > 0, `${sel} over retry-note.css`);
  }
  /* None of them reaches into the bar under the log: no rule gives the line a bottom margin below 0. */
  for (const r of [...CHAT, ...GAPS, ...NOTE]) {
    if (!/#status(?![\w-])[^ >+~]*$/.test(r.selector)) continue;
    const b = 'margin-bottom' in r.decl ? px(r.decl['margin-bottom']) : 'margin' in r.decl ? sides(r.decl.margin)[2] : 0;
    assert.ok(b >= 0, `${r.selector} reaches ${b}px into the bar`);
  }
});

test("the retry or compaction line under your message keeps its own room", () => {
  assert.equal(css.of(GAPS, `${NOT_CODEX} #log > .msg.user + #status[data-retry-note]`)['margin-top'], '12.75px');
  assert.ok(![PLAIN, RETRY, COMPACT].some((s) => s.includes('.msg.user')));
});

test("a reply's row kept out of sight until its first words are drawn is passed over: the line keeps the look of the row shown before it", () => {
  /* paintUnwritten hides the row with its hidden attribute while it waits for its words. */
  assert.ok(PAGE.includes("const hide = (!!heldAs(entry) && !!entry.full && !entry.rendered) || entry.item.hidden === true;"));
  assert.ok(PAGE.includes('entry.el.hidden = hide;'));
  /* Under a hidden reply right after your message the line keeps the room it has under your message, rather than a
     reply's 12px less, which would scroll a log at its end up and then down again as the reply's words come. */
  for (const sel of [PLAIN, RETRY, COMPACT]) {
    assert.ok(sel.includes('.msg.reply:not(.remark):not([hidden]) +'), `${sel}: a hidden reply is not the one the line is under`);
    assert.deepEqual(css.of(CHAT, PAST_HIDDEN(sel)), css.of(CHAT, sel), `${sel}: the same past a hidden reply after a shown one`);
    assert.ok(css.compare(css.specificity(PAST_HIDDEN(sel)), css.specificity(LINE)) > 0);
  }
  const UNDER_YOURS = `${NOT_CODEX} #log > .msg.user + #status[data-retry-note]`;
  assert.deepEqual(css.of(GAPS, PAST_HIDDEN(UNDER_YOURS)), css.of(GAPS, UNDER_YOURS), 'the retrying line under your message, past a hidden reply');
  const plainBase = lineWith({});
  assert.equal(plainBase.top + plainBase.height + plainBase.bottom, 28, 'under your message the line takes 28px, a hidden reply after it or not');
});

test("on a Codex page the turn's figures take up the same room as the line they replace", () => {
  assert.deepEqual(css.of(CHAT, CODEX_LINE), { 'min-height': '20px' });
  assert.ok(css.compare(css.specificity(CODEX_LINE), css.specificity(LINE)) > 0);
  const l = lineWith(css.of(CHAT, CODEX_LINE));
  /* The figures' row: 4px up into the row before it, 8px under it, and its line 20px high at the chat's 13px. */
  const [ft, , fb] = sides(css.of(CHAT, '.figures-row').margin);
  assert.deepEqual([ft, fb], [-4, 8]);
  assert.equal(l.top + l.height + l.bottom, ft + 20 + fb);
  assert.ok(PAGE.includes("entry.row = el('div', 'figures-row');"));
});

test("on a Codex page a reply that ends its turn keeps, at rest, the room the line under it took, so the log does not move when the line goes", () => {
  const l = lineWith(css.of(CHAT, CODEX_LINE));
  const REST = 'body[data-agent="Codex"] #log > .msg.reply[data-log-end]:not(.remark)';
  assert.equal(px(css.of(CHAT, REST)['margin-bottom']), l.top + l.height + l.bottom, "the reply's bottom margin at rest is the line's 24px");
  assert.equal(l.top + l.height + l.bottom, 24);
  /* The reply has no bottom margin of its own on a Codex page that the room would replace. */
  for (const r of CHAT) {
    if (r.selector === REST || !/\.msg\.reply(?:\.tl)?(?::not\([^)]*\))*$/.test(r.selector) || /not\(\[data-agent="Codex"\]\)/.test(r.selector)) continue;
    assert.ok(!('margin-bottom' in r.decl) && !('margin' in r.decl), `${r.selector} sets a reply's margin`);
  }
  /* The page marks the log's end on every agent's page, Codex's included, from the same rows. */
  const at = PAGE.indexOf("const figuresOff = String(document.body.dataset.off || '').split(' ').includes('turnFigures');");
  const gate = PAGE.lastIndexOf("if (AGENT !== 'Codex') {", at);
  const closed = PAGE.lastIndexOf('    }\n    {\n', at);
  assert.ok(at > 0 && closed > gate, 'the log-end marks are set on Codex\'s page too');
});
