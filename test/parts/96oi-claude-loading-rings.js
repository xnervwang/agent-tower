// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The turning ring of Claude Code's loading words, and when Learn Claude Code shows, as Claude Code 2.1.352's new look
 * has them:
 *   list      the Account and usage dialog drawn over the session list writes Loading usage data… after the ring of
 *             the panel's dialogs ([role=dialog] [data-working]::before): Claude's orange, the deeper clay in a light
 *             theme, two pixels smaller than the panel's small icon, open at its top, turning once a second, still
 *             where motion is reduced, its opening the page's ground with forced colours; and the list draws that
 *             dialog for Claude Code's link alone
 *   dialogs   a Claude Code page's dialogs give their loading words the same ring (media/claude-look.css), on a Claude
 *             Code page alone
 *   follow    the host's dialog that follows the usage windows a rate_limit_event moves is the Account and usage
 *             dialog the page opened, also after Learn Claude Code's gate has asked again (chat/src/host/claude-extras.js
 *             usageSeq)
 *   learn     Learn Claude Code shows once the host says how the program signs in: by the `onboarding` of what it gives
 *             while the program is asked again (state 'loading'), then by the answer, the later of the two deciding,
 *             as the panel shows it once it knows the sign-in without waiting for get_usage; the same sign-in twice
 *             does not draw it again
 */
const fs = require('fs');
const path = require('path');

const tick = () => new Promise((r) => setImmediate(r));
const later = () => new Promise((r) => setTimeout(r, 5));

