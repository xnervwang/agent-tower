// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's notices a supervisor answered with quiet replies only, turn after turn, fold into one "N updates" line
 * on its page (view-model foldNotices, chat.js paintRun): the view model marks the run's notices and thinking with
 * the run's first notice (`foldIn`) and that notice with the number of its turns (`foldCount`) from the second turn on;
 * a turn with words in its reply, a message of anyone's, or a turn alone breaks or leaves no run. The page draws the
 * line in front of the run's first notice and hides the run's rows until it is opened.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const CODEX = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');

const notice = (n) => 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n'
  + `- "Docs ${n}" (claude:00000000-0000-4000-8000-0000000000${String(10 + n).slice(-2)}) finished its turn.`;

/* The view of a supervisor's conversation for `engine`, one turn for each of `turns`: [what starts it, its reply]
   with 'notice' or a message the user typed, and with `think` a thought before the reply. With `after`, the message
   comes once the turn has started, as a Claude Code conversation can give it. */
function viewOf(turns, { engine = 'claude', after = false, think = false } = {}) {
  const ev = [{ type: 'ui.agent', engine }];
  let at = 1000;
  turns.forEach(([by, reply], i) => {
    const id = `t${i}`;
    const msg = { type: 'userMessage', text: by === 'notice' ? notice(i) : by, at: at += 1000 };
    if (!after) ev.push(msg);
    ev.push({ type: 'turnStart', turnId: id, at: at += 1000 });
    if (after) ev.push({ ...msg, at: at += 10 });
    if (think) ev.push({ type: 'reasoning', delta: 'Nothing for the user.', at: at += 100 });
    ev.push({ type: 'text', delta: reply, at: at += 1000 });
    ev.push({ type: 'turnEnd', turnId: id, reason: 'endTurn', at: at += 1000 });
  });
  return vm.toView(vm.reduceAll(ev, vm.initialState(), at + 5000)).items;
}
const asides = (items) => items.filter((it) => it.kind === 'aside');

test('consecutive notice turns answered quietly make one run: its first notice counts them, every notice names it', () => {
  for (const engine of ['claude', 'codex', 'opencode']) {
    for (const after of [false, true]) {
      const items = viewOf([['notice', '-'], ['notice', '[[quiet]]'], ['notice', '-'], ['notice', ' — ']], { engine, after });
      const a = asides(items);
      assert.equal(a.length, 4, `${engine}: four notices`);
      assert.deepEqual(a.map((it) => it.foldIn), a.map(() => a[0].id), `${engine}, ${after}: each notice names the run's first`);
      assert.equal(a[0].foldCount, 4, `${engine}, ${after}: the first notice counts the run's turns`);
      assert.deepEqual(a.slice(1).map((it) => it.foldCount), [undefined, undefined, undefined], `${engine}: only the first counts`);
      assert.deepEqual(items.filter((it) => it.kind === 'figures').map((it) => it.foldRun && it.foldRun.n), [1, 2, 3, 4], `${engine}: the figures carry the run on`);
    }
  }
});

test('a turn alone is drawn as before, and a reply with words or a message of anyone\'s breaks the run', () => {
  const alone = viewOf([['notice', '-']]);
  assert.equal(asides(alone)[0].foldCount, undefined, 'one quiet notice turn has no count');
  const items = viewOf([['notice', '-'], ['notice', '-'], ['notice', 'Docs 2 needs the user: it asks which flag to ship.'],
    ['notice', '-'], ['Check the release for me.', '-'], ['notice', '-'], ['notice', '-'], ['notice', '-']]);
  const a = asides(items);
  assert.equal(a.length, 7, 'seven notices; the user\'s message is no aside');
  assert.deepEqual(a.map((it) => it.foldCount || 0), [2, 0, 0, 0, 3, 0, 0], 'the runs are the first two turns and the last three; the one after the loud reply is alone');
  assert.equal(a[2].foldIn, undefined, 'the notice whose reply had words is in no run');
  assert.equal(a[3].foldIn, a[3].id, 'the notice after it starts a run of its own, which the user\'s message ends at one');
  assert.deepEqual(a.slice(4).map((it) => it.foldIn), [a[4].id, a[4].id, a[4].id], 'the last three are one run');
  const loud = items.find((it) => it.kind === 'text' && /needs the user/.test(it.text));
  assert.ok(loud && loud.quiet !== true && loud.foldIn === undefined, 'the reply with words stays as it was');
});

test('a run folds its turns\' thinking with its notices, and its quiet replies stay quiet', () => {
  const items = viewOf([['notice', '-'], ['notice', '-'], ['notice', '-']], { think: true });
  const lead = asides(items)[0];
  assert.equal(lead.foldCount, 3);
  assert.deepEqual(items.filter((it) => it.kind === 'reasoning').map((it) => it.foldIn), [lead.id, lead.id, lead.id], 'each turn\'s thought is in the run');
  assert.ok(items.filter((it) => it.kind === 'text').every((it) => it.quiet === true && it.foldIn === undefined), 'the replies are hidden as quiet replies, as before');
});

