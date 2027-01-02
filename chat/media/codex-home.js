// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's part of the chat sidebar's home page (chat/src/host/chat-sidebar.js draws the page, which embeds this file
 * with codex-composer.js, codex-chrome.js and slash-match.js, whose menus, words and matching it shares with a
 * conversation's page). While Codex is the agent of new conversations (homeCodex) the page has what Codex's own
 * sidebar has around its message box:
 *
 *   the settings button   at the top: Codex settings, Keyboard shortcuts
 *   "+" and "@"            one menu, as on a conversation's page: Add (Files and folders, Goal, Plan mode, and Sketch
 *                          while it is offered, which opens the editor of media/sketch.js, deps.sketch), Plugins
 *                          (Codex's for the window's folder, asked of the host the first time, homePlugins), and Files,
 *                          whose row puts an @ in the box; with words after an @, the rows whose name holds them and the
 *                          files found for them (homeFiles, or why they could not be searched), a file picked going in
 *                          as @<path>; a plugin by its own icon where the host gives one; "+"'s hover "Add files and
 *                          more" with its @ key
 *   the approval mode      its menu with Codex's question and Learn more; Full access only once Codex's "Turn on Full
 *                          Access?" dialog is confirmed
 *   Goal and plan mode     the words of the message become the new conversation's goal, Goal turning plan mode off:
 *                          the goal placeholder, or plan mode's while it is on, and a pill in the toolbar for each
 *                          ("Goal", "Plan"), its icon an × under the pointer, a click turning it off; Backspace at the
 *                          start of the box turns plan mode off
 *   the model button       "5.5 High", the model and effort the new conversation runs, named as a conversation's pill
 *                          names them. A model Codex does not have shows the name config.toml gives it (Codex's home
 *                          page says Custom), cut short with an ellipsis when long, then the effort, and the hover
 *                          shows the full name (modelParts); its popup is Codex's effort box:
 *                          the effort's name, the model under it (which opens the list of models Codex lists, a model
 *                          picked there taking its effort as Codex's composer gives it, codex-chrome.js pickEffort),
 *                          Reset to default while the choice is explicit, and a stop per effort Codex's model controls
 *                          offer; while the model and effort are a
 *                          pair of Codex's default slider and the choice is not explicit, the pair in one line and a
 *                          stop per pair of that slider (codex-chrome.js sliderOf); Persistent, for a model that takes
 *                          it, a round button after the track, which goes back to the effort it came from when clicked
 *                          again (codex-chrome.js persistentApart); Ultra or Persistent picked while the choice is
 *                          explicit, Codex's "Consumes usage limits faster" in the model's place for a while
 *                          (codex-chrome.js usageNote); the slider dragged and pulled towards Persistent
 *                          (pickerDrag), the speeds of the model at the head's left (homeSpeeds), the experimental
 *                          models in a section of the list; while Codex lists its models the button loads, and once
 *                          they could not be listed, after Codex's own asks again (codex-chrome.js modelRetries), it is
 *                          Retry loading models (codex-chrome.js modelPillState)
 *   IDE context            what every chat page shares (homeIde), drawn only while it is on, as on Codex's home page:
 *                          a click turns it off and /ide on again; Codex's hover centred over it, its first line broken
 *                          after "such as" and /ide a key; turned on or off on another chat page, it follows at once
 *                          (homeIdeState)
 *   "/"                    at the start of the box, the rows of Codex's home page's slash menu, with its words, the ones
 *                          that answer the words after the "/" (Goal reading "goo" as "go"): Feedback (the Share
 *                          feedback dialog, sent by the host once the user says yes, homeFeedback), Goal, IDE context,
 *                          Init where the host says the folder takes one, no goal is set and the box holds no more than
 *                          its "/" command (homeInit: the host says AGENTS.md is there already, or starts a
 *                          conversation with Codex's request to write it, with what the page picked), MCP (the servers'
 *                          list, homeMcp, which the words typed after its "/" filter), Plan mode, Sketch while it is
 *                          offered (draw and drawing find it too, as Codex's search aliases) and Status (Codex's
 *                          /status box without a conversation, homeStatus); a note the host gives shows at the top of
 *                          the page (homeToast) for TOAST_MS, held while the pointer is on it
 *   the information and    after the approval mode, as on a conversation's page: the information button opens a box
 *   chime buttons          saying no conversation is started in the page yet, its rows copied with a click
 *                          (homeCopy); the chime button mutes and unmutes the chimes every chat page shares
 *                          (homeSound), with a chime as they come back on, and follows them changed elsewhere
 *                          (homeTools); each is left out where its agentTower.chat setting turns it off. They stay
 *                          in the toolbar's row while the row keeps ROW_KEEP px between them and the model, so that the
 *                          model and IDE context never give up their words for them, else they go to a line of their own
 *                          under the row, coming back once the row has the room they took plus ROW_AGAIN (placeTools);
 *                          left where they are while the pointer is on them or on the information box
 *   a narrow toolbar       as Codex's composer: the approval mode only its icon while the page is no wider than 472px,
 *                          the model and IDE context only theirs once the row has no room for their words (the
 *                          page's CSS); the approval mode's hover "Change permissions", the model's "Select model" or,
 *                          while the choice is explicit, "Select effort", with Ctrl+Shift+M, which opens its box, as a
 *                          key after the words; both in Codex's footer hover, as the pills' are
 *
 * What was picked goes with the message (picks()): the mode, plan mode, goal, model, effort, IDE context, the files
 * picked and those named by an @ still in the text, and the plugins named by an @ still in it.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? () => require('./codex-composer.js') : () => root.CodexComposer, node ? () => require('./codex-chrome.js') : () => root.CodexChrome,
    node ? () => require('./slash-match.js') : () => root.SlashMatch);
  if (node) module.exports = api;
  else root.CodexHome = api;
}(typeof self !== 'undefined' ? self : this, (composerOf, chromeOf, matchOf) => {
  const MAX_PICKED = 50;
  const SETTINGS_ROWS = Object.freeze([{ id: 'settings', label: 'Codex settings' }, { id: 'shortcuts', label: 'Keyboard shortcuts' }]);
  const PLACEHOLDER = 'Do anything';
  /* Codex's icon for the approval mode, which shows in place of its name when the toolbar has no room for text. */
  const modeMark = (mode) => chromeOf().modeButtonMark(mode);
  /* These rules copy the approval menu's look from codex-chrome.css (.cx-pop.cx-modes). The sidebar's page draws the
     rest of its menus (chat/src/host/chat-sidebar.js). */
  const MODES_STYLE = [
    '.home-pop.home-modes .home-item { gap: 5px; align-items: center; }',
    '.home-pop.home-modes .home-item:disabled { opacity: 0.55; cursor: default; }',
    '.home-pop.home-modes .home-mark { flex: none; display: inline-flex; width: 18px; height: 18px; margin-left: -1px; opacity: 0.75; }',
    '.home-pop.home-modes .home-tick { flex: none; display: inline-flex; width: 16px; height: 16px; margin-left: auto; opacity: 0.75; }',
    '.home-pop.home-modes .home-mark svg, .home-pop.home-modes .home-tick svg { display: block; }',
    '.home-pop.home-modes .home-item:hover:not(:disabled) .home-mark, .home-pop.home-modes .home-item:focus-visible .home-mark,'
      + ' .home-pop.home-modes .home-item:hover:not(:disabled) .home-tick, .home-pop.home-modes .home-item:focus-visible .home-tick { opacity: 1; }',
    '.home-pop.home-modes .home-item.warn .home-desc { color: inherit; }',
    'body.vscode-dark .home-pop.home-modes .home-item.warn { color: color-mix(in srgb, var(--vscode-charts-orange, #d18616) 50%, white); }',
    'body.vscode-light .home-pop.home-modes .home-item.warn { color: color-mix(in srgb, var(--vscode-charts-orange, #d18616) 52%, black); }',
    'body.vscode-high-contrast .home-pop.home-modes .home-item.warn { color: color-mix(in srgb, var(--vscode-charts-orange, #ab5a00) 50%, white); }',
    'body.vscode-high-contrast-light .home-pop.home-modes .home-item.warn { color: color-mix(in srgb, var(--vscode-charts-orange, #0f4a85) 52%, black); }',
  ].join('\n');
  /* The hovers of the toolbar's buttons, in Codex's words: the approval mode's, and the model's with its key, which the
     hover draws as Codex's tooltip draws a shortcut, a badge after the words in their line. */
  const MODE_HOVER = Object.freeze(['Change permissions']);
  const MODEL_KEY = 'Ctrl+Shift+M';
  const modelHover = (explicit) => [explicit ? 'Select effort' : 'Select model', MODEL_KEY];
  /* The hovers Codex's composer centres 4px over their buttons, each line a string or its parts (a string, a break, or
     a key drawn as Codex's keyboard badge): "+" with its @, IDE context's three lines with /ide, the pills' and Reset to
     default's words. */
  const ADD_HOVER = Object.freeze([Object.freeze(['Add files and more', Object.freeze({ kbd: '@', variant: 'tooltip' })])]);
  /* IDE context's words, as a conversation's page keeps them (codex-chrome.js IDE_TIP, read where it has them), drawn
     as Codex's: the two lines one broken after "such as", then the key and its words. */
  const IDE_WORDS = Object.freeze({ lines: Object.freeze(['Include context from IDE such as', 'selection state and open files']), key: '/ide', after: 'to toggle' });
  const ideTip = () => {
    const w = chromeOf().IDE_TIP || IDE_WORDS;
    return [[w.lines[0], { br: true }, w.lines[1]], [{ kbd: w.key, variant: 'button' }, w.after]];
  };
  const GOAL_WORDS = Object.freeze({ title: 'Goal', clear: 'Clear goal' });
  const PLAN_WORDS = Object.freeze({ title: 'Plan', off: 'Turn plan mode off' });
  /* How far a centred hover is from its button, and one drawn at its button's left; how near the page's edges a hover
     comes. Codex's composer puts its hovers under their buttons, over them where the page has no room under them
     (its tooltips' DefaultsProvider side "bottom", which Radix flips), Reset to default's over it; the approval mode's
     and the model's, its dropdowns, 2px from them. */
  const TIP_GAP = 4;
  const TIP_GAP_MENU = 2;
  const TIP_GAP_LEFT = 6;
  const TIP_EDGE = 8;
  /* The × a pill and IDE context show under the pointer or the keys' focus, as Codex's: a round mark with a cross. */
  const CLEAR_MARK = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="currentColor"/><path d="M5.9 5.9l4.2 4.2M10.1 5.9l-4.2 4.2" fill="none" stroke-width="1.4" stroke-linecap="round" style="stroke: var(--vscode-input-background)"/></svg>';
  /* Codex's confirmation before Full access, its words for Codex's own models and for a Cyber one (cyberModel). */
  const FULL_ACCESS_WORDS = Object.freeze({
    title: 'Turn on Full Access?', cyberTitle: 'Enable Full Access for Cyber model?',
    cyberRisk: 'Cyber models carry a higher risk of dangerous actions. Ensure proper safeguards are in place before granting full access.',
    text: 'Codex will be able to run commands, use the internet, and create and edit files anywhere on this computer without your permission. This includes but is not limited to:',
    caps: Object.freeze([
      Object.freeze({ icon: 'files', title: 'Files and folders', description: 'Read, create, modify, upload, or delete files anywhere on this computer' }),
      Object.freeze({ icon: 'terminal', title: 'Terminal commands', description: 'Run commands, install software, and change system settings' }),
      Object.freeze({ icon: 'internet', title: 'Internet and connected apps', description: 'Access websites, send data, and use enabled plugins' }),
    ]),
    risk: 'This comes with risks like loss or exposure of sensitive data and prompt injection.',
    canTurnOff: 'You can turn this off.',
    cyberAdvice: 'We strongly recommend selecting "Approve for me" instead, and customizing the reviewer policy for your use case.',
    learn: 'Learn more', cancel: 'Cancel', confirm: 'Confirm',
  });
  /* The dialog's marks, drawn here: its capabilities' coloured icons and the warning before its title and on Confirm. */
  const FULL_ACCESS_ICONS = Object.freeze({
    files: '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.3l2 2h7.7A2.5 2.5 0 0 1 21 9.5V10H3z" fill="#2E9EFF"/><path d="M3 10h18v6.5A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5z" fill="#68C4FF"/></svg>',
    terminal: '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="#8A8A8A"/><path d="M8 9.5l2.5 2.5L8 14.5M12.5 15h3.5" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    internet: '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#34C759"/><path d="M3.5 12h17M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18" fill="none" stroke="#fff" stroke-width="1.3"/></svg>',
    warning: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M7.1 2.6a1 1 0 0 1 1.8 0l5.6 9.8a1 1 0 0 1-.9 1.5H2.4a1 1 0 0 1-.9-1.5zM8 6v3.2M8 11.2v.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  });
  /* A model Codex treats as a Cyber one, whose Full access dialog warns of more: its id names cyber or daybreak. */
  const cyberModel = (id) => { const s = String(id || '').toLowerCase(); return s.includes('cyber') || s.includes('daybreak'); };

  /* The "+" menu's rows: Add's three and Sketch's row (media/sketch.js plusRow) while Sketch is offered, the plugins,
     then Files. */
  function plusRows({ plan = false, plugins = [], sketch = false } = {}) {
    return composerOf().plusItems({ plugins, adds: { files: true, goal: true, plan: true, planOn: plan, sketch: sketch && typeof sketch === 'object' ? sketch : false } });
  }
  /* The "@" being typed: at the start or after a space, then no space up to the caret. */
  function atToken(text, caret) {
    const t = String(text || '');
    const at = typeof caret === 'number' ? caret : t.length;
    const m = /(^|\s)@([^\s@]*)$/.exec(t.slice(0, at));
    return m ? { start: at - m[2].length - 1, end: at, query: m[2] } : null;
  }
  /* The picked files and plugins whose @ token is still in `text`. */
  function namedIn(text, refs) {
    const has = composerOf().hasToken;
    return (Array.isArray(refs) ? refs : []).filter((r) => r && r.token && has(text, r.token));
  }
  /* The model a new conversation runs after `id` was picked while `from` ran at `effort`: its effort as Codex's
     composer gives it (codex-chrome.js pickEffort). */
  function pickModel(models, id, effort, from) {
    const list = Array.isArray(models) ? models : [];
    const m = list.find((x) => x && x.id === id);
    if (!m) return null;
    const was = list.find((x) => x && x.id === from) || null;
    return { model: m.id, effort: chromeOf().pickEffort({ from: was, effort, to: m }) };
  }
  /* How well a name answers the words typed after the "/", and a row's score, the best of its title's and its id's
     (Codex's ids, which `match` keeps for the rows here): as Codex's slash menu scores its commands (slash-match.js
     codexMatcher). */
  const slashMatcher = (words) => matchOf().codexMatcher(words);
  /* A row's own reading of the words, as Codex's command reads its query (getSearchQuery), before they are scored. */
  function slashScore(words, row) {
    return matchOf().codexScore(typeof row.query === 'function' ? row.query(String(words || '')) : words, [row.name, row.match || row.id, ...(row.aliases || [])]);
  }
  /* Goal's reading of the words: any run of o after the g is one, so that "goo" and "gooal" find it (Codex's s4). */
  const goalQuery = (q) => q.replace(/^go+(?=a?l?$)/i, 'go');
  /* Whether the box holds more than its "/" command: Codex then leaves out the commands that want an empty box. */
  const beyondCommand = (text) => String(text).trim().length !== 0 && !/^\s*\/[^/\r\n]*\s*$/.test(String(text));

  /*
   * The rows of Codex's slash menu the home page has, in its words and its order, for the words after the "/": all of
   * them by name with none, else those that answer the words (slashScore), the best first and then by name, as Codex's
   * menu orders its one group. Init only where Codex's home page offers it: in a folder of a project (`init`, as the
   * host says), without a goal, and while the box (`whole`, its text when given) holds no more than its "/" command.
   * MCP opens a list of its own. Sketch where it is offered (`sketch`, media/sketch.js's row, whose mark the row shows
   * and whose search aliases find it too).
   */
  function slashRows(query, { ide = true, plan = false, goal = false, init = false, whole, sketch = false } = {}) {
    const q = String(query || '').trim();
    const rows = [
      { id: 'feedback', name: 'Feedback', description: 'Send feedback about this chat', icon: 'feedback' },
      { id: 'goal', name: 'Goal', description: 'Set a goal to keep pursuing', icon: 'target', query: goalQuery },
      { id: 'ide', match: 'ide-context', name: 'IDE context', description: chromeOf().ideSlashWords(ide), icon: 'code' },
      ...(init && !goal && !(typeof whole === 'string' && beyondCommand(whole)) ? [{ id: 'init', name: 'Init', description: 'Create an AGENTS.md file with instructions for Codex', icon: 'doc' }] : []),
      { id: 'mcp', name: 'MCP', description: 'Show MCP server status', icon: 'server', submenu: true },
      { id: 'plan', match: 'plan-mode', name: 'Plan mode', description: plan ? 'Turn plan mode off' : 'Turn plan mode on', icon: 'bulb' },
      ...(sketch && typeof sketch === 'object' ? [{ id: 'sketch', name: sketch.name, description: sketch.description, iconImage: sketch.iconImage, aliases: Array.isArray(sketch.keywords) ? sketch.keywords.slice() : [] }] : []),
      { id: 'status', name: 'Status', description: 'Show chat ID, context usage, and rate limits', icon: 'status' },
    ];
    const picked = !q ? rows : rows.map((r) => ({ r, s: slashScore(q, r) })).filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || (a.r.name < b.r.name ? -1 : a.r.name > b.r.name ? 1 : 0)).map((x) => x.r);
    return picked.map(({ match, query: _q, aliases: _a, ...r }) => ({ ...r, kind: 'slash', group: '' }));
  }
  /* The MCP list's rows, as Codex's home page lists its servers: each by name, on or off, and how it signs in, none to
     pick; a row saying it is loading, could not load or there are none. With words typed after the "/" while it is
     open, the servers that answer them by name or by either of the words under it, the best first, as Codex's submenu
     filters its rows (their title, id and searchAliases). */
  function mcpRows(m, query = '') {
    if (!m) return [{ id: 'loading', label: 'Loading MCP status…' }];
    if (m.error) return [{ id: 'error', label: 'Unable to load MCP status' }];
    const list = (Array.isArray(m.servers) ? m.servers : []).filter((s) => s && s.name);
    if (!list.length) return [{ id: 'empty', label: 'No MCP servers configured' }];
    const rows = list.map((s) => ({ id: `mcp-server:${s.name}`, label: String(s.name), description: String(s.state || ''), secondary: String(s.how || '') }));
    const q = String(query || '').trim();
    if (!q) return rows;
    const score = (r) => matchOf().codexScore(q, [r.label, r.id, r.description, r.secondary]);
    return rows.map((r) => ({ r, s: score(r) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.r);
  }
  /* The home page's /status rows: Codex's /status without the conversation's, as Codex's home page shows it. */
  function homeStatusRows(st, now) {
    return composerOf().statusRows(st, now).filter((r) => !(r.kind === 'text' && /^Session/.test(r.label) && !r.value));
  }
  /* What Codex's slash menu says when nothing answers the words typed, MCP's list too. */
  const MCP_NONE = 'No commands';
  /* How long a note stays at the top of the page, as Codex's notes stay; the time is held while the pointer is on it. */
  const TOAST_MS = 5000;
  /* The Share feedback dialog's words, the same on a conversation's page (codex-composer.js). */
  const FEEDBACK_WORDS = composerOf().FEEDBACK_WORDS;
  /* The "/" being typed at the start of the box, up to the caret with no space. */
  function slashToken(text, caret) {
    const t = String(text || '');
    const at = typeof caret === 'number' ? caret : t.length;
    const m = /^\/([^\s/]*)$/.exec(t.slice(0, at));
    return m ? { start: 0, end: at, query: m[1] } : null;
  }
  /* The information button's box on the home page, where no conversation is started yet. */
  const INFO_ROWS = Object.freeze([Object.freeze({ label: 'Session', value: 'no session id yet' })]);
  /* The information and chime buttons' names, and the box's place and its copied value, as on a conversation's page
     (media/composer.js INFO_TITLE, chimeTitle, infoPlace and INFO_COPIED_MS, which this page does not load). */
  const INFO_TITLE = 'About this conversation: its session id, process id, the directory it started in, where its transcripts are kept, '
    + 'their size, and the token mode';
  const chimeTitle = (on) => (on ? 'A chime when a turn finishes, and when Codex is waiting for you - click to mute'
    : 'Chimes are muted - click to hear a chime when a turn finishes');
  const INFO_COPIED_MS = 900;
  function infoPlace(button, dock, width, view) {
    const left = Math.max(8, Math.min(button.left, view - width - 8));
    return { bottom: Math.round(dock.bottom - button.top + 6), left: Math.round(left - dock.left) };
  }
  /* The room the information and chime buttons leave in the toolbar's row to stay there, and the more they want to come
     back to it once they are on their own line. */
  const ROW_KEEP = 8;
  const ROW_AGAIN = 16;
  /* The room between the information and chime buttons, as between Codex's controls (the page's CSS). */
  const TOOLS_GAP = 5;
  /* The model button's words, from codex-chrome.js pillWords: { model, effort, own }, "5.5" and "High". A model Codex
     does not list but has in its catalog, as a hidden model config.toml names (info.hidden,
     codex-chrome.js pillKnown), takes its catalog name; one Codex does not have at all takes its id from config.toml,
     and `own` holds that id too. */
  function modelParts(info, model, effort) {
    const known = ((info && info.models) || []).find((x) => x && x.id === model) || chromeOf().pillKnown(model, null, info && info.hidden) || null;
    const w = chromeOf().pillWords(model, known, effort);
    return { model: w.model, effort: w.effort, own: known ? '' : w.model };
  }
  /* The same words in one line: "5.5 High", "gpt-test Light". */
  function modelLabel(info, model, effort) {
    const w = modelParts(info, model, effort);
    return [w.model, w.effort].filter(Boolean).join(' ');
  }
  /* The model and effort the new conversation runs, from what the host says (codex-cmds.js home()): a hidden model's
     effort as a conversation's page takes it (codex-chrome.js hiddenOption). */
  function homeChoice(info) {
    const model = String((info && info.model) || '');
    let effort = String((info && info.effort) || '');
    const hidden = chromeOf().pillKnown(model, null, info && info.hidden);
    const given = hidden ? chromeOf().hiddenOption(effort, hidden) : null;
    if (given) effort = given.value;
    return { model, effort };
  }
  /* What goes with the message from what was picked. */
  function picksOf(H, text) {
    if (!H.codex) return {};
    const refs = namedIn(text, H.refs);
    const files = [...H.files.map((f) => f.path), ...refs.filter((r) => r.path && !r.mention).map((r) => r.path)];
    const mentions = refs.filter((r) => r.mention).map((r) => ({ ...r.mention }));
    return {
      mode: H.mode, plan: H.plan, files: [...new Set(files)].slice(0, MAX_PICKED),
      ...(H.goal ? { goal: true } : {}),
      ...(H.model ? { model: H.model, effort: H.effort } : {}),
      ...(H.ide !== null ? { ide: H.ide } : {}),
      ...(mentions.length ? { mentions } : {}),
    };
  }

  /* ---------- the page ---------- */

  /* deps: { api, box, icons, kit(), put?(text, caret), sketch? }; put, when given, inserts the text a menu picks
     into the box so that Undo can take it back, and returns false where it could not; sketch, when given, is the page's
     Sketch (media/home-attach.js): { row(), Sketch's row of "+" while it is offered or false, offered(), open() }. */
  function create(deps) {
    const { api, box } = deps;
    if (typeof document !== 'object' || !document) return null;
    const $ = (id) => document.getElementById(id);
    const CH = chromeOf();
    const CC = composerOf();
    /* `ask`: the placeholder and name of the box on another agent's home page, which names that agent (homeCodex's
       `ask`, at first the page's own); Codex's home page has PLACEHOLDER. */
    const H = { codex: null, mode: '', plan: false, goal: false, files: [], refs: [], model: '', effort: '', picked: false, explicit: null, ide: null, plugins: null, found: [], foundFor: null, speeds: null,
      tools: { info: false, sound: { shown: false, on: true } }, ask: box && typeof box.placeholder === 'string' ? box.placeholder : '' };
    const form = $('home'), tools = $('homeTools'), gear = $('homeSettings'), chips = $('homeChips'), pop = $('homePop');
    const addBtn = $('homeAdd'), modeBtn = $('homeMode'), goalBtn = $('homeGoal'), modelBtn = $('homeModel'), ideBtn = $('homeIde');
    const infoBtn = $('homeInfo'), soundBtn = $('homeSound'), infoBox = $('homeInfoBox'), line = $('homeToolsLine'), gapEl = tools ? tools.querySelector('.home-tools-gap') : null;
    const node = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const ICONS = deps.icons || {};
    const svg = (name, markup) => { const s = node('span', 'home-glyph'); s.innerHTML = markup || ICONS[name] || ''; return s; };
    let seq = 0;
    const keysOn = (el) => { try { return el.matches(':focus-visible'); } catch (_) { return false; } };
    /* The round × of a pill or IDE context, shown in its icon's place by the page's style while the pointer or the keys'
       focus is on the button, as Codex's group-hover; the icon stays in the page, so that the pointer over it keeps the
       button's mouseleave. */
    const clearMark = () => { const s = node('span', 'home-glyph home-x-mark'); s.innerHTML = CLEAR_MARK; return s; };
    /* Goal and plan mode as Codex's footer has them, after a 1px rule: a pill of its icon, the round × the page's style
       shows in the icon's place, and its words, a click turning it off. Plan's pill and the rule are made here, before
       Goal's. */
    const planBtn = $('homePlan') || (() => {
      const b = node('button', 'home-tool');
      b.id = 'homePlan';
      b.type = 'button';
      b.hidden = true;
      goalBtn.before(b);
      return b;
    })();
    const pillRule = node('span', 'home-pill-rule');
    pillRule.setAttribute('aria-hidden', 'true');
    pillRule.hidden = true;
    planBtn.before(pillRule);
    /* A pill's three parts are named after it, .home-<name>-icon, -x and -word: Goal's are the page's own markup
       (chat-sidebar.js), each made here only where the markup has none, Plan's are made here. The icons are drawn as the
       toolbar's others (home-glyph), the × as Codex's round one. */
    function pill(btn, name, iconName, words, label) {
      btn.classList.add('home-pill');
      btn.removeAttribute('title');
      btn.setAttribute('aria-label', label);
      const part = (what, make) => btn.querySelector(`.home-${name}-${what}`) || make();
      const ico = part('icon', () => { const s = node('span', `home-${name}-icon`); s.innerHTML = ICONS[iconName] || ''; return s; });
      const x = part('x', () => node('span', `home-${name}-x`));
      const word = part('word', () => node('span', `home-${name}-word`, words));
      ico.classList.add('home-glyph');
      x.classList.add('home-glyph');
      x.innerHTML = CLEAR_MARK;
      ico.setAttribute('aria-hidden', 'true');
      x.setAttribute('aria-hidden', 'true');
      word.classList.add('home-words');
      btn.replaceChildren(ico, x, word);
    }
    pill(goalBtn, 'goal', 'target', GOAL_WORDS.title, GOAL_WORDS.clear);
    pill(planBtn, 'plan', 'bulb', PLAN_WORDS.title, PLAN_WORDS.title);

    const modeName = (v) => { const m = ((H.codex && H.codex.modes) || []).find((x) => x.value === v); return m ? CH.approvalWord(m.name) : ''; };
    /* 'loading' or 'failed' while Codex has not listed its models (the host's modelState), '' once it has. */
    const modelState = () => (H.codex && !H.codex.model && ['loading', 'failed'].includes(H.codex.modelState) ? H.codex.modelState : '');
    /* The asks made before the host's 'failed' is drawn as one, each telling the page again (homeRetryModels). */
    const homeRetries = CH.modelRetries({ ask: () => api.postMessage({ type: 'homeRetryModels' }), win: window });
    const modelInfo = () => (H.codex && H.codex.model) || null;
    /* A toolbar button's icon followed by its label; the icon shows alone when the row has no room for the label. */
    const iconWords = (btn, iconName, words, markup) => {
      const ico = svg(iconName, markup);
      ico.classList.add('home-ico');
      btn.replaceChildren(ico, node('span', 'home-words', words));
    };
    const fitOf = (btn) => btn.closest('.home-fit');
    /* The model button's gauge for effort `e` (chat-sidebar.js effort-*), the plain one for an effort it does not know. */
    const effortIcon = (e) => {
      const k = e === 'none' ? 'minimal' : String(e || '');
      return ICONS[`effort-${k}`] ? `effort-${k}` : 'gauge';
    };
    const sizeTo = (btn, words) => { const f = fitOf(btn); if (!f) return; f.hidden = btn.hidden; const z = f.querySelector('.home-fit-size'); if (z && (z.textContent !== words || z.children.length)) z.textContent = words; };
    /* The model button's contents from modelParts: its name, cut short past 200px where it is the model's own id
       (codex-chrome.css, data-cx-own), then the effort, which stays in sight. The hidden copy that reserves the
       button's room in the row is built the same way. */
    const modelNames = (w) => {
      const name = node('span', 'home-model-name', w.model);
      if (w.own) name.dataset.cxOwn = '';
      return w.effort ? [name, node('span', 'home-model-effort', ` ${w.effort}`)] : [name];
    };
    const modelWordsOn = (w) => {
      modelBtn.querySelector('.home-words').replaceChildren(...modelNames(w));
      const f = fitOf(modelBtn);
      if (!f) return;
      f.hidden = modelBtn.hidden;
      const z = f.querySelector('.home-fit-size');
      if (z) z.replaceChildren(...modelNames(w));
    };
    function paint() {
      const on = !!H.codex;
      gear.hidden = !on; tools.hidden = !on; form.classList.toggle('codex', on);
      if (!on) { box.placeholder = H.ask || PLACEHOLDER; box.setAttribute('aria-label', box.placeholder); closeInfo(); return; }
      box.setAttribute('aria-label', PLACEHOLDER);
      const mode = modeName(H.mode);
      iconWords(modeBtn, '', mode, modeMark(H.mode));
      modeBtn.hidden = !mode;
      modeBtn.classList.toggle('warn', H.mode === 'full-access');
      modeBtn.setAttribute('aria-label', 'Approval mode: ' + mode);
      goalBtn.hidden = !H.goal;
      planBtn.hidden = !H.plan;
      pillRule.hidden = !H.goal && !H.plan;
      const parts = H.model ? modelParts(modelInfo(), H.model, H.effort) : null;
      const label = parts ? [parts.model, parts.effort].filter(Boolean).join(' ') : '';
      /* While Codex has not listed its models the button says so, as Codex's composer (codex-chrome.js modelPillState). */
      const state = modelState();
      modelBtn.hidden = !label && !state;
      /* Codex's loading bar takes its 144px while the row has them and gives them up as it has less (chat-sidebar.js). */
      if (fitOf(modelBtn)) fitOf(modelBtn).classList.toggle('home-fit-loading', state === 'loading');
      if (state) {
        /* Retry's arrows, which alone show where the row has no room for its words, as Codex's where the button is its
           icon alone. */
        const ico = node('span', 'home-glyph home-ico cx-model-retry-ico');
        ico.innerHTML = CH.RETRY_MARK;
        CH.modelPillState(modelBtn, state, { icon: ico, words: 'home-words' });
        sizeTo(modelBtn, state === 'failed' ? CH.MODEL_STATE_WORDS.retry : '');
      } else {
        CH.modelPillState(modelBtn, 'ready');
        iconWords(modelBtn, effortIcon(H.effort), label);
        if (parts) modelWordsOn(parts);
        else sizeTo(modelBtn, label);
        /* Named by its words, as Codex's is, which names its popup too; also when a narrow page shows only its icon. */
        modelBtn.setAttribute('aria-label', label || 'Model');
      }
      /* IDE context only while it is on, as on Codex's home page. */
      ideBtn.hidden = H.ide !== true;
      /* Its icon the round × under the pointer, as Codex's. */
      if (!ideBtn.querySelector('.home-words')) { iconWords(ideBtn, 'code', 'IDE context'); ideBtn.querySelector('.home-ico').after(clearMark()); }
      sizeTo(ideBtn, 'IDE context');
      ideBtn.removeAttribute('aria-pressed');
      ideBtn.setAttribute('aria-label', CH.IDE_OFF);
      if (infoBtn) { infoBtn.hidden = !H.tools.info; if (infoBtn.hidden) closeInfo(); }
      if (soundBtn) {
        const s = H.tools.sound;
        soundBtn.hidden = !s.shown;
        soundBtn.classList.toggle('muted', !s.on);
        soundBtn.title = chimeTitle(s.on);
        soundBtn.setAttribute('aria-label', chimeTitle(s.on));
        soundBtn.setAttribute('aria-pressed', s.on ? 'true' : 'false');
      }
      /* Codex's placeholder for a goal, else for plan mode, else the home page's. */
      box.placeholder = H.goal || H.plan ? CH.placeholderOf({ goal: H.goal, plan: H.plan }) : PLACEHOLDER;
      /* Over the box only the files picked: Goal and plan mode are pills in the toolbar. */
      const list = H.files.map((f, i) => ({ key: 'f' + i, label: f.name, title: f.path }));
      chips.replaceChildren(...list.map((c) => {
        const chip = node('span', 'home-chip');
        if (c.title) chip.title = c.title;
        const x = node('button', '', '×');
        x.type = 'button';
        x.setAttribute('aria-label', 'Remove ' + c.label);
        x.addEventListener('click', () => { H.files.splice(Number(c.key.slice(1)), 1); paint(); box.focus(); });
        chip.append(node('span', '', c.label), x);
        return chip;
      }));
      chips.hidden = !list.length;
      placeTools();
    }

    /* ---- the information and chime buttons: in the row while it has room for them, else on a line of their own ---- */
    let toolsAt = '';
    let toolsNeed = -1;
    function intoRow() {
      if (!infoBtn || !soundBtn) return;
      if (infoBtn.parentElement !== tools) { modeBtn.after(infoBtn, soundBtn); }
      if (line) line.hidden = true;
      form.classList.remove('home-two-lines');
    }
    function intoLine() {
      if (!infoBtn || !soundBtn || !line) return;
      if (infoBtn.parentElement !== line) line.append(infoBtn, soundBtn);
      line.hidden = false;
      form.classList.add('home-two-lines');
    }
    /* Whether the pointer is on the information or chime button or on the box the first opened. */
    const pointedAt = () => [infoBtn, soundBtn, infoBox].some((e) => { if (!e || e.hidden) return false; try { return e.matches(':hover'); } catch (_) { return false; } });
    function placeTools() {
      if (!infoBtn || !soundBtn || !line || !gapEl) return;
      if (!H.codex || (infoBtn.hidden && soundBtn.hidden)) { intoRow(); toolsAt = ''; return; }
      /* Left where they are while the pointer is on them or on their box, which would otherwise move from under it
         without a mouseleave; placed again once it leaves (below), as Codex's composer keeps its controls. */
      if (toolsAt && pointedAt()) { if (toolsAt === 'row') intoRow(); return; }
      /* The room left between the row's buttons on the left and the model and IDE context on the right, as Codex's
         composer measures it between its two groups: the gap, and what the model's box has beyond its words (its slot
         past 1px); none once either shows only its icon. */
      const room = () => {
        /* The TOOLS_GAP between the two buttons in the row is not counted against it, so that they go to their line and
           come back at the widths Codex's composer moves them. */
        let n = gapEl.getBoundingClientRect().width + (soundBtn.parentElement === tools && !infoBtn.hidden && !soundBtn.hidden ? TOOLS_GAP : 0);
        for (const b of [modelBtn, ideBtn]) {
          const fit = b && !b.hidden ? fitOf(b) : null;
          const slot = fit ? fit.querySelector('.home-fit-slot') : null;
          if (!slot) continue;
          const w = slot.getBoundingClientRect().width;
          if (w < 1) return -1;
          n += w - 1;
        }
        return n;
      };
      const theirs = () => [infoBtn, soundBtn].reduce((n, b) => n + (b.hidden ? 0 : b.getBoundingClientRect().width + 4), 0);
      if (toolsAt === 'row') {
        intoRow();
        const left = room();
        /* Staying wants ROW_KEEP of the room the row really has, which room() counts TOOLS_GAP over while they are in
           it: as Codex's composer gives up the row once a pill (Plan, Goal) leaves less than that. */
        if (left >= ROW_KEEP + TOOLS_GAP) return;
        intoLine();
        toolsAt = 'line';
        const out = room();
        toolsNeed = Math.max(0, out - left, out - ROW_KEEP + 1);
        return;
      }
      intoLine();
      toolsAt = 'line';
      const free = room();
      /* Not while the model shows only its icon even without them, nor before the row has the room they took. */
      if (free < 0 || (toolsNeed >= 0 && free < toolsNeed + ROW_KEEP + ROW_AGAIN)) return;
      intoRow();
      const after = room();
      if (after >= ROW_KEEP) { toolsAt = 'row'; toolsNeed = Math.max(0, free - after); return; }
      intoLine();
      toolsNeed = Math.max(0, free - after, free - ROW_KEEP + 1, theirs() - ROW_KEEP - ROW_AGAIN);
    }
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => placeTools()).observe(form);
    else window.addEventListener('resize', () => placeTools());
    for (const e of [infoBtn, soundBtn, infoBox]) if (e) e.addEventListener('mouseleave', () => placeTools());

    /* ---- popups: one at a time ---- */
    let popFor = null;
    let menu = null;
    let mcpOpen = null;
    function closePop(refocus) {
      mcpOpen = null;
      if (pop.hidden) return;
      /* A hover of one of the popup's controls goes with it. */
      if (tipFor && pop.contains(tipFor)) hideTip();
      pop.hidden = true;
      pop.replaceChildren();
      pop.className = 'home-pop';
      /* What the model popup (pickerShell) put on the box, for the next popup. */
      pop.removeAttribute('role');
      pop.removeAttribute('tabindex');
      pop.removeAttribute('aria-labelledby');
      for (const k of ['cxView', 'cxSide']) delete pop.dataset[k];
      for (const k of ['left', 'top', 'right', 'bottom']) pop.style[k] = '';
      menu = null;
      const a = popFor;
      popFor = null;
      if (a) a.setAttribute('aria-expanded', 'false');
      if (refocus && a) a.focus();
    }
    function place(anchor, above) {
      const a = anchor.getBoundingClientRect();
      pop.style.left = Math.max(8, Math.min(above ? a.left : a.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8)) + 'px';
      pop.style.top = Math.max(8, above ? a.top - pop.offsetHeight - 6 : a.bottom + 4) + 'px';
    }
    function show(anchor, cls, above, focusFirst) {
      popFor = anchor;
      if (anchor) anchor.setAttribute('aria-expanded', 'true');
      pop.className = `home-pop${cls ? ' ' + cls : ''}`;
      pop.hidden = false;
      place(anchor || box, above);
      const first = pop.querySelector('.home-item:not(:disabled)');
      if (first && focusFirst) first.focus();
    }
    function modesStyle() {
      if (document.getElementById('homeModesStyle')) return;
      const s = node('style');
      s.id = 'homeModesStyle';
      s.textContent = MODES_STYLE;
      (document.head || document.body).append(s);
    }
    /* rows: [{ id, label, description?, current?, mark?, tick?, warn?, disabled? }]; `mark` and `tick` are Codex's icon
       and check, drawn in place of the text check, as in the approval menu. head: { text, learn } of the mode menu. */
    function openList(anchor, rows, onPick, { above = false, head = null, cls = '' } = {}) {
      const again = popFor === anchor;
      closePop(false);
      if (again) return;
      if (head) {
        const t = node('div', 'home-pop-title');
        t.append(node('span', '', head.text));
        if (head.learn) { const l = node('button', '', 'Learn more'); l.type = 'button'; l.addEventListener('click', () => { closePop(false); api.postMessage({ type: 'homeLearn' }); }); t.append(l); }
        pop.append(t);
      }
      for (const r of rows) {
        const b = node('button', `home-item${r.warn ? ' warn' : ''}`);
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        if (r.disabled) b.disabled = true;
        if (r.mark) { const m = node('span', 'home-mark'); m.innerHTML = r.mark; b.append(m); }
        const words = node('span', 'home-words');
        words.append(node('span', 'home-name', r.label));
        if (r.description) words.append(node('span', 'home-desc', r.description));
        b.append(words);
        if (r.tick) { if (r.current) { const t = node('span', 'home-tick'); t.innerHTML = r.tick; b.append(t); } }
        else b.append(node('span', 'home-check', r.current ? '✓' : ''));
        b.addEventListener('click', () => { if (r.disabled) return; closePop(true); onPick(r); });
        pop.append(b);
      }
      show(anchor, cls, above, true);
    }

    /* ---- the slash menu's MCP, Status, Feedback, and the page's notes ---- */
    let mcpSeq = 0;
    /*
     * MCP's list over the message box: `m` the host's answer, or null while it loads; nothing in it to pick. While it is
     * open ({ m, query }) the words typed after the "/" filter its servers, as Codex's submenu does, rather than going
     * back to the "/" menu; it closes once the box has no "/" command, with Esc, or as another popup opens.
     */
    function openMcp(m, query = '') {
      closePop(false);
      mcpOpen = { m, query };
      /* None of its servers answering the words, Codex's menu says so. */
      const found = mcpRows(m, query);
      const rows = found.length ? found : [{ id: 'none', label: MCP_NONE }];
      for (const r of rows) {
        const row = node('div', `home-mcp-row${r.description || r.secondary ? '' : ' home-mcp-note'}`);
        row.setAttribute('role', 'menuitem');
        row.setAttribute('aria-disabled', 'true');
        const line = node('div', 'home-mcp-line');
        line.append(node('span', 'home-mcp-name', r.label));
        if (r.description) line.append(node('span', 'home-mcp-state', r.description));
        row.append(line);
        if (r.secondary) row.append(node('div', 'home-mcp-auth', r.secondary));
        pop.append(row);
      }
      show(null, 'home-menu home-mcp', true, false);
      place(form, true);
    }
    /* Status's box over the message box: Codex's /status without a conversation; Close or Esc closes it. */
    let statusBox = null;
    function closeStatus() { if (statusBox) { statusBox.remove(); statusBox = null; } }
    function showStatus(m) {
      closeStatus();
      const b = node('div', 'home-status');
      b.setAttribute('role', 'dialog');
      b.setAttribute('aria-label', 'Status');
      const head = node('div', 'home-status-head');
      const close = node('button', 'home-status-close', 'Close');
      close.type = 'button';
      close.addEventListener('click', () => { closeStatus(); box.focus(); });
      head.append(node('span', 'home-status-title', 'Status'), close);
      const body = node('div', 'home-status-rows');
      if (m.error) body.append(node('div', 'home-status-value', `Codex could not be asked: ${m.error}`));
      else {
        for (const r of homeStatusRows(m.status, typeof m.now === 'number' ? m.now : Date.now())) {
          if (r.kind === 'section') { body.append(node('div', 'home-status-section', r.label)); continue; }
          const value = node('div', `home-status-value${r.warn ? ' warn' : ''}`, `${r.value}${r.detail ? ` ${r.detail}` : ''}`);
          if (r.title) value.title = r.title;
          body.append(node('div', 'home-status-label', r.label), value);
        }
      }
      b.append(head, body);
      form.prepend(b);
      statusBox = b;
    }
    /* The Share feedback dialog, as Codex's home page has it and built as a conversation's page builds it
       (codex-composer.js feedbackDialog): Submit sends it, which the host asks about once more before anything goes. */
    let dialog = null;
    function closeFeedback() { if (dialog) dialog.close(); }
    function openFeedback(m) {
      closeFeedback();
      closePop(false);
      const d = composerOf().feedbackDialog({
        kinds: m.kinds,
        send: (o) => api.postMessage({ type: 'homeFeedback', ...o }),
        learn: () => api.postMessage({ type: 'homeLearn', what: 'feedback' }),
        /* The box it turns into once sent: its ID copied and its links opened by the host, as on a conversation's page. */
        copy: (text) => api.postMessage({ type: 'homeCopy', text: String(text) }),
        open: (url) => api.postMessage({ type: 'homeSignIn', how: 'open', url: String(url) }),
        closed: () => { if (dialog === d) dialog = null; box.focus(); },
      });
      dialog = d;
      document.body.append(d.cover);
      d.focus();
    }
    function feedbackDone(m) { if (dialog) dialog.done(m); }
    /*
     * Codex's dialog before Full access, drawn in the Share feedback dialog's box: its title (a Cyber model's when the
     * model the new conversation runs is one, with its red line), what Codex will be able to do and its three kinds,
     * the risk with Learn more, then Cancel and Confirm, over the page dimmed. Confirm runs `confirm`; Cancel, Esc and a
     * click beside it leave the mode as it was, the focus back on the approval mode.
     */
    let fullAccess = null;
    function askFullAccess(confirm) {
      if (fullAccess) fullAccess.close(false);
      const W = FULL_ACCESS_WORDS;
      const cyber = cyberModel(H.model);
      const mark = (name, cls) => { const s = node('span', cls); s.innerHTML = FULL_ACCESS_ICONS[name] || ''; return s; };
      const cover = node('div', 'cx-fb-cover cx-fa-cover');
      const d = node('div', 'cx-fb cx-fa');
      d.setAttribute('role', 'dialog');
      d.setAttribute('aria-modal', 'true');
      const title = node('h2', 'cx-fb-title cx-fa-title');
      title.id = `cx-fa-title-${++seq}`;
      title.append(mark('warning', 'cx-fa-mark'), node('span', '', cyber ? W.cyberTitle : W.title));
      d.setAttribute('aria-labelledby', title.id);
      d.append(title);
      if (cyber) d.append(node('p', 'cx-fa-danger', W.cyberRisk));
      d.append(node('p', 'cx-fa-text', W.text));
      const caps = node('div', 'cx-fa-caps');
      for (const c of W.caps) {
        const row = node('div', 'cx-fa-cap');
        const words = node('div', 'cx-fa-cap-words');
        words.append(node('div', 'cx-fa-cap-title', c.title), node('div', 'cx-fa-cap-desc', c.description));
        row.append(mark(c.icon, 'cx-fa-cap-ico'), words);
        caps.append(row);
      }
      d.append(caps);
      const risk = node('p', 'cx-fa-text cx-fa-risk', `${W.risk} ${cyber ? W.cyberAdvice : W.canTurnOff} `);
      const learn = node('button', 'cx-fa-learn', W.learn);
      learn.type = 'button';
      learn.addEventListener('click', () => api.postMessage({ type: 'homeLearn', what: cyber ? 'fullAccessCyber' : 'fullAccess' }));
      risk.append(learn);
      d.append(risk);
      const foot = node('div', 'cx-fb-foot cx-fa-foot');
      const cancel = node('button', 'cx-fa-cancel', W.cancel);
      cancel.type = 'button';
      const ok = node('button', 'cx-fa-confirm');
      ok.type = 'button';
      ok.append(mark('warning', 'cx-fa-ok-mark'), node('span', '', W.confirm));
      foot.append(cancel, ok);
      d.append(foot);
      cover.append(d);
      let release = null;
      const handle = {
        close(done) {
          if (fullAccess !== handle) return;
          fullAccess = null;
          if (release) release();
          cover.remove();
          if (done) confirm(); else modeBtn.focus();
        },
      };
      fullAccess = handle;
      cancel.addEventListener('click', () => handle.close(false));
      ok.addEventListener('click', () => handle.close(true));
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) handle.close(false); });
      document.body.append(cover);
      /* As in Codex, Learn more has the focus when the dialog opens. */
      learn.focus();
      release = chromeOf().holdDialog(document, d, { controls: () => [learn, cancel, ok], dismiss: () => handle.close(false) });
    }
    /* A note at the top of the page, as Codex's home page gives one, gone after TOAST_MS or with its ×; the time is held
       while the pointer is on it and goes on from there once it leaves, as Codex's notes keep theirs. */
    let toastBox = null;
    let toastTimer = 0;
    function toast(text) {
      if (toastBox) toastBox.remove();
      clearTimeout(toastTimer);
      const t = node('div', 'home-toast');
      t.setAttribute('role', 'status');
      const x = node('button', 'home-toast-x');
      x.type = 'button';
      x.setAttribute('aria-label', 'Dismiss');
      x.append(svg('close'));
      const gone = () => { clearTimeout(toastTimer); if (toastBox === t) toastBox = null; t.remove(); };
      x.addEventListener('click', gone);
      t.append(svg('info'), node('span', 'home-toast-text', String(text).slice(0, 400)), x);
      document.body.append(t);
      toastBox = t;
      let left = TOAST_MS;
      let from = Date.now();
      let held = false;
      const run = () => { from = Date.now(); toastTimer = setTimeout(gone, left); };
      t.addEventListener('mouseenter', () => { if (toastBox !== t || held) return; held = true; clearTimeout(toastTimer); left = Math.max(0, left - (Date.now() - from)); });
      t.addEventListener('mouseleave', () => { if (toastBox !== t || !held) return; held = false; run(); });
      run();
    }
    document.addEventListener('keydown', (e) => {
      if (!statusBox || e.key !== 'Escape' || e.isComposing || dialog) return;
      e.preventDefault();
      closeStatus();
      box.focus();
    });

    /* ---- the "+" and "@" menu ---- */
    const askPlugins = () => { if (H.plugins === null && !H.askedPlugins) { H.askedPlugins = true; api.postMessage({ type: 'homePlugins', seq: ++seq }); } };
    const iconOf = (it) => (it.file ? (it.folder ? 'folder' : 'file') : it.kind === 'plugin' ? 'plug' : it.kind === 'slash' && it.icon ? it.icon : it.id === 'files' ? 'clip' : it.id === 'goal' ? 'target' : it.id === 'plan' ? 'bulb' : it.id === 'ide' ? 'code' : '');
    function drawMenu() {
      if (!menu) return;
      pop.replaceChildren();
      const items = menu.items;
      items.forEach((it, i) => {
        if (it.group && (i === 0 || it.group !== items[i - 1].group)) pop.append(node('div', 'home-group', it.group));
        /* Files' row says to type and puts an @ in the box. */
        const b = node('button', `home-item${i === menu.index ? ' active' : ''}${it.hint ? ' home-hint-row' : ''}`);
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.dataset.index = String(i);
        const words = node('span', 'home-words home-line');
        words.append(node('span', 'home-name', it.name));
        if (it.file && it.rel && it.rel !== it.name) words.append(node('span', 'home-desc', it.rel.slice(0, Math.max(0, it.rel.length - it.name.length - 1))));
        else if (it.description) words.append(node('span', 'home-desc', it.description));
        if (it.hint) b.append(words);
        else if (it.iconImage) {
          /* A plugin's own icon where the host gives one (a data: address), as on a conversation's page. */
          const img = node('img', 'home-plugin-icon');
          img.setAttribute('src', it.iconImage);
          img.setAttribute('alt', '');
          b.append(img, words);
        } else b.append(svg(iconOf(it)), words);
        /* MCP opens a list of its own, as its row's arrow says. */
        if (it.submenu) b.append(node('span', 'home-sub', '›'));
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => accept(it));
        pop.append(b);
      });
      /* Files says to type, that it is looking, or that the files could not be searched; nothing once none match. */
      if (menu.kind === 'at' && !items.some((it) => it.file)) {
        const hint = CC.filesHint(menu.token.query, menu.loading, menu.error);
        if (hint) pop.append(node('div', 'home-group', 'Files'), node('div', 'home-hint', hint));
      }
      if (H.plugins === null && menu.kind !== 'slash') pop.append(node('div', 'home-group', 'Plugins'), node('div', 'home-hint', 'Loading plugins…'));
      place(menu.kind === 'plus' ? addBtn : form, true);
    }
    const SKETCH = deps.sketch && typeof deps.sketch === 'object' ? deps.sketch : null;
    const sketchRow = () => { try { return SKETCH && typeof SKETCH.row === 'function' ? SKETCH.row() : false; } catch (_) { return false; } };
    const rowsNow = () => plusRows({ plan: H.plan, plugins: H.plugins || [], sketch: sketchRow() });
    function openPlus() {
      const again = popFor === addBtn;
      closePop(false);
      if (again) return;
      askPlugins();
      menu = { kind: 'plus', items: rowsNow(), index: 0 };
      show(addBtn, 'home-menu', true, false);
      drawMenu();
    }
    function openAt(token) {
      askPlugins();
      const q = token.query;
      if (q && H.foundFor !== q) { H.foundFor = q; H.found = null; H.foundError = ''; api.postMessage({ type: 'homeFiles', seq: ++seq, query: q }); }
      const files = q && H.foundFor === q ? H.found : null;
      const items = CC.atItems(rowsNow(), q, files || []);
      const index = menu && menu.kind === 'at' ? Math.min(menu.index, Math.max(0, items.filter((x) => !x.hint).length - 1)) : 0;
      if (!menu || menu.kind !== 'at') { closePop(false); show(null, 'home-menu', true, false); }
      menu = { kind: 'at', items: items.filter((x) => !x.hint), token, index, loading: !!q && files === null, error: q && H.foundFor === q ? H.foundError || '' : '' };
      drawMenu();
    }
    function openSlash(token) {
      const items = slashRows(token.query, { ide: H.ide === true, plan: H.plan, goal: H.goal, init: !!(H.codex && H.codex.init), whole: box.value, sketch: sketchRow() });
      if (!items.length) { if (menu) closePop(false); return; }
      const index = menu && menu.kind === 'slash' ? Math.min(menu.index, items.length - 1) : 0;
      if (!menu || menu.kind !== 'slash') { closePop(false); show(null, 'home-menu', true, false); }
      menu = { kind: 'slash', items, token, index };
      drawMenu();
    }
    function setIde(on) {
      if (H.ide === null) return;
      H.ide = on === true;
      paint();
      api.postMessage({ type: 'homeIde', on: H.ide });
    }
    function accept(it) {
      const m = menu;
      closePop(false);
      const text = box.value;
      if (it.kind === 'slash') {
        /* MCP keeps the "/" in the box while its list is open, as Codex's does; the others take the command out. */
        if (m && m.kind === 'slash') put(it.id === 'mcp' ? { text: `/${text.slice(m.token.end)}`, caret: 1 } : { text: text.slice(m.token.end).replace(/^ /, ''), caret: 0 });
        /* Goal first turns plan mode off, as Codex's command does. */
        if (it.id === 'goal') { H.plan = false; H.goal = true; paint(); }
        else if (it.id === 'plan') { H.plan = !H.plan; paint(); }
        else if (it.id === 'ide') setIde(H.ide !== true);
        else if (it.id === 'feedback') api.postMessage({ type: 'homeFeedback', open: true });
        else if (it.id === 'status') api.postMessage({ type: 'homeStatus', model: H.model });
        else if (it.id === 'mcp') { openMcp(null); api.postMessage({ type: 'homeMcp', seq: ++mcpSeq }); return; }
        else if (it.id === 'init') { const { goal, ...picked } = picksOf(H, box.value); api.postMessage({ type: 'homeInit', ...picked }); }
        /* Sketch opens its editor, which takes the focus. */
        else if (it.id === 'sketch') { if (SKETCH) SKETCH.open(); return; }
        box.focus();
        return;
      }
      if (it.file) {
        const token = it.folder ? `@${it.rel}/` : `@${it.rel}`;
        if (!H.refs.some((r) => r.token === token)) H.refs.push({ token, path: it.path });
        put(CC.insertAt(text, m.token, token));
        return;
      }
      if (it.kind === 'plugin' && it.mention) {
        const token = `@${it.mention.name}`;
        if (!H.refs.some((r) => r.token === token)) H.refs.push({ token, mention: { kind: 'plugin', name: it.mention.name, path: it.mention.path } });
        if (m && m.kind === 'at') put(CC.insertAt(text, m.token, token));
        else put(CC.insertAt(text, { start: box.selectionStart, end: box.selectionEnd }, token));
        return;
      }
      /* An action from the "@" menu takes the @ and the words after it out of the box. */
      if (m && m.kind === 'at') put({ text: text.slice(0, m.token.start) + text.slice(m.token.end).replace(/^ /, ''), caret: m.token.start });
      if (it.id === 'search') {
        const at = box.selectionStart;
        const head = box.value.slice(0, at);
        const lead = head && !/\s$/.test(head) ? ' ' : '';
        put({ text: `${head}${lead}@${box.value.slice(at)}`, caret: at + lead.length + 1 });
        onInput();
      } else if (it.id === 'files') api.postMessage({ type: 'homePick' });
      else if (it.id === 'sketch') { if (SKETCH) SKETCH.open(); }
      else if (it.id === 'goal') { H.plan = false; H.goal = true; paint(); box.focus(); }
      else if (it.id === 'plan') { H.plan = !H.plan; paint(); box.focus(); }
    }
    /* True while put() writes into the box, so that onInput does not read that input as typing for the menus. */
    let putting = false;
    function put(r) {
      if (!r) return;
      putting = true;
      let done = false;
      try { done = typeof deps.put === 'function' && deps.put(r.text, r.caret) === true; } finally { putting = false; }
      if (done) return;
      box.value = r.text;
      box.focus();
      box.setSelectionRange(r.caret, r.caret);
    }
    function onInput() {
      if (!H.codex || putting) return;
      const slash = slashToken(box.value, box.selectionStart);
      /* MCP's list open: the words after the "/" filter it, as Codex's submenu; without the "/" it closes. */
      if (mcpOpen) { if (slash) { openMcp(mcpOpen.m, slash.query); return; } closePop(false); }
      if (slash) { openSlash(slash); return; }
      if (menu && menu.kind === 'slash') closePop(false);
      const token = atToken(box.value, box.selectionStart);
      if (token) openAt(token);
      else if (menu && menu.kind === 'at') closePop(false);
    }

    /* ---- the model button and its popup ---- */
    /* Codex's two views (codex-chrome.js pickerShell) in the page's popup box: the slider, and the list of models its
       head flips to. */
    let modelShell = null;
    /* Ultra or Persistent picked while the choice is explicit: Codex's words in the head for a while (codex-chrome.js
       usageNote), until the box closes. */
    const homeUsage = CH.usageNote({ win: window, end: () => CH.pickerHeadPlain(pop.querySelector('.cx-mp-top')) });
    /* The speeds the host offers for the model the new conversation runs ('homeSpeeds'), for the head's speed control
       (codex-chrome.js speedControl): asked as the box opens and as its model changes, and again once one is picked. */
    let speedSeq = 0;
    let speedsFor = '';
    const askSpeeds = (more = {}) => { speedsFor = H.model; api.postMessage({ type: more.type || 'homeSpeeds', seq: ++speedSeq, model: H.model, ...(more.tier !== undefined ? { tier: more.tier } : {}) }); };
    function openModel() {
      /* Retry loading models: the host asks Codex again and tells the page, the asks Codex's composer makes from the
         start (codex-chrome.js modelRetries); a click while they load does nothing. */
      if (modelState() === 'failed') { H.codex.modelState = 'loading'; paint(); homeRetries.again(); return; }
      if (modelState()) return;
      const again = popFor === modelBtn;
      closePop(false);
      homeUsage.clear();
      if (again || !modelInfo()) return;
      askSpeeds();
      if (!modelShell) modelShell = CH.pickerShell(pop, { doc: document, win: window, close: (refocus) => closePop(refocus) });
      popFor = modelBtn;
      modelBtn.setAttribute('aria-expanded', 'true');
      pop.className = 'home-pop home-model';
      pop.hidden = false;
      pop.replaceChildren(modelShell.root);
      drawModel();
      modelShell.open(modelBtn);
    }
    /* The slider's drag under way (codex-chrome.js pickerDrag): the box is drawn again once it is let go. */
    let homeDrag = null;
    let homeHeld = false;
    function drawModel() {
      const info = modelInfo();
      if (!info || !modelShell) return;
      if (homeDrag && homeDrag.dragging()) { homeHeld = true; return; }
      const models = info.models || [];
      const known = models.find((x) => x.id === H.model) || CH.pillKnown(H.model, null, info.hidden) || null;
      const efforts = known && Array.isArray(known.efforts) && known.efforts.length ? known.efforts : H.effort ? [H.effort] : [];
      const set = CH.defaultSet(models.map((m) => ({ id: m.id, efforts: m.efforts })));
      const slug = String(H.model || '').replace(/^codex\//, '');
      /* The choice is explicit when, the first time the box opens, the model and effort are no pair of the set. */
      if (H.explicit === null && set.length) H.explicit = !set.includes(`${slug}:${H.effort}`);
      const names = {};
      for (const m of models) names[String(m.id).replace(/^codex\//, '')] = m.name;
      if (known && !names[slug]) names[slug] = known.name;
      const explicit = H.picked || H.explicit === true;
      const s = CH.sliderOf({ set, names, model: H.model, effort: H.effort, picked: explicit, efforts });
      /* The head is the "Select model" button (codex-chrome.js pickerHead): on Codex's default slider the pair in one
         line ("5.6 Sol Light ›"), else the effort's name over the model; Reset to default in its corner while the choice
         is explicit. */
      let reset = null;
      if (CH.resetShown(set, { model: H.model, effort: H.effort, picked: explicit })) {
        reset = node('button', 'home-reset');
        reset.type = 'button';
        /* Its words in the page's hover over it, as Codex's (tooltipSide "top"), not a native one. */
        hover(reset, () => [CH.RESET_WORDS], { center: true, side: 'top' });
        reset.setAttribute('aria-label', CH.RESET_WORDS);
        const face = node('span', 'cx-mp-reset-in');
        face.append(svg('reset'));
        reset.append(face);
        reset.addEventListener('click', () => {
          const t = CH.resetTarget(set, info.def);
          if (!t) return;
          H.model = `codex/${t.model}`;
          H.effort = t.effort;
          H.picked = false;
          H.explicit = false;
          paint();
          drawModel();
        });
      }
      const pair = s.kind === 'default';
      /* The speed control, lit in the colour of the effort in use, as Codex's. */
      if (speedsFor !== H.model) askSpeeds();
      let speedEl = null;
      const headSpeed = (tone) => {
        if (speedEl && speedEl.closeMenu) speedEl.closeMenu();
        speedEl = CH.speedControl(document, { speeds: H.speeds, set: (tier) => askSpeeds({ type: 'homeSpeed', tier: tier || '' }), tip: (el, lines) => hover(el, () => lines), win: window });
        if (speedEl) speedEl.dataset.tone = tone;
        return speedEl;
      };
      /* The head for `value` (the effort in use, or one the pointer drags over), Persistent's words while it is held. */
      const headFor = ({ value = H.effort, model = slug, note = '', held = false } = {}) => {
        const h = CH.pickerHead(document, {
          pair,
          effort: { text: CH.effortName(value), cls: pair ? 'home-pair-effort' : `home-effort-name${value === 'persistent' ? ' home-orbit' : CH.isMax(value) ? ' home-max' : ''}${held ? ' cx-mp-hold' : ''}` },
          model: pair ? CH.shortName(names[model] || model) : CH.modelShort(H.model, known),
          reset,
          usage: !pair && !note && homeUsage.shows(H.model, value),
          note,
          speed: headSpeed(value === 'persistent' ? 'orbit' : CH.isMax(value) ? 'max' : ''),
        });
        h.toggle.addEventListener('click', (c) => modelShell.flip('advanced', { keyboard: c.detail === 0 }));
        return h;
      };
      let { top } = headFor();
      /* Persistent is apart from the track, as on Codex's slider (codex-chrome.js persistentApart). */
      const apart = CH.persistentApart(s, H.effort);
      const stops = apart.track;
      const n = stops.length || 1;
      const at = apart.at;
      const all = stops.length + (apart.persistent ? 1 : 0) || 1;
      const place = apart.on ? all : at + 1;
      /* Ultra, Codex's highlighted effort (codex-chrome.js isMax). */
      const max = !apart.on && !!stops[at] && CH.isMax(stops[at].effort);
      const track = node('div', `home-effort-track${max ? ' max' : ''}`);
      track.tabIndex = 0;
      /* The live line names the stop in use (codex-chrome.js powerSaid), on the default slider by its model. */
      const said = CH.powerSaid({ model: s.kind === 'default' ? CH.shortName(names[s.stops[at].model] || s.stops[at].model) : CH.modelShort(H.model, known), effort: H.effort, place, all });
      const fill = node('span', 'home-effort-fill');
      fill.style.width = n > 1 ? CH.stopPlace(at / (n - 1)) : '100%';
      track.append(fill);
      /* A stop of the default slider may be another model's: the new conversation then runs that one at that effort. */
      const pick = (stop) => {
        if (!stop) return;
        const model = `codex/${stop.model}`;
        if (model === H.model && stop.effort === H.effort) return;
        if (model !== H.model && !models.some((m) => m.id === model)) return;
        homeUsage.pick(model, stop.effort, !pair && model === H.model);
        H.model = model;
        H.effort = stop.effort;
        paint();
        drawModel();
      };
      stops.forEach((v, i) => {
        const b = node('button', `home-effort-stop${apart.on ? '' : i === at ? ' current' : i < at ? ' filled' : ''}`);
        b.type = 'button';
        b.dataset.effort = v.effort;
        b.dataset.model = v.model;
        b.title = v.name;
        b.style.left = n > 1 ? CH.stopPlace(i / (n - 1)) : '50%';
        b.addEventListener('click', () => pick(v));
        track.append(b);
      });
      /* The arrow keys go along the track, up to its last stop as on Codex's slider; Persistent is picked by its button. */
      track.addEventListener('keydown', (k) => {
        if (k.key !== 'ArrowLeft' && k.key !== 'ArrowRight') return;
        k.preventDefault();
        if (!(apart.on && k.key === 'ArrowRight')) pick(stops[apart.on ? stops.length - 1 : Math.max(0, Math.min(stops.length - 1, at + (k.key === 'ArrowRight' ? 1 : -1)))]);
        const t = pop.querySelector('.home-effort-track');
        if (t) t.focus();
      });
      /* Persistent's button: a click goes to Persistent, and again back to the effort it came from. */
      let row = track;
      let persistentBtn = null;
      if (apart.persistent) {
        row = node('div', `home-effort-row${apart.on ? ' orbit' : ''}`);
        const b = node('button', `home-effort-persistent${apart.on ? ' current' : ''}`);
        persistentBtn = b;
        b.type = 'button';
        b.setAttribute('role', 'menuitemcheckbox');
        b.setAttribute('aria-checked', apart.on ? 'true' : 'false');
        b.setAttribute('aria-label', CH.effortName('persistent'));
        b.innerHTML = CH.PERSISTENT_MARK;
        /* The slider keeps the focus, so that the arrow keys go on along the track, as on Codex's slider. */
        const refocus = () => { const t = pop.querySelector('.home-effort-track'); if (t) t.focus(); };
        b.addEventListener('click', () => {
          if (apart.on) { pick(CH.persistentBack(stops, H.persistentFrom)); refocus(); return; }
          H.persistentFrom = H.effort;
          pick(apart.persistent);
          refocus();
        });
        row.append(track, b);
        /* The lights orbiting Persistent's band, as on a conversation's page (codex-chrome.js orbitSparks). */
        if (apart.on) {
          const sparks = node('canvas', 'home-effort-sparks');
          sparks.setAttribute('aria-hidden', 'true');
          row.append(sparks);
          const joined = !H.orbitWas;
          setTimeout(() => CH.orbitSparks(sparks, { joined, stops: () => CH.stopPlaces(row) }), 0);
        }
      }
      H.orbitWas = apart.on;
      /* The pointer and the wheel, as on a conversation's page (codex-chrome.js pickerDrag). */
      const redrawHead = (opts) => { const next = headFor(opts).top; if (top.parentNode) top.replaceWith(next); top = next; };
      homeDrag = CH.pickerDrag(track, {
        doc: document, win: window, persistent: persistentBtn, at, on: apart.on, pull: !pair && !!apart.persistent,
        start: () => { if (homeUsage.clear()) CH.pickerHeadPlain(top); },
        show: (i, picked) => {
          const st = i === null ? null : stops[i];
          redrawHead(st ? { value: st.effort, model: st.model } : {});
          if (picked && st) modelShell.said.textContent = CH.powerSaid({ model: pair ? CH.shortName(names[st.model] || st.model) : CH.modelShort(H.model, known), effort: st.effort, place: i + 1, all });
        },
        pick: (i) => { pick(stops[i]); if (!pair && apart.persistent) redrawHead({ value: stops[i].effort }); },
        pickPersistent: () => { H.persistentFrom = H.effort; pick(apart.persistent); redrawHead({ value: 'persistent' }); },
        confirm: () => { closePop(false); box.focus(); },
        hold: (state) => redrawHead(state === 'holding' ? { value: 'persistent', note: CH.KEEP_WORDS, held: true } : state === 'ready' ? { value: 'persistent' } : { value: stops[Math.max(0, stops.length - 1)].effort }),
        end: () => { if (homeHeld) { homeHeld = false; drawModel(); } },
      });
      /* The track in Codex's room round it. */
      const slide = node('div', 'cx-mp-slide');
      slide.append(row);
      const had = document.activeElement;
      const focused = !!had && pop.contains(had) && (had.classList.contains('home-effort-track') || had.classList.contains('home-effort-persistent'));
      modelShell.slider(modelShell.simple, top, slide, { track, persistent: persistentBtn, words: said });
      if (focused && document.activeElement !== track) track.focus();
      /* The list: Default, then the models Codex lists; a pick takes the model at the effort Codex's composer gives it
         (codex-chrome.js pickEffort), Default the default slider's pair, and either flips back to the slider. */
      const rows = CH.pickerRows({ models, model: H.model, effort: H.effort, set, explicit: s.kind !== 'default' });
      modelShell.fill(rows, {
        pick: (r) => {
          if (r.kind === 'default') {
            const t = r.checked ? null : CH.resetTarget(set, info.def);
            if (t) { H.model = `codex/${t.model}`; H.effort = t.effort; H.picked = false; H.explicit = false; }
          } else {
            const p = pickModel(models, r.id, H.effort, H.model);
            if (p) { H.model = p.model; H.effort = p.effort; H.picked = true; }
          }
          paint();
          drawModel();
          modelShell.flip('simple');
        },
      });
    }

    /* ---- the buttons ---- */
    gear.addEventListener('click', () => openList(gear, SETTINGS_ROWS, (r) => api.postMessage({ type: 'homeSettings', id: r.id })));
    addBtn.addEventListener('click', openPlus);
    /* Full access only once Codex's dialog is confirmed, as its composer asks on the home page too. */
    const modeRows = () => CH.approvalRows((H.codex && H.codex.modes) || [], H.mode)
      .map((r) => ({ id: r.value, label: r.name, description: r.description, current: r.current, mark: r.mark, tick: r.tick, warn: r.warn, disabled: r.disabled }));
    modeBtn.addEventListener('click', () => { modesStyle(); openList(modeBtn, modeRows(),
      (r) => { const set = () => { H.mode = r.id; paint(); box.focus(); }; if (r.id === 'full-access') askFullAccess(set); else set(); },
      { above: true, head: H.codex ? { text: H.codex.title, learn: !!H.codex.learn } : null, cls: 'home-modes' }); });
    goalBtn.addEventListener('click', () => { H.goal = false; paint(); box.focus(); });
    planBtn.addEventListener('click', () => { H.plan = false; paint(); box.focus(); });
    modelBtn.addEventListener('click', openModel);
    ideBtn.addEventListener('click', () => setIde(false));
    /* The information box, as a conversation's: a line for each row, its value copied with a click and saying "copied" in
       its place for a moment; 6px above the ℹ button. */
    function closeInfo() { if (infoBox && !infoBox.hidden) { infoBox.hidden = true; infoBox.replaceChildren(); } }
    function copied(b, text) {
      api.postMessage({ type: 'homeCopy', text });
      b.textContent = 'copied';
      b.classList.add('copied');
      setTimeout(() => { b.classList.remove('copied'); b.textContent = text; }, INFO_COPIED_MS);
    }
    function openInfo() {
      if (!infoBox) return;
      const rows = INFO_ROWS.map((r) => {
        const v = node('button', 'home-info-value', r.value);
        v.type = 'button';
        v.title = 'Click to copy';
        v.addEventListener('click', (e) => { e.stopPropagation(); copied(v, r.value); });
        const line = node('div', 'home-info-row');
        line.append(node('span', 'home-info-label', r.label), v);
        return line;
      });
      infoBox.replaceChildren(...rows);
      infoBox.hidden = false;
      const at = infoPlace(infoBtn.getBoundingClientRect(), form.getBoundingClientRect(), infoBox.offsetWidth, window.innerWidth);
      infoBox.style.bottom = `${at.bottom}px`;
      infoBox.style.left = `${at.left}px`;
    }
    if (infoBtn) {
      infoBtn.title = INFO_TITLE;
      infoBtn.setAttribute('aria-label', INFO_TITLE);
      infoBtn.addEventListener('click', (e) => { e.stopPropagation(); closePop(false); if (infoBox && !infoBox.hidden) closeInfo(); else openInfo(); });
    }
    if (infoBox) document.addEventListener('click', (e) => { if (!infoBox.hidden && !infoBox.contains(e.target)) closeInfo(); });
    if (soundBtn) {
      soundBtn.addEventListener('click', () => {
        const s = H.tools.sound;
        s.on = !s.on;
        paint();
        api.postMessage({ type: 'homeSound', on: s.on });
        const kit = deps.kit && deps.kit();
        if (s.on && kit && typeof kit.chime === 'function') { try { kit.chime('done'); } catch (_) { /* no audio here */ } }
      });
    }
    /* The hovers of the approval mode, the model and the IDE context switch, in Codex's words. */
    let tipBox = null;
    let tipTimer = 0;
    let tipFor = null;
    let tipSeq = 0;
    let tipWatch = null;
    const hideTip = () => {
      clearTimeout(tipTimer);
      if (tipWatch) { tipWatch.disconnect(); tipWatch = null; }
      if (tipBox) { tipBox.remove(); tipBox = null; }
      if (tipFor && tipFor.dataset.homeTipId) CH.describedBy(tipFor, tipFor.dataset.homeTipId, false);
      tipFor = null;
    };
    /* Whether `btn` is still in the page and visible: not removed, not hidden, and not inside a hidden element. */
    const tipTargetShown = (btn) => !!btn && btn.isConnected && !btn.hidden && (typeof btn.getClientRects !== 'function' || btn.getClientRects().length > 0);
    /* A removed or hidden control fires no mouseleave or blur, so while a hover shows, a page change that removes or
       hides its control closes the hover. Backspace in the box, for one, turns plan mode off and hides Plan's pill
       under the pointer. */
    const watchTip = () => {
      if (tipWatch || typeof MutationObserver !== 'function' || !document.body) return;
      tipWatch = new MutationObserver(() => { if (tipFor && !tipTargetShown(tipFor)) hideTip(); });
      tipWatch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
    };
    /* The same for a resize that hides the control (watchTip covers changes to the page). */
    if (typeof window === 'object' && window && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', () => { if (tipFor && !tipTargetShown(tipFor)) hideTip(); });
    }
    /* A part of a hover's line: its words, a break, or a key drawn as Codex's keyboard badge, the page's .home-tip-key
       (chat-sidebar.js) in its variant 'tooltip', as by "+" and the model, or 'button', as /ide is. */
    const tipPart = (p) => {
      if (p && typeof p === 'object' && p.br) return document.createElement('br');
      if (p && typeof p === 'object' && p.kbd) return node('span', `home-tip-key home-tip-key-${p.variant === 'button' ? 'button' : 'tooltip'}`, String(p.kbd));
      return document.createTextNode(String(p));
    };
    /* The box by `btn`, which it describes while it shows, as Codex's tooltips do: at its left 6px over it, or with
       `center` centred `gap` px from it (TIP_GAP) with its words centred, as Codex's composer draws the ones of its
       footer: under it (`side` 'bottom', the composer's) where the page has room for it there, else over it, and the
       other way round for `side` 'top'; `tight` for the lines Codex sets closer (IDE context's, Goal's). Each line is a
       string or its parts (tipPart); one with a key lays them in a row. */
    const showTip = (btn, lines, { center = false, side = 'bottom', tight = false, gap = TIP_GAP } = {}) => {
      hideTip();
      /* No hover for a control that was removed or hidden during the hover delay. */
      if (!tipTargetShown(btn)) return;
      tipBox = node('div', `home-tip${center ? ' home-tip-center' : ''}${tight ? ' home-tip-tight' : ''}`);
      tipBox.setAttribute('role', 'tooltip');
      tipBox.id = `home-tip-${++tipSeq}`;
      lines().forEach((w, i) => {
        const parts = Array.isArray(w) ? w : [w];
        const row = parts.some((x) => x && typeof x === 'object' && x.kbd);
        const l = node('div', `${i ? 'home-tip-sub' : 'home-tip-main'}${row ? ' home-tip-row' : ''}`);
        l.append(...parts.map(tipPart));
        tipBox.append(l);
      });
      document.body.append(tipBox);
      const a = btn.getBoundingClientRect();
      const w = tipBox.offsetWidth;
      const h = tipBox.offsetHeight;
      const left = center ? a.left + a.width / 2 - w / 2 : a.left;
      tipBox.style.left = Math.max(TIP_EDGE, Math.min(left, innerWidth - w - TIP_EDGE)) + 'px';
      if (!center) tipBox.style.top = Math.max(TIP_EDGE, a.top - h - TIP_GAP_LEFT) + 'px';
      else {
        const over = a.top - gap - h;
        const under = a.top + a.height + gap;
        const fitsUnder = under + h <= innerHeight - TIP_EDGE;
        const fitsOver = over >= TIP_EDGE;
        tipBox.dataset.side = side === 'top' ? (fitsOver || !fitsUnder ? 'top' : 'bottom') : (fitsUnder || !fitsOver ? 'bottom' : 'top');
        tipBox.style.top = (tipBox.dataset.side === 'top' ? Math.max(TIP_EDGE, over) : under) + 'px';
      }
      btn.dataset.homeTipId = tipBox.id;
      CH.describedBy(btn, tipBox.id, true);
      tipFor = btn;
      watchTip();
    };
    const hover = (btn, lines, opts) => {
      btn.addEventListener('mouseenter', () => {
        clearTimeout(tipTimer);
        tipTimer = setTimeout(() => showTip(btn, lines, opts), 300);
      });
      btn.addEventListener('mouseleave', hideTip);
      btn.addEventListener('mousedown', hideTip);
      /* The focus come from the keys shows it at once, as Codex's: back on the pill after its popup closes, among others. */
      btn.addEventListener('focus', () => { if (keysOn(btn)) showTip(btn, lines, opts); });
      btn.addEventListener('blur', () => { if (tipFor === btn) hideTip(); });
    };
    hover(addBtn, () => ADD_HOVER, { center: true });
    hover(goalBtn, () => [GOAL_WORDS.clear], { center: true, tight: true });
    hover(planBtn, () => [PLAN_WORDS.off], { center: true });
    /* The approval mode's and the model's are footer hovers too, as in Codex's composer: centred under them where the
       page has room, 2px from them as Codex's dropdowns have them; the model's key laid after its words in the line. */
    hover(modeBtn, () => MODE_HOVER, { center: true, gap: TIP_GAP_MENU });
    hover(modelBtn, () => {
      if (modelState()) return [modelState() === 'failed' ? CH.MODEL_STATE_WORDS.unavailable : CH.MODEL_STATE_WORDS.loading];
      const info = modelInfo();
      const set = info ? CH.defaultSet((info.models || []).map((m) => ({ id: m.id, efforts: m.efforts }))) : [];
      const [words, key] = modelHover(CH.sliderOf({ set, model: H.model, effort: H.effort, picked: H.picked || H.explicit === true }).kind !== 'default');
      const own = H.model ? modelParts(info, H.model, H.effort).own : '';
      return [...(own ? [own] : []), [words, { kbd: key, variant: 'tooltip' }]];
    }, { center: true, gap: TIP_GAP_MENU });
    hover(ideBtn, ideTip, { center: true, tight: true });
    /* The buttons the page names only by their title (Settings, the note's close, Add files, the info and sound buttons,
       Start) have it drawn as the others' hovers are, as the browser does not show a webview's title in every VS Code:
       the title is lent while the pointer is on the button, so that the browser raises none of its own, and given back
       as it leaves. */
    const lendTip = (btn) => {
      if (!btn) return;
      let words = '';
      btn.addEventListener('mouseenter', () => { words = btn.getAttribute('title') || words; btn.removeAttribute('title'); });
      btn.addEventListener('mouseleave', () => { if (btn.getAttribute('title') === null && words) btn.setAttribute('title', words); });
      hover(btn, () => [btn.getAttribute('title') || words || btn.getAttribute('aria-label') || ''], { center: true });
    };
    for (const b of [gear, infoBtn, soundBtn, $('homeAttach'), $('start'), form ? form.querySelector('.home-note-x') : null]) lendTip(b);
    /* Ctrl+Shift+M opens the model's box, as on Codex's page: Ctrl itself, also on a Mac (codex-chrome.js modelKey).
       Taken as the key reaches the window, so that VS Code does not also open its Problems panel (codex-chrome.js). */
    window.addEventListener('keydown', (e) => {
      if (!H.codex || modelBtn.hidden || !CH.modelKey(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openModel();
    }, true);

    document.addEventListener('mousedown', (e) => {
      /* The model box's speed menu sits over it, outside the box: a click in it is the box's. */
      if (e.target && e.target.closest && e.target.closest('.cx-mp-speeds')) return;
      if (!pop.hidden && !pop.contains(e.target) && !(popFor && popFor.contains(e.target)) && e.target !== box) closePop(false);
    }, true);
    box.addEventListener('input', onInput);
    box.addEventListener('click', onInput);
    /* The caret moved back into a "/" or an "@" by the keys opens its menu again, as in Codex's composer. */
    box.addEventListener('keyup', (e) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) onInput(); });
    /* Backspace with the caret at the start of the box turns plan mode off, as in Codex's composer. */
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Backspace' || e.isComposing || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || !H.codex || !H.plan || box.selectionStart !== 0 || box.selectionEnd !== 0) return;
      e.preventDefault();
      H.plan = false;
      paint();
    });
    /* While a menu is open, the keys move in it: Up, Down, Enter or Tab to pick, Esc to close. */
    document.addEventListener('keydown', (e) => {
      if (pop.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(true); return; }
      if (menu) {
        const n = menu.items.length;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          if (!n) return;
          menu.index = (menu.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
          drawMenu();
          return;
        }
        if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.isComposing) {
          const it = menu.items[menu.index];
          if (!it) return;
          e.preventDefault();
          e.stopPropagation();
          accept(it);
        }
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...pop.querySelectorAll('.home-item')];
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement);
      const next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
      if (next) next.focus();
    }, true);

    /* The information and chime buttons as the host says: { info, sound: { shown, on } }. */
    function toolsFrom(t) {
      const o = t && typeof t === 'object' ? t : {};
      const s = o.sound && typeof o.sound === 'object' ? o.sound : {};
      H.tools = { info: o.info === true, sound: { shown: s.shown === true, on: s.on !== false } };
    }
    function onMessage(m) {
      if (!m || typeof m.type !== 'string') return false;
      if (m.type === 'homeCodex') {
        H.codex = m.on === true ? { modes: Array.isArray(m.modes) ? m.modes : [], title: String(m.title || ''), learn: m.learn === true, model: m.model && typeof m.model === 'object' ? m.model : null,
          init: m.init === true, modelState: ['loading', 'failed'].includes(m.modelState) ? m.modelState : '' } : null;
        if (!H.codex) H.ask = typeof m.ask === 'string' ? m.ask : '';
        /* Could not be listed: loading still while Codex's composer would ask again (codex-chrome.js modelRetries). */
        if (H.codex && H.codex.model) homeRetries.listed();
        else if (H.codex && H.codex.modelState === 'failed') H.codex.modelState = homeRetries.failed();
        if (H.codex && !H.codex.modes.some((x) => x.value === H.mode)) H.mode = typeof m.mode === 'string' ? m.mode : '';
        const info = modelInfo();
        if (info && (!H.model || !H.picked)) ({ model: H.model, effort: H.effort } = homeChoice(info));
        H.ide = H.codex && typeof m.ide === 'boolean' ? m.ide : null;
        if (H.codex) toolsFrom(m.tools);
        if (!H.codex) { closePop(false); H.plan = false; H.goal = false; H.files = []; H.refs = []; H.model = ''; H.effort = ''; H.picked = false; H.explicit = null; }
        paint();
        return true;
      }
      if (m.type === 'homePicked' && H.codex && Array.isArray(m.items)) {
        for (const f of m.items) if (f && typeof f.path === 'string' && !H.files.some((x) => x.path === f.path) && H.files.length < MAX_PICKED) H.files.push({ path: f.path, name: String(f.name || f.path) });
        paint();
        box.focus();
        return true;
      }
      if (m.type === 'homeSpeeds') {
        if (m.seq !== speedSeq) return true;
        const sp = m.speeds && Array.isArray(m.speeds.tiers) ? m.speeds : null;
        H.speeds = sp && sp.tiers.length ? { tiers: sp.tiers.filter((t) => t && typeof t.id === 'string' && t.id).slice(0, 8), selected: typeof sp.selected === 'string' && sp.selected ? sp.selected : null } : null;
        if (popFor === modelBtn && !pop.hidden) drawModel();
        return true;
      }
      if (m.type === 'homePlugins') {
        H.plugins = (Array.isArray(m.plugins) ? m.plugins : []).filter((p) => p && p.name && p.mention);
        if (menu) { menu.items = menu.kind === 'plus' ? rowsNow() : menu.items; if (menu.kind === 'at') openAt(menu.token); else drawMenu(); }
        return true;
      }
      if (m.type === 'homeFiles') {
        if (typeof m.query !== 'string' || m.query !== H.foundFor) return true;
        H.found = (Array.isArray(m.files) ? m.files : []).filter((f) => f && typeof f.path === 'string' && typeof f.rel === 'string').slice(0, 50);
        H.foundError = typeof m.error === 'string' ? m.error.slice(0, 400) : '';
        if (menu && menu.kind === 'at') openAt(menu.token);
        return true;
      }
      if (m.type === 'homeIdeState' && H.codex && typeof m.on === 'boolean') { H.ide = m.on; paint(); return true; }
      if (m.type === 'homeTools' && H.codex) { toolsFrom(m); paint(); return true; }
      if (m.type === 'homeMcp' && H.codex) { if (m.seq === mcpSeq && mcpOpen) openMcp(m, mcpOpen.query); return true; }
      if (m.type === 'homeStatus' && H.codex) { showStatus(m); return true; }
      if (m.type === 'homeFeedbackOpen' && H.codex) { openFeedback(m); return true; }
      if (m.type === 'homeFeedbackDone') { feedbackDone(m); return true; }
      if (m.type === 'homeToast' && typeof m.text === 'string') { toast(m.text); return true; }
      return false;
    }

    return {
      onMessage,
      /* What goes with the message `text`, then let go of. */
      picks(text) {
        const out = picksOf(H, text);
        H.plan = false; H.goal = false; H.files = []; H.refs = [];
        closePop(false);
        paint();
        return out;
      },
      /* Whether a key the message box hears is the menu's. */
      menuOpen: () => !pop.hidden && !!menu,
      /* A note at the top of the page, as Codex's home page gives one (a picture left out, media/home-attach.js). */
      toast: (text) => toast(text),
      /* Whether the words of the message are the new conversation's goal, when Codex offers no Sketch. */
      goalOn: () => !!H.codex && H.goal === true,
    };
  }

  return { SETTINGS_ROWS, PLACEHOLDER, modeMark, MODES_STYLE, MODE_HOVER, MODEL_KEY, modelHover, ADD_HOVER, IDE_WORDS, ideTip, GOAL_WORDS, PLAN_WORDS, TIP_GAP, TIP_GAP_MENU, TIP_EDGE, CLEAR_MARK, FULL_ACCESS_WORDS, cyberModel,
    plusRows, atToken, namedIn, pickModel, slashMatcher, slashScore, goalQuery, beyondCommand, slashRows, slashToken, mcpRows, MCP_NONE, homeStatusRows, TOAST_MS, FEEDBACK_WORDS, TOOLS_GAP,
    INFO_ROWS, INFO_TITLE, chimeTitle, INFO_COPIED_MS, infoPlace, ROW_KEEP, ROW_AGAIN, modelParts, modelLabel, homeChoice, picksOf, create };
}));
