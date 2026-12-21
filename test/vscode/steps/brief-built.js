// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 210,
  window: 'main',
  needs: ['brief-page', 'question-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('brief-page');
    needs('question-rows');
    await viaUi('agentTower.answerQuestion', () => clickRow('agentTower.conversations', `1. ${Q1}`));
    const q = await answerFrame({ title: 'Asked about the release branch' });
    const asked = q && await until(async () => { const t = await answerTitle(); return t === 'Answer' && t; }, 10000, 300);
    check(!!q && asked === 'Answer', 'a question shown after a brief titles the view Answer again', { shown: !!q, title: asked || await answerTitle() });
    await viaUi('agentTower.showBrief', () => clickRow('agentTower.conversations', 'Keeps no brief'));
    const f = await answerFrame({ brief: true, title: 'Keeps no brief' });
    const titled = f && await until(async () => { const t = await answerTitle(); return t === 'Brief' && t; }, 10000, 300);
    check(titled === 'Brief', 'and the next brief sets the title back to Brief', titled || await answerTitle());
    const text = f && await f.evaluate(() => document.getElementById('bsections').innerText);
    check(!!text && (text.match(/Put together from the work plan, not written by the conversation\./g) || []).length === 2 && /2\.\s*Sketch the new one \(doing\)/.test(text)
      && /Doing\s*2\. Sketch the new one · half done/.test(text) && /Last active\s*3m ago/.test(text),
    'for a plan with no brief, the page is put together from the plan\'s rows and marked so in both sections', text);
    await look('brief-built', { expect: 'The Answer view, headed Brief, shows Keeps no brief. Its Summary lists the plan\'s rows (2. Sketch the new one (doing) first, then 1. Read the old importer (done)), and Where it stands has Doing 2. Sketch the new one · half done and Last active 3m ago; each section says in italics that it was put together from the work plan, not written by the conversation.' },
      pane('agentTower.answer'));
  })(); },
};
