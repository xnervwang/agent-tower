// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-usage-insights.js.
   Its answer to initialize reports a claude.ai account on the Max plan and a Default that takes the five efforts, and
   get_usage answers with the plan's 5-hour and weekly windows and with what made up the usage of the last day and of
   the last week (BEHAVIORS), as the program gives it: over the day two kinds of use the program counts, one over a
   tenth of it, seven skills, subagents, plugins and MCP servers by their share, and a fix of that one piece of advice
   (FIX); over the week the program's own advice, with its few words, one skill and no fix. get_settings says the program
   applies the level of the last `/effort <level>` message it read (in the stand-in's log), as the program applies one
   after running that command, and none before. */
const fs = require('fs');

const ACCOUNT = Object.freeze({ email: 'insights@example.invalid' });
const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const FIX = Object.freeze(['/effort high', 'Compact this conversation, then reply with the single word compacted.']);
const BEHAVIORS = Object.freeze({
  day: { behaviors: [{ key: 'cache_miss', pct: 34.4 }, { key: 'long_context', pct: 4 }],
    skills: [{ name: 'release-notes', pct: 22.6 }, { name: 'deploy-check', pct: 6.2 }], agents: [{ name: 'Explore', pct: 12.1 }, { name: 'general-purpose', pct: 3.3 }],
    plugins: [{ name: 'agent-work-plan', pct: 4.8 }], mcp_servers: [{ name: 'github', pct: 8.4 }, { name: 'tracker', pct: 1.2 }],
    fix: { keys: ['cache_miss'], messages: FIX } },
  week: { recommendations: [{ key: 'cron', pct: 12, title: 'Review sessions active over many hours', detail: 'whole sessions with requests in 8 or more separate hours' }],
    behaviors: [], skills: [{ name: 'release-notes', pct: 15 }], agents: [], plugins: [], mcp_servers: [] },
});

/* The level of the last `/effort <level>` message the stand-in read, '' for none. */
function effortSaid() {
  let lines = [];
  try { lines = fs.readFileSync(process.env.CLAUDE_STAND_IN_LOG || '', 'utf8').split('\n'); } catch (_) { return ''; }
  let level = '';
  for (const line of lines) {
    let l = null;
    try { l = JSON.parse(line); } catch (_) { continue; }
    const m = l && typeof l.received === 'string' ? /^\s*\/effort\s+(\S+)\s*$/.exec(l.received) : null;
    if (m && LEVELS.includes(m[1])) level = m[1];
  }
  return level;
}

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const d = defaults(request);
    return { ...d, models: d.models.map((m) => ({ ...m, supportsEffort: true, supportedEffortLevels: LEVELS.slice() })),
      account: { ...ACCOUNT, subscriptionType: 'max', tokenSource: 'claude.ai', apiProvider: 'firstParty' } };
  }
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    const effort = effortSaid();
    return { ...d, applied: { ...d.applied, ...(effort ? { effort } : {}) } };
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

module.exports = { control, BEHAVIORS, FIX, LEVELS };
