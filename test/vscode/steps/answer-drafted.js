// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 160,
  window: 'main',
  needs: ['answer-sent'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('answer-sent');
    await src('return src.configure({ outcome: { outcome: "drafted" } });');
    const before = (await answers()).length;
    await answer.locator('#text').fill('From the hotfix branch.');
    await answer.locator('#text').press('Control+Enter');
    check(!!await until(async () => (await answers()).length > before, 20000, 300), 'Ctrl+Enter sends it too');
    const said = await until(async () => { const s = await answerSays(answer); return /^Put in the conversation's input box at \d\d:\d\d, not sent\./.test(s.status) && s; }, 15000, 300);
    check(!!said && said.text === 'From the hotfix branch.', 'for an answer left in the conversation\'s input box, the view says it is there and was not sent, and keeps the draft', said || await answerSays(answer));
    const listed = await answerLog(answer);
    const end = listed.items.slice(-2);
    check(end.length === 2 && end[0].text === 'From main.' && /^\d\d:\d\d · Sent$/.test(end[0].when)
      && end[1].text === 'From the hotfix branch.' && /^\d\d:\d\d · In the conversation's input box, not sent$/.test(end[1].when) && !end[1].failed,
    'the list has it after the answer sent before, saying it is in the conversation\'s input box and not sent', listed);
    const fits = await answerFits(answer);
    check(fitsWide(fits), 'in the panel\'s half width that line takes at least half the view, and nothing runs past the view\'s edge', fits);
    await look('answer-drafted', { expect: 'The Answer view keeps From the hotfix branch. in the box, and says it was put in the conversation\'s input box at a time, not sent, and to press Enter there. That text runs across the view, on its own lines above the buttons where it does not fit beside them; both buttons are whole, inside the view, and nothing scrolls sideways.' }, pane('agentTower.answer'));

    /* Sent later from that input box by the conversation's chat page in another window, which writes a file of its own
       beside the record naming the answer: the list and the status line say it was sent from there, within seconds,
       and the answer's own file, which this window wrote, is as it was. */
    const dir = path.join(profile.shared, 'answer-log');
    const readJson = (n) => { try { return JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { return null; } };
    const entry = fs.readdirSync(dir).filter((n) => /^[0-9a-z]+-[0-9a-f]{8}\.json$/.test(n)).map(readJson)
      .find((e) => e && e.text === 'From the hotfix branch.' && e.kind === 'drafted');
    check(!!entry, 'the answer left in the input box is in the shared record as left there', fs.readdirSync(dir));
    if (!entry) return;
    const written = fs.readFileSync(path.join(dir, `${entry.id}.json`), 'utf8');
    const at = Date.now();
    const mark = { format: 1, id: `${at.toString(36)}-5e575e57`, window: 'page-window', entry: entry.id, sourceId: entry.sourceId, sessionId: entry.sessionId, at, edited: false };
    fs.writeFileSync(path.join(dir, `${mark.id}.sent.part`), JSON.stringify(mark));
    fs.renameSync(path.join(dir, `${mark.id}.sent.part`), path.join(dir, `${mark.id}.sent.json`));
    const went = await until(async () => {
      const l = await answerLog(answer), s = await answerSays(answer), e = l.items.slice(-1)[0];
      return !!e && e.text === 'From the hotfix branch.' && /^\d\d:\d\d · Sent from the conversation's input box$/.test(e.when)
        && /^Sent from the conversation's input box at \d\d:\d\d\.$/.test(s.status) && { l, s, ms: Date.now() - at };
    }, 15000, 200);
    check(!!went && went.ms < 6000 && !went.l.items.slice(-1)[0].failed && went.s.text === '',
      'once the conversation\'s page in another window sends it from the input box, the list and the status line say it was sent from there, within seconds, and the box is cleared',
      went || { list: await answerLog(answer), says: await answerSays(answer) });
    check(fs.readFileSync(path.join(dir, `${entry.id}.json`), 'utf8') === written, 'and the answer\'s own file is as this window wrote it');
    /* The answer-not-received step sends what is in the box: the same answer, typed again. */
    await answer.locator('#text').fill('From the hotfix branch.');
  })(); },
};
