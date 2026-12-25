// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Agent Files view lists (src/agent-files-view.js): the folders and files Claude Code, Codex, Antigravity and
 * OpenCode read skills, rules, agents, commands and prompts from, and what is in them on this machine.
 *
 * LOCATIONS is where each agent reads them, one row per agent and place, each with the page of the agent's own
 * documentation or the file of its public source that says so; PLUGINS is where each agent keeps the plugins it
 * installed. A place an agent starts reading somewhere else is changed there and nowhere else. The table says where an
 * agent looks, not that it loads a file: settings, precedence and the agent's version decide that.
 *
 * A row:
 *   engine   the agent, by its id in src/engines/registry.js
 *   group    'user', under the home folder, or 'workspace', in a folder of the window's workspace
 *   kind     'skill', 'rule', 'agent', 'command' or 'prompt'
 *   shape    'skills': a folder of skill folders, each with its SKILL.md (one level of folders between them as well,
 *              <folder>/<group>/<skill>/SKILL.md), those whose names start with a dot left out; 'files': a folder of
 *              files ending in `ext`, in its folders too down to `deep` levels, and with `nested` the file of that name
 *              in each of its folders (<folder>/<name>/agent.md); 'file': the files `names` in a folder
 *   at       at(ctx, folder): the folder, for ctx { home, env, platform } and, for a workspace row, the workspace folder
 *   creates  'skill' or 'rule': New Skill or New Rule can make one in this folder (a skills folder; a folder of .md rules)
 *   ruleText what a new rule in this folder starts with, for an agent that needs something there
 *
 * scan(ctx) reads every row and plugin once and gives the groups the view draws: the user group, one for each
 * workspace folder and the plugins. A folder or file that is not there is left out; a 'file' row's folder is listed
 * only for the files of it that are there. Two rows that reach one folder, the same path or one through a symbolic link,
 * give one folder with every agent that reads it, and so for a file two rows reach. A folder or skill that is a symbolic
 * link says where it points. Each item has the description of its front matter (description(), for a skill its
 * SKILL.md's); nothing is watched, the view reads again when it is shown and on Refresh.
 *
 * The changes the view makes: newSkill() (a folder with a SKILL.md that has name and description), newRule() (an
 * empty .md), renameSkill() (the folder, and the name in its SKILL.md with it) and renameFile(). Removing is the view's,
 * through VS Code's trash.
 */
const fs = require('fs');
const path = require('path');
const registry = require('./engines/registry');

/* How many items a folder lists at most, and how much of a file is read for its front matter. */
const MAX_ITEMS = 500;
const HEAD_BYTES = 64 * 1024;
/* A skill's name: lowercase letters, digits and hyphens, at most 64 characters, as Claude Code's skills documentation
   says of the name field (https://code.claude.com/docs/en/skills, Frontmatter reference), which every agent here takes. */
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SKILL_NAME_MAX = 64;
const DESCRIPTION_MAX = 1024;

/* How deep a folder of files that may have folders in it is read. */
const DEEP = 4;
/* What New Rule writes in an Antigravity rules folder: a rule there needs a trigger in its front matter, or it is
   dropped (https://antigravity.google/docs/rules, YAML frontmatter and activation modes: "Every `.md` file inside
   `rules/` must start with YAML frontmatter declaring a valid `trigger`."). */
const ALWAYS_ON = '---\ntrigger: always_on\n---\n\n';

/* Claude Code's configuration folder (https://code.claude.com/docs/en/env-vars, CLAUDE_CONFIG_DIR: "Override the
   configuration directory (default: `~/.claude`)."); on Windows ~ is %USERPROFILE% (settings: "On Windows,
   `~/.claude` means `%USERPROFILE%\.claude`."), which os.homedir() gives. */
const claudeHome = (c) => c.env.CLAUDE_CONFIG_DIR || path.join(c.home, '.claude');
/* Antigravity's folders under ~/.gemini (https://antigravity.google/docs/customization-discovery: "On Windows, `~` is
   your user profile folder, so `~/.gemini/config/` is `%USERPROFILE%\.gemini\config\`."); no variable moves them. */
const gemini = (c, ...p) => path.join(c.home, '.gemini', ...p);
/* Codex's home (https://learn.chatgpt.com/docs/config-file/environment-variables: CODEX_HOME "Sets the root for Codex
   state, including config, auth, logs, sessions, skills, and standalone package metadata.", by default ~/.codex). */
const codexHome = (c) => c.env.CODEX_HOME || path.join(c.home, '.codex');
/* OpenCode's global folder (https://github.com/anomalyco/opencode, packages/util/src/global-roots.ts: "const config =
   process.env.XDG_CONFIG_HOME || (home ? path.join(home, ".config") : undefined)", then opencode in it;
   packages/util/src/global.ts: "config: process.env.OPENCODE_CONFIG_DIR ?? Path.config"). */
const opencodeHome = (c) => c.env.OPENCODE_CONFIG_DIR || path.join(c.env.XDG_CONFIG_HOME || path.join(c.home, '.config'), 'opencode');

const LOCATIONS = Object.freeze([
  /* ── Claude Code (https://code.claude.com/docs/en/<page>) ── */
  // memory, Choose where to put CLAUDE.md files: "`~/.claude/CLAUDE.md`, or `CLAUDE.md` in the directory you set as"
  { engine: 'claude', group: 'user', kind: 'rule', shape: 'file', names: ['CLAUDE.md'], at: (c) => claudeHome(c) },
  // memory, User-level rules: "Personal rules in `~/.claude/rules/` apply to every project on your machine."; read as
  // the project's are, "All `.md` files are discovered recursively"
  { engine: 'claude', group: 'user', kind: 'rule', shape: 'files', ext: '.md', deep: DEEP, at: (c) => path.join(claudeHome(c), 'rules'), creates: 'rule' },
  // skills, Create your first skill: "Save this to `~/.claude/skills/summarize-changes/SKILL.md`:"
  { engine: 'claude', group: 'user', kind: 'skill', shape: 'skills', at: (c) => path.join(claudeHome(c), 'skills'), creates: 'skill' },
  // settings-reference, strictPluginOnlyCustomization: "custom commands from `~/.claude/commands/` and
  // `.claude/commands/`"; skills: "`.claude/commands/frontend/component.md` → `/frontend:component`"
  { engine: 'claude', group: 'user', kind: 'command', shape: 'files', ext: '.md', deep: DEEP, at: (c) => path.join(claudeHome(c), 'commands') },
  // sub-agents, Choose the subagent scope: "Claude Code scans `.claude/agents/` and `~/.claude/agents/` recursively"
  { engine: 'claude', group: 'user', kind: 'agent', shape: 'files', ext: '.md', deep: DEEP, at: (c) => path.join(claudeHome(c), 'agents') },
  // output-styles, Create a custom output style: "* User: `~/.claude/output-styles`" (a style is the system prompt's)
  { engine: 'claude', group: 'user', kind: 'prompt', shape: 'files', ext: '.md', at: (c) => path.join(claudeHome(c), 'output-styles') },
  // memory, Set up a project CLAUDE.md: "A project CLAUDE.md can be stored in either `./CLAUDE.md` or
  // `./.claude/CLAUDE.md`."; How CLAUDE.md files load: "Within each directory, `CLAUDE.local.md` is appended after
  // `CLAUDE.md`"; When Claude Code reads AGENTS.md: "every `AGENTS.md` and `.claude/AGENTS.md` in your working directory"
  { engine: 'claude', group: 'workspace', kind: 'rule', shape: 'file', names: ['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md'], at: (c, f) => f },
  { engine: 'claude', group: 'workspace', kind: 'rule', shape: 'file', names: ['CLAUDE.md', 'AGENTS.md'], at: (c, f) => path.join(f, '.claude') },
  // memory, Set up rules: "All `.md` files are discovered recursively, so you can organize rules into subdirectories"
  { engine: 'claude', group: 'workspace', kind: 'rule', shape: 'files', ext: '.md', deep: DEEP, at: (c, f) => path.join(f, '.claude', 'rules'), creates: 'rule' },
  // skills, Load skills in monorepos and subdirectories: "Claude Code loads project skills from `.claude/skills/` in
  // the directory where you start it"
  { engine: 'claude', group: 'workspace', kind: 'skill', shape: 'skills', at: (c, f) => path.join(f, '.claude', 'skills'), creates: 'skill' },
  // skills, How a skill gets its command name: "`.claude/commands/deploy.md` → `/deploy`"
  { engine: 'claude', group: 'workspace', kind: 'command', shape: 'files', ext: '.md', deep: DEEP, at: (c, f) => path.join(f, '.claude', 'commands') },
  // sub-agents, Choose the subagent scope: "every `.claude/agents/` between there and the repository root is scanned"
  { engine: 'claude', group: 'workspace', kind: 'agent', shape: 'files', ext: '.md', deep: DEEP, at: (c, f) => path.join(f, '.claude', 'agents') },
  // output-styles: "Project output styles load from every `.claude/output-styles/` between the working directory and
  // the repository root."
  { engine: 'claude', group: 'workspace', kind: 'prompt', shape: 'files', ext: '.md', at: (c, f) => path.join(f, '.claude', 'output-styles') },

  /* ── Codex (https://learn.chatgpt.com/docs/<page>, the source at https://github.com/openai/codex) ── */
  // agent-configuration/agents-md: "In your Codex home directory (defaults to `~/.codex`, unless you set
  // `CODEX_HOME`), Codex reads `AGENTS.override.md` if it exists. Otherwise, Codex reads `AGENTS.md`."
  { engine: 'codex', group: 'user', kind: 'rule', shape: 'file', names: ['AGENTS.override.md', 'AGENTS.md'], at: (c) => codexHome(c) },
  // build-skills: "`USER` | `$HOME/.agents/skills`"
  { engine: 'codex', group: 'user', kind: 'skill', shape: 'skills', at: (c) => path.join(c.home, '.agents', 'skills'), creates: 'skill' },
  // codex-rs/ext/skills/src/host_roots.rs: "// Deprecated user skills location (`$CODEX_HOME/skills`), kept for backward"
  { engine: 'codex', group: 'user', kind: 'skill', shape: 'skills', at: (c) => path.join(codexHome(c), 'skills') },
  // agent-configuration/subagents: "add standalone TOML files under `~/.codex/agents/` for personal agents or
  // `.codex/agents/` for project-scoped agents."; codex-rs/agent-roles/src/discovery.rs walks its folders for .toml
  { engine: 'codex', group: 'user', kind: 'agent', shape: 'files', ext: '.toml', deep: DEEP, at: (c) => path.join(codexHome(c), 'agents') },
  // agent-configuration/rules, the rules of which commands run unasked, in Starlark: "Codex scans `rules/` under every
  // active config layer at startup"; "the user layer at `~/.codex/rules/`."
  { engine: 'codex', group: 'user', kind: 'rule', shape: 'files', ext: '.rules', at: (c) => path.join(codexHome(c), 'rules') },
  // custom-prompts, deprecated: "Codex scans only the top-level Markdown files in that folder", ~/.codex/prompts
  { engine: 'codex', group: 'user', kind: 'prompt', shape: 'files', ext: '.md', at: (c) => path.join(codexHome(c), 'prompts') },
  // agent-configuration/agents-md: "In each directory along the path, it checks for `AGENTS.override.md`, then
  // `AGENTS.md`, then any fallback names in `project_doc_fallback_filenames`."
  { engine: 'codex', group: 'workspace', kind: 'rule', shape: 'file', names: ['AGENTS.override.md', 'AGENTS.md'], at: (c, f) => f },
  // build-skills: "For repositories, Codex scans `.agents/skills` in every directory from your current working
  // directory up to the repository root."
  { engine: 'codex', group: 'workspace', kind: 'skill', shape: 'skills', at: (c, f) => path.join(f, '.agents', 'skills'), creates: 'skill' },
  // codex-rs/ext/skills/src/host_roots.rs, each project .codex folder: "config_folder.join(SKILLS_DIR_NAME),"
  { engine: 'codex', group: 'workspace', kind: 'skill', shape: 'skills', at: (c, f) => path.join(f, '.codex', 'skills') },
  // agent-configuration/subagents: "`.codex/agents/` for project-scoped agents."
  { engine: 'codex', group: 'workspace', kind: 'agent', shape: 'files', ext: '.toml', deep: DEEP, at: (c, f) => path.join(f, '.codex', 'agents') },
  // agent-configuration/rules: "Project-local rules under `<repo>/.codex/rules/` load only when the project `.codex/`
  // layer is trusted."
  { engine: 'codex', group: 'workspace', kind: 'rule', shape: 'files', ext: '.rules', at: (c, f) => path.join(f, '.codex', 'rules') },

  /* ── Antigravity, the agy program (https://antigravity.google/docs/<page>) ── */
  // customization-discovery: "To use a personal skill in both the Antigravity App and the Antigravity CLI, put it in
  // `~/.gemini/config/skills/`."
  { engine: 'antigravity', group: 'user', kind: 'skill', shape: 'skills', at: (c) => gemini(c, 'config', 'skills'), creates: 'skill' },
  // customization-discovery: "The Antigravity CLI also loads skills from `~/.gemini/antigravity-cli/skills/` and
  // `~/.gemini/skills/`, which the Antigravity App doesn't read."
  { engine: 'antigravity', group: 'user', kind: 'skill', shape: 'skills', at: (c) => gemini(c, 'antigravity-cli', 'skills'), creates: 'skill' },
  { engine: 'antigravity', group: 'user', kind: 'skill', shape: 'skills', at: (c) => gemini(c, 'skills'), creates: 'skill' },
  // customization-discovery: "Your personal `~/.agents/skills/` folder (for skills only; `~/.gemini/config/skills/`
  // wins on name conflicts)."
  { engine: 'antigravity', group: 'user', kind: 'skill', shape: 'skills', at: (c) => path.join(c.home, '.agents', 'skills'), creates: 'skill' },
  // rules (CLI tab): "**Global rules**: `~/.gemini/AGENTS.md`, `~/.gemini/GEMINI.md`, `~/.gemini/config/AGENTS.md`,
  // `~/.gemini/config/GEMINI.md`, or `~/.gemini/config/rules/*.md`."; "Antigravity scans only immediate `.md` children"
  { engine: 'antigravity', group: 'user', kind: 'rule', shape: 'file', names: ['AGENTS.md', 'GEMINI.md'], at: (c) => gemini(c) },
  { engine: 'antigravity', group: 'user', kind: 'rule', shape: 'file', names: ['AGENTS.md', 'GEMINI.md'], at: (c) => gemini(c, 'config') },
  { engine: 'antigravity', group: 'user', kind: 'rule', shape: 'files', ext: '.md', at: (c) => gemini(c, 'config', 'rules'), creates: 'rule', ruleText: ALWAYS_ON },
  // cli/commands/agents: "The CLI scans `.agents/agents/` and `~/.gemini/config/agents/` one level deep for `<name>.md`
  // and `<name>/agent.md` files."
  { engine: 'antigravity', group: 'user', kind: 'agent', shape: 'files', ext: '.md', nested: 'agent.md', at: (c) => gemini(c, 'config', 'agents') },
  // migration/workflows-to-skills, the deprecated Markdown workflows, each run as /<name>: "Scans both global
  // (`~/.gemini/config/global_workflows/` and `~/.gemini/config/workflows/`) and workspace-level (`.agents/workflows/`)"
  { engine: 'antigravity', group: 'user', kind: 'command', shape: 'files', ext: '.md', at: (c) => gemini(c, 'config', 'global_workflows') },
  { engine: 'antigravity', group: 'user', kind: 'command', shape: 'files', ext: '.md', at: (c) => gemini(c, 'config', 'workflows') },
  // customization-discovery: "At each level, it reads `AGENTS.md`, `GEMINI.md`, and the `.agents/` folder."; skills:
  // "Antigravity defaults to `.agents/skills`, but still maintains backward compatibility for `.agent/skills`."
  { engine: 'antigravity', group: 'workspace', kind: 'skill', shape: 'skills', at: (c, f) => path.join(f, '.agents', 'skills'), creates: 'skill' },
  { engine: 'antigravity', group: 'workspace', kind: 'skill', shape: 'skills', at: (c, f) => path.join(f, '.agent', 'skills') },
  // rules, Directory-scoped rules: "You can place an `AGENTS.md` or `GEMINI.md` file—or a `.agents/rules/`
  // directory—in your workspace folder"; "`<dir>/.agents/AGENTS.md` or `<dir>/.agents/GEMINI.md`";
  // "`<dir>/.agents/rules/*.md` _(and legacy `<dir>/.agent/rules/*.md`)_"
  { engine: 'antigravity', group: 'workspace', kind: 'rule', shape: 'file', names: ['AGENTS.md', 'GEMINI.md'], at: (c, f) => f },
  { engine: 'antigravity', group: 'workspace', kind: 'rule', shape: 'file', names: ['AGENTS.md', 'GEMINI.md'], at: (c, f) => path.join(f, '.agents') },
  { engine: 'antigravity', group: 'workspace', kind: 'rule', shape: 'files', ext: '.md', at: (c, f) => path.join(f, '.agents', 'rules'), creates: 'rule', ruleText: ALWAYS_ON },
  { engine: 'antigravity', group: 'workspace', kind: 'rule', shape: 'files', ext: '.md', at: (c, f) => path.join(f, '.agent', 'rules') },
  // subagents (CLI tab): "**Workspace agents**: `.agents/agents/<name>.md` or `.agents/agents/<name>/agent.md`"
  { engine: 'antigravity', group: 'workspace', kind: 'agent', shape: 'files', ext: '.md', nested: 'agent.md', at: (c, f) => path.join(f, '.agents', 'agents') },
  // migration/workflows-to-skills: "If both `.agents/skills/deploy/` and `.agents/workflows/deploy.md` exist,
  // Antigravity executes the skill."
  { engine: 'antigravity', group: 'workspace', kind: 'command', shape: 'files', ext: '.md', at: (c, f) => path.join(f, '.agents', 'workflows') },

  /* ── OpenCode (https://opencode.ai/docs/<page>, the source at https://github.com/anomalyco/opencode) ── */
  // instructions: "OpenCode loads the global file followed by every `AGENTS.md` from the current workspace directory
  // toward the home directory."; "Without a global / `~/.config/opencode/AGENTS.md`, it reads `~/.claude/CLAUDE.md`."
  { engine: 'opencode', group: 'user', kind: 'rule', shape: 'file', names: ['AGENTS.md'], at: (c) => opencodeHome(c) },
  { engine: 'opencode', group: 'user', kind: 'rule', shape: 'file', names: ['CLAUDE.md'], at: (c) => path.join(c.home, '.claude') },
  // skills: "Files named exactly `SKILL.md` can be nested in grouping directories, such as `skills/git-release/SKILL.md`";
  // packages/core/src/config/plugin/skill.ts, besides the skill folders of its own: "const directories =
  // [...roots.claude, ...roots.agents].map((root) => path.join(root, "skills"))", ~/.claude and ~/.agents
  { engine: 'opencode', group: 'user', kind: 'skill', shape: 'skills', at: (c) => path.join(opencodeHome(c), 'skills'), creates: 'skill' },
  { engine: 'opencode', group: 'user', kind: 'skill', shape: 'skills', at: (c) => path.join(opencodeHome(c), 'skill') },
  { engine: 'opencode', group: 'user', kind: 'skill', shape: 'skills', at: (c) => path.join(c.home, '.claude', 'skills'), creates: 'skill' },
  { engine: 'opencode', group: 'user', kind: 'skill', shape: 'skills', at: (c) => path.join(c.home, '.agents', 'skills'), creates: 'skill' },
  // agents: "V1 agent files may use `agent/`, `agents/`, `mode/`, or `modes/`. V2 still discovers all four
  // directories." (agent and agents read with their folders, mode and modes only at the top)
  { engine: 'opencode', group: 'user', kind: 'agent', shape: 'files', ext: '.md', deep: DEEP, at: (c) => path.join(opencodeHome(c), 'agents') },
  { engine: 'opencode', group: 'user', kind: 'agent', shape: 'files', ext: '.md', deep: DEEP, at: (c) => path.join(opencodeHome(c), 'agent') },
  { engine: 'opencode', group: 'user', kind: 'agent', shape: 'files', ext: '.md', at: (c) => path.join(opencodeHome(c), 'modes') },
  { engine: 'opencode', group: 'user', kind: 'agent', shape: 'files', ext: '.md', at: (c) => path.join(opencodeHome(c), 'mode') },
  // commands: "Put global commands in `~/.config/opencode/commands/` and project commands in `.opencode/commands/`."
  { engine: 'opencode', group: 'user', kind: 'command', shape: 'files', ext: '.md', deep: DEEP, at: (c) => path.join(opencodeHome(c), 'commands') },
  { engine: 'opencode', group: 'user', kind: 'command', shape: 'files', ext: '.md', deep: DEEP, at: (c) => path.join(opencodeHome(c), 'command') },
  // instructions: "In any directory without an `AGENTS.md`, OpenCode reads `CLAUDE.md` instead."
  { engine: 'opencode', group: 'workspace', kind: 'rule', shape: 'file', names: ['AGENTS.md', 'CLAUDE.md'], at: (c, f) => f },
  // skills: "For project sources, OpenCode searches from the current directory to the filesystem root and includes
  // matching directories at every level.": .opencode/skills (and skill), .claude/skills and .agents/skills
  { engine: 'opencode', group: 'workspace', kind: 'skill', shape: 'skills', at: (c, f) => path.join(f, '.opencode', 'skills'), creates: 'skill' },
  { engine: 'opencode', group: 'workspace', kind: 'skill', shape: 'skills', at: (c, f) => path.join(f, '.opencode', 'skill') },
  { engine: 'opencode', group: 'workspace', kind: 'skill', shape: 'skills', at: (c, f) => path.join(f, '.claude', 'skills'), creates: 'skill' },
  { engine: 'opencode', group: 'workspace', kind: 'skill', shape: 'skills', at: (c, f) => path.join(f, '.agents', 'skills'), creates: 'skill' },
  // agents: "OpenCode discovers project `.opencode` directories from the current directory to the filesystem root."
  { engine: 'opencode', group: 'workspace', kind: 'agent', shape: 'files', ext: '.md', deep: DEEP, at: (c, f) => path.join(f, '.opencode', 'agents') },
  { engine: 'opencode', group: 'workspace', kind: 'agent', shape: 'files', ext: '.md', deep: DEEP, at: (c, f) => path.join(f, '.opencode', 'agent') },
  { engine: 'opencode', group: 'workspace', kind: 'agent', shape: 'files', ext: '.md', at: (c, f) => path.join(f, '.opencode', 'modes') },
  { engine: 'opencode', group: 'workspace', kind: 'agent', shape: 'files', ext: '.md', at: (c, f) => path.join(f, '.opencode', 'mode') },
  // commands: "Put global commands in `~/.config/opencode/commands/` and project commands in `.opencode/commands/`."
  { engine: 'opencode', group: 'workspace', kind: 'command', shape: 'files', ext: '.md', deep: DEEP, at: (c, f) => path.join(f, '.opencode', 'commands') },
  { engine: 'opencode', group: 'workspace', kind: 'command', shape: 'files', ext: '.md', deep: DEEP, at: (c, f) => path.join(f, '.opencode', 'command') },
]);

/* A JSON file's value, or null. */
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };
const strings = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/*
 * Claude Code's installed plugins (https://code.claude.com/docs/en/plugins/loading, Find plugins on disk): the root
 * "is `~/.claude/plugins` unless you set" CLAUDE_CODE_PLUGIN_CACHE_DIR; "`installed_plugins.json` records each install
 * with its `scope`, `installPath`, and `version`"; a relative-path plugin of a marketplace added from a local path
 * "loads in place from its path inside the marketplace folder", the marketplace's installLocation in
 * known_marketplaces.json. In a plugin (plugins/manifest-reference, plugins/components): skills/<name>/SKILL.md, to
 * which the manifest's `skills` "Adds"; commands/ and agents/, read with their folders, and output-styles/, each of
 * which the manifest's commands, agents and outputStyles "Replaces".
 */
