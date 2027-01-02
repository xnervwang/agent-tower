// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 810,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    await slAway();
    /* The stand-in Codex starts temporary conversations; the stand-in Claude Code does not. */
    const pickAgent = async (label) => {
      await sl.locator('.sl-new-agent').click();
      await slItem(label).click();
      return until(() => sl.evaluate((l) => document.querySelector('.sl-new-agent').getAttribute('aria-label').includes(`start in ${l}`), label), 5000, 200);
    };
    const agentBefore = await sl.evaluate(() => document.querySelector('.sl-new-agent').getAttribute('aria-label'));
    const toggle = sl.locator('.sl-new-temp');
    if (!/start in Codex/.test(agentBefore)) {
      check(await toggle.isDisabled(), 'with an agent that starts no temporary conversations, the toggle is greyed out', agentBefore);
      await pickAgent('Codex');
    }
    const inTab = sl.locator('.sl-new-half[data-where="tab"]');
    check(await toggle.isEnabled(), 'the New bar has a temporary toggle for an agent that starts temporary conversations');
    const toggleLook = () => sl.evaluate(() => {
      const t = document.querySelector('.sl-new-temp'), bar = document.querySelector('.sl-new'), cs = getComputedStyle(t);
      const shown = (sel) => { const s = t.querySelector(sel); return !!s && s.getClientRects().length > 0; };
      const primary = document.querySelector('.sl-new-half.sl-primary');
      return { inBar: bar.contains(t), gap: Math.round(t.getBoundingClientRect().left - bar.getBoundingClientRect().right), border: cs.borderTopWidth,
        fill: cs.backgroundColor, edge: cs.borderTopColor, height: Math.round(t.getBoundingClientRect().height), barHeight: Math.round(bar.getBoundingClientRect().height),
        accent: primary ? getComputedStyle(primary).backgroundColor : '', solid: shown('svg.sl-solid'), hollow: shown('svg.sl-hollow'), title: t.getAttribute('aria-label') || '' };
    });
    const reads = (on, off) => on.fill === on.accent && on.fill !== off.fill && on.solid && !on.hollow && !off.solid && off.hollow
      && /^Temporary conversation: on\./.test(on.title) && /^Temporary conversation: off\./.test(off.title);
    await theme(THEMES.dark);
    await sleep(500);
    await slAway();
    const offDark = await toggleLook();
    check(!offDark.inBar && offDark.gap >= 4 && offDark.border === '1px' && offDark.height === offDark.barHeight,
      'the temporary toggle sits beside the New bar in a frame of its own, a gap away and as tall as the bar', offDark);
    await look('sessions-temp-toggle-off', { expect: 'The top of the Conversations list: the New bar (the agent, New in tab, and New in sidebar, or only an icon for it in a narrow side bar) in one frame and, a small gap to its right, the hourglass toggle in a square frame of its own, not pressed: an outlined hourglass, no fill, only a thin border.' },
      sl.locator('.sl-top'));
    await toggle.click();
    check(await toggle.getAttribute('aria-pressed') === 'true', 'clicking the toggle turns it on');
    /* While the toggle is on, New in tab starts a temporary conversation, and its name says so. */
    const TAB_TEMP = 'Start a temporary conversation in a new editor tab';
    const TAB_PLAIN = 'Start a conversation in a new editor tab';
    const tabName = () => inTab.getAttribute('aria-label');
    check(await until(async () => (await tabName()) === TAB_TEMP, 5000, 200), `with the toggle on, New in tab is named "${TAB_TEMP}"`, await tabName());
    /* Each half of the New bar shows what its click starts: while the toggle is on, a solid hourglass in place of its plus
       on a half that starts a temporary conversation, and the plus on one greyed out because the agent starts none there
       (the stand-in Codex starts its conversations in a tab only); the plus again once the toggle is off. */
    const halfMarks = () => sl.evaluate(() => [...document.querySelectorAll('.sl-new-half')].map((h) => {
      const shown = (sel) => { const s = h.querySelector(sel); return !!s && s.getClientRects().length > 0; };
      return { where: h.dataset.where, off: h.disabled, plus: shown('svg.sl-add'), glass: shown('svg.sl-temp-mark') };
    }));
    const marksOn = await halfMarks();
    check(marksOn.length === 2 && marksOn.some((m) => m.where === 'tab' && !m.off) && marksOn.every((m) => (m.off ? m.plus && !m.glass : m.glass && !m.plus)),
      'with the toggle on, a half of the New bar that starts a temporary conversation shows a solid hourglass in place of its plus, and a greyed-out half keeps its plus', marksOn);
    await slAway();
    const onDark = await toggleLook();
    check(reads(onDark, offDark), 'pressed, the toggle has the New bar\'s accent fill, a solid hourglass and a name that says it is on', { offDark, onDark });
    await look('sessions-temp-toggle', { expect: 'The same top of the list with the hourglass toggle pressed: its square is filled with the same solid blue as the New in tab half of the bar, and the hourglass in it is solid in the button text colour. New in tab starts with a small solid hourglass where a plus was, in its text colour; New in sidebar, greyed out, keeps its plus.' },
      sl.locator('.sl-top'));
    /* In a narrow side bar the half in the button colour keeps its hourglass and its words whole, the other half shows
       only its place's icon, and the bar still runs past nothing. */
    const sideWas = await sidebarBox().boundingBox().catch(() => null);
    await sideBarWidth(230);
    await slAway();
    const tightOn = await sl.evaluate(() => {
      const b = document.querySelector('.sl-new'), p = b.querySelector('.sl-new-half.sl-primary'), o = b.querySelector('.sl-new-half:not(.sl-primary)');
      const shown = (e) => !!e && e.getClientRects().length > 0;
      const words = p && p.querySelector('span');
      return { tight: b.classList.contains('sl-tight'), glass: shown(p && p.querySelector('.sl-temp-mark')), plus: shown(p && p.querySelector('.sl-add')),
        whole: !!words && shown(words) && words.scrollWidth <= words.clientWidth + 1, other: o ? [...o.children].filter(shown).map((e) => e.getAttribute('class') || e.tagName) : null,
        bar: [b.scrollWidth, b.clientWidth] };
    });
    check(tightOn.tight && tightOn.glass && !tightOn.plus && tightOn.whole && !!tightOn.other && tightOn.other.join() === 'sl-icon sl-place' && tightOn.bar[0] <= tightOn.bar[1] + 1,
      'in a narrow side bar with the toggle on, New in tab keeps its hourglass and its words whole, the other half shows only its place\'s icon, and nothing in the New bar runs past its right end', tightOn);
    await look('sessions-temp-toggle-narrow', { expect: 'The top of the Conversations list in a narrow side bar, with the hourglass toggle pressed. The New bar on one line: the agent\'s icon, New in tab whole in the solid blue with a small solid hourglass before its words, and the other half greyed out as a side bar icon alone; then the pressed toggle at the right. Nothing is cut off at the right edge.' },
      sl.locator('.sl-top'));
    if (sideWas) await sideBarWidth(Math.round(sideWas.width));
    await theme(THEMES.light);
    await sleep(800);
    await slAway();
    const onLight = await toggleLook();
    await look('sessions-temp-toggle-light', { expect: 'In a light theme, the top of the list with the hourglass toggle pressed: its own square, a gap to the right of the New bar, filled with the same solid blue as the New in tab half, with a solid hourglass in the button text colour. New in tab starts with a small solid hourglass where a plus was; New in sidebar, greyed out, keeps its plus.' },
      sl.locator('.sl-top'));
    await toggle.click();
    await slAway();
    const offLight = await toggleLook();
    check(reads(onLight, offLight), 'in a light theme too, on and off differ in fill, hourglass and name', { onLight, offLight });
    const marksOff = await halfMarks();
    check(marksOff.length === 2 && marksOff.every((m) => m.plus && !m.glass), 'with the toggle off again, both halves show their plus and no hourglass', marksOff);
    check(await until(async () => (await tabName()) === TAB_PLAIN, 5000, 200), `with the toggle off again, New in tab is named "${TAB_PLAIN}"`, await tabName());
    await look('sessions-temp-toggle-light-off', { expect: 'In a light theme, the same with the hourglass toggle not pressed: an outlined hourglass in a square with a thin border and no fill.' },
      sl.locator('.sl-top'));
    const hcRound = async (hc) => {
      await theme(hc);
      await sleep(800);
      await slAway();
      return toggleLook();
    };
    const hcOn = async (name, off) => {
      await toggle.click();
      await slAway();
      const on = await toggleLook();
      check(on.solid && !on.hollow && off.hollow && (on.fill !== off.fill || on.edge !== off.edge) && /: on\./.test(on.title),
        `in the high contrast ${name} theme, on and off differ in hourglass and in fill or border`, { off, on });
    };
    const hcDarkOff = await hcRound(THEMES.hcDark);
    await look('sessions-temp-toggle-hc-off', { expect: 'In the high contrast dark theme, the top of the list with the hourglass toggle not pressed: an outlined hourglass in a square with a thin border and no fill.' },
      sl.locator('.sl-top'));
    /* In this theme the focus colour is the active border colour, which is also the toggle's edge while on. */
    await inTab.focus();
    for (let i = 0; i < 3 && !await sl.evaluate(() => document.activeElement === document.querySelector('.sl-new-temp')); i++) await page.keyboard.press('Tab');
    const ring = await sl.evaluate(() => { const t = document.querySelector('.sl-new-temp'), cs = getComputedStyle(t);
      return { focused: t.matches(':focus-visible'), edge: cs.borderTopColor, ring: cs.outlineColor, offset: cs.outlineOffset, width: cs.outlineWidth }; });
    check(ring.focused && ring.edge === hcDarkOff.edge && ring.width === '1px' && parseFloat(ring.offset) >= 2,
      'focused from the keyboard while off, the toggle keeps its own edge and the focus ring sits outside it', { ring, off: hcDarkOff });
    await look('sessions-temp-toggle-hc-focus', { expect: 'In the high contrast dark theme, the hourglass toggle not pressed but focused from the keyboard: the outlined hourglass in its square, its thin border the same colour as in the picture before this one, and a separate orange focus ring a couple of pixels outside that border.' },
      sl.locator('.sl-top'));
    await sl.evaluate(() => document.activeElement && document.activeElement.blur());
    await hcOn('dark', hcDarkOff);
    await look('sessions-temp-toggle-hc', { expect: 'In the high contrast dark theme, the same with the toggle pressed: a solid hourglass, and the square edged in the theme\'s bright active border colour.' },
      sl.locator('.sl-top'));
    await toggle.click();
    const hcLightOff = await hcRound(THEMES.hcLight);
    await look('sessions-temp-toggle-hc-light-off', { expect: 'In the high contrast light theme, the top of the list with the hourglass toggle not pressed: an outlined hourglass in a square with a thin border and no fill.' },
      sl.locator('.sl-top'));
    await hcOn('light', hcLightOff);
    await look('sessions-temp-toggle-hc-light', { expect: 'In the high contrast light theme, the same with the toggle pressed: a solid hourglass, and the square edged in the theme\'s active border colour.' },
      sl.locator('.sl-top'));
    await toggle.click();
    await toggle.click();
    await theme(THEMES.dark);
    await sleep(800);
    check(await toggle.getAttribute('aria-pressed') === 'true', 'turned on again, the toggle stays on across a theme change');
    const startTemp = async () => {
      const n = (await calls('codex')).filter((c) => c[0] === 'create').length;
      await inTab.click();
      const made = await until(async () => { const c = (await calls('codex')).filter((x) => x[0] === 'create'); return c.length > n ? c[c.length - 1] : null; }, 10000, 300);
      const conv = await until(async () => (await src('return src.conversations();')).filter((c) => c.temp).pop() || null, 10000, 300);
      return { made, conv };
    };
    const first = await startTemp();
    check(!!first.made && !!first.made[2] && first.made[2].temporary === true, 'New in tab with the toggle on asks the agent for a temporary conversation', first.made);
    check(await toggle.getAttribute('aria-pressed') === 'false', 'and the toggle turns off after one conversation');
    const title1 = first.conv ? first.conv.title : '';
    const tab1 = await until(async () => (await tabs()).find((t) => t.label === `⏳ ${title1}`) || null, 10000, 300);
    check(!!tab1, 'the new conversation\'s tab title starts with the hourglass', await tabs());
    await sleep(1500);
    check(!(await slRows()).some((r) => r.title === title1), 'the list does not show it, though it is open in this window', title1);
    await look('sessions-temp-open', { expect: `The window with a tab titled with an hourglass and "${title1}" in front, and the Conversations list beside it with no row for that conversation.` });
    await src('return src.close(arg);', first.conv.sessionId);
    const t1 = await toastWith('was closed', 20000);
    check(!!t1 && new RegExp(`Temporary conversation "${escapeRe(title1)}" was closed\\. It will be deleted in 10 minutes\\.`).test(t1.text) && sameList(t1.buttons, ['Keep', 'Delete Now', 'Open']),
      'closing it shows a notification that it is deleted in 10 minutes, with Keep, Delete Now and Open', t1);
    const countdown = await until(() => sl.evaluate(() => {
      const line = document.querySelector('.sl-countdown');
      if (!line) return null;
      const words = line.querySelector('.sl-note-text').getBoundingClientRect();
      const buttons = [...line.querySelectorAll('.sl-note-btn')], boxes = buttons.map((b) => b.getBoundingClientRect());
      return { text: line.querySelector('.sl-note-text').textContent, labels: buttons.map((b) => b.textContent),
        primary: buttons.filter((b) => b.classList.contains('sl-primary')).map((b) => b.textContent),
        oneLine: boxes.every((r) => Math.abs(r.top - boxes[0].top) < 1), under: boxes.every((r) => r.top >= words.bottom - 0.5),
        fills: buttons.map((b) => getComputedStyle(b).backgroundColor) };
    }), 10000, 300);
    check(!!countdown && sameList(countdown.labels, ['Keep', 'Delete Now', 'Open']) && sameList(countdown.primary, ['Keep']) && countdown.oneLine
      && countdown.under && countdown.fills[0] !== countdown.fills[1],
    'the countdown line above the list has its words on a line of their own, then Keep, Delete Now and Open together under them, Keep in the primary style as in the notification', countdown);
    await look('sessions-temp-closed', { toasts: true, expect: `A notification at the bottom right: Temporary conversation "${title1}" was closed. It will be deleted in 10 minutes. Its buttons are Keep, Delete Now and Open.` }, toastLoc('was closed'));
    await press('was closed', 'Delete Now');
    const gone = await until(async () => (await calls('codex')).some((c) => c[0] === 'delete' && sameList(c[1], [first.conv.sessionId]) && c[2] && c[2].temporary === true), 15000, 300);
    check(!!gone, 'Delete Now has its agent delete it, with temporary set');
    await clearToasts();
    await setting('agentTower.temporaryConversations.deleteAfterMinutes', 2);
    const n2 = (await calls('codex')).filter((c) => c[0] === 'create').length;
    await exec('agentTower.newTemporaryConversation');
    const made2 = await until(async () => { const c = (await calls('codex')).filter((x) => x[0] === 'create'); return c.length > n2 ? c[c.length - 1] : null; }, 10000, 300);
    check(!!made2 && !!made2[2] && made2[2].temporary === true, 'New Temporary Conversation starts one in the New bar\'s agent', made2);
    const second = { conv: await until(async () => (await src('return src.conversations();')).filter((c) => c.temp && c.sessionId !== first.conv.sessionId).pop() || null, 10000, 300) };
    const title2 = second.conv ? second.conv.title : '';
    await src('return src.close(arg);', second.conv.sessionId);
    const t2 = await toastWith(`"${title2}" was closed`, 20000);
    check(!!t2 && /It will be deleted in 2 minutes\./.test(t2.text), 'the notification follows the deleteAfterMinutes setting', t2);
    await press(`"${title2}" was closed`, 'Keep');
    check(!!await slWait((r) => slFind(r, title2)), 'Keep makes it an ordinary conversation, back in the list', title2);
    check(!(await calls('codex')).some((c) => c[0] === 'delete' && sameList(c[1], [second.conv.sessionId])), 'and nothing deletes it');
    await clearToasts();
    await src('return src.open(arg);', second.conv.sessionId);
    await slWait((r) => { const x = slFind(r, title2); return x && x.here; });
    await slRowLoc(title2).click({ button: 'right' });
    const m = await slMenu();
    check(!!m && m.includes('Make Temporary...'), 'an ordinary conversation open here offers Make Temporary in its menu', m);
    await slItem('Make Temporary...').click();
    const d = await until(dialog, 8000, 200);
    check(!!d && new RegExp(`Make "${escapeRe(title2)}" temporary\\?`).test(d.text) && /deleted from disk 2 minutes after it is closed/.test(d.text), 'making it temporary asks first, saying when it is deleted', d);
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Make Temporary$/ }).first().click();
    check(!!await slWait((r) => !slFind(r, title2)), 'and on Make Temporary it leaves the list');
    check(!!await until(async () => (await tabs()).find((t) => t.label === `⏳ ${title2}`) || null, 10000, 300), 'and its tab gets the hourglass');
    await src('return src.close(arg);', second.conv.sessionId);
    await toastWith(`"${title2}" was closed`, 20000);
    await press(`"${title2}" was closed`, 'Delete Now');
    check(!!await until(async () => (await calls('codex')).some((c) => c[0] === 'delete' && sameList(c[1], [second.conv.sessionId])), 15000, 300), 'and Delete Now deletes it once closed');
    await clearToasts();
    await setting('agentTower.temporaryConversations.deleteAfterMinutes', null);
    const was = /start in ([A-Za-z ]+?)\./.exec(agentBefore);
    if (was && was[1] !== 'Codex') await pickAgent(was[1]);
  })(); },
};
