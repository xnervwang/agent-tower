// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* The list of the answers sent to a question in the Answer view: an answer another window sent, read from the
   conversation's record, with the ones sent here, oldest first and each listed once; past about six lines the list
   scrolls and the box stays where it is; and once the row stops asking, the list stays under a line that says so. */
module.exports = {
  order: 185,
  window: 'main',
  needs: ['question-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('question-rows');
    const QL = 'Ship the importer this week or next week?';
    const asked = Date.now() - 60e3;
    const plan = (state) => writePlan('asks-log', { nodes: [{ title: 'Pick the week', state, ...(state === 'waiting' ? { waitingOn: 'user', question: QL } : {}),
      asked: iso(asked), since: iso(asked) }] });
    const said = (text, at) => ({ text: `My answer to row 1 ("${QL}"):\n${text}`, at });
    const elsewhere = [said('This week, if the tests pass.', asked + 20e3)];
    plan('waiting');
    await src('return src.configure(arg);', { canDeliver: true, outcome: { outcome: 'submitted' }, records: { 'asks-log': elsewhere } });
    await conversations(QCONVS().concat([conv('asks-log', 'Asked about the importer', 'idle', 'stopped', false, { lastUserAt: asked - HOUR })]));
    await showConversations();
    const reopen = () => viaUi('agentTower.answerQuestionOf', () => exec('agentTower.answerQuestionOf', { sourceId: 'codex', sessionId: 'asks-log' }));
    await reopen();
    const f = await answerFrame({ title: 'Asked about the importer' });
    check(!!f, 'the question shows in the Answer view');
    if (!f) return;
    const first = await until(async () => { const l = await answerLog(f); return l.items.length === 1 && l; }, 20000, 300);
    check(!!first && first.shown && first.head === 'Your answers' && first.between && /^\d\d:\d\d · Sent$/.test(first.items[0].when)
      && first.items[0].text === 'This week, if the tests pass.',
    'an answer another window sent, read from the conversation\'s record, is listed between the question and the box, with when it was sent and that it was sent',
    first || await answerLog(f));

    await f.locator('#text').fill('Next week; the docs are not ready.');
    await f.locator('#send').click();
    const two = await until(async () => { const l = await answerLog(f); return l.items.length === 2 && /^\d\d:\d\d · Sent$/.test(l.items[1].when) && l; }, 20000, 300);
    check(!!two && two.items[0].text === 'This week, if the tests pass.' && two.items[1].text === 'Next week; the docs are not ready.' && (await answerSays(f)).text === '',
      'an answer sent here is listed after it, and the box empties for the next one', two || await answerLog(f));
    /* The record has it too now; it is read again five seconds after the last read. */
    await sleep(6500);
    await reopen();
    await sleep(1500);
    const once = await answerLog(f);
    check(once.items.length === 2, 'the answer sent here, once the record has it as well, is still listed once', once);

    const notes = Array.from({ length: 8 }, (_, i) => said(`Note ${i + 1} from the other window.`, asked + 30e3 + i * 1000));
    await src('return src.configure(arg);', { records: { 'asks-log': elsewhere.concat(notes) } });
    await sleep(5500);
    await reopen();
    const full = await until(async () => { const l = await answerLog(f); return l.items.length === 10 && l; }, 20000, 300);
    /* At most six lines, and at most three tenths of a low view, with the list's two padding pixels. */
    const cap = (l) => Math.min(6 * l.scroll.line, 0.3 * l.scroll.view);
    check(!!full && full.scroll.height > full.scroll.shown + 2 && full.scroll.edged && full.scroll.shown >= cap(full) - 2 && full.scroll.shown <= cap(full) + 6,
      'past about six lines, fewer in a low view, the list scrolls, with a line above and below it', full || await answerLog(f));
    await look('answer-log', { expect: 'The Answer view: Asked about the importer in bold, Row 1: Pick the week, the question Ship the importer this week or next week?, then Your answers in grey over a list of answers, each with a grey line of a time and Sent above its text, which has a thin bar at its left; the list has a thin line above and below it and a scroll bar, is scrolled to its end, and is low enough that the box under it shows; under it the empty box with its placeholder, and the buttons. Nothing overlaps and nothing is cut off at the sides.' },
      pane('agentTower.answer'));
    const more = Array.from({ length: 3 }, (_, i) => said(`Late note ${i + 1}.`, asked + 50e3 + i * 1000));
    await src('return src.configure(arg);', { records: { 'asks-log': elsewhere.concat(notes, more) } });
    await sleep(5500);
    await reopen();
    const fuller = await until(async () => { const l = await answerLog(f); return l.items.length === 13 && l; }, 20000, 300);
    check(!!full && !!fuller && Math.abs(fuller.boxTop - full.boxTop) <= 1 && fuller.scroll.shown === full.scroll.shown,
      'more answers do not push the box down: the list keeps its height', { full, fuller });

    plan('done');
    const gone = await until(async () => { const l = await answerLog(f); return l.gone && l; }, 20000, 300);
    const box = await answerSays(f);
    check(!!gone && gone.shown && gone.items.length === 13 && !gone.goneAbove && gone.goneFirst && !box.box
      && gone.gone === 'This row is no longer asking this. Look at the conversation to see what it needs now.',
    'once the row stops asking, the list stays, under the line that says so, which moves from under the row to above the list, and the box takes no answer', { gone, box });
    await look('answer-log-gone', { expect: 'The same Answer view once the row stops asking: under the question, the warning-coloured line This row is no longer asking this. Look at the conversation to see what it needs now. stands above Your answers and the list of answers, which is still there with its scroll bar; the box below is greyed out.' },
      pane('agentTower.answer'));

    await src('return src.configure(arg);', { records: {} });
    await conversations(QCONVS());
  })(); },
};