function claudePlugins(c) {
  const root = c.env.CLAUDE_CODE_PLUGIN_CACHE_DIR || path.join(claudeHome(c), 'plugins');
  const installed = json(path.join(root, 'installed_plugins.json'));
  const markets = json(path.join(root, 'known_marketplaces.json')) || {};
  const all = isObj(installed) && isObj(installed.plugins) ? installed.plugins : {};
  const out = [];
  for (const id of Object.keys(all).sort()) {
    const at = id.lastIndexOf('@');
    const name = at > 0 ? id.slice(0, at) : id;
    const market = at > 0 ? markets[id.slice(at + 1)] : null;
    let dir = '';
    if (isObj(market) && isObj(market.source) && market.source.source === 'directory' && typeof market.installLocation === 'string') {
      const listed = json(path.join(market.installLocation, '.claude-plugin', 'marketplace.json'));
      const entry = isObj(listed) && Array.isArray(listed.plugins) ? listed.plugins.find((p) => isObj(p) && p.name === name && typeof p.source === 'string') : null;
      if (entry) dir = path.resolve(market.installLocation, entry.source);
    }
    if (!dir) {
      const rec = [].concat(all[id]).find((e) => isObj(e) && typeof e.installPath === 'string');
      dir = rec ? rec.installPath : '';
    }
    if (!dir || !isDir(dir)) continue;
    const manifest = json(path.join(dir, '.claude-plugin', 'plugin.json')) || {};
    const under = (v, dflt) => { const given = strings(v).map((p) => path.resolve(dir, p)); return given.length ? given : [path.join(dir, dflt)]; };
    const folders = [path.join(dir, 'skills'), ...strings(manifest.skills).map((p) => path.resolve(dir, p))].map((d) => ({ kind: 'skill', shape: 'skills', dir: d }))
      .concat(under(manifest.commands, 'commands').map((d) => ({ kind: 'command', shape: 'files', ext: '.md', deep: DEEP, dir: d })))
      .concat(under(manifest.agents, 'agents').map((d) => ({ kind: 'agent', shape: 'files', ext: '.md', deep: DEEP, dir: d })))
      .concat(under(manifest.outputStyles, 'output-styles').map((d) => ({ kind: 'prompt', shape: 'files', ext: '.md', dir: d })));
    out.push({ id, name: typeof manifest.name === 'string' && manifest.name ? manifest.name : name, root: dir, folders });
  }
  return out;
}

