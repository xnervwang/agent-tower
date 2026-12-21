// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 380,
  window: 'main',
  needs: ['plan-follows-tab'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('plan-follows-tab');
    await openConv('asks-new');
    await showPlanView();
    const plan = JSON.parse(fs.readFileSync(path.join(profile.plans, 'asks-new.json'), 'utf8'));
    plan.nodes.push({ title: 'Review the change', state: 'reviewing' });
    writePlan('asks-new', plan);
    const row = await until(async () => (await planRows() || []).find((x) => x.title === '4. Review the change'), 15000, 300);
    check(!!row && row.icon === 'codicon-question' && row.description === '"reviewing": this version of Agent Tower does not know this state',
      'a row in a state this version does not know is drawn with a question mark and says so', row || await planRows());
    await showConversations();
    const c = await until(async () => { const r = await convRow('Asked about the release branch'); return r && /1 in a state this version does not know/.test(r.description) && r; }, 15000, 300);
    check(!!c, 'and the conversation\'s row in Conversations says how many such rows it has', await convRow('Asked about the release branch'));
    await showPlanView();
    await look('plan-unknown', { expect: 'The Work plan view has 4. Review the change with a grey question mark and "reviewing": this version of Agent Tower does not know this state beside it, after the other rows; a side bar this narrow may cut that text short after "reviewing".' },
      page.locator('#workbench\\.parts\\.sidebar'));
    writePlan('asks-new', Object.assign({}, plan, { format: 2 }));
    check(!!await until(async () => { const r = await planRows(); return r && r[0] && r[0].title === 'This plan is in a newer format' && /^format 2; this version reads 1$/.test(r[0].description); }, 15000, 300),
      'a plan in a newer format gets a row above its rows naming its format and the one this version reads', await planRows());
    fs.writeFileSync(path.join(profile.plans, 'asks-new.json'), '{ "nodes": [ { "title": ');
    check(!!await until(async () => { const r = await planRows(); return r && r.length === 1 && r[0].title === 'This work plan could not be read'; }, 20000, 500),
      'and a plan that still does not parse after the time a write may take is shown as unreadable', await planRows());
    QPLANS();
  })(); },
};
