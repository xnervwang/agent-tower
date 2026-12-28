// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-usage-insights.js.
   Its answer to initialize reports a claude.ai account on the Max plan, and get_usage answers with the plan's 5-hour
   and weekly windows and with what made up the usage of the last day and of the last week (BEHAVIORS), as the program
   gives it: over the day two kinds of use the program counts, one over a tenth of it, and seven skills, subagents,
   plugins and MCP servers by their share; over the week the program's own advice, with its few words, and one skill. */
const ACCOUNT = Object.freeze({ email: 'insights@example.invalid' });
const BEHAVIORS = Object.freeze({
  day: { behaviors: [{ key: 'cache_miss', pct: 34.4 }, { key: 'long_context', pct: 4 }],
    skills: [{ name: 'release-notes', pct: 22.6 }, { name: 'deploy-check', pct: 6.2 }], agents: [{ name: 'Explore', pct: 12.1 }, { name: 'general-purpose', pct: 3.3 }],
    plugins: [{ name: 'agent-work-plan', pct: 4.8 }], mcp_servers: [{ name: 'github', pct: 8.4 }, { name: 'tracker', pct: 1.2 }] },
  week: { recommendations: [{ key: 'cron', pct: 12, title: 'Review sessions active over many hours', detail: 'whole sessions with requests in 8 or more separate hours' }],
    behaviors: [], skills: [{ name: 'release-notes', pct: 15 }], agents: [], plugins: [], mcp_servers: [] },
});

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    return { ...defaults(request), account: { ...ACCOUNT, subscriptionType: 'max', tokenSource: 'claude.ai', apiProvider: 'firstParty' } };
  }
  if (request.subtype === 'get_usage') {
    const at = Date.now();
    return { session: { total_cost_usd: 0, total_api_duration_ms: 1200, total_duration_ms: 5000, total_lines_added: 0, total_lines_removed: 0, model_usage: {} },
      subscription_type: 'max', rate_limits_available: true,
      rate_limits: { five_hour: { utilization: 18, resets_at: new Date(at + 3 * 3600000).toISOString() }, seven_day: { utilization: 41, resets_at: new Date(at + 4 * 86400000).toISOString() } },
      behaviors: BEHAVIORS };
  }
  return undefined;
}

module.exports = { control, BEHAVIORS };
