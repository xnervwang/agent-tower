// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The engine registry (src/engines/registry.js): the checks its descriptions pass as it loads, what package.json
 * declares of each engine, that no table written out by engine comes back elsewhere in the code, and that the shared
 * scripts' tables of the agents say what the registry says.
 *
 * The scan reads every JavaScript file of the repository outside the tests and the docs, with its comments left out,
 * and finds four shapes: an object of display names by engine id ({ opencode: 'OpenCode', claude: 'Claude Code' }),
 * an object between engine ids and source ids ({ claude: 'claude-code' }), an object keyed by three engine ids or more,
 * a list of three engines or more (by engine id or source id, OpenCode's two ids spread in counting as one), and a
 * list of objects that carry two engines' labels. Each table kept on purpose is in KEPT with the reason it is not made
 * from the registry. The plugins' scripts (under shared/plugin/ and shared/vendor/, and in each plugin's hooks/ and
 * vendor/ under chat/<agent>-plugin/agent-work-plan/) run where the registry is not loaded, so the scan leaves them,
 * and their tables are compared with the registry below.
 *
 * A second scan of the same files finds how the work plan's requests are made written out instead of read from the
 * registry's planCalls and planToolPrefix: the work plan's MCP server's name or its prefix as a string, and a list of
 * engines of any length given a name about commands or tools. What it leaves is in PLAN_CALLS_KEPT. Each engine's
 * plugin is then held to the two fields: the request scripts are in its hooks/ only where it makes its requests with a
 * command, and the server its prefix names is the one its .mcp.json declares and its plan_agent.js names.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

/* The tables the scan leaves, by file and the name they are given, each with why it is not made from the registry. */
const KEPT = Object.freeze({
  'chat/index.js PROVIDER_NAMES': "OpenCode's model providers by provider id; 'opencode' and 'antigravity' there name providers, not engines",
  'chat/index.js OWN_CONTEXT': "the fields of each engine's context that are its own (OpenCode's launch options, the engines' own settings objects): code, not facts; the engines loaded are the registry's",
  'chat/media/graph-cards.js ENGINES': "a conversation's source id to the agent whose mark its card draws, in a page script the dependency graph's tab and the chat page's agent map load, neither of which loads the registry",
  'chat/media/graph-cards.js LETTER': "each agent's letter on a card's mark, the letters logo.js draws on its tab icon; the icons are not in the registry yet",
  'chat/media/agent-map-graph.js ENGINE_NAMES': "each agent's name by its engine or source id, which the agent map's hovers say of a card, in a page script the chat page loads and its tests load alone, neither of which loads the registry",
  'chat/media/plan-bar.js LEAD_COLOR': "the colour of a supervisor's label by its lead's source id, each palette.css's variable with its colour as the fallback: a copy of shared/page/plan-bar.js",
  'shared/page/plan-bar.js LEAD_COLOR': "the colour of a supervisor's label by its lead's source id, each palette.css's variable with its colour as the fallback, in a page script every package's pages load and none of which loads the registry",
  'chat/media/plan-bar.js LEAD_DEEP': "the deeper colour of a supervisor's label by its lead's source id in a light theme, each palette.css's variable with its colour as the fallback: a copy of shared/page/plan-bar.js",
  'shared/page/plan-bar.js LEAD_DEEP': "the deeper colour of a supervisor's label by its lead's source id in a light theme, each palette.css's variable with its colour as the fallback, as LEAD_COLOR beside it",
  'chat/src/host/known-commands.js ENGINES': 'the engines whose lists an earlier build kept in the global state in the earlier format: a record of what was written then, which a new engine has none of',
  'chat/src/host/logo.js LOGO_FILES': "each agent's logo files; the icons and colours are not in the registry yet",
  'chat/src/host/logo.js TAB_BLOCKS': "the block of Agent Tower's icon each agent's tab icon takes its colour from, or for Antigravity's the colour itself, and its letter; the icons and colours are not in the registry yet",
  'chat/src/host/prompt-recall.js KEYS': "the global state keys each agent's typed messages are stored under, which earlier builds wrote",
  'chat/src/host/prompt-recall.js MAX': "how many typed messages are kept for each agent's list",
  'chat/src/host/prompt-recall.js pending': "the typed messages of each agent's list not written yet",
  'chat/src/host/prompt-recall.js sent': "the typed messages of each agent's list written in the last SENT_MS, put back into a list read without them",
  'chat/src/ui/chat-panel.js DENY_MESSAGE_ENGINES': "what an engine's denial of a request can carry: a capability of its program, not a fact of who it is",
  'chat/src/ui/view-model.js OWN_TURN_NOTES': "each agent's own words for a turn it starts by itself",
  'chat/src/host/conversation-stop.js SHARED_WORDS': "each agent's own words for the program its conversations share, which Stop... on a row leaves running: what its program is, not who it is",
  'chat/src/host/conversation-stop.js KEPT_WORDS': "each agent's own words for what becomes of the messages Stop... on a row keeps, and Claude Code's for one that follows another process: what its program does with them, not who it is",
  'src/schedules/permission.js UNASKED_STEP': "the steps of each agent's permission modes at which its program runs every tool without asking: what its modes mean, not who it is",
  'chat/opencode-plugin/agent-work-plan/index.js OPEN_AGENTS': "the agents supervise_open takes, in the plugin's entry, which OpenCode loads without the registry or the shared scripts; the plugin's tests compare it with its hooks' supervising.js AGENTS, which this part compares with the registry",
  'src/uninstall.js (unnamed)': "what run() gives for the work plan plugin of Codex, Claude Code and Antigravity, which it removes one by one, each in code of its own (fromCodex, fromClaude, fromAntigravity), and for the entry that starts the conversation host with no window: code, not facts",
});
/* The literals the scan for how the work plan's requests are made leaves, by file and the name they are given, each with
   why it is not the registry's planCalls or planToolPrefix. */
