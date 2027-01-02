// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Statements of the handbook in docs/ and the README that the code decides, each read against the code it describes:
 * which agents a supervisor of each agent can start and suggest answers for, when the token mode is first asked for,
 * what /tasks opens on a Claude Code page, what the background pill opens on each page and on which pages a card of
 * the agent map with no details opens its list, that a Claude Code conversation keeps its own permission mode, what a
 * supervisor's icon is in the Supervisor panel, where the chat page's scheduled task cards are and which buttons they
 * have, that a Commands table of commands left out of the Command Palette says so, which card the agent map's tables
 * leave out, how the 100 active conversations of a supervisor's list limit it, what the background pill says when a
 * Claude Code conversation's subagent failed, and how a Claude Code command left running in the background looks once
 * it ends; what the background pill says with only subagents that ended, that settings.md names no button for Open
 * Codex, what the New bar's halves are named while the hourglass for a temporary conversation is on, what the subagent
 * filter's pill reads, that the Agent Tower Chat view has no close button, the plan bar's word at its start, the name of
 * the Supervisor panel's button that archives closed plan rows, and that a Claude Code conversation asks to sign in with
 * its sign-in page, not a card; the words on a supervisor's own message, that New conversations leaves out the
 * conversations open when it is turned on, the words before a call's count, and the parts of Agent Tower's notices that
 * come in Chinese.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const doc = (name) => read(path.join('docs', name));
  /* The section of `text` under the heading `head` (any level), up to the next heading of the same or a higher level. */
  const section = (text, head) => {
    const lines = text.split('\n');
    const at = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+ /, '') === head);
    if (at < 0) return '';
    const level = lines[at].match(/^#+/)[0].length;
    const end = lines.findIndex((l, i) => i > at && /^#{1,6} /.test(l) && l.match(/^#+/)[0].length <= level);
    return lines.slice(at, end < 0 ? lines.length : end).join('\n');
  };
  const docs = fs.readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md'));

  /* A supervisor opens a conversation of any agent in supervising.AGENTS, temporary or not: whether one can be temporary
     is for the window or the conversation host that starts it to say, by the agent's program there (an agy before
     1.5.19 deletes none), so no page says an agent's conversations cannot be. */
  const supervising = read('shared/plugin/hooks/supervising.js');
  const agents = Object.keys(JSON.parse(supervising.match(/const AGENTS = (\{[^}]*\});/)[1].replace(/(\w+):/g, '"$1":').replace(/'/g, '"')));
  eq([agents.length > 1, /\bNOT_TEMPORARY\s*=/.test(supervising)], [true, false], 'supervising.js lets a supervisor open any agent, and turns down no temporary one by its agent');
  const never = docs.flatMap((f) => doc(f).split('\n').filter((l) => /Antigravity conversations cannot be \[?temporary/i.test(l)).map(() => f));
  eq(never, [], 'no page says Antigravity conversations cannot be temporary');
  const onlyOwn = docs.flatMap((f) => doc(f).split('\n').filter((l) => /Antigravity \[?supervisor\]?(?:\([^)]*\))? (?:starts|opens) only Antigravity/i.test(l)).map(() => f));
  eq(onlyOwn, [], 'no page says an Antigravity supervisor starts only Antigravity conversations');

  /* Every agent's supervisor can suggest an answer: steward-relay.js --draft for Claude Code and Antigravity, the
     supervise_draft tool for Codex and OpenCode. */
  const drafts = [read('shared/plugin/claude/steward-relay.js').includes('--draft'),
    read('chat/codex-plugin/agent-work-plan/hooks/plan-mcp.js').includes("name: 'supervise_draft'"),
    read('chat/opencode-plugin/agent-work-plan/index.js').includes("name: 'supervise_draft'")];
  eq(drafts, [true, true, true], 'the supervisors of all four agents have a way to suggest an answer');
  const someSuggest = docs.flatMap((f) => doc(f).split(/(?<=[.!?])\s+|\n+/).filter((s) => /suggest/i.test(s) && /answer/i.test(s)
    && /(?:Only a |^A )Claude Code or Antigravity \[?supervisor/.test(s)).map((s) => `${f}: ${s.slice(0, 80)}`));
  eq(someSuggest, [], 'no page says only Claude Code and Antigravity supervisors suggest answers');

  /* With the chat pages, the token mode is asked for on the card the first message sent from a chat page puts up
     (src/token-choice.js); the notice at start is only for an extension without them, and Agent Tower has them. */
  eq([/if \(opts\.chat \|\|/.test(read('src/token-choice.js')), /tokenMode: tokenChoice\.create, chat: true/.test(read('extension.js'))], [true, true],
    'Agent Tower asks for the token mode on its chat pages and not as it starts');
  const atStart = ['README.md', 'docs/getting-started.md'].flatMap((f) => read(f).split('\n')
    .filter((l) => /token mode/i.test(l) && /(?:starts for the first time|first time it starts|first time Agent Tower starts)/i.test(l)).map(() => f));
  eq(atStart, [], 'the README and Getting started tie the first token mode choice to the first message, not to the first start');

  /* On a Claude Code page /tasks and /workflows open the map's dialog over the page (chat/media/chat.js openMap). */
  const claudeDoc = doc('claude.md');
  const tasksRow = claudeDoc.split('\n').find((l) => l.startsWith('| `/tasks`')) || '';
  eq([/dialog/.test(tasksRow), /Open the \[Agent map\]\([^)]*\) from the background pill under the message box, or type `\/tasks`/.test(claudeDoc)], [true, false],
    "claude.md says /tasks opens the Agent map's list in a dialog");

  /* The pill opens the agent map view on every page, the view made whatever the page's agent (chat/media/chat.js MV,
     the pill's click); only a Claude Code page has the /tasks and /workflows that open the dialog (ClaudeExtras
     openTasks, the page's /workflows); and on a page of the panel look, a Claude Code, an OpenCode or an Antigravity
     page, a card with no details of its own opens the map's list beside the picture (pickOnMap). chat.md's Agent map
     names the pages each of these holds on. */
  const script = require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script();
  eq([/const MV = window\.ChatMapView && window\.ChatMapGraph \? window\.ChatMapView\.create\(/.test(script),
    /bgSum\.addEventListener\('click', \(e\) => \{\s*if \(!MV\) return;\s*e\.preventDefault\(\);\s*setMapView\(!mapOn\);/.test(script),
    /const CL = AGENT === 'Claude Code' && window\.ClaudeExtras \?/.test(script),
    /if \(AGENT === 'Claude Code'\) \{[^]*?name: 'workflows'[^]*?run: \(\) => openAfterPick\(openMap\)/.test(script),
    /showDetail\(has && LOOK === 'panel' \? key : ''\)/.test(script)], [true, true, true, true, true],
  'the pill opens the map view on every page, /tasks and /workflows open the dialog on a Claude Code page alone, and a card with no details opens the list on a page of the panel look');
  const mapSection = section(doc('chat.md'), 'Agent map');
  const sentences = mapSection.split(/(?<=[.!?])\s+|\n+/);
  const names = (re) => (sentences.find((x) => re.test(x)) || '');
  const pillSays = names(/pill opens/);
  const noDialog = names(/`\/tasks` and `\/workflows` do not open a dialog/);
  const listSays = names(/no details of its own/);
  eq([['Claude Code', 'Codex', 'OpenCode', 'Antigravity'].filter((a) => !pillSays.includes(a)),
    ['Codex', 'OpenCode', 'Antigravity'].filter((a) => !noDialog.includes(a)), /Claude Code/.test(noDialog),
    ['Claude Code', 'OpenCode', 'Antigravity'].filter((a) => !listSays.includes(a)), /Codex/.test(listSays)], [[], [], false, [], false],
  "chat.md's Agent map says the pill opens the map on all four pages, that /tasks opens no dialog on the other three, and on which pages a card with no details opens the list");

  /* Each Claude Code conversation keeps the mode it was last in, and starts again in it (src/engines/claude/index.js,
     choices.js). */
  eq(/else if \(id === 'mode'\) choices\.set\(c\.id, \{ mode: value \}\)/.test(read('src/engines/claude/index.js')), true, 'a mode picked for a Claude Code conversation is kept for it');
  eq(/--permission-mode/.test(section(claudeDoc, 'Permission modes')), true, "claude.md's Permission modes says each conversation starts again in its own mode");

  /* The Supervisor panel draws a supervisor's chat tab icon after its title: its agent's square with the crown in place
     of the letter (src/supervisors/view.js stewardIcon, chat/src/host/logo.js TAB_STEWARD). */
  eq(/crown in place of (?:the|its) letter/.test(section(doc('supervisor.md'), 'Read the panel')), true, "the Supervisor panel's page says what a supervisor's icon is");

  /* The chat page's scheduled task cards are in the map's list and have the buttons of chat/media/scheduled-tasks.js
     ACTS; the Scheduled tasks view's row also has Show All Runs. */
  const acts = Object.values(JSON.parse(read('chat/media/scheduled-tasks.js').match(/const ACTS = Object\.freeze\((\{[^}]*\})\)/)[1].replace(/(\w+):/g, '"$1":').replace(/'/g, '"')));
  const inMap = section(doc('scheduled-tasks-manage.md'), 'In the Agent map');
  eq([acts.filter((a) => !inMap.includes(`**${a}**`)), /same buttons as a row/.test(inMap), /\/tasks/.test(inMap), /Show All Runs/.test(inMap) === !acts.includes('Show All Runs')],
    [[], false, true, true], "the Agent map's scheduled task cards are placed and their buttons named as the page draws them");

  /* A Commands table that lists a command left out of the Command Palette says so, or points to the table of
     docs/settings.md, which says where else each command is. */
  const pkg = JSON.parse(read('package.json'));
  const nls = JSON.parse(read('package.nls.json'));
  const palette = pkg.contributes.menus.commandPalette || [];
  const titleOf = (c) => (/^%(.+)%$/.test(c.title) ? nls[c.title.slice(1, -1)] : c.title);
  const hidden = new Set(pkg.contributes.commands.filter((c) => (palette.find((m) => m.command === c.command) || {}).when === 'false').map(titleOf));
  const unsaid = docs.filter((f) => f !== 'settings.md').filter((f) => {
    const s = section(doc(f), 'Commands');
    const rows = s.split('\n').map((l) => (l.match(/^\| \*\*([^*]+)\*\* \|/) || [])[1]).filter(Boolean);
    return rows.some((t) => hidden.has(t.startsWith('Agent Tower: ') ? t : `Agent Tower: ${t}`)) && !s.includes('](settings.md#commands)');
  });
  eq(unsaid, [], 'a Commands table with a command left out of the Command Palette links the Commands table of settings.md');

  /* The agent map's tables leave out the conversation's own card (chat/media/agent-map-tables.js). */
  eq(/info\.kind === 'me'\) continue/.test(read('chat/media/agent-map-tables.js')), true, "the agent map's tables have no row for the conversation's own card");
  const tableLine = doc('chat.md').split('\n').find((l) => /has a row in a table/.test(l)) || '';
  eq(/except the conversation's own\b|own card/.test(tableLine), true, "chat.md says the conversation's own card has no row in the tables");

  /* No conversation joins a list with MAX_ACTIVE active ones, and one on it that becomes active again stays, so a list
     can have more (src/supervisors/table.js). */
  eq(/one already on it that becomes active again stays/.test(read('src/supervisors/table.js')), true, 'a list can go past its active limit');
  eq(/can have at most \d+ active conversations/.test(doc('supervisor.md')), false, "supervisor.md puts the active limit on joining a list, as the table does");

  /* A Claude Code conversation's pill reads "1 agent failed", its dot red, once a subagent failed after your last
     message (chat/media/composer.js mapSummary, mapDot), which chat.md tells beside the red of a wait for you. */
  const composer = read('chat/media/composer.js');
  eq([/\$\{failures\} \$\{failures === 1 \? 'agent' : 'agents'\} failed/.test(composer), /if \(failures > 0\) return 'failed';/.test(composer)], [true, true],
    "a Claude Code conversation's pill says how many agents failed, with the failed dot");
  eq(/red[^.]*subagent failed[^.]*`1 agent failed`/.test(section(doc('chat.md'), 'Context and background work')), true,
    'chat.md says the pill turns red and reads `1 agent failed` when a subagent failed');

  /* A Claude Code command left running in the background: Failed and Stopped once it ends, and a grey dot with no word
     when the reopened conversation does not record how it ended (chat/media/chat.js backgroundEnd bg-unknown). */
  const page = require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script();
  eq(/item\.backgroundOutcome === 'unknown' && AGENT === 'Claude Code'/.test(page), true, 'a Claude Code page marks a background end it does not know');
  const left = section(doc('claude.md'), 'Work left running');
  eq([/`Failed`/.test(left), /`Stopped`/.test(left), /doesn't record how the command ended, its dot is grey/.test(left)], [true, true, true],
    'claude.md says how a command left running looks once it fails, is stopped, or ended unrecorded');

  /* With nothing running and only subagents that ended, the background pill reads "Agents" on a Claude Code or Codex
     page and "Subagents" on the others (chat/media/composer.js mapSummary), as chat.md quotes it. */
  const C = require(path.join(root, 'chat', 'media', 'composer.js'));
  const endedWords = ['Claude Code', 'Codex', 'OpenCode', 'Antigravity'].map((a) => C.mapSummary({ shown: true, subagents: [{ id: 'sub-1', ended: true }] }, a));
  eq(endedWords, ['Agents', 'Agents', 'Subagents', 'Subagents'], 'with only subagents that ended, the pill reads Agents or Subagents');
  const background = section(doc('chat.md'), 'Context and background work');
  eq([...new Set(endedWords)].filter((w) => !background.includes(`\`${w}\``)), [], 'chat.md says what the pill reads with only subagents that ended');

  /* No button, menu or key runs Open Codex (chat/src/host/codex-cmds.js): the button with Codex's logo runs New Codex
     Conversation in a Tab, or Agent Tower: Open Codex Sidebar with agentTower.chat.tabBarButton set to sidebar, where
     Open Codex would start a new page. So its row in settings.md names no other place for it. */
  const runsFrom = (id) => Object.entries(pkg.contributes.menus).some(([k, v]) => k !== 'commandPalette' && v.some((m) => m.command === id))
    || (pkg.contributes.keybindings || []).some((b) => b.command === id);
  const openCodexRow = (doc('settings.md').split('\n').find((l) => l.startsWith('| **Open Codex** |')) || '').split('|').map((x) => x.trim());
  eq([runsFrom('agentTower.chat.openCodex'), openCodexRow.length > 4, openCodexRow[3]], [false, true, ''], 'settings.md names no place for Open Codex, which no button or key runs');

  /* While the hourglass is on, the New bar's halves are named for a temporary conversation (src/page/session-list-page.js
     drawTop), as temporary-conversations.md quotes them. */
  const listPage = read('src/page/session-list-page.js');
  const tempNames = ['Start a temporary conversation in a new editor tab', 'Start a temporary conversation in the sidebar'];
  const startTemp = section(doc('temporary-conversations.md'), 'Start a temporary conversation');
  eq([tempNames.filter((n) => !listPage.includes(`'${n}'`)), tempNames.filter((n) => !startTemp.includes(`\`${n}\``))], [[], []],
    "the New bar's halves say they start a temporary conversation while the hourglass is on, as temporary-conversations.md quotes them");

  /* The subagent filter's pill says what it shows after "Show:" (chat/media/composer.js subagentViewLabel), leaving the
     word Agents to the background pill beside it, as chat.md quotes it. */
  const views = [{ childId: 'sub-1', title: 'Look through the notes', status: 'done' }];
  eq(['all', 'main', 'sub-1'].map((v) => C.subagentViewLabel(v, views)), ['Show: All', 'Show: Main', 'Show: Look through the notes'],
    'the subagent filter reads Show: All, Show: Main, or Show: and the subagent it shows');
  const filterDoc = section(doc('chat.md'), 'Thinking rows and the subagent filter');
  eq(['Show: All', 'Show: Main'].filter((w) => !filterDoc.includes(`\`${w}\``)), [], 'chat.md quotes what the subagent filter reads');

  /* The Agent Tower Chat view's title bar has no close button at any width, as the Claude Code panel's sidebar has none
     (package.json): Close the Sidebar's Conversation is in the Command Palette whenever the view shows a conversation, and
     no page of the handbook points at a close button of the view. */
  const closeId = 'agentTower.chat.closeSidebarConversation';
  const closeRow = (doc('settings.md').split('\n').find((l) => l.startsWith("| **Close the Sidebar's Conversation** |")) || '').split('|').map((x) => x.trim());
  eq([runsFrom(closeId), (pkg.contributes.menus.commandPalette.find((m) => m.command === closeId) || {}).when, closeRow.length > 4, /400 pixels/.test(closeRow[2] || ''), closeRow[3]],
    [false, 'agentTower.chat.sidebarShows && isWorkspaceTrusted', true, false, ''],
    "Close the Sidebar's Conversation is in the Command Palette at any width and on no button, as settings.md says");
  const sideClose = docs.flatMap((f) => doc(f).split('\n').filter((l) => /close button/i.test(l) && /Sidebar's Conversation|Agent Tower Chat|the view/.test(l)).map((l) => `${f}: ${l.slice(0, 80)}`));
  eq(sideClose, [], 'no page of the handbook points at a close button of the Agent Tower Chat view');

  /* The plan bar's word at its start is Work plan, the view's and the commands' name for the plan, not Plan, the mode's
     (shared/page/plan-bar.js), as plan-bar.md quotes it. */
  const planBar = read('shared/page/plan-bar.js');
  eq([/part\(doc, 'span', 'apb-name', 'Work plan'\)/.test(planBar), /`Work plan`/.test(doc('plan-bar.md')), /`Plan`/.test(doc('plan-bar.md'))], [true, true, false],
    'the plan bar starts with Work plan, as plan-bar.md quotes it');

  /* The Supervisor panel's button that archives the closed rows of the listed conversations' plans is named for those
     plan rows (src/supervisors/view.js), the panel's own rows being conversations, as supervisor.md and settings.md name it. */
  const supView = read('src/supervisors/view.js');
  eq([supView.includes("'Archive closed plan rows</button>"), supView.includes('>Archive closed rows<') || supView.includes("'Archive closed rows</button>"),
    ['supervisor.md', 'settings.md'].filter((f) => !doc(f).includes('**Archive closed plan rows**') || doc(f).includes('**Archive closed rows**'))],
  [true, false, []], 'the Supervisor panel names its button Archive closed plan rows, as supervisor.md and settings.md do');

  /* A Claude Code conversation with no sign-in, or one whose turn was refused for want of one, shows the sign-in page
     over the whole conversation, as Claude Code's panel does (chat/media/claude-signin.js cover); no card over the
     message box asks to sign in. */
  eq(/function cover\(on\)/.test(read('chat/media/claude-signin.js')), true, "the Claude Code sign-in page covers the conversation's page");
  const signInCard = [...docs.map((f) => [f, doc(f)]), ['README.md', read('README.md')]]
    .flatMap(([f, text]) => text.split('\n').filter((l) => /Sign in to Claude Code/.test(l) && /\bcard\b|message box/.test(l)).map(() => f));
  eq(signInCard, [], 'no page tells of a Sign in to Claude Code card over the message box');

  /* A message a supervisor of the conversation sent as its own is drawn with the words chat/media/chat.js speakerTag and
     senderWords give, in English and in Chinese, as supervisor.md quotes them. */
  const CP = require(path.join(root, 'chat', 'media', 'chat.js'));
  const supWords = [CP.speakerTag('en', {}, true), CP.speakerTag('zh', {}, true), CP.senderWords('en', '<title>', true).full];
  const act = section(doc('supervisor.md'), 'Ask a supervisor to act');
  eq(supWords.filter((w) => !act.includes(`\`${w}\``)), [], "supervisor.md quotes the words on a supervisor's own message as the page writes them");

  /* New conversations leaves out the conversations listed when it was turned on (src/supervisors/service.js newBefore),
     a new one with no message yet among them, whose row is named as the panel names it (src/supervisors/view.js). */
  const service = read('src/supervisors/service.js');
  const choose = section(doc('supervisor.md'), 'Choose which conversations to manage');
  eq([/const before = new Set\(t\.newBefore \|\| \[\]\)/.test(service) && /before\.has\(k\)/.test(service), choose.includes('**New conversation**')], [true, true],
    'New conversations skips the conversations open when it was turned on, and supervisor.md says so of a New conversation row');

  /* A call's count on a Claude Code or OpenCode page writes "Up to" before the numbers of a change too large to compare
     and "N lines · " before those of a whole text written (chat/media/claude-count-lead.js), as the two chapters quote. */
  const CL = require(path.join(root, 'chat', 'media', 'claude-count-lead.js'));
  const leads = [CL.labelOf({ rough: true }, () => []).lead.trim(), CL.labelOf({ whole: true, lines: 3, added: 1, removed: 2 }).lead];
  const claudeChanged = section(doc('claude.md'), 'Changed files');
  const openChanged = section(doc('opencode.md'), 'Changed files');
  eq([leads[0], claudeChanged.includes(`\`${leads[0]}`), claudeChanged.includes(`\`${leads[1]}+1 −2\``), openChanged.includes(`\`${leads[0]}`)], ['Up to', true, true, true],
    'claude.md and opencode.md quote the words a call\'s count has before its numbers');

  /* The name over Agent Tower's notices, their "N updates" line and Show all follow agentTower.chat.supervisorBadgeLanguage
     (chat/media/chat.js noticeTitle, runWords, noticeAllWords), as the table of languages in known-limits.md says. */
  const inChinese = [CP.noticeTitle('zh') !== CP.noticeTitle('en'), CP.runWords(2, 'zh') !== CP.runWords(2, 'en'), CP.noticeAllWords('zh', false) !== CP.noticeAllWords('en', false)];
  const languages = section(doc('known-limits.md'), 'Languages');
  eq([inChinese, CP.runWords(2, 'en'), CP.noticeAllWords('en', false), ['`N updates`', '**Show all**', '`supervisor · not from you`'].filter((w) => !languages.includes(w))],
    [[true, true, true], '2 updates', 'Show all', []], "known-limits.md lists the notice's name, its N updates line and Show all among the parts in Chinese");
};
