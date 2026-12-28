// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The end of a chat page's Agent map while its conversation has no scheduled task, for the steps of
 * test/vscode/chat/run.js that open the map with nothing in the background (lib/t1-menu-session.js, t7-bg-map.js,
 * claude-map-layout.js). While agentTower.chat.scheduledTasks is on, as it is by default, every page's map ends with
 * Agent Tower's Scheduled tasks section, the map /tasks and /workflows open while nothing runs among them
 * (chat/media/chat.js scheduleSection): with no task it has no count and no card, only Schedule a task for this
 * conversation, the map's way to make the conversation's first task, which opens the form with the conversation chosen
 * (docs/scheduled-tasks.md, In the Agent map). The Claude Code panel's map has no such section; what comes before it is
 * drawn as that panel draws it. With the setting off the section is not drawn.
 *
 *   readSchedule()     in the page: one { head, badge, cards, buttons, last } for each Scheduled tasks section of the open
 *                      map, among the sections of its body: the words of its heading, whether the heading has a count,
 *                      how many cards it has, the words of its buttons, and whether it is the body's last section
 *   scheduledOn(call)  whether the window has agentTower.chat.scheduledTasks on (`call` the step's window call)
 *   bare(list, on)     whether `list` (readSchedule()) is what a map shows for a conversation with no task: while `on`,
 *                      one such section, the last, headed Scheduled tasks with no count and no card, its one button the
 *                      entry; while not, none
 *   others(sections, cls)  the sections of a step's own reading whose classes (`cls(s)`, a string) are not the
 *                      Scheduled tasks section's
 */
const SETTING = 'agentTower.chat.scheduledTasks';
const HEAD = 'Scheduled tasks';
const ENTRY = 'Schedule a task for this conversation';
const SCHED = 'map-sched';

function readSchedule() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const dlg = document.querySelector('#background .map-dialog');
  const all = dlg ? [...dlg.querySelectorAll('.map-body > .map-section')] : [];
  return all.filter((s) => s.classList.contains('map-sched')).map((s) => ({
    head: text(s.querySelector(':scope > .map-head .map-label')), badge: !!s.querySelector(':scope > .map-head .map-badge'),
    cards: s.querySelectorAll('.map-card').length, buttons: [...s.querySelectorAll('button')].map(text), last: all[all.length - 1] === s,
  }));
}

const scheduledOn = (call) => call(`return vscode.workspace.getConfiguration().get(${JSON.stringify(SETTING)}) === true;`);

function bare(list, on) {
  if (!Array.isArray(list)) return false;
  if (!on) return list.length === 0;
  const [s] = list;
  return list.length === 1 && s.last && s.head === HEAD && !s.badge && s.cards === 0 && s.buttons.length === 1 && s.buttons[0] === ENTRY;
}

const others = (sections, cls) => (Array.isArray(sections) ? sections.filter((s) => !String(cls(s) || '').split(/\s+/).includes(SCHED)) : []);

module.exports = { readSchedule, scheduledOn, bare, others, SETTING, HEAD, ENTRY };