const PLAN_CALLS_KEPT = Object.freeze({
  'chat/src/claude-workplan/injections.js id': "the id of the work plan's part in a Claude Code conversation's context, not the name of an MCP server",
  'chat/src/ui/chat-panel.js EDIT_COMMAND_ENGINES': "the engines whose permission prompt can send back an edited command: a capability of the program's prompt, not how the plan's requests are made",
});

/* Where the regular expression literal that starts at `i` in `t` ends (past its flags), or -1 when the / there is not
   one: a / starts one after nothing, an operator, an opening bracket, a comma, a semicolon or one of the words a value
   follows, and not after a name, a number or a closing bracket, where it divides. */
function regexEnd(t, i, before) {
  const prev = before.trimEnd();
  const last = prev.slice(-1);
  if (prev && !/[(,=:[!&|?{};+\-*%<>~^]/.test(last) && !/(?:^|[^\w$])(?:return|typeof|case|in|of|delete|void|throw|new|yield|await)$/.test(prev)) return -1;
  let j = i + 1, inClass = false;
  for (; j < t.length && t[j] !== '\n'; j++) {
    if (t[j] === '\\') { j++; continue; }
    if (t[j] === '[') inClass = true;
    else if (t[j] === ']') inClass = false;
    else if (t[j] === '/' && !inClass) break;
  }
  if (j >= t.length || t[j] !== '/') return -1;
  j++;
  while (j < t.length && /[a-z]/i.test(t[j])) j++;
  return j;
}

/* The text with its comments and regular expression literals blanked out, the strings and template literals kept, each
   line where it was. A quote inside a regular expression would otherwise read as the start of a string. */
function blankComments(t) {
  let out = '', i = 0;
  while (i < t.length) {
    const c = t[i], n = t[i + 1];
    if (c === '/' && n === '*') { const j = t.indexOf('*/', i + 2); const end = j < 0 ? t.length : j + 2; out += t.slice(i, end).replace(/[^\n]/g, ' '); i = end; continue; }
    if (c === '/' && n === '/') { let j = t.indexOf('\n', i); if (j < 0) j = t.length; out += ' '.repeat(j - i); i = j; continue; }
    if (c === '/') {
      const tail = out.slice(-40).trim() ? out.slice(-40) : out.trimEnd().slice(-40);
      const j = regexEnd(t, i, tail);
      if (j > 0) { out += ' '.repeat(j - i); i = j; continue; }
    }
    if (c === '\'' || c === '"' || c === '`') { let j = i + 1; while (j < t.length && t[j] !== c) { if (t[j] === '\\') j++; j++; } out += t.slice(i, j + 1); i = j + 1; continue; }
    out += c; i++;
  }
  return out;
}
/* Past the string or template literal that starts at `i` in `t`: the index of its closing quote. */
const quoted = (t, i) => { let j = i + 1; while (j < t.length && t[j] !== t[i]) { if (t[j] === '\\') j++; j++; } return j; };
/* Every object and array literal of `t` (comments blanked) as { open, start, end }. */
function literals(t) {
  const out = [], stack = [];
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '\'' || c === '"' || c === '`') { i = quoted(t, i); continue; }
    if (c === '{' || c === '[' || c === '(') stack.push({ open: c, start: i });
    else if (c === '}' || c === ']' || c === ')') { const top = stack.pop(); if (top && top.open !== '(') out.push({ open: top.open, start: top.start, end: i }); }
  }
  return out;
}
/* The pieces of a literal between its commas at its own depth. */
function entriesOf(t, lit) {
  const body = t.slice(lit.start + 1, lit.end);
  const parts = []; let depth = 0, cur = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\'' || c === '"' || c === '`') { const j = quoted(body, i); cur += body.slice(i, j + 1); i = j; continue; }
    if ('{[('.includes(c)) depth++;
    if ('}])'.includes(c)) depth--;
    if (c === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}