module.exports = async ({ eq, root }) => {
  const { colour, resolve } = require(path.join(root, 'chat', 'test', 'ui', 'palette.js'));
  const ORANGE = colour('claude-code', 'orange'), CLAY = colour('claude-code', 'clay');
  const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);

  /* ── list ── */
  {
    const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.css'), 'utf8');
    const list = fs.readFileSync(path.join(root, 'src', 'session-list.js'), 'utf8');
    const ring = (/\n\.sl-usage-loading::before \{([^}]*)\}/.exec(css) || ['', ''])[1];
    const own = (/\n\.sl-usage-loading \{([^}]*)\}/.exec(css) || ['', ''])[1];
    eq([/--sl-usage-ring: calc\(clamp\(10px, round\(down, var\(--vscode-chat-font-size, 13px\) - 1px, 2px\), 24px\) - 2px\);/.test(own),
      resolve(own).includes(`--sl-usage-ring-ink: ${ORANGE};`),
      new RegExp(`\\nbody\\.vscode-light \\.sl-usage-loading,\\s*body\\.vscode-high-contrast-light \\.sl-usage-loading \\{ --sl-usage-ring-ink: ${CLAY}; \\}`).test(resolve(css))],
    [true, true, true], 'list: the ring is Claude\'s orange, the deeper clay in a light theme, and two pixels smaller than the panel\'s small icon, as the panel\'s dialogs have it');
    eq([/width: var\(--sl-usage-ring\);/.test(ring), /height: var\(--sl-usage-ring\);/.test(ring), /border: 1\.5px solid var\(--sl-usage-ring-ink\);/.test(ring),
      /border-top-color: transparent;/.test(ring), /border-radius: 50%;/.test(ring), /margin-inline: 1px 8px;/.test(ring), /progressBar/.test(ring)],
    [true, true, true, true, true, true, false], 'list: its size and ink are those, open at its top, not VS Code\'s progress bar colour');
    eq([/@media \(prefers-reduced-motion: reduce\) \{ \.sl-usage-loading::before \{ animation: none; \} \}/.test(css),
      /@media \(forced-colors: active\) \{ \.sl-usage-loading::before \{ border-top-color: Canvas !important; \} \}/.test(css)],
    [true, true], 'list: still where motion is reduced, its opening the page\'s ground with forced colours');
    const inPlace = (/const IN_PLACE = Object\.freeze\((\{[^}]*\})\);/.exec(list) || ['', ''])[1];
    eq(inPlace, "{ 'agentTower.chat.openClaudeAccountUsage': 'agentTower.chat.claudeAccountUsageView' }",
      'list: the dialog with those words is drawn over the list for Claude Code\'s View details alone, so no Codex or OpenCode row has it');
  }

  /* ── dialogs ── */
  {
    const look = fs.readFileSync(path.join(root, 'chat', 'media', 'claude-look.css'), 'utf8');
    const SEL = 'body[data-agent="Claude Code"][data-look="panel"] [role="dialog"] [data-working]';
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const block = (sel) => (new RegExp(`\\n${esc(sel)} \\{([^}]*)\\}`).exec(look) || ['', ''])[1];
    const own = block(SEL), ring = block(`${SEL}::before`);
    eq([/--cl-working-ring: calc\(clamp\(10px, round\(down, var\(--vscode-chat-font-size, 13px\) - 1px, 2px\), 24px\) - 2px\);/.test(own), resolve(own).includes(`--cl-working-ink: ${ORANGE};`),
      new RegExp(`\\n${esc(SEL.replace('body[', 'body.vscode-light['))},\\s*${esc(SEL.replace('body[', 'body.vscode-high-contrast-light['))} \\{\\s*--cl-working-ink: ${CLAY};`).test(resolve(look))],
    [true, true, true], 'dialogs: on a Claude Code page, what a dialog marks as working has the panel\'s ring: Claude\'s orange, the deeper clay in a light theme');
    eq([/content: "";/.test(ring), /width: var\(--cl-working-ring\);/.test(ring), /border: 1\.5px solid var\(--cl-working-ink\);/.test(ring), /border-top-color: transparent;/.test(ring),
      /border-radius: 50%;/.test(ring), /margin-inline: 1px 8px;/.test(ring), /vertical-align: calc\(\.5cap - var\(--cl-working-ring\) \/ 2\);/.test(ring),
      /animation: cl-working-turn 1s linear infinite;/.test(ring), /@keyframes cl-working-turn \{ to \{ rotate: 1turn; \} \}/.test(look)],
    [true, true, true, true, true, true, true, true, true], 'dialogs: two pixels smaller than the panel\'s small icon, open at its top, before the words and centred on them, turning once a second');
    eq([new RegExp(`@media \\(prefers-reduced-motion: reduce\\) \\{\\s*${esc(SEL)}::before \\{\\s*animation: none;`).test(look),
      new RegExp(`@media \\(forced-colors: active\\) \\{\\s*${esc(SEL)}::before \\{\\s*border-top-color: Canvas !important;`).test(look)],
    [true, true], 'dialogs: still where motion is reduced, its opening the page\'s ground with forced colours');
    const others = [...look.matchAll(/^([^\n{}@]*\[data-working\][^\n{}]*)\{/gm)].map((m) => m[1].trim()).filter((s) => !/^body(\.[a-z-]+)*\[data-agent="Claude Code"\]/.test(s));
    eq(others, [], 'dialogs: every rule of the ring is a Claude Code page\'s, so that a Codex or OpenCode page draws its words as before');
  }

  /* ── follow ── */
  const XH = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
  const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
  const kept = { sessionId: 'conv-rings', title: '', signIn: { method: 'claudeAi', label: 'Claude.ai', plan: '' }, account: { email: 'ring@example.invalid', organization: '', subscriptionType: '' },
    figures: null, models: [], subscription: 'pro', limits: [], credits: null, known: [], at: NOW - 60e3, onboarding: true };
  const convOf = () => ({ id: 'conv-rings', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null, commands: () => [], options: () => [] });
  {
    const posted = [];
    const engine = { accountInfo: () => ({ rows: [], bars: [], links: [], details: kept }) };
    const x = XH.createClaudeExtras({ vscode: createFakeVscode(), conversation: convOf(), engine: () => engine, post: (m) => posted.push(m) });
    const again = () => posted.filter((m) => m.type === 'claudeDialog' && m.kind === 'usage' && m.again === true).map((m) => m.seq);
    x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: -1 });
    await tick();
    x.onEvent({ type: 'rateLimit', windows: { five_hour: { utilization: 0.4, resetsAt: NOW / 1000 + 3600 } } });
    await later();
    const gateOnly = again();
    x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 3 });
    await tick();
    x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: -1 });
    await tick();
    x.onEvent({ type: 'rateLimit', windows: { five_hour: { utilization: 0.5, resetsAt: NOW / 1000 + 3600 } } });
    await later();
    eq([gateOnly, again()], [[], [3]],
      'follow: a window an event moves is given again to the Account and usage dialog the page opened, also after Learn Claude Code\'s gate asked again, and to nothing while only the gate asked');
    x.dispose();
  }

  /* ── learn ── */
  const L = require(path.join(root, 'chat', 'media', 'learn.js'));
  {
    const fns = new Set();
    const g = L.gate({ post: () => {}, listen: (fn) => fns.add(fn) });
    let drawn = 0;
    g.onChange(() => { drawn++; });
    const say = (state, onboarding) => { for (const fn of [...fns]) fn({ type: 'claudeDialog', kind: 'usage', seq: L.GATE_SEQ, state, data: { onboarding } }); };
    say('loading', true);
    const waiting = [g.now(), drawn];
    say('ready', true);
    const answered = [g.now(), drawn];
    say('loading', false);
    const signedOut = g.now();
    say('ready', true);
    eq([waiting, answered, signedOut, g.now()], [[true, 1], [true, 1], false, true],
      'learn: the checklist shows by what the host gives while the program is asked again, the answer then deciding; the same sign-in twice does not draw it again, and the later word wins');
  }
  {
    let release = null;
    const engine = { accountInfo: () => ({ rows: [], bars: [], links: [], details: kept }),
      refreshUsage: () => new Promise((resolve) => { release = () => resolve({ rows: [], bars: [], links: [], details: { ...kept, at: NOW } }); }) };
    const fns = new Set();
    const x = XH.createClaudeExtras({ vscode: createFakeVscode(), conversation: convOf(), engine: () => engine, post: (m) => { for (const fn of [...fns]) fn(m); } });
    const g = L.gate({ post: (m) => x.onMessage(m), listen: (fn) => fns.add(fn) });
    let drawn = 0;
    g.onChange(() => { drawn++; });
    await tick();
    const waiting = g.now();
    const before = drawn;
    release();
    await tick();
    eq([waiting, g.now(), drawn - before], [true, true, 0],
      'learn: through the host, the checklist shows as soon as the host says how the program signs in, before get_usage answers, and stays without being drawn again once it does');
    x.dispose();
  }
  {
    let release = null;
    const engine = { accountInfo: () => null, refreshUsage: () => new Promise((resolve) => { release = () => resolve({ rows: [], bars: [], links: [], details: kept }); }) };
    const fns = new Set();
    const x = XH.createClaudeExtras({ vscode: createFakeVscode(), conversation: convOf(), engine: () => engine, post: (m) => { for (const fn of [...fns]) fn(m); } });
    const g = L.gate({ post: (m) => x.onMessage(m), listen: (fn) => fns.add(fn) });
    await tick();
    const waiting = g.now();
    release();
    await tick();
    eq([waiting, g.now()], [false, true], 'learn: while the host knows no sign-in yet, the checklist waits for the answer');
    x.dispose();
  }
};
