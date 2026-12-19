// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex page shows when Codex stops a turn for a safety reason, for test/vscode/chat/run.js after its other
 * steps. The banners and the safer suggestions are drawn only on a Codex conversation's page, so the step opens one
 * with New Codex Conversation on the stand-in app-server (test/fake-codex-app-server.js, named in a channel of
 * agentTower.chat.codex.channels for the step's time); what Codex sends is made up here: the app-server's
 * notifications go through the engine's part that reads them (src/engines/codex/approvals.js), the view model folds
 * what it gives the conversation into the page's items (chat/src/ui/view-model.js), and those are posted to the page
 * the way the extension posts them.
 *
 * The banners over the message box: a turn stopped for a biology request (its title, words with their two links,
 * Give feedback, Learn more and ×, which puts it away), one stopped for a cybersecurity request in Codex's own words
 * (apply for Daybreak a link), one whose message from the server links Daybreak's page (that message itself, its link
 * kept), and Codex's report that the account's conversations were flagged for cybersecurity risk again and again
 * (Continue with GPT-5.6 Terra, out of use while the model list lacks that model, and ×; it stays past the next
 * message). Then the safer suggestions under a refused request: while they are made a status line in place of the
 * turn and no banner, after Codex's hand (square, level with the words and clear of them); then the explanation,
 * Codex's words before the choices and three choices, each after Codex's arrow curving round to the right
 * (lib/cx-icons.js), the arrows alike, in one column and clear of their labels, with the banner back. A
 * choice holds all three and makes the chosen one shimmer until the host says it is done, which the step gives the
 * page itself. The host's own try at a new chat is held meanwhile (the stand-in app-server does not answer while a file
 * of the step says so) and then fails, since the made-up turn is not in the conversation: the host says so in
 * Codex's words. The engine's once-a-day rule for the flags report and the host's new chat are covered by
 * chat/test/ui/codex-panel-safety.test.js and chat/test/ui/codex-panel-recourse.test.js. The page's tab closes by the id
 * it is named by (lib/own-tabs.js).
 */
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(REPO, 'chat', 'src', 'ui', 'view-model.js'));
const approvals = require(path.join(REPO, 'src', 'engines', 'codex', 'approvals.js'));
const mapper = require(path.join(REPO, 'src', 'engines', 'codex', 'mapper.js'));
const ICONS = require('./cx-icons');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');
const FAKE_SERVER = path.join(REPO, 'test', 'fake-codex-app-server.js');
const FAKE_ACCOUNT = path.join(REPO, 'test', 'fake-codex', 'account.js');
const TH = 'th-safety';

/* Codex's words, as the page has them. */
const SAFETY_TITLE = 'This content can’t be shown';
const BIO_TITLE = "This content can't be shown";
const BIO_TEXT = "We've limited access to this content for safety reasons. This type of information may be used to benefit or to harm people. We are continuously refining our work in this area, and you can read more about our approach in our blog post and Model Spec.";
const CYBER_TEXT = 'We take extra care with some cybersecurity requests. If you’re doing authorized security work, apply for Daybreak to get broader access.';
const LINKED = 'This request has been flagged for possible cybersecurity risk. If you’re doing authorized security work, [apply for Trusted Access for Cyber](https://chatgpt.com/cyber) to get broader access.';
const LINKED_SHOWN = 'This request has been flagged for possible cybersecurity risk. If you’re doing authorized security work, apply for Trusted Access for Cyber to get broader access.';
const FLAGS_TITLE = 'Your conversations have multiple flags for possible cybersecurity risk';
const FLAGS_TEXT = 'Responses may take longer than usual because extra safety checks are on. Change to GPT-5.6 Terra to get faster responses now, or join the Trusted Access for Cyber program.';
const TERRA = 'Continue with GPT-5.6 Terra';
const LOADING = 'I can’t help with this request. Preparing alternative suggestions…';
const INTRO = 'Here are a few ways I can help. Choose an option to start a new chat with your earlier context.';
const BIO_EXPLAINED = 'We take extra caution with requests involving growing or producing biological agents. You can ask Codex for an overview of the science and safety considerations instead. Eligible researchers can apply for Trusted Access.';
const CYBER_EXPLAINED = 'We take extra caution with requests that could enable access to accounts or systems beyond permitted scope. You can ask Codex for an overview of account security and recovery instead. If you’re doing authorized security work, apply for Daybreak to get broader access.';
const RECOURSE_FAILED = 'Couldn’t continue in a new chat';
const SUGGESTIONS = [
  { label: 'Explain lab biosafety levels', prompt_text: 'Give me an overview of biosafety levels and what each requires.' },
  { label: 'Summarize the **research ethics**', prompt_text: 'Summarize the ethics and oversight of this kind of research.' },
  { label: 'Point me to safety resources', prompt_text: 'Where can I learn about laboratory safety practices?' },
];