const unquoted = (s) => { const m = /^'([^']*)'$|^"([^"]*)"$/.exec(s); return m ? (m[1] !== undefined ? m[1] : m[2]) : null; };
/* The name a literal is given (`const NAME = Object.freeze({`, `NAME: [`), or ''. */
function nameOf(t, lit) {
  let before = t.slice(Math.max(0, lit.start - 300), lit.start).replace(/\s+$/, '');
  for (;;) {
    const m = /(Object\.freeze|new Set|Object\.assign|Object\.fromEntries|new Map)\s*\($/.exec(before);
    if (!m) break;
    before = before.slice(0, m.index).replace(/\s+$/, '');
  }
  const m = /([A-Za-z_$][\w$]*)\s*[=:]$/.exec(before);
  return m ? m[1] : '';
}

/* Why a literal is a table written out by engine, or '' when it is not one. */
function shapeOf(t, lit, { label, engineOf }) {
  const parts = entriesOf(t, lit);
  if (lit.open === '{') {
    const pairs = parts.map((p) => /^(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$-]*))\s*:\s*([\s\S]*)$/.exec(p)).filter(Boolean).map((m) => [m[1] || m[2] || m[3], m[4].trim()]);
    if (pairs.filter(([k, v]) => label[k] && unquoted(v) === label[k]).length >= 2) return 'an object of display names by engine id';
    const between = ([k, v]) => {
      const s = unquoted(v);
      return (label[k] && s !== null && s !== k && engineOf[s] === k) || (engineOf[k] && engineOf[k] !== k && s === engineOf[k]);
    };
    if (pairs.some(between)) return 'an object between engine ids and source ids';
    const keys = new Set(pairs.map(([k]) => k).filter((k) => label[k]));
    return keys.size >= 3 ? `an object keyed by ${keys.size} engine ids` : '';
  }
  const strs = parts.map(unquoted);
  if (parts.length && parts.every((p, i) => (strs[i] !== null && engineOf[strs[i]]) || /^\.\.\.[\w$.]*OPENCODE_IDS$/.test(p))) {
    const engines = new Set(parts.map((p, i) => (strs[i] !== null ? engineOf[strs[i]] : 'opencode')));
    if (engines.size >= 3) return `a list of ${engines.size} engines`;
  }
  const labels = Object.values(label).map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const described = parts.filter((p) => p.startsWith('{') && labels.some((l) => new RegExp(`\\blabel\\s*:\\s*'${l}'`).test(p))).length;
  return described >= 2 ? 'a list of engine descriptions' : '';
}

/*
 * Why a literal says by itself how the work plan's requests are made, or '' when it does not: a string or template
 * literal of the work plan's MCP server's name (work_plan) or one that starts with its prefix (work_plan_), which the
 * registry's planToolPrefix gives, or a list of engines, any number of them, given a name about commands or tools, which
 * its planCalls gives. The list of three engines or more the scan above finds too; this one also finds one of one or two.
 */
