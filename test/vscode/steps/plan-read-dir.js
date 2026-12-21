// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* A source whose plans another copy of its agent's work plan plugin keeps: planPath() points into that copy's folder,
   which planReadDirs() names for the core to watch. */
module.exports = {
  order: 310,
  window: 'main',
  needs: ['plan-follows-tab'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('plan-follows-tab');
    QPLANS();
    const other = path.join(path.dirname(profile.plans), 'other-copy-plans');
    fs.mkdirSync(other, { recursive: true });
    const kept = { nodes: [
      { title: 'Move the importer', state: 'doing', since: iso(Date.now() - 300e3), opened: iso(Date.now() - HOUR) },
      { title: 'Which release gets it', state: 'waiting', waitingOn: 'user', question: 'This release or the next one?', asked: iso(Date.now() - 60e3),
        since: iso(Date.now() - 60e3), opened: iso(Date.now() - HOUR) }] };
    const file = path.join(other, 'asks-new.json');
    fs.writeFileSync(file, JSON.stringify(kept, null, 2) + '\n');
    const ownFile = path.join(profile.plans, 'asks-new.json');
    const own = fs.readFileSync(ownFile, 'utf8');
    await openConv('asks-new');
    await showPlanView();
    await src('src.configure({ readDir: arg }); return true;', other);
    const rows = await until(async () => { const r = await planRows(); return r && sameList(r.map((x) => x.title), ['2. Which release gets it', '1. Move the importer']) && r; }, 15000, 300);
    check(!!rows, 'with the plans in the folder the source names in planReadDirs(), the Work plan view shows the plan read from there', await planRows());
    /* The Answer view still holds row 1's question from plan-follows-tab, which row 1 of this plan no longer asks. */
    const ANSWER_GONE = 'This row is no longer asking this. Look at the conversation to see what it needs now.';
    const asked = await answerFrame({ title: 'Asked about the release branch' });
    const gone = asked && await until(async () => { const s = await answerSays(asked); return s.gone === ANSWER_GONE && s; }, 15000, 300);
    check(!!gone && !gone.box && gone.status === ANSWER_GONE,
      'the Answer view says under its row line that the row no longer asks that question, as its status line does, and takes no answer',
      gone || (asked && await answerSays(asked)));
    await look('plan-read-dir', { expect: 'The Agent Tower side bar shows the Work plan of Asked about the release branch with two rows, top to bottom: 2. Which release gets it with an amber question mark and for 1m, 1. Move the importer with a blue triangle and for 5m; on neither row is the for cut off.' },
      page.locator('#workbench\\.parts\\.sidebar'));
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const sum = await call(`${API} return api.planSummary("codex", "asks-new");`);
    check(!!sum && sum.total === 2 && sum.questions === 1 && !!sum.current && sum.current.number === '1', 'and planSummary gives that plan\'s figures: two rows, one question, row 1 doing', sum);
    kept.nodes[0].title = 'Move the exporter';
    fs.writeFileSync(file, JSON.stringify(kept, null, 2) + '\n');
    check(!!await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '1. Move the exporter'); }, 8000, 300),
      'a change to the plan in that folder shows within seconds, without Refresh: the core watches the folder', await planRows());
    check(fs.readFileSync(ownFile, 'utf8') === own, 'the plan in the source\'s own folder is left as it was');
    await src('src.configure({ readDir: "" }); return true;');
    check(!!await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '2. Rewrite the parser'); }, 15000, 300),
      'once the source names no such folder, the view shows the plan in its own folder again', await planRows());
  })(); },
};
