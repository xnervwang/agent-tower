// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 1060,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    /* Codex's suggestion of Approve for me comes on the third command approved by hand in Codex's default mode, Ask for
       approval in the workspace sandbox, and not in its Read only mode, which the menu also calls Ask for approval and
       in which the stand-in starts the other conversations: this one is started in the default mode (CX_DEFAULT_MODE). */
    fs.writeFileSync(CX_DEFAULT_MODE, 'next');
    const id = await (async () => {
      const before = new Set((await cxConvs()).map((c) => c.sessionId));
      await exec('agentTower.chat.newCodexConversation');
      const f = await cxPage('editor');
      if (!f) return null;
      const standby = await f.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
      await cxType(f, 'approve');
      return until(async () => { const c = (await cxConvs()).find((x) => !before.has(x.sessionId) && x.sessionId !== standby); return c && c.sessionId; }, 20000, 300);
    })().finally(() => { if (fs.readFileSync(CX_DEFAULT_MODE, 'utf8') === 'next') fs.writeFileSync(CX_DEFAULT_MODE, ''); });
    if (!check(!!id, 'a Codex conversation is started in a tab', await cxConvs())) return;
    const started = fs.readFileSync(CX_DEFAULT_MODE, 'utf8');
    if (!check(started === id, "the stand-in starts it in Codex's default mode, where Codex's panel counts the approvals given by hand toward its suggestion", { started, id })) return;
    /* The page alone in the editor area, so that the picture has room for its log beside the suggestion: the tabs a
       step before it left open close, those in other groups (cx-quiet-reply's notes.txt) and those in its own group
       (cx-quiet-reply's conversation, in the group of chat tabs Agent Tower locks), as the tab strip's Close Others
       closes them. */
    await exec('workbench.action.closeEditorsInOtherGroups').catch(() => {});
    await exec('workbench.action.closeOtherEditors').catch(() => {});
    let f = null, nudged = false;
    for (let k = 1; k <= 3; k++) {
      if (k > 1) await cxSend(id, 'approve');
      f = await cxPage('editor', id);
      const yes = f && await until(async () => { const b = await f.$('.permission:not(.settled) .perm-actions button[data-decision]'); return b && !(await b.isDisabled()) ? b : null; }, 15000, 300);
      if (!check(!!yes, `the command of turn ${k} asks for approval on the page`, f ? (await pageText(f)).slice(-300) : 'no page')) return;
      await yes.click();
      await cxIdle(id);
    }
    nudged = !!await until(() => f.evaluate((t) => { const c = document.querySelector(`[aria-label="${t}"]`); return !!c && !!c.offsetParent; }, NUDGE), 10000, 300);
    check(nudged, `the third approval by hand brings the suggestion ${NUDGE}`);
    const sent = cxTurnTexts(id).length;
    /* Due as soon as it is looked at: set two minutes ago, every minute. */
    setWakeup(id, 1, Date.now() - 120e3);
    const woke = await until(() => cxTurnTexts(id).slice(sent).find((x) => x.startsWith(wakeups.PREFIX)), wakeups.TICK_MS * 2 + wakeups.SETTLE_MS + 20000, 1000);
    check(!!woke, 'a wake-up that falls due while the suggestion stands is sent at its next check, the first one too', cxTurnTexts(id).slice(sent));
    await cxIdle(id);
    f = await cxPage('editor', id);
    const after = f && await f.evaluate((t) => { const c = document.querySelector(`[aria-label="${t}"]`); const w = document.querySelector('#log .wake-badge');
      return { card: !!c && !!c.offsetParent, badge: w ? w.textContent.trim() : '' }; }, NUDGE);
    check(!!after && after.card && after.badge === 'Scheduled wake-up', 'and the page shows its message with the Scheduled wake-up badge, the suggestion still in the message box\'s place', after);
    await f.evaluate(() => { const b = document.querySelector('#log .wake-badge'); const m = b && (b.closest('.msg') || b); if (m) m.scrollIntoView({ block: 'center' }); }).catch(() => {});
    /* The rail on the right of the log beside the suggestion, which takes the message box's place as Codex's card does
       (its composer draws the card instead of the box): rail-over.js counts the card as a request there, so the rail
       stands over the bar with each of its buttons whole, or where it has no room there is hidden (rail-by), as over
       a request in the box's place on every agent's page; never half behind Work locally and the card. The element at
       the middle of each of the card's buttons is the button itself. */
    const railBeside = () => f.evaluate((t) => {
      const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
      const named = (e) => (e ? `${e.tagName.toLowerCase()}${[...e.classList].map((c) => `.${c}`).join('')}` : null);
      const middle = (e) => { const r = e.getBoundingClientRect(); const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        return { what: e.id || (e.textContent || '').trim().slice(0, 30), top: Math.round(r.top), bottom: Math.round(r.bottom), own: !!at && (at === e || e.contains(at)), at: named(at) }; };
      const rail = document.getElementById('rail');
      const card = document.querySelector(`[aria-label="${t}"]`);
      const bar = document.getElementById('bottom');
      const form = document.getElementById('composer');
      if (!rail || !shown(card)) return { rail: !!rail, card: shown(card) };
      const railOn = shown(rail);
      const buttons = railOn ? [...rail.querySelectorAll('.rail-btn')].filter(shown).map(middle) : [];
      const answers = [...card.querySelectorAll('button, a[href]')].filter(shown).map(middle);
      const railBy = rail.classList.contains('rail-by');
      return { card: true, railOn, railBy, barBy: !!bar && bar.classList.contains('rail-by'), buttons, answers, covered: [...buttons, ...answers].filter((x) => !x.own),
        railBottom: railOn ? Math.round(rail.getBoundingClientRect().bottom) : null, barTop: bar ? Math.round(bar.getBoundingClientRect().top) : null, box: !!form && shown(form) };
    }, NUDGE).catch((e) => ({ error: String(e) }));
    const clear = (r) => !!r && r.card && r.answers.length > 0 && !r.covered.length && (r.railOn ? r.buttons.length > 0 : r.railBy);
    const beside = await until(async () => { const r = await railBeside(); return clear(r) ? r : null; }, 3000, 100) || await railBeside();
    check(clear(beside), 'with the suggestion in the message box\'s place, the element at the middle of each of its buttons is the button itself, and the rail beside the log either shows each of its buttons whole, none under the bottom bar, or is hidden while it has no room over the card', beside);
    check(!!beside && beside.box === false, 'and the message box is not shown while the card stands in its place, as in Codex\'s own panel', beside && { box: beside.box });
    const open = await tabs();
    check(open.length === 1 && open[0].view === 'agentTower.chat.chat', 'its tab is the only editor open', open);
    await look('cx-wakeup-suggestion', { expect: `A Codex conversation in a tab, the only editor open: in its log, scrolled to it, the message the wake-up sent, as one grey folded row: an icon, its time, then Scheduled wake-up: Look at the nightly build again. and a chevron, with no badge frame; earlier rows of the approved echo hi commands may show above it. At the foot, under the Work locally bar, the card ${NUDGE} with Keep manual approvals and Approve for me in the message box's place, still there after the wake-up; no message box shows while the card is there, as in Codex's own panel. On the right of the log the strip of buttons (to the top, up, a tall one with a chevron, down, to the bottom) is either whole above Work locally or, in a log too low for it there, not shown at all; none of it is behind Work locally or the card.` },
      page.locator('[id="workbench.parts.editor"]'));
    dropWakeup(id);
  })(); },
};
