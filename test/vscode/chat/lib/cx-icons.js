// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's own drawings of the icons a Codex page draws too, for the window steps that check them (cx-apprmenu,
 * cx-tl-cards, codex-own, cx-messages-chat, cx-composer-page, cx-composer-menu, cx-safety, cx-cx101toolbar) and for
 * chat/test/ui/codex-panel-cx101icon.test.js, codex-panel-cx101icon2.test.js, codex-panel-cx101goalbar.test.js,
 * codex-panel-cx101messages.test.js, codex-panel-cx101timeline.test.js, codex-panel-cx101toolbar.test.js,
 * codex-panel-cx101icons3.test.js and codex-panel-cx101icons4.test.js. Each entry holds the icon's frame (viewBox),
 * its number of paths, and a digest of the path data and fill rule of each path, in order. A drawing read off the
 * page, as markup or as a mask's url(), is the same icon when its frame, path count and digest match these.
 */
const crypto = require('crypto');

const OFFICIAL = Object.freeze({
  /* The approval mode's menu, Codex's permissions dropdown: a hand for Ask for approval, a shield with a prompt in it
     for Approve for me, a shield with an exclamation mark for Full access, and a gear for Custom and for a named
     profile. */
  ask: Object.freeze({ viewBox: '0 0 20 20', paths: 1, digest: 'ee6d881655126e0c' }),
  autoReview: Object.freeze({ viewBox: '0 0 20 20', paths: 3, digest: '9c5c33564423e3be' }),
  fullAccess: Object.freeze({ viewBox: '0 0 20 20', paths: 3, digest: '1483b94f51395534' }),
  custom: Object.freeze({ viewBox: '0 0 20 20', paths: 2, digest: '8eb4709594e6b32a' }),
  profile: Object.freeze({ viewBox: '0 0 20 20', paths: 2, digest: '8eb4709594e6b32a' }),
  /* The check at the right of the menu row of the mode in use. */
  tick: Object.freeze({ viewBox: '0 0 16 16', paths: 1, digest: '9fe6cf893f73ed2b' }),
  /* The permissions button when it shows only its icon: a 16px hand for Ask for approval (each other mode uses the
     icon of its menu row). */
  hand: Object.freeze({ viewBox: '0 0 16 16', paths: 1, digest: '48c5d3549762b382' }),
  /* The change card: its square with a plus over a minus, Undo's arrow turning back to the left, Reapply's two arrows
     going round. */
  changes: Object.freeze({ viewBox: '0 0 24 24', paths: 3, digest: 'c177e978b8d54f01' }),
  undo: Object.freeze({ viewBox: '0 0 20 20', paths: 1, digest: '5e199d7724d4748a' }),
  reapply: Object.freeze({ viewBox: '0 0 20 20', paths: 1, digest: '215d729463fa56e4' }),
  /* The arrow up and out to the right after View changes, in place of the card's line counts while the pointer is on
     the card's head. */
  viewChanges: Object.freeze({ viewBox: '0 0 20 20', paths: 1, digest: 'dea4c85376d70799' }),
  /* The hook drawn before the "Hook feedback" label under a hook's feedback. */
  hook: Object.freeze({ viewBox: '0 0 16 16', paths: 1, digest: 'e85ff9cb657a169f' }),
  /* The goal's row over the message box: the target before its words (also before Sent as goal under a message), and
     the trash, pause, play and pencil icons of its buttons, pause and play each in a ring. */
  goalTarget: Object.freeze({ viewBox: '0 0 20 20', paths: 3, digest: 'c011cfcd5f238454' }),
  goalClear: Object.freeze({ viewBox: '0 0 20 20', paths: 1, digest: '4d14be0c86b09964' }),
  goalPause: Object.freeze({ viewBox: '0 0 20 20', paths: 3, digest: 'f8b7f8b1f8882b55' }),
  goalResume: Object.freeze({ viewBox: '0 0 20 20', paths: 2, digest: '32e31024033d1341' }),
  goalEdit: Object.freeze({ viewBox: '0 0 20 21', paths: 1, digest: 'cada7488f96e7726' }),
  /* The card of a long paste over the message box: four corners round two lines. */
  pastedText: Object.freeze({ viewBox: '0 0 20 20', paths: 1, digest: 'e88f5973579a4907' }),
  /* The spinner Codex shows while it waits for something (Undo shows it while a press is being handled): a ring under
     an arc, the ring at 30% opacity. */
  spinner: Object.freeze({ viewBox: '0 0 24 24', paths: 2, digest: '7b9a04494a19592f' }),
  /* A blocked turn's suggestions: the arrow curving round to the right before each one (the status line before them
     has `hand`). */
  recourseArrow: Object.freeze({ viewBox: '0 0 20 20', paths: 1, digest: '74ea7fbc5f663e71' }),
  /* The shield with a prompt in it, before the count of actions automatic review denied, next to Worked for. */
  denied: Object.freeze({ viewBox: '0 0 16 16', paths: 3, digest: '8187c7c93743ce25' }),
  /* The × that removes a card over the message box (a paste, a selection or a whole file). */
  remove: Object.freeze({ viewBox: '0 0 12 12', paths: 1, digest: '03c639dea8acdca1' }),
  /* The check in a ring before "Goal achieved in …", shown under the turn that met the goal. */
  achieved: Object.freeze({ viewBox: '0 0 16 16', paths: 2, digest: '041ffcc3bf2f84c3' }),
  /* The row under the message box, each icon 16px: IDE context's pointer with the rays of a click, Plan's light bulb
     with rays and Goal's target with an arrow in it. */
  ideContext: Object.freeze({ viewBox: '0 0 16 16', paths: 5, digest: 'e7f97ae1dd37ca31' }),
  planMode: Object.freeze({ viewBox: '0 0 16 16', paths: 6, digest: '664ab93110bcf5a2' }),
  goalMode: Object.freeze({ viewBox: '0 0 16 16', paths: 3, digest: 'e8a0a9e99aceba1e' }),
  /* The Local row of the Work in menu that Work locally opens: its laptop, 16px (its check is the approval menu's,
     `tick`). */
  laptop: Object.freeze({ viewBox: '0 0 16 16', paths: 1, digest: '86bd1ce589c4d599' }),
  /* Codex's medium check, 16px, that marks the effort in use in the effort list the slash menu's Reasoning row
     opens. */
  reasoningTick: Object.freeze({ viewBox: '0 0 16 16', paths: 1, digest: '8302b69d9a7ec991' }),
  /* Reasoning's brain, 16px, before the slash menu's Reasoning row and before each row of that effort list. */
  brain: Object.freeze({ viewBox: '0 0 16 16', paths: 1, digest: '9b0519c76e8dd0c2' }),
});
/* The goal bar's buttons' icons in OFFICIAL, by the button's name (goal-bar.js data-goal). */
const GOAL_KEYS = Object.freeze({ clear: 'goalClear', pause: 'goalPause', resume: 'goalResume', edit: 'goalEdit' });
/* The approval modes' keys in OFFICIAL, by the mode's value. */
const MODE_KEYS = Object.freeze({ ask: 'ask', 'auto-review': 'autoReview', 'full-access': 'fullAccess', custom: 'custom' });
/* The permissions button's icon in OFFICIAL, by the mode's value. */
const BUTTON_KEYS = Object.freeze({ ask: 'hand', 'auto-review': 'autoReview', 'full-access': 'fullAccess', custom: 'custom' });

