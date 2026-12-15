// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's own "Report a problem" in the Claude engine (src/engines/claude/feedback.js): whether a conversation
 * offers it and in which mode, from the program's answer to initialize (feedback_mode) and each turn's system/init
 * (product_feedback_disabled); the submit_feedback request it sends, and the panel's words for the program's answer,
 * a report saved on this machine (a third-party provider such as Bedrock) or sent; and the folder a page may show for a
 * saved report. The answers are shaped like Claude Code 2.1.346's; the conversation is a stand-in and the paths and ids
 * are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ ok, bad, eq, tmp, root }) => {
  const fb = require(path.join(root, 'src', 'engines', 'claude', 'feedback.js'));

  /* What the program answers initialize with under Bedrock: no Claude account, reports saved here. */
  const bedrock = { account: { apiProvider: 'bedrock' }, feedback_mode: { kind: 'bundle' }, analytics_disabled: true };

  eq(fb.feedbackOf(null), null, 'nothing is offered before the program has answered initialize');
  const saved = fb.feedbackOf(bedrock);
  eq([saved.offered, saved.savesLocally, saved.button, saved.title, saved.placeholder], [true, true, 'Save report', 'Feedback', 'Describe a problem or an idea (optional)'],
    'under a third-party provider the report is offered, saved on this machine, with the button of Claude Code\'s dialog for it');
  eq([saved.hint.startsWith('Nothing is sent.'), 'learnMoreUrl' in saved], [true, false], 'a report saved here says that nothing is sent and links no data usage article');

  const sent = (account) => fb.feedbackOf({ account, feedback_mode: { kind: 'post' } });
  const team = sent({ apiProvider: 'firstParty', subscriptionType: 'team' });
  eq([team.offered, team.savesLocally, team.button], [true, false, 'Send feedback'], 'a report that is sent has the Send feedback button');
  eq(team.hint.startsWith('Submitting this report will send the entire current conversation to Anthropic'), true, 'a report that is sent says the conversation goes to Anthropic');
  eq([team.learnMoreUrl, sent({ apiProvider: 'firstParty', subscriptionType: 'max' }).learnMoreUrl, sent({ apiProvider: 'firstParty', apiKeySource: 'ANTHROPIC_API_KEY' }).learnMoreUrl,
    sent({ apiProvider: 'firstParty' }).learnMoreUrl], [
    'https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training',
    'https://privacy.claude.com/en/articles/10023580-is-my-data-used-for-model-training',
    'https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training',
    'https://code.claude.com/docs/en/data-usage',
  ], 'the data usage article follows the account as Claude Code\'s dialog picks it: team or enterprise, a personal plan, an API key, none known');

  eq([fb.feedbackOf({ feedback_mode: { kind: 'disabled' } }).offered, fb.feedbackOf({ account: {} }).offered, fb.feedbackOf({ feedback_mode: { kind: 'carrier-pigeon' } }).offered,
    fb.feedbackOf({ feedback_mode: 'bundle' }).offered], [false, false, false, false],
    'a program that refuses reports, one older than feedback_mode, and one with a mode this file does not know offer nothing');
  eq(fb.feedbackOf(bedrock, true).offered, false, 'an organization that refuses feedback (product_feedback_disabled) takes the offer away');

  eq(fb.requestOf('  the diff view stays empty \n', true), { description: 'the diff view stays empty', surface: 'ide', save_locally: true },
    'the request carries the words trimmed, the IDE as its surface, and save_locally for a report saved here');
  eq(fb.requestOf(undefined, 'yes'), { description: '', surface: 'ide', save_locally: false }, 'no words is an empty report, and only true asks to save it here');

  /* The program's answers, as 2.1.346 gives them. */
  const dir = '/home/someone/.claude/feedback-bundles';
  const zip = `${dir}/cc-20260101-000000-abc123.zip`;
  const done = fb.answerOf({ feedback_id: 'cc-20260101-000000-abc123', bundle_path: zip }, { savesLocally: true, dir });
  eq([done.feedbackId, done.bundlePath], ['cc-20260101-000000-abc123', zip], 'a saved report answers with its id and the zip\'s path');
  eq(done.notice, `Saved your report to ${zip}. Nothing was sent. Send this file to your Anthropic account representative or attach it to your support request.`,
    'a saved report has the panel\'s notice with the path');
  eq(fb.answerOf({ feedback_id: 'f-1' }), { feedbackId: 'f-1', notice: 'Thank you for your report! Feedback ID: f-1' }, 'a sent report has the panel\'s thanks with its id');
  eq(fb.answerOf({ feedback_id: null, unavailable_reason: '/feedback is not available when using Amazon Bedrock. Report issues at https://example.invalid/issues' }),
    { error: 'Couldn\'t send feedback: /feedback is not available when using Amazon Bedrock. Report issues at https://example.invalid/issues' },
    'a report the program would not take gives its reason');
  eq([fb.answerOf({ failure_reason: 'http_error', status_code: 503 }).error, fb.answerOf({ failure_reason: 'http_error' }).error, fb.answerOf({ failure_reason: 'network_error' }).error,
    fb.answerOf({ failure_reason: 'bundle_write_failed' }, { savesLocally: true, dir }).error, fb.answerOf({ failure_reason: 'brand_new_reason' }).error], [
    'Couldn\'t send feedback: server returned 503', 'Couldn\'t send feedback: server error', 'Couldn\'t send feedback: couldn\'t reach the service',
    `Couldn't save the report to this computer: nothing was written under ${dir}`, 'Couldn\'t send feedback: brand_new_reason',
  ], 'a failure is told in the panel\'s words, and a reason it does not know as the program gave it');
  eq([fb.answerOf(null).error, fb.answerOf({}).error], ['Couldn\'t send feedback: Claude Code did not answer.', 'Couldn\'t send feedback: Claude Code did not answer.'],
    'an answer with neither an id nor a reason is a failure');

  /* The folder of saved reports. */
  const home = tmp('fb-home');
  const bundles = path.join(home, fb.BUNDLES);
  fs.mkdirSync(bundles);
  const file = path.join(bundles, 'cc-1.zip');
  fs.writeFileSync(file, 'PK');
  eq(await fb.folderOf(file, bundles), { folder: bundles, file }, 'a report in the folder of saved reports shows that folder');
  eq((await fb.folderOf('cc-1.zip', bundles)).error, `The report is on the machine that runs Claude Code, at cc-1.zip; this window can only show ${bundles}.`, 'a path that is not absolute is refused');
  eq((await fb.folderOf(path.join(home, 'elsewhere.zip'), bundles)).error, `The report is on the machine that runs Claude Code, at ${path.join(home, 'elsewhere.zip')}; this window can only show ${bundles}.`,
    'a file outside the folder of saved reports is refused');
  eq((await fb.folderOf(path.join(bundles, 'sub', '..', '..', 'x.zip'), bundles)).error !== undefined, true, 'a path that climbs out of the folder is refused');
  const bare = tmp('fb-bare');
  eq((await fb.folderOf(path.join(bare, fb.BUNDLES, 'cc-2.zip'), path.join(bare, fb.BUNDLES))).error, `${path.join(bare, fb.BUNDLES)} does not exist.`, 'a folder not made yet is told so');
  const linked = tmp('fb-link');
  fs.symlinkSync(bundles, path.join(linked, fb.BUNDLES));
  eq((await fb.folderOf(path.join(linked, fb.BUNDLES, 'cc-1.zip'), path.join(linked, fb.BUNDLES))).error,
    `${path.join(linked, fb.BUNDLES)} is not a folder this host can show (a link, or not a directory).`, 'a folder that is a link is not shown');
  eq((await fb.folderOf(file, '')).error !== undefined, true, 'with no Claude Code folder known nothing is shown');
  const above = tmp('fb-above');
  fs.symlinkSync(home, path.join(above, 'home-link'));
  eq(await fb.folderOf(path.join(above, 'home-link', fb.BUNDLES, 'cc-1.zip'), bundles), { folder: bundles, file: path.join(above, 'home-link', fb.BUNDLES, 'cc-1.zip') },
    'a report named by a path through a link above the folder is the folder\'s');

  /* A conversation with the calls attached. */
  const make = ({ info = bedrock, answer = { feedback_id: 'cc-9', bundle_path: path.join(bundles, 'cc-9.zip') }, fail = null } = {}) => {
    const asked = [];
    const conv = { id: 'conv-1', remoteFields: ['sessionChanges'], remoteCalls: ['statusInfo'], info, programInfo() { return this.info; } };
    const feedback = fb.createFeedback();
    feedback.attach(conv, {
      ask: async (subtype, fields) => { asked.push([subtype, fields]); if (fail) throw fail; return answer; },
      ready: async () => { asked.push(['ready']); if (conv.info === null) conv.info = bedrock; },
      configHome: () => home,
    });
    return { conv, asked, feedback };
  };
  {
    const { conv, asked } = make();
    eq([conv.remoteFields, conv.remoteCalls], [['sessionChanges', 'feedback'], ['statusInfo', 'submitFeedback', 'feedbackFolder']],
      'attach() adds the feedback field and its two calls beside the conversation\'s others');
    const r = await conv.submitFeedback(' the plan bar shows twice ');
    eq(asked, [['submit_feedback', { description: 'the plan bar shows twice', surface: 'ide', save_locally: true }]], 'a report under Bedrock asks the program to save it here');
    eq([r.feedbackId, r.bundlePath], ['cc-9', path.join(bundles, 'cc-9.zip')], 'the answer names the saved report');
    eq(await conv.feedbackFolder(r.bundlePath), { folder: bundles, file: path.join(bundles, 'cc-9.zip') }, 'the saved report\'s folder is the one in the conversation\'s Claude Code folder');
  }
  {
    const { conv, asked } = make({ info: { feedback_mode: { kind: 'disabled' } } });
    eq([await conv.submitFeedback('x'), asked], [{ error: 'Claude Code does not take reports in this session.' }, []], 'a program that refuses reports is not asked');
  }
  {
    const { conv, asked } = make({ info: null });
    eq(conv.feedback(), null, 'the field is null while the program has not answered initialize');
    const r = await conv.submitFeedback('early');
    eq([asked[0], asked[1] && asked[1][0], r.feedbackId], [['ready'], 'submit_feedback', 'cc-9'], 'a report asked for before the program runs starts it first');
  }
  {
    const { conv } = make({ fail: new Error('Timed out waiting for submit_feedback') });
    eq(await conv.submitFeedback('x'), { error: 'Couldn\'t save the report to this computer: Timed out waiting for submit_feedback' }, 'a request that fails is told in the panel\'s words');
  }
  {
    const { conv, feedback } = make({ info: { account: { apiProvider: 'firstParty', subscriptionType: 'pro' }, feedback_mode: { kind: 'post' } } });
    feedback.note(conv, { type: 'system', subtype: 'init', product_feedback_disabled: true });
    eq(conv.feedback().offered, false, 'a turn whose system/init says the organization refuses feedback takes the offer away');
    feedback.note(conv, { type: 'assistant', product_feedback_disabled: false });
    feedback.note(conv, { type: 'system', subtype: 'status', product_feedback_disabled: false });
    eq(conv.feedback().offered, false, 'only system/init changes it');
    feedback.note(conv, { type: 'system', subtype: 'init', product_feedback_disabled: false });
    eq([conv.feedback().offered, conv.feedback().savesLocally], [true, false], 'a later system/init that allows it gives the offer back');
    const other = make().conv;
    eq(other.feedback().offered, true, 'what one conversation\'s program says does not reach another');
  }
  const long = typeof fb.SUBMIT_MS === 'number' && fb.SUBMIT_MS >= 60000;
  if (long) ok('a report that is sent uploads a transcript: its request is given at least a minute');
  else bad('a report that is sent uploads a transcript: its request is given at least a minute');
};