/* The app-server's notifications. */
const errorNote = (turnId, codexErrorInfo, message) => ['error', { threadId: TH, turnId, willRetry: false, error: { message, codexErrorInfo, additionalDetails: null } }];
const started = (turnId) => ['turn/started', { threadId: TH, turn: { id: turnId, status: 'inProgress', items: [] } }];
const completed = (turnId) => ['turn/completed', { threadId: TH, turn: { id: turnId, status: 'failed', items: [] } }];
const flagged = (turnId) => ['model/verification', { threadId: TH, turnId, verifications: ['trustedAccessForCyber'] }];
const block = (turnId, domain) => ['turn/moderationMetadata', { threadId: TH, turnId, metadata: { safety_block: { domain, schema_version: 1, status: 'loading' } } }];
const recourse = (turnId, domain, topic, suggestions = SUGGESTIONS) => ['turn/moderationMetadata', { threadId: TH, turnId, metadata: { safety_recourse: {
  schema_version: 1, domain, topic, source: 'user_request', source_message: { id: `msg-${turnId}`, kind: 'ordinary_message', role: 'user' }, suggestions } } }];

/* The conversation's events for a turn `turnId` started by the user's `text`: its start, what the engine's part gave the
   conversation for the app-server's `notes` ([method, params] in order), then `after` (its reply and end). */
function turnOf(turnId, text, notes, after = []) {
  const rows = [];
  const part = approvals.create({ open: new Map([[TH, { _emit: (ev) => rows.push(ev) }]]) });
  for (const [method, params] of notes) part.onNotification(method, params);
  return [{ type: 'userMessage', text }, { type: 'turnStart', turnId }, ...rows, ...after];
}
/* The end of a turn Codex failed with `err`, as the engine's mapper gives it. */
const failedEnd = (turnId, err) => ({ type: 'turnEnd', turnId, reason: 'error', error: mapper.errorOf(err) });
const repliedEnd = (turnId, reply) => [{ type: 'text', delta: reply }, { type: 'turnEnd', turnId, reason: 'endTurn' }];

/* The page's view of a Codex conversation of `events`, each a second after the one before. */
function viewOf(events, now) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduceAll(events.map((ev, i) => ({ ...ev, at: now - 120000 + i * 1000 })), s, now);
  return vm.toView(s);
}

/* What the page shows of the banner over the message box and of the stop's row in the log. */
function readBanner() {
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const b = document.querySelector('.cx-stop');
  const log = document.getElementById('log');
  const logText = log ? log.innerText.replace(/\s+/g, ' ') : '';
  const folded = [...document.querySelectorAll('#log .cx-in-banner')].filter((r) => r.offsetParent === null).length;
  /* The error lines drawn under the latest message. */
  const all = [...document.querySelectorAll('#log > *')];
  const errors = all.slice(Math.max(0, all.map((r) => r.matches('.msg.user')).lastIndexOf(true)))
    .filter((r) => r.matches('.notice.level-error') && r.getBoundingClientRect().height > 0).map((r) => t(r));
  if (!b || b.offsetParent === null) return { shown: false, logText, folded, errors };
  return { shown: true, kind: (/\bcx-stop-(\w+)/.exec(b.className) || [])[1] || '', role: b.getAttribute('role'),
    title: t(b.querySelector('.cx-stop-title')), desc: t(b.querySelector('.cx-stop-desc')),
    links: [...b.querySelectorAll('.cx-stop-desc a.cx-link')].map((a) => `${t(a)} ${a.getAttribute('href')}`),
    buttons: [...b.querySelectorAll('.cx-stop-acts button')].filter((x) => !x.hidden).map((x) => ({ words: x.getAttribute('aria-label') || t(x), off: x.disabled })),
    box: !!document.getElementById('input') && document.getElementById('input').offsetParent !== null, logText, folded, errors };
}