/* `a` and `b` as version numbers, dot by dot: below 0 when `a` is the lower. */
const byVersion = (a, b) => {
  const pa = a.split(/[.+-]/), pb = b.split(/[.+-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || '0', y = pb[i] || '0';
    const d = /^\d+$/.test(x) && /^\d+$/.test(y) ? Number(x) - Number(y) : x.localeCompare(y);
    if (d) return d;
  }
  return 0;
};

/*
 * Codex's installed plugins (https://developers.openai.com/plugins/build/plugins: "ChatGPT installs plugins into
 * `~/.codex/plugins/cache/$MARKETPLACE_NAME/$PLUGIN_NAME/$VERSION/`. For local plugins, `$VERSION` is `local`"), the one
 * in use the local one, else the highest version (codex-rs/core-plugin-common/src/installed.rs). Its manifest is
 * plugin.json, else .codex-plugin/, .claude-plugin/ or .cursor-plugin/plugin.json
 * (codex-rs/exec-server-protocol/src/protocol.rs); its skills are in the manifest's `skills`, else skills/, and the
 * commands of a plugin of the older format become skills in .codex-plugin/migrated-command-skills/
 * (codex-rs/utils/plugins/src/lib.rs: "const MIGRATED_COMMAND_SKILLS_DIR: &str = "migrated-command-skills";").
 */
function codexPlugins(c) {
  const root = path.join(codexHome(c), 'plugins', 'cache');
  const out = [];
  for (const market of entries(root)) {
    for (const plugin of entries(path.join(root, market))) {
      const versions = entries(path.join(root, market, plugin)).filter((v) => isDir(path.join(root, market, plugin, v)));
      const version = versions.includes('local') ? 'local' : versions.sort(byVersion).pop();
      if (!version) continue;
      const dir = path.join(root, market, plugin, version);
      const file = [path.join(dir, 'plugin.json'), path.join(dir, '.codex-plugin', 'plugin.json'), path.join(dir, '.claude-plugin', 'plugin.json'),
        path.join(dir, '.cursor-plugin', 'plugin.json')].find(isFile);
      const manifest = (file && json(file)) || {};
      const given = strings(manifest.skills).map((p) => path.resolve(dir, p));
      const folders = (given.length ? given : [path.join(dir, 'skills')]).concat(path.join(dir, '.codex-plugin', 'migrated-command-skills'))
        .map((d) => ({ kind: 'skill', shape: 'skills', dir: d }));
      out.push({ id: `${plugin}@${market}`, name: typeof manifest.name === 'string' && manifest.name ? manifest.name : plugin, root: dir, folders });
    }
  }
  return out;
}

/*
 * Antigravity's installed plugins (https://antigravity.google/docs/build-plugins: "Installed plugins are unpacked into a
 * read-only plugin directory (`~/.gemini/config/plugins/<plugin-name>`) that is replaced when the plugin updates."),
 * each a folder with a plugin.json in it or in its .antigravity-plugin/ or .gemini-plugin/ folder
 * (customization-discovery, If a customization doesn't load). In one: skills/<skill-name>/SKILL.md and the folders of
 * the manifest's `skills`; agents/<agent-name>.md or agents/<agent-name>/agent.md; rules/, whose AGENTS.md or GEMINI.md
 * is always on.
 */
function antigravityPlugins(c) {
  const root = gemini(c, 'config', 'plugins');
  const out = [];
  for (const n of entries(root)) {
    const dir = path.join(root, n);
    if (!isDir(dir)) continue;
    const file = [path.join(dir, '.antigravity-plugin', 'plugin.json'), path.join(dir, 'plugin.json'), path.join(dir, '.gemini-plugin', 'plugin.json')].find(isFile);
    if (!file) continue;
    const manifest = json(file) || {};
    const folders = [path.join(dir, 'skills'), ...strings(manifest.skills).map((p) => path.resolve(dir, p))].map((d) => ({ kind: 'skill', shape: 'skills', dir: d }))
      .concat([{ kind: 'agent', shape: 'files', ext: '.md', nested: 'agent.md', dir: path.join(dir, 'agents') }, { kind: 'rule', shape: 'files', ext: '.md', dir: path.join(dir, 'rules') }]);
    out.push({ id: n, name: typeof manifest.name === 'string' && manifest.name ? manifest.name : n, root: dir, folders });
  }
  return out;
}

/* Where each agent keeps the plugins it installed: list(ctx) gives [{ id, name, root, folders: [{ kind, shape, dir,
   ext, deep, nested }] }]. */
const PLUGINS = Object.freeze([
  { engine: 'claude', list: claudePlugins },
  { engine: 'codex', list: codexPlugins },
  { engine: 'antigravity', list: antigravityPlugins },
]);

/* ── reading ── */

const fold = (p, platform) => (platform === 'win32' || platform === 'darwin' ? p.toLowerCase() : p);
const statOr = (p) => { try { return fs.statSync(p); } catch (_) { return null; } };
const lstatOr = (p) => { try { return fs.lstatSync(p); } catch (_) { return null; } };
const realOr = (p) => { try { return fs.realpathSync.native(p); } catch (_) { return p; } };
const isDir = (p) => { const s = statOr(p); return !!s && s.isDirectory(); };
const isFile = (p) => { const s = statOr(p); return !!s && s.isFile(); };
const entries = (d) => { try { return fs.readdirSync(d).sort((a, b) => a.localeCompare(b)); } catch (_) { return []; } };
/* What one scan keeps: the paths it resolved, so that realOr() of one asked for again gives what it gave the first
   time without resolving it again, and the stat of each item's file as it was listed. */
const memo = () => ({ real: new Map(), stats: new Map() });
const realIn = (m, p) => { let r = m.real.get(p); if (r === undefined) { r = realOr(p); m.real.set(p, r); } return r; };
/* Where `p` points when it is a symbolic link, else ''. */
const linkOf = (p, m) => { const s = lstatOr(p); return s && s.isSymbolicLink() ? realIn(m, p) : ''; };
/* The stat of `p` when it is a file, else null. */
const fileStat = (p) => { const s = statOr(p); return s && s.isFile() ? s : null; };

/* How much of a file is read first; the rest of HEAD_BYTES only when what it is read for is not in that. */
const FIRST_BYTES = 8 * 1024;
/* The buffer head() reads into, made once: the reads are synchronous, so one at a time. */
let headBuf = null;

/*
 * The first HEAD_BYTES of a file, as text; '' when it cannot be read. It reads FIRST_BYTES first and stops there when
 * the file is no longer or `enough(text)` says so, `text` the whole lines of that start.
 */
function head(file, enough = () => false) {
  let fd = null;
  try {
    fd = fs.openSync(file, 'r');
    const buf = headBuf || (headBuf = Buffer.allocUnsafe(HEAD_BYTES));
    let n = fs.readSync(fd, buf, 0, FIRST_BYTES, 0);
    if (n === FIRST_BYTES) {
      const start = buf.toString('utf8', 0, buf.lastIndexOf(10, n - 1) + 1);
      if (enough(start)) return start;
      for (let got = n; n < HEAD_BYTES && got > 0; n += got) got = fs.readSync(fd, buf, n, HEAD_BYTES - n, n);
    }
    return buf.toString('utf8', 0, n);
  } catch (_) { return ''; } finally { if (fd !== null) { try { fs.closeSync(fd); } catch (_) { /* closed */ } } }
}

const NAME_KEY = /^name:(\s|$)/;
const DESCRIPTION_KEY = /^description:(\s|$)/;
const TABLE_LINE = /^\s*\[/;

/*
 * The lines of the front matter of `s` (a text without its byte order mark), between the line --- that opens it and
 * the first line --- or ... alone that ends it, as `s.split(/\r?\n/)` gives them; null without front matter. Only that
 * part of `s` is split.
 */
function fenced(s) {
  if (!s.startsWith('---')) return null;
  const from = s[3] === '\n' ? 4 : s[3] === '\r' && s[4] === '\n' ? 5 : -1;
  if (from < 0) return null;
  for (let at = from - 1; ;) {
    const a = s.indexOf('\n---', at), b = s.indexOf('\n...', at);
    /* k is the line end before the closing line: from - 1, the opening line's own, when no line is between them. */
    const k = a < 0 ? b : b < 0 ? a : Math.min(a, b);
    if (k < 0) return null;
    const e = k + 4;
    if (e === s.length || s[e] === '\n' || (s[e] === '\r' && s[e + 1] === '\n')) {
      return k < from ? [] : s.slice(from, s[k - 1] === '\r' ? k - 1 : k).split(/\r?\n/);
    }
    at = k + 1;
  }
}

/*
 * The front matter of a Markdown file's text: { name, description } as strings, '' for one it does not give, and
 * `lines`, the front matter's lines with the index of the first in the text's lines (`from`), or null without front
 * matter. Read as YAML's top-level keys are: a quoted value, a plain one with the more indented lines under it, or a
 * block (| or >) of the indented lines under it. Only the front matter is split into lines, not the text after it.
 */
function frontMatter(text) {
  const t = String(text || '');
  const s = t.charCodeAt(0) === 0xFEFF ? t.slice(1) : t;
  const none = { name: '', description: '', lines: null };
  const lines = fenced(s);
  if (!lines) return none;
  const value = (key, re) => {
    const i = lines.findIndex((l) => re.test(l));
    if (i < 0) return '';
    const first = lines[i].slice(key.length + 1).trim();
    const more = [];
    for (let j = i + 1; j < lines.length && /^\s+\S/.test(lines[j]); j++) more.push(lines[j].trim());
    if (/^[>|][-+]?$/.test(first)) return more.join(first[0] === '|' ? '\n' : ' ').trim();
    const q = /^"((?:[^"\\]|\\.)*)"$/.exec(first);
    if (q) { try { return JSON.parse(`"${q[1]}"`); } catch (_) { return q[1]; } }
    const sq = /^'((?:[^']|'')*)'$/.exec(first);
    if (sq) return sq[1].replace(/''/g, "'");
    return [first.replace(/\s+#.*$/, ''), ...more].join(' ').trim();
  };
  return { name: value('name', NAME_KEY), description: value('description', DESCRIPTION_KEY), lines: { from: 1, count: lines.length } };
}

