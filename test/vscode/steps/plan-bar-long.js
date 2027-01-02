// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

/* ── a long plan in the plan bar: a bubble's hover lists rows far down the plan ── */
module.exports = {
  order: 340,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    const at = Date.now();
    const run = (n, word, state, more = {}) => Array.from({ length: n }, (_, i) => Object.assign({ title: `${word} ${i + 1}`, state, opened: iso(at - HOUR) }, more));
    writePlan('long', { nodes: [...run(33, 'Write part', 'todo'), ...run(2, 'Port module', 'doing', { since: iso(at - 300e3) }),
      ...run(31, 'Wait for build', 'waiting', { waitingOn: 'ci', since: iso(at - 120e3) }),
      { title: 'Pick the format', state: 'waiting', waitingOn: 'user', question: 'JSON or YAML?', asked: iso(at - 60e3), since: iso(at - 60e3), opened: iso(at - HOUR) }] });
    const listed = await src('return src.conversations();');
    await conversations([...listed.filter((c) => c.sessionId !== 'long'), conv('long', 'A long plan', 'working', 'working')]);
    try {
      await openConv('long');
      await frontIs('A long plan');
      const drew = await until(() => src('return src.showPlanBar(arg);', 'long'), 15000, 500);
      check(!!drew, 'the stand-in conversation draws the plan bar for 67 open rows', drew);
      const f = await barFrame();
      if (!f) { check(false, 'the page holding that bar can be read'); return; }
      /* Moves the pointer off the bar, then onto `part`, and reads the list that opens. */
      const listOf = async (part, head) => {
        await page.mouse.move(5, 5);
        await until(() => f.evaluate(() => !document.querySelector('[data-agent-tower-plan-bar-list]')), 5000, 100);
        await f.locator(`[data-agent-tower-plan-bar] ${part}`).first().hover();
        return until(() => f.evaluate((want) => {
          const l = document.querySelector('[data-agent-tower-plan-bar-list]'), h = l && l.querySelector('.apb-head');
          if (!h || !want.test(h.textContent)) return null;
          const m = l.querySelector('.apb-more');
          return { head: h.textContent, rows: [...l.querySelectorAll('.apb-li .apb-text')].map((e) => e.textContent), more: m ? m.textContent : '' };
        }, head), 5000, 100);
      };
      const doing = await listOf('.apb-b[data-state="doing"]', /^2 doing$/);
      check(!!doing && sameList(doing.rows, ['34 Port module 1', '35 Port module 2']) && !doing.more,
        'the doing bubble lists both doing rows, though 33 open rows come before them in the plan', doing);
      const box = async () => {
        const bar = await f.locator('[data-agent-tower-plan-bar]').boundingBox().catch(() => null);
        const list = await f.locator('[data-agent-tower-plan-bar-list]').boundingBox().catch(() => null);
        return bar && list ? { x: Math.min(bar.x, list.x), y: Math.min(bar.y, list.y), width: Math.max(bar.x + bar.width, list.x + list.width) - Math.min(bar.x, list.x),
          height: Math.max(bar.y + bar.height, list.y + list.height) - Math.min(bar.y, list.y) } : bar;
      };
      await look('plan-bar-long-doing', { pointer: true, expect: 'The plan bar of a long plan, with the doing bubble hovered. The list above it is headed 2 doing and has two rows, 34 Port module 1 and 35 Port module 2, each with a blue triangle; there is no "and N more" line.' }, await box());
      const waiting = await listOf('.apb-b[data-state="waiting"]', /^31 waiting$/);
      check(!!waiting && waiting.rows.length === 30 && waiting.rows[0] === '36 Wait for build 1' && waiting.rows[29] === '65 Wait for build 30' && waiting.more === 'and 1 more',
        'the waiting bubble lists rows 36 to 65, all past the first 30 open rows, and counts row 66 under "and 1 more"; the question for the user is not among them', waiting && { ...waiting, rows: waiting.rows.slice(0, 2).concat(waiting.rows.slice(-1)) });
      const todo = await listOf('.apb-b[data-state="todo"]', /^33 to do$/);
      check(!!todo && todo.rows.length === 30 && todo.rows[29] === '30 Write part 30' && todo.more === 'and 3 more',
        'the to do bubble lists 30 of its 33 rows and counts the rest under "and 3 more"', todo && { ...todo, rows: todo.rows.slice(-1) });
      const ask = await listOf('.apb-q', /^1 question for you$/);
      check(!!ask && sameList(ask.rows, ['67 JSON or YAML?']), '"1 to decide" lists the question of row 67, the last row of the plan', ask);
      const rest = await listOf('> .apb-plan', /^67 rows not done$/);
      check(!!rest && rest.rows.length === 30 && rest.rows[29] === '30 Write part 30' && rest.more === 'and 37 more open',
        'and the list icon and Work plan still list the first 30 open rows, with the other 37 counted', rest && { ...rest, rows: rest.rows.slice(-1) });
      /* Nowhere else on the bar opens that list, or any: moved from Work plan onto the space between the parts the list goes,
         and the arrow and the bar's edge above a bubble open none. */
      const headNow = () => f.evaluate(() => { const h = document.querySelector('[data-agent-tower-plan-bar-list] .apb-head'); return h ? h.textContent : null; }).catch(() => null);
      const barAt = await f.locator('[data-agent-tower-plan-bar]').boundingBox().catch(() => null);
      /* The room's own element is empty and has no height, so the pointer goes onto the bar at the room's middle. */
      const roomAt = await f.evaluate(() => {
        const b = document.querySelector('[data-agent-tower-plan-bar]'), g = b && b.querySelector('.apb-gap');
        if (!g) return null;
        const br = b.getBoundingClientRect(), gr = g.getBoundingClientRect();
        return gr.width >= 4 ? (gr.left + gr.width / 2 - br.left) / br.width : null;
      }).catch(() => null);
      if (barAt && roomAt !== null) await page.mouse.move(barAt.x + roomAt * barAt.width, barAt.y + barAt.height / 2);
      const quiet = { room: barAt && roomAt !== null, gap: await until(async () => ((await headNow()) === null ? true : null), 3000, 100) };
      await sleep(800);
      quiet.gapAfter = await headNow();
      quiet.hasArrow = (await f.locator('[data-agent-tower-plan-bar] .apb-chev').count().catch(() => 0)) > 0;
      if (quiet.hasArrow) await f.locator('[data-agent-tower-plan-bar] .apb-chev').first().hover().catch(() => {});
      await sleep(800);
      quiet.arrow = await headNow();
      const bubbleAt = await f.locator('[data-agent-tower-plan-bar] .apb-b[data-state="todo"]').first().boundingBox().catch(() => null);
      if (barAt && bubbleAt) await page.mouse.move(bubbleAt.x + bubbleAt.width / 2, barAt.y + 2);
      await sleep(800);
      quiet.edge = barAt && bubbleAt ? await headNow() : 'no box';
      quiet.compact = await f.evaluate(() => document.querySelector('[data-agent-tower-plan-bar]').getAttribute('data-compact')).catch(() => null);
      check(quiet.room && !!quiet.gap && quiet.gapAfter === null && (quiet.hasArrow || quiet.compact === '1') && quiet.arrow === null && quiet.edge === null,
        'moved off Work plan onto the space between the bar\'s parts the list goes, and no list opens there, over the arrow or over the bar\'s edge above a bubble', quiet);
    } finally {
      await page.mouse.move(5, 5);
      await src('return src.close(arg);', 'long');
      await conversations(listed);
      await openNotes();
    }
  })(); },
};
