// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The usage meter of Claude Code's session list in Agent Tower's: the Claude Code block of Account & usage has a bar for
 * each of the plan's 5-hour, weekly and Fable windows, as Claude Code 2.1.352's session list has at its foot, graded
 * against the program's warning share, and a bar near or at its limit shows while the section is folded.
 *   windows   the windows held for the editor (program-notes.js heldWindows()), merged as the panel merges each
 *             rate_limit_event's, and those of a get_usage answer (windowsOfUsage())
 *   bars      the meter's bars (account.js meterBars()): names, whole percents, reset times and levels
 *   account   the engine's accountInfo() gives them for the channel shown, from any of its conversations, with or
 *             without one in front, none for a cloud provider, none after a sign-in or sign-out
 *   list      the session list keeps a bar's level only for the levels the page draws, and a bar without one as before
 *   details   View details there opens the Account and usage dialog over the list, with the figures of the Claude Code
 *             engine itself
 *   page      the page colours a graded bar by its level, not at 80%, and shows the bars near their limit while the
 *             section is folded, alone
 *   dialog    the Account and usage dialog lists the plan's windows as Claude Code 2.1.352's new look names them, from
 *             the same table as the meter (account.js LIMIT_NAMES, limitsOf()), graded by the program's warning share,
 *             which a rate_limit_event's windows carry along (program-notes.js withWindows()); the page says when each
 *             resets, with the day for all but the 5-hour window, and how long until then (claude-extras.js usageView(),
 *             timeLeft()); drawn over the list, a bar carries its level and the time left too
 * The windows are shaped like those of Claude Code 2.1.352's rate_limit_event and get_usage, with made-up times.
 */
const fs = require('fs');
const path = require('path');

const ID = '5b2e7c1a-8d4f-4a6b-9c3e-1f2a3b4c5d6e';
const ID2 = '9c8b7a6d-5e4f-4321-8a9b-0c1d2e3f4a5b';
const tick = () => new Promise((r) => setImmediate(r));

function fakeConv({ id = ID, channel = 'Claude Code', usage = null } = {}) {
  const listeners = new Set();
  const c = {
    id, cwd: '', title: 'Usage', info: null, alive: true, ch: channel, pending: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(ev) { for (const l of [...listeners]) l(ev); },
    programInfo() { return c.info; },
    running() { return c.alive; },
    channel() { return c.ch; },
  };
  if (usage === 'manual') c.usage = () => new Promise((resolve) => c.pending.push(resolve));
  return c;
}
const claudeAi = () => ({ account: { email: 'meter@example.invalid', subscriptionType: 'pro', tokenSource: 'claude.ai', apiProvider: 'firstParty' }, pid: 0, claude_code_version: '2.1.352', models: [] });