/* `text` with the value of its front matter's top-level name set to `name`, in the quotes it had; the same text when
   it has no front matter or no name in it. */
function withName(text, name) {
  const t = String(text || '');
  const fm = frontMatter(t);
  if (!fm.lines) return t;
  const eol = /\r\n/.test(t) ? '\r\n' : '\n';
  const bom = t.startsWith('\uFEFF') ? '\uFEFF' : '';
  const all = t.replace(/^\uFEFF/, '').split(/\r?\n/);
  const at = all.findIndex((l, i) => i >= fm.lines.from && i < fm.lines.from + fm.lines.count && NAME_KEY.test(l));
  if (at < 0) return t;
  const old = all[at].slice(5).trim();
  const quote = old.startsWith('"') ? '"' : old.startsWith("'") ? "'" : '';
  all[at] = `name: ${quote}${name}${quote}`;
  return bom + all.join(eol);
}

/* A Codex agent file's top-level description (description = "..." or '...'), '' for none. */
function tomlDescription(text) {
  for (const l of String(text || '').split(/\r?\n/)) {
    if (TABLE_LINE.test(l)) break;
    const d = /^description\s*=\s*"((?:[^"\\]|\\.)*)"\s*(#.*)?$/.exec(l);
    if (d) { try { return JSON.parse(`"${d[1]}"`); } catch (_) { return d[1]; } }
    const s = /^description\s*=\s*'([^']*)'\s*(#.*)?$/.exec(l);
    if (s) return s[1];
  }
  return '';
}

