// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The marks drawn with a conversation's title (src/title-marks.js): stripped wherever they stand, then shown with one
 * hourglass first for a temporary conversation, one alarm clock after it for a conversation a scheduled task will send
 * to, and one bell at the end for an unread reply. A supervisor's title gets
 * no mark: its letter icon shows it (chat/src/host/logo.js). The crown and the service bell earlier builds put after a
 * supervisor's title, and the envelopes earlier builds put after a title with an unread reply, are still taken off.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const tm = require(path.join(root, 'src', 'title-marks.js'));
  const env = require(path.join(root, 'src', 'envelope.js'));
  const C = '\u{1F451}', E = env.BELL, BELL = '\u{1F6CE}\uFE0F', BELL0 = '\u{1F6CE}';
  /* The envelopes earlier builds drew for a reply not read: with an arrow in a dark theme, the plain one's text form in a light one. */
  const O = '\u{1F4E9}', T = '\u2709\uFE0E';
  const typed = ['Title', C + ' Title', C + ' ' + C + ' Title', 'Ti ' + C + ' tle', 'Title ' + C, 'Title ' + BELL, 'Title ' + BELL0,
    C + ' Title ' + BELL, 'Title ' + E, E + ' Title ' + E + E, C + ' Title ' + E, '  ' + C + 'Title' + E + '  ', 'Title ' + T, 'Ti ' + T + ' tle \u2709',
    '  Fix   the' + E + 'build  ', 'Title \u2709\uFE0F', 'Title \u2709\uFE0E', C + ' Title \u2709\uFE0F', 'Title ' + O, O + ' Title ' + E,
    'Title ' + E + '\uFE0F', 'Ti ' + E + '\uFE0E tle ' + O + '\uFE0F'];
  const want = ['Title', 'Title', 'Title', 'Ti tle', 'Title', 'Title', 'Title', 'Title', 'Title', 'Title', 'Title', 'Title', 'Title', 'Ti tle',
    'Fix the build', 'Title', 'Title', 'Title', 'Title', 'Title', 'Title', 'Ti tle'];
  eq(typed.map(tm.withoutMarks), want, 'every crown, bell and envelope is taken off wherever it stands, the envelopes of earlier builds in all their forms included, and the runs of spaces left are closed up');
  eq(typed.map((t) => tm.withMarks(t, { unseen: true })), want.map((w) => `${w} ${E}`), 'and a reply not read is shown with one bell last');
  eq(typed.map((t) => tm.withMarks(t, { steward: true, unseen: true })), want.map((w) => `${w} ${E}`), 'and no crown is put back, not even when asked for a supervisor\'s title');
  eq(typed.map((t) => tm.withMarks(t, {})), want, 'and with no mark at all otherwise');
  eq([tm.withoutMarks(''), tm.withMarks(C, { steward: true }), tm.withEnvelope('Fix ' + E + ' it', true), tm.withEnvelope('Fix it ' + E, false),
    tm.withEnvelope('Fix it', true, T), tm.withoutEnvelope(C + ' Fix ' + T), tm.withoutEnvelope(O + ' Fix ' + E + ' it'), tm.withEnvelope('Fix ' + O + ' it', true)],
  ['', '', 'Fix it ' + E, 'Fix it', 'Fix it ' + T, C + ' Fix', 'Fix it', 'Fix it ' + E],
  'the part for an unread reply works on its own, for an agent with no steward, takes off the bell and the envelopes of earlier builds, and draws the form it is given');
  eq([tm.ENVELOPE, E, env.COLOUR, env.TEXT], ['\u{1F514}', '\u{1F514}', '\u{1F514}', '\u{1F514}'],
    'the mark it draws by default is the bell U+1F514, the one src/envelope.js gives every theme');
  const H = '\u23F3';
  eq([H + ' Title', 'Title ' + H, H + '\uFE0F Ti ' + H + ' tle', H + ' ' + C + ' Title ' + E].map(tm.withoutMarks), ['Title', 'Title', 'Ti tle', 'Title'],
    'an hourglass is taken off anywhere in the title, with or without the variation selector');
  eq([tm.withTemporary('Title'), tm.withTemporary(H + ' Title ' + H), tm.withTemporary(tm.withMarks(H + ' Title', { unseen: true })), tm.withTemporary(''),
    tm.withMarks(H + ' Title', {}), tm.withTemporary(C + ' Title ' + E)],
  [H + ' Title', H + ' Title', `${H} Title ${E}`, H, 'Title', `${H} ${C} Title ${E}`],
  'withTemporary puts one hourglass before the title, keeping the bell after it, and withMarks alone leaves none');
  eq(Object.keys(tm).includes('CROWN') && tm.CROWN, C, 'the crown of earlier builds is still named, for what reads their titles');
  eq(tm.HOURGLASS, H, 'the hourglass it draws is U+23F3');

  /* The alarm clock of a conversation a scheduled task sends to: drawn, never kept, after the hourglass when both hold. */
  const A = '\u23F0';
  eq(tm.ALARM, A, 'the alarm clock it draws is U+23F0');
  eq([A + ' Title', 'Title ' + A, A + '\uFE0F Ti ' + A + '\uFE0E tle', H + ' ' + A + ' Title ' + E, 'Wake ' + A + ' me'].map(tm.withoutMarks),
    ['Title', 'Title', 'Ti tle', 'Title', 'Wake me'],
    'an alarm clock is taken off anywhere in the title, with or without the variation selector, as the hourglass is');
  eq([tm.withAlarm('Title'), tm.withAlarm(A + ' Title ' + A), tm.withAlarm(''), tm.withAlarm(tm.withMarks(A + ' Title', { unseen: true })), tm.withMarks(A + ' Title', {})],
    [A + ' Title', A + ' Title', A, `${A} Title ${E}`, 'Title'],
    'withAlarm puts one alarm clock before the title, keeping the bell after it, and withMarks alone leaves none');
  eq([tm.withTemporary(tm.withAlarm('Title')), tm.withAlarm(tm.withTemporary('Title')), tm.withAlarm(tm.withTemporary(tm.withMarks('Title', { unseen: true }))),
    tm.withTemporary(tm.withAlarm(tm.withMarks('Title', { unseen: true }))), tm.withAlarm(H), tm.withTemporary(A), tm.withAlarm(H + '\uFE0F Title')],
  [`${H} ${A} Title`, `${H} ${A} Title`, `${H} ${A} Title ${E}`, `${H} ${A} Title ${E}`, `${H} ${A}`, `${H} ${A}`, `${H} ${A} Title`],
  'with both, the hourglass comes first and the alarm clock after it, whichever is put on first, and the bell stays last');
};
