// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 200,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    const at = Date.now();
    writeBriefed(at);
    await conversations([...QCONVS(), conv('briefed', 'Keeps a brief', 'working', 'working', false, { lastActiveAt: at }),
      conv('built', 'Keeps no brief', 'working', 'working', false, { lastActiveAt: at - 180e3 })]);
    writePlan('built', { nodes: [{ title: 'Read the old importer', state: 'done' }, { title: 'Sketch the new one', state: 'doing', since: iso(at - 60e3), note: 'half done' }] });
    await showConversations();
    await until(async () => !!await convRow('Keeps a brief'), 15000, 300);
    const named = await answerTitle();
    await viaUi('agentTower.showBrief', () => clickRow('agentTower.conversations', 'Keeps a brief'));
    const f = await answerFrame({ brief: true, title: 'Keeps a brief' });
    check(!!f, 'a click on a conversation whose agent keeps a brief shows the brief in the Answer view');
    if (!f) return;
    const retitled = await until(async () => { const t = await answerTitle(); return t === 'Brief' && t; }, 10000, 300);
    check(named === 'Answer' && retitled === 'Brief', 'the view\'s title changes from Answer to Brief while it shows the brief',
      { before: named, now: retitled || await answerTitle() });
    const text = await f.evaluate(() => ({ sections: document.getElementById('bsections').innerText, live: document.getElementById('blive').innerText }));
    check(/Summary\s*written 2m ago/.test(text.sections) && text.sections.includes('Porting the importer to the new storage API')
      && /Where it stands\s*written 2m ago/.test(text.sections) && /Doing\s*Porting the batch writer/.test(text.sections) && /Latest\s*The reader is ported/.test(text.sections)
      && /Next\s*Port the writer/.test(text.sections) && !/May be out of date/.test(text.sections),
    'with its summary and where it stands, and when each was written', text);
    check(/^Now: working · 1\. Port the importer \(doing for 5m\)$/.test(text.live), 'and a line for what runs now', text.live);
    const head = await f.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
      title: Math.round(document.getElementById('btitle').getBoundingClientRect().width) }));
    check(head.scroll <= head.width && head.title * 3 >= head.width, 'its title keeps at least a third of the view, the button beside it or under it, and nothing scrolls sideways', head);
    const bars = await f.evaluate(() => ['brief', 'main'].map((id) => getComputedStyle(document.getElementById(id)).scrollbarColor));
    check(bars.every((x) => x === 'auto'), 'the brief and the question have the thin scroll bar of VS Code\'s views, without arrows', bars);
    await look('brief-page', { expect: 'The Answer view, headed Brief, shows the brief of Keeps a brief: its title with a Go to the conversation button beside it, or under it at the right where the view is narrow (the title is not squeezed into a narrow column), a blue line Now: working · 1. Port the importer (doing for 5m), a Summary section written 2m ago with one sentence about porting the importer, and Where it stands written 2m ago with Doing, Latest and Next lines. Nothing says it may be out of date.' },
      pane('agentTower.answer'));
    /* A question put while the turn runs makes the conversation need the user, and the turn goes on. */
    const plain = JSON.parse(fs.readFileSync(path.join(profile.plans, 'briefed.json'), 'utf8'));
    const putAt = Date.now() - 30e3;
    writePlan('briefed', Object.assign({}, plain, { nodes: [...plain.nodes, { title: 'Pick the storage', state: 'waiting', waitingOn: 'user',
      question: 'Keep the old storage readable?', asked: iso(putAt), since: iso(putAt), opened: iso(putAt) }] }));
    await exec('agentTower.refreshWorkPlan');
    const busy = await until(async () => {
      const r = await convRows() || [];
      const c = r.find((x) => x.title === 'Keeps a brief'), d = r.find((x) => x.title === '1. Port the importer');
      return c && d && / · needs you$/.test(c.description) && r.some((x) => x.title === '3. Keep the old storage readable?') && { c, d };
    }, 15000, 300);
    const blue = await themeColor('charts.blue'), green = await themeColor('charts.green');
    check(!!busy && busy.c.icon === 'codicon-circle-filled' && busy.c.color === green, 'a running conversation that puts a new question needs the user, and keeps its turn\'s green dot, as its tab does', busy || await convRows());
    check(!!busy && busy.d.icon === 'codicon-play' && busy.d.color === blue && /^doing for \d+m$/.test(busy.d.description),
      'and its doing row is still drawn at work, in blue with how long it has been doing', busy || await convRows());
    const still = await until(() => f.evaluate(() => document.getElementById('blive').innerText)
      .then((s) => /^Now: working · 1\. Port the importer \(doing for 5m\)$/.test(s) && s), 15000, 300);
    check(!!still, 'and its brief keeps the line for what runs now', still || await f.evaluate(() => document.getElementById('blive').innerText));
    await look('brief-new-question', { expect: 'The panel with the Conversations view and the brief of Keeps a brief beside it. Keeps a brief, the selected row, has a filled dot, drawn in the row\'s text colour as VS Code draws the icon of a selected row, and says 1 question; under it are the question 3. Keep the old storage readable? with an amber question mark, which may be cut short, and the doing row 1. Port the importer with a blue triangle (not a grey pause) and doing for 5m, which may be cut short. The brief still has the blue line Now: working · 1. Port the importer (doing for 5m).' },
      page.locator('#workbench\\.parts\\.panel'));
    writePlan('briefed', plain);
    await exec('agentTower.refreshWorkPlan');
    check(!!await until(async () => { const r = await convRows() || []; const c = r.find((x) => x.title === 'Keeps a brief');
      return c && !/needs you/.test(c.description) && !r.some((x) => x.title === '3. Keep the old storage readable?'); }, 15000, 300),
    'with the question gone again it no longer needs the user', await convRows());
    const plan = JSON.parse(fs.readFileSync(path.join(profile.plans, 'briefed.json'), 'utf8'));
    plan.brief.statusAt = iso(at - 900e3);
    writePlan('briefed', plan);
    await exec('agentTower.refreshWorkPlan');
    const stale = await until(() => f.evaluate(() => document.getElementById('bsections').innerText).then((s) => /May be out of date: the conversation has run since this was written\./.test(s) && s), 15000, 500);
    check(!!stale, 'a status written more than five minutes before the conversation was last active is marked as possibly out of date', stale);
  })(); },
};
