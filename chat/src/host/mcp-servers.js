// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Show MCP Servers writes in its output channel (chat/index.js showMcp) for the conversation it is about, the one
 * named or the chat tab in front: for a Codex conversation Codex's servers (src/host/codex-commands.js mcpText), for a
 * Claude Code one its program's (src/host/claude-extras.js mcpText), for an Antigravity one what `agy mcp list` printed
 * on the channel the conversation runs on (the engine's mcpListing, src/antigravity/index.js), as agy printed it, then
 * the names of the servers of agy's enabled plugins and of the conversation's workspace, which `agy mcp list` leaves
 * out, each under a line naming where they come from, and for any other conversation and with none in front OpenCode's: on OpenCode 2 the servers its configuration sets for
 * the conversation's folder (src/host/opencode-store.js serversText), on OpenCode 1 what `opencode mcp list` prints.
 * An Antigravity conversation whose agy cannot list them is told why, and nothing of OpenCode's is read for it.
 *
 * deps:
 *   engineOf(id)                    the engine of conversation `id`
 *   codexText(id), claudeText(id)   the text for a Codex and for a Claude Code conversation
 *   antigravity()                   the Antigravity engine as this window reaches it, or null
 *   cwdOf(id)                       the conversation's folder, '' when not known; folder() the window's first folder
 *   openCode2()                     whether OpenCode 2 or later runs here
 *   savedServers(cwd), mcpList()    OpenCode's: what its configuration sets for `cwd`, and `opencode mcp list`'s text
 *   now()
 *
 * shown(of) resolves { lines, value }: the lines the output channel gets, and what Show MCP Servers resolves with.
 */
const { serversText } = require('./opencode-store');

const ADD_AGY = 'Add a server with `agy mcp add` in a terminal.';
const ADD_OPENCODE = "Add a server with `opencode mcp add` in a terminal, or in OpenCode's configuration file.";
const CANNOT = "Antigravity's MCP servers could not be listed";

const messageOf = (e) => String((e && e.message) || e || 'unknown error');
const text = (v) => (typeof v === 'string' ? v : '');
const one = (value) => ({ lines: [value], value });
const many = (lines) => ({ lines, value: lines.join('\n') });

function createMcpServers(deps) {
  const now = typeof deps.now === 'function' ? deps.now : Date.now;
  const at = () => new Date(now()).toLocaleString();

  /* The lines of the plugins' and the workspace's servers after agy's own listing, none for an engine that gives none. */
  function more(r) {
    const out = [];
    const p = r && r.plugins && typeof r.plugins === 'object' ? r.plugins : null;
    if (p) {
      const servers = Array.isArray(p.servers) ? p.servers : [];
      out.push(`MCP servers of agy's enabled plugins (\`${text(p.command) || 'agy plugin list --json'}\`):`,
        ...(text(p.failed) ? [`(not listed: it ${text(p.failed)})`] : servers.length ? servers.map((s) => `${text(s && s.name)} (plugin ${text(s && s.plugin)})`) : ['(none)']), '');
    }
    const w = r && r.workspace && typeof r.workspace === 'object' ? r.workspace : null;
    if (w) {
      const servers = Array.isArray(w.servers) ? w.servers.map(text).filter(Boolean) : [];
      out.push(`MCP servers of this workspace${text(w.file) ? ` (${text(w.file)})` : ''}:`,
        ...(servers.length ? servers : [text(w.why) ? `(none: ${text(w.why)})` : '(none)']), '');
    }
    return out;
  }

  async function antigravity(id) {
    let engine = null;
    try { engine = deps.antigravity(); } catch (_) { engine = null; }
    if (!engine) return many([`${CANNOT}: Antigravity has not started in this window.`, '', ADD_AGY]);
    if (typeof engine.mcpListing !== 'function') return many([`${CANNOT}: the Antigravity engine here cannot run agy mcp list.`, '', ADD_AGY]);
    let r;
    try { r = await engine.mcpListing({ sessionId: id, cwd: deps.cwdOf(id) }); } catch (e) { return many([`${CANNOT}: ${messageOf(e)}`, '', ADD_AGY]); }
    const command = text(r && r.command) || 'agy mcp list';
    const output = text(r && r.output);
    const failed = text(r && r.failed);
    if (failed) return many([`${CANNOT}: \`${command}\` ${failed}.`, ...(output ? [output] : []), '', ...more(r), ADD_AGY]);
    return many([`$ ${command} (${at()})`, output || '(no output)', '', ...more(r), ADD_AGY]);
  }

  async function shown(of) {
    const engine = of ? deps.engineOf(of) : '';
    if (engine === 'codex') return one(await deps.codexText(of));
    if (engine === 'claude') return one(await deps.claudeText(of));
    if (engine === 'antigravity') return antigravity(of);
    if (deps.openCode2() === true) {
      const cwd = (of && deps.cwdOf(of)) || deps.folder() || '';
      let listed;
      try { listed = serversText(await deps.savedServers(cwd), cwd); } catch (err) { listed = `OpenCode's MCP servers could not be read: ${messageOf(err)}`; }
      return one(listed);
    }
    let listed;
    try { listed = await deps.mcpList(); } catch (e) { listed = `opencode mcp list failed: ${messageOf(e)}`; }
    return { lines: [`$ opencode mcp list (${at()})`, listed || '(no output)', '', ADD_OPENCODE], value: listed };
  }

  return { shown };
}

module.exports = { createMcpServers };
