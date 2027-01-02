// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 1070,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    /* Reads /proc: a command that left Codex is found by the CODEX_THREAD_ID in its environment. */
    if (process.platform !== 'linux') { note(`cx-notice-batch: detached commands are found through /proc, which ${process.platform} does not have; not run here`); return; }
    const id = await cxStart('Start the build watch');
    if (!check(!!id, 'a Codex conversation is started in a tab and its turn ends', await cxConvs())) return;
    /* Its tab alone in the editor area for the picture: the tabs steps before it left open (cx-quiet-reply's, and in
       the whole run cx-wakeup-suggestion's) close, those in its own group as the tab strip's Close Others closes them. */
    await exec('workbench.action.closeEditorsInOtherGroups').catch(() => {});
    await exec('workbench.action.closeOtherEditors').catch(() => {});
    const sent = cxTurnTexts(id).length;
    /* The reading of /proc the engine shares with the windows of this machine (src/engines/codex/background.js):
       when it was made, and the detached commands it found of this conversation. */
    const reading = () => {
      const f = [path.join(profile.user, 'User', 'globalStorage'), profile.home].flatMap(walk).find((x) => /left-running[\\/].*reading\.json$/.test(x));
      try { const d = JSON.parse(fs.readFileSync(f, 'utf8')); const e = (d.found || []).find(([t]) => t === id); return { at: d.at, pids: e ? (e[1].detached || []).map((x) => x.pid) : [] }; } catch (_) { return null; }
    };
    /* Two shells left running with the conversation's id, as `setsid sh -c "…" &` from one of its commands leaves them.
       The first is stopped, and once a reading has found it gone while the second still runs, the second is too. */
    const cp = require('child_process');
    const left = [0, 1].map(() => { const c = cp.spawn('sh', ['-c', 'sleep 600; true'], { detached: true, stdio: 'ignore', env: { ...env, CODEX_THREAD_ID: id } }); c.unref(); return c; });
    const stop = (c) => { try { process.kill(-c.pid, 'SIGTERM'); } catch (_) { /* gone */ } };
    try {
      const both = await until(() => { const r = reading(); return r && left.every((c) => r.pids.includes(c.pid)) && r; }, 30000, 500);
      if (!check(!!both, 'set up: a reading of /proc finds both as commands this conversation left running', reading())) return;
      const stoppedAt = Date.now();
      stop(left[0]);
      const firstGone = await until(() => { const r = reading(); return r && r.at > stoppedAt && !r.pids.includes(left[0].pid) && r.pids.includes(left[1].pid) && r; }, 30000, 500);
      if (!check(!!firstGone, 'set up: a later reading finds the first gone and the second still running', reading())) return;
      stop(left[1]);
      const notice = await until(() => cxTurnTexts(id).slice(sent).find((x) => x.startsWith(NOTICE_HEAD)), 60000, 1000);
      check(!!notice && left.every((c) => notice.includes(`pid ${c.pid}`)),
        'two detached commands that end close together, the first read as ended while the second still ran, are told in one notice that names both', notice || cxTurnTexts(id).slice(sent));
      if (!notice) return;
      await cxIdle(id, 30000);
      await sleep(15000);
      const notices = cxTurnTexts(id).slice(sent).filter((x) => x.startsWith(NOTICE_HEAD));
      check(notices.length === 1, 'which opens one turn, and no second notice follows', notices);
      const f = await cxPage('editor', id);
      const asides = f ? await f.evaluate(() => [...document.querySelectorAll('#log details.aside > summary')].map((n) => n.textContent.replace(/\s+/g, ' ').trim())) : [];
      check(asides.filter((a) => /Agent Tower notice/.test(a)).length === 1, 'and the page shows it as one folded Agent Tower notice line', asides);
      const foot = f ? await cxRowAtFoot(f, 'Edited a.txt') : null;
      check(!!foot && foot.ok, 'the reply\'s row Edited a.txt, scrolled to the foot of the log\'s view, shows whole above Work locally and the message box', foot);
      const placed = f ? await cxScrollToAside(f, 'Agent Tower notice') : null;
      check(!!placed && placed.ok, 'and the notice line scrolled to the top of the log\'s view, right under the pinned message, shows whole', placed);
      const open = await tabs();
      check(open.length === 1 && open[0].label.startsWith('Start the build watch'), 'its tab is the only editor open', open);
      await look('cx-notice-batch', { expect: `A Codex conversation in a tab, the only editor open, its log scrolled so that right under the pinned message Start the build watch is Agent Tower's notice, folded: Agent Tower's mark (a dark rounded square with three coloured parts) at its left, Agent Tower notice in the link colour and its time, and under them a grey bubble of one line that starts No longer running: 2 commands this conversation, the words No longer running whole, cut with an ellipsis before the chevron at the bubble's right end if it is too long (a click on it opens the notice). Under it Codex's reply to the notice begins (Thought, ${REPLIED}), as far as the log shows above Work locally and the message box; the rest of the reply, including its Edited a.txt, is scrolled under the bottom bar and its fading top, which stand over the foot of the log. Only one such notice.` },
        page.locator('[id="workbench.parts.editor"]'));
    } finally {
      left.forEach(stop);
    }
  })(); },
};