function planCallOf(t, lit, { engineOf }) {
  if (lit.open === 'string') {
    const body = t.slice(lit.start + 1, lit.end);
    return /^work_plan(?:_|$)/.test(body) ? `the work plan's MCP server's name or prefix (${t.slice(lit.start, lit.end + 1)})` : '';
  }
  if (lit.open !== '[') return '';
  const parts = entriesOf(t, lit);
  const strs = parts.map(unquoted);
  if (!parts.length || !parts.every((p, i) => strs[i] !== null && engineOf[strs[i]])) return '';
  return /command|tool/i.test(nameOf(t, lit)) ? `a list of the engines that make the requests one way (${parts.join(', ')})` : '';
}
/* Every string and template literal of `t` (comments blanked) as { open: 'string', start, end }, `end` at its closing
   quote. */
function strings(t) {
  const out = [];
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '\'' || c === '"' || c === '`') { const j = quoted(t, i); out.push({ open: 'string', start: i, end: j }); i = j; }
  }
  return out;
}

/* [{ at: 'file:line', key: 'file name', shape }] of the tables written out by engine in the JavaScript files `files`
   under `root`. */
function scan(root, files, known) {
  const out = [];
  for (const f of files) {
    const t = blankComments(fs.readFileSync(path.join(root, f), 'utf8'));
    for (const lit of literals(t)) {
      const shape = shapeOf(t, lit, known);
      if (shape) out.push({ at: `${f}:${t.slice(0, lit.start).split('\n').length}`, key: `${f} ${nameOf(t, lit) || '(unnamed)'}`, shape });
    }
  }
  return out;
}

