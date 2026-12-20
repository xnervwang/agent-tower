// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's copy of the usage meter in Claude Code's session list: the Claude Code block of Account & usage has a
 * bar for each of the plan's 5-hour, weekly and Fable windows, like the bars at the foot of Claude Code 2.1.352's list,
 * graded against the program's warning share, and a bar near or at its limit shows while the section is folded.
 *   windows   the windows held for the editor (program-notes.js heldWindows()), merged as Claude Code's panel merges
 *             each rate_limit_event's, and those of a get_usage answer (windowsOfUsage())
 *   bars      the meter's bars (account.js meterBars()): names, whole percents, reset times and levels
 *   account   the engine's accountInfo() gives them for the channel shown, from any of its conversations, whether or
 *             not one is in front; it gives none for a cloud provider, and none after a sign-in or sign-out
 *   list      the session list keeps a bar's level only when the page draws that level, and leaves a bar without one
 *             as it was
 *   details   View details there opens the Account and usage dialog over the list, with the figures of the Claude Code
 *             engine itself
 *   page      the page colours a graded bar by its level, not at 80%, and shows the bars near their limit while the
 *             section is folded, alone
 *   dialog    the Account and usage dialog lists the plan's windows as Claude Code 2.1.352's new look names them, from
 *             the same table as the meter (account.js LIMIT_NAMES, limitsOf()), graded by the program's warning share,
 *             which a rate_limit_event's windows carry along (program-notes.js withWindows()); the chat page says when
 *             each resets, with the day for all but the 5-hour window, and how long until then (claude-extras.js
 *             usageView(), timeLeft()); drawn over the list, a bar carries its level and the time left too
 *   credits   under the bars the dialog lists the usage credits row of get_usage's `extra_usage` as that new look
 *             writes it, for the plans that get it (account.js creditsOf()): a bar of the share
 *             spent with "$12.34 / $50.00 spent", "Unlimited" or what was spent, and the words that no more can be
 *             spent after a warning sign, on the chat page and over the list alike
 *   waiting   opened over the list, the dialog shows at once the meter's 5-hour and weekly windows with Loading usage
 *             data… at its foot, as the panel's dialog draws its known windows while get_usage is awaited (account.js
 *             knownLimitsOf(), claude-extras.js waitingUsageView()), and the figures then fill the dialog in place:
 *             the view command called with `waiting`, the list's accountWaiting(), the view's two messages and the
 *             page's usageDialog()
 *   spacing   drawn over the list, the dialog's bars are 16px apart, as in the panel's dialog
 *   opening   on the chat page, while get_usage is awaited, the dialog shows the account the engine already knows and
 *             Loading usage data… after a turning ring, as Claude Code 2.1.352's chat panel draws its Account section
 *             from the sign-in it holds: the host's 'claudeDialog' answer with state 'loading' before its program
 *             answers (chat/src/host/claude-extras.js). Learn Claude Code's gate waits for the same answer, as the
 *             panel shows its checklist once it knows the sign-in (test/parts/96oi-claude-loading-rings.js)
 * The windows are shaped like those of Claude Code 2.1.352's rate_limit_event and get_usage, with made-up times and
 * amounts.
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
      eq(Object.keys(h).sort(), ['five_hour', 'meter', 'seven_day'], 'windows: a window that an event leaves out is kept');
      const same = heldWindows(h, windowsOf({ five_hour: { utilization: 0.5 } }));
      eq(same, h, 'windows: a window given without a reset time does not replace one that has one');
      eq(heldWindows(h, { meter: { warning: 80 } }), h, 'windows: the same warning share again changes nothing');
      h = heldWindows(h, windowsOf({ five_hour: null }));
      eq(Object.keys(h).sort(), ['meter', 'seven_day'], 'windows: a window that an event reports gone is dropped');
      eq(heldWindows(h, windowsOf({ seven_day: null })), null, 'windows: when no window is left, none are held, and neither is the warning share');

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
      'windows: a plan\'s one model window is the Fable limit, an empty list says it is gone, and two windows or no answer give nothing');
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
      ], 'bars: the three windows under the meter\'s names and in its order, rounded down to whole percents, graded against the program\'s warning share');
      eq(A.meterBars({ five_hour: { utilization: 0.995, resetsAt: sec(1) } }, NOW).map((b) => [b.percent, b.level]), [[99, 'normal']],
        'bars: with no warning share from the program, only a window at its limit is graded');
      eq(A.meterBars({ five_hour: { utilization: 1, resetsAt: sec(-1) }, seven_day: { utilization: 0.4 } }, NOW),
        [{ label: '5-hour limit', percent: 0, resetsAt: 0, level: 'normal' }, { label: 'Weekly limit', percent: 40, resetsAt: 0, level: 'normal' }],
        'bars: a window already reset is at 0% with no reset time, as the meter shows it, and a window with no reset time gets none');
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
    eq(a.accountInfo(ID).bars, [], 'account: no bars until the program reports a window');
    const ev = (w) => ({ type: 'rateLimit', info: { status: 'allowed' }, windows: notes.windowsOf(w), at: NOW });
    const before = fired;
    c.emit(ev({ five_hour: { utilization: 0.3, resetsAt: sec(2) }, seven_day: { utilization: 0.12, resetsAt: sec(72) }, meter: { warning: 80 } }));
    eq(a.accountInfo(ID).bars, [{ label: '5-hour limit', percent: 30, resetsAt: sec(2) * 1000, level: 'normal' }, { label: 'Weekly limit', percent: 12, resetsAt: sec(72) * 1000, level: 'normal' }],
      'account: a rate_limit_event\'s windows are the Claude Code block\'s bars');
    if (fired > before) ok('account: a rate_limit_event\'s windows fire a change, so that the block is drawn again'); else bad('account: a rate_limit_event\'s windows fire a change');
    eq(a.accountInfo(ID).rows.map((r) => r.value), ['No figures yet'], 'account: the bars come before the conversation has figures');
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
    eq([a.accountInfo(ID).bars, a.accountInfo(other.id).bars], [[], []], 'account: a sign-in or sign-out in any VS Code window empties the meter');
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
      'list: a bar keeps the level its source gives it, if the page draws that level');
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
      'details: View details in the list gets the dialog\'s figures from the Claude Code engine itself, not from the sign-in engines the list shows');
    const wiring = fs.readFileSync(path.join(root, 'chat', 'index.js'), 'utf8');
    if (/createClaudeAccount\(\{ vscode, log, engines: \(\) => backend\.engines\(\), engine: \(\) => backend\.engine\('claude'\),/.test(wiring)) ok('details: the extension gives createClaudeAccount() the Claude Code engine itself');
    else bad('details: chat/index.js gives createClaudeAccount() engine: () => backend.engine(\'claude\')');
  }

  /* ── page ── */
  {
    const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.css'), 'utf8');
    const draw = (/function drawAccounts\(list\) \{[\s\S]*?\n  \}\n/.exec(page) || [''])[0];
    if (/account\.classList\.toggle\('sl-near', list\.some\(\(a\) => \(a\.info\.bars \|\| \[\]\)\.some\(nearLimit\)\)\);/.test(draw)
      && draw.indexOf("'sl-near'") < draw.indexOf('if (account._sig === sig) return;')) ok('page: every drawing marks the section as holding a bar near its limit before it can skip the rest');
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
    ], 'dialog: the windows by the names of the panel\'s new look, a model\'s as "<model> limit", then a team\'s own limit by its surface\'s name, each with its window key and graded against the program\'s warning share');
    eq(A.limitsOf({ five_hour: { utilization: 99.5, resets_at: iso(1) }, seven_day: { utilization: 100, resets_at: iso(9) } }, 'pro').map((l) => l.level), ['normal', 'full'],
      'dialog: with no warning share from the program, only a window at its limit is graded');
    eq(['pro', undefined, null, 'team', 'max'].map((p) => A.limitsOf({ seven_day_sonnet: { utilization: 3, resets_at: null } }, p).length), [0, 0, 1, 1, 1],
      'dialog: the weekly Sonnet window is listed for a Max or Team plan and for an answer that names no plan, as in the panel');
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
        ['2h 10m', '45m', '3d', '1d 1h', '1d', '', '', ''], 'dialog: how long until a window resets, in its two largest units of days, hours and minutes that are not 0');
    }
    const bars = X.usageView({ signIn: { method: 'claudeAi' }, account: {}, limits: listed }, NOW).usage.bars || [];
    eq(bars.map((b) => [b.label, /^at /.test(b.reset) ? 'time' : / at /.test(b.reset) ? 'day' : b.reset, b.left, b.level]), [
      ['5-hour limit', 'time', '2h', 'high'], ['Weekly limit', 'day', '3d', 'full'], ['Weekly Sonnet limit', '', '', ''], ['Opus limit', 'day', '2d 2h', ''], ['Claude Code', 'day', '1d 6h', ''],
    ], 'dialog: the page says when each window resets, with the day for every window but the 5-hour one (told apart by its window key), and how long until then, and keeps a bar\'s level near or at its limit');

    const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.css'), 'utf8');
    const open = (/function usageBar\(label, percent, level, cls = 'sl-usage-bar'\) \{[\s\S]*?\n  \}\n/.exec(page) || [''])[0];
    const fill = (/function fillUsage\(view\) \{[\s\S]*?\n  \}\n/.exec(page) || [''])[0];
    eq([/if \(level === 'high' \|\| level === 'full'\) bar\.dataset\.level = level;/.test(open) && /const bar = usageBar\(b\.label, b\.percent, b\.level\);/.test(fill),
      /reset\.append\(document\.createTextNode\(`Resets \$\{b\.reset\}`\)\);\s*if \(b\.left\) reset\.append\(el\('span', 'sl-usage-left', ` in \$\{b\.left\}`\)\);/.test(fill)],
    [true, true], 'dialog: drawn over the list, a bar carries its level, and the time left follows when it resets');
    const rule = (sel) => { const i = css.indexOf(`${sel} {`); return i < 0 ? '' : css.slice(i, css.indexOf('}', i) + 1); };
    eq([/font-weight: 600; color: var\(--sl-meter-ink\);/.test(rule('.sl-usage-bar[data-level] .sl-usage-value')), /background: var\(--sl-meter-bar\);/.test(rule('.sl-usage-bar[data-level] .sl-usage-fill')),
      css.includes('.sl-usage-bar[data-level="high"], .sl-bar[data-level="high"] {'), css.includes('.sl-usage-bar[data-level="full"], .sl-bar[data-level="full"] {'),
      /display: flex; flex-wrap: wrap; column-gap: 1em;/.test(rule('.sl-usage-reset')), /content: "\\00B7" \/ ""; position: absolute; right: 100%;/.test(rule('.sl-usage-left::before'))],
    [true, true, true, true, true, true], 'dialog: drawn over the list, a graded bar takes the meter\'s colours, and the time left comes after a dot that screen readers skip');
  }

  /* ── credits ── */
  {
    const X = require(path.join(root, 'chat', 'media', 'claude-extras.js'));
    if (typeof A.creditsOf !== 'function') bad('credits: account.js gives creditsOf()');
    else {
      const row = (o) => ({ label: 'Usage credits', ...('percent' in o ? { percent: o.percent } : {}), value: o.value || '', notes: o.notes || [], level: o.level || 'normal' });
      const of = (extra, plan, meter) => A.creditsOf({ extra_usage: extra, ...(meter ? { meter } : {}) }, plan);
      const cap = { is_enabled: true, monthly_limit: 5000, used_credits: 1234, currency: 'USD', utilization: null };
      eq([of(cap, 'pro'), of({ ...cap, used_credits: 5000, monthly_limit: 10000 }, 'max'), of({ ...cap, utilization: 85 }, 'team', { warning: 80 })], [
        row({ percent: 24.68, notes: [{ text: '$12.34 / $50.00 spent', stop: false }] }),
        row({ percent: 50, notes: [{ text: '$50 / $100 spent', stop: false }] }),
        row({ percent: 85, notes: [{ text: '$12.34 / $50.00 spent', stop: false }], level: 'high' }),
      ], 'credits: with a monthly limit, a bar of the share spent (the answer\'s own share where it gives one), graded as the plan\'s windows are, and "$12.34 / $50.00 spent", whole amounts without their cents');
      eq([of({ ...cap, monthly_limit: null }, 'pro'), of({ ...cap, monthly_limit: null, used_credits: 1250, currency: 'eur' }, 'team'),
        of({ ...cap, monthly_limit: null, used_credits: 100, shows_credits: true }, 'enterprise'), of({ ...cap, used_credits: 1250, shows_credits: true }, 'enterprise').notes[0].text],
      [row({ value: 'Unlimited' }), row({ value: '\u20ac12.50 spent' }), row({ value: '1 credit spent' }), '12.5 / 50 credits spent'],
      'credits: with no monthly limit, "Unlimited" on a Pro or Max plan and what was spent on a Team or Enterprise one, in credits when the answer counts in credits');
      eq([of({ ...cap, currency: 'JPY' }, 'max').notes[0].text, of({ ...cap, currency: 'chf' }, 'max').notes[0].text, of({ ...cap, currency: 'US$' }, 'max'), of({ ...cap, used_credits: '12' }, 'max')],
        ['\u00a51,234 / \u00a55,000 spent', 'CHF 12.34 / CHF 50.00 spent', null, null], 'credits: a currency in whole units, one with no symbol of its own shown by its code, and no row for an odd currency or amount');
      const hit = of({ is_enabled: false, spend_limit_reached: true, monthly_limit: 5000, used_credits: 5000 }, 'pro', { warning: 80 });
      eq([hit, of({ is_enabled: false, spend_limit_reached: true, monthly_limit: null }, 'max'), of({ is_enabled: false, disabled_reason: 'out_of_credits' }, 'pro'),
        of({ is_enabled: false, disabled_reason: 'org_spend_cap_reached', monthly_limit: 0 }, 'max')], [
        row({ percent: 100, notes: [{ text: '$50 / $50 spent', stop: false }, { text: 'You\u2019ve hit your monthly spend limit', stop: true }], level: 'full' }),
        row({ notes: [{ text: 'You\u2019ve hit your monthly spend limit', stop: true }] }),
        row({ notes: [{ text: 'You\u2019re out of usage credits', stop: true }] }),
        row({ notes: [{ text: 'You\u2019ve hit your monthly spend limit', stop: true }] }),
      ], 'credits: on a Pro or Max plan, the monthly spend limit hit, or no credits left, said after the bar or alone, as the note that no more can be spent');
      eq([of({ is_enabled: false, disabled_reason: 'out_of_credits' }, 'team'), of(cap, 'free'), of(cap, null), of(cap, undefined), A.creditsOf({}, 'pro'), A.creditsOf(null, 'pro')],
        [null, null, null, null, null, null], 'credits: no credits row on a Team plan with credits turned off, on a plan the panel shows none for, or when the answer has none');

      const report = (available) => ({ session: { total_cost_usd: 0, total_api_duration_ms: 0, total_duration_ms: 1000, total_lines_added: 0, total_lines_removed: 0, model_usage: {} },
        subscription_type: 'pro', rate_limits_available: available, rate_limits: { extra_usage: cap }, at: NOW });
      const login = { method: 'claudeAi', value: 'claude.ai' };
      eq([A.detailsOf({ sessionId: ID, login, report: report(true) }).credits, A.detailsOf({ sessionId: ID, login, report: report(false) }).credits, A.detailsOf({ sessionId: ID, login }).credits],
        [row({ percent: 24.68, notes: [{ text: '$12.34 / $50.00 spent', stop: false }] }), null, null], 'credits: the dialog\'s details carry the row of a get_usage answer that reads the plan\'s limits');

      const v = X.usageView({ signIn: { method: 'claudeAi' }, account: {}, limits: [], credits: of(cap, 'pro'), at: NOW }, NOW).usage;
      eq([v.kind, v.bars, v.credits], ['limits', [], { label: 'Usage credits', percent: 24.68, value: '', notes: [{ text: '$12.34 / $50.00 spent', stop: false }], level: '' }],
        'credits: the page shows the row under the bars, alone where the answer gives no window');
      const odd = X.usageView({ signIn: { method: 'claudeAi' }, limits: [], credits: { label: 'Usage credits', value: 'Unlimited', notes: [{ text: 5 }, null], level: 'full' } }, NOW).usage.credits;
      eq(odd, { label: 'Usage credits', percent: null, value: 'Unlimited', notes: [], level: '' }, 'credits: a row without a bar has no level, and notes without words are left out');
    }

    const extras = fs.readFileSync(path.join(root, 'chat', 'media', 'claude-extras.js'), 'utf8');
    const look = fs.readFileSync(path.join(root, 'chat', 'media', 'claude-look.css'), 'utf8');
    const row = (/function creditsRow\(c\) \{[\s\S]*?\n    \}\n/.exec(extras) || [''])[0];
    eq([/if \(v\.usage\.credits\) use\.append\(creditsRow\(v\.usage\.credits\)\);/.test(extras), /el\('div', 'cl-usage-bar cl-usage-credits'\)/.test(row),
      /c\.percent === null \? c\.value : `\$\{Math\.floor\(c\.percent\)\}%`/.test(row), /if \(c\.percent !== null\) \{/.test(row),
      /n\.stop \? 'cl-usage-reset cl-usage-stop' : 'cl-usage-reset'/.test(row)], [true, true, true, true, true],
    'credits: the chat page\'s dialog draws the row under the bars, its share or its text beside its name, a bar only when it has a share, and its notes, with those that stop spending marked');
    const rule = (sel) => { const i = look.indexOf(`${sel} {`); return i < 0 ? '' : look.slice(i, look.indexOf('}', i) + 1); };
    const stop = rule('body:not([data-agent="Codex"]) .cl-usage-box .cl-usage-stop'), sign = rule('body:not([data-agent="Codex"]) .cl-usage-box .cl-usage-stop::before');
    eq([/color: var\(--at-ink-strong\);/.test(stop), /font-weight: 500;/.test(stop), /column-gap: 6px;/.test(stop), /flex-wrap: nowrap;/.test(stop),
      /background: var\(--cc-warning-mark\);/.test(sign), /mask: var\(--cc-sign-warning\) center \/ contain no-repeat;/.test(sign)], [true, true, true, true, true, true],
    'credits: the note that no more can be spent is in the strong text colour and one weight heavier, after the panel\'s warning sign in the warning colour, on one line beside it');

    const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.css'), 'utf8');
    const fill = (/function fillUsage\(view\) \{[\s\S]*?\n  \}\n/.exec(page) || [''])[0];
    const listRow = (/function creditsRow\(c\) \{[\s\S]*?\n  \}\n/.exec(page) || [''])[0];
    eq([/bars\.append\(creditsRow\(u\.credits\)\);/.test(fill), /n\.stop \? 'sl-usage-note sl-usage-stop' : 'sl-usage-note'/.test(listRow),
      /usageBar\(c\.label, c\.percent, c\.level, 'sl-usage-bar sl-usage-credits'\)/.test(listRow), /\.sl-usage-stop::before \{[^}]*mask: url\("data:image\/svg\+xml/.test(css)],
    [true, true, true, true], 'credits: drawn over the list, the dialog has the same row, with that note after the same warning sign');
  }

  /* ── waiting ── */
  {
    const X = require(path.join(root, 'chat', 'media', 'claude-extras.js'));
    if (typeof A.knownLimitsOf !== 'function' || typeof X.waitingUsageView !== 'function') bad('waiting: account.js gives knownLimitsOf() and claude-extras.js waitingUsageView()');
    else {
      const held = { five_hour: { utilization: 0.863, resetsAt: sec(2) }, seven_day: { utilization: 0.12 }, seven_day_overage_included: { utilization: 1, resetsAt: sec(50) }, meter: { warning: 80 } };
      eq(A.knownLimitsOf(held, NOW), [
        { label: '5-hour limit', window: 'five_hour', percent: 86.3, resetsAt: sec(2) * 1000, level: 'high' },
        { label: 'Weekly limit', window: 'seven_day', percent: 12, resetsAt: 0, level: 'normal' },
      ], 'waiting: the meter\'s 5-hour and weekly windows, not its Fable one, to two decimal places, graded against the program\'s warning share');
      eq([A.knownLimitsOf({ five_hour: { utilization: 1, resetsAt: sec(-1) } }, NOW), A.knownLimitsOf({ seven_day: { utilization: 0.5, resetsAt: sec(5) } }, NOW), A.knownLimitsOf(null, NOW)],
        [[{ label: '5-hour limit', window: 'five_hour', percent: 0, resetsAt: 0, level: 'normal' }], [], []],
        'waiting: a window already reset at 0% with no reset time, and no windows at all without a 5-hour window');

      const a = A.createAccount({ channels: () => [{ name: 'Work', program: '', args: [], env: {} }], env: {}, home: tmp('waiting-home'), managed: '', transcriptOf: () => '', now: () => NOW });
      const c = fakeConv({ channel: 'Work' });
      c.info = claudeAi();
      a.track(c);
      c.emit({ type: 'options', options: [] });
      c.emit({ type: 'rateLimit', info: { status: 'allowed' }, windows: notes.windowsOf({ five_hour: { utilization: 0.3, resetsAt: sec(2) }, seven_day: { utilization: 0.12, resetsAt: sec(72) },
        seven_day_overage_included: { utilization: 0.5, resetsAt: sec(50) } }), at: NOW });
      eq(a.accountInfo(ID).details.known.map((l) => [l.label, l.percent]), [['5-hour limit', 30], ['Weekly limit', 12]],
        'waiting: the dialog\'s details carry the meter\'s windows, to show while the program\'s answer is awaited');
      const b = fakeConv({ id: ID2, channel: 'Work' });
      b.info = { account: { apiProvider: 'bedrock' }, pid: 0, models: [] };
      a.track(b);
      b.emit({ type: 'options', options: [] });
      eq(a.accountInfo(ID2).details.known, [], 'waiting: none with a cloud provider\'s sign-in, as the panel has none');

      const d = { signIn: { method: 'claudeAi' }, account: { email: 'meter@example.invalid' }, limits: [], credits: null, known: A.knownLimitsOf(held, NOW), at: NOW };
      const w = X.waitingUsageView(d, NOW);
      eq([w.usage.kind, w.usage.bars.map((x) => [x.label, x.percent, x.left, x.level]), w.loading, w.manage],
        ['limits', [['5-hour limit', 86.3, '2h', 'high'], ['Weekly limit', 12, '', '']], 'Loading usage data\u2026', true],
        'waiting: the page shows those windows as bars, with Loading usage data… at its foot, and Manage usage on claude.ai');
      const none = X.waitingUsageView({ ...d, known: [], figures: { costUsd: 1, apiMs: 1, wallMs: 1, added: 0, removed: 0 }, signIn: { method: 'apiKey' } }, NOW);
      eq([none.usage, 'loading' in none], [{ kind: 'loading', text: 'Loading usage data\u2026' }, false], 'waiting: without them, Loading usage data… alone, in place of the figures it waits for');
    }

    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const CA = require(path.join(root, 'chat', 'src', 'host', 'claude-account.js'));
    {
      const { vscode } = fake.create();
      const details = { signIn: { method: 'claudeAi' }, account: {}, limits: [{ label: '5-hour limit', window: 'five_hour', percent: 40, resetsAt: NOW + 7200e3, level: 'normal' }],
        known: [{ label: '5-hour limit', window: 'five_hour', percent: 30, resetsAt: NOW + 7200e3, level: 'normal' }], at: NOW };
      let refreshed = 0;
      const own = { accountInfo: () => ({ details }), refreshUsage: async () => { refreshed++; return { details }; } };
      const ca = CA.createClaudeAccount({ vscode, engines: () => [], engine: () => own, openUsage: async () => true });
      const r = ca.detailsView({ sessionId: ID, waiting: true }, NOW);
      eq([!!r && typeof r.then, r && r.view && r.view.usage.bars.map((x) => x.percent), r && r.view && r.view.loading, refreshed], ['undefined', [30], 'Loading usage data\u2026', 0],
        'waiting: asked with `waiting`, the view command returns the waiting dialog at once, without asking the program');
    }

    const H = require(path.join(root, 'src', 'session-list-host.js'));
    const DETAILS = 'agentTower.chat.openClaudeAccountUsage', VIEW = 'agentTower.chat.claudeAccountUsageView';
    {
      const { vscode } = fake.create();
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('waiting-ws')) }];
      const entries = [];
      const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
      const context = { workspaceState: fake.memento(), globalState: fake.memento(), extensionUri: vscode.Uri.file('/ext') };
      const part = (id, links) => ({ protocol: 1, id, label: id, features: ['sessions', 'accountInfo'], onDidChangeSessions: new fake.EventEmitter().event, onDidChangeAccountInfo: new fake.EventEmitter().event,
        listSessions: async () => ({ sessions: [], cursor: null }), sessionActions: { open: ['tab'], create: ['tab'], rename: false, delete: false, own: [] },
        accountInfo: () => ({ rows: [{ label: 'Plan', value: 'Pro' }], links }) });
      entries.push({ id: 'claude-code', source: part('claude-code', [{ label: 'View details', command: DETAILS, arguments: [{ sessionId: 's1' }] }]) });
      entries.push({ id: 'codex', source: part('codex', [{ label: 'Log out', command: 'agentTower.codex.logOut', arguments: [] }]) });
      const asked = [];
      vscode.commands.registerCommand(VIEW, (x) => { asked.push(x); return { view: { waited: x.waiting === true } }; });
      const s = H.startSessionList({ vscode, context, registry, say: () => {}, trusted: () => true, shared: (n) => path.join(tmp('waiting-shared'), n),
        planOf: () => ({ plan: null }), openElsewhere: async () => 'nowhere' }, { tickMs: 3600e3 });
      await s.list.refresh();
      if (typeof s.list.accountWaiting !== 'function') bad('waiting: the session list gives accountWaiting()');
      else {
        eq([await s.list.accountWaiting('claude-code', 0), await s.list.accountWaiting('codex', 0), asked], [{ usageDialog: { waited: true } }, undefined, [{ sessionId: 's1', waiting: true }]],
          'waiting: View details asks the view command for the waiting dialog, and no other link does');
      }
    }
    {
      const V = require(path.join(root, 'src', 'session-list-view.js'));
      const { vscode } = fake.create();
      const run = async (final) => {
        const sent = [];
        let hear = null;
        const list = { model: () => ({ sections: [], counts: {}, sources: [] }), counts: () => ({}), onDidChange: new fake.EventEmitter().event, schedule: () => {},
          accountWaiting: async (id) => (id === 'claude-code' ? { usageDialog: 'waiting' } : undefined), accountLink: async (id) => (id === 'claude-code' ? final : undefined) };
        const v = new V.SessionListView(vscode, { list, extensionUri: vscode.Uri.file('/ext') });
        v.resolveWebviewView({ visible: true, webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.path}`,
          postMessage: async (m) => { sent.push(m); return true; }, onDidReceiveMessage: (fn) => { hear = fn; return { dispose() {} }; } },
        onDidChangeVisibility: new fake.EventEmitter().event, onDidDispose: new fake.EventEmitter().event });
        sent.length = 0;
        await hear({ kind: 'accountLink', sourceId: 'claude-code', i: 0 });
        await hear({ kind: 'accountLink', sourceId: 'codex', i: 0 });
        return sent.filter((m) => m.type === 'usageDialog');
      };
      eq([await run({ usageDialog: 'figures' }), await run(undefined)], [
        [{ type: 'usageDialog', view: 'waiting', seq: 1, waiting: true }, { type: 'usageDialog', view: 'figures', seq: 1 }],
        [{ type: 'usageDialog', view: 'waiting', seq: 1, waiting: true }, { type: 'usageDialog', seq: 1, close: true }],
      ], 'waiting: the page is told to open the waiting dialog at once, then to fill in the figures or, if none come, to close it; another link gets nothing');
    }
    {
      const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
      const fn = (/function usageDialog\(msg\) \{[\s\S]*?\n  \}\n/.exec(page) || [''])[0];
      if (!fn || !/if \(msg\.type === 'usageDialog'\) usageDialog\(msg\);/.test(page)) bad('waiting: the page hands each usageDialog message to usageDialog()');
      else {
        const make = new Function('log', `let usageSeq = 0, usageBox = null;
          const closeUsage = () => { if (usageBox) log.push('close'); usageBox = null; };
          const fillUsage = (v) => log.push('fill ' + v);
          const openUsageDialog = (v) => { log.push('open ' + v); usageBox = {}; };
          ${fn}
          return { usageDialog, shut: closeUsage };`);
        const log = [];
        const p = make(log);
        p.usageDialog({ seq: 1, view: 'w1', waiting: true });
        p.usageDialog({ seq: 1, view: 'f1' });
        p.shut();
        p.usageDialog({ seq: 2, view: 'w2', waiting: true });
        p.shut();
        p.usageDialog({ seq: 2, view: 'f2' });
        p.usageDialog({ seq: 3, view: 'w3', waiting: true });
        p.usageDialog({ seq: 2, view: 'late' });
        p.usageDialog({ seq: 3, close: true });
        p.usageDialog({ seq: 4, view: 'f4' });
        eq(log, ['open w1', 'fill f1', 'close', 'open w2', 'close', 'open w3', 'close', 'open f4'],
          'waiting: the figures fill the dialog opened to wait for them, and are dropped once it was closed or another View details came; an answer with no figures closes it');
      }
      const fill = (/function fillUsage\(view\) \{[\s\S]*?\n  \}\n/.exec(page) || [''])[0];
      const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.css'), 'utf8');
      eq([/else if \(u\.kind === 'loading' && u\.text\) parts\.push\(el\('p', 'sl-usage-note sl-usage-loading', String\(u\.text\)\)\);/.test(fill),
        /if \(typeof view\.loading === 'string' && view\.loading\) parts\.push\(el\('p', 'sl-usage-note sl-usage-loading sl-usage-foot', view\.loading\)\);/.test(fill),
        fill.indexOf('sl-usage-foot') > fill.indexOf('Manage usage on claude.ai'), /content\.replaceChildren\(\.\.\.parts\);/.test(fill),
        /\.sl-usage-foot \{ animation: sl-usage-late 0s 0\.2s backwards; \}/.test(css), /\.sl-usage-loading::before \{[^}]*animation: sl-usage-turn 1s linear infinite;/.test(css)],
      [true, true, true, true, true, true], 'waiting: the page writes Loading usage data… after a turning ring, alone or last under the windows, a fifth of a second late, and fills the box in place');
    }
  }

  /* ── spacing ── */
  {
    const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.css'), 'utf8');
    const fill = (/function fillUsage\(view\) \{[\s\S]*?\n  \}\n/.exec(page) || [''])[0];
    eq([/const bars = el\('div', 'sl-usage-bars'\);/.test(fill), /bars\.append\(bar\);/.test(fill), /parts\.push\(bars\);/.test(fill),
      css.includes('.sl-usage-bars { display: flex; flex-direction: column; gap: 16px; }'), css.includes('.sl-usage-bar { display: flex; flex-direction: column; gap: 4px; }')],
    [true, true, true, true, true], 'spacing: drawn over the list, the dialog\'s bars are 16px apart, as in the panel\'s dialog, with each one\'s name, track and words 4px apart');
  }

  /* ── opening ── */
  {
    const XH = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
    const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
    const kept = { sessionId: 'conv-open', title: '', signIn: { method: 'claudeAi', label: 'Claude.ai', plan: '' }, account: { email: 'meter@example.invalid', organization: '', subscriptionType: '' },
      figures: null, models: [], subscription: 'max', limits: [], credits: null, known: [{ label: '5-hour limit', window: 'five_hour', percent: 30, resetsAt: NOW + 7200e3, level: 'normal' }],
      at: NOW - 60e3, onboarding: true };
    const fresh = { ...kept, limits: [{ label: '5-hour limit', window: 'five_hour', percent: 40, resetsAt: NOW + 7200e3, level: 'normal' }], at: NOW };
    const hostWith = (engine) => {
      const posted = [];
      const conv = { id: 'conv-open', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null, commands: () => [], options: () => [] };
      const x = XH.createClaudeExtras({ vscode: createFakeVscode(), conversation: conv, engine: () => engine, post: (m) => posted.push(m) });
      return { x, said: () => posted.filter((m) => m.type === 'claudeDialog').map((m) => [m.seq, m.state, m.data ? m.data.limits.length : null, m.data ? m.data.account.email : null]) };
    };
    const held = () => {
      let release = null;
      const engine = { accountInfo: () => ({ rows: [], bars: [], links: [], details: kept }),
        refreshUsage: () => new Promise((resolve) => { release = () => resolve({ rows: [], bars: [], links: [], details: fresh }); }) };
      return { engine, release: () => release() };
    };
    {
      const e = held();
      const h = hostWith(e.engine);
      h.x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 3 });
      await tick();
      eq(h.said(), [[3, 'loading', 0, 'meter@example.invalid']],
        'opening: while the program is asked again, the host at once gives the dialog the account the engine already knows, to show while it waits');
      e.release();
      await tick();
      eq(h.said(), [[3, 'loading', 0, 'meter@example.invalid'], [3, 'ready', 1, 'meter@example.invalid']], 'opening: the answer\'s figures follow, to take the place of the loading view');
      h.x.dispose();
    }
    {
      const h = hostWith({ accountInfo: () => ({ rows: [], bars: [], links: [], details: kept }) });
      h.x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 4 });
      await tick();
      eq(h.said(), [[4, 'ready', 0, 'meter@example.invalid']], 'opening: an engine that cannot ask its program again gives the figures it keeps, with nothing to wait for');
      h.x.dispose();
      let release = null;
      const none = hostWith({ accountInfo: () => null, refreshUsage: () => new Promise((resolve) => { release = () => resolve({ details: fresh }); }) });
      none.x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 5 });
      await tick();
      const before = none.said();
      release();
      await tick();
      eq([before, none.said()], [[], [[5, 'ready', 1, 'meter@example.invalid']]], 'opening: nothing while the engine knows no account for the conversation, then the answer');
      none.x.dispose();
    }

    const X = require(path.join(root, 'chat', 'media', 'claude-extras.js'));
    const w = X.waitingUsageView(kept, NOW, { windows: false });
    eq([w.account, w.usage, w.manage, 'loading' in w], [[['Email', 'meter@example.invalid'], ['Plan', 'Claude Max']], { kind: 'loading', text: 'Loading usage data\u2026' }, true, false],
      'opening: the chat page\'s dialog shows the account, Loading usage data… in place of the figures and no windows, as the panel\'s chat dialog is given none, and Manage usage on claude.ai');
    eq(X.waitingUsageView(null, NOW, { windows: false }), { account: [], usage: { kind: 'loading', text: 'Loading usage data\u2026' }, manage: false },
      'opening: before the host has said the account, Loading usage data… alone');
    const extras = fs.readFileSync(path.join(root, 'chat', 'media', 'claude-extras.js'), 'utf8');
    const look = fs.readFileSync(path.join(root, 'chat', 'media', 'claude-look.css'), 'utf8');
    const ring = (/\.cl-usage-box \.cl-usage-loading::before \{([^}]*)\}/.exec(look) || ['', ''])[1];
    eq([/el\('p', 'cl-help cl-usage-loading', v\.usage\.text\)/.test(extras), /border-top-color: transparent;/.test(ring), /border-radius: 50%;/.test(ring),
      /animation: cl-usage-turn 1s linear infinite;/.test(ring), /@keyframes cl-usage-turn \{ to \{ rotate: 1turn; \} \}/.test(look),
      /@media \(prefers-reduced-motion: reduce\) \{\s*body:not\(\[data-agent="Codex"\]\) \.cl-usage-box \.cl-usage-loading::before \{\s*animation: none;/.test(look)],
    [true, true, true, true, true, true], 'opening: the chat page writes Loading usage data… after a ring that turns once a second, still where motion is reduced, as the panel\'s new look does');

    const L = require(path.join(root, 'chat', 'media', 'learn.js'));
    {
      const fns = new Set();
      const g = L.gate({ post: () => {}, listen: (fn) => fns.add(fn) });
      const say = (m) => { for (const fn of [...fns]) fn(m); };
      say({ type: 'claudeDialog', kind: 'usage', seq: L.GATE_SEQ, state: 'loading', data: { onboarding: true } });
      const waiting = g.now();
      say({ type: 'claudeDialog', kind: 'usage', seq: L.GATE_SEQ, state: 'ready', data: { onboarding: true } });
      const answered = g.now();
      say({ type: 'claudeDialog', kind: 'usage', seq: L.GATE_SEQ, state: 'loading', data: { onboarding: false } });
      eq([waiting, answered, g.now()], [true, true, false], 'opening: Learn Claude Code shows by the account the host gives while the answer is awaited, then by the answer once it comes');
    }
    {
      const e = held();
      const fns = new Set();
      const x = XH.createClaudeExtras({ vscode: createFakeVscode(), conversation: { id: 'conv-open', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null,
        commands: () => [], options: () => [] }, engine: () => e.engine, post: (m) => { for (const fn of [...fns]) fn(m); } });
      const g = L.gate({ post: (m) => x.onMessage(m), listen: (fn) => fns.add(fn) });
      await tick();
      const waiting = g.now();
      e.release();
      await tick();
      eq([waiting, g.now()], [true, true], 'opening: through the host, the checklist shows before the program\'s answer and stays once it came');
      x.dispose();
    }
  }
};