/* Whether the start of a file, its whole lines, has what its description is read from: for Markdown, front matter
   that ends there or none at all; for TOML, the description or the first table. */
const mdEnough = (t) => { const s = t.charCodeAt(0) === 0xFEFF ? t.slice(1) : t; return !/^---\r?\n/.test(s) || fenced(s) !== null; };
const tomlEnough = (t) => tomlDescription(t) !== '' || t.split(/\r?\n/).some((l) => TABLE_LINE.test(l));

/* The description an item's hover gives: its front matter's, or for a .toml agent its description. */
const description = (file) => (/\.toml$/i.test(file) ? tomlDescription(head(file, tomlEnough)) : /\.md$/i.test(file) ? frontMatter(head(file, mdEnough)).description : '');

/* The skills of skills folder `dir`: [{ name, dir, file, st }], a skill folder one level down too; `st` the SKILL.md's
   stat. */
function skillsIn(dir) {
  const out = [];
  for (const n of entries(dir)) {
    const p = path.join(dir, n);
    if (n.startsWith('.') || !isDir(p)) continue;
    const st = fileStat(path.join(p, 'SKILL.md'));
    if (st) { out.push({ name: n, dir: p, file: path.join(p, 'SKILL.md'), st }); continue; }
    for (const m of entries(p)) {
      const q = path.join(p, m);
      const sq = !m.startsWith('.') && isDir(q) ? fileStat(path.join(q, 'SKILL.md')) : null;
      if (sq) out.push({ name: path.join(n, m), dir: q, file: path.join(q, 'SKILL.md'), st: sq });
    }
    if (out.length >= MAX_ITEMS) break;
  }
  return out.slice(0, MAX_ITEMS);
}

