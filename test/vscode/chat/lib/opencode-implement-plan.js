// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Implement this plan? on an OpenCode page, for test/vscode/chat/run.js on the run's fake backend (lib/opencode-turns.js;
 * chat/media/opencode-plan.js, the fake's implementPlan as the OpenCode engine's): with Plan picked in the mode picker,
 *   OI1  a turn that ends as it should with a plan has Implement this plan? with Yes and No over the message box;
 *   OI2  No puts the question away and sends nothing; it does not come back for that turn;
 *   OI3  a turn you stop, and a turn that fails, are not asked about;
 *   OI4  for the next plan, Yes pressed twice at once switches the mode picker to Build and sends "Please implement the
 *        plan." once; its turn runs in build and is not asked about.
 * The tab is closed at the end.
 */
const oc = require('./opencode-turns');

const ASK = '#implementAsk';
const SENT = 'Please implement the plan.';
/* Build in the mode picker: Ask before edits ('build'), or Bypass permissions ('build:bypass') while
   agentTower.chat.opencode.askPermissions is off, as it is by default (composer.js permissionModes). */
const isBuild = (mode) => mode === 'build' || mode === 'build:bypass';

/* In the page: whether the question shows and its words, the mode picked, the page's status, and how many of your
   messages ask to implement the plan. */
function readAsk(sent) {
  const box = document.getElementById('implementAsk');
  const mode = document.getElementById('mode');
  const users = [...document.querySelectorAll('#log .msg.user')].map((m) => (m.querySelector('.bubble') || m).textContent.trim());
  return { shown: !!box && !box.hidden && box.getClientRects().length > 0, words: box ? box.textContent.replace(/\s+/g, ' ').trim() : '',
    mode: mode ? mode.value : '', status: document.body.dataset.status || '', sent: users.filter((u) => u === sent).length };
}

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { check, shot, until, sleep } = t;
  const c = await oc.open(t);
  if (!c) return;
  try {
    const f = c.f;
    const read = () => f.evaluate(readAsk, SENT);
    const modeShown = await until(async () => (await f.evaluate(() => { const s = document.getElementById('mode'); return !!s && !s.hidden && [...s.options].some((o) => o.value === 'plan'); })) || null, 20000);
    if (!check(!!modeShown, "the OpenCode page's mode picker offers Plan", await read())) return;
    await f.selectOption('#mode', 'plan');
    await until(async () => (await read()).mode === 'plan' || null, 10000);

    // OI1. A plan mode turn that ends as it should is asked about.
    const PLAN1 = 'Plan one: read the test, then fix the sum.';
    await c.play([{ type: 'text', delta: PLAN1, replyId: 'msg_oi_1' }], '', 'Plan the fix.');
    const asked = await until(async () => { const r = await read(); return r.status === 'idle' && r.shown ? r : null; }, 30000, 200);
    check(!!asked && asked.words.replace(/\s+/g, '') === 'Implementthisplan?YesNo' && asked.mode === 'plan', 'OI1: a turn in plan mode that ends with a plan has Implement this plan? with Yes and No over the message box', asked || await read());
    await shot('opencode-implement-plan-01-asked', { features: ['opencode-implement-plan'], part: c.EDITOR,
      expect: 'An OpenCode chat tab: the message "Plan the fix." and the reply "Plan one: read the test, then fix the sum."; over the message box a bar with "Implement this plan?" in bold at the left and two buttons, Yes (filled) and No, at its right; the mode picker under the box says Plan.' });

    // OI2. No puts it away, sends nothing, and it does not come back.
    await f.click(`${ASK} .implement-no`);
    await sleep(600);
    const no = await read();
    check(!no.shown && no.sent === 0 && no.mode === 'plan', 'OI2: No puts the question away and sends nothing, the mode left on Plan', no);
    await f.fill('#input', 'x');
    await f.fill('#input', '');
    await sleep(300);
    check(!(await read()).shown, 'OI2: the question does not come back for that turn', await read());

    // OI3. A stopped turn and a failed one are not asked about.
    await c.play([{ type: 'text', delta: 'Plan two, half written', replyId: 'msg_oi_2' }, { wait: 30000 }], '', 'Plan it slowly.');
    await until(async () => (await c.state()).log.includes('Plan two, half written') || null, 20000, 200);
    await f.click('#stop');
    const stopped = await until(async () => { const r = await read(); return r.status === 'idle' ? r : null; }, 20000, 200);
    await sleep(400);
    check(!!stopped && !(await read()).shown, 'OI3: a plan mode turn you stopped is not asked about', await read());
    await c.play([{ type: 'text', delta: 'Plan three before the error', replyId: 'msg_oi_3' }, { type: 'turnEnd', reason: 'error', error: { kind: 'unavailable', message: 'Provider error: oi overloaded' } }], '', 'Plan it again.');
    const failed = await until(async () => { const s = await c.state(); return s.status === 'idle' && s.log.includes('oi overloaded') ? s : null; }, 30000, 200);
    await sleep(400);
    check(!!failed && !(await read()).shown, 'OI3: a plan mode turn that failed is not asked about', await read());

    // OI4. Yes, pressed twice at once: Build, and the message once.
    const PLAN4 = 'Plan four: change a - b to a + b.';
    await c.play([{ type: 'text', delta: PLAN4, replyId: 'msg_oi_4' }], '', 'Plan the last fix.');
    const again = await until(async () => { const r = await read(); return r.status === 'idle' && r.shown ? r : null; }, 30000, 200);
    if (!check(!!again, 'OI4: the next plan is asked about', await read())) return;
    await f.evaluate((sel) => { const b = document.querySelector(`${sel} .implement-yes`); b.click(); b.click(); }, ASK);
    const done = await until(async () => { const r = await read(); return r.sent === 1 && isBuild(r.mode) && r.status !== 'idle' ? r : null; }, 30000, 200);
    /* The fake backend answers that message with a turn of its own that asks for a permission: stopped here. */
    await f.click('#stop').catch(() => {});
    await until(async () => (await read()).status === 'idle' || null, 20000, 200);
    await sleep(600);
    const after = await read();
    check(!!done && isBuild(after.mode) && after.sent === 1 && !after.shown,
      'OI4: Yes switches the mode picker to Build and sends "Please implement the plan." once, though pressed twice; its turn, in build, is not asked about', { done, after });
    await shot('opencode-implement-plan-02-implemented', { features: ['opencode-implement-plan'], part: c.EDITOR,
      expect: 'The same OpenCode chat tab: after "Plan four: change a - b to a + b." your message "Please implement the plan." and the start of the turn that answers it, which was stopped; no Implement this plan? bar over the message box; the mode picker under the box says Build.' });
  } finally {
    await c.close();
  }
}

module.exports = { run };
