// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The usage banner over a Claude Code page's message box in the words and the states Claude Code's own panel gives it
 * (chat/media/claude-banners.js, src/engines/claude/program-notes.js, chat/src/host/claude-limit-kept.js): the offer
 * to ask the organization's admin for more usage when a window is reached, the label of a credit offer before Get more
 * usage, a warning closed in one conversation staying closed in the account's others, the line that a window reached
 * was reset, the Fable limit's warning following the model picked (and the notification that credits pay for Fable),
 * and a grace period's words at the limit. The engine part runs on the stand-in claude program of the window tests with
 * its turns of stand-in-turns/claude-limit-words.js; the messages are shaped like those of Claude Code 2.1.352.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  /* Each part on its own: one that throws (as on code without what it checks) is a failure of its own, and the parts
     after it still run. */
  const block = async (name, fn) => {
    try { await fn(); } catch (e) { bad(`${name}: threw ${String((e && e.stack) || e).split('\n').slice(0, 2).join(' ')}`); }
  };
  const N = require(path.join(root, 'src', 'engines', 'claude', 'program-notes.js'));
  const B = require(path.join(root, 'chat', 'media', 'claude-banners.js'));
  const K = require(path.join(root, 'chat', 'src', 'host', 'claude-limit-kept.js'));
  const X = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
  const reset = (s, day, now) => require(path.join(root, 'chat', 'media', 'claude-extras.js')).resetText(s * 1000, day, now);
  const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
  const { Doc } = require(path.join(root, 'chat', 'test', 'ui', 'home-dom.js'));
  const NOW = Date.parse('2026-12-19T10:00:00.000Z');
  const at = (h) => Math.round(NOW / 1000 + h * 3600);
  const event = (info, more = {}) => ({ type: 'claudeLimit', info, windows: null, signIn: 'claudeAi', plan: 'pro', ...more });

  /* ── the engine keeps the offers of a window reached ── */
  await block('the engine keeps the offers of a window reached', async () => {
    const r = N.rateLimitOf({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: 9, usageCreditOffer: { kind: 'discount', label: '20%\u202e off', headlinePct: 20 },
      adminRequestOffer: { state: 'can_ask', label: 'Request more', confirm: true, confirmPrompt: 'Ask?', doneLabel: 'Sent', lastFileFailed: false, revision: 3, extra: 'x' } } });
    const w = N.rateLimitOf({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', rateLimitType: 'five_hour', usageCreditOffer: { label: 'x' }, adminRequestOffer: { state: 'can_ask' } } });
    eq([r.info.usageCreditOffer, r.info.adminRequestOffer, 'usageCreditOffer' in w.info, 'adminRequestOffer' in w.info],
      [{ kind: 'discount', label: '20%\\u202E off' }, { state: 'can_ask', label: 'Request more', doneLabel: 'Sent', confirmPrompt: 'Ask?', confirm: true, lastFileFailed: false, revision: 3 }, false, false],
      'engine: a window reached keeps its credit offer and its offer to ask the admin, their words with bidirectional controls written out; a warning keeps neither');
    eq(N.adminAskRequest('req_1'), { type: 'control_request', request_id: 'req_1', request: { subtype: 'mcp_message', server_name: 'claude-vscode',
      message: { jsonrpc: '2.0', method: 'admin_limit_request', params: {} } } }, 'engine: asking the admin is an admin_limit_request notification of the editor\'s MCP server, as the panel sends it');
    eq([N.onFable('claude-fable-5-2'), N.onFable('fable'), N.onFable('claude-opus-5-5'), N.FABLE_CREDITS], [true, true, false, 'Now using usage credits for Fable'],
      'engine: the notification that credits pay for Fable, for a Fable model');
  });

  /* ── the words ── */
  await block('the words', async () => {
    const words = [
      B.limitWords({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: at(2), adminRequestOffer: { state: 'can_ask' } }, NOW),
      B.limitWords({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: at(2), overageDisabledReason: 'member_level_disabled', adminRequestOffer: { state: 'can_ask' } }, NOW),
      B.limitWords({ status: 'rejected', rateLimitType: 'overage', overageResetsAt: at(100), overageDisabledReason: 'out_of_credits', adminRequestOffer: { state: 'can_ask' } }, NOW),
      B.limitWords({ status: 'rejected', rateLimitType: 'overage', overageDisabledReason: 'group_zero_credit_limit', overageResetsAt: at(100), adminRequestOffer: { state: 'can_ask' } }, NOW),
      B.limitWords({ status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.8, resetsAt: at(3) }, NOW, 'max', { creditsFollow: true }),
    ];
    eq(words, [`You've hit your spend limit \u00b7 your 5-hour limit resets ${reset(at(2), false, NOW)}`,
      `Your usage allocation has been disabled by your admin \u00b7 your 5-hour limit resets ${reset(at(2), false, NOW)}`,
      `You've hit your spend limit \u00b7 resets ${reset(at(100), true, NOW)}`, 'Your group\'s usage limit is set to $0',
      `You've used 80% of your 5-hour limit \u00b7 resets ${reset(at(3), false, NOW)} \u00b7 continue with usage credits`],
      'words: a window reached that the admin could give more of says what the panel says, and a warning says credits take over where they do');
    const st = B.newLimit();
    B.limitTake(st, event({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: at(2), overageStatus: 'allowed', isUsingOverage: true, overageInUse: true }), { now: NOW });
    B.limitTake(st, event({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: at(2) }), { now: NOW });
    eq(B.limitView(st, { now: NOW }).words, `You're now using usage credits \u00b7 Your 5-hour limit resets ${reset(at(2), false, NOW)}`,
      'words: once the program says credits pay, a later event of that window without the overage fields still says so');
  });

  /* ── the admin offer, and the credit offer's label ── */
  await block('the admin offer, and the credit offer\'s label', async () => {
    const admin = { state: 'can_ask', label: 'Request more', confirm: true, confirmPrompt: 'Ask?' };
    const v = (info, more) => { const st = B.newLimit(); B.limitTake(st, event(info, more), { now: NOW }); return B.limitView(st, { now: NOW }); };
    const team = v({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: at(2), adminRequestOffer: admin }, { plan: 'team' });
    const pro = v({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: at(2), adminRequestOffer: admin, usageCreditOffer: { kind: 'discount', label: '20% off' } });
    const covered = v({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: at(2), overageStatus: 'allowed', usageCreditOffer: { kind: 'discount', label: '20% off' } });
    eq([team.adminAsk, team.moreUsage, pro.adminAsk, pro.moreUsage, pro.offerPill, covered.moreUsage, covered.offerPill],
      [admin, '', null, B.USAGE_SETTINGS, '20% off', '', ''],
      'offers: the admin offer shows where Get more usage does not; the credit offer\'s label goes before Get more usage, and neither shows where credits cover the window');
  });

  /* ── a warning closed in another conversation ── */
  await block('a warning closed in another conversation', async () => {
    const warn = (u, more = {}) => ({ status: 'allowed_warning', rateLimitType: 'five_hour', utilization: u, resetsAt: at(3), overageEnabled: false, ...more });
    eq([B.warningKeyOf(warn(0.85)), B.warningKeyOf(warn(0.95)), B.warningKeyOf(warn(0.85, { overageEnabled: true })), B.warningKeyOf(warn(0.85, { rateLimitType: 'seven_day_opus' })),
      B.warningKeyOf({ ...warn(0.9), status: 'rejected' }), B.closedIn(`five_hour:${at(3)}:early`, [`five_hour:${at(3)}:late`]), B.closedIn(`five_hour:${at(3)}:late`, [`five_hour:${at(3)}:early`])],
      [`five_hour:${at(3)}:early`, `five_hour:${at(3)}:late`, '', '', '', true, false],
      'closed elsewhere: a 5-hour or weekly warning with credits off is kept by its window, reset and whether it came late; closing the late one closes the early one too');
    const a = B.newLimit();
    B.limitTake(a, event(warn(0.85), { closed: [] }), { now: NOW });
    const key = B.limitClose(a, { now: NOW });
    const noAccount = B.newLimit();
    B.limitTake(noAccount, event(warn(0.85)), { now: NOW });
    const b = B.newLimit();
    B.limitTake(b, event(warn(0.85), { closed: [key] }), { now: NOW });
    const shownB = B.limitView(b, { now: NOW });
    B.limitTake(b, event(warn(0.95), { closed: [key] }), { now: NOW });
    const lateB = B.limitView(b, { now: NOW });
    const c = B.newLimit();
    B.limitTake(c, event(warn(0.86), { closed: [] }), { now: NOW });
    B.limitTake(c, event(warn(0.86), { closed: [`five_hour:${at(3)}:early`] }), { now: NOW });
    eq([key, B.limitView(a, { now: NOW }), B.limitClose(noAccount, { now: NOW }), shownB, !!lateB && lateB.words.startsWith("You've used 95%"), !!B.limitView(c, { now: NOW })],
      [`five_hour:${at(3)}:early`, null, '', null, true, true],
      'closed elsewhere: × gives the key to keep where there is an account; another conversation then shows that warning not, a later one yes, and one it shows already stays');
  });

  /* ── the record of the warnings closed, for each account ── */
  await block('the record of the warnings closed, for each account', async () => {
    const file = path.join(tmp('limit-kept'), 'claude-limit-warnings.json');
    const acct = K.accountOf('a@example.invalid', 'Org', 'machine-1');
    const other = K.accountOf('b@example.invalid', 'Org', 'machine-1');
    K.close(file, acct, `five_hour:${at(3)}:early`, NOW);
    K.close(file, acct, `seven_day:${at(-1)}:late`, NOW);
    K.close(file, other, `seven_day:${at(30)}:late`, NOW);
    K.close(file, acct, 'not a key', NOW);
    for (let i = 0; i < 25; i++) K.close(file, other, `five_hour:${at(4) + i}:early`, NOW);
    eq([K.accountOf('', 'Org', 'm'), acct.length, acct === K.accountOf('a@example.invalid', 'Org', 'machine-1'), acct !== K.accountOf('a@example.invalid', 'Org', 'machine-2'),
      K.closedFor(file, acct, NOW), K.closedFor(file, acct, (at(3) + 1) * 1000), JSON.parse(fs.readFileSync(file, 'utf8')).closed.length],
      ['', 16, true, true, [], [], 20], 'record: kept for an account with an email, by machine; a window that reset is dropped, and only the newest 20 are kept');
    const file2 = path.join(tmp('limit-kept2'), 'claude-limit-warnings.json');
    K.close(file2, acct, `five_hour:${at(3)}:early`, NOW);
    eq(K.closedFor(file2, acct, NOW), [`five_hour:${at(3)}:early`], 'record: a closed warning is read back for its account until its window resets');
  });

  /* ── the host gives the page the warnings closed and keeps one it closes ── */
  await block('the host gives the page the warnings closed and keeps one it closes', async () => {
    const file = path.join(tmp('limit-host'), 'claude-limit-warnings.json');
    const make = (id, email) => {
      const vscode = createFakeVscode();
      vscode.env.machineId = 'machine-test';
      const posted = [];
      const asked = [];
      const conv = { id, engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null, commands: () => [], options: () => [],
        requestAdminLimitIncrease: () => { asked.push(id); return true; } };
      const engine = { accountInfo: () => ({ rows: [], links: [], details: { signIn: { method: 'claudeAi' }, subscription: 'pro', account: { email, organization: 'Org' }, limits: [] } }) };
      const x = X.createClaudeExtras({ vscode, conversation: conv, engine: () => engine, post: (m) => posted.push(m), limitFile: file });
      return { posted, asked, x };
    };
    const one = make('conv-one', 'a@example.invalid');
    const two = make('conv-two', 'a@example.invalid');
    const anon = make('conv-anon', '');
    const info = { status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.85, resetsAt: Math.floor(Date.now() / 1000) + 4 * 3600, overageEnabled: false };
    one.x.onEvent({ type: 'rateLimit', info, windows: null, busy: true });
    one.x.onMessage({ type: 'claudeLimitClosed', key: `five_hour:${info.resetsAt}:early` });
    one.x.onMessage({ type: 'claudeLimitClosed', key: 'not a key' });
    two.x.onEvent({ type: 'rateLimit', info, windows: null });
    anon.x.onEvent({ type: 'rateLimit', info, windows: null });
    anon.x.onMessage({ type: 'claudeLimitAsk' });
    one.x.onMessage({ type: 'claudeLimitAsk' });
    await wait(10);
    const limits = (h) => h.posted.filter((m) => m.type === 'claudeLimit').map((m) => m.closed);
    const busy = (h) => h.posted.filter((m) => m.type === 'claudeLimit').map((m) => m.busy);
    eq([limits(one), limits(two), limits(anon), busy(one), busy(two), one.asked, anon.asked], [[[]], [[`five_hour:${info.resetsAt}:early`]], [undefined], [true], [undefined], ['conv-one'], ['conv-anon']],
      'host: each usage warning carries the warnings closed for the account (none without one) and whether a turn ran as it came, one the page closed is kept, and the admin offer taken asks the conversation');
    for (const h of [one, two, anon]) h.x.dispose();
  });

  /* ── the line that a window reached was reset ── */
  await block('the line that a window reached was reset', async () => {
    const reached = { status: 'rejected', rateLimitType: 'five_hour', resetsAt: at(1), overageStatus: 'rejected' };
    const st = B.newLimit();
    B.limitTake(st, event(reached), { now: NOW });
    const due = B.limitPassAt(st, {});
    const early = B.limitPass(st, { now: at(1) * 1000 + 59000, quiet: true });
    const busy = B.limitPass(st, { now: at(1) * 1000 + 61000, quiet: false });
    const passed = B.limitPass(st, { now: at(1) * 1000 + 61000, quiet: true });
    const line = B.limitView(st, { now: at(1) * 1000 + 61000 });
    const full = B.newLimit();
    B.limitTake(full, event(reached, { windows: { five_hour: { utilization: 1, resetsAt: at(6) } } }), { now: NOW });
    const warned = B.newLimit();
    B.limitTake(warned, event({ status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.9, resetsAt: at(1) }), { now: NOW });
    B.limitPass(warned, { now: at(1) * 1000 + 61000, quiet: true });
    const admin = B.newLimit();
    B.limitTake(admin, event({ ...reached, adminRequestOffer: { state: 'can_ask', label: 'Request more' } }, { plan: 'team' }), { now: NOW });
    eq([due, early, busy, passed, line && [line.words, line.over, line.tooltip, line.moreUsage], B.limitPass(full, { now: at(1) * 1000 + 61000, quiet: true }),
      B.limitView(warned, { now: at(1) * 1000 + 61000 }), B.limitPassAt(admin, {})],
      [at(1) * 1000 + 60000, false, false, true, ['Your 5-hour limit has reset', true, 'Dismiss', ''], false, null, undefined],
      'reset: a minute after a window reached resets, with the conversation quiet and no window still full, the banner says it has reset; a warning goes then, and an admin offer never turns into it');
    B.limitClose(st, { now: at(1) * 1000 + 62000 });
    eq(B.limitView(st, { now: at(1) * 1000 + 62000 }), null, 'reset: × takes the line away');
  });

  /* ── the Fable limit's warning follows the model picked ── */
  await block('the Fable limit\'s warning follows the model picked', async () => {
    const fable = { status: 'allowed_warning', rateLimitType: 'seven_day_overage_included', utilization: 0.8, resetsAt: at(50), overageStatus: 'rejected' };
    const onFable = B.newLimit();
    B.limitTake(onFable, event(fable), { now: NOW, family: 'fable' });
    const onOpus = B.newLimit();
    B.limitTake(onOpus, event(fable), { now: NOW, family: 'opus' });
    eq([!!B.limitView(onFable, { now: NOW, family: 'fable' }), B.limitView(onFable, { now: NOW, family: 'opus' }), !!B.limitView(onFable, { now: NOW, family: '' }),
      !!B.limitView(onOpus, { now: NOW, family: 'opus' }), (B.limitView(onFable, { now: NOW, family: 'fable' }) || {}).words],
      [true, null, true, true, `You've used 80% of your Fable limit \u00b7 resets ${reset(at(50), true, NOW)}`],
      'Fable: the Fable limit\'s warning that came while Fable was picked waits while another model is picked; one that came on another model shows whichever is picked');
  });

  /* ── a grace period at the limit ── */
  await block('a grace period at the limit', async () => {
    const grace = { status: 'allowed', rateLimitType: 'five_hour', resetsAt: at(2), rateLimitGraceActive: true };
    const windows = { five_hour: { utilization: 1, resetsAt: at(2) } };
    const st = B.newLimit();
    B.limitTake(st, event(grace, { windows }), { now: NOW, busy: true });
    const running = B.limitView(st, { now: NOW });
    const idled = B.limitIdle(st);
    const stopped = B.limitView(st, { now: NOW });
    const afterReset = B.limitView(st, { now: (at(2) + 1) * 1000 });
    B.limitClose(st, { now: NOW });
    const closed = B.limitView(st, { now: NOW });
    B.limitTake(st, event(grace, { windows }), { now: NOW, busy: true });
    const stillClosed = B.limitView(st, { now: NOW });
    B.limitTake(st, event({ status: 'allowed', rateLimitType: 'five_hour', resetsAt: at(5) }), { now: NOW });
    const ended = [st.grace, st.claim];
    const cov = B.newLimit();
    B.limitTake(cov, event({ ...grace, overageStatus: 'allowed' }), { now: NOW, busy: true });
    const covered = B.limitView(cov, { now: NOW });
    eq([running && [running.words, running.learnMore, running.moreUsage, running.tooltip], idled, stopped && stopped.words, afterReset, closed, stillClosed, ended,
      covered && [covered.words, covered.moreUsage, covered.tooltip]],
      [['Usage limit reached \u00b7 wrapping up', B.WRAP_UP, B.USAGE_SETTINGS, 'Dismiss warning'], true, `Usage limit reached \u00b7 5-hour limit resets ${reset(at(2), false, NOW)}`, null, null, null, [null, null],
        ['Usage limit reached \u00b7 brief included wrap-up, then usage credits', '', 'Dismiss']],
      'grace: wrapping up while the turn runs, then the window it holds to with its reset, gone once that resets; × keeps it closed while it lasts; credits on say so');
  });

  /* ── the banner as the page draws it ── */
  await block('the banner as the page draws it', async () => {
    const doc = new Doc();
    const timers = [];
    const saved = { document: global.document, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
    let clock = NOW;
    global.document = doc;
    global.setTimeout = (fn, ms) => { const t = { at: clock + (Number(ms) || 0), fn }; timers.push(t); return t; };
    global.clearTimeout = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
    const step = (ms) => { const to = clock + ms; for (;;) { timers.sort((p, q) => p.at - q.at); const t = timers[0]; if (!t || t.at > to) break; timers.shift(); clock = t.at; t.fn(); } clock = to; };
    try {
      const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
      const icon = (name) => el('i', `codicon codicon-${name}`);
      const dock = el('div', 'dock');
      const form = el('form', 'composer');
      dock.append(form);
      doc.body.append(dock);
      const out = { links: [], asks: 0, closed: [] };
      const bn = B.create({ el, icon, dock, form, now: () => clock, openLink: (h) => out.links.push(h), openUsage: () => {}, askAdmin: () => { out.asks += 1; },
        closeWarning: (k) => out.closed.push(k), busy: () => false, quiet: () => true, family: () => 'opus' });
      const bar = () => doc.querySelector('.cl-limit-banner');
      const flat = () => (bar() ? bar().textContent.replace(/\s+/g, ' ').trim() : null);
      const press = (words) => { const b = bar() && bar().querySelectorAll('button').find((x) => x.textContent === words || x.getAttribute('aria-label') === words); if (b) b.click(); return !!b; };
      const admin = (state, rev) => ({ type: 'claudeLimit', info: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: at(2),
        adminRequestOffer: { state, label: 'Request more', confirm: true, confirmPrompt: 'Ask your admin?', doneLabel: 'Request sent', revision: rev } }, windows: null, signIn: 'claudeAi', plan: 'team' });
      bn.onMessage(admin('can_ask', 1));
      const lead = `You've hit your spend limit \u00b7 your 5-hour limit resets ${reset(at(2), false, NOW)} \u00b7 `;
      const asked = [flat()];
      press('Request more');
      asked.push(flat(), doc.activeElement && doc.activeElement.textContent);
      press('Cancel');
      asked.push(flat());
      press('Request more');
      press('Send request');
      asked.push(flat(), out.asks);
      step(B.ASK_SEND_MS + 10);
      asked.push(flat());
      bn.onMessage(admin('sent', 2));
      asked.push(flat(), !!(bar() && bar().querySelector('.cl-offer-pill')));
      eq(asked, [`${lead}Request more \u00b7 View usage`, `${lead}Ask your admin? Send request \u00b7 Cancel \u00b7 View usage`, 'Send request', `${lead}Request more \u00b7 View usage`,
        `${lead}Sending request\u2026 \u00b7 View usage`, 1, `${lead}Couldn't send your request Try again \u00b7 View usage`, `${lead}Request sent \u00b7 View usage`, true],
        'page: the admin offer asks for its confirmation, sends, says it is sending, that it could not send after 20 seconds, and then what the program says of it');

      bn.onMessage({ type: 'claudeLimit', info: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: at(2), overageStatus: 'rejected', usageCreditOffer: { kind: 'discount', label: '20% off' } },
        windows: null, signIn: 'claudeAi', plan: 'pro' });
      const pill = bar() && bar().querySelector('.cl-offer-pill');
      const offered = [flat(), pill && pill.textContent];
      press('Get more usage');
      offered.push(out.links.pop());
      eq(offered, [`You've hit your 5-hour limit \u00b7 resets ${reset(at(2), false, NOW)} \u00b7 20% off \u00b7 Get more usage \u00b7 View usage`, '20% off', B.USAGE_SETTINGS],
        'page: the credit offer\'s label in its own colour before Get more usage');

      bn.onMessage({ type: 'claudeLimit', info: { status: 'allowed', rateLimitType: 'five_hour', resetsAt: at(2) }, windows: null, signIn: 'claudeAi', plan: 'pro' });
      bn.onMessage({ type: 'claudeLimit', info: { status: 'allowed', rateLimitType: 'five_hour', resetsAt: at(2), rateLimitGraceActive: true }, windows: { five_hour: { utilization: 1, resetsAt: at(2) } },
        signIn: 'claudeAi', plan: 'pro', busy: true });
      const running = flat();
      bn.statusChanged();
      const graced = [flat()];
      press('Learn more');
      graced.push(out.links.pop());
      press('Dismiss warning');
      graced.push(flat());
      eq([running, ...graced], ['Usage limit reached \u00b7 wrapping up \u00b7 Get more usage \u00b7 View usage \u00b7 Learn more',
        `Usage limit reached \u00b7 5-hour limit resets ${reset(at(2), false, NOW)} \u00b7 Get more usage \u00b7 View usage \u00b7 Learn more`, B.WRAP_UP, null],
        'page: a grace period that came in a turn (as the engine says, before the page\'s own status does) is wrapping up, once the page is idle says the window it holds to, with Learn more, and × closes it');

      const warnAt = at(3);
      bn.onMessage({ type: 'claudeLimit', info: { status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.85, resetsAt: warnAt, overageEnabled: false }, windows: null, signIn: 'claudeAi', plan: 'pro', closed: [] });
      press('Dismiss warning');
      eq([out.closed, flat()], [[`five_hour:${warnAt}:early`], null], 'page: × on a warning of the plan\'s window asks the host to keep it closed for the account\'s other conversations');

      const soon = Math.round(clock / 1000) + 5;
      bn.onMessage({ type: 'claudeLimit', info: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: soon, overageStatus: 'rejected' }, windows: { five_hour: { utilization: 1, resetsAt: soon } },
        signIn: 'claudeAi', plan: 'pro' });
      const before = flat();
      step(70000);
      const over = bar();
      eq([before.startsWith("You've hit your 5-hour limit \u00b7 resets soon"), flat(), !!over && over.classList.contains('cl-limit-over'), !!over && !!over.querySelector('.codicon-pass'),
        !!over && over.querySelector('.cl-banner-close').getAttribute('aria-label')], [true, 'Your 5-hour limit has reset \u00b7 View usage', true, true, 'Dismiss'],
        'page: a window reached that resets turns into the line that says so, in the quiet tint with a done sign');
    } finally {
      global.document = saved.document;
      global.setTimeout = saved.setTimeout;
      global.clearTimeout = saved.clearTimeout;
    }
  });

  /* ── the page tells the model picked by its selection ── */
  await block('the page tells the model picked by its selection', async () => {
    const page = require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script();
    const at = page.indexOf('  function pickedFamily() {');
    const body = at < 0 ? '' : page.slice(at, page.indexOf('\n  }\n', at));
    eq([at > 0, /const id = models\.selection \|\| 'claude\/default';/.test(body), /family: \(\) => pickedFamily\(\)/.test(page), /applyModels\(m\);\n\s*opened\('tools'\);\n\s*\/\*[^*]*\*\/\n\s*if \(BN\) BN\.modelChanged\(\);/.test(page)],
      [true, true, true, true], 'page: the Fable limit\'s warning follows the model the conversation\'s selection names, which a pick sets at once, and is drawn again when the list comes');
  });

  /* ── a conversation on the stand-in program ── */
  await block('a conversation on the stand-in program', async () => {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const standIn = path.join(root, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js');
    const config = tmp('limit-words-config');
    fs.writeFileSync(path.join(config, 'settings.json'), '{}');
    const askLog = path.join(tmp('limit-words-log'), 'asks.jsonl');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config, CLAUDECODE: '', CLAUDE_CODE_SESSION_ID: '' };
    const engine = createEngine({ env, storageDir: tmp('limit-words-store'), log: () => {},
      channels: () => [{ name: 'Stand-in', program: process.execPath, args: [standIn], env: { CLAUDE_STAND_IN_PROFILE: 'claude-limit-words', CLAUDE_LIMIT_WORDS_LOG: askLog } }] });
    const c = await engine.createSession(tmp('limit-words-cwd'), {});
    const events = [];
    c.on((ev) => events.push(ev));
    const since = (n) => events.slice(n);
    const until = async (fn, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await wait(50); } return null; };
    const TAG = '[turn:claude-limit-words]';
    try {
      let n = events.length;
      await c.send(`${TAG} admin`);
      const offer = since(n).find((e) => e.type === 'rateLimit');
      if (typeof c.requestAdminLimitIncrease === 'function') c.requestAdminLimitIncrease();
      const asks = await until(() => { try { const l = fs.readFileSync(askLog, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)); return l.length ? l : null; } catch (_) { return null; } });
      eq([offer && offer.info.adminRequestOffer ? offer.info.adminRequestOffer.state : null, offer && offer.busy, asks], ['can_ask', true, [{ server: 'claude-vscode', method: 'admin_limit_request' }]],
        'conversation: the admin offer comes with the window reached, in the turn it came in, and taking it sends the program admin_limit_request from the editor\'s MCP server');

      n = events.length;
      await c.send(`${TAG} credits`);
      await wait(200);
      const onOpus = since(n).filter((e) => e.type === 'notify');
      await c.setModel('claude/claude-fable-5-2');
      n = events.length;
      await c.send(`${TAG} credits`);
      const told = await until(() => since(n).find((e) => e.type === 'notify'));
      n = events.length;
      await c.send(`${TAG} credits`);
      await wait(200);
      eq([onOpus.length, told && [told.level, told.text], since(n).filter((e) => e.type === 'notify').length], [0, ['warning', 'Now using usage credits for Fable'], 0],
        'conversation: credits in use say so in a warning notification once, on a Fable model only');
    } finally {
      try { c.stop('the check ended'); } catch (_) { /* gone */ }
      await engine.dispose();
    }
  });
};