/* The files of folder `dir` that end in `ext`, in its folders too down to `deep` levels, and with `nested` the file of
   that name in each of its folders (<folder>/agent.md): [{ name, file, st }], name the path under `dir`, st its stat. */
function filesIn(dir, ext, deep = 1, nested = '') {
  const out = [];
  const walk = (d, rel, level) => {
    for (const n of entries(d)) {
      if (out.length >= MAX_ITEMS) return;
      const p = path.join(d, n);
      const st = statOr(p);
      if (!st) continue;
      if (st.isFile() && n.toLowerCase().endsWith(ext)) out.push({ name: path.join(rel, n), file: p, st });
      else if (st.isDirectory() && level < deep) walk(p, path.join(rel, n), level + 1);
      else if (st.isDirectory() && nested && level === 1) { const sn = fileStat(path.join(p, nested)); if (sn) out.push({ name: path.join(n, nested), file: path.join(p, nested), st: sn }); }
    }
  };
  walk(dir, '', 1);
  return out;
}

/* The items of one row's folder: [{ name, file, dir, st }], `dir` a skill's folder, `st` the file's stat. */
function itemsOf(row, dir) {
  if (row.shape === 'skills') return skillsIn(dir).map((s) => ({ name: s.name, file: s.file, dir: s.dir, st: s.st }));
  if (row.shape === 'files') return filesIn(dir, row.ext || '.md', row.deep || 1, row.nested || '').map((f) => ({ name: f.name, file: f.file, dir: '', st: f.st }));
  return (row.names || []).map((n) => path.join(dir, n)).map((f) => ({ name: path.basename(f), file: f, dir: '', st: fileStat(f) })).filter((x) => x.st);
}

