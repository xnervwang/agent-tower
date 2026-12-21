// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* The stripes and the row in front, measured in each kind of theme. */
module.exports = {
  order: 610,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    otherWindow(['sl-other']);
    await showSessions('agentTower.sessions');
    const BLUE = { dark: [37, 99, 235], light: [29, 78, 216], hcDark: [48, 112, 240], hcLight: [30, 64, 175] };
    const drawn = async () => {
      await slAway();
      const css = await sl.evaluate(([other, term, plain]) => {
        const row = (t) => [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((r) => r.querySelector('.sl-title').textContent === t);
        const st = (e) => (e ? getComputedStyle(e) : null);
        const here = document.querySelector('.sl-section[data-key="ungrouped"] .sl-stripe.s-here'), away = row(other) && row(other).querySelector('.sl-stripe');
        const dot = document.querySelector('.sl-dot.d-red'), title = row(term) && row(term).querySelector('.sl-title');
        const part = (t, sel) => row(t) && st(row(t).querySelector(sel));
        return { here: here && st(here).backgroundColor, away: away && st(away).borderTopColor, awayFill: away && st(away).backgroundColor, awayWidth: away && st(away).borderTopWidth,
          dot: dot && st(dot).backgroundColor, body: st(document.body).backgroundColor, cursorTerm: row(term) && st(row(term)).cursor,
          cursorWindow: row(other) && st(row(other)).cursor, termColor: title && title.style.color, termOpacity: title && st(title).opacity,
          otherColor: row(other) && part(other, '.sl-title').color, otherOpacity: row(other) && part(other, '.sl-title').opacity,
          otherTime: row(other) && part(other, '.sl-time').color, otherTimeOpacity: row(other) && part(other, '.sl-time').opacity,
          plainColor: row(plain) && part(plain, '.sl-title').color, plainOpacity: row(plain) && part(plain, '.sl-title').opacity,
          termLogo: row(term) && st(row(term).querySelector('.sl-logo-img')).opacity };
      }, [SLT.other, SLT.ocTerm, SLT.quiet]);
      const cur = await pixelOf(sl.locator('.sl-section[data-key="ungrouped"] .sl-row.sl-current').first(), 0.6, 3);
      const head = await pixelOf(sl.locator('.sl-section[data-key="ungrouped"] > .sl-head'), 0.6, 0.5);
      return { css, cur, head };
    };
    const judge = (which, d, { tint = true } = {}) => {
      const here = rgbaOf(d.css.here), away = rgbaOf(d.css.away), dot = rgbaOf(d.css.dot), body = rgbaOf(d.css.body);
      check(!!here && !!dot && !!body && sameList(rgbOf(here), BLUE[which]) && contrast(here, body) >= 3 && Math.hypot(...rgbOf(here).map((v, i) => v - rgbOf(dot)[i])) > 150,
        `${which}: the stripe of the conversation open in this window is a solid blue, far from the red of a waiting conversation's dot, and stands out from the list`,
        { stripe: d.css.here, dot: d.css.dot, body: d.css.body, contrast: here && body ? contrast(here, body) : null });
      check(!!away && sameList(rgbOf(away), BLUE[which]) && (rgbaOf(d.css.awayFill) || [0, 0, 0, 0])[3] === 0 && parseFloat(d.css.awayWidth) >= 1,
        `${which}: a row open somewhere else has a hollow stripe outlined in the same blue as the one open in this window`, d.css);
      if (!tint) return;
      const t = d.cur && d.head ? { distance: Math.round(Math.hypot(...d.cur.map((v, i) => v - d.head[i]))), bluer: (d.cur[2] - d.cur[0]) - (d.head[2] - d.head[0]) } : null;
      check(!!t && t.distance >= 20 && t.bluer >= 15, `${which}: the row in front is tinted blue, apart from the grey band of its section`, { row: d.cur, band: d.head, t });
    };
    /* Contrast against the list of the title and the time of Open in another window, a row open somewhere else with no
       title colour, and of the title of Nothing going on, which is not dimmed. Each is drawn as its colour at its
       opacity over the list's background. */
    const dimmed = (d) => {
      const body = rgbaOf(d.css.body);
      const drawnOn = (color, opacity) => {
        const c = rgbaOf(color);
        if (!c || !body || opacity === null || opacity === undefined) return null;
        const a = c[3] * Number(opacity);
        return contrast(c.slice(0, 3).map((v, i) => v * a + body[i] * (1 - a)), body);
      };
      return { title: drawnOn(d.css.otherColor, d.css.otherOpacity), time: drawnOn(d.css.otherTime, d.css.otherTimeOpacity), plain: drawnOn(d.css.plainColor, d.css.plainOpacity) };
    };
    const readable = (x) => !!x.title && !!x.time && !!x.plain && x.title >= 4.5 && x.time >= 4.5 && x.title <= x.plain * 0.8;
    const box = async () => {
      const h = await sl.locator('.sl-section[data-key="ungrouped"] > .sl-head').boundingBox().catch(() => null);
      return h ? { x: h.x, y: h.y - 4, width: h.width, height: h.height + 12 * 29 + 8 } : sidebarBox();
    };
    /* The colours the Title Color submenu offers, each with the theme colour its swatch is painted with. */
    let swatches = [];
    /* Each of those colours as the title of OpenCode in a terminal, a row open somewhere else, would draw it: the
       theme's colour at that title's opacity over what lies under the row (its own background, then each element's up
       to the page's), with its contrast against that at full strength and as drawn. Logged for the record. */
    const tints = async (which) => {
      const t = await sl.evaluate(([term, list]) => {
        const row = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((r) => r.querySelector('.sl-title').textContent === term);
        const title = row && row.querySelector('.sl-title');
        const layers = [];
        for (let e = row; e; e = e.parentElement) layers.push(getComputedStyle(e).backgroundColor);
        const probe = document.createElement('span');
        document.body.appendChild(probe);
        const colors = list.map((s) => { probe.style.color = s.swatch; return { name: s.name, color: getComputedStyle(probe).color }; });
        probe.remove();
        return { opacity: title ? Number(getComputedStyle(title).opacity) : null, tinted: !!title && title.classList.contains('sl-tinted'), layers, colors };
      }, [SLT.ocTerm, swatches]);
      const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]));
      const under = t.layers.map(rgbaOf).filter(Boolean).reverse().reduce((acc, c) => (acc ? over(c, acc) : (c[3] === 1 ? c.slice(0, 3) : null)), null);
      const rows = t.colors.map((c) => {
        const fg = rgbaOf(c.color);
        if (!fg || !under || t.opacity === null) return { name: c.name, color: c.color, full: null, drawn: null };
        return { name: c.name, color: c.color, full: contrast(fg, under), drawn: contrast(over([...fg.slice(0, 3), t.opacity], under), under) };
      });
      console.log(`  tints ${which} ${JSON.stringify({ opacity: t.opacity, under: rgbOf(under), rows: rows.map((r) => `${r.name} ${r.color} ${r.full}:1 drawn ${r.drawn}:1`) })}`);
      return Object.assign(t, { under, rows });
    };
    /* A title colour on a row open somewhere else stays, dimmed with the row. */
    await slRowLoc(SLT.ocTerm).click({ button: 'right' });
    await slMenu();
    await slItem('Title Color').hover({ position: { x: 10, y: 8 } });
    swatches = await until(() => sl.evaluate(() => {
      const items = [...document.querySelectorAll('.sl-ctx-sub .sl-ctx-item')].map((x) => {
        const s = x.querySelector('.sl-swatch:not(.sl-swatch-none)');
        return s ? { name: x.textContent.replace('✓', '').trim(), swatch: s.style.background } : null;
      }).filter(Boolean);
      return items.length ? items : null;
    }), 5000, 200) || [];
    check(swatches.length === 8 && swatches.every((s) => /^var\(--vscode-/.test(s.swatch)), 'the Title Color submenu offers eight colours, each a theme colour', swatches);
    await slItem('Purple', true).click();
    await slWait((r) => /charts-purple/.test((slFind(r, SLT.ocTerm) || {}).color || ''));
    let d = await drawn();
    judge('dark', d);
    check(d.css.cursorTerm === 'not-allowed' && d.css.cursorWindow === 'pointer',
      'over a row open in a terminal the pointer is the not-allowed cursor; over one open in another VS Code window it is the usual hand', d.css);
    let dim = dimmed(d);
    check(readable(dim), 'dark: the title and the time of a row open somewhere else are dimmed, plainly fainter than an undimmed title, and keep at least 4.5:1 against the list', dim);
    check(/charts-purple/.test(d.css.termColor || '') && Number(d.css.termOpacity) === 0.75, 'a row open somewhere else keeps its title colour, faded a little', d.css);
    check(Number(d.css.termLogo) === 0.45, 'and its logo is faded as on any row open somewhere else', d.css);
    let tinted = await tints('dark');
    check(tinted.tinted && tinted.rows.length === 8 && tinted.rows.every((r) => r.drawn >= 3),
      'dark: each of the eight title colours, faded on a row open somewhere else, keeps at least 3:1 against the list', tinted.rows);
    await look('sessions-stripes-dark', { expect: 'A close view of the UNGROUPED band and the rows under it, in a dark theme. The band is grey. The first row under it, Fix the sessions page filter, is the conversation in front: its background has a dark blue tint that stands out from the grey band, and it has a solid deep blue stripe at its start. Right under it, OpenCode in a terminal and then Open in another window have a hollow stripe outlined in that same deep blue and dimmed titles; the title of OpenCode in a terminal is purple and easy to read, a little fainter than full strength, and the grey title of Open in another window is plainly fainter than the titles of the rows below it, yet easy to read, and its time as faint as theirs or a little fainter. Further down, the logo of Waits for a permission has a red dot, not a blue one. The row titled An OpenCode conversation may have a solid grey stripe (closed here lately). No other row has a stripe.' },
      await box());
    await slRowLoc(SLT.ocTerm).click();
    const told = await toastWith('Close it there first', 12000);
    check(!!told && !(await calls('opencode')).some((c) => c[0] === 'open' && c[1][0] === 'oc-term'), 'clicking a row open in a terminal opens nothing here and says where to close it first', told);
    await clearToasts();
    await slTheme(THEMES.light);
    d = await drawn();
    judge('light', d);
    dim = dimmed(d);
    check(readable(dim), 'light: the title and the time of a row open somewhere else are dimmed, plainly fainter than an undimmed title, and keep at least 4.5:1 against the list', dim);
    check(Number(d.css.termLogo) === 0.6 && Number(d.css.termOpacity) === 1,
      'in a light theme the logo of a row open somewhere else is faded a little less, and a title colour on it not at all', d.css);
    tinted = await tints('light');
    check(tinted.tinted && tinted.rows.length === 8 && tinted.rows.every((r) => r.drawn !== null && r.drawn === r.full),
      'light: each of the eight title colours on a row open somewhere else has the contrast it has at full strength', tinted.rows);
    await look('sessions-stripes-light', { expect: 'The same close view in a light theme: a light grey UNGROUPED band, then Fix the sessions page filter on a pale blue background, clearly apart from the band\'s grey, with a solid deep blue stripe; Waits for a permission has a red dot. OpenCode in a terminal and Open in another window have hollow stripes outlined in that blue; the grey title of Open in another window is faded, the purple title of OpenCode in a terminal is not, though its logo is.' },
      await box());
    await slTheme(THEMES.hcDark);
    d = await drawn();
    judge('hcDark', d, { tint: false });
    dim = dimmed(d);
    check(readable(dim) && Number(d.css.termLogo) === 0.7 && Number(d.css.termOpacity) === 1,
      'hcDark: in a high contrast theme the title and the time of a row open somewhere else are dimmed, keeping at least 4.5:1, its logo is faded less, and a coloured title is not faded at all', Object.assign({ dim }, d.css));
    await tints('hcDark');
    await look('sessions-stripes-hc-dark', { expect: 'The same close view in the dark high contrast theme, on black: the stripe of Fix the sessions page filter is a solid blue that is easy to see, the hollow stripes of OpenCode in a terminal and Open in another window are outlined in the same blue, the title of Open in another window is fainter than the other titles and the purple title of OpenCode in a terminal is not faded, both easy to read against the black; the UNGROUPED band has the theme\'s lines above and below it, and the row in front has a dark blue tint.' },
      await box());
    await slTheme(THEMES.hcLight);
    d = await drawn();
    judge('hcLight', d, { tint: false });
    dim = dimmed(d);
    check(readable(dim) && Number(d.css.termLogo) === 0.7 && Number(d.css.termOpacity) === 1, 'hcLight: the light high contrast theme does the same', Object.assign({ dim }, d.css));
    await tints('hcLight');
    await look('sessions-stripes-hc-light', { expect: 'In the light high contrast theme, on white: a solid dark blue stripe on Fix the sessions page filter, easy to see, hollow stripes of the same blue on OpenCode in a terminal and Open in another window.' },
      await box());
    await slTheme(THEMES.dark);
    await slRowLoc(SLT.ocTerm).click({ button: 'right' });
    await slMenu();
    await slItem('Title Color').hover({ position: { x: 10, y: 8 } });
    await slItem('Default', true).click();
    await slWait((r) => !(slFind(r, SLT.ocTerm) || {}).color);
  })(); },
};
