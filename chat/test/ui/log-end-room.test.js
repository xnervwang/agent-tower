// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room a Claude Code or OpenCode page leaves under the last row of its log, and under a boxed row before a reply
 * (media/chat.js markLines and renderStatus, media/chat.css):
 *   - at rest, with nothing shown after it, markLines marks the last row with data-log-end. That row can be a reply, a
 *     note or a grey line, a compaction's line, a failed reply, a turn's Interrupted row or its figures, but never a
 *     call's row, a request waiting for its answer or your message; a Codex page marks its rows the same way;
 *   - every row it marks gets the same room under it, so the end of the conversation does not sit on the bar's
 *     fading strip; on a Codex page only a reply gets room, the working line's (turn-end-room.test.js);
 *   - after a call whose subagent's steps are hidden, and after an answered question's form, a reply's words start as
 *     far below the box as after an open call's box (claude-box-foot.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { el } = require('./codex-fake-page');
/* The log's rows as the page walks them (media/chat.js LB). */
const { logRows } = require('./log-rows');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const PAGE = chatText.script();
const CSS = chatText.style();
const CHAT = rulesOf(CSS);
const FOOT = rulesOf(read('claude-box-foot.css'));
const GAPS = rulesOf(read('claude-log-gaps.css'));
const PAGES = 'body[data-look="panel"]';
const px = (v) => { const m = /^(-?[\d.]+)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : NaN; };

/* markLines run on its own on a page of agent `agent`, over a log of `rows` followed by the working line and the
   queue (the order keepQueuedLast keeps them in); `off` lists the page's parts turned off (body data-off). */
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
  const fn = new Function('document', 'log', 'earlierEl', 'statusEl', 'queuedEl', 'AGENT', 'P', 'cardRows', 'remarkRows', 'LB',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${body}\nreturn markLines;`)(document, log, null, statusEl, queuedEl, agent, P, new WeakMap(), () => new Set(), logRows(log));
  return { mark: fn, log, statusEl, queuedEl };
}
const row = (cls, id) => { const r = el('div', cls); r.dataset.id = id; return r; };
const user = (id) => row('msg user', id);
const reply = (id) => { const r = row('msg reply tl', id); r.append(el('div', 'reply-acts')); return r; };
const marks = (rows) => rows.filter((r) => r.hasAttribute('data-log-end')).map((r) => r.dataset.id);

test('on a Claude Code or OpenCode page the last row of a log at rest is marked', () => {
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
      assert.deepEqual(marks(rows), [], `${agent}: neither ${other.className} nor the reply before it is marked`);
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

test('rows that show nothing are skipped when finding the end', () => {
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
  assert.deepEqual(marks(d), ['r1'], 'a figures row while turn figures are turned off');
});

test('data-log-end moves to the new last row, and a Codex page marks its last row too', () => {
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
  assert.deepEqual(marks(cx), ['r1'], 'Codex');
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

test('every row that can end the log gets the same room under it, clear of the bar\'s fading strip', () => {
  const fade = px(/\n {2}--fade: ([^;]+);/.exec(CSS)[1]);
  assert.equal(fade, 24, 'the bar keeps the log 24px over the box (chat.css #bottom)');
  const sel = `${PAGES} #log > [data-log-end]:not(#status)`;
  const room = px(of(CHAT, sel)['margin-bottom']);
  assert.ok(room > 0, `${room}px over the strip`);
  /* The rule must outrank every rule that sets its own room under a row that can end the log, such as the note's
     (claude-log-gaps.css). */
  for (const own of [`${PAGES} #log > .notice.level-local.panel-note`]) {
    assert.ok(compare(specificity(sel), specificity(own)) > 0, own);
  }
  const lines = CSS.split('\n').filter((l) => /data-log-end/.test(l) && /\{\s*$/.test(l));
  assert.deepEqual(lines, [`${sel} {`, 'body[data-look="codex"] #log > .msg.reply[data-log-end]:not(.remark) {'],
    "chat.css has the shared data-log-end rule and one more for a lone reply on a Codex page");
  assert.ok(lines.every((l) => !/:last-child|:has\(~|:has\(\+/.test(l)), 'no rule looks at the rows after a row');
});

test('a reply after a subagent\'s call or an answered question\'s form starts as far below it as after an open call\'s box', () => {
  const KINDS = ':is(.tool.has-prompt:not(:has(> .child:not([hidden]))), body.hide-subagents .tool.has-prompt.sub-fold, .question.settled)';
  const sel = `${PAGES} ${KINDS}[data-next="reply"]:not(:has(+ .msg.reply.remark))`;
  const open = of(FOOT, `${PAGES} .tool.open:not(.has-prompt)[data-next="reply"]:not(:has(+ .msg.reply.remark))`)['padding-bottom'];
  assert.equal(of(CHAT, sel)['padding-bottom'], open, 'the open call\'s room');
  assert.equal(px(open), 14.5);
  const every = ':is(.tool.open:not(.has-prompt), .tool.has-prompt:not(:has(> .child:not([hidden]))), body.hide-subagents .tool.has-prompt.sub-fold, .question.settled)[data-next="reply"]';
  assert.equal(of(CHAT, every)['padding-bottom'], '20px', 'a Codex page keeps chat.css\'s 20px');
  assert.ok(compare(specificity(sel), specificity(every)) > 0, 'over it');
});