test('a hand-off or another line of the program\'s in a quiet turn is no notice of a run', () => {
  const handoff = 'Handoff from "Release checks" (codex:00000000-0000-4000-8000-0000000000d2), passed on by Agent Tower. It is not a message from the user: '
    + 'that conversation hands it to you. What it wrote:\nThe docs need the new flag.';
  const items = viewOf([['notice', '-'], [handoff, '-'], ['notice', '-']]);
  /* A hand-off the supervisor got is drawn as the message of the conversation that handed it on. */
  assert.ok(items.some((it) => it.kind === 'user' && it.text === 'The docs need the new flag.'), 'the hand-off is that conversation\'s message');
  assert.deepEqual(asides(items).map((it) => it.foldCount || 0), [0, 0], 'the hand-off\'s turn breaks it, so no run has two turns');
});

test('the page draws the run\'s line in front of its first notice and hides the run\'s rows until it is opened', () => {
  assert.equal(P.runWords(4), '4 updates');
  assert.equal(P.runWords(1), '1 update');
  assert.match(PAGE, /fillAside\(entry, item\);\n\s+paintRun\(entry, item\);/, 'each notice drawn is put in its run, or out of one');
  assert.match(PAGE, /if \(item\.kind === 'reasoning'\) paintRun\(entry, item\);/, 'so is each thought');
  assert.match(PAGE, /classList\.toggle\('run-folded', !!lead && runCount\(lead\) > 0 && !runsOpen\.has\(lead\)\)/, 'a row of a folded run of two turns or more is hidden');
  assert.match(PAGE, /entry\.el\.before\(r\.el\)/, 'the line goes in front of the run\'s first notice');
  assert.match(PAGE, /runRows\.clear\(\);/, 'a new view forgets the runs drawn');
  assert.match(SHEET, /#log \.run-folded \{\n\s+display: none !important;/, 'a folded run\'s rows do not show');
  assert.match(CODEX, /it\.kind !== 'notice' && typeof it\.foldIn !== 'string'/, 'on a Codex page a folded run\'s rows are not the turn going on');
});

/* The page's run code (chat.js, from runRows to paintRunHead) over a fake log, with the rows of `items` drawn in order
   as the page draws them: each one's element put in the log, then paintRun. */
function pageRuns() {
  const { fakeEl } = require('./codex-fake-page');
  const from = PAGE.indexOf('  const runRows = new Map();');
  const to = PAGE.indexOf("  /* A notice's words, with the time and the delay after the turn's message");
  assert.ok(from > 0 && to > from, 'the run code is where the test looks for it');
  const log = fakeEl('div');
  log.root = true;
  const nodes = new Map();
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const put = (n, t) => { if (n.textContent !== t) n.textContent = t; };
  const icon = (n) => el('span', `codicon codicon-${n}`);
  const runs = new Function('nodes', 'el', '$', 'P', 'put', 'icon', 'relayLang', `${PAGE.slice(from, to)}\nreturn { paintRun, runsOpen };`)(nodes, el, () => null, P, put, icon, () => 'en');
  const draw = (item) => {
    let e = nodes.get(item.id);
    if (!e) { e = { item: null, el: el('div', item.kind) }; e.el.dataset.id = item.id; nodes.set(item.id, e); log.append(e.el); }
    e.item = item;
    if (item.kind === 'aside' || item.kind === 'reasoning') runs.paintRun(e, item);
  };
  const shown = () => log.children.map((c) => (/\bnotice-run\b/.test(c.className) ? `line: ${c.textContent}${c.classList.contains('open') ? ' (open)' : ''}`
    : `${c.dataset.id}${c.classList.contains('run-folded') ? ' (folded)' : ''}`));
  return { draw, shown, log };
}

test('on the page a run of two turns or more is one line in front of its first notice, which opens and folds it', () => {
  const p = pageRuns();
  const items = viewOf([['notice', '-'], ['notice', '-'], ['notice', '-'], ['notice', 'Done.']], { think: true });
  const rows = items.filter((it) => it.kind === 'aside' || it.kind === 'reasoning');
  /* As the page gets them: each turn's rows as the turn goes, the first notice again once a later turn counts it. */
  const first = viewOf([['notice', '-']], { think: true }).filter((it) => it.kind === 'aside' || it.kind === 'reasoning');
  for (const it of first) p.draw(it);
  assert.deepEqual(p.shown(), [first[0].id, first[1].id], 'a turn alone is drawn as before');
  for (const it of rows) p.draw(it);
  const [a1, t1, a2, t2, a3, t3, a4, t4] = rows.map((it) => it.id);
  assert.deepEqual(p.shown(), ['line: 3 updates', `${a1} (folded)`, `${t1} (folded)`, `${a2} (folded)`, `${t2} (folded)`, `${a3} (folded)`, `${t3} (folded)`, a4, t4],
    'the run\'s rows give way to its line, the turn answered with words is drawn as before');
  p.log.children[0].querySelector('.notice-run-line').click();
  assert.deepEqual(p.shown(), ['line: 3 updates (open)', a1, t1, a2, t2, a3, t3, a4, t4], 'a click opens the run in place');
  assert.equal(p.log.children[0].querySelector('.notice-run-line').getAttribute('aria-expanded'), 'true');
  p.log.children[0].querySelector('.notice-run-line').click();
  assert.equal(p.shown()[0], 'line: 3 updates', 'a second click folds it again');
  assert.equal(p.shown().filter((x) => /folded/.test(x)).length, 6);
});
