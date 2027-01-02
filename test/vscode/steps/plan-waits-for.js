// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

/* ── what a waiting row waits for (`awaits` in docs/protocol.md, Plan files), in the Work plan view and the plan bar ── */
module.exports = {
  order: 360,
  window: 'main',
  needs: ['plan-follows-tab'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('plan-follows-tab');
    const at = Date.now();
    writeBriefed(at);
    writePlan('waits', { nodes: [
      { title: 'Build', state: 'done', opened: iso(at - 2 * HOUR), closed: iso(at - HOUR) },
      { title: 'Publish', state: 'waiting', waitingOn: 'other', awaits: { row: '1' }, since: iso(at - 1800e3), opened: iso(at - 2 * HOUR) },
      { title: 'Review', state: 'waiting', waitingOn: 'session', awaits: { session: 'codex:briefed', title: 'Keeps a brief, as it was' },
        since: iso(at - 3 * HOUR), opened: iso(at - 4 * HOUR) },
      { title: 'Old helper', state: 'waiting', waitingOn: 'session', awaits: { session: 'codex:gone-helper', title: 'An old helper' },
        since: iso(at - 600e3), opened: iso(at - HOUR) }] });
    const listed = await src('return src.conversations();');
    await conversations([...listed.filter((c) => !['waits', 'briefed'].includes(c.sessionId)), conv('briefed', 'Keeps a brief', 'working', 'working'),
      conv('waits', 'Ships the release', 'working', 'working')]);
    const selected = () => pane('agentTower.workPlan').locator('.monaco-list-row.selected .label-name').first().textContent({ timeout: 2000 })
      .then((t) => t.trim()).catch(() => '');
    const hoverLink = (text) => page.locator('.monaco-hover a, .workbench-hover a').filter({ hasText: text }).first();
    try {
      await openConv('waits');
      await frontIs('Ships the release');
      await showPlanView();
      const rows = await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '3. Review') && r; }, 15000, 300);
      const desc = (t) => ((rows || []).find((r) => r.title === t) || {}).description || '';
      check(/^waiting for row 1 "Build" \(done\) · 30m · /.test(desc('2. Publish'))
        && /^waiting for "Keeps a brief" · 3h · /.test(desc('3. Review')) && /^waiting for "An old helper" · 10m · /.test(desc('4. Old helper')),
      'a waiting row names its target before how long it has waited: the other row with its title and (done), a listed conversation by its current title, and one no source lists by the title the row recorded',
      rows && rows.map((r) => [r.title, r.description]));
      const iconOf = (t) => ((rows || []).find((r) => r.title === t) || {}).icon || '';
      check(iconOf('3. Review') === 'codicon-sign-out' && iconOf('4. Old helper') === 'codicon-sign-out' && /^codicon-(clockface|watch)$/.test(iconOf('2. Publish')),
        'a row handed to another conversation has the plan bar\'s arrow out of a box, a row waiting for another row the clock',
        rows && rows.map((r) => [r.title, r.icon]));
      await look('plan-waits-for', { expect: 'The Agent Tower side bar shows the Work plan of Ships the release: 4. Old helper and 3. Review each with a blue arrow leaving an open box, 2. Publish with a grey clock, and 1. Build with a green check. Beside the waiting rows: waiting for "An old helper" · 10m, waiting for "Keeps a brief" · 3h, and waiting for row 1 "Build" (done) · 30m, in that order, each cut with an ellipsis where the side bar has no room for the rest (the time first, then the duration).' },
        page.locator('#workbench\\.parts\\.sidebar'));

      /* The row's hover: a link to the row it waits for, then one to the conversation. */
      const tip2 = await hoverText(rowLoc('agentTower.workPlan', '2. Publish'));
      check(tip2.includes('waiting for row 1 "Build" (done)'), 'the hover of a row waiting for another row has a link to it', tip2);
      const link2 = hoverLink('waiting for row 1');
      if (await link2.count()) {
        await viaUi('agentTower.showWorkPlanOf', () => link2.click({ timeout: 5000 }));
        check(!!await until(async () => (await selected()) === '1. Build', 10000, 300), 'a click on the link selects that row in the Work plan view', await selected());
      } else check(false, 'the hover\'s waiting words are a link', tip2);
      await unhover();
      const tip3 = await hoverText(rowLoc('agentTower.workPlan', '3. Review'));
      check(tip3.includes('waiting for "Keeps a brief"') && tip3.includes('It is doing: Port the importer'),
        'the hover of a row waiting for a conversation links to it and says what that conversation is doing', tip3);
      await look('plan-waits-for-hover', { pointer: true, toasts: true, expect: 'A hover box beside the row 3. Review in the Work plan view: the title in bold, waiting on another conversation for 3h, then on the next line a link reading waiting for "Keeps a brief" in the link colour, then It is doing: Port the importer, and last the date and time the row was opened, each on a line of its own with the same space between them.' },
        page.locator('.monaco-hover, .workbench-hover').first());
      const link3 = hoverLink('waiting for "Keeps a brief"');
      if (await link3.count()) {
        await viaUi('agentTower.openConversation', () => link3.click({ timeout: 5000 }));
        check(!!await frontIs('Keeps a brief'), 'a click on it opens that conversation', await frontTab());
      } else check(false, 'the hover\'s waiting words are a link', tip3);
      await unhover();

      /* The dialog's button. */
      await openConv('waits');
      await frontIs('Ships the release');
      await showPlanView();
      await viaUi('agentTower.showWorkPlanDetail', () => clickRow('agentTower.workPlan', '2. Publish'));
      const d2 = await until(dialog, 10000, 300);
      check(!!d2 && d2.buttons.includes('Open row 1') && /waiting for row 1 "Build" \(done\)/.test(d2.text),
        'the dialog of a row waiting for another row says so and has an Open row 1 button', d2);
      await look('plan-waits-for-dialog', { toasts: true, expect: 'A dialog in the middle of the window titled Publish, with waiting on something else for 30m, then waiting for row 1 "Build" (done), the date and time the row was opened, the sentence saying no description was written, and two buttons: Open row 1 and Cancel.' },
        page.locator('.monaco-dialog-box').first());
      await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Open row 1$/ }).first().click({ timeout: 10000 });
      const d1 = await until(async () => { const d = await dialog(); return d && /Build/.test(d.text) && d; }, 10000, 300);
      check(!!d1 && (await selected()) === '1. Build', 'Open row 1 closes it, selects row 1 in the Work plan view and opens that row\'s dialog', { d1, selected: await selected() });
      await page.keyboard.press('Escape');
      await until(async () => !await dialog(), 5000, 200);
      await clickRow('agentTower.workPlan', '3. Review');
      const d3 = await until(dialog, 10000, 300);
      check(!!d3 && d3.buttons.includes('Open "Keeps a brief"') && /It is doing: Port the importer/.test(d3.text),
        'the dialog of a row waiting for a conversation has an Open "<title>" button', d3);
      await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: 'Open "Keeps a brief"' }).first().click({ timeout: 10000 });
      check(!!await frontIs('Keeps a brief'), 'and it opens that conversation', await frontTab());

      /* The plan bar's hover list, in English and in Chinese. */
      await openConv('waits');
      await frontIs('Ships the release');
      /* The frame that draws the plan bar with `want` in it, and the hover list's waiting words once the pointer is on its
         list icon's part. The stand-in's page can be drawn again, in a new frame, while the old one is still listed: a frame that goes
         while it is hovered or read is looked for again, until the list is read or 20 seconds have passed. */
      const waitsIn = async (lang, want) => {
        check(!!await until(() => src('return src.showPlanBar(arg[0], arg[1]);', ['waits', lang]), 15000, 500), `the stand-in draws the plan bar in ${lang}`);
        const barFrame = () => until(async () => {
          for (const fr of page.frames()) {
            try { if (!fr.isDetached() && await fr.evaluate((w) => !!document.querySelector('[data-agent-tower-plan-bar]') && document.documentElement.innerHTML.includes(w), want)) return fr; } catch (_) { /* not that frame */ }
          }
          return null;
        }, 10000, 200);
        const end = Date.now() + 20000;
        while (Date.now() < end) {
          const f = await barFrame();
          if (!f) return null;
          try {
            await f.locator('[data-agent-tower-plan-bar] > .apb-plan').first().hover({ timeout: 5000 });
            await until(() => f.evaluate(() => !!document.querySelector('[data-agent-tower-plan-bar-list] .apb-wait')), 5000, 100);
            const words = await f.evaluate(() => [...document.querySelectorAll('[data-agent-tower-plan-bar-list] .apb-wait')].map((e) => [e.textContent, e.getAttribute('role')]));
            return { f, words };
          } catch (e) {
            if (!f.isDetached()) throw e;
          }
        }
        return null;
      };
      const box = async (f) => {
        const a = await f.locator('[data-agent-tower-plan-bar]').first().boundingBox().catch(() => null);
        const b = await f.locator('[data-agent-tower-plan-bar-list]').first().boundingBox().catch(() => null);
        return a && b ? { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.max(a.x + a.width, b.x + b.width) - Math.min(a.x, b.x),
          height: Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y, b.y) } : a;
      };
      let got = await waitsIn('en', 'Old helper');
      check(!!got && JSON.stringify(got.words) === JSON.stringify([['waiting for row 1 "Build" (done)', 'link'], ['waiting for "Keeps a brief"', 'link'],
        ['waiting for "An old helper"', 'link']]),
      'the plan bar\'s hover list names what each waiting row waits for, in plan order, as links', got && got.words);
      if (got) {
        /* Measure text with ranges, since a grid cell is always as wide as its column. */
        const fit = await got.f.evaluate(() => {
          const l = document.querySelector('[data-agent-tower-plan-bar-list]');
          const px = (v) => parseFloat(v) || 0;
          const text = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; };
          const ls = getComputedStyle(l);
          const inner = l.getBoundingClientRect().width - px(ls.paddingLeft) - px(ls.paddingRight) - px(ls.borderLeftWidth) - px(ls.borderRightWidth);
          let widest = 0;
          for (const el of l.children) {
            if (!el.classList.contains('apb-li')) { widest = Math.max(widest, text(el)); continue; }
            const s = getComputedStyle(el);
            const cells = [...el.querySelectorAll('.apb-text, .apb-wait')].map(text);
            widest = Math.max(widest, px(s.paddingLeft) + el.querySelector('.apb-icon').getBoundingClientRect().width + px(s.columnGap) + Math.max(...cells));
          }
          return { inner: Math.round(inner), widest: Math.round(widest) };
        });
        check(fit.inner - fit.widest <= 4, 'a waiting line under a row\'s title does not widen the plan bar\'s hover list', fit);
        await look('plan-waits-for-bar', { pointer: true, expect: 'The plan bar in the dark theme with a bubble outlined in blue and not filled, an arrow leaving an open box and 2 both in that blue, and then a grey bubble, a clock counting 1, and above it its hover list: 3 rows not done, then 2 Publish with a grey clock, and 3 Review and 4 Old helper each with a blue arrow leaving an open box, and under each, on its own line indented to the title of its row, its waiting words in full in the link colour: waiting for row 1 "Build" (done), waiting for "Keeps a brief" and waiting for "An old helper".' }, await box(got.f));
        const clicks = (await src('return src.state.openClicks;')).length;
        await got.f.locator('[data-agent-tower-plan-bar-list] .apb-wait').filter({ hasText: 'waiting for row 1' }).first().click({ timeout: 5000 });
        const opened = await until(async () => { const c = await src('return src.state.openClicks;'); return c.length > clicks && c[c.length - 1]; }, 5000, 200);
        check(!!opened && opened.row === '1' && !!await until(async () => (await selected()) === '1. Build', 10000, 300),
          'a click on the row\'s words asks the page to show row 1, which the Work plan view selects', { opened, selected: await selected() });
        got = await waitsIn('en', 'Old helper');
        const before = (await src('return src.state.conversationClicks;')).length;
        if (got) await got.f.locator('[data-agent-tower-plan-bar-list] .apb-wait').filter({ hasText: 'Keeps a brief' }).first().click({ timeout: 5000 });
        const conv1 = await until(async () => { const c = await src('return src.state.conversationClicks;'); return c.length > before && c[c.length - 1]; }, 5000, 200);
        check(!!conv1 && conv1.sourceId === 'codex' && conv1.sessionId === 'briefed' && !!await frontIs('Keeps a brief'),
          'and a click on the conversation\'s asks the page to open it, which brings that conversation to the front', conv1);
      }
      await openConv('waits');
      await frontIs('Ships the release');
      got = await waitsIn('zh-cn', 'Old helper');
      check(!!got && JSON.stringify(got.words.map((w) => w[0])) === JSON.stringify(['\u5728\u7b49\u7b2c 1 \u884c\u300cBuild\u300d\uff08\u5df2\u5b8c\u6210\uff09', '\u5728\u7b49\u300cKeeps a brief\u300d',
        '\u5728\u7b49\u300cAn old helper\u300d']),
      'a zh-cn page shows the waiting words in Chinese', got && got.words);
      if (got) {
        await look('plan-waits-for-bar-zh', { pointer: true, expect: 'The same plan bar and hover list on a Chinese page, the waiting lines drawn in a Chinese font: under 2 Publish \u5728\u7b49\u7b2c 1 \u884c\u300cBuild\u300d\uff08\u5df2\u5b8c\u6210\uff09, under 3 Review \u5728\u7b49\u300cKeeps a brief\u300d, and under 4 Old helper \u5728\u7b49\u300cAn old helper\u300d, each on a line of its own in the link colour. Only these lines follow the page\'s language: the header 3 rows not done and the row titles stay in English.' }, await box(got.f));
      }
      await unhover();
    } finally {
      await src('return src.close(arg);', 'waits');
      await conversations(listed);
      QPLANS();
      await openNotes();
    }
  })(); },
};
