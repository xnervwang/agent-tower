// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room a Claude Code or OpenCode page keeps under the row its log ends with and under a boxed row before a reply
 * (media/chat.js markLines and renderStatus, media/chat.css):
 *   - markLines marks the row the log ends with at rest, while nothing shows after it (data-log-end): a reply, a note
 *     or a grey line, a compaction's line, a failed reply, a turn's Interrupted row or its figures; not a call's row,
 *     a request waiting for its answer or your message, and nothing on a Codex page;
 *   - each of them has the same room under it, so that the conversation's end does not sit on the bar's fading strip;
 *   - under a call whose subagent's steps are not shown and an answered question's form, a reply's words are as far
 *     under the box as under an open call's box (claude-box-foot.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { el } = require('./codex-fake-page');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const PAGE = read('chat.js');
const CSS = read('chat.css');
const CHAT = rulesOf(CSS);
const FOOT = rulesOf(read('claude-box-foot.css'));
const GAPS = rulesOf(read('claude-log-gaps.css'));
const PAGES = 'body:not([data-agent="Codex"])';
const px = (v) => { const m = /^(-?[\d.]+)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : NaN; };

/* markLines on its own, on a page of agent `agent`: the log's rows `rows`, then the working line and the queue, as
   keepQueuedLast keeps them; `off` the page's parts turned off (body data-off). */
function marker(agent, rows, { status, queued, off = '' } = {}) {
  const from = PAGE.indexOf('  function markLines() {');
  const body = PAGE.slice(from, PAGE.indexOf('\n  }\n', from) + 4);
  const statusEl = el('div', '');
  statusEl.hidden = !status;
  const queuedEl = el('div', '');
  if (queued) queuedEl.append(el('div', 'msg user queued-msg'));
  const log = el('main', '');
  log.root = true;
  log.append(...rows, statusEl, queuedEl);
  Object.defineProperty(log, 'firstElementChild', { get: () => log.children[0] || null });
  for (const r of log.children) {
    r.hasAttribute = (k) => Object.prototype.hasOwnProperty.call(r.attrs, k);
    r.toggleAttribute = (k, on) => { if (on) r.attrs[k] = ''; else delete r.attrs[k]; return !!on; };
  }
  const document = { body: el('body', '') };
  if (off) document.body.dataset.off = off;
  const fn = new Function('document', 'log', 'earlierEl', 'statusEl', 'queuedEl', 'AGENT', 'P', 'cardRows', 'remarkRows',
    `${body}\nreturn markLines;`)(document, log, null, statusEl, queuedEl, agent, P, new WeakMap(), () => new Set());
  return { mark: fn, log, statusEl, queuedEl };
}
const row = (cls, id) => { const r = el('div', cls); r.dataset.id = id; return r; };
const user = (id) => row('msg user', id);
const reply = (id) => { const r = row('msg reply tl', id); r.append(el('div', 'reply-acts')); return r; };
const marks = (rows) => rows.filter((r) => r.hasAttribute('data-log-end')).map((r) => r.dataset.id);

test('the row the log ends with at rest is marked on a Claude Code or OpenCode page', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    for (const end of [reply('e'), row('notice level-local panel-note', 'e'), row('notice level-local', 'e'), row('compaction status-completed', 'e'),
      row('compaction status-failed', 'e'), row('notice turn-error tl state-error', 'e'), row('interrupted-row tl', 'e'), row('figures-row', 'e')]) {
      const rows = [user('u1'), reply('r1'), end];
      marker(agent, rows).mark();
      assert.deepEqual(marks(rows), ['e'], `${agent}: ${end.className}`);
    }
    for (const other of [row('tool tl', 't1'), row('permission tl', 'p1'), row('question tl', 'q1'), user('u2')]) {
      const rows = [user('u1'), reply('r1'), other];
      marker(agent, rows).mark();
      assert.deepEqual(marks(rows), [], `${agent}: not ${other.className}, nor the reply before it`);
    }
  }
});

test('nothing is marked while the working line or a queued message shows after the row', () => {
  const a = [user('u1'), reply('r1')];
  marker('Claude Code', a, { status: true }).mark();
  assert.deepEqual(marks(a), [], 'the working line');
  const b = [user('u1'), reply('r1')];
  marker('Claude Code', b, { queued: true }).mark();
  assert.deepEqual(marks(b), [], 'a queued message');
  const c = [user('u1'), reply('r1')];
  marker('Claude Code', c, { status: false, queued: false }).mark();
  assert.deepEqual(marks(c), ['r1'], 'the hidden working line and the empty queue are passed over');
});