/* The agents that read something, in the registry's order, without the same one twice. */
const enginesOf = (readers) => registry.ENGINES.map((d) => d.id).filter((id) => readers.some((r) => r.engine === id));

/*
 * The folders of `places` ([{ row, dir }]), those reaching one folder merged: [{ path, paths, real, link, readers,
 * creates, items }], each item { name, file, dir, link, readers, plugin }. `plugin` names the plugin of a plugin's
 * folder; `m` is the scan's memo(), which keeps each item file's stat.
 */
function gather(places, platform, plugin, m) {
  const byReal = new Map();
  for (const { row, dir } of places) {
    if (!dir || !isDir(dir)) continue;
    const real = realIn(m, dir);
    const key = fold(real, platform);
    let f = byReal.get(key);
    if (!f) {
      f = { path: dir, paths: [], real, link: linkOf(dir, m), readers: [], creates: '', ruleText: '', items: new Map(), fileOnly: true, plugin };
      byReal.set(key, f);
    }
    if (!f.paths.includes(dir)) f.paths.push(dir);
    f.readers.push({ engine: row.engine, kind: row.kind, path: dir });
    if (row.shape !== 'file') f.fileOnly = false;
    if (row.creates && !f.creates) { f.creates = row.creates; f.ruleText = row.ruleText || ''; }
    for (const it of itemsOf(row, dir)) {
      m.stats.set(it.file, it.st);
      const k = fold(realIn(m, it.dir || it.file), platform);
      let x = f.items.get(k);
      if (!x) {
        x = { name: it.name, file: it.file, dir: it.dir, kind: row.kind, link: linkOf(it.dir || it.file, m), readers: [], plugin };
        f.items.set(k, x);
      }
      if (!x.readers.some((r) => r.engine === row.engine)) x.readers.push({ engine: row.engine, kind: row.kind });
    }
  }
  const out = [];
  for (const f of byReal.values()) {
    if (f.fileOnly && !f.items.size) continue;
    const items = [...f.items.values()].sort((a, b) => a.name.localeCompare(b.name));
    for (const it of items) it.engines = enginesOf(it.readers);
    out.push({ path: f.path, paths: f.paths, real: f.real, link: f.link, readers: f.readers, engines: enginesOf(f.readers), creates: f.creates, ruleText: f.ruleText,
      plugin: f.plugin, items });
  }
  return out;
}

/*
 * The descriptions the last scan gave, by file: { dev, ino, mtimeMs, size, description }, so that a file whose stat
 * the scan finds as it was is not opened again. A file changed with its time and size as they were keeps the
 * description it had until it is next changed; the description is only shown, so that is all it costs. Each scan keeps
 * only the files it listed, so the map is no larger than one scan and a file no longer there leaves it.
 */
let described = new Map();

/*
 * What the view draws, for ctx { home, env, platform, folders: the workspace folders' paths }: [{ id, kind: 'user' |
 * 'workspace' | 'plugins', base, folder, folders, plugins }], `folders` as gather() gives them and, for the plugins'
 * group, `plugins` [{ engine, id, name, root, folders }]. Each item's description is read here.
 */
