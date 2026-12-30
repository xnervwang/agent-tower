// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/*
 * The notification of what the session list archived on its own (src/session-list.js sweep, src/attention.js announce):
 * a conversation inactive past agentTower.sessions.archiveAfterDays is archived as soon as the setting changes, and the
 * window with the focus says so, with Show Archived, which brings the list into view with Archived sessions open on
 * that conversation. Then a notice another window of the project made, in a stand-in attention file: kept while this
 * window has no focus and shown once it gets it, and not shown once the other window has noted that it told it. The
 * window's focus is the one a window test sets (src/views.js windowFocused; the main window starts with
 * AGENT_TOWER_TEST_FOCUS=1).
 */
module.exports = {
  order: 825,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    const NSWEPT = 'Archive me on my own', NOTHER = 'Archived in another window', NTOLD = 'Told by the other window';
    const focusOn = (on) => call('globalThis.__agentTowerTestFocused = arg; return true;', on);
    const attentionDir = path.join(profile.shared, 'attention');
    const standIn = path.join(attentionDir, `${Date.now().toString(36)}-0d0d0d0d.json`);
    /* The project's record that the list's first pass swept (listSwept): its file name is the project's key. */
    const projectKey = () => {
      const d = path.join(profile.shared, 'session-list');
      const named = fs.readdirSync(d).filter((n) => /^[0-9a-f]{16}\.json$/.test(n)).map((n) => ({ n, at: fs.statSync(path.join(d, n)).mtimeMs })).sort((a, b) => b.at - a.at);
      return named.length ? named[0].n.slice(0, -5) : '';
    };
    const passOf = (title) => ({ days: 35, archived: 1, deleted: 0, refused: 0, titles: { archived: [`“${title}”`], deleted: [] }, refusedLine: '' });
    const writeStandIn = (notices, noticed = []) => {
      fs.mkdirSync(attentionDir, { recursive: true });
      fs.writeFileSync(standIn, JSON.stringify({ format: 1, at: Date.now(), front: [], settled: [], needs: [], quiet: [], items: [], notices, noticed }));
    };
    /* The page of the list, found again after the view was shown anew. */
    const listFrame = () => until(async () => {
      for (const f of page.frames()) { try { if (await f.evaluate(() => !!document.querySelector('.sl-root .sl-new'))) return f; } catch (_) { /* not that frame */ } }
      return null;
    }, 20000, 300);
    try {
      await theme(THEMES.dark);
      await focusOn(true);
      await clearToasts();
      await showSessions('agentTower.sessions');
      await conversations([...await src('return src.conversations();'),
        conv('sw-old', NSWEPT, 'idle', 'stopped', false, { running: false, lastActiveAt: Date.now() - 40 * DAY })]);
      check(!!await slWait((r) => !!slFind(r, NSWEPT, 'ungrouped')), 'a conversation inactive for 40 days is listed in Ungrouped before the pass');
      await setting('agentTower.sessions.archiveAfterDays', 35);
      const t = await toastWith(`“${NSWEPT}”`, 20000);
      check(!!t && /^Archived /.test(t.text.replace(STAMP, '')) && t.text.includes('inactive for 35 days or more') && t.text.includes('You can unarchive')
        && sameList(t.buttons, ['Show Archived']),
      'once agentTower.sessions.archiveAfterDays is 35 the list archives it, and the focused window says so, with the rule and Show Archived', t || await toasts());
      await look('sessions-swept-dark', { toasts: true, expect: `A notification at the bottom right in a dark theme: Archived “${NSWEPT}”, inactive for 35 days or more. You can unarchive it in Archived sessions., with one button, Show Archived. The words are whole, on the theme's notification background.` },
        toastLoc(`“${NSWEPT}”`));
      /* From another side bar view, with Archived sessions folded: the button brings the list back and opens it. */
      if (await slHead('Archived sessions').evaluate((e) => e.parentElement.classList.contains('sl-open'))) await slHead('Archived sessions').click();
      await exec('workbench.view.explorer');
      await press(`“${NSWEPT}”`, 'Show Archived');
      sl = await listFrame();
      const shown = sl && await until(() => sl.evaluate((title) => {
        const se = document.querySelector('.sl-section[data-key="archived"]');
        const row = se && [...se.querySelectorAll('.sl-row')].find((r) => r.querySelector('.sl-title').textContent === title);
        if (!se || !row || !se.classList.contains('sl-open') || !row.offsetParent) return null;
        const b = row.getBoundingClientRect();
        return b.top >= 0 && b.bottom <= innerHeight ? { open: true, top: Math.round(b.top), bottom: Math.round(b.bottom), height: innerHeight } : null;
      }, NSWEPT), 15000, 300);
      check(!!shown, 'Show Archived brings the Conversations list into view with Archived sessions open and the conversation it archived on screen',
        shown || (sl ? await slRows().catch(() => null) : 'the list\'s page did not load'));
      await clearToasts();
      const told = await noToast(`“${NSWEPT}”`, 3000);
      check(told, 'and the notification is not shown again');

      /* A notice of another window of the project. */
      const key = projectKey();
      check(!!key, 'the project\'s key is the name of its record in the session list\'s folder', key);
      await focusOn(false);
      writeStandIn([{ id: 'zz0d0d-1', kind: 'swept', project: key, at: Date.now(), data: passOf(NOTHER) }]);
      check(await noToast(`“${NOTHER}”`, 4000), 'a notice another window of the project made is not shown while this window has no focus');
      await theme(THEMES.light);
      await focusOn(true);
      const other = await toastWith(`“${NOTHER}”`, 15000);
      check(!!other && sameList(other.buttons, ['Show Archived']), 'and once this window gets the focus, it shows it', other || await toasts());
      await look('sessions-swept-light', { toasts: true, expect: `A notification at the bottom right in a light theme: Archived “${NOTHER}”, inactive for 35 days or more. You can unarchive it in Archived sessions., with one button, Show Archived. The words are whole and dark on the light notification background.` },
        toastLoc(`“${NOTHER}”`));
      const own = await until(() => {
        for (const n of fs.readdirSync(attentionDir)) {
          if (path.join(attentionDir, n) === standIn) continue;
          try { const d = JSON.parse(fs.readFileSync(path.join(attentionDir, n), 'utf8')); if ((d.noticed || []).some((p) => p[0] === 'zz0d0d-1')) return n; } catch (_) { /* being written */ }
        }
        return null;
      }, 10000, 300);
      check(!!own, 'this window notes in its attention file that it told that notice, so no other window tells it', own);
      await clearToasts();
      writeStandIn([{ id: 'zz0d0d-2', kind: 'swept', project: key, at: Date.now(), data: passOf(NTOLD) }], [['zz0d0d-2', Date.now()]]);
      check(await noToast(`“${NTOLD}”`, 4000), 'a notice the other window has noted that it told is not shown here, though this window has the focus');
    } finally {
      fs.rmSync(standIn, { force: true });
      await call('delete globalThis.__agentTowerTestFocused; return true;');
      await setting('agentTower.sessions.archiveAfterDays', null);
      await theme(THEMES.dark);
      await clearToasts();
    }
  })(); },
};