test('the rows that show nothing after it are passed over', () => {
  const quiet = row('figures-row quiet', 'f1');
  const a = [user('u1'), row('compaction status-completed', 'c1'), quiet];
  marker('Claude Code', a).mark();
  assert.deepEqual(marks(a), ['c1'], "a quiet turn's figures");
  const hidden = row('tool tl', 't1');
  hidden.hidden = true;
  const b = [user('u1'), reply('r1'), hidden];
  marker('Claude Code', b).mark();
  assert.deepEqual(marks(b), ['r1'], 'a hidden row');
  const d = [user('u1'), reply('r1'), row('figures-row', 'f3')];
  marker('Claude Code', d, { off: 'cost turnFigures' }).mark();
  assert.deepEqual(marks(d), ['r1'], 'figures with the turn figures turned off');
});

test('the mark moves to the new end and a Codex page marks nothing', () => {
  const rows = [user('u1'), reply('r1')];
  const m = marker('OpenCode', rows);
  m.mark();
  const u2 = user('u2');
  u2.hasAttribute = () => false;
  u2.toggleAttribute = () => false;
  m.log.children.splice(2, 0, u2);
  u2.parent = m.log;
  m.mark();
  assert.ok(!rows[1].hasAttribute('data-log-end'), 'the reply is no longer the end');
  const cx = [user('u1'), reply('r1')];
  marker('Codex', cx).mark();
  assert.deepEqual(marks(cx), [], 'Codex');
});

test('renderStatus marks the rows again as the working line shows or hides, not each time it paints', () => {
  const from = PAGE.indexOf('  function renderStatus() {');
  const body = PAGE.slice(from, PAGE.indexOf('\n  }\n', from));
  const sets = body.match(/statusEl\.hidden = /g) || [];
  const again = body.match(/statusEl\.hidden = [^\n]+\n\s*if \(was !== statusEl\.hidden && !resetting\) markLines\(\);/g) || [];
  assert.ok(sets.length > 0);
  assert.equal(again.length, sets.length, 'each place it shows or hides the line');
  assert.equal((body.match(/const was = statusEl\.hidden;/g) || []).length, sets.length, 'from what it was before');
});

test('the room under the end is the same under each, clear of the bar\'s fading strip', () => {
  const fade = px(/\n {2}--fade: ([^;]+);/.exec(CSS)[1]);
  assert.equal(fade, 24, 'the bar keeps the log 24px over the box (chat.css #bottom)');
  const sel = `${PAGES} #log > [data-log-end]:not(#status)`;
  const room = px(of(CHAT, sel)['margin-bottom']);
  assert.ok(room > 0, `${room}px over the strip`);
  /* Over every rule that gives a row that can end the log its own room under it, such as the note's (claude-log-gaps.css). */
  for (const own of [`${PAGES} #log > .notice.level-local.panel-note`]) {
    assert.ok(compare(specificity(sel), specificity(own)) > 0, own);
  }
  const lines = CSS.split('\n').filter((l) => /data-log-end/.test(l) && /\{\s*$/.test(l));
  assert.equal(lines.length, 1, 'one rule, the same room for every row it marks');
  assert.ok(lines.every((l) => !/:last-child|:has\(~|:has\(\+/.test(l)), 'no rule asks a row about the rows after it');
});

test('under a subagent\'s call or an answered question\'s form a reply\'s words are as far down as under an open call\'s box', () => {
  const KINDS = ':is(.tool.has-prompt:not(:has(> .child:not([hidden]))), body.hide-subagents .tool.has-prompt.sub-fold, .question.settled)';
  const sel = `${PAGES} ${KINDS}[data-next="reply"]:not(:has(+ .msg.reply.remark))`;
  const open = of(FOOT, `${PAGES} .tool.open:not(.has-prompt)[data-next="reply"]:not(:has(+ .msg.reply.remark))`)['padding-bottom'];
  assert.equal(of(CHAT, sel)['padding-bottom'], open, 'the open call\'s room');
  assert.equal(px(open), 14.5);
  const every = ':is(.tool.open:not(.has-prompt), .tool.has-prompt:not(:has(> .child:not([hidden]))), body.hide-subagents .tool.has-prompt.sub-fold, .question.settled)[data-next="reply"]';
  assert.equal(of(CHAT, every)['padding-bottom'], '20px', 'a Codex page keeps chat.css\'s 20px');
  assert.ok(compare(specificity(sel), specificity(every)) > 0, 'over it');
});
