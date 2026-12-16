// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's request cards for a command, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t2-cards.js, helper/stand-in-turns/t2-cards-bash.js), as Claude Code's panel's new look has them. Each command's
 * request suggests a rule and access to a folder kept for this project (just you), so its second answer names where
 * they are kept, underlined: "Yes, allow <rule> for this project (just you), and lasting access to <folder>".
 *
 * On the first request a click on the place opens the menu This session, This project (just you), This project
 * (shared), All projects, the place in use checked and holding the focus; Esc closes it and answers nothing; Enter in
 * the empty message box then presses the highlighted answer, 1 Yes, and the call is allowed once.
 *
 * On the second, This session picked from the menu makes the second answer "Yes, allow <rule> for this session, and
 * access to <folder>", no lasting access, and the highlighted answer, drawn as 1 Yes was; the place's hover names its
 * settings file alone, and the answer has no hover of its own. Enter in the empty box then presses it: the call is
 * allowed with its grant kept for the session.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:t2-cards-bash] Run the tests twice.';
const PLACES = ['This session', 'This project (just you)', 'This project (shared)', 'All projects'];

/* The place menu as the page shows it: its items, which is checked, and which holds the focus; null when it is shut. */
function readMenu() {
  const m = document.querySelector('.cc-place-menu');
  if (!m || m.getClientRects().length === 0) return null;
  return [...m.querySelectorAll('.cc-place-item')].map((b) => ({ label: (b.querySelector('.cc-place-label') || b).textContent.trim(),
    checked: b.getAttribute('aria-checked') === 'true', ticked: !!b.querySelector('.cc-place-check.codicon-check'), focused: document.activeElement === b }));
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, check, shot, until, sleep } = t;
  const { BASH } = C.turnOf('t2-cards-bash');
  const conv = await C.open(t, { channel: 'Stand-in cards' });
  if (!conv) return;
  const { f } = conv;
  /* The requests already looked at, and the next one to come. */
  const seen = [];
  const next = () => until(async () => (await f.evaluate(C.readCards)).cards.find((x) => x.label === 'Allow this bash command?' && x.request && !seen.includes(x.request)) || null, 30000, 300);
  const now = (request) => f.evaluate(C.readCards).then((r) => r.cards.find((c) => c.request === request) || null);
  const openMenu = async () => { await C.tap(f, '#log .permission:not(.settled) .perm-place'); return until(() => f.evaluate(readMenu), 5000, 200); };
  try {
    await C.send(f, MESSAGE);
    const b = await next();
    if (!check(!!b, 'a command asks with a card headed "Allow this bash command?"', await f.evaluate(C.readCards))) return;
    seen.push(b.request);
    const second = b.answers.find((a) => a.decision === 'allowSession') || {};
    check(second.key === '2' && /^Yes, allow .+ for this project \(just you\), and lasting access to .+$/.test(second.text) && b.place === 'this project (just you)',
      'its second answer allows the rule for this project (just you), with lasting access to the folder, the place underlined', b.answers);

    // TB1. The place menu.
    const menu = await openMenu();
    check(!!menu && JSON.stringify(menu.map((m) => m.label)) === JSON.stringify(PLACES), `a click on the place opens a menu of ${PLACES.join(', ')}, in that order`, menu);
    const on = menu ? menu.filter((m) => m.checked) : [];
    check(on.length === 1 && on[0].label === 'This project (just you)' && on[0].ticked && on[0].focused, 'the place in use is checked, with a tick, and holds the focus', menu);
    await shot('cards-bash-01-places', { features: ['claude-place-menu'],
      expect: `A card "Allow this bash command?" over the message box with the command "${BASH.commands[0]}"; its second answer reads "2 Yes, allow npm test … for this project (just you), and lasting access to …/shared/fixtures/" with "this project (just you)" underlined. Under that place a small menu: "This session", "This project (just you)", "This project (shared)", "All projects", one per line; "This project (just you)" has a tick on its right and the focus. The menu is not cut off by the window or the card.` });
    await C.key(f, '.cc-place-menu .cc-place-item[aria-checked="true"]', 'Escape');
    const shut = await until(async () => ((await f.evaluate(readMenu)) === null ? true : null), 5000, 200);
    check(!!shut && !!await now(b.request), 'Esc closes the menu and leaves the request open', { shut: !!shut });

    // TB2. Enter in the empty message box presses 1 Yes.
    await C.tap(f, '#input');
    await f.fill('#input', '').catch(() => {});
    const lit = await now(b.request);
    check(!!lit && lit.answers[0].decision === 'allowOnce' && lit.answers[0].primary && lit.answers[0].text === 'Yes', 'with the message box empty, 1 Yes is the highlighted answer', lit && lit.answers);
    await shot('cards-bash-02-enter', { features: ['claude-place-menu'],
      expect: 'The same card with the menu gone; "1 Yes" is filled in blue as the highlighted answer and the message box under the card is empty, its caret in it.' });
    await C.key(f, '#input', 'Enter');
    const once = await until(async () => ((await f.evaluate(C.readCards)).log.includes('Allowed once.') ? true : null), 20000, 300);
    const received = C.received(conv.log);
    check(!!once && received[received.length - 1] === MESSAGE, 'Enter in the empty box answers the request with 1 Yes, as an allow once, and sends no message', { received });

    // TB3. The second request: This session picked from the menu.
    const s = await next();
    if (!check(!!s, 'the second command asks with its card', await f.evaluate(C.readCards))) return;
    seen.push(s.request);
    /* The colours are read with the mouse away, as a button under it is drawn in its hover colour. */
    await page.mouse.move(5, 5);
    const highlightBg = ((await now(s.request)) || s).answers[0].bg;
    await openMenu();
    await C.tap(f, '.cc-place-menu .cc-place-item[data-place="session"]');
    await page.mouse.move(5, 5);
    const moved = await until(async () => { const c = await now(s.request); const a = c && c.answers.find((x) => x.decision === 'allowSession'); return a && /this session/.test(a.text) ? c : null; }, 5000, 200);
    const grant = moved ? moved.answers.find((x) => x.decision === 'allowSession') : null;
    check(!!grant && /^Yes, allow .+ for this session, and access to .+$/.test(grant.text) && !/lasting/.test(grant.text),
      'with This session picked, the second answer reads "… for this session, and access to …", with no lasting access', grant || await now(s.request));
    check(!!moved && grant.bg === highlightBg && moved.answers[0].bg !== highlightBg, 'and the second answer becomes the highlighted one, drawn as 1 Yes was, 1 Yes no longer',
      moved && moved.answers.map((a) => ({ key: a.key, bg: a.bg })));
    check(!!moved && !/arrow/i.test(moved.placeTip) && !grant.tip, "the place's hover has no line about the arrow keys, and the answer has no hover of its own",
      moved && { place: moved.placeTip, answer: grant.tip });
    await C.tap(f, '#input');
    await shot('cards-bash-03-session', { features: ['claude-place-menu'],
      expect: `A card "Allow this bash command?" with the command "${BASH.commands[1]}"; its second answer reads "2 Yes, allow npm test … for this session, and access to …/shared/fixtures/" with "this session" underlined and no word "lasting"; that second answer is filled in blue as the highlighted one, and "1 Yes" is not.` });
    await C.key(f, '#input', 'Enter');
    const kept = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('Allowed and kept in session.') ? r : null; }, 20000, 300);
    check(!!kept, 'Enter in the empty box then presses the second answer: the call is allowed with its grant kept for the session', (await f.evaluate(C.readCards)).log.slice(-300));
  } finally {
    await conv.close();
    await sleep(300);
  }
}

module.exports = { run };