/* An SVG's frame, size and paths ([d, fill rule]), from its markup, with attribute values in double or single
   quotes. */
function drawing(svg) {
  const s = String(svg || '');
  const attr = (tag, k) => { const m = new RegExp(`\\s${k}=(["'])([^"']*)\\1`).exec(tag); return m ? m[2] : null; };
  const head = (/<svg\b[^>]*>/.exec(s) || [''])[0];
  const paths = [...s.matchAll(/<path\b[^>]*>/g)].map((m) => [attr(m[0], 'd'), attr(m[0], 'fill-rule') || 'nonzero']);
  return { viewBox: attr(head, 'viewBox'), width: attr(head, 'width'), height: attr(head, 'height'), paths };
}
const digest = (paths) => crypto.createHash('sha256').update(JSON.stringify(paths)).digest('hex').slice(0, 16);
/* The SVG a mask's url() holds (a computed mask-image or a declaration, the url in double quotes), decoded; '' when
   there is no such url. */
function maskSvg(decl) {
  const m = /url\("data:image\/svg\+xml,([^"]*)"\)/.exec(String(decl || ''));
  if (!m) return '';
  try { return decodeURIComponent(m[1]); } catch { return ''; }
}
/* How `svg` compares with Codex's icon `key`: whether it is the same, and the frame, path count, digest and size of
   `svg`. */
function against(svg, key) {
  const d = drawing(svg);
  const want = OFFICIAL[key];
  const got = { viewBox: d.viewBox, paths: d.paths.length, digest: digest(d.paths) };
  return { same: !!want && got.viewBox === want.viewBox && got.paths === want.paths && got.digest === want.digest, ...got, width: d.width, height: d.height };
}

module.exports = { OFFICIAL, MODE_KEYS, BUTTON_KEYS, GOAL_KEYS, drawing, digest, maskSvg, against };
