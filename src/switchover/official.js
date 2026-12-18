// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Once the switchover is done on this machine (state.js `done`, after a gather that copied something), one notice in
 * each VS Code profile says how to hide what the Claude Code and Codex extensions show beside Agent Tower: Claude Code's
 * icon in the activity bar, and the button each of them puts at the top right of an editor. It names only those of the
 * two that run in this window; while neither runs here, it is neither shown nor marked as shown. What is hidden is kept
 * per profile, as the notice is (in `memento`, the globalState).
 *
 * VS Code gives an extension no way to hide these for the user. The Hide items of the activity bar's and the editor
 * title's right-click menus are actions of those menus, not commands, and what they change is the workbench's own state
 * of the profile (its pinned view containers and menu.hiddenCommands), which no extension API writes. The commands VS
 * Code registers for each view hide the view in its container and leave the container's icon in the activity bar
 * (<view>.removeView, <view>.toggleVisibility). vscode.moveViews does take the icon away, by moving the container's one
 * view somewhere else, but it opens the view there, which starts Claude Code's page and its questions. The settings that
 * come near hide the whole activity bar (workbench.activityBar.location) or every editor title button
 * (workbench.editor.editorActionsLocation). So the notice says where to right-click, and Learn More opens the chapter
 * that says the same.
 */
const noticeTime = require('../notice-time');

const CLAUDE_ID = 'anthropic.claude-code';
const CODEX_ID = 'openai.chatgpt';
/* globalState: when this profile was told. */
const TOLD_KEY = 'agentTower.officialButtonsTold';
const MORE = 'Learn More';
const DOC = 'https://github.com/xnervwang/agent-tower/blob/main/docs/migrate.md#hide-the-claude-code-and-codex-buttons';

const lower = (s) => String(s).toLowerCase();

/* Which of the two run in this extension host, from `all` (vscode.extensions.all): { claude, codex }. */
function installed(all) {
  let ids = [];
  try { ids = Array.from(all || []).map((e) => (e && typeof e.id === 'string' ? lower(e.id) : '')); } catch (_) { ids = []; }
  return { claude: ids.includes(CLAUDE_ID), codex: ids.includes(CODEX_ID) };
}

/* The notice's text for `has` (installed()); '' when neither is there. */
function wording({ claude, codex }) {
  if (!claude && !codex) return '';
  const both = claude && codex;
  const agents = both ? 'Claude Code and Codex' : claude ? 'Claude Code' : 'Codex';
  const head = `Agent Tower now lists your ${agents} conversations and opens them in its own chat pages. `
    + `If you no longer use the ${agents} panel${both ? 's' : ''}, you can hide what opens ${both ? 'them' : 'it'}: `;
  const icon = 'right-click Claude Code\'s icon in the activity bar and choose Hide \'Claude Code\'';
  const buttons = both ? 'right-click the Claude Code and Codex buttons at the top right of an editor and choose Hide on each'
    : `right-click ${agents}'s button at the top right of an editor and choose Hide`;
  const how = claude ? `${icon}, and ${buttons}.` : `${buttons}.`;
  const kept = both ? ' The extensions stay installed.' : ' The extension stays installed.';
  const back = claude ? ' To show one again, right-click the activity bar, or another button at the top right of an editor, and select it.'
    : ' To show it again, right-click another button at the top right of an editor and select it.';
  return `${head}${how}${kept}${back}`;
}

/*
 * Tells this profile once, if one of the two is installed. Resolves to { told, why, picked }: `told` false with `why`
 * 'told before' or 'none installed'; else `picked`, a promise of the button pressed, which opens the chapter for Learn
 * More. The profile is marked told before the notice shows, so a window that is closed with it open does not bring it
 * back.
 */
async function offer({ vscode, memento, say = () => {} }) {
  if (!memento || memento.get(TOLD_KEY)) return { told: false, why: 'told before' };
  const has = installed(vscode.extensions.all);
  const message = wording(has);
  if (!message) return { told: false, why: 'none installed' };
  await memento.update(TOLD_KEY, new Date().toISOString());
  say(`switchover: how to hide ${[has.claude && CLAUDE_ID, has.codex && CODEX_ID].filter(Boolean).join(' and ')}'s icons and buttons`);
  const picked = Promise.resolve(noticeTime.info(vscode, message, MORE)).then(async (pick) => {
    if (pick === MORE) await vscode.env.openExternal(vscode.Uri.parse(DOC));
    return pick;
  });
  return { told: true, why: '', picked };
}

module.exports = { CLAUDE_ID, CODEX_ID, TOLD_KEY, MORE, DOC, installed, wording, offer };
