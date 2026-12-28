// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* The list of the answers sent to a question in the Answer view: an answer another window sent, from the record of
   answers every window keeps in the shared folder, shows within seconds of that window writing it, and follows its
   outcome; one sent here is recorded there and listed after it, once; past about six lines the list scrolls and the box
   stays where it is; and once the row stops asking, the list stays under a line that says so. */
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
    /* Another window's answer, as that window writes it: a file of its own, renamed into place whole. */
    const dir = path.join(profile.shared, 'answer-log');
    const theirs = [];
    const elsewhere = (text, at, kind = 'submitted') => {
      const id = `${at.toString(36)}-${(0x1e0e0000 + theirs.length).toString(16)}`;
      const e = { format: 1, id, window: 'other-window', sourceId: 'codex', sessionId: 'asks-log', row: '1', question: QL, since: asked, text, at, kind, reason: '',
        done: kind === 'waiting' ? 0 : at + 1000 };
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${id}.part`), JSON.stringify(e));
      fs.renameSync(path.join(dir, `${id}.part`), path.join(dir, `${id}.json`));
      theirs.push(path.join(dir, `${id}.json`));
      return e;
    };
    plan('waiting');
    await src('return src.configure(arg);', { canDeliver: true, outcome: { outcome: 'submitted' } });
    await conversations(QCONVS().concat([conv('asks-log', 'Asked about the importer', 'idle', 'stopped', false, { lastUserAt: asked - HOUR })]));
    await showConversations();
    const reopen = () => viaUi('agentTower.answerQuestionOf', () => exec('agentTower.answerQuestionOf', { sourceId: 'codex', sessionId: 'asks-log' }));
    await reopen();
    const f = await answerFrame({ title: 'Asked about the importer' });
    check(!!f, 'the question shows in the Answer view');
    if (!f) return;
    check((await answerLog(f)).items.length === 0, 'with no answer sent to it, nothing is listed', await answerLog(f));

    const first = elsewhere('This week, if the tests pass.', asked + 20e3, 'waiting');
    const t0 = Date.now();
    const going = await until(async () => { const l = await answerLog(f); return l.items.length === 1 && l; }, 10000, 200);
    const took = Date.now() - t0;
    check(!!going && took < 5000 && going.shown && going.head === 'Your answers' && going.between && /^\d\d:\d\d · Sending\.\.\.$/.test(going.items[0].when)
      && going.items[0].text === 'This week, if the tests pass.',
    'an answer another window is sending is listed within seconds of that window recording it, between the question and the box, as on its way',
    { took, list: going || await answerLog(f) });
    fs.writeFileSync(path.join(dir, `${first.id}.part`), JSON.stringify(Object.assign({}, first, { kind: 'submitted', done: Date.now() })));
    fs.renameSync(path.join(dir, `${first.id}.part`), path.join(dir, `${first.id}.json`));
    const sentThere = await until(async () => { const l = await answerLog(f); return l.items.length === 1 && /^\d\d:\d\d · Sent$/.test(l.items[0].when) && l; }, 10000, 200);
    check(!!sentThere, 'and as sent once that window has its outcome', sentThere || await answerLog(f));

    await f.locator('#text').fill('Next week; the docs are not ready.');
    await f.locator('#send').click();
    const two = await until(async () => { const l = await answerLog(f); return l.items.length === 2 && /^\d\d:\d\d · Sent$/.test(l.items[1].when) && l; }, 20000, 300);
    check(!!two && two.items[0].text === 'This week, if the tests pass.' && two.items[1].text === 'Next week; the docs are not ready.' && (await answerSays(f)).text === '',
      'an answer sent here is listed after it, and the box empties for the next one', two || await answerLog(f));
    const recorded = fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => { try { return JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { return null; } })
      .filter((e) => e && e.text === 'Next week; the docs are not ready.');
    check(recorded.length === 1 && recorded[0].kind === 'submitted' && recorded[0].sessionId === 'asks-log' && recorded[0].row === '1' && recorded[0].question === QL
      && recorded[0].window !== 'other-window', 'and it is in the shared record, written by this window, with its conversation, row, question and outcome', recorded);
    await reopen();
    await sleep(1500);
    const once = await answerLog(f);
    check(once.items.length === 2, 'opened again, each answer is still listed once', once);

    for (let i = 0; i < 8; i++) elsewhere(`Note ${i + 1} from the other window.`, asked + 30e3 + i * 1000);
    const full = await until(async () => { const l = await answerLog(f); return l.items.length === 10 && l; }, 10000, 300);
    /* At most six lines, and at most three tenths of a low view, with the list's two padding pixels. */
    const cap = (l) => Math.min(6 * l.scroll.line, 0.3 * l.scroll.view);
    check(!!full && full.scroll.height > full.scroll.shown + 2 && full.scroll.edged && full.scroll.shown >= cap(full) - 2 && full.scroll.shown <= cap(full) + 6,
      'past about six lines, fewer in a low view, the list scrolls, with a line above and below it', full || await answerLog(f));
    await look('answer-log', { expect: 'The Answer view: Asked about the importer in bold, Row 1: Pick the week, the question Ship the importer this week or next week?, then Your answers in grey over a list of answers, each with a grey line of a time and Sent above its text, which has a thin bar at its left; the list has a thin line above and below it and a scroll bar, is scrolled to its end, and is low enough that the box under it shows; under it the empty box with its placeholder, and the buttons. Nothing overlaps and nothing is cut off at the sides.' },
      pane('agentTower.answer'));
    for (let i = 0; i < 3; i++) elsewhere(`Late note ${i + 1}.`, asked + 50e3 + i * 1000);
    const fuller = await until(async () => { const l = await answerLog(f); return l.items.length === 13 && l; }, 10000, 300);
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

    for (const p of theirs) { try { fs.unlinkSync(p); } catch (_) { /* gone */ } }
    await conversations(QCONVS());
  })(); },
};