module.exports = async ({ eq, ok, bad, tmp, root }) => {
  const notes = require(path.join(root, 'src', 'engines', 'claude', 'program-notes.js'));
  const A = require(path.join(root, 'src', 'engines', 'claude', 'account.js'));
  const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);
  const sec = (h) => NOW / 1000 + h * 3600;

  /* ── windows ── */
  {
    const { heldWindows, windowsOfUsage, windowsOf } = notes;
    if (typeof heldWindows !== 'function' || typeof windowsOfUsage !== 'function') bad('windows: program-notes.js gives heldWindows() and windowsOfUsage()');
    else {
      let h = heldWindows(null, windowsOf({ five_hour: { utilization: 0.3, resetsAt: sec(2) }, meter: { warning: 80 } }));
      eq(h, { five_hour: { utilization: 0.3, resetsAt: sec(2) }, meter: { warning: 80 } }, 'windows: an event\'s windows and its warning share are held');
      h = heldWindows(h, windowsOf({ seven_day: { utilization: 0.12, resetsAt: sec(72) } }));
      eq(Object.keys(h).sort(), ['five_hour', 'meter', 'seven_day'], 'windows: a window an event leaves out stays');
      const same = heldWindows(h, windowsOf({ five_hour: { utilization: 0.5 } }));
      eq(same, h, 'windows: a window given without a reset time does not replace one that has one');
      eq(heldWindows(h, { meter: { warning: 80 } }), h, 'windows: the same warning share again changes nothing');
      h = heldWindows(h, windowsOf({ five_hour: null }));
      eq(Object.keys(h).sort(), ['meter', 'seven_day'], 'windows: a window an event says is gone leaves');
      eq(heldWindows(h, windowsOf({ seven_day: null })), null, 'windows: with no window left, none are held, the warning share with them');

      const iso = (hours) => new Date(NOW + hours * 3600e3).toISOString();
      eq(windowsOfUsage({ five_hour: { utilization: 30, resets_at: iso(2) }, seven_day: { utilization: 12.5, resets_at: iso(72) }, meter: { warning: 75 } }, NOW),
        { five_hour: { utilization: 0.3, resetsAt: sec(2) }, seven_day: { utilization: 0.125, resetsAt: sec(72) }, meter: { warning: 75 } },
        'windows: get_usage\'s percents and ISO times as an event gives them, with its warning share');
      eq(windowsOfUsage({ five_hour: { utilization: 40, resets_at: iso(-1) }, seven_day: { utilization: 5, resets_at: null } }, NOW),
        { seven_day: { utilization: 0.05 } }, 'windows: a get_usage window already reset is left out, one without a reset time has none');
      eq(windowsOfUsage({ five_hour: null, seven_day: { utilization: 1, resets_at: iso(5) } }, NOW),
        { five_hour: null, seven_day: { utilization: 0.01, resetsAt: sec(5) } }, 'windows: no 5-hour window beside a weekly one says the 5-hour window is gone');
      eq([windowsOfUsage({ model_scoped: [{ utilization: 80, resets_at: iso(50) }] }, NOW), windowsOfUsage({ model_scoped: [] }, NOW),
        windowsOfUsage({ model_scoped: [{ utilization: 1, resets_at: iso(1) }, { utilization: 2, resets_at: iso(1) }] }, NOW), windowsOfUsage(null, NOW)],
      [{ seven_day_overage_included: { utilization: 0.8, resetsAt: sec(50) } }, { seven_day_overage_included: null }, null, null],
      'windows: a plan\'s one model window is the Fable limit, none says it is gone, two or none at all give nothing');
    }
  }

  /* ── bars ── */
  {
    if (typeof A.meterBars !== 'function') bad('bars: account.js gives meterBars()');
    else {
      const held = { five_hour: { utilization: 0.7999, resetsAt: sec(2) }, seven_day: { utilization: 0.8, resetsAt: sec(72) }, seven_day_overage_included: { utilization: 1, resetsAt: sec(50) },
        meter: { warning: 80 } };
      eq(A.meterBars(held, NOW), [
        { label: '5-hour limit', percent: 79, resetsAt: sec(2) * 1000, level: 'normal' },
        { label: 'Weekly limit', percent: 80, resetsAt: sec(72) * 1000, level: 'high' },
        { label: 'Fable limit', percent: 100, resetsAt: sec(50) * 1000, level: 'full' },
      ], 'bars: the three windows by the names of the meter, in its order, to the whole percent below, graded against the program\'s warning share');
      eq(A.meterBars({ five_hour: { utilization: 0.995, resetsAt: sec(1) } }, NOW).map((b) => [b.percent, b.level]), [[99, 'normal']],
        'bars: with no warning share from the program, only a window at its limit is graded so');
      eq(A.meterBars({ five_hour: { utilization: 1, resetsAt: sec(-1) }, seven_day: { utilization: 0.4 } }, NOW),
        [{ label: '5-hour limit', percent: 0, resetsAt: 0, level: 'normal' }, { label: 'Weekly limit', percent: 40, resetsAt: 0, level: 'normal' }],
        'bars: a window already reset is at 0% with no reset time, as the meter shows it, and one with none has none');
      eq([A.meterBars(null, NOW), A.meterBars({ meter: { warning: 50 } }, NOW)], [[], []], 'bars: none without windows');
    }
  }

  /* ── account ── */
  {
    const chans = [{ name: 'Work', program: '', args: [], env: {} }, { name: 'Personal', program: '', args: [], env: {} }];
    const make = (o = {}) => A.createAccount({ channels: () => chans, env: {}, home: tmp('meter-home'), managed: '', transcriptOf: () => '', now: () => NOW, ...o });
    const a = make();
    let fired = 0;
    a.onDidChangeAccountInfo(() => { fired++; });
    const c = fakeConv({ channel: 'Work' });
    c.info = claudeAi();
    a.track(c);
    c.emit({ type: 'options', options: [] });
    eq(a.accountInfo(ID).bars, [], 'account: no bars before the program says a window');
    const ev = (w) => ({ type: 'rateLimit', info: { status: 'allowed' }, windows: notes.windowsOf(w), at: NOW });
    const before = fired;
    c.emit(ev({ five_hour: { utilization: 0.3, resetsAt: sec(2) }, seven_day: { utilization: 0.12, resetsAt: sec(72) }, meter: { warning: 80 } }));
    eq(a.accountInfo(ID).bars, [{ label: '5-hour limit', percent: 30, resetsAt: sec(2) * 1000, level: 'normal' }, { label: 'Weekly limit', percent: 12, resetsAt: sec(72) * 1000, level: 'normal' }],
      'account: a rate_limit_event\'s windows are the Claude Code block\'s bars');
    if (fired > before) ok('account: a rate_limit_event\'s windows fire a change, so that the block is drawn again'); else bad('account: a rate_limit_event\'s windows fire a change');
    eq(a.accountInfo(ID).rows.map((r) => r.value), ['No figures yet'], 'account: they come before the conversation has figures');
    const c2 = fakeConv({ id: ID2, channel: 'Work' });
    c2.info = claudeAi();
    a.track(c2);
    c2.emit(ev({ five_hour: { utilization: 0.86, resetsAt: sec(2) } }));
    eq(a.accountInfo(ID).bars.map((b) => [b.label, b.percent, b.level]), [['5-hour limit', 86, 'high'], ['Weekly limit', 12, 'normal']],
      'account: another conversation of the channel moves the same meter, whichever is in front');
    a.closed(ID);
    a.closed(ID2);
    eq(a.accountInfo('').bars.map((b) => b.percent), [86, 12], 'account: with no conversation in front, the channel\'s meter stays');
    const other = fakeConv({ id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', channel: 'Personal' });
    other.info = claudeAi();
    a.track(other);
    other.emit(ev({ five_hour: { utilization: 0.05, resetsAt: sec(4) } }));
    eq([a.accountInfo(other.id).bars.map((b) => b.percent), a.accountInfo('').bars.map((b) => b.percent)], [[5], [86, 12]],
      'account: another channel\'s account has a meter of its own');

    const u = fakeConv({ id: ID, channel: 'Work', usage: 'manual' });
    u.info = claudeAi();
    a.track(u);
    u.emit({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: NOW });
    const asked = u.pending.length;
    u.pending.forEach((p) => p({ session: { total_cost_usd: 0.1, total_api_duration_ms: 5000, total_duration_ms: 9000, total_lines_added: 3, total_lines_removed: 1, model_usage: {} },
      subscription_type: 'pro', rate_limits_available: true,
      rate_limits: { five_hour: { utilization: 91, resets_at: new Date(NOW + 2 * 3600e3).toISOString() }, seven_day: { utilization: 20, resets_at: new Date(NOW + 72 * 3600e3).toISOString() } } }));
    await tick();
    eq([asked > 0, a.accountInfo(ID).bars.map((b) => [b.percent, b.level])], [true, [[91, 'high'], [20, 'normal']]], 'account: a get_usage answer\'s windows move the meter too');
    eq(!!a.accountInfo(ID).conversation, true, 'account: and the bars come with the conversation\'s figures');

    a.accountChanged();
    eq([a.accountInfo(ID).bars, a.accountInfo(other.id).bars], [[], []], 'account: a window signing the program in or out empties the meter');
    u.emit(ev({ five_hour: { utilization: 0.5, resetsAt: sec(2) } }));
    const bedrock = fakeConv({ id: ID2, channel: 'Work' });
    bedrock.info = { account: { apiProvider: 'bedrock' }, pid: 0, models: [] };
    a.track(bedrock);
    bedrock.emit({ type: 'options', options: [] });
    eq(a.accountInfo(ID2).bars, [], 'account: no meter with a cloud provider\'s sign-in, as the panel has none');
    eq(a.accountInfo(ID).bars.map((b) => b.percent), [50], 'account: while the channel\'s claude.ai conversation shows it');
    const env = make({ env: { CLAUDE_CODE_USE_VERTEX: '1' } });
    const v = fakeConv({ channel: 'Work' });
    env.track(v);
    v.emit(ev({ five_hour: { utilization: 0.5, resetsAt: sec(2) } }));
    env.closed(ID);
    eq(env.accountInfo('').bars, [], 'account: none either when the files say a cloud provider and no conversation is in front');
  }

  /* ── list ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const H = require(path.join(root, 'src', 'session-list-host.js'));
    const { vscode } = fake.create();
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('meter-ws')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const context = { workspaceState: fake.memento(), globalState: fake.memento(), extensionUri: vscode.Uri.file('/ext') };
    const part = (id, bars) => ({ protocol: 1, id, label: id, features: ['sessions', 'accountInfo'], onDidChangeSessions: new fake.EventEmitter().event, onDidChangeAccountInfo: new fake.EventEmitter().event,
      listSessions: async () => ({ sessions: [], cursor: null }), sessionActions: { open: ['tab'], create: ['tab'], rename: false, delete: false, own: [] },
      accountInfo: () => ({ rows: [{ label: 'Plan', value: 'Pro' }], bars }) });
    entries.push({ id: 'claude-code', source: part('claude-code', [{ label: '5-hour limit', percent: 86, resetsAt: NOW + 7200e3, level: 'high' }, { label: 'Weekly limit', percent: 12, level: 'normal' },
      { label: 'Fable limit', percent: 100, level: 'full' }, { label: 'Odd', percent: 5, level: 'red' }]) });
    entries.push({ id: 'codex', source: part('codex', [{ label: '5h', percent: 90, resetsAt: NOW + 3600e3 }]) });
    const s = H.startSessionList({ vscode, context, registry, say: () => {}, trusted: () => true, shared: (n) => path.join(tmp('meter-shared'), n),
      planOf: () => ({ plan: null }), openElsewhere: async () => 'nowhere' }, { tickMs: 3600e3 });
    await s.list.refresh();
    const acc = s.list.model().accounts;
    const of = (id) => ((acc.find((x) => x.id === id) || {}).info || { bars: [] }).bars;
    eq(of('claude-code').map((b) => [b.label, 'level' in b ? b.level : null]), [['5-hour limit', 'high'], ['Weekly limit', 'normal'], ['Fable limit', 'full'], ['Odd', null]],
      'list: a bar keeps the level its source grades it at, for the levels the page draws');
    eq(of('codex'), [{ label: '5h', percent: 90, resetsAt: NOW + 3600e3, tooltip: '' }], 'list: a bar with no level is kept as before (Codex\'s)');
  }

  /* ── details ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const CA = require(path.join(root, 'chat', 'src', 'host', 'claude-account.js'));
    const { vscode } = fake.create();
    const listed = [{ id: 'claude', label: 'Claude Code', loginArgs: [], channels: () => [], program: () => Promise.resolve('') }];
    const details = { signIn: { method: 'claudeAi' }, account: { email: 'meter@example.invalid', subscriptionType: 'pro' },
      limits: [{ label: '5-hour limit', window: 'five_hour', percent: 86, resetsAt: NOW + 7200e3, level: 'high' }], at: NOW };
    const own = { accountInfo: () => ({ details }), refreshUsage: async () => ({ details }) };
    const ca = CA.createClaudeAccount({ vscode, engines: () => listed, engine: () => own, openUsage: async () => true });
    const r = await Promise.resolve(ca.detailsView({ sessionId: ID }));
    eq([!!r && !!r.view, r && r.view && r.view.usage && r.view.usage.kind], [true, 'limits'],
      'details: View details in the list gets the dialog\'s figures from the Claude Code engine itself, which the engines it lists for signing in do not carry');
    const wiring = fs.readFileSync(path.join(root, 'chat', 'index.js'), 'utf8');
    if (/createClaudeAccount\(\{ vscode, log, engines: \(\) => backend\.engines\(\), engine: \(\) => backend\.engine\('claude'\),/.test(wiring)) ok('details: the extension gives it the Claude Code engine itself');
    else bad('details: chat/index.js gives createClaudeAccount() engine: () => backend.engine(\'claude\')');
  }

  /* ── page ── */
  {
    const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.css'), 'utf8');
    const draw = (/function drawAccounts\(list\) \{[\s\S]*?\n  \}\n/.exec(page) || [''])[0];
    if (/account\.classList\.toggle\('sl-near', list\.some\(\(a\) => \(a\.info\.bars \|\| \[\]\)\.some\(nearLimit\)\)\);/.test(draw)
      && draw.indexOf("'sl-near'") < draw.indexOf('if (account._sig === sig) return;')) ok('page: the section is marked as holding a bar near its limit on every drawing, before it may skip the rest');
    else bad('page: drawAccounts() marks the section sl-near from the bars\' levels before its signature check');
    if (/const nearLimit = \(b\) => b\.level === 'high' \|\| b\.level === 'full';/.test(page) && /el\('div', !b\.level && b\.percent >= 80 \? 'sl-fill sl-high' : 'sl-fill'\)/.test(draw)
      && /if \(nearLimit\(b\)\) u\.dataset\.level = b\.level;/.test(draw) && /if \(info\.bars\.some\(nearLimit\)\) block\.classList\.add\('sl-acct-near'\);/.test(draw)) {
      ok('page: a graded bar carries its level and not the orange from 80%, and its block is marked');
    } else bad('page: drawAccounts() draws a graded bar by its level (data-level, sl-acct-near), and the orange from 80% only for one without a level');
    const rule = (sel) => { const i = css.indexOf(`${sel} {`); return i < 0 ? '' : css.slice(i, css.indexOf('}', i) + 1); };
    eq([/display: flex;/.test(rule('.sl-section.sl-near:not(.sl-open) > .sl-accounts')),
      /display: none;/.test(rule('.sl-section.sl-near:not(.sl-open) .sl-acct:not(.sl-acct-near)')),
      /display: none;/.test(rule('.sl-section.sl-near:not(.sl-open) .sl-acct-near > :not(.sl-acct-head):not(.sl-bar[data-level])'))],
    [true, true, true], 'page: folded, the section shows its bars near their limit and the head of their agent, and nothing else');
    eq([/--sl-meter-bar: #e5a54b;/.test(rule('.sl-bar[data-level="high"]')), /--sl-meter-bar: oklch\(from var\(--sl-meter-error\)/.test(rule('.sl-bar[data-level="full"]')),
      /background: var\(--sl-meter-bar\);/.test(rule('.sl-bar[data-level] .sl-fill')), /font-weight: 600;/.test(rule('.sl-bar[data-level] .sl-kv-v'))],
    [true, true, true, true], 'page: a bar near its limit is in a Claude Code page\'s warning colour, one at its limit in its error colour, the share in bold');
  }

  /* ── dialog ── */
  {
    const X = require(path.join(root, 'chat', 'media', 'claude-extras.js'));
    const iso = (hours) => new Date(NOW + hours * 3600e3).toISOString();
    const rl = { five_hour: { utilization: 86.5, resets_at: iso(2) }, seven_day: { utilization: 100, resets_at: iso(72) }, seven_day_sonnet: { utilization: 3, resets_at: null },
      model_scoped: [{ display_name: 'Opus', utilization: 12, resets_at: iso(50) }],
      limits: [{ kind: 'team_weekly', percent: 40, resets_at: iso(30), scope: { surface: { display_name: ' Claude\u200b Code ' } } },
        { kind: 'org_monthly', percent: 5, resets_at: null, scope: { surface: { display_name: 'Other' } } }],
      meter: { warning: 80 } };
    const listed = typeof A.limitsOf === 'function' ? A.limitsOf(rl, 'max') : [];
    eq(listed, [
      { label: '5-hour limit', window: 'five_hour', percent: 86.5, resetsAt: NOW + 2 * 3600e3, level: 'high' },
      { label: 'Weekly limit', window: 'seven_day', percent: 100, resetsAt: NOW + 72 * 3600e3, level: 'full' },
      { label: 'Weekly Sonnet limit', window: 'seven_day_sonnet', percent: 3, resetsAt: 0, level: 'normal' },
      { label: 'Opus limit', window: 'model_scoped', percent: 12, resetsAt: NOW + 50 * 3600e3, level: 'normal' },
      { label: 'Claude Code', window: 'limits', percent: 40, resetsAt: NOW + 30 * 3600e3, level: 'normal' },
    ], 'dialog: the windows by the names of the panel\'s new look, a model\'s as "<model> limit", then a team\'s own limit by its surface\'s name, each with its key and graded against the program\'s warning share');
    eq(A.limitsOf({ five_hour: { utilization: 99.5, resets_at: iso(1) }, seven_day: { utilization: 100, resets_at: iso(9) } }, 'pro').map((l) => l.level), ['normal', 'full'],
      'dialog: with no warning share from the program, only a window at its limit is graded so');
    eq(['pro', undefined, null, 'team', 'max'].map((p) => A.limitsOf({ seven_day_sonnet: { utilization: 3, resets_at: null } }, p).length), [0, 0, 1, 1, 1],
      'dialog: the weekly Sonnet window is listed for a Max or Team plan and for an answer that names no plan, as the panel lists it');
    const names = typeof A.meterBars === 'function' ? A.meterBars({ five_hour: { utilization: 0.1, resetsAt: sec(2) }, seven_day: { utilization: 0.1, resetsAt: sec(9) } }, NOW).map((b) => b.label) : [];
    eq([listed.slice(0, 2).map((l) => l.label), A.LIMIT_NAMES && A.LIMIT_NAMES.seven_day_overage_included], [names, 'Fable limit'], 'dialog: the dialog and the meter name the windows from one table');
    const acct = fs.readFileSync(path.join(root, 'src', 'engines', 'claude', 'account.js'), 'utf8');
    const extras = fs.readFileSync(path.join(root, 'chat', 'media', 'claude-extras.js'), 'utf8');
    eq([acct.split("'5-hour limit'").length - 1, acct.split("'Weekly limit'").length - 1, /Session \(5hr\)|Weekly \(7 day\)/.test(acct + extras)], [1, 1, false],
      'dialog: account.js names each window once, and neither it nor the page keeps the older look\'s names');

    const merged = notes.withWindows({ five_hour: { utilization: 10, resets_at: iso(2) } }, notes.windowsOf({ five_hour: { utilization: 0.86, resetsAt: sec(2) }, meter: { warning: 80 } }));
    eq([merged && merged.meter, notes.withWindows(merged, notes.windowsOf({ meter: { warning: 80 } })) === merged], [{ warning: 80 }, true],
      'dialog: an event\'s warning share goes along with its windows, and the same share again changes nothing');
    const a = A.createAccount({ channels: () => [{ name: 'Work', program: '', args: [], env: {} }], env: {}, home: tmp('dialog-home'), managed: '', transcriptOf: () => '', now: () => NOW });
    const c = fakeConv({ channel: 'Work' });
    c.info = claudeAi();
    a.track(c);
    c.emit({ type: 'options', options: [] });
    c.emit({ type: 'rateLimit', info: { status: 'allowed_warning' }, windows: notes.windowsOf({ five_hour: { utilization: 0.86, resetsAt: sec(2) }, meter: { warning: 80 } }), at: NOW });
    const shown = a.accountInfo(ID);
    eq(shown && shown.details && shown.details.limits, [{ label: '5-hour limit', window: 'five_hour', percent: 86, resetsAt: sec(2) * 1000, level: 'high' }],
      'dialog: a rate_limit_event\'s window shows in the dialog under its name, past the program\'s warning share');

    if (typeof X.timeLeft !== 'function') bad('dialog: claude-extras.js gives timeLeft()');
    else {
      const m = 60000;
      eq([130 * m, 45 * m, 3 * 1440 * m, (1440 + 60) * m, (1440 + 5) * m, 59 * 1000, -m].map((d) => X.timeLeft(NOW + 30000 + d, NOW + 30000)).concat([X.timeLeft(0, NOW)]),
        ['2h 10m', '45m', '3d', '1d 1h', '1d', '', '', ''], 'dialog: how long until a window resets, in the two largest of days, hours and minutes, those at 0 left out');
    }
    const bars = X.usageView({ signIn: { method: 'claudeAi' }, account: {}, limits: listed }, NOW).usage.bars || [];
    eq(bars.map((b) => [b.label, /^at /.test(b.reset) ? 'time' : / at /.test(b.reset) ? 'day' : b.reset, b.left, b.level]), [
      ['5-hour limit', 'time', '2h', 'high'], ['Weekly limit', 'day', '3d', 'full'], ['Weekly Sonnet limit', '', '', ''], ['Opus limit', 'day', '2d 2h', ''], ['Claude Code', 'day', '1d 6h', ''],
    ], 'dialog: the page says when each window resets, the day for all but the 5-hour one by its key, and how long until then, and keeps a bar\'s level near or at its limit');

    const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.css'), 'utf8');
    const open = (/function openUsageDialog\(view\) \{[\s\S]*?\n  \}\n/.exec(page) || [''])[0];
    eq([/if \(b\.level === 'high' \|\| b\.level === 'full'\) bar\.dataset\.level = b\.level;/.test(open),
      /reset\.append\(document\.createTextNode\(`Resets \$\{b\.reset\}`\)\);\s*if \(b\.left\) reset\.append\(el\('span', 'sl-usage-left', ` in \$\{b\.left\}`\)\);/.test(open)],
    [true, true], 'dialog: drawn over the list, a bar carries its level, and the time left follows when it resets');
    const rule = (sel) => { const i = css.indexOf(`${sel} {`); return i < 0 ? '' : css.slice(i, css.indexOf('}', i) + 1); };
    eq([/font-weight: 600; color: var\(--sl-meter-ink\);/.test(rule('.sl-usage-bar[data-level] .sl-usage-value')), /background: var\(--sl-meter-bar\);/.test(rule('.sl-usage-bar[data-level] .sl-usage-fill')),
      css.includes('.sl-usage-bar[data-level="high"], .sl-bar[data-level="high"] {'), css.includes('.sl-usage-bar[data-level="full"], .sl-bar[data-level="full"] {'),
      /display: flex; flex-wrap: wrap; column-gap: 1em;/.test(rule('.sl-usage-reset')), /content: "\\00B7" \/ ""; position: absolute; right: 100%;/.test(rule('.sl-usage-left::before'))],
    [true, true, true, true, true, true], 'dialog: drawn over the list, a graded bar takes the meter\'s colours, and a dot a screen reader skips stands before the time left');
  }
};