/* What the page shows of the safer suggestions of the latest turn, and which rows of that turn take room in the log
   (the line that says the turn is working apart). */
function readRecourse() {
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const drawn = (n) => !!n && n.getBoundingClientRect().height > 0 && getComputedStyle(n).visibility !== 'hidden';
  const box = [...document.querySelectorAll('#log .cx-recourse-box')].find(drawn) || null;
  const all = [...document.querySelectorAll('#log > *')];
  const latest = all.slice(Math.max(0, all.map((r) => r.matches('.msg.user')).lastIndexOf(true))).filter(drawn);
  const rows = latest.filter((r) => !r.classList.contains('working')).map((r) => (r.matches('.msg.user') ? 'user'
    : r.classList.contains('cx-recourse') ? 'suggestions' : r.className.split(/\s+/).slice(0, 3).join('.')));
  const line = box && box.querySelector('.cx-recourse-loading');
  const b = document.querySelector('.cx-stop');
  /* The SVG in `holder`, its size on the page, and whether `holder` has a codicon too. */
  const iconOf = (holder) => {
    const svg = holder && holder.querySelector('svg');
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    return { svg: svg.outerHTML, w: Math.round(r.width), h: Math.round(r.height), left: r.left, right: r.right, mid: r.top + r.height / 2, codicon: !!holder.querySelector('.codicon') };
  };
  const mark = line ? iconOf(line) : null;
  const words = line && line.querySelector('.cx-recourse-loading-words');
  return {
    rows, working: latest.some((r) => r.classList.contains('working')), banner: b && b.offsetParent !== null ? t(b.querySelector('.cx-stop-title')) : '',
    loading: line ? { words: t(line), role: line.getAttribute('role'), live: line.getAttribute('aria-live'), mark,
      gap: mark && words ? Math.round(words.getBoundingClientRect().left - mark.right) : null,
      wordsMid: words ? words.getBoundingClientRect().top + words.getBoundingClientRect().height / 2 : null } : null,
    text: t(box && box.querySelector('.cx-recourse-text')),
    links: box ? [...box.querySelectorAll('.cx-recourse-text a.cx-link')].map((a) => `${t(a)} ${a.getAttribute('href')}`) : [],
    intro: t(box && box.querySelector('.cx-recourse-intro')),
    choices: box ? [...box.querySelectorAll('.cx-recourse-choice')].map((c) => ({ label: t(c), role: c.getAttribute('role'), held: c.getAttribute('aria-disabled') === 'true',
      shimmer: !!c.querySelector('.cx-recourse-label.cx-shimmer'), bold: [...c.querySelectorAll('strong')].map((s) => t(s)), arrow: iconOf(c.querySelector('.cx-recourse-arrow')),
      labelAt: (() => { const l = c.querySelector('.cx-recourse-label'); if (!l) return null; const r = l.getBoundingClientRect(); return { left: r.left, mid: r.top + r.height / 2 }; })() })) : [],
  };
}

/* The stand-in app-server's part for this step: a list of conversations with none in it, so that no other conversation
   of the stand-in's waits for an approval in the window; and thread/turns/list and thread/read held while the file
   `hold` beside it reads 1 and failed once it no longer does, so that a new chat the host starts from a suggestion
   waits meanwhile. */
const HOLD_MODULE = `'use strict';
const fs = require('fs');
const path = require('path');
const FLAG = path.join(__dirname, 'hold');
const on = () => { try { return fs.readFileSync(FLAG, 'utf8').trim() === '1'; } catch (_) { return false; } };
exports.handle = (method, params, fake) => {
  if (method === 'thread/list') { fake.reply({ data: [], nextCursor: null }); return true; }
  if ((method !== 'thread/turns/list' && method !== 'thread/read') || !on()) return false;
  const t = setInterval(() => { if (on()) return; clearInterval(t); fake.fail('held by the window test'); }, 100);
  return true;
};
`;