function scan(ctx) {
  const c = { home: ctx.home, env: ctx.env || {}, platform: ctx.platform || process.platform };
  const m = memo();
  const rows = (group) => LOCATIONS.filter((r) => r.group === group);
  const groups = [{ id: 'user', kind: 'user', base: c.home, folder: '', folders: gather(rows('user').map((row) => ({ row, dir: row.at(c) })), c.platform, '', m) }];
  for (const folder of ctx.folders || []) {
    groups.push({ id: `workspace:${folder}`, kind: 'workspace', base: folder, folder, folders: gather(rows('workspace').map((row) => ({ row, dir: row.at(c, folder) })), c.platform, '', m) });
  }
  const plugins = [];
  for (const p of PLUGINS) {
    let list = [];
    try { list = p.list(c) || []; } catch (_) { list = []; }
    for (const x of list) {
      const folders = gather((x.folders || []).map((d) => ({ row: { engine: p.engine, kind: d.kind, shape: d.shape, ext: d.ext, deep: d.deep, nested: d.nested }, dir: d.dir })), c.platform, x.name, m);
      if (folders.length) plugins.push({ engine: p.engine, id: x.id, name: x.name, root: x.root, folders });
    }
  }
  groups.push({ id: 'plugins', kind: 'plugins', base: c.home, folder: '', folders: [], plugins });
  const next = new Map();
  const same = (a, b) => a.dev === b.dev && a.ino === b.ino && a.mtimeMs === b.mtimeMs && a.size === b.size;
  for (const g of groups) {
    for (const f of g.folders.concat(...(g.plugins || []).map((p) => p.folders))) {
      for (const it of f.items) {
        const st = m.stats.get(it.file);
        const was = st && (next.get(it.file) || described.get(it.file));
        it.description = was && same(was, st) ? was.description : description(it.file);
        if (st) next.set(it.file, { dev: st.dev, ino: st.ino, mtimeMs: st.mtimeMs, size: st.size, description: it.description });
      }
    }
  }
  described = next;
  return groups;
}

/* The folders New Skill (`kind` 'skill') or New Rule ('rule') can make one in, there or not: [{ dir, engines, there,
   ruleText }], the user's first, then each workspace folder's; `ruleText` what a new rule there starts with. */
function targets(ctx, kind) {
  const c = { home: ctx.home, env: ctx.env || {}, platform: ctx.platform || process.platform };
  const out = [];
  const add = (row, dir) => {
    const at = out.find((t) => fold(t.dir, c.platform) === fold(dir, c.platform));
    if (at) { if (!at.engines.includes(row.engine)) at.engines = enginesOf(at.engines.map((e) => ({ engine: e })).concat({ engine: row.engine })); return; }
    out.push({ dir, engines: [row.engine], there: isDir(dir), ruleText: row.ruleText || '' });
  };
  for (const row of LOCATIONS.filter((r) => r.creates === kind && r.group === 'user')) add(row, row.at(c));
  for (const folder of ctx.folders || []) for (const row of LOCATIONS.filter((r) => r.creates === kind && r.group === 'workspace')) add(row, row.at(c, folder));
  return out;
}

/* ── changes ── */

/* Why `name` cannot be a new skill's name in `dir`, or ''. */
function badSkillName(name, dir) {
  const n = String(name || '');
  if (!n) return 'Give the skill a name.';
  if (n.length > SKILL_NAME_MAX || !SKILL_NAME.test(n)) return `Use lowercase letters, digits and hyphens, up to ${SKILL_NAME_MAX} characters.`;
  if (dir && lstatOr(path.join(dir, n))) return `${n} is already in ${dir}.`;
  return '';
}

/* Why `name` cannot be a new file's name in `dir`, or ''. */
function badFileName(name, dir) {
  const n = String(name || '').trim();
  if (!n) return 'Give it a name.';
  if (n === '.' || n === '..' || /[\\/:*?"<>|]/.test(n) || /[\x00-\x1f]/.test(n)) return 'A name cannot have / \\ : * ? " < > | in it.';
  if (dir && lstatOr(path.join(dir, n))) return `${n} is already in ${dir}.`;
  return '';
}

/* A YAML value for `s` on one line: as it is when YAML reads it so, else in double quotes. */
const yamlValue = (s) => (/^[^\s'"&*!|>%@`#,[\]{}?:-][^#]*$/.test(s) && !/:\s|\s$/.test(s) ? s : JSON.stringify(s));

/* Makes skill `name` in skills folder `dir`, made too when it is not there: its folder and a SKILL.md with name and
   description. Returns the SKILL.md's path; throws with why it cannot. */
function newSkill(dir, name, desc) {
  const bad = badSkillName(name, dir);
  if (bad) throw new Error(bad);
  const d = String(desc || '').replace(/\s+/g, ' ').trim();
  if (!d) throw new Error('Give the skill a description.');
  if (d.length > DESCRIPTION_MAX) throw new Error(`A description has at most ${DESCRIPTION_MAX} characters.`);
  const folder = path.join(dir, name);
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, 'SKILL.md');
  fs.writeFileSync(file, `---\nname: ${name}\ndescription: ${yamlValue(d)}\n---\n\n`, { flag: 'wx' });
  return file;
}

/* The file name rule `name` gives: name.md, or the name as it is when it ends in .md. */
const ruleFile = (name) => { const n = String(name || '').trim(); return /\.md$/i.test(n) ? n : `${n}.md`; };

/* Makes rule `name` (rule.md) in folder `dir`, made too when it is not there, with `text` in it (the folder's
   ruleText) or empty. Returns its path. */
function newRule(dir, name, text = '') {
  const n = ruleFile(name);
  const bad = String(name || '').trim() ? badFileName(n, dir) : 'Give the rule a name.';
  if (bad) throw new Error(bad);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, n);
  fs.writeFileSync(file, String(text || ''), { flag: 'wx' });
  return file;
}

/* Renames skill folder `dir` to `name` beside it, and sets the name in its SKILL.md's front matter to `name` when it has
   one. Returns the new folder's path. */
function renameSkill(dir, name) {
  const to = path.join(path.dirname(dir), name);
  const bad = badSkillName(name, path.dirname(dir));
  if (bad) throw new Error(bad);
  fs.renameSync(dir, to);
  const file = path.join(to, 'SKILL.md');
  try {
    const text = fs.readFileSync(file, 'utf8');
    const next = withName(text, name);
    if (next !== text) fs.writeFileSync(file, next);
  } catch (_) { /* a skill without its SKILL.md keeps only its new folder name */ }
  return to;
}

/* Renames file `file` to `name` in its folder, keeping its extension when `name` has none. Returns the new path. */
function renameFile(file, name) {
  const ext = path.extname(file);
  let n = String(name || '').trim();
  if (n && ext && !path.extname(n)) n += ext;
  const bad = badFileName(n, path.dirname(file));
  if (bad) throw new Error(bad);
  const to = path.join(path.dirname(file), n);
  fs.renameSync(file, to);
  return to;
}

module.exports = { LOCATIONS, PLUGINS, scan, targets, frontMatter, withName, tomlDescription, description, newSkill, newRule, renameSkill, renameFile,
  badSkillName, badFileName, ruleFile, MAX_ITEMS, SKILL_NAME_MAX, DESCRIPTION_MAX };
