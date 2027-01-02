// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Scheduled tasks view (src/scheduled-tasks/view.js) from a list as the scheduler answers schedules.list: the
 * tasks grouped by folder, this window's first; each with its conversation, its next time in its own zone and its last
 * run; the runs nobody has seen counted, a failed, skipped or unknown one and a pause the scheduler made drawn to be
 * seen; the tasks this build cannot change; the buttons greyed out while the host does not answer or the workspace is
 * not trusted; what the view says while background running is off and while no host answers; and the page's script
 * handing each click on.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const H = 3600000;
  const task = (id, name, extra = {}) => ({ format: 1, id, revision: 1, name, machine: 'm-here', tz: 'America/Los_Angeles', schedule: { type: 'cron', cron: '3 9 * * 1-5' },
    target: { kind: 'conversation', key: `claude:${id}-conv`, engine: 'claude', sessionId: `${id}-conv`, cwd: '/w/budget' }, prompt: 'p', catchUp: true, whenClosed: true, ...extra });
  const run = (n, outcome, extra = {}) => ({ runId: `r${n}`, slot: n, outcome, dispatchedAt: NOW - n * H, endedAt: NOW - n * H + 60000, seen: true, ...extra });
  const item = (t, state = {}, lastRuns = [], unseen = 0) => ({ task: t, state: { status: 'active', ...state }, lastRuns, unseen });
  const titles = { 'aaaaaaaaaaa1-conv': 'Budget desk', 'aaaaaaaaaaa2-conv': 'Release notes' };
  const ctx = (extra = {}) => ({ now: NOW, folders: ['/w/budget'], machine: 'm-here', trusted: true, background: true, host: { state: 'ok' },
    titleOf: (t) => ({ title: titles[t.sessionId] || '', sourceId: 'claude-code', sessionId: t.sessionId }), open: new Set(), ...extra });

  const list = { tasks: [
    item(task('aaaaaaaaaaa1', 'Morning triage'), { nextDueAt: Date.UTC(2026, 11, 21, 17, 3, 12) }, [run(1, 'failed', { reason: 'credentials: token expired', seen: false }), run(25, 'done')], 1),
    item(task('aaaaaaaaaaa2', 'Weekly notes', { schedule: { type: 'cron', cron: '0 16 * * 5' }, target: { kind: 'conversation', engine: 'codex', sessionId: 'aaaaaaaaaaa2-conv', cwd: '/w/budget/sub' } })),
    item(task('aaaaaaaaaaa3', 'Paused one', { target: { kind: 'conversation', engine: 'claude', sessionId: 'gone-conv', cwd: '/w/budget' } }), { status: 'paused', pausedReason: 'user' }),
    item(task('aaaaaaaaaaa4', 'Elsewhere project', { tz: 'Asia/Tokyo', target: { kind: 'conversation', engine: 'claude', sessionId: 'x', cwd: '/w/other', title: 'Kept title' } }),
      { status: 'paused', pausedReason: 'failures: credentials' }, [run(2, 'skipped', { reason: 'busy-slot', seen: false })], 1),
    item(task('aaaaaaaaaaa5', 'No folder one', { target: { kind: 'conversation', engine: 'claude', sessionId: 'nf' } })),
  ] };
  const m = V.model(list, ctx());
  eq(m.groups.map((g) => [g.name, g.here, g.rows.map((r) => r.name)]),
    [['budget', true, ['Morning triage', 'Paused one']], ['sub', true, ['Weekly notes']], ['No folder', false, ['No folder one']], ['other', false, ['Elsewhere project']]],
    'grouped by folder, the folders of this window first; in a group the next to run first, a paused one after');
  const row = (name) => m.groups.flatMap((g) => g.rows).find((r) => r.name === name);
  const tri = row('Morning triage');
  eq([tri.target.title, tri.next.text, tri.next.zone], ['Budget desk', 'Mon, Dec 21, 09:03 PST', 'America/Los_Angeles'],
    'a row names its conversation as the lists do and its next time in its own zone, with the zone');
  eq(row('Weekly notes').next.text, 'Fri, Dec 25, 16:00 PST', 'a next time the scheduler has not given is worked out from the schedule');
  eq([row('Paused one').next.text, row('Paused one').status.text, row('Paused one').target.title], ['', 'Paused', 'Conversation gone-con'],
    'a paused one has no next time and says Paused; a conversation no list has is named by its id');
  eq(row('Elsewhere project').target.title, 'Kept title', 'or by the title the task kept');
  eq([tri.last.text, tri.last.tone, tri.last.why, tri.last.ago, tri.unseen, tri.attention], ['Failed', 'bad', 'the agent could not sign in (token expired)', '59m ago', 1, true],
    'the last run in words, its reason too, how long ago; a failure nobody has seen counts and draws the eye');
  const away = row('Elsewhere project');
  eq([away.status.text, away.status.tone, away.attention, away.last.text, away.last.why], ['Paused: it failed three times in a row (the agent could not sign in)', 'bad', true, 'Skipped', 'the conversation was busy'],
    'a pause the scheduler made says why and draws the eye; a skipped run says why');
  const W = require(path.join(root, 'src', 'scheduled-tasks', 'words.js'));
  const pausedFor = (why) => W.statusOf({}, { status: 'paused', pausedReason: why }).text;
  eq(pausedFor('failures: not-received'), 'Paused: it failed three times in a row (the conversation did not take the message)',
    'three failures in a row say their reason in words, as a run that failed for it says it');
  eq(pausedFor('failures: waiting-approval'), 'Paused: it was skipped three times in a row because the conversation was waiting for you to approve or answer something',
    'three runs in a row skipped for an approval say they were skipped, not that they failed');
  eq(pausedFor('failures: timeout'), 'Paused: it timed out three times in a row', 'three timeouts in a row say they timed out');
  eq([pausedFor('failures: failed'), pausedFor('failures'), pausedFor('failures: some-new-word')],
    ['Paused: it failed three times in a row', 'Paused: it failed three times in a row', 'Paused: it failed three times in a row (some-new-word)'],
    'failures with no reason say no more; a class this build has no words for is named as the scheduler wrote it');
  eq([m.unseen, m.attention, m.active], [2, 2, 3], 'the view counts the unseen runs, the tasks to look at and the active ones');
  eq(tri.can, { run: true, pause: true, resume: false, edit: true, remove: true, approve: false, reject: false, history: true }, 'an active task can be run, paused, edited and deleted');
  eq(row('Paused one').can, { run: true, pause: false, resume: true, edit: true, remove: true, approve: false, reject: false, history: true }, 'one the user paused can be run and resumed');
  eq(away.can.run, false, 'one the scheduler paused is not run from here before it is resumed');

  /* ── What this build cannot change ── */
  {
    const ro = V.model({ tasks: [item(task('bbbbbbbbbbb1', 'Newer', { format: 3 })), item(task('bbbbbbbbbbb2', 'Other machine', { machine: 'm-there', machineLabel: 'devbox' })),
      item(task('bbbbbbbbbbb3', 'New conversation', { target: { kind: 'new', engine: 'codex', cwd: '/w/budget' } })),
      item(task('bbbbbbbbbbb4', 'Waits', {}), { status: 'pending' })] }, ctx());
    const rs = ro.groups.flatMap((g) => g.rows);
    const by = (n) => rs.find((r) => r.name === n);
    eq([by('Newer').readOnly, by('Newer').can], ['A newer Agent Tower made this task; update Agent Tower to change it', { run: false, pause: false, resume: false, edit: false, remove: false, approve: false, reject: false, history: true }],
      'a task of a newer format is shown only');
    eq([by('Other machine').readOnly, by('Other machine').status.text, by('Other machine').can.remove], ['It runs on devbox, which keeps its schedule', 'Runs on devbox', false],
      'one of another machine is shown only, with that machine named');
    eq([/starts a new conversation/.test(by('New conversation').readOnly), by('New conversation').can.run, by('New conversation').can.remove], [true, false, true],
      'one that starts a new conversation is shown and can be deleted, not run');
    eq([by('Waits').status.text, by('Waits').can], ['Waiting for your approval', { run: false, pause: false, resume: false, edit: true, remove: true, approve: true, reject: true, history: true }], 'one waiting for approval is not run, and is approved or rejected');
    eq(ro.active, 0, 'and none of them counts as active');
  }

  /* ── A one-time task that has run ── */
  {
    const once = (id, name) => task(id, name, { schedule: { type: 'at', at: '2026-12-19T10:00' } });
    const ran = V.model({ tasks: [
      item(once('ddddddddddd1', 'Ran well'), { status: 'done', lastRun: { outcome: 'done' } }, [run(1, 'done')]),
      item(once('ddddddddddd2', 'Ran and failed'), { status: 'done', lastRun: { outcome: 'failed' } }, [run(1, 'failed', { reason: 'credentials: token expired' })]),
      item(once('ddddddddddd3', 'Ran and skipped'), { status: 'done', lastRun: { outcome: 'skipped' } }, [run(1, 'skipped', { reason: 'busy-slot' })]),
      item(once('ddddddddddd4', 'Ran, no record'), { status: 'done' })] }, ctx());
    const by = (n) => ran.groups.flatMap((g) => g.rows).find((r) => r.name === n);
    eq(['Ran well', 'Ran and failed', 'Ran and skipped', 'Ran, no record'].map((n) => [by(n).status.text, by(n).status.tone]),
      [['Ran once; finished', 'ok'], ['Ran once; finished', 'bad'], ['Ran once; finished', 'warn'], ['Ran once; finished', 'ok']],
      'a one-time task that has run is drawn in the colour of how its one run ended, as its list of runs draws it: green only when it is done');
    eq(/<span class="status bad">Ran once; finished<\/span>/.test(V.body(V.model({ tasks: [item(once('ddddddddddd2', 'Ran and failed'), { status: 'done', lastRun: { outcome: 'failed' } },
      [run(1, 'failed')])] }, ctx()))), true, 'and the row draws it so');
  }

  /* ── What the scheduler's list gives ── */
  {
    const given = V.model({ machine: 'm-list', tasks: [
      item(task('eeeeeeeeeee1', 'Next given', { machine: 'm-list' }), { nextDueAt: Date.UTC(2026, 11, 21, 17, 3), offsetMs: 12000 }),
      { ...item(task('eeeeeeeeeee2', 'Next listed', { machine: 'm-list' })), next: [{ slot: Date.UTC(2026, 11, 22, 17, 3), at: Date.UTC(2026, 11, 22, 17, 3, 30) }] },
      { ...item(task('eeeeeeeeeee3', 'Listed elsewhere', { machine: 'm-list' })), readOnly: 'machine-other' },
      { ...item(task('eeeeeeeeeee4', 'Listed newer', { machine: 'm-list' })), readOnly: 'format-newer' }] }, ctx({ machine: 'm-window' }));
    const by = (n) => given.groups.flatMap((g) => g.rows).find((r) => r.name === n);
    eq([by('Next given').next.text, by('Next listed').next.text, by('Next given').readOnly], ['Mon, Dec 21, 09:03 PST', 'Tue, Dec 22, 09:03 PST', ''],
      'the next time is the scheduler\'s next run, else its next slot with the offset; the machine is the one the list names');
    eq([/runs on/.test(by('Listed elsewhere').readOnly), by('Listed elsewhere').can.remove, /newer Agent Tower/.test(by('Listed newer').readOnly)], [true, false, true],
      'and a task the scheduler lists as read only is read only here');
  }

  /* ── The page ── */
  const h = V.body(m);
  eq([/<button class="primary" data-act="new" title="New Scheduled Task">New Task<\/button>/.test(h), /<button data-act="pauseAll" title="Pause every active task\. Resume All runs them again\.">Pause All<\/button>/.test(h)], [true, true],
    'New Task and Pause All at the top, whose hover text says that Resume All runs the tasks again');
  /* Resume All, after Pause All: usable while the list says tasks the last Pause All paused are still paused. */
  const resumeAll = (l, c) => (/<button data-act="resumeAll"[^>]*>Resume All<\/button>/.exec(V.body(V.model(l, ctx(c)))) || [''])[0];
  eq([resumeAll({ ...list, pausedAll: 2 }), resumeAll({ ...list, pausedAll: 1 })],
    ['<button data-act="resumeAll" title="Resume the 2 tasks the last Pause All paused. Tasks paused on their own rows, or by the scheduler, stay paused.">Resume All</button>',
      '<button data-act="resumeAll" title="Resume the task the last Pause All paused. Tasks paused on their own rows, or by the scheduler, stay paused.">Resume All</button>'],
    'Resume All follows Pause All, and its hover text says which tasks it resumes and which stay paused');
  eq([resumeAll({ ...list, pausedAll: 0 }), resumeAll(list), resumeAll({ ...list, pausedAll: 2 }, { host: { state: 'gone' } }), resumeAll({ ...list, pausedAll: 2 }, { trusted: false })],
    ['<button data-act="resumeAll" disabled title="No task the last Pause All paused is still paused">Resume All</button>',
      '<button data-act="resumeAll" disabled title="The background process runs an earlier build of Agent Tower, which does not keep the tasks Pause All paused">Resume All</button>',
      '<button data-act="resumeAll" disabled title="The background process is not running, so the task cannot be changed now">Resume All</button>',
      '<button data-act="resumeAll" disabled title="Trust this workspace to change scheduled tasks">Resume All</button>'],
    'greyed out, it says why: none of those tasks is still paused, the host is of a build that does not keep them, no host answers, or the workspace is not trusted');
  eq((/<div class="top">([\s\S]*?)<\/div>/.exec(h) || ['', ''])[1].match(/data-act="[^"]+"/g), ['data-act="new"', 'data-act="pauseAll"', 'data-act="resumeAll"', 'data-act="allowClosed"'],
    'the top row: New Task, Pause All, Resume All, then Run While Closed');
  eq([/<span class="gname">budget<\/span><span class="here">this window<\/span><span class="count">2<\/span>/.test(h), /title="\/w\/other"><svg [^>]*>.*?<\/svg><span class="gname">other<\/span><span class="count">1<\/span>/.test(h)], [true, true],
    'each group with its folder\'s name, its path on hover and its count, this window\'s marked');
  eq([/<li class="task attention unseen" data-task="aaaaaaaaaaa1">/.test(h), /<span class="new" title="1 run result not seen yet">1<\/span>/.test(h),
    /<a href="#" class="target" data-open="aaaaaaaaaaa1" title="Go to the conversation">Budget desk<\/a><span class="sep">·<\/span><span class="next" title="Next run, in America\/Los_Angeles">Mon, Dec 21, 09:03 PST<\/span>/.test(h),
    /<span class="last bad" title="the agent could not sign in \(token expired\)">Failed<\/span><span class="why">the agent could not sign in \(token expired\)<\/span><span class="ago">59m ago<\/span>/.test(h)],
  [true, true, true, true], 'a row with its count of unseen runs, its conversation as a link, its next time and its last run in the error colour');
  eq([/data-act="run" data-id="aaaaaaaaaaa1" title="Run now"/.test(h), /data-act="pause" data-id="aaaaaaaaaaa1" title="Pause"/.test(h), /data-act="resume" data-id="aaaaaaaaaaa3" title="Resume"/.test(h),
    /data-act="run" data-id="aaaaaaaaaaa4" title="Run now: Resume it first" aria-label="Run now: Resume it first" disabled/.test(h)], [true, true, true, true],
  'its buttons: Run now, Pause or Resume, Edit, Delete, greyed out with why when they do not apply: one the scheduler paused is resumed first');
  eq(/<ol class="runs">/.test(h), false, 'a task\'s runs are not shown until its arrow is opened');
  const opened = V.body(V.model(list, ctx({ open: new Set(['aaaaaaaaaaa1']) })));
  eq([/<button class="twist open" data-toggle="aaaaaaaaaaa1" aria-expanded="true"/.test(opened),
    /<ol class="runs"><li class="run unseen"><span class="when">Sat, Dec 19, 11:00 PST<\/span><span class="what bad">Failed<\/span><span class="why">the agent could not sign in \(token expired\)<\/span><\/li><li class="run"><span class="when">Fri, Dec 18, 11:00 PST<\/span><span class="what ok">Done<\/span><\/li><\/ol>/.test(opened)],
  [true, true], 'its arrow open, it lists its latest runs, each when, how it ended and why, the unseen ones marked');
  const caught = V.body(V.model({ tasks: [item(task('ccccccccccc1', 'C'), {}, [run(1, 'done', { catchUp: true, summary: 'All 3 checks passed.' }), run(2, 'unknown')])] }, ctx({ open: ['ccccccccccc1'] })));
  eq([/<span class="what ok">Done <span class="tag">caught up<\/span><\/span><div class="summary">All 3 checks passed\.<\/div>/.test(caught),
    /<span class="what bad">Result unknown<\/span><span class="why">the background process stopped after sending the prompt; look at the conversation to see what happened<\/span>/.test(caught)], [true, true],
  'a run that caught up a missed time says so, with the first words of its reply; one whose end nobody knows says what to do');
  eq(/<p class="runs none">No runs yet\.<\/p>/.test(V.body(V.model({ tasks: [item(task('ddddddddddd1', 'D'))] }, ctx({ open: ['ddddddddddd1'] })))), true, 'and a task that never ran says so');

  /* ── The view says when nothing runs ── */
  const banner = (c, l = list) => V.body(V.model(l, ctx(c)));
  eq(/<div class="banner warn"><b>Scheduled tasks do not run\.<\/b> Background running is off \(<code>agentTower\.chat\.runInBackground<\/code>\), and only the background process runs them\. <button data-act="openBackground">Open the Setting<\/button><\/div>/.test(banner({ background: false })),
    true, 'with background running off the whole view says that no task runs, with the setting');
  const gone = banner({ host: { state: 'gone' } });
  eq([/The background process is not running, so no task runs, and the list below is as it was last read\. It starts when a conversation opens\. <button data-act="retry">Try Again<\/button>/.test(gone),
    /data-act="run" data-id="aaaaaaaaaaa1" title="Run now: The background process is not running, so the task cannot be changed now"[^>]*disabled/.test(gone),
    /<button data-act="pauseAll" disabled/.test(gone), /Morning triage/.test(gone)], [true, true, true, true],
  'with no host answering it says so; the tasks it read last stay with their buttons greyed out');
  eq(/<div class="banner warn">The background conversations are stopped \(Stop Background Conversations\), so no task runs, and the list below is as it was last read\. The background process starts again when you open a conversation\. <button data-act="restartHost">Restart Background Process<\/button><\/div>/.test(banner({ host: { state: 'stopped' } })),
    true, 'with the background conversations stopped, the banner has Restart Background Process, as the banner of a host of an earlier build has');
  eq([/The background conversations are stopped \(Stop Background Conversations\), so no task runs/.test(banner({ host: { state: 'stopped' } })),
    /runs an earlier build of Agent Tower, which has no scheduled tasks\. <button data-act="restartHost">Restart Background Process<\/button>/.test(banner({ host: { state: 'unsupported' } })),
    /<div class="banner bad">The scheduled tasks could not be read: disk full\. <button data-act="retry">Try Again<\/button><\/div>/.test(banner({ host: { state: 'failed', reason: 'disk full' } }))],
  [true, true, true], 'and why when it knows: the user stopped the background conversations, the host has no scheduler, the read failed');
  /* A list read before the host went away stays shown: the banner says it is the one last read, not that none can be
     read, and a greyed button gives the banner's reason. */
  for (const state of ['stopped', 'gone']) {
    const shown = banner({ host: { state } });
    const empty = banner({ host: { state } }, null);
    const reason = state === 'stopped' ? 'The background conversations are stopped' : 'The background process is not running';
    eq([/Morning triage/.test(shown), /the list cannot be read/.test(shown), /the list below is as it was last read/.test(shown),
      /the list cannot be read/.test(empty), /last read/.test(empty),
      new RegExp(`data-act="edit" data-id="aaaaaaaaaaa1" title="Edit: ${reason}, so the task cannot be changed now"[^>]*disabled`).test(shown),
      /does not answer/.test(shown)],
    [true, false, true, true, false, true, false],
    `${state}: with the tasks read before shown, the banner says they are as last read, with none read that none can be; a greyed button says the banner's reason`);
  }
  const untrusted = banner({ trusted: false });
  eq([/This workspace is not trusted, so the tasks are shown but cannot be changed from this window\./.test(untrusted), /<button class="primary" data-act="new" disabled/.test(untrusted),
    /data-act="edit" data-id="aaaaaaaaaaa1" title="Edit: Trust this workspace to change scheduled tasks"[^>]*disabled/.test(untrusted)], [true, true, true],
  'in Restricted Mode the tasks are shown and nothing can be changed');
  eq([/Reading the scheduled tasks…/.test(V.body(V.model(null, ctx({ host: { state: 'loading' } })))),
    /No scheduled tasks yet\. A task sends a prompt to one of your conversations at the times you choose, also while no VS Code window is open\./.test(V.body(V.model({ tasks: [] }, ctx())))],
  [true, true], 'before the first answer it says it is reading; with no task, what a task is');
  eq(/[\u{1F4E9}\u2709\u23F0\u23F3\u2705\u274C]/u.test(h + opened + gone), false, 'it draws its marks rather than using emoji, which a machine without a colour emoji font shows as boxes');

  /* ── The page's script ── */
  {
    const html = V.shell('<p></p>', 'n0nce', 'vscode-resource:');
    eq([/script-src 'nonce-n0nce'/.test(html), /default-src 'none'/.test(html)], [true, true], 'the page runs only its own script');
    /* The view's own script, after the page kit's (chat/media/kit.js). */
    const script = [...html.matchAll(/<script nonce="n0nce">([\s\S]*?)<\/script>/g)].map((x) => x[1]).find((s) => s.includes('acquireVsCodeApi'));
    const sent = [], handlers = {}, bodyEl = { innerHTML: '' };
    /* The task the window marked to be scrolled to (data-reveal), which the test sets. */
    let marked = null, scrolled = 0;
    const document = { getElementById: () => bodyEl, querySelector: (q) => (q === '#body [data-reveal]' ? marked : null), querySelectorAll: () => [], addEventListener: (k, fn) => { handlers[k] = fn; } };
    const window = { addEventListener: (k, fn) => { handlers[`w:${k}`] = fn; } };
    new Function('acquireVsCodeApi', 'document', 'window', script)(() => ({ postMessage: (x) => sent.push(x) }), document, window);
    const el = (sel, data, disabled = false) => ({ dataset: data, disabled, closest: (q) => (q === sel ? el(sel, data, disabled) : null) });
    const click = (target) => { let prevented = false; handlers.click({ target, preventDefault: () => { prevented = true; } }); return prevented; };
    click({ closest: (q) => (q === 'button' ? { dataset: { act: 'run', id: 'aaaaaaaaaaa1' }, disabled: false } : null) });
    click({ closest: (q) => (q === 'button' ? { dataset: { toggle: 'aaaaaaaaaaa1' }, disabled: false } : null) });
    click({ closest: (q) => (q === 'button' ? { dataset: { act: 'remove', id: 'x' }, disabled: true } : null) });
    const prevented = click(el('a[data-open]', { open: 'aaaaaaaaaaa1' }));
    handlers['w:message']({ data: { type: 'body', html: '<p>new</p>' } });
    eq([sent, prevented, bodyEl.innerHTML], [[{ type: 'act', act: 'run', id: 'aaaaaaaaaaa1' }, { type: 'toggle', id: 'aaaaaaaaaaa1' }, { type: 'open', id: 'aaaaaaaaaaa1' }], true, '<p>new</p>'],
      'a click on a button or a conversation goes to the extension, a greyed-out button\'s does not, and a new list replaces the page\'s');
    marked = { dataset: { reveal: 'tok1' }, scrollIntoView: () => { scrolled++; } };
    handlers['w:message']({ data: { type: 'body', html: '<p>marked</p>' } });
    handlers['w:message']({ data: { type: 'body', html: '<p>marked again</p>' } });
    eq([scrolled, sent.slice(3)], [1, [{ type: 'revealed', token: 'tok1' }]], 'a task the window marked is scrolled to once for its mark, and the window is told so');
    marked = { dataset: { reveal: 'tok2' }, scrollIntoView: () => { scrolled++; } };
    handlers['w:message']({ data: { type: 'body', html: '<p>marked anew</p>' } });
    eq([scrolled, sent.slice(4)], [2, [{ type: 'revealed', token: 'tok2' }]], 'and a new mark is scrolled to again');
  }
};
