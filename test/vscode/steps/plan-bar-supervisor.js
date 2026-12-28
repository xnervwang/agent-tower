// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* ── the plan bar's supervisor label (shared/page/plan-bar.js) ── */
module.exports = {
  order: 350,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    writeBarPlan();
    const listed = await src('return src.conversations();');
    await conversations([...listed.filter((c) => c.sessionId !== 'bar'), conv('bar', 'Plan bar colours', 'working', 'working')]);
    const LEAD = { sourceId: 'claude-code', sessionId: 'sup-lead', title: 'Plus supervisor', lead: true };
    const WATCH = { sourceId: 'claude-code', sessionId: 'sup-watch', title: 'Night watch', lead: false };
    const labelOf = (f) => f.evaluate(() => {
      const l = document.querySelector('[data-agent-tower-plan-bar] .apb-sup');
      if (!l) return null;
      const dim = l.querySelector('.apb-sup-dim'), q = document.querySelector('[data-agent-tower-plan-bar] .apb-q');
      return { text: l.querySelector('.apb-text').textContent, dim: dim ? dim.textContent : '', role: l.getAttribute('role'), lang: l.lang,
        ask: q ? q.textContent : null, askLang: q ? q.lang : '',
        next: l.nextElementSibling ? l.nextElementSibling.className : '', compact: document.querySelector('[data-agent-tower-plan-bar]').getAttribute('data-compact') === '1' };
    });
    /* "to decide" in the bar's language: only the number on a compact bar. */
    const askIs = (l, words) => !!l && l.ask === (l.compact ? '1' : '1' + words);
    const BODY = { [THEMES.dark]: 'vscode-dark', [THEMES.light]: 'vscode-light', [THEMES.hcDark]: 'vscode-high-contrast', [THEMES.hcLight]: 'vscode-high-contrast-light' };
    const pillsOf = (f) => f.evaluate(() => {
      const bar = document.querySelector('[data-agent-tower-plan-bar]'), cs = (e) => getComputedStyle(e);
      const sup = bar && bar.querySelector('.apb-sup'), q = bar && bar.querySelector('.apb-q'), b = bar && bar.querySelector('.apb-b');
      if (!sup || !q || !b) return null;
      const part = (e) => { const r = e.getBoundingClientRect(), s = cs(e);
        return { top: Math.round(r.top * 2) / 2, height: Math.round(r.height * 2) / 2, radius: s.borderTopLeftRadius, fill: s.backgroundColor, edge: s.borderTopColor, edgeWidth: s.borderTopWidth }; };
      const icon = sup.querySelector('.apb-icon'), pb = window.agentTowerPlanBar;
      return { sup: part(sup), ask: part(q), bubble: part(b), words: cs(sup.querySelector('.apb-text')).color, icon: icon ? cs(icon).color : '', text: cs(bar).color,
        under: [cs(bar).backgroundColor, cs(document.body).backgroundColor], lead: sup.getAttribute('data-lead'),
        colors: pb && pb.LEAD_COLOR ? { lead: pb.LEAD_COLOR, deep: pb.LEAD_DEEP, mix: pb.LEAD_MIX } : null };
    });
    /* A LEAD_COLOR or LEAD_DEEP value, var(--palette-<agent>-<name>, #rrggbb), as the [r, g, b] of its fallback, the colour a page
       without palette.css draws, such as this stand-in conversation's; null for a value of any other form. */
    const leadRgb = (v) => { const m = /^var\(--palette-[a-z-]+, (#[0-9a-f]{6})\)$/i.exec(String(v)); return m ? [1, 3, 5].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; };
    /* A label that opens its lead is drawn in the lead's agent colour (shared/page/plan-bar.js LEAD_COLOR), the deeper one
       for a pale page in a light theme and the high contrast light one (LEAD_DEEP): its fill the colour at LEAD_MIX's
       share, its words and compass the colour itself. Any other label keeps the neutral grey fill
       and the bar's text colour. The pointer is off the label, whose fill is stronger under it. */
    const capsuleIn = async (f, name) => {
      await until(() => f.evaluate((c) => document.body.classList.contains(c), BODY[name]), 10000, 200);
      await sleep(500);
      const p = await pillsOf(f).catch(() => null);
      const light = name === THEMES.light || name === THEMES.hcLight, hc = name === THEMES.hcDark || name === THEMES.hcLight;
      const fill = p ? rgbaOfCss(p.sup.fill) : null;
      check(!!p && p.sup.height === 18 && p.sup.height === p.ask.height && Math.abs(p.sup.top - p.ask.top) <= 0.5 && p.sup.radius === '9px' && p.sup.radius === p.ask.radius,
        `${name}: the supervisor label is 18 pixels high with 9-pixel corners, level with "to decide"`, p);
      const shows = p && fill ? apart(over(p.sup.fill, p.under), over(p.under[0], p.under.slice(1))) : 0;
      if (p && p.lead) {
        const k = p.colors, by = k && (light ? k.deep : k.lead), c = by && by[p.lead] ? leadRgb(by[p.lead]) : null;
        const share = k ? k.mix[light ? 'light' : 'dark'].fill / 100 : 0;
        const words = rgbaOfCss(p.words);
        check(!!c && !!fill && c.every((v, i) => Math.abs(fill[i] - v) <= 1) && Math.abs(fill[3] - share) <= 0.01 && shows >= 15,
          `${name}: a lead's label is filled with its agent's colour at ${Math.round(share * 100)}%`, p && { lead: p.lead, fill: p.sup.fill, shows });
        check(!!c && !!words && c.every((v, i) => Math.abs(words[i] - v) <= 1) && p.icon === p.words,
          `${name}: its words and compass are that colour`, p && { words: p.words, icon: p.icon });
      } else {
        const want = light ? [0, 0, 0, 0.06] : [128, 128, 128, 0.18];
        check(!!fill && want.slice(0, 3).every((v, i) => Math.abs(fill[i] - v) <= 1) && Math.abs(fill[3] - want[3]) <= 0.01 && shows >= 15 && p.words === p.text,
          `${name}: its fill is ${light ? 'black at 6%' : 'grey at 18%'}`, p && { fill: p.sup.fill, shows, words: p.words, text: p.text });
      }
      check(!!p && (hc ? p.sup.edgeWidth === '1px' && p.sup.edge === p.bubble.edge : p.sup.edgeWidth === '0px'),
        hc ? `${name}: it is outlined in the theme's contrast border` : `${name}: it has no outline`, p && { sup: p.sup, bubble: p.bubble });
    };
    /* Draws the bar again and waits until `want` accepts the label in some frame: the page is replaced, so the frame
       of the last bar may still be there for a moment. */
    const drawIn = async (lang, want) => {
      check(!!await until(() => src('return src.showPlanBar(arg[0], arg[1]);', ['bar', lang]), 15000, 500), `the stand-in draws the plan bar with its label in ${lang}`);
      return until(async () => {
        for (const f of page.frames()) {
          const l = await labelOf(f).catch(() => null);
          if (l && want(l)) return { f, l };
        }
        return null;
      }, 10000, 200);
    };
    const hoverLabel = async (f) => {
      await f.locator('[data-agent-tower-plan-bar] .apb-sup').hover();
      await until(() => f.evaluate(() => !!document.querySelector('[data-agent-tower-plan-bar-list]')), 5000, 100);
    };
    /* The bar's box, or with `list` the box around the bar and its hover list. */
    const barBox = async (f, list) => {
      const boxOf = async (sel) => ((await f.locator(sel).count().catch(() => 0)) ? f.locator(sel).first().boundingBox().catch(() => null) : null);
      const bar = await boxOf('[data-agent-tower-plan-bar]'), hover = list ? await boxOf('[data-agent-tower-plan-bar-list]') : null;
      return bar && hover ? { x: Math.min(bar.x, hover.x), y: Math.min(bar.y, hover.y), width: Math.max(bar.x + bar.width, hover.x + hover.width) - Math.min(bar.x, hover.x),
        height: Math.max(bar.y + bar.height, hover.y + hover.height) - Math.min(bar.y, hover.y) } : bar;
    };
    const sideBarShown = () => page.evaluate(() => { const b = document.getElementById('workbench.parts.sidebar'); return !!b && b.offsetWidth > 0; });
    try {
      /* The label is at the bar's right end, where a notification left by an earlier step would cover it. */
      await clearToasts();
      await src('return src.setStewards(arg);', { 'codex:bar': [LEAD, WATCH] });
      await openConv('bar');
      await frontIs('Plan bar colours');
      const named = (l, word) => l.text === 'Plus supervisor' || (!l.compact && l.text === word + 'Plus supervisor');
      let got = await drawIn('en', (l) => /Plus supervisor$/.test(l.text));
      check(!!got && named(got.l, 'Supervisor: ') && got.l.dim === 'not open' && got.l.role === 'button' && (got.l.compact || got.l.next === 'apb-chev'),
        'with a lead, the bar ends with "Supervisor: Plus supervisor" and "not open", just before the arrow', got && got.l);
      const clicks = (await src('return src.state.supervisorClicks;')).length;
      if (got) await got.f.locator('[data-agent-tower-plan-bar] .apb-sup').click();
      const clicked = await until(async () => { const c = await src('return src.state.supervisorClicks;'); return c.length > clicks && c[c.length - 1]; }, 5000, 200);
      check(!!clicked && clicked.sourceId === 'claude-code' && clicked.sessionId === 'sup-lead' && clicked.title === 'Plus supervisor',
        'clicking the label asks the page to open the lead', clicked);
      check(askIs(got && got.l, ' to decide'), 'and "to decide" stays in English', got && got.l);
      got = await drawIn('zh-cn', (l) => l.dim === '\u672a\u6253\u5f00');
      check(!!got && named(got.l, '\u4e3b\u7ba1\uff1a') && got.l.lang === 'zh-CN', 'in Chinese it reads \u4e3b\u7ba1\uff1a and the title, then \u672a\u6253\u5f00', got && got.l);
      check(askIs(got && got.l, ' \u5f85\u4f60\u5b9a') && got.l.askLang === 'zh-CN', 'and "to decide" reads \u5f85\u4f60\u5b9a after the number, or only the number on a compact bar', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        const rows = await got.f.evaluate(() => [...document.querySelectorAll('[data-agent-tower-plan-bar-list] > div')].map((d) => d.textContent));
        check(JSON.stringify(rows) === JSON.stringify(['\u8fd9\u4e2a\u5bf9\u8bdd\u7684\u4e3b\u7ba1', 'Plus supervisor\uff08\u76d1\u7763\uff0c\u672a\u6253\u5f00\uff09', 'Night watch\uff08\u65c1\u89c2\uff0c\u672a\u6253\u5f00\uff09']),
          'its hover marks the lead \u76d1\u7763 and the observer \u65c1\u89c2', rows);
        await look('plan-bar-supervisor', { pointer: true, expect: 'The plan bar in the dark theme, with its bubbles and the amber question pill, which reads 1 \u5f85\u4f60\u5b9a (only 1 where the bar is narrow). At its right end, before the arrow (a narrow bar has none), an orange capsule, as the lead Plus supervisor is a Claude Code conversation: a faint orange fill with a thin orange edge, holding an orange compass and \u4e3b\u7ba1\uff1aPlus supervisor in orange, or only Plus supervisor where the bar has no room for \u4e3b\u7ba1\uff1a, followed by \u672a\u6253\u5f00 in grey; the title may end in an ellipsis. Above or below the bar, its hover list: \u8fd9\u4e2a\u5bf9\u8bdd\u7684\u4e3b\u7ba1, then Plus supervisor\uff08\u76d1\u7763\uff0c\u672a\u6253\u5f00\uff09 and Night watch\uff08\u65c1\u89c2\uff0c\u672a\u6253\u5f00\uff09, each with a compass.' }, await barBox(got.f, true));
        await unhover();
      }
      /* With the side bar closed the editor, and so the bar, has room for the whole label. */
      if (await sideBarShown()) await exec('workbench.action.closeSidebar');
      got = await drawIn('en', (l) => l.dim === 'not open');
      if (got) {
        await hoverLabel(got.f);
        await look('plan-bar-supervisor-wide', { pointer: true, expect: 'The plan bar in the dark theme, wider: the word Plan, its bubbles and the amber 1 to decide pill, then at its right end an orange capsule (a faint orange fill with a thin orange edge; the lead Plus supervisor is a Claude Code conversation) holding an orange compass and Supervisor: Plus supervisor in orange, underlined while the pointer is on it (only Plus supervisor where the bar has no room for Supervisor:), followed by not open in grey, and the arrow last. Above or below the bar, its hover list: Supervisors of this conversation, then Plus supervisor (lead, not open) and Night watch (observing, not open), each with a compass.' }, await barBox(got.f, true));
        await unhover();
      }
      /* A newly drawn page applies :hover from where the pointer last was in its frame, even with the pointer now outside
         it, so the pointer first moves over the empty page above the bar. */
      const pointerAbove = async (box) => { if (box) { await page.mouse.move(box.x + 20, Math.max(0, box.y - 80)); await sleep(200); } };
      got = await drawIn('zh-cn', (l) => l.dim === '\u672a\u6253\u5f00');
      if (got) {
        const box = await barBox(got.f, false);
        await pointerAbove(box);
        await look('plan-bar-supervisor-wide-zh', { expect: 'The same wide bar in Chinese, the word Plan still in English, with no hover list: the amber pill reads 1 \u5f85\u4f60\u5b9a; at the right end the same orange capsule holding an orange compass and \u4e3b\u7ba1\uff1aPlus supervisor in orange, not underlined (only Plus supervisor where the bar has no room for \u4e3b\u7ba1\uff1a), followed by \u672a\u6253\u5f00 in grey, and the arrow last.' }, box);
      }
      /* Traditional Chinese for a page in zh-TW, zh-HK or zh-Hant. */
      got = await drawIn('zh-tw', (l) => l.dim === '\u672a\u6253\u958b');
      check(!!got && named(got.l, '\u4e3b\u7ba1\uff1a') && got.l.lang === 'zh-TW' && askIs(got.l, ' \u5f85\u4f60\u5b9a'),
        'in Traditional Chinese it reads \u4e3b\u7ba1\uff1a and the title, then \u672a\u6253\u958b, and "to decide" reads \u5f85\u4f60\u5b9a', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        const rows = await got.f.evaluate(() => [...document.querySelectorAll('[data-agent-tower-plan-bar-list] > div')].map((d) => d.textContent));
        check(JSON.stringify(rows) === JSON.stringify(['\u9019\u500b\u5c0d\u8a71\u7684\u4e3b\u7ba1', 'Plus supervisor\uff08\u76e3\u7763\uff0c\u672a\u6253\u958b\uff09', 'Night watch\uff08\u65c1\u89c0\uff0c\u672a\u6253\u958b\uff09']),
          'and its hover marks the lead \u76e3\u7763 and the observer \u65c1\u89c0', rows);
        await unhover();
      }
      /* The label beside "to decide" in each theme, wide and with no hover list. */
      got = await drawIn('en', (l) => l.dim === 'not open');
      if (got) {
        const capsuleLook = (name) => {
          const light = name === THEMES.light || name === THEMES.hcLight, hc = name === THEMES.hcDark || name === THEMES.hcLight;
          return { expect: `The wide plan bar in the ${name} theme, with no hover list: the word Plan, its bubbles and the amber 1 to decide pill, then at the right end a capsule as tall and as round as that pill, in orange as the lead Plus supervisor is a Claude Code conversation: ${light ? 'a pale peach fill' : 'a faint orange fill'} with a thin ${light ? 'deep ' : ''}orange edge${hc ? ', and outlined in the theme\'s contrast border like the bubbles' : ''}. In it a compass and Supervisor: Plus supervisor in ${light ? 'a deep orange, clearly readable on the pale fill' : 'orange'} (only Plus supervisor where it has no room for Supervisor:), followed by not open in ${name === THEMES.light ? 'the theme\'s description colour, which Light Modern makes as dark as the text' : 'grey'}; the arrow last.` };
        };
        const inTheme = async (name) => { await theme(name); const box = await barBox(got.f, false); await pointerAbove(box); await capsuleIn(got.f, name); return box; };
        await look('plan-bar-supervisor-dark', capsuleLook(THEMES.dark), await inTheme(THEMES.dark));
        await look('plan-bar-supervisor-light', capsuleLook(THEMES.light), await inTheme(THEMES.light));
        await look('plan-bar-supervisor-hc-dark', capsuleLook(THEMES.hcDark), await inTheme(THEMES.hcDark));
        await look('plan-bar-supervisor-hc-light', capsuleLook(THEMES.hcLight), await inTheme(THEMES.hcLight));
        await theme(THEMES.dark);
        await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[THEMES.dark]), 10000, 200);
        /* A narrow bar, for a conversation whose lead is not open. */
        const fitted = (f) => f.evaluate(async () => {
          /* The bar fits its label in its ResizeObserver, which runs with the next frame. */
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const bar = document.querySelector('[data-agent-tower-plan-bar]'), sup = bar && bar.querySelector('.apb-sup');
          if (!bar) return null;
          const cs = (e) => getComputedStyle(e), at = (e) => e.getBoundingClientRect(), b = at(bar);
          const end = b.right - parseFloat(cs(bar).borderRightWidth) - parseFloat(cs(bar).paddingRight), q = bar.querySelector('.apb-q');
          const out = { width: Math.round(b.width), compact: bar.getAttribute('data-compact') === '1', fit: sup ? sup.getAttribute('data-fit') : null,
            askInBar: !!q && at(q).right <= end + 0.5 };
          if (!sup || cs(sup).display === 'none') return Object.assign(out, { hidden: true });
          const on = (e) => !!e && cs(e).display !== 'none' && at(e).width > 0;
          const text = sup.querySelector('.apb-text'), dim = sup.querySelector('.apb-sup-dim'), compass = sup.querySelector('.apb-icon');
          const s = at(sup), inner = s.right - parseFloat(cs(sup).borderRightWidth) - parseFloat(cs(sup).paddingRight);
          const shown = [compass, text, dim].filter(on);
          return Object.assign(out, { hidden: false, pad: parseFloat(cs(sup).paddingRight), inBar: s.right <= end + 0.5, compass: on(compass),
            room: shown.length ? +(inner - Math.max.apply(null, shown.map((e) => at(e).right))).toFixed(2) : null,
            title: on(text) ? { text: text.textContent, cw: text.clientWidth, sw: text.scrollWidth, least: window.agentTowerPlanBar.READABLE * parseFloat(cs(text).fontSize) } : null,
            dim: on(dim) ? { text: dim.textContent, whole: dim.scrollWidth <= dim.clientWidth + 1 } : null });
        });
        const tidy = (l) => !!l && l.compact && (l.hidden || (l.inBar && l.room >= -0.5 && l.compass && (!l.dim || (l.dim.whole && l.dim.text === 'not open'))
          && (l.title ? l.title.text === 'Plus supervisor' && (l.title.sw <= l.title.cw + 1 || l.title.cw >= l.title.least - 0.5) : l.fit === 'icon')));
        const whole = (l) => l.title.sw <= l.title.cw + 1;
        /* The lead is a Claude Code conversation, so the capsule is orange: a faint fill and a thin edge, and its compass
           and words orange. */
        const capsule = (name) => (name === THEMES.light ? 'the pale peach capsule with a thin deep orange edge,' : 'the faint orange capsule with a thin orange edge,');
        const ink = (name) => (name === THEMES.light ? 'deep orange' : 'orange');
        const holds = (l, name) => (l.hidden ? 'no supervisor capsule'
          : !l.title ? `${capsule(name)} holding only the ${ink(name)} compass, centred in it`
          : `${capsule(name)} holding a compass and Plus supervisor in ${ink(name)}${whole(l) ? '' : ' cut short with an ellipsis after a few letters'}, `
            + (l.dim ? 'then not open in grey' : 'and nothing else'));
        const narrowLook = (name, width, l) => ({ expect: `A narrow plan bar, ${width} CSS pixels wide, in the ${name} theme, with no hover list: a list icon without the word Plan, `
          + `the four bubbles and a solid amber pill with a question mark and 1${l.askInBar ? '' : ', the pill cut off at the bar\'s right edge'}, and no arrow; `
          + `then ${holds(l, name)}.${l.hidden ? '' : ' Everything in the capsule stays clear of its rounded right end.'}`
          + `${name === THEMES.hcDark ? ` The bubbles${l.hidden ? ' are' : ' and the capsule are'} outlined in the theme's contrast border.` : ''}` });
        /* Each name written out, as test/parts/77-ui-features.js finds a feature's pictures by look('<name>'. */
        const picture = (name, width, at, box) => (width === 280
          ? (name === THEMES.dark ? look('plan-bar-supervisor-narrow-280-dark', at, box) : name === THEMES.light ? look('plan-bar-supervisor-narrow-280-light', at, box)
            : look('plan-bar-supervisor-narrow-280-hc-dark', at, box))
          : (name === THEMES.dark ? look('plan-bar-supervisor-narrow-240-dark', at, box) : name === THEMES.light ? look('plan-bar-supervisor-narrow-240-light', at, box)
            : look('plan-bar-supervisor-narrow-240-hc-dark', at, box)));
        const hostWidth = (w) => got.f.evaluate((px) => { document.getElementById('plan-bar-host').style.maxWidth = px + 'px'; }, w);
        for (const width of [280, 240]) {
          const seen = {};
          for (const name of [THEMES.dark, THEMES.light, THEMES.hcDark]) {
            await theme(name);
            await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[name]), 10000, 200);
            /* First a pixel wider than wanted: the bar fits its label again only when its width changes, not when
               the theme does. */
            await hostWidth(width + 1);
            await until(() => fitted(got.f).then((x) => x && x.width === width + 1), 5000, 100).catch(() => null);
            await hostWidth(width);
            const l = await until(() => fitted(got.f).then((x) => x && x.width === width && x), 5000, 100).catch(() => null);
            seen[name] = l;
            check(tidy(l), `${name}, ${width} pixels wide: everything in the label stays clear of its right padding, "not open" is never cut, and the title is never cut below READABLE`, l);
            const box = await barBox(got.f, false);
            await pointerAbove(box);
            if (l) await picture(name, width, narrowLook(name, width, l), box);
          }
          const a = seen[THEMES.dark], h = seen[THEMES.hcDark];
          check(!!a && !!h && a.fit === h.fit && (!a.title || (!!h.title && Math.abs(a.title.cw - h.title.cw) <= 1)),
            `${width} pixels wide, the high contrast outline leaves the label as much room as the dark theme does`, { dark: a, hc: h });
        }
        /* Narrows the compact bar 4 pixels at a time in the dark and the high contrast theme, then takes pictures in
           each. */
        const form = (l) => (!l ? -1 : l.hidden ? 3 : !l.title ? 2 : l.dim ? 0 : 1);
        const sweep = async (name) => {
          await theme(name);
          await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[name]), 10000, 200);
          const seen = [];
          for (let w = 396; w >= 240; w -= 4) {
            await hostWidth(w);
            seen.push({ w, l: await until(() => fitted(got.f).then((x) => x && x.width === w && x), 5000, 100).catch(() => null) });
          }
          return seen;
        };
        const swept = {};
        for (const name of [THEMES.dark, THEMES.hcDark]) {
          const seen = swept[name] = await sweep(name);
          const forms = seen.map((x) => form(x.l));
          check(seen.every((x) => tidy(x.l)), `${name}: the label stays inside its capsule at every width`,
            seen.filter((x) => !tidy(x.l)));
          check(forms.every((f, i) => f >= 0 && (!i || f >= forms[i - 1])) && forms.some((f) => f <= 1),
            `${name}: the label shows its title at 396 pixels, and each narrower width shows the same form or a smaller one`,
            seen.map((x) => `${x.w}:${form(x.l)}${x.l && x.l.title ? '/' + x.l.title.cw : ''}`).join(' '));
        }
        const differ = swept[THEMES.dark].filter((x, i) => { const h = swept[THEMES.hcDark][i].l;
          return form(x.l) !== form(h) || (!!x.l && !!x.l.title && (!h.title || Math.abs(x.l.title.cw - h.title.cw) > 1)); });
        check(!differ.length, 'the label takes the same form in the high contrast theme as in the dark one', differ);
        const widest = (f) => { const x = swept[THEMES.dark].find((y) => form(y.l) === f); return x ? x.w : 0; };
        for (const [f, dark, hc] of [[1, 'title-dark', 'title-hc-dark'], [2, 'compass-dark', 'compass-hc-dark']]) {
          const w = widest(f);
          if (!w) continue;
          for (const name of [THEMES.dark, THEMES.hcDark]) {
            await theme(name);
            await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[name]), 10000, 200);
            await hostWidth(w + 1);
            await until(() => fitted(got.f).then((x) => x && x.width === w + 1), 5000, 100).catch(() => null);
            await hostWidth(w);
            const l = await until(() => fitted(got.f).then((x) => x && x.width === w && x), 5000, 100).catch(() => null);
            const box = await barBox(got.f, false);
            await pointerAbove(box);
            if (!l) continue;
            const at = narrowLook(name, w, l), key = name === THEMES.dark ? dark : hc;
            if (key === 'title-dark') await look('plan-bar-supervisor-narrow-title-dark', at, box);
            else if (key === 'title-hc-dark') await look('plan-bar-supervisor-narrow-title-hc-dark', at, box);
            else if (key === 'compass-dark') await look('plan-bar-supervisor-narrow-compass-dark', at, box);
            else await look('plan-bar-supervisor-narrow-compass-hc-dark', at, box);
          }
        }
        /* Back to the host's own max-width, which test/vscode/source/extension.js sets. */
        await hostWidth(680);
        await theme(THEMES.dark);
        await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[THEMES.dark]), 10000, 200);
      }
      await src('return src.setStewards(arg);', { 'codex:bar': [WATCH] });
      got = await drawIn('zh-cn', (l) => l.dim === '' && !/^No/.test(l.text) && !/\uff1a/.test(l.text));
      check(!!got && got.l.text === '\u65e0\u4eba\u76d1\u7763', 'with only an observer, in Chinese it says \u65e0\u4eba\u76d1\u7763', got && got.l);
      got = await drawIn('zh-tw', (l) => l.lang === 'zh-TW' && !/\uff1a/.test(l.text));
      check(!!got && got.l.text === '\u7121\u4eba\u76e3\u7763', 'and in Traditional Chinese \u7121\u4eba\u76e3\u7763', got && got.l);
      got = await drawIn('en', (l) => l.text === 'No lead supervisor');
      check(!!got && got.l.text === 'No lead supervisor' && got.l.role === null, 'with only an observer it says "No lead supervisor" and is not a button', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        await look('plan-bar-supervisor-no-lead', { pointer: true, expect: 'The wide plan bar with only an observer: at its right end a compass and No lead supervisor, not underlined though the pointer is on it and with nothing in grey after it, and the arrow last. Above or below the bar, its hover list: Supervisors of this conversation, then Night watch (observing, not open) with a compass.' }, await barBox(got.f, true));
        await unhover();
      }
      /* A supervisor's own conversation: the conversations it leads and observes, from the source's managedBy(). One of
         them is in this window's entry, so it is the one not marked "not open". */
      await src('return src.setStewards(arg);', {});
      await src('return src.setShown(arg);', ['mg-export']);
      /* The core reads the window entries again at most every 2 seconds. */
      await sleep(2200);
      await src('return src.setManaged(arg);', { 'codex:bar': {
        leads: [{ sourceId: 'codex', sessionId: 'mg-export', title: 'Export the ledger' }, { sourceId: 'claude-code', sessionId: 'mg-port', title: 'Port to Windows' }],
        observes: [{ sourceId: 'codex', sessionId: 'mg-docs', title: 'Write the docs' }] } });
      const listOf = (f) => f.evaluate(() => [...document.querySelectorAll('[data-agent-tower-plan-bar-list] > div')].map((d) => d.textContent));
      got = await drawIn('en', (l) => ['Leads 2 · Observes 1', 'Lead 2 · Obs 1', 'L2 · O1'].includes(l.text));
      check(!!got && got.l.dim === '' && got.l.role === 'button' && (got.l.compact || got.l.next === 'apb-chev'),
        'a supervisor\'s own bar ends with "Leads 2 · Observes 1" (or a shorter form where it has no room), a button, just before the arrow', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        const rows = await listOf(got.f);
        check(JSON.stringify(rows) === JSON.stringify(['Conversations this supervisor manages', 'Export the ledger (lead)', 'Port to Windows (lead, not open)', 'Write the docs (observing, not open)']),
          'its hover lists the conversations it leads, then the one it observes, with "not open" on those no window shows', rows);
        await look('plan-bar-supervisor-manages', { pointer: true, expect: 'The wide plan bar of a supervisor\'s own conversation in the dark theme: the word Plan, its bubbles and the amber 1 to decide pill, then at its right end a light grey capsule holding a compass and Leads 2 · Observes 1, underlined while the pointer is on it (Lead 2 · Obs 1, or L2 · O1, where the bar has no room for the whole label), with nothing in grey after it, and the arrow last. Above or below the bar, its hover list: Conversations this supervisor manages, then Export the ledger (lead), Port to Windows (lead, not open) and Write the docs (observing, not open), each with a compass.' }, await barBox(got.f, true));
        const before = (await src('return src.state.managedClicks;')).length;
        await got.f.locator('[data-agent-tower-plan-bar] .apb-sup').click();
        const clicked = await until(async () => { const c = await src('return src.state.managedClicks;'); return c.length > before && c[c.length - 1]; }, 5000, 200);
        check(!!clicked && clicked.sourceId === 'codex' && clicked.sessionId === 'bar' && Object.keys(clicked).length === 2,
          'clicking it gives the page the supervisor\'s own ids, for it to open the Supervisor panel', clicked);
        await unhover();
      }
      /* A supervisor's own label in Chinese. */
      const mineZh = (l) => /\d/.test(l.text) && !/^L/.test(l.text);
      const zhLabel = ['\u76d1\u7763 2 · \u65c1\u89c2 1', '\u76d1 2 · \u65c1 1', '\u76d12 · \u65c11'];
      const zhRows = ['\u8fd9\u4e2a\u4e3b\u7ba1\u7ba1\u7740\u7684\u5bf9\u8bdd', 'Export the ledger\uff08\u76d1\u7763\uff09', 'Port to Windows\uff08\u76d1\u7763\uff0c\u672a\u6253\u5f00\uff09', 'Write the docs\uff08\u65c1\u89c2\uff0c\u672a\u6253\u5f00\uff09'];
      const zhLook = (where) => `${where}, the word Plan still in English: the amber pill reads 1 \u5f85\u4f60\u5b9a; at the right end a light grey capsule holding a compass and \u76d1\u7763 2 · \u65c1\u89c2 1, underlined while the pointer is on it (\u76d1 2 · \u65c1 1, or \u76d12 · \u65c11, where the bar has no room for the whole label), and the arrow last. Above or below the bar, its hover list: \u8fd9\u4e2a\u4e3b\u7ba1\u7ba1\u7740\u7684\u5bf9\u8bdd, then Export the ledger\uff08\u76d1\u7763\uff09, Port to Windows\uff08\u76d1\u7763\uff0c\u672a\u6253\u5f00\uff09 and Write the docs\uff08\u65c1\u89c2\uff0c\u672a\u6253\u5f00\uff09, each with a compass.`;
      got = await drawIn('zh-cn', mineZh);
      check(!!got && zhLabel.includes(got.l.text) && askIs(got.l, ' \u5f85\u4f60\u5b9a'), 'in Chinese it reads \u76d1\u7763 2 · \u65c1\u89c2 1, and "to decide" \u5f85\u4f60\u5b9a', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        const rows = await listOf(got.f);
        check(JSON.stringify(rows) === JSON.stringify(zhRows), 'and its hover list in Chinese', rows);
        await look('plan-bar-supervisor-manages-zh', { pointer: true, expect: zhLook('The same wide bar in Chinese') }, await barBox(got.f, true));
        await unhover();
        /* The same in the light theme. */
        await theme(THEMES.light);
        await capsuleIn(got.f, THEMES.light);
        await hoverLabel(got.f);
        await look('plan-bar-supervisor-manages-light-zh', { pointer: true, expect: zhLook(`The same wide bar in Chinese in the ${THEMES.light} theme, the capsule's grey a little darker than the bar`) }, await barBox(got.f, true));
        await unhover();
        await theme(THEMES.dark);
        await until(() => got.f.evaluate((c) => document.body.classList.contains(c), BODY[THEMES.dark]), 10000, 200);
      }
      got = await drawIn('zh-tw', (l) => mineZh(l) && l.lang === 'zh-TW');
      check(!!got && ['\u76e3\u7763 2 · \u65c1\u89c0 1', '\u76e3 2 · \u65c1 1', '\u76e32 · \u65c11'].includes(got.l.text) && askIs(got.l, ' \u5f85\u4f60\u5b9a') && got.l.askLang === 'zh-TW',
        'in Traditional Chinese it reads \u76e3\u7763 2 · \u65c1\u89c0 1, and "to decide" \u5f85\u4f60\u5b9a', got && got.l);
      if (got) {
        await hoverLabel(got.f);
        const rows = await listOf(got.f);
        check(JSON.stringify(rows) === JSON.stringify(['\u9019\u500b\u4e3b\u7ba1\u7ba1\u8457\u7684\u5c0d\u8a71', 'Export the ledger\uff08\u76e3\u7763\uff09', 'Port to Windows\uff08\u76e3\u7763\uff0c\u672a\u6253\u958b\uff09', 'Write the docs\uff08\u65c1\u89c0\uff0c\u672a\u6253\u958b\uff09']),
          'and its hover list in Traditional Chinese', rows);
        await look('plan-bar-supervisor-manages-zh-tw', { pointer: true, expect: 'The same wide bar in Traditional Chinese: the amber pill reads 1 \u5f85\u4f60\u5b9a; at the right end a light grey capsule holding a compass and \u76e3\u7763 2 · \u65c1\u89c0 1 (\u76e3 2 · \u65c1 1, or \u76e32 · \u65c11, where the bar has no room for the whole label), and the arrow last. Above or below the bar, its hover list: \u9019\u500b\u4e3b\u7ba1\u7ba1\u8457\u7684\u5c0d\u8a71, then Export the ledger\uff08\u76e3\u7763\uff09, Port to Windows\uff08\u76e3\u7763\uff0c\u672a\u6253\u958b\uff09 and Write the docs\uff08\u65c1\u89c0\uff0c\u672a\u6253\u958b\uff09, each with a compass.' }, await barBox(got.f, true));
        await unhover();
      }
      got = await drawIn('en', (l) => /^Lead/.test(l.text));
      if (got) {
        /* A narrower page: the bar's own ResizeObserver draws it compact. */
        await got.f.evaluate(() => { document.getElementById('plan-bar-host').style.maxWidth = '340px'; });
        const narrowed = await until(() => labelOf(got.f).then((l) => l && l.compact && l), 5000, 200).catch(() => null);
        const whole = await got.f.evaluate(() => { const t = document.querySelector('[data-agent-tower-plan-bar] .apb-sup .apb-text'); return !!t && t.scrollWidth <= t.clientWidth + 1; }).catch(() => null);
        check(!!narrowed && (narrowed.text === 'Lead 2 · Obs 1' || narrowed.text === 'L2 · O1') && whole === true,
          'a compact bar shows "Lead 2 · Obs 1", or "L2 · O1" when that does not fit, without cutting it', Object.assign({ whole }, narrowed));
        const box = await barBox(got.f, false);
        if (box) { await page.mouse.move(box.x + 20, Math.max(0, box.y - 80)); await sleep(200); }
        await look('plan-bar-supervisor-manages-narrow', { expect: 'A narrow plan bar of a supervisor\'s own conversation, with no hover list: a list icon without the word Plan, its bubbles and a solid amber pill with a question mark and 1, then at its right end a light grey capsule holding a compass and Lead 2 · Obs 1, or L2 · O1 where the bar has no room for that, shown whole with no ellipsis, and no arrow.' }, box);
        /* A little wider and still under the compact width, where the short form has room again. */
        await got.f.evaluate(() => { document.getElementById('plan-bar-host').style.maxWidth = '396px'; });
        const roomier = await until(() => got.f.evaluate(() => {
          const b = document.querySelector('[data-agent-tower-plan-bar]'), t = b && b.querySelector('.apb-sup .apb-text');
          return b && t && b.getAttribute('data-compact') === '1' && b.getBoundingClientRect().width > 390
            ? { text: t.textContent, whole: t.scrollWidth <= t.clientWidth + 1 } : null;
        }), 5000, 200).catch(() => null);
        check(!!roomier && (roomier.text === 'Lead 2 · Obs 1' || roomier.text === 'L2 · O1') && roomier.whole === true,
          'a compact bar a little wider still shows its label whole, "Lead 2 · Obs 1" where that fits', roomier);
        await look('plan-bar-supervisor-manages-short', { expect: 'The same narrow plan bar a little wider, still with no word Plan and no arrow: at its right end the light grey capsule with a compass and Lead 2 · Obs 1, shown whole with no ellipsis (L2 · O1 only where the bar has no room for that).' },
          await barBox(got.f, false));
      }
      await src('return src.setManaged(arg);', {});
      await src('return src.setShown(arg);', []);
      check(!!await until(() => src('return src.showPlanBar(arg[0], arg[1]);', ['bar', 'en']), 15000, 500), 'the bar is drawn again with no supervisors');
      const bare = await until(async () => {
        for (const f of page.frames()) {
          const s0 = await f.evaluate(() => ({ bar: !!document.querySelector('[data-agent-tower-plan-bar] .apb-b'), label: !!document.querySelector('.apb-sup') })).catch(() => null);
          if (s0 && s0.bar && !s0.label) return s0;
        }
        return null;
      }, 10000, 200);
      check(!!bare, 'without supervisors the bar has no label', bare);
    } finally {
      await theme(THEMES.dark);
      if (!await sideBarShown().catch(() => true)) await exec('workbench.action.toggleSidebarVisibility');
      await src('return src.setStewards(arg);', {});
      await src('return src.setManaged(arg);', {});
      await src('return src.setShown(arg);', []);
      await src('return src.close(arg);', 'bar');
      await conversations(listed);
      await openNotes();
    }
  })(); },
};
