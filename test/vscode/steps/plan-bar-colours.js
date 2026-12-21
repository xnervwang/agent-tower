// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 330,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    writeBarPlan();
    /* The plan steps that follow use the conversations listed before this step, so its conversation is added beside
       them and the list is put back at the end. */
    const listed = await src('return src.conversations();');
    await conversations([...listed.filter((c) => c.sessionId !== 'bar'), conv('bar', 'Plan bar colours', 'working', 'working')]);
    try {
      await openConv('bar');
      await frontIs('Plan bar colours');
      const drew = await until(() => src('return src.showPlanBar(arg);', 'bar'), 15000, 500);
      check(!!drew, 'the stand-in conversation draws the plan bar of shared/page/plan-bar.js from Agent Tower\'s plan summary', drew);
      const BODY = { [THEMES.dark]: 'vscode-dark', [THEMES.light]: 'vscode-light', [THEMES.hcDark]: 'vscode-high-contrast', [THEMES.hcLight]: 'vscode-high-contrast-light' };
      /* Whether the bar last checked is narrow, as it marks itself; its picture's expect says so. */
      let narrow = null;
      /* Checks the bar in theme `name` with its hover list open, and returns the box around the bar and its list, for
         the picture. */
      const barIn = async (name) => {
        await theme(name);
        const f = await barFrame();
        if (!f) { check(false, `${name}: the plan bar is drawn`); return null; }
        await until(() => f.evaluate((c) => document.body.classList.contains(c), BODY[name]), 10000, 200);
        await sleep(500);
        narrow = await f.evaluate(() => { const b = document.querySelector('[data-agent-tower-plan-bar]'); return b ? b.getAttribute('data-compact') === '1' : null; }).catch(() => null);
        /* The list icon's part at the bar's start: the word Plan is left out of a narrow bar. */
        await f.locator('[data-agent-tower-plan-bar] > .apb-plan').first().hover();
        await until(() => f.evaluate(() => !!document.querySelector('[data-agent-tower-plan-bar-list]')), 5000, 100);
        const c = await barColours(f);
        const icon = (s) => (c.bubbles[s] ? over(c.bubbles[s].icon, c.under) : null);
        const states = ['doing', 'waiting', 'discussing', 'todo'];
        check(states.every((s) => !!c.bubbles[s]) && !!c.ask, `${name}: the bar has the doing, waiting, discussing and to do bubbles and "1 to decide"`, c);
        const pairs = [];
        for (let i = 0; i < states.length; i++) for (let j = i + 1; j < states.length; j++) pairs.push([states[i], states[j], apart(icon(states[i]), icon(states[j]))]);
        check(greyish(icon('waiting')) && !greyish(icon('discussing')) && !greyish(icon('doing')),
          `${name}: the waiting bubble is a neutral grey, while doing and discussing keep their colours`, { waiting: icon('waiting'), doing: icon('doing'), discussing: icon('discussing') });
        check(pairs.every((p) => p[2] >= 60), `${name}: no two bubbles' icons are close in colour`, pairs);
        const fill = c.ask ? over(c.ask.fill, c.under) : null, words = c.ask ? over(c.ask.text, [c.ask.fill]) : null;
        const light = name === THEMES.light || name === THEMES.hcLight, amber = icon('discussing');
        check(!!fill && (apart(fill, amber) <= 2 || (light && Math.abs(hue(fill) - hue(amber)) <= 3 && lum(amber) < lum(fill))) && ratio(words, fill) >= 4.5,
          `${name}: "to decide" is filled with the amber of discussing, which a light theme darkens only in the bubble's icon, and its words are easy to read`,
          { fill, discussing: amber, words, contrast: fill && words ? ratio(words, fill) : null });
        /* An icon is drawn over its own bubble's tint, which lies over the bar. */
        const own = states.map((s) => { const b = c.bubbles[s], tint = b ? over(b.fill, c.under) : null;
          return [s, tint ? ratio(over(b.icon, [`rgb(${tint.join(', ')})`]), tint) : 0]; });
        check(own.every((x) => x[1] >= 3), `${name}: each bubble's icon stands out from the bubble's own tint at 3:1 or more`, own);
        const hc = name === THEMES.hcDark || name === THEMES.hcLight, base = over(c.under[0], c.under.slice(1));
        const edges = states.map((s) => c.bubbles[s] && [s, c.bubbles[s].edgeWidth, ratio(over(c.bubbles[s].edge, c.under), base)]);
        check(edges.every((x) => !!x && (hc ? x[1] === '1px' && x[2] >= 3 : x[1] === '0px')),
          hc ? `${name}: each bubble is outlined in the theme's contrast border` : `${name}: the bubbles have no outline`, edges);
        const waitRow = over(c.listed['Wait for the CI run'], c.under), parkRow = over(c.listed['Port to Windows'], c.under), askRow = over(c.listed['Pick the grey'], c.under);
        check(greyish(waitRow) && greyish(parkRow) && apart(waitRow, parkRow) >= 10,
          `${name}: in the bar's hover list the waiting row's clock and the parked row's pause are both grey, the parked one fainter`, { waitRow, parkRow, apart: apart(waitRow, parkRow) });
        check(apart(askRow, icon('discussing')) <= 2, `${name}: and the hover list's row waiting for the user's answer has that same amber`, { askRow, discussing: icon('discussing') });
        const bar = await f.locator('[data-agent-tower-plan-bar]').boundingBox().catch(() => null);
        const list = await f.locator('[data-agent-tower-plan-bar-list]').boundingBox().catch(() => null);
        return bar && list ? { x: Math.min(bar.x, list.x), y: Math.min(bar.y, list.y), width: Math.max(bar.x + bar.width, list.x + list.width) - Math.min(bar.x, list.x),
          height: Math.max(bar.y + bar.height, list.y + list.height) - Math.min(bar.y, list.y) } : bar;
      };
      /* Light Modern gives descriptionForeground, the colour of waiting, the text's own colour. */
      const clockOf = (name) => (name === THEMES.light ? 'a clock as dark as the text, the theme\'s description colour' : 'a grey clock');
      const barLook = (name) => {
        const light = name === THEMES.light;
        const start = narrow === true ? 'a list icon, without the word Plan since this bar is narrow' : narrow === false ? 'a list icon and the word Plan' : 'a list icon (and the word Plan where the bar is wide enough)';
        const ask = narrow === true ? 'a solid amber pill with a question mark and 1, without to decide since the bar is narrow'
          : narrow === false ? 'a solid amber pill with a question mark and 1 to decide' : 'a solid amber pill with a question mark and 1 to decide (only the question mark and 1 in a narrow bar)';
        return { pointer: true, expect: `The plan bar in the ${name} theme, one line: ${start}, then four bubbles, each a tinted pill with an icon and the number 1: a blue triangle (doing), ${clockOf(name)} (waiting), an amber speech bubble (discussing), a purple ring (to do); then at the right ${ask}, its words easy to read. The four bubbles are easy to tell apart by colour, ${light ? '' : 'the grey clock reads as quiet next to the others, '}and only the discussing bubble and the question pill share the amber${light || name === THEMES.hcLight ? ' (the bubble\'s icons a little darker than the pill)' : ''}.${name === THEMES.hcDark || name === THEMES.hcLight ? ' Each of the four bubbles is outlined in the theme\'s contrast border colour.' : ''} Above or below the bar, its hover list: 6 rows not done, with each row's icon in its state's colour; the clock of Wait for the CI run is ${light ? 'as dark as the row titles' : 'grey'}, the pause of Port to Windows a fainter grey${name === THEMES.hcDark || name === THEMES.hcLight ? ' (in a high contrast theme only a little fainter)' : ''}, and Pick the grey has an amber question mark.` };
      };
      let box = await barIn(THEMES.dark);
      await look('plan-bar-dark', barLook(THEMES.dark), box);
      await unhover();
      box = await barIn(THEMES.light);
      await look('plan-bar-light', barLook(THEMES.light), box);
      await unhover();
      box = await barIn(THEMES.hcDark);
      await look('plan-bar-hc-dark', barLook(THEMES.hcDark), box);
      await unhover();
      box = await barIn(THEMES.hcLight);
      await look('plan-bar-hc-light', barLook(THEMES.hcLight), box);
      /* The bar's own page gets no event when the pointer leaves it, so the bar would keep its hover border and its
         list open in the pictures that follow. Hovering an element of the page first scrolls the element into view. */
      {
        const f = await barFrame();
        const at = f && await f.frameElement().then((e) => e.boundingBox()).catch(() => null);
        if (at) await page.mouse.move(at.x + at.width - 30, at.y + 10);
        await sleep(300);
      }
      /* The Work plan view's icons say the same as the bar. */
      await theme(THEMES.dark);
      await showPlanView();
      const statesIn = async (name) => {
        await theme(name);
        await sleep(800);
        const rows = await until(async () => { const r = await treeRows('agentTower.workPlan'); return r && r.some((x) => /Wait for the CI run$/.test(x.title)) && r; }, 15000, 300);
        const of = (t) => (rows || []).find((x) => x.title.endsWith(t)) || {};
        const want = { 'Draw the bubbles': 'charts.blue', 'Wait for the CI run': 'descriptionForeground', 'Talk over the palette': 'charts.yellow', 'Write the docs': 'charts.purple',
          'Port to Windows': 'disabledForeground', 'Pick the grey': 'charts.yellow' };
        const wrong = [];
        for (const [t, colour] of Object.entries(want)) { const got = of(t).color, exp = await themeColor(colour); if (got !== exp) wrong.push({ row: t, got, want: `${colour} ${exp}` }); }
        check(!!rows && !wrong.length && of('Pick the grey').icon === 'codicon-question',
          `${name}: in the Work plan view, doing is blue, waiting on someone else grey, discussing and the question for the user amber, to do purple and parked a fainter grey`, wrong.length ? wrong : rows);
      };
      const statesLook = (name) => ({ expect: `The Work plan of the conversation Plan bar colours, in the Agent Tower side bar in the ${name} theme: Draw the bubbles with a blue triangle, Wait for the CI run with ${clockOf(name)}, Talk over the palette with an amber speech bubble, Write the docs with a purple ring, Port to Windows with a fainter grey pause, Pick the grey with an amber question mark, and List the states done. Waiting and parked can be told apart, and nothing but the question and the discussing row is amber.` });
      await statesIn(THEMES.dark);
      await look('plan-states-dark', statesLook(THEMES.dark), page.locator('#workbench\\.parts\\.sidebar'));
      await statesIn(THEMES.light);
      await look('plan-states-light', statesLook(THEMES.light), page.locator('#workbench\\.parts\\.sidebar'));
    } finally {
      await theme(THEMES.dark);
      await src('return src.close(arg);', 'bar');
      await conversations(listed);
      await openNotes();
    }
  })(); },
};
