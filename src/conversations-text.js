// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Interface strings for the Conversations view, the Answer view and the status bar entry, by language. Row titles and
 * questions are shown as the conversation wrote them, and so are a work plan's state names (`doing`, `todo`), which the
 * user and the agents use as they are.
 */
const TEXT = {
  en: {
    view: 'Conversations',
    state: { prompt: 'at a permission prompt', needs: 'needs you', working: 'working', unread: 'replied, not read', idle: 'idle' },
    activity: { working: 'Running a turn', background: 'Turn over, only background work running', waiting: 'Waiting for you', stopped: 'Stopped' },
    unseen: 'Has a reply you have not read',
    /* The alarm clock of a conversation a scheduled task will send to (src/scheduled-tasks/alarms.js). */
    alarm: 'A scheduled task sends its prompt to this conversation',
    /* One only a command task's result wakes. */
    alarmCommand: "A scheduled task's command can wake this conversation",
    questions: (n) => (n === 1 ? '1 question' : `${n} questions`),
    open: (n) => `${n} open`,
    noPlan: 'no work plan',
    unknown: (n) => `${n} in a state this version does not know`,
    unknownTip: (n) => `${n} row${n === 1 ? ' is' : 's are'} in a state this version of Agent Tower does not know, and counted nowhere.`,
    doing: (age) => (age ? `doing for ${age}` : 'doing'),
    lastWorked: (age) => (age ? `doing (conversation idle ${age})` : 'doing (conversation idle)'),
    asked: (age) => (age ? `asked ${age} ago` : 'asked'),
    /* The count comes first, where a narrow view does not cut it. */
    stopped: (n) => `${n} not running, with open rows`,
    folder: (cwd) => `Folder: ${cwd}`,
    status: (n) => (n === 1 ? '1 conversation needs you' : `${n} conversations need you`),
    statusIdle: (n) => `Conversations ${n}`,
    /* The hover of the entry while no conversation needs the user: what its number counts, and what a click does. */
    statusTip: (n) => `Agent Tower: ${n === 0 ? 'no conversation' : n === 1 ? '1 conversation' : `${n} conversations`} running in this workspace. Click to show its conversations.`,
    statusWho: (n) => (n === 1 ? '1 conversation needs you:' : `${n} conversations need you:`),
    statusMore: (n) => `and ${n} more`,
    statusAsking: 'Waiting for your answer to a question in their plan:',
    statusWaits: 'Waiting for you to approve something or answer:',
    /* Ends the line of a conversation from another project, in the count's hover and in the list a click on the count
       opens. */
    inProject: (name) => (name ? `in ${name}` : 'in another project'),
    aboutRow: (row, title) => `About row ${row} (${title}): `,
    /* The Work plan view's words for a waiting row's `awaits` (src/workplan.js), on the row, in its hover and on its
       dialog's buttons. `state` is the waited-for row's state when it is closed, '' when it is open, and null
       when the plan has no such row. */
    awaitsSession: (title) => `waiting for "${title}"`,
    awaitsRow: (row, title, state) => `waiting for row ${row}${title ? ` "${title}"` : ''}${state === null ? ' (no such row)' : state ? ` (${state})` : ''}`,
    awaitsDoing: (titles) => `It is doing: ${titles.join('; ')}`,
    awaitsGone: 'Not listed now; the title is the one the row recorded.',
    openRow: (row) => `Open row ${row}`,
    openConversation: (title) => `Open "${title}"`,
    prefillCopied: (why) => `Agent Tower could not put it in the conversation's message box: ${why}. It is on the clipboard instead.`,
    prefillUnsure: 'Agent Tower could not tell whether it reached the conversation\'s message box. It is on the clipboard as well.',
    prefillNone: 'no conversation is shown',
    prefillRestricted: 'this workspace is in Restricted Mode',
    prefillLost: (why, text) => `Agent Tower could not put it in the conversation's message box${why ? ': ' + why : ''}, nor on the clipboard. The text was: ${text}`,
    attentionPick: 'Conversations waiting for you or with an unread reply',
    problem: 'Could not list the running conversations',
    answerEmpty: 'When a conversation\'s work plan asks you a question, click it on the left to answer it here.',
    answerRow: (row, title, ago) => `Row ${row}${title ? ': ' + title : ''}${ago ? ` · asked ${ago} ago` : ''}`,
    answerMore: 'Row details',
    answerPlaceholder: 'Your answer. Ctrl+Enter sends it to the conversation.',
    answerOpen: 'Go to the conversation',
    answerSuggested: (from) => `Suggested by ${from ? `supervisor "${from}"` : 'a supervisor'}.`,
    answerSend: 'Send',
    answerNotRunning: 'Not running. Send opens the conversation first, then sends the answer.',
    answerGone: 'This row is no longer asking this. Look at the conversation to see what it needs now.',
    answerRestricted: 'Restricted Mode: this window does not send answers. Trust the workspace to send one.',
    answerState: (kind, time, reason) => ({
      waiting: 'Sending...',
      opening: 'Opening the conversation. The answer goes once the conversation can take messages...',
      submitted: `Sent at ${time}.`,
      drafted: `Put in the conversation's input box at ${time}, not sent. Press Enter there to send it.`,
      /* One left in the input box that its chat page sent from there, at `time`, as it was or changed there. */
      sentFromBox: `Sent from the conversation's input box at ${time}.`,
      editedInBox: `Changed in the conversation's input box and sent from there at ${time}.`,
      notReceived: reason === 'nobody'
        ? 'Not sent: no VS Code window with this conversation open took it. Copied to the clipboard.'
        : `Not sent${reason ? ': ' + reason : ''}. Copied to the clipboard.`,
      uncertain: `Handed over at ${time}, and whether it arrived is not known. Look in the conversation before sending it again; `
        + 'the answer is kept here.',
      /* Taken back, and not copied, because its row stopped asking before any window took it. */
      withdrawn: 'Not sent, and not copied to the clipboard: the row stopped asking this before any window took it.',
    }[kind] || 'Not sent: it could not be handed over. Copied to the clipboard.'),
    answerMessage: (row, question, answer) => `My answer to row ${row} ("${question}"):\n${answer}`,
    /* The list of the answers sent to the question (src/answer-log.js): its heading, and above each answer when it was
       sent, '' when that is not known, and what became of it. */
    answerLog: 'Your answers',
    answerLogState: (kind, time) => `${time ? time + ' · ' : ''}${({
      submitted: 'Sent',
      drafted: 'In the conversation\'s input box, not sent',
      sentFromBox: 'Sent from the conversation\'s input box',
      editedInBox: 'Sent from the conversation\'s input box, changed there',
      waiting: 'Sending...',
      opening: 'Opening the conversation...',
      uncertain: 'Handed over; whether it arrived is not known',
      withdrawn: 'Not sent',
      lost: 'Not known whether it was sent; the window sending it stopped',
    })[kind] || 'Not sent; copied to the clipboard'}`,
    /* The page a conversation's row opens in the Answer view (src/brief.js). */
    briefTitle: 'Brief',
    briefSummary: 'Summary',
    briefStatus: 'Where it stands',
    briefDoing: 'Doing',
    briefProgress: 'Latest',
    briefNext: 'Next',
    briefWritten: (age) => `written ${age} ago`,
    briefStale: 'May be out of date: the conversation has run since this was written.',
    briefAuto: 'Put together from the work plan, not written by the conversation.',
    briefLive: (state, rows) => `Now: ${state}${rows ? ' · ' + rows : ''}`,
    briefNoRows: 'The work plan has no rows yet.',
    briefMoreRows: (n) => `and ${n} more`,
    briefNothingDoing: 'no row is doing',
    briefLastActive: 'Last active',
    briefAgo: (age) => `${age} ago`,
    briefUnknown: 'not known',
    briefGone: 'This conversation is no longer in the list. This is how it stood when it last was.',
  },
  'zh-cn': require('./l10n/conversations.zh-cn'),
  'zh-tw': require('./l10n/conversations.zh-tw'),
};

const LANGUAGES = Object.keys(TEXT);

/** zh-tw when VS Code runs in Traditional Chinese (Taiwan, Hong Kong, Macau, zh-Hant), as the plan bar tells it apart;
    zh-cn when it runs in Simplified Chinese; en otherwise. */
function language(editor) {
  const s = String(editor || '');
  if (/^zh[-_](tw|hk|mo|hant)\b/i.test(s)) return 'zh-tw';
  return /^zh(-cn|-hans|-sg)?$/i.test(s) ? 'zh-cn' : 'en';
}

/* Chinese, Japanese and Korean script, written as escapes because shipped source files contain only English. */
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;

/** zh-cn for text with CJK characters, en otherwise. */
const languageOf = (text) => (CJK.test(String(text || '')) ? 'zh-cn' : 'en');

const textFor = (lang) => TEXT[lang] || TEXT.en;

module.exports = { TEXT, LANGUAGES, language, languageOf, textFor };