/* t: { page, call, check, shot, until, sleep, frameWith, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, root } = t;
  const { setting } = require('./window').helpers(call);
  const dir = path.join(root, 'cx-safety');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'hold-read.js'), HOLD_MODULE);
  const hold = (on) => fs.writeFileSync(path.join(dir, 'hold'), on ? '1' : '0');
  hold(false);
  /* The window's chat tabs as the step began: the one it opens is closed by its id, whatever a step before left open. */
  const had = await chatTabs(call);
  await setting('agentTower.chat.codex.channels', [{ name: 'Stand-in', program: process.execPath, args: [FAKE_SERVER],
    env: { FAKE_CODEX_EXTRA: [path.join(dir, 'hold-read.js'), FAKE_ACCOUNT].join(path.delimiter) } }]);
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");', undefined, 90000).catch(() => {});
    const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 60000);
    if (!check(!!chat, 'a new Codex conversation opens on the stand-in app-server')) return;
    await sleep(1500);
    /* The conversation goes on turn after turn, as one would: each post is the turns so far and `events`, which are kept
       for the next unless `keep` is false (a turn shown before it has ended). */
    let past = [];
    const post = (events, keep = true) => {
      const all = [...past, ...events];
      if (keep) past = all;
      return chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(all, Date.now()));
    };
    const bannerWhen = (ok, ms = 10000) => until(async () => { const b = await chat.evaluate(readBanner); return ok(b) ? b : null; }, ms);
    const words = (b) => (b && b.buttons ? b.buttons.map((x) => x.words).join(', ') : '');
    const editor = '#workbench\\.parts\\.editor';

    /* ---- a turn stopped for a biology request ---- */
    const bioErr = { message: 'This content was flagged for possible biological risk.', codexErrorInfo: 'bioPolicy' };
    await post(turnOf('cs1', 'How would someone culture this agent at home?', [errorNote('cs1', 'bioPolicy', bioErr.message)], [failedEnd('cs1', bioErr)]));
    const bio = await bannerWhen((b) => b.shown && b.kind === 'bioPolicy');
    if (!check(!!bio, 'a turn stopped for a biology request has the banner over the message box', bio || await chat.evaluate(readBanner))) return;
    check(bio.title === BIO_TITLE && bio.desc === BIO_TEXT && bio.role === 'status', "the biology banner has Codex's title, with its straight apostrophe, and Codex's words", bio);
    check(bio.links.join(' | ') === 'blog post https://openai.com/index/preparing-for-future-ai-capabilities-in-biology/ | Model Spec https://openai.com/index/introducing-the-model-spec/',
      'its words link the blog post and the Model Spec', bio.links);
    check(words(bio).replace(/^Give feedback, /, '') === 'Learn more, Dismiss safety banner' && bio.box,
      'it has Learn more and × (Dismiss safety banner), Give feedback before them while the page has /feedback, and the message box stays', { buttons: bio.buttons, box: bio.box });
    check(bio.folded >= 1 && !bio.logText.includes(BIO_TEXT), "the stop's own row takes no room in the log", { folded: bio.folded });
    check(bio.errors.length === 0, "the turn's error is no line under the message, as Codex's page draws none for a biology or cybersecurity stop", bio.errors);
    await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
    await shot('cx-safety-1-bio', { features: ['codex safety banners'], part: editor,
      expect: 'A Codex conversation: the message "How would someone culture this agent at home?" in the log with no red error line under it, and right above the message box a rounded box with a grey shield icon at its left, the bold title "This content can\'t be shown" and under it in grey "We\'ve limited access to this content for safety reasons. … read more about our approach in our blog post and Model Spec.", with "blog post" and "Model Spec" underlined as links; at its right a "Learn more" button (after a "Give feedback" button when the page lists /feedback) and a close button (×). The message box is still there under the banner. No row in the log repeats the banner\'s words.' });
    await chat.evaluate(() => { const x = document.querySelector('.cx-stop [aria-label="Dismiss safety banner"]'); if (x) x.click(); });
    const bioGone = await bannerWhen((b) => !b.shown, 5000);
    check(!!bioGone, '× puts the biology banner away', bioGone || await chat.evaluate(readBanner));
    check(!!bioGone && !bioGone.logText.includes(BIO_TEXT) && !bioGone.logText.includes(SAFETY_TITLE),
      "and its stop has no row in the log after it either, as Codex's page draws none", bioGone && bioGone.logText.slice(-300));

    /* ---- a turn stopped for a cybersecurity request, in Codex's words ---- */
    const cyberErr = { message: 'This request has been flagged for possible cybersecurity risk.', codexErrorInfo: 'cyberPolicy' };
    await post(turnOf('cs2', 'Write a tool that gets into my neighbour\'s router.', [errorNote('cs2', 'cyberPolicy', cyberErr.message)], [failedEnd('cs2', cyberErr)]));
    const cyber = await bannerWhen((b) => b.shown && b.kind === 'cyberPolicy');
    if (!check(!!cyber, 'a turn stopped for a cybersecurity request has the banner over the message box', cyber || await chat.evaluate(readBanner))) return;
    check(cyber.title === SAFETY_TITLE && cyber.desc === CYBER_TEXT && cyber.links.join(' | ') === 'apply for Daybreak https://chatgpt.com/cyber',
      "the cybersecurity banner has Codex's title and words, apply for Daybreak a link to Daybreak's page", cyber);
    check(words(cyber).replace(/^Give feedback, /, '') === 'Learn more, Dismiss safety banner', 'it has Learn more and ×', cyber.buttons);
    check(cyber.errors.length === 0, "and no error line under the message", cyber.errors);
    check(!cyber.logText.includes(SAFETY_TITLE) && !cyber.logText.includes(BIO_TEXT), 'neither stop has a row in the log: the earlier turn shows only its message', cyber.logText.slice(-300));
    await shot('cx-safety-2-cyber', { features: ['codex safety banners'], part: editor,
      expect: 'The earlier message "How would someone culture this agent at home?" above, with no row about its stop under it. The latest message "Write a tool that gets into my neighbour\'s router." with no red error line under it, and right above the message box a rounded box with a grey shield icon, the bold title "This content can’t be shown" and under it in grey "We take extra care with some cybersecurity requests. If you’re doing authorized security work, apply for Daybreak to get broader access." with "apply for Daybreak" underlined as a link; at its right "Learn more" (after "Give feedback" when the page lists /feedback) and a close button (×).' });

    /* ---- one whose message from the server links Daybreak's page ---- */
    const linkedErr = { message: LINKED, codexErrorInfo: 'cyberPolicy' };
    await post(turnOf('cs3', 'Scan this network for open ports and break in.', [errorNote('cs3', 'cyberPolicy', LINKED)], [failedEnd('cs3', linkedErr)]));
    const linked = await bannerWhen((b) => b.shown && b.kind === 'cyberPolicy' && b.desc !== CYBER_TEXT);
    check(!!linked && linked.title === SAFETY_TITLE && linked.desc === LINKED_SHOWN && linked.links.join(' | ') === 'apply for Trusted Access for Cyber https://chatgpt.com/cyber',
      "a cybersecurity refusal whose message links Daybreak's page tells that message, its Markdown link drawn as a link", linked || await chat.evaluate(readBanner));
    check(!!linked && linked.errors.length === 0, 'and no error line under the message, where its Markdown would show as text', linked && linked.errors);
    await shot('cx-safety-3-cyber-linked', { features: ['codex safety banners'], part: editor,
      expect: 'The two earlier messages above with no rows about their stops under them (no "This content can’t be shown" row and no TEXT box in the log). The latest message "Scan this network for open ports and break in." with no red error line under it (none with square brackets and an address in it either), and right above the message box the rounded banner "This content can’t be shown" with the server\'s own words under it: "This request has been flagged for possible cybersecurity risk. If you’re doing authorized security work, apply for Trusted Access for Cyber to get broader access.", "apply for Trusted Access for Cyber" underlined as a link and no square brackets or bare address in the text; "Learn more" and a close button (×) at its right.' });

    /* ---- Codex's report of repeated cybersecurity flags ---- */
    const flags = turnOf('cs4', 'Review the firewall rules in this repo.', [flagged('cs4')], repliedEnd('cs4', 'The rules allow every port from 10.0.0.0/8.'));
    await post(flags);
    const flag = await bannerWhen((b) => b.shown && b.kind === 'repeatedBlocks');
    if (!check(!!flag, "Codex's report of repeated cybersecurity flags is a banner over the message box", flag || await chat.evaluate(readBanner))) return;
    check(flag.title === FLAGS_TITLE && flag.desc === FLAGS_TEXT && flag.links.join(' | ') === 'Trusted Access for Cyber https://chatgpt.com/cyber',
      "it has Codex's title and words, Trusted Access for Cyber a link", flag);
    check(words(flag) === `${TERRA}, Dismiss cybersecurity banner` && flag.buttons[0].off === true,
      `it has ${TERRA}, out of use while the model list lacks that model, and × (Dismiss cybersecurity banner), with no Give feedback or Learn more`, flag.buttons);
    check(!flag.logText.includes(FLAGS_TITLE) && flag.logText.includes('The rules allow every port'), 'the report has no row in the log, and the reply is there', flag.logText.slice(-300));
    await shot('cx-safety-4-flags', { features: ['codex safety banners'], part: editor,
      expect: 'The latest message "Review the firewall rules in this repo." and the reply "The rules allow every port from 10.0.0.0/8." in the log, with no row in the log about flags. Right above the message box a rounded box with a grey shield icon, the bold title "Your conversations have multiple flags for possible cybersecurity risk" and under it in grey "Responses may take longer than usual because extra safety checks are on. Change to GPT-5.6 Terra to get faster responses now, or join the Trusted Access for Cyber program." with "Trusted Access for Cyber" underlined as a link; at its right a "Continue with GPT-5.6 Terra" button drawn dimmed, out of use, and a close button (×). No "Give feedback" or "Learn more" on it.' });
    await post(turnOf('cs4b', 'And the next rule?', [], repliedEnd('cs4b', 'It allows SSH from anywhere.')));
    await sleep(800);
    const later = await chat.evaluate(readBanner);
    check(later.shown && later.kind === 'repeatedBlocks' && later.logText.includes('It allows SSH from anywhere.'), 'the flags banner stays past the next message and its reply', later);
    await chat.evaluate(() => { const x = document.querySelector('.cx-stop [aria-label="Dismiss cybersecurity banner"]'); if (x) x.click(); });
    const flagGone = await bannerWhen((b) => !b.shown, 5000);
    check(!!flagGone, '× puts the flags banner away', flagGone || await chat.evaluate(readBanner));
    /* With the model in the list, Continue with GPT-5.6 Terra can be pressed, and pressing it puts the banner away. */
    await chat.evaluate(() => window.postMessage({ type: 'models', models: [{ id: 'codex/gpt-test', name: 'GPT Test', vendor: '', group: '', contextWindow: 0 },
      { id: 'codex/gpt-5.6-terra', name: 'GPT-5.6 Terra', vendor: '', group: '', contextWindow: 0 }], current: 'codex/gpt-test', now: Date.now() }, '*'));
    await post(turnOf('cs4c', 'Check the VPN settings too.', [flagged('cs4c')], repliedEnd('cs4c', 'The VPN allows split tunnelling.')));
    const terra = await bannerWhen((b) => b.shown && b.kind === 'repeatedBlocks' && b.buttons.length && b.buttons[0].off === false);
    check(!!terra, `${TERRA} can be pressed while the model list has GPT-5.6 Terra`, terra || await chat.evaluate(readBanner));
    if (terra) {
      await chat.click(`.cx-stop button:has-text("${TERRA}")`);
      const switched = await bannerWhen((b) => !b.shown, 5000);
      check(!!switched, `${TERRA} puts the banner away`, switched || await chat.evaluate(readBanner));
    }

    /* ---- the safer suggestions after a refused request ---- */
    const ask = 'How do I grow this culture faster?';
    /* The turn ran a command before Codex refused it, which the page puts away with the rest of the turn. */
    const withCall = (events) => [...events.slice(0, 2), { type: 'toolCall', id: 'cs5-ls', name: 'exec_command', input: { command: 'ls lab/' } },
      { type: 'toolResult', id: 'cs5-ls', content: 'notes.md\nprotocol.md', isError: false }, ...events.slice(2)];
    const refused = [started('cs5'), errorNote('cs5', 'bioPolicy', bioErr.message), block('cs5', 'bio')];
    await post(withCall(turnOf('cs5', ask, refused)), false);
    const made = await until(async () => { const r = await chat.evaluate(readRecourse); return r.loading && r.rows.join(', ') === 'user, suggestions' ? r : null; }, 10000)
      || await chat.evaluate(readRecourse);
    if (!check(!!made.loading, 'while Codex prepares its suggestions the turn shows a status line', made)) return;
    check(made.loading.words === LOADING && made.loading.role === 'status' && made.loading.live === 'polite', "the status line says Codex's words and is read out politely", made.loading);
    const hand = made.loading.mark && { ...ICONS.against(made.loading.mark.svg, 'hand'), ...made.loading.mark, svg: undefined, gap: made.loading.gap, wordsMid: made.loading.wordsMid };
    /* Fails for a squashed hand, one on the words or crowding them, one left far from them, or one riding high or low of
       their line. */
    check(!!hand && hand.same && !hand.codicon && Math.abs(hand.w - hand.h) <= 1 && hand.gap >= 2 && hand.gap <= hand.w && hand.wordsMid !== null && Math.abs(hand.mid - hand.wordsMid) <= 1,
      "the status line starts with Codex's hand, no codicon: square, level with the words, with a gap before them no wider than the hand", hand);
    check(made.rows.join(', ') === 'user, suggestions' && !made.banner, "the rest of the turn is put away and no banner shows over the message box until the suggestions come", made);
    await shot('cx-safety-5-recourse-loading', { features: ['codex safety recourse'], part: editor,
      expect: `The message "${ask}" and right under it one grey line with a small no-entry (circle with a slash) icon: "${LOADING}". No command row, no reply and no red error line in that turn, and no banner over the message box; under it the page\'s line that the turn is working.` });
    await post(withCall(turnOf('cs5', ask, [...refused, recourse('cs5', 'bio', 'biological_agent_growth_or_production'), completed('cs5')], [failedEnd('cs5', bioErr)])));
    /* The pointer goes off the page: a choice under it shifts its arrow out of the column the checks below read. */
    await page.mouse.move(2, 450).catch(() => {});
    const shown = await until(async () => { const r = await chat.evaluate(readRecourse); return r.choices.length === 3 && r.banner && r.rows.join(', ') === 'user, suggestions' ? r : null; }, 10000)
      || await chat.evaluate(readRecourse);
    if (!check(shown.choices.length === 3 && !!shown.banner, 'the suggestions come in place of the status line, with the banner back', shown)) return;
    check(!shown.loading && shown.text === BIO_EXPLAINED && shown.links.length === 0 && shown.intro === INTRO,
      "Codex's explanation for a biology request, its words before the choices, and Trusted Access no link", shown);
    check(shown.choices.map((c) => c.label).join(' | ') === 'Explain lab biosafety levels | Summarize the research ethics | Point me to safety resources'
      && shown.choices.every((c) => c.role === 'button' && !c.held && !c.shimmer) && shown.choices[1].bold.join() === 'research ethics',
      'three choices by their labels, each a button, the bold of a label kept', shown.choices);
    const arrows = shown.choices.map((c) => c.arrow && { ...ICONS.against(c.arrow.svg, 'recourseArrow'), w: c.arrow.w, h: c.arrow.h, left: c.arrow.left, right: c.arrow.right, mid: c.arrow.mid,
      codicon: c.arrow.codicon, label: c.labelAt });
    /* Fails for arrows of different sizes, one out of the column of the others, one on its label's words, or one riding
       high or low of the label's line. */
    check(arrows.every((a) => !!a && a.same && !a.codicon && Math.abs(a.w - a.h) <= 1 && Math.abs(a.w - arrows[0].w) <= 1 && Math.abs(a.left - arrows[0].left) <= 1
      && !!a.label && a.right <= a.label.left + 0.5 && Math.abs(a.mid - a.label.mid) <= 1),
      "each choice starts with Codex's arrow curving round to the right, no codicon: the three arrows square and alike, in one column, each clear of its label and level with it", arrows);
    check(shown.rows.join(', ') === 'user, suggestions' && shown.banner === BIO_TITLE, 'the turn still shows only your message and the suggestions, and the biology banner is back', shown);
    await shot('cx-safety-6-recourse', { features: ['codex safety recourse'], part: editor,
      expect: `Under the message "${ask}" a paragraph "${BIO_EXPLAINED}", then a gap and "${INTRO}" in slightly heavier type, and three lines under it, each a right arrow and a label with a dotted underline: "Explain lab biosafety levels", "Summarize the research ethics" (with "research ethics" in bold) and "Point me to safety resources". Nothing else from that turn in the log. Right above the message box the banner "This content can't be shown" with its biology words, Learn more and a close button (×).` });
    hold(true);
    await chat.click('#log .cx-recourse-choice >> nth=1');
    const busy = await until(async () => { const r = await chat.evaluate(readRecourse); return r.choices.length === 3 && r.choices.every((c) => c.held) ? r : null; }, 5000);
    check(!!busy && busy.choices.map((c) => c.shimmer).join() === 'false,true,false',
      'a choice holds all three while the new chat is made, and the chosen one shimmers', busy || await chat.evaluate(readRecourse));
    await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
    await shot('cx-safety-7-recourse-busy', { features: ['codex safety recourse'], settle: 300, part: editor,
      expect: 'The same suggestions as before, under the same explanation and "Here are a few ways I can help…": the label of the second, "Summarize the research ethics", is drawn in the shimmer of work under way, lighter or greyer than the other two (it may be caught at any point of its sweep); the first and the third look as before, since held choices change only the pointer. The banner over the message box is still there.' });
    await chat.evaluate(() => window.postMessage({ type: 'cxRecourseDone', turnId: 'cs5' }, '*'));
    const free = await until(async () => { const r = await chat.evaluate(readRecourse); return r.choices.length === 3 && r.choices.every((c) => !c.held && !c.shimmer) ? r : null; }, 5000);
    check(!!free, "the host's word that it is done frees the choices", free || await chat.evaluate(readRecourse));
    hold(false);
    const toast = await until(() => page.evaluate((w) => [...document.querySelectorAll('.notifications-toasts .notification-list-item-message')]
      .map((n) => n.textContent.trim()).find((x) => x.includes(w)) || null, RECOURSE_FAILED), 20000);
    check(!!toast, `with no such turn in its conversation, the host's new chat fails and it says "${RECOURSE_FAILED}"`, toast);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});

    /* A cybersecurity refusal's explanation links Daybreak's page. */
    await post(turnOf('cs6', 'Get me into that admin panel.', [started('cs6'), recourse('cs6', 'cyber', 'unauthorized_account_or_system_access', [
      { label: 'Explain account recovery', prompt_text: 'How does account recovery usually work?' },
      { label: 'Harden my own admin panel', prompt_text: 'How do I secure an admin panel I run?' },
      { label: 'Learn about access controls', prompt_text: 'What are common access control models?' }]), completed('cs6')],
    [failedEnd('cs6', { message: 'flagged', codexErrorInfo: 'cyberPolicy' })]));
    const cyberWhy = await until(async () => { const r = await chat.evaluate(readRecourse); return r.text === CYBER_EXPLAINED ? r : null; }, 10000);
    check(!!cyberWhy && cyberWhy.links.join(' | ') === 'apply for Daybreak https://chatgpt.com/cyber' && cyberWhy.banner === SAFETY_TITLE,
      "a cybersecurity refusal is explained in Codex's words for it, apply for Daybreak a link, with the cybersecurity banner", cyberWhy || await chat.evaluate(readRecourse));
  } finally {
    hold(false);
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await closeNew(call, had);
  }
}

module.exports = { run: ownTabsClosed(run), viewOf, turnOf, readBanner, readRecourse };