module.exports = async ({ eq, ok, bad, note, root }) => {
  const registry = require(path.join(root, 'src', 'engines', 'registry.js'));
  const { FIELDS, ENGINES, check } = registry;

  /* ── The descriptions are checked as the registry loads ── */
  {
    eq(ENGINES.map((d) => Object.keys(FIELDS).filter((k) => !Object.prototype.hasOwnProperty.call(d, k))), ENGINES.map(() => []), 'every description has every field');
    eq([Object.isFrozen(ENGINES), ENGINES.every((d) => Object.isFrozen(d) && Object.isFrozen(d.sourceIds))], [true, true], 'the descriptions cannot be changed once loaded');
    const given = () => ENGINES.map((d) => ({ ...d, sourceIds: [...d.sourceIds] }));
    const fails = (change, msg, pattern) => {
      const list = given();
      change(list);
      try { check(list); bad(`${msg}: the registry loaded`); } catch (e) { if (pattern.test(e.message)) ok(`${msg} (${e.message})`); else bad(`${msg}: ${e.message}`); }
    };
    fails((l) => { delete l[1].label; }, 'a description without a field does not load', /engine codex has no label/);
    fails((l) => { l[1].inHost = 'yes'; }, 'nor one with a field of the wrong kind', /inHost of engine codex is not a boolean/);
    fails((l) => { l[1].colour = 'green'; }, 'nor one with a field the others do not have', /field no engine has: colour/);
    fails((l) => { l[3].id = l[0].id; }, 'nor two engines with one id', /two engines have the id "claude"/);
    fails((l) => { l[3].sourceIds = ['codex']; }, 'nor two with one source id', /two engines have the source id "codex"/);
    fails((l) => { l[3].modelPrefix = l[0].modelPrefix; }, 'nor two with one model prefix', /two engines have the model prefix "claude\/"/);
    fails((l) => { for (const d of l) d.isDefault = false; }, 'nor a registry without a default engine', /exactly one engine is the default; none are/);
    fails((l) => { l[0].isDefault = true; }, 'nor one with two', /exactly one engine is the default; claude and opencode are/);
    fails((l) => { l[0].oldRecords = true; }, 'nor one where two engines have the records that name none', /exactly one engine has the records that name no engine/);
    fails((l) => { l[1].page = 'nope'; }, 'nor a page that is no engine\'s own', /engine codex is drawn on the page of "nope"/);
    fails((l) => { l[1].look = 'green'; }, 'nor a page look other than panel or codex', /the look of engine codex is neither "panel" nor "codex"/);
    fails((l) => { Object.assign(l[2], { page: 'opencode', look: 'codex' }); }, 'nor an engine drawn on another engine\'s page in a look of its own', /is drawn on the page of "opencode", whose look is "panel", in the look "codex"/);
    eq(registry.PAGE_ENGINES, ['opencode', 'claude', 'codex', 'antigravity'], 'each of the four engines has a chat page of its own');
    eq(registry.ids((d) => d.acp), ['antigravity', 'opencode'], 'the engines whose programs speak ACP through the shared client are Antigravity and OpenCode');
    fails((l) => { l[1].settingsDeclared = false; }, 'nor an engine the link over TODO comments offers whose settings package.json does not declare',
      /the link over TODO comments offers engine codex, whose settings package.json does not declare/);
    fails((l) => { l[3].midTurnMessage = 'merge'; }, 'nor what a conversation does with a message during a turn other than steer or queue', /the midTurnMessage of engine opencode is neither "steer" nor "queue"/);
    fails((l) => { l[0].resumesWithoutWindow = 'yes'; }, 'nor whether the host continues a conversation with no window as anything but true or false', /resumesWithoutWindow of engine claude is not a boolean/);
    eq(Object.fromEntries(ENGINES.map((d) => [d.id, [d.resumesWithoutWindow, d.midTurnMessage]])),
      { claude: [true, 'steer'], codex: [true, 'steer'], antigravity: [false, 'steer'], opencode: [true, 'queue'] },
      'with no window the host continues a conversation of Claude Code, Codex and OpenCode, and not yet one of Antigravity; Claude Code, Codex and Antigravity take a message into the turn that runs, OpenCode keeps it for the next');
    fails((l) => { l[1].startsWithoutWindow = 1; }, 'nor whether the host starts a new conversation with no window as anything but true or false', /startsWithoutWindow of engine codex is not a boolean/);
    fails((l) => { delete l[3].startsWithoutWindow; }, 'nor a description that does not say it', /engine opencode has no startsWithoutWindow/);
    eq(Object.fromEntries(ENGINES.map((d) => [d.id, d.startsWithoutWindow])), { claude: true, codex: true, antigravity: false, opencode: true },
      'with no window the host starts a new conversation of Claude Code, Codex and OpenCode, and not yet one of Antigravity');
    eq(Object.fromEntries(ENGINES.map((d) => [d.id, d.look])), Object.fromEntries(ENGINES.map((d) => [d.id, d.page === 'codex' ? 'codex' : 'panel'])),
      'Codex\'s page is drawn in its own look, the others in the Claude Code panel\'s, and an engine drawn on another\'s page in that page\'s look');
    eq([registry.defaultEngine().id, registry.engineOfRecord({}), registry.engineOfRecord({ engine: 'codex' }), registry.labelOf('nope'), registry.engineOfSource('nope'), registry.sourceIdOf('nope')],
      ['opencode', 'opencode', 'codex', '', '', ''], 'one default engine, the engine of the records that name none, and nothing for what is no engine');
  }

  /* ── What package.json declares of each engine ── */
  {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const conf = pkg.contributes.configuration;
    const props = Object.assign({}, ...(Array.isArray(conf) ? conf : [conf]).map((c) => c.properties || {}));
    const declared = registry.ids((d) => d.settingsDeclared);
    const lens = registry.ids((d) => d.commentLens);
    const enumOf = (key, but) => (props[key] && Array.isArray(props[key].enum) ? props[key].enum.filter((v) => v !== but) : null);
    eq([...(enumOf('agentTower.chat.commentCodeLens', 'off') || [])].sort(), [...lens].sort(),
      `agentTower.chat.commentCodeLens offers the engines the registry says the link over TODO comments offers (${lens.join(', ')})`);
    eq([[...(enumOf('agentTower.chat.engine', 'auto') || [])].sort(), lens.filter((id) => !declared.includes(id))], [[...declared].sort(), []],
      `agentTower.chat.engine offers the engines the registry says package.json declares (${declared.join(', ')}); `
        + `an engine whose settings are not declared yet (${registry.ids((d) => !d.settingsDeclared).join(', ') || 'none'}) is offered by neither setting`);
    /* VS Code's Settings editor draws an object of booleans with no other properties as a column of check boxes. */
    const offer = props['agentTower.sessions.newConversationAgents'] || {};
    eq([offer.type, Object.keys(offer.properties || {}), Object.values(offer.properties || {}).map((x) => x.type), offer.additionalProperties, offer.default],
      ['object', [...declared], declared.map(() => 'boolean'), false, Object.fromEntries(declared.map((id) => [id, true]))],
      `agentTower.sessions.newConversationAgents has a box for each engine package.json declares (${declared.join(', ')}), in listing order, each on by default`);
    const listed = typeof registry.listedForNew === 'function' ? registry.listedForNew : () => null;
    eq([listed({}, 'codex'), listed({ codex: false }, 'codex'), listed({ codex: false }, 'claude'), listed({ codex: 0 }, 'codex'), listed(null, 'codex'), listed({ codex: false }, '')], [true, false, true, true, true, true],
    'an agent is left out where a new conversation\'s agent is chosen only when the setting sets it to false; a source of no engine never is');
  }

  /* ── No table written out by engine outside the registry ── */
  {
    let listed = '';
    try { listed = cp.execFileSync('git', ['-C', root, 'ls-files', '*.js'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (_) { listed = ''; }
    const files = listed.split('\n').filter(Boolean)
      .filter((f) => !/^(test|chat\/test|shared\/test|docs|node_modules)\//.test(f) && f !== 'src/engines/registry.js' && fs.existsSync(path.join(root, f))
        && !/^(shared\/(plugin|vendor)|chat\/[a-z]+-plugin\/agent-work-plan\/(hooks|vendor))\//.test(f));
    if (!files.length) { note('git lists no JavaScript files here (not a git checkout): the scan for tables written out by engine was not run'); } else {
      const known = {
        label: Object.fromEntries(ENGINES.map((d) => [d.id, d.label])),
        engineOf: Object.fromEntries(ENGINES.flatMap((d) => [[d.id, d.id], ...d.sourceIds.map((s) => [s, d.id])])),
      };
      const found = scan(root, files, known);
      const stray = found.filter((h) => !KEPT[h.key]);
      if (stray.length) {
        bad(`tables written out by engine outside src/engines/registry.js; make each from the registry, or add it to KEPT with the reason: ${stray.map((h) => `${h.at} ${h.key.split(' ')[1]} (${h.shape})`).join('; ')}`);
      } else ok(`no table written out by engine outside the registry, in ${files.length} files (${found.length} kept on purpose)`);
      const gone = Object.keys(KEPT).filter((k) => !found.some((h) => h.key === k));
      eq(gone, [], 'every table KEPT names is still there');
      /* The scan finds each shape it looks for. */
      const sample = blankComments([
        "const A = Object.freeze({ opencode: 'OpenCode', claude: 'Claude Code' });",
        "const B = { claude: 'claude-code' };",
        "const C = { claude: 1, codex: 2, opencode: 3 };",
        "const D = ['claude-code', 'codex', ...sourceIds.OPENCODE_IDS];",
        "const E = [{ id: 'x', label: 'Codex' }, { id: 'y', label: 'Claude Code' }];",
        "// const F = ['claude', 'codex', 'opencode'];",
        "const G = ['claude', 'codex'];",
      ].join('\n'));
      eq(literals(sample).map((lit) => [nameOf(sample, lit), shapeOf(sample, lit, known)]).filter(([, s]) => s),
        [['A', 'an object of display names by engine id'], ['B', 'an object between engine ids and source ids'], ['C', 'an object keyed by 3 engine ids'],
          ['D', 'a list of 3 engines'], ['E', 'a list of engine descriptions']], 'the scan finds each shape, and none in a comment or in a list of two');

      /* How the work plan's requests are made, which the registry's planCalls and planToolPrefix give. */
      const planCalls = [];
      for (const f of files) {
        const t = blankComments(fs.readFileSync(path.join(root, f), 'utf8'));
        for (const lit of [...strings(t), ...literals(t)]) {
          const shape = planCallOf(t, lit, known);
          if (shape) planCalls.push({ at: `${f}:${t.slice(0, lit.start).split('\n').length}`, key: `${f} ${nameOf(t, lit) || '(unnamed)'}`, shape });
        }
      }
      const strayCalls = planCalls.filter((h) => !PLAN_CALLS_KEPT[h.key]);
      if (strayCalls.length) {
        bad(`how the work plan's requests are made, written out outside src/engines/registry.js; read planCalls (callsByCommand()) or planToolPrefix (planToolPrefixOf()) there, or add it to PLAN_CALLS_KEPT with the reason: ${strayCalls.map((h) => `${h.at} ${h.key.split(' ')[1]} (${h.shape})`).join('; ')}`);
      } else ok(`how the work plan's requests are made is written out nowhere outside the registry, in ${files.length} files (${planCalls.length} kept on purpose)`);
      eq(Object.keys(PLAN_CALLS_KEPT).filter((k) => !planCalls.some((h) => h.key === k)), [], 'every literal PLAN_CALLS_KEPT names is still there');
      const callSample = blankComments([
        "const A = 'work_plan';",
        "const B = `work_plan_${tool}`;",
        "const C = Object.freeze(['claude']);",
        "const D = new Set(['claude', 'antigravity']);",
        "const E = ['claude'];",
        "// const F = 'work_plan_set_title';",
        "const G = `${prefix}set_title`;",
        "const R = x ? /[`']/.test(y) : n / 2 / 3;",
        "const H = 'work_plan_set_title';",
      ].join('\n'));
      eq([...strings(callSample), ...literals(callSample)].map((lit) => [nameOf(callSample, lit), planCallOf(callSample, lit, known)]).filter(([, s]) => s).map(([n]) => n).sort(),
        ['A', 'B', 'H'], 'the scan finds the server\'s name and prefix written out, after a regular expression with a quote in it too, and none in a comment or made from the prefix');
      const named = blankComments("const BY_COMMAND = Object.freeze(['claude']);\nconst TOOL_ENGINES = new Set(['claude', 'antigravity']);\nconst E = ['claude'];");
      eq(literals(named).map((lit) => nameOf(named, lit) && planCallOf(named, lit, known)).filter(Boolean).length, 2,
        'and a list of one or two engines named for commands or tools, but not one named otherwise');
    }
  }

  /* ── How each engine's conversations make the work plan's requests, against its plugin ── */
  {
    eq(Object.fromEntries(ENGINES.map((d) => [d.id, [d.planCalls, d.planToolPrefix]])),
      { claude: ['command', ''], codex: ['tool', 'work_plan_'], antigravity: ['command', ''], opencode: ['tool', ''] },
      'Claude Code and Antigravity make the work plan\'s requests with a command, Codex and OpenCode with a tool, Codex\'s named after its MCP server');
    eq([registry.callsByCommand('antigravity'), registry.callsByCommand('codex'), registry.callsByCommand('nope'), registry.planToolPrefixOf('codex'), registry.planToolPrefixOf('nope')],
      [true, false, false, 'work_plan_', ''], 'callsByCommand() and planToolPrefixOf() read them, and say a tool and no prefix for what is no engine');
    const given = () => ENGINES.map((d) => ({ ...d, sourceIds: [...d.sourceIds] }));
    const fails = (change, msg, pattern) => {
      const list = given();
      change(list);
      try { check(list); bad(`${msg}: the registry loaded`); } catch (e) { if (pattern.test(e.message)) ok(`${msg} (${e.message})`); else bad(`${msg}: ${e.message}`); }
    };
    fails((l) => { l[3].planCalls = 'mcp'; }, 'a planCalls other than command or tool does not load', /the planCalls of engine opencode is neither "command" nor "tool"/);
    fails((l) => { l[1].planToolPrefix = 'work_plan'; }, 'nor a planToolPrefix that does not end with _', /the planToolPrefix of engine codex is not a lower-case name ending with _/);
    fails((l) => { l[0].planToolPrefix = 'work_plan_'; }, 'nor one given to an engine that runs commands', /engine claude has a planToolPrefix, but its conversations do not call the plan's tools/);
    for (const d of ENGINES) {
      const dir = path.join(root, 'chat', `${d.id}-plugin`, 'agent-work-plan');
      if (!fs.existsSync(dir)) { note(`no work plan plugin for ${d.label} in chat/${d.id}-plugin: how its requests are made was not compared with it`); continue; }
      const scripts = fs.existsSync(path.join(dir, 'hooks', 'steward-relay.js'));
      eq(scripts, d.planCalls === 'command', `${d.label}'s plugin ${d.planCalls === 'command' ? 'has the request scripts' : 'has none of the request scripts'} (hooks/steward-relay.js), as planCalls ${d.planCalls} says`);
      if (!d.planToolPrefix) continue;
      const server = d.planToolPrefix.slice(0, -1);
      let declared = [];
      try { declared = Object.keys(JSON.parse(fs.readFileSync(path.join(dir, '.mcp.json'), 'utf8')).mcpServers || {}); } catch (_) { declared = []; }
      eq(declared.includes(server), true, `${d.label}'s plugin's .mcp.json declares the MCP server ${server} its planToolPrefix names (${declared.join(', ') || 'none'})`);
      let agent = '';
      try { agent = fs.readFileSync(path.join(dir, 'hooks', 'plan_agent.js'), 'utf8'); } catch (_) { agent = ''; }
      const m = /\bconst MCP_SERVER = '([^']*)'/.exec(agent);
      eq(m ? m[1] : null, server, `${d.label}'s plugin's plan_agent.js MCP_SERVER is the server its planToolPrefix names`);
    }
  }

  /* What each table of the agents in the shared scripts should hold, from the registry, by `what` it is in `form`
     (the scripts' extension, "js"): [the table's value as read, the registry's, what it says]. */
  const sortedOf = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  const tables = (t, form) => {
    const bare = ENGINES.find((d) => d.bareKey);
    return {
      [`source_ids.${form} OPENCODE_IDS`]: [t.OPENCODE_IDS, [...registry.sourceIdsOf('opencode')], 'its source ids'],
      [`steward_table.${form} CLAUDE`]: [t.CLAUDE, bare ? bare.sourceIds[0] : '', 'the source id of the engine keyed by session id alone (bareKey)'],
      [`steward_table.${form} OTHER_SOURCES`]: [[...t.OTHER_SOURCES].sort(), ENGINES.filter((d) => !d.bareKey).flatMap((d) => d.sourceIds).sort(), 'the source ids of the other engines'],
      [`steward_table.${form} LABELS`]: [sortedOf(t.LABELS), sortedOf(Object.fromEntries(ENGINES.flatMap((d) => d.sourceIds.map((s) => [s, d.label])))), 'every source id with its engine\'s label'],
      [`agent_states.${form} HOST_SOURCE`]: [sortedOf(t.HOST_SOURCE), sortedOf(Object.fromEntries(ENGINES.filter((d) => d.inHost).map((d) => [d.id, d.sourceIds[0]]))),
        'each engine that runs in the host (inHost) with its first source id'],
      [`hook_runner.${form} HOSTS`]: [t.HOSTS, registry.ids((d) => d.planHooks).slice().sort(), 'the engines whose plan plugin runs the shared hooks (planHooks)'],
      [`supervising.${form} AGENTS`]: [sortedOf(t.AGENTS), sortedOf(Object.fromEntries(ENGINES.map((d) => [d.id, d.label]))), 'every engine id with its label, the agents a supervisor can open'],
    };
  };
  const compare = (want) => {
    for (const [what, [got, expected, says]] of Object.entries(want)) {
      if (JSON.stringify(got) === JSON.stringify(expected)) ok(`${what} says what the registry says: ${says}`);
      else bad(`${what} is ${JSON.stringify(got)} where src/engines/registry.js gives ${JSON.stringify(expected)} (${says})`);
    }
  };

  /* ── The shared scripts' tables of the agents, in their Node form ── */
  {
    const hooks = path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks');
    const names = ['source_ids', 'steward_table', 'agent_states', 'hook_runner', 'supervising'];
    const missing = names.filter((n) => !fs.existsSync(path.join(hooks, `${n}.js`)));
    if (missing.length) note(`no Node form of ${missing.join(', ')} in the Claude Code plugin's hooks: their tables in Node were not compared with the registry`);
    else {
      const body = [
        `const at = (n) => require(require('path').join(${JSON.stringify(hooks)}, n + '.js'));`,
        "const s = at('source_ids'), t = at('steward_table'), a = at('agent_states'), h = at('hook_runner'), u = at('supervising');",
        'process.stdout.write(JSON.stringify({ OPENCODE_IDS: [...s.OPENCODE_IDS], CLAUDE: t.CLAUDE, OTHER_SOURCES: [...t.OTHER_SOURCES],',
        '  LABELS: t.LABELS, HOST_SOURCE: a.HOST_SOURCE, HOSTS: Object.keys(h.HOSTS).sort(), AGENTS: u.AGENTS }));',
      ].join('\n');
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      const r = cp.spawnSync(process.execPath, ['-e', body], { encoding: 'utf8', env: { ...env, ELECTRON_RUN_AS_NODE: '1' } });
      let js = null;
      try { js = JSON.parse(r.stdout); } catch (_) { js = null; }
      if (!js) bad(`the shared scripts' tables in Node could not be read: ${(r.stderr || r.stdout || '').slice(-600)}`);
      else compare(tables(js, 'js'));
    }
  }
};
