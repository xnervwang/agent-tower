// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Writes made-up OpenCode 2 conversations into a fresh opencode.db, the way OpenCode 2.4.1 records them, so that
 * OpenCode itself (session.list, ACP session/list and session/load, `session export`) and Agent Tower's readers of it
 * see them as conversations OpenCode ran. Everything comes from the conversation models the caller builds (their turns
 * from plan.js turnsOf when they carry none, as the other writers make theirs); no wall clock and no randomness, so the
 * same models and options give the same file.
 *
 * The database: the schema 2.4.1 creates, statement for statement, and its `migration` rows, so OpenCode finds every
 * migration applied and runs none. 2.4.1 keeps a session in projection tables, not in its `event` table (which it
 * leaves empty), so these rows are the whole record:
 *   project          one per folder, with the id 2.4.1 gives a folder outside version control: sha1 of
 *                    `directory:<folder>`
 *   session_v2       one per conversation: folder, title (NULL for one never sent a message, as 2.4.1 leaves a new
 *                    session), parent for a subagent's, times busy/idle of the last turn, archived, tokens and cost
 *   event_sequence   one per conversation, at the last sequence number its messages took, so that a message OpenCode
 *                    adds later takes the next number instead of one already used
 *   session_message  per turn: the user's message; a compaction, after it, when one happened before the turn (2.4.1
 *                    compacts automatically once the turn's prompt is in, and keeps that prompt after the summary);
 *                    one assistant message per model request; a subagent's result as a `synthetic` message; and the
 *                    `idle` message that ends the turn
 *   session_part     the assistant messages' contents, one row each (reasoning, text, tool), the message's own
 *                    `content` left empty as 2.4.1 does
 *
 * A model request ends at a tool call: thinking and text after a tool start the next assistant message, and tools in a
 * row stay in one, as parallel calls. A subagent's launch (the task tool, `subagent` in 2.4.1) returns at once with the
 * child's session id, and its report comes back later as a synthetic message, before the first request that starts
 * after the child ended, or at the end of the turn. A message the user typed while the turn ran is a user message
 * between two requests. The tools are recorded with 2.4.1's names and arguments: bash as `shell`, and `path`,
 * `oldString` and `newString` for read's and edit's arguments, whatever the model calls them. A subagent's session runs
 * as the `general` agent, and its first message starts with the line 2.4.1 puts before the prompt it was given.
 *
 * Ids are 2.4.1's: a prefix, six bytes of time (descending for sessions, so newer sorts first) and fourteen base62
 * characters, here a hash of the conversation's key and the item's place in it instead of random ones.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VERSION = '2.4.1';

/* A CREATE TABLE statement in the layout 2.4.1's migrations give it, which its sqlite_master keeps. */
function table(name, columns) {
  return `CREATE TABLE \`${name}\` (\n${columns.map((c) => `          ${c}`).join(',\n')}\n        )`;
}

/* The statements that make 2.4.1's schema, in the order it runs them (its sqlite_master, read from a database it
   created on empty folders). */
const SCHEMA = [
  table('account_state', [
    '`id` integer PRIMARY KEY',
    '`active_account_id` text',
    '`active_org_id` text',
    'CONSTRAINT `fk_account_state_active_account_id_account_id_fk` FOREIGN KEY (`active_account_id`) REFERENCES `account`(`id`) ON DELETE SET NULL',
  ]),
  table('account', [
    '`id` text PRIMARY KEY',
    '`email` text NOT NULL',
    '`url` text NOT NULL',
    '`access_token` text NOT NULL',
    '`refresh_token` text NOT NULL',
    '`token_expiry` integer',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
  ]),
  table('control_account', [
    '`email` text NOT NULL',
    '`url` text NOT NULL',
    '`access_token` text NOT NULL',
    '`refresh_token` text NOT NULL',
    '`token_expiry` integer',
    '`active` integer NOT NULL',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
    'CONSTRAINT `control_account_pk` PRIMARY KEY(`email`, `url`)',
  ]),
  table('automation', [
    '`id` text PRIMARY KEY',
    '`project_id` text NOT NULL',
    '`session_id` text',
    '`directory` text NOT NULL',
    '`name` text NOT NULL',
    '`trigger` text NOT NULL',
    '`tz` text NOT NULL',
    '`action` text NOT NULL',
    '`status` text DEFAULT \'active\' NOT NULL',
    '`next_due_at` integer',
    '`expires_at` integer',
    '`run_count` integer DEFAULT 0 NOT NULL',
    '`failures` integer DEFAULT 0 NOT NULL',
    '`last_run_at` integer',
    '`last_message_id` text',
    '`last_outcome` text',
    '`last_output` text',
    '`retry_at` integer',
    '`state` text',
    '`event_position` text',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
  ]),
  table('credential', [
    '`id` text PRIMARY KEY',
    '`integration_id` text',
    '`label` text NOT NULL',
    '`value` text NOT NULL',
    '`connector_id` text',
    '`method_id` text',
    '`active` integer',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
  ]),
  table('event_sequence', [
    '`aggregate_id` text PRIMARY KEY',
    '`seq` integer NOT NULL',
    '`owner_id` text',
  ]),
  table('event', [
    '`id` text PRIMARY KEY',
    '`aggregate_id` text NOT NULL',
    '`seq` integer NOT NULL',
    '`created` integer DEFAULT 0 NOT NULL',
    '`type` text NOT NULL',
    '`data` text NOT NULL',
    'CONSTRAINT `fk_event_aggregate_id_event_sequence_aggregate_id_fk` FOREIGN KEY (`aggregate_id`) REFERENCES `event_sequence`(`aggregate_id`) ON DELETE CASCADE',
  ]),
  table('job', [
    '`notification_id` text PRIMARY KEY',
    '`id` text NOT NULL',
    '`session_id` text NOT NULL',
    '`child_session_id` text',
    '`kind` text NOT NULL',
    '`title` text',
    '`status` text NOT NULL',
    '`output` text',
    '`error` text',
    '`recovery` text NOT NULL',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
  ]),
  table('kv', [
    '`key` text PRIMARY KEY',
    '`value` text NOT NULL',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
  ]),
  table('machine', [
    '`id` text PRIMARY KEY',
    '`key` text',
    '`time_created` integer NOT NULL',
  ]),
  table('permission', [
    '`id` text PRIMARY KEY',
    '`project_id` text NOT NULL',
    '`action` text NOT NULL',
    '`resource` text NOT NULL',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
    'CONSTRAINT `fk_permission_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE CASCADE',
  ]),
  table('project_directory', [
    '`project_id` text NOT NULL',
    '`directory` text NOT NULL',
    '`type` text',
    '`strategy` text',
    '`time_created` integer NOT NULL',
    'CONSTRAINT `project_directory_pk` PRIMARY KEY(`project_id`, `directory`)',
    'CONSTRAINT `fk_project_directory_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE CASCADE',
  ]),
  table('project', [
    '`id` text PRIMARY KEY',
    '`worktree` text NOT NULL',
    '`vcs` text',
    '`name` text',
    '`icon_url` text',
    '`icon_url_override` text',
    '`icon_color` text',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
    '`time_initialized` integer',
    '`time_active` integer DEFAULT 0 NOT NULL',
    '`time_archived` integer',
    '`sandboxes` text NOT NULL',
    '`commands` text',
  ]),
  table('blob_ref', [
    '`session_id` text NOT NULL',
    '`message_id` text NOT NULL',
    '`hash` text NOT NULL',
    '`seq` integer NOT NULL',
    'CONSTRAINT `blob_ref_pk` PRIMARY KEY(`session_id`, `message_id`, `hash`)',
    'CONSTRAINT `fk_blob_ref_session_id_session_v2_id_fk` FOREIGN KEY (`session_id`) REFERENCES `session_v2`(`id`) ON DELETE CASCADE',
    'CONSTRAINT `fk_blob_ref_hash_blob_hash_fk` FOREIGN KEY (`hash`) REFERENCES `blob`(`hash`) ON DELETE CASCADE',
  ]),
  table('blob', [
    '`hash` text PRIMARY KEY',
    '`mime` text NOT NULL',
    '`bytes` integer NOT NULL',
    '`width` integer',
    '`height` integer',
    '`data` blob NOT NULL',
    '`time_created` integer NOT NULL',
  ]),
  table('instruction_blob', [
    '`hash` text PRIMARY KEY',
    '`value` text',
  ]),
  table('instruction_entry', [
    '`session_id` text NOT NULL',
    '`key` text NOT NULL',
    '`value` text',
    '`removed` integer DEFAULT false NOT NULL',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
    'CONSTRAINT `instruction_entry_pk` PRIMARY KEY(`session_id`, `key`)',
    'CONSTRAINT `fk_instruction_entry_session_id_session_v2_id_fk` FOREIGN KEY (`session_id`) REFERENCES `session_v2`(`id`) ON DELETE CASCADE',
  ]),
  table('instruction_state', [
    '`session_id` text PRIMARY KEY',
    '`epoch_start` integer NOT NULL',
    '`through_seq` integer NOT NULL',
    '`initial_values` text NOT NULL',
    '`current_values` text NOT NULL',
    'CONSTRAINT `fk_instruction_state_session_id_session_v2_id_fk` FOREIGN KEY (`session_id`) REFERENCES `session_v2`(`id`) ON DELETE CASCADE',
  ]),
  table('session_inbox', [
    '`id` text PRIMARY KEY',
    '`session_id` text NOT NULL',
    '`type` text NOT NULL',
    '`payload` text NOT NULL',
    '`delivery` text NOT NULL',
    '`enqueued_seq` integer NOT NULL',
    '`time_created` integer NOT NULL',
    'CONSTRAINT `fk_session_inbox_session_id_session_v2_id_fk` FOREIGN KEY (`session_id`) REFERENCES `session_v2`(`id`) ON DELETE CASCADE',
  ]),
  table('session_message', [
    '`id` text PRIMARY KEY',
    '`session_id` text NOT NULL',
    '`type` text NOT NULL',
    '`seq` integer NOT NULL',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
    '`data` text NOT NULL',
    'CONSTRAINT `fk_session_message_session_id_session_v2_id_fk` FOREIGN KEY (`session_id`) REFERENCES `session_v2`(`id`) ON DELETE CASCADE',
  ]),
  table('session_part', [
    '`message_id` text NOT NULL',
    '`session_id` text NOT NULL',
    '`ordinal` integer NOT NULL',
    '`type` text NOT NULL',
    '`call_id` text',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
    '`data` text NOT NULL',
    'CONSTRAINT `session_part_pk` PRIMARY KEY(`message_id`, `ordinal`)',
    'CONSTRAINT `fk_session_part_message_id_session_message_id_fk` FOREIGN KEY (`message_id`) REFERENCES `session_message`(`id`) ON DELETE CASCADE',
    'CONSTRAINT `fk_session_part_session_id_session_v2_id_fk` FOREIGN KEY (`session_id`) REFERENCES `session_v2`(`id`) ON DELETE CASCADE',
  ]),
  table('session_v2', [
    '`id` text PRIMARY KEY',
    '`project_id` text NOT NULL',
    '`workspace_id` text',
    '`parent_id` text',
    '`fork_session_id` text',
    '`fork_boundary` text',
    '`slug` text NOT NULL',
    '`directory` text NOT NULL',
    '`path` text',
    '`title` text',
    '`version` text NOT NULL',
    '`share_url` text',
    '`summary_additions` integer',
    '`summary_deletions` integer',
    '`summary_files` integer',
    '`summary_diffs` text',
    '`metadata` text',
    '`cost` real DEFAULT 0 NOT NULL',
    '`tokens_input` integer DEFAULT 0 NOT NULL',
    '`tokens_output` integer DEFAULT 0 NOT NULL',
    '`tokens_reasoning` integer DEFAULT 0 NOT NULL',
    '`tokens_cache_read` integer DEFAULT 0 NOT NULL',
    '`tokens_cache_write` integer DEFAULT 0 NOT NULL',
    '`revert` text',
    '`permission` text',
    '`agent` text',
    '`model` text',
    '`time_created` integer NOT NULL',
    '`time_updated` integer NOT NULL',
    '`time_busy` integer',
    '`time_idle` integer',
    '`time_viewed` integer',
    '`idle_outcome` text',
    '`time_compacting` integer',
    '`time_archived` integer',
    '`time_suspended` integer',
    '`resume_attempts` integer DEFAULT 0 NOT NULL',
    'CONSTRAINT `fk_session_v2_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE CASCADE',
  ]),
  table('workspace', [
    '`id` text PRIMARY KEY',
    '`provider` text NOT NULL',
    '`binding` text',
    '`created_at` integer NOT NULL',
    '`last_used_at` integer NOT NULL',
  ]),
  table('worktree', [
    '`project_id` text NOT NULL',
    '`directory` text NOT NULL',
    '`strategy` text',
    '`time_created` integer NOT NULL',
    'CONSTRAINT `worktree_pk` PRIMARY KEY(`project_id`, `directory`)',
    'CONSTRAINT `fk_worktree_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE CASCADE',
  ]),
  'CREATE INDEX `automation_project_idx` ON `automation` (`project_id`)',
  'CREATE INDEX `automation_session_idx` ON `automation` (`session_id`)',
  'CREATE INDEX `automation_active_idx` ON `automation` (`next_due_at`) WHERE "automation"."status" = \'active\'',
  'CREATE UNIQUE INDEX `event_aggregate_seq_idx` ON `event` (`aggregate_id`,`seq`)',
  'CREATE INDEX `event_aggregate_type_seq_idx` ON `event` (`aggregate_id`,`type`,`seq`)',
  'CREATE INDEX `job_session_idx` ON `job` (`session_id`)',
  'CREATE INDEX `job_child_session_idx` ON `job` (`child_session_id`)',
  'CREATE INDEX `job_id_idx` ON `job` (`id`)',
  'CREATE UNIQUE INDEX `machine_key_idx` ON `machine` (`key`)',
  'CREATE UNIQUE INDEX `permission_project_action_resource_idx` ON `permission` (`project_id`,`action`,`resource`)',
  'CREATE INDEX `blob_ref_hash_idx` ON `blob_ref` (`hash`)',
  'CREATE INDEX `blob_ref_session_seq_idx` ON `blob_ref` (`session_id`,`seq`)',
  'CREATE INDEX `session_inbox_session_delivery_seq_idx` ON `session_inbox` (`session_id`,`delivery`,`enqueued_seq`)',
  'CREATE UNIQUE INDEX `session_inbox_session_enqueued_seq_idx` ON `session_inbox` (`session_id`,`enqueued_seq`)',
  'CREATE UNIQUE INDEX `session_message_session_seq_idx` ON `session_message` (`session_id`,`seq`)',
  'CREATE INDEX `session_message_session_type_seq_idx` ON `session_message` (`session_id`,`type`,`seq`)',
  'CREATE INDEX `session_message_session_time_created_id_idx` ON `session_message` (`session_id`,`time_created`,`id`)',
  'CREATE INDEX `session_message_time_created_idx` ON `session_message` (`time_created`)',
  'CREATE INDEX `session_part_session_message_idx` ON `session_part` (`session_id`,`message_id`,`ordinal`)',
  'CREATE INDEX `session_v2_project_idx` ON `session_v2` (`project_id`)',
  'CREATE INDEX `session_v2_workspace_idx` ON `session_v2` (`workspace_id`)',
  'CREATE INDEX `session_v2_parent_idx` ON `session_v2` (`parent_id`)',
  'CREATE INDEX `session_v2_time_suspended_idx` ON `session_v2` (`time_suspended`) WHERE "session_v2"."time_suspended" is not null',
  'CREATE TABLE "migration" (id TEXT PRIMARY KEY, time_completed INTEGER NOT NULL)',
];

/* The migrations 2.4.1 has applied to a database it made, in order: with every one recorded, it runs none. */
const MIGRATIONS = [
  '20260127222353_familiar_lady_ursula',
  '20260211171708_add_project_commands',
  '20260213144116_wakeful_the_professor',
  '20260225215848_workspace',
  '20260227213759_add_session_workspace_id',
  '20260228203230_blue_harpoon',
  '20260303231226_add_workspace_fields',
  '20260309230000_move_org_to_state',
  '20260312043431_session_message_cursor',
  '20260323234822_events',
  '20260410174513_workspace-name',
  '20260413175956_chief_energizer',
  '20260423070820_add_icon_url_override',
  '20260427172553_slow_nightmare',
  '20260428004200_add_session_path',
  '20260501142318_next_venus',
  '20260504145000_add_sync_owner',
  '20260507164347_add_workspace_time',
  '20260510033149_session_usage',
  '20260511000411_data_migration_state',
  '20260511173437_session-metadata',
  '20260601010001_normalize_storage_paths',
  '20260601202201_amazing_prowler',
  '20260602002951_lowly_union_jack',
  '20260602182828_add_project_directories',
  '20260603001617_session_message_projection_indexes',
  '20260603040000_session_message_projection_order',
  '20260603141458_session_input_inbox',
  '20260603160727_jittery_ezekiel_stane',
  '20260604172448_event_sourced_session_input',
  '20260605003541_add_session_context_snapshot',
  '20260605042240_add_context_epoch_agent',
  '20260611035744_credential',
  '20260611192811_lush_chimera',
  '20260612174303_project_dir_strategy',
  '20260622142730_simplify_session_context_epoch',
  '20260622170816_reset_v2_session_state',
  '20260622202450_simplify_session_input',
  '20260804233008_loose_psylocke',
  '20260805200742_import_legacy_credentials',
  '20260808023530_workspace_domain',
  '20260811161259_execution_claim_attempts',
  '20260812181746_session_inbox',
  '20260812213948_worktree',
  '20260819222447_session_viewed_state',
  '20260823191254_nullable_workspace_binding',
  '20260910120000_clear_v1_session_permission',
  '20260923013825_project_time_active',
  '20261007190000_azure_cli_external_credential',
  '20261010180456_project_time_archived',
  '20261024002554_session_allowance',
  '20261024175301_drop_session_allowance',
  '20261025123711_blob',
  '20261025154125_drop_session_pending',
  '20261026223005_schedule',
  '20261029002625_session_part',
  '20261029073502_session_time_busy',
  '20261029165540_schedule_checks',
  '20261030054400_job',
  '20261116043204_automation',
  '20261116181958_automation_event_position',
  '20261116213417_automation_active_index',
  '20261119211416_machine',
  '20261120004954_machine-key',
];

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
/* 2.4.1's slug words (core/src/util/slug.ts). */
const ADJECTIVES = ['brave', 'calm', 'clever', 'cosmic', 'crisp', 'curious', 'eager', 'gentle', 'glowing', 'happy', 'hidden',
  'jolly', 'kind', 'lucky', 'mighty', 'misty', 'neon', 'nimble', 'playful', 'proud', 'quick', 'quiet', 'shiny', 'silent',
  'stellar', 'sunny', 'swift', 'tidy', 'witty'];
const NOUNS = ['cabin', 'cactus', 'canyon', 'circuit', 'comet', 'eagle', 'engine', 'falcon', 'forest', 'garden', 'harbor',
  'island', 'knight', 'lagoon', 'meadow', 'moon', 'mountain', 'nebula', 'orchid', 'otter', 'panda', 'pixel', 'planet',
  'river', 'rocket', 'sailor', 'squid', 'star', 'tiger', 'wizard', 'wolf'];

/* The line 2.4.1 puts before the prompt a subagent's session is started with. */
const SUBAGENT_PREAMBLE = 'You are a subagent spawned by another session.\n';
/* Tokens of a first request: 2.4.1's system prompt and tool definitions, roughly. */
const BASE_CONTEXT = 11800;
/* How many sequence numbers each item takes: 2.4.1 numbers every event of a session, and a message row keeps the
   number of the event that added it. Measured on 2.4.1 with a scripted model: a request takes 2 and each text or
   reasoning part 3 and one per streamed piece, a tool call 6, a compaction 3, a synthetic message 1; the first user
   message is number 4, and the next turn's comes 3 after the idle message. */
const SEQ = { first: 4, afterIdle: 3, request: 2, piece: 3, tool: 6, compaction: 3, synthetic: 1 };
const PIECE_CHARS = 24;
/* The model of a conversation that names none. */
const DEFAULT_MODEL = Object.freeze({ providerID: 'amazon-bedrock', modelID: 'us.anthropic.claude-sonnet-4-5-20250929-v1:0' });

function hash(text) {
  return crypto.createHash('sha256').update(text).digest();
}

/* `n` base62 characters from a hash of `seed`: the random part of a 2.4.1 id, made repeatable. */
function tail(seed, n = 14) {
  const h = hash(seed);
  let s = '';
  for (let i = 0; i < n; i++) s += BASE62[h[i % h.length] % 62];
  return s;
}

/* The six time bytes of a 2.4.1 id (schema/src/identifier.ts): time * 4096 + counter, inverted for a descending id. */
function timeHex(ms, counter, descending) {
  let v = BigInt(Math.max(0, Math.floor(ms))) * 0x1000n + BigInt(counter);
  if (descending) v = ~v;
  let s = '';
  for (let i = 0; i < 6; i++) s += Number((v >> BigInt(40 - 8 * i)) & 0xffn).toString(16).padStart(2, '0');
  return s;
}

const sessionId = (key, createdAt) => `ses_${timeHex(createdAt, 1, true)}${tail(`session:${key}`)}`;
const projectId = (folder) => crypto.createHash('sha1').update(`directory:${folder}`).digest('hex');
function slugOf(key) {
  const h = hash(`slug:${key}`);
  return `${ADJECTIVES[h[0] % ADJECTIVES.length]}-${NOUNS[h[1] % NOUNS.length]}`;
}

const num = (v, fallback) => (typeof v === 'number' && isFinite(v) ? v : fallback);
const str = (v) => (typeof v === 'string' ? v : '');
const tokensOf = (chars) => Math.ceil(chars / 4);
const money = (input, output) => Math.round((input * 3 + output * 15) / 1e6 * 1e7) / 1e7;
const pieces = (text) => Math.max(1, Math.ceil(str(text).length / PIECE_CHARS));

/* node:sqlite, loaded only when a database is written: Node 22 before 22.13 has it only behind a flag. */
function sqlite() {
  try {
    return require('node:sqlite');
  } catch (e) {
    throw new Error(`Writing the OpenCode database needs node:sqlite, which this Node (${process.version}) does not load `
      + `without a flag: run node with --experimental-sqlite (${e && e.message})`);
  }
}

/* A file's path as the edit tool reports it: relative to the folder when it is in it. */
function shown(folder, file) {
  const rel = folder && file && path.isAbsolute(file) ? path.relative(folder, file) : '';
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : file;
}

/* An edit's patch, as the edit tool's metadata carries it: the old lines replaced by the new. */
function patchOf(file, oldString, newString) {
  const before = str(oldString).split('\n');
  const after = str(newString).split('\n');
  return {
    file,
    patch: `Index: ${file}\n${'='.repeat(67)}\n--- ${file}\n+++ ${file}\n@@ -1,${before.length} +1,${after.length} @@\n`
      + `${before.map((l) => `-${l}`).join('\n')}\n${after.map((l) => `+${l}`).join('\n')}\n`,
    status: 'modified',
    additions: after.length,
    deletions: before.length,
  };
}

/* The first of `keys` that `input` has as a string: the plan names a file `file_path` (as Claude Code does), the
   brief `filePath`, 2.4.1 itself `path`. */
const field = (input, ...keys) => {
  for (const k of keys) if (typeof input[k] === 'string') return input[k];
  return '';
};

/* A tool step as 2.4.1 records the call: its name, the arguments it takes, and the metadata its result carries. */
function toolCall(step, folder) {
  const input = step.input && typeof step.input === 'object' ? step.input : {};
  const output = str(step.output);
  switch (step.tool) {
    case 'bash':
    case 'shell': {
      const args = { command: field(input, 'command') };
      if (typeof input.description === 'string') args.description = input.description;
      return { name: 'shell', input: args, metadata: { status: 'completed', truncated: false, exit: 0 } };
    }
    case 'read':
      return { name: 'read', input: { path: field(input, 'path', 'filePath', 'file_path') }, metadata: { truncated: false } };
    case 'edit': {
      const file = field(input, 'path', 'filePath', 'file_path');
      const oldString = field(input, 'oldString', 'old_string');
      const newString = field(input, 'newString', 'new_string');
      return {
        name: 'edit',
        input: { path: file, oldString, newString },
        metadata: { files: [patchOf(shown(folder, file), oldString, newString)], truncated: false },
      };
    }
    case 'grep': {
      const args = { pattern: field(input, 'pattern') };
      if (typeof input.path === 'string') args.path = input.path;
      return { name: 'grep', input: args, metadata: { matches: (output.match(/^\s*Line \d+:/gm) || []).length, truncated: false } };
    }
    default:
      return { name: String(step.tool || 'tool'), input, metadata: { truncated: false } };
  }
}

/* What the subagent tool answers when it has started the child, and the message its report comes back in (2.4.1). */
const launched = (child) => `The subagent is working in the background (sessionID: ${child}). You will receive a <background-result kind="subagent"> message when it goes idle, and again after each later round of work.\n`
  + 'DO NOT sleep, poll, proactively check on its progress, or duplicate this subagent\'s work.\n'
  + 'Work on non-overlapping tasks, or briefly tell the user what you launched and end your response.\n'
  + 'To send it follow-ups or change its instructions while it runs, call subagent again with this sessionID.';
const escapeAttr = (s) => str(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const reported = (child, description, report) => `<background-result kind="subagent" sessionID="${child}" state="completed" description="${escapeAttr(description)}">\n${str(report)}\n</background-result>`;

/*
 * The steps of a turn as 2.4.1 runs them: model requests, each of thinking and text and then the tools they called, and
 * between them the messages the user typed while the turn ran (`interject`), which 2.4.1 takes in as the turn goes on. A
 * subagent's launch ends its request. A Stop hook's words (`hook`) and a background session (`background`) are other
 * agents' and have no place here.
 */
function requests(steps) {
  const out = [];
  let cur = null;
  for (const s of Array.isArray(steps) ? steps : []) {
    if (!s || typeof s !== 'object') continue;
    if (s.type === 'interject') { out.push({ interject: s }); cur = null; continue; }
    if (!['thinking', 'text', 'tool', 'agent'].includes(s.type)) continue;
    const acting = s.type === 'tool' || s.type === 'agent';
    if (!cur || (!acting && cur.acted) || cur.launched) { cur = { steps: [], acted: false, launched: false }; out.push(cur); }
    cur.steps.push(s);
    if (acting) cur.acted = true;
    if (s.type === 'agent') cur.launched = true;
  }
  return out;
}

/* The turns of `conv`: its own (`turns`), or, as the corpus plan keeps them until a writer asks, made from its times
   with opts.turnsOf(conv) or plan.js turnsOf(conv, opts.seed). */
function turnsOf(conv, opts) {
  if (Array.isArray(conv.turns)) return conv.turns;
  if (conv.shape === 'empty' || !Array.isArray(conv.times) || !conv.times.length) return [];
  if (typeof opts.turnsOf === 'function') return opts.turnsOf(conv);
  if (opts.seed === undefined) throw new Error(`OpenCode conversation ${conv.key} has no turns: pass opts.seed (or opts.turnsOf) to make them as the plan does`);
  return require('./plan').turnsOf(conv, opts.seed);
}

/*
 * The rows of conversation `conv` with session id `sid`: { session, messages: [{ id, type, seq, created, updated, data,
 * parts: [{ type, callId, created, updated, data }] }], seq }. `idOf(key)` gives another conversation's session id.
 */
function build(conv, turns, sid, idOf, now) {
  const key = String(conv.key);
  const folder = str(conv.folder);
  const child = conv.kind === 'subagent';
  const modelRef = { id: str(conv.model && conv.model.modelID) || DEFAULT_MODEL.modelID, providerID: str(conv.model && conv.model.providerID) || DEFAULT_MODEL.providerID };
  const bedrock = modelRef.providerID === 'amazon-bedrock';
  const finishRaw = (tools) => (bedrock ? (tools ? 'tool_use' : 'end_turn') : (tools ? 'tool_calls' : 'stop'));
  const agent = child ? 'general' : 'build';
  const messages = [];
  const counters = new Map();
  const msgId = (t) => {
    const c = (counters.get(t) || 0) + 1;
    counters.set(t, c);
    return `msg_${timeHex(t, c, false)}${tail(`message:${key}:${messages.length}`)}`;
  };
  const totals = { cost: 0, input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 };
  let context = BASE_CONTEXT;
  let next = SEQ.first;
  let lastBusy = 0;
  let lastIdle = 0;
  const add = (type, created, updated, data, parts, cost) => {
    const m = { id: msgId(created), type, seq: next, created, updated: Math.max(updated, created), data, parts: parts || [] };
    messages.push(m);
    next += cost;
    return m;
  };
  const userData = (at, text) => (child ? { time: { created: at }, text } : { time: { created: at }, text, files: [] });
  turns.forEach((turn, ti) => {
    const at = num(turn.at, num(conv.createdAt, now));
    const endAt = Math.max(at, num(turn.endAt, at));
    lastBusy = at;
    let text = str(turn.user);
    if (child && ti === 0 && !text.startsWith(SUBAGENT_PREAMBLE)) text = SUBAGENT_PREAMBLE + text;
    const user = add('user', at, at, userData(at, text), null, 1);
    context += tokensOf(text.length);
    let clock = at;
    const c = turn.compaction;
    if (c && typeof c === 'object') {
      /* 2.4.1 compacts once the prompt is in, a moment after it. */
      const cAt = Math.max(at + 10, num(c.at, at));
      const summary = str(c.summary);
      const tokens = { input: num(c.preTokens, context), output: tokensOf(summary.length), reasoning: 0, cache: { read: 0, write: 0 } };
      const cost = money(tokens.input, tokens.output);
      add('compaction', cAt, cAt + 1, {
        metadata: { keepID: user.id }, time: { created: cAt }, status: 'completed', reason: c.auto === false || c.trigger === 'manual' ? 'manual' : 'auto',
        model: modelRef, summary, cost, tokens,
      }, null, SEQ.compaction);
      totals.cost += cost; totals.input += tokens.input; totals.output += tokens.output;
      context = BASE_CONTEXT + tokensOf(summary.length) + tokensOf(text.length);
      clock = cAt + 1;
    }
    /* Subagents' reports not delivered yet: each comes in before the first request that starts after it, or at the end
       of the turn. */
    const pending = [];
    const deliver = (upTo) => {
      pending.sort((a, b) => a.at - b.at);
      while (pending.length && pending[0].at <= upTo) {
        const l = pending.shift();
        const sAt = Math.max(clock, l.at);
        add('synthetic', sAt, sAt, {
          metadata: { source: 'subagent', childID: l.childId, agent: 'General', state: 'completed' },
          time: { created: sAt }, text: reported(l.childId, l.description, l.report), description: l.description,
        }, null, SEQ.synthetic);
        context += tokensOf(l.report.length);
        clock = sAt;
      }
    };
    const groups = requests(turn.steps);
    if (!groups.some((g) => g.steps)) groups.push({ steps: [] });
    const lastRequest = groups.reduce((n, g, i) => (g.steps ? i : n), -1);
    groups.forEach((g, gi) => {
      if (g.interject) {
        const iAt = Math.max(clock + 1, num(g.interject.at, clock + 1));
        deliver(iAt);
        const t = str(g.interject.text);
        add('user', iAt, iAt, userData(iAt, t), null, 1);
        context += tokensOf(t.length);
        clock = iAt;
        return;
      }
      const lastGroup = gi === lastRequest;
      const first = g.steps.length ? num(g.steps[0].at, clock + 1) : clock + 1;
      deliver(first);
      const created = Math.min(Math.max(clock + 1, first - 20), Math.max(first, clock + 1));
      const parts = [];
      let chars = 0;
      let reasoningChars = 0;
      let cost = SEQ.request;
      let streamed = first;
      let completed = first;
      g.steps.forEach((s, si) => {
        const sAt = num(s.at, completed);
        const after = si + 1 < g.steps.length ? num(g.steps[si + 1].at, sAt) : null;
        if (s.type === 'thinking' || s.type === 'text') {
          const t = str(s.text);
          const end = Math.max(sAt, after !== null ? after : (lastGroup ? endAt : sAt + 1));
          if (s.type === 'thinking') {
            parts.push({ type: 'reasoning', callId: null, created: sAt, updated: end, data: { type: 'reasoning', text: t, time: { created: sAt, completed: end } } });
            reasoningChars += t.length;
          } else {
            parts.push({ type: 'text', callId: null, created: sAt, updated: end, data: { type: 'text', text: t } });
          }
          chars += t.length;
          cost += SEQ.piece + pieces(t);
          streamed = Math.max(streamed, end);
          completed = Math.max(completed, end);
        } else {
          const callId = `tooluse_${tail(`call:${key}:${ti}:${gi}:${si}`, 22)}`;
          const sEnd = Math.max(sAt, num(s.endAt, sAt));
          let call;
          let content;
          let done = sEnd;
          if (s.type === 'agent') {
            const childId = idOf(s.childKey);
            call = { name: 'subagent', input: { agent: 'general', description: str(s.description), prompt: str(s.prompt) }, metadata: { sessionID: childId, status: 'running', truncated: false } };
            content = launched(childId);
            done = Math.min(sEnd, sAt + 40);
            pending.push({ childId, description: str(s.description), report: str(s.report), at: sEnd });
          } else {
            call = toolCall(s, folder);
            content = str(s.output);
          }
          const ran = Math.min(done, sAt + 4);
          parts.push({
            type: 'tool', callId, created: sAt, updated: done,
            data: { type: 'tool', id: callId, name: call.name, executed: false, state: { status: 'completed', input: call.input, content: [{ type: 'text', text: content }], metadata: call.metadata }, time: { created: sAt, ran, completed: done } },
          });
          chars += JSON.stringify(call.input).length;
          context += tokensOf(content.length);
          cost += SEQ.tool;
          streamed = Math.max(streamed, sAt);
          completed = Math.max(completed, done);
        }
      });
      if (lastGroup && !g.acted) completed = Math.max(completed, endAt);
      const tools = !!g.acted;
      const tokens = { input: context, output: tokensOf(chars) + 8, reasoning: tokensOf(reasoningChars), cache: { read: 0, write: 0 } };
      const price = money(tokens.input, tokens.output);
      add('assistant', created, completed, {
        time: { created, firstToken: Math.max(created, first), streamed: Math.max(created, Math.min(streamed, completed)), completed },
        agent, model: modelRef, content: [], finish: tools ? 'tool-calls' : 'stop', rawFinish: finishRaw(tools), cost: price, tokens,
      }, parts, cost);
      totals.cost += price; totals.input += tokens.input; totals.output += tokens.output; totals.reasoning += tokens.reasoning;
      context += tokensOf(chars);
      clock = completed;
    });
    deliver(Infinity);
    const idleAt = Math.max(clock, endAt);
    add('idle', idleAt, idleAt, { time: { created: idleAt }, outcome: 'succeeded' }, null, SEQ.afterIdle);
    lastIdle = idleAt;
  });
  totals.cost = Math.round(totals.cost * 1e7) / 1e7;
  const createdAt = num(conv.createdAt, turns.length ? lastBusy : now);
  const archivedAt = num(conv.archivedAt, 0) > 0 ? conv.archivedAt : 0;
  const updatedAt = Math.max(num(conv.updatedAt, lastIdle || createdAt), archivedAt);
  const viewedAt = num(conv.viewedAt, 0) > 0 ? conv.viewedAt : null;
  const last = messages.length ? messages[messages.length - 1].seq : 0;
  return {
    session: {
      id: sid,
      project_id: projectId(folder),
      parent_id: child && conv.parent ? idOf(conv.parent) : null,
      slug: slugOf(key),
      directory: folder,
      title: str(conv.title) || null,
      cost: totals.cost,
      tokens: totals,
      agent: child ? 'general' : null,
      model: JSON.stringify(modelRef),
      time_created: createdAt,
      time_updated: updatedAt,
      time_busy: turns.length ? lastBusy : null,
      time_idle: turns.length ? lastIdle : null,
      time_viewed: viewedAt,
      idle_outcome: turns.length ? 'succeeded' : null,
      time_archived: archivedAt || null,
    },
    messages,
    /* An archive is an event of its own, after the last message. */
    seq: last + (archivedAt && last ? 1 : 0),
  };
}

/*
 * Writes `convs` into <dataDir>/opencode/opencode.db, replacing any database there, one conversation at a time.
 * opts.now (epoch ms) dates what belongs to no conversation: the migrations. A conversation's turns are its own `turns`,
 * or made from the plan (opts.seed, or opts.turnsOf(conv)); one may carry `viewedAt` (epoch ms), when a viewer last
 * showed a finished turn of it, and `model` { providerID, modelID } (DEFAULT_MODEL without). Returns { db, sessions,
 * messages, parts, ids: Map(conv.key -> session id) }.
 */
function writeOpenCode(dataDir, convs, opts = {}) {
  const { DatabaseSync } = sqlite();
  const now = num(opts.now, 0);
  const list = (Array.isArray(convs) ? convs : []).filter((c) => c && typeof c === 'object' && c.key !== undefined);
  const ids = new Map();
  for (const c of list) ids.set(String(c.key), sessionId(String(c.key), num(c.createdAt, now)));
  const idOf = (k) => ids.get(String(k)) || sessionId(String(k), now);

  const dir = path.join(dataDir, 'opencode');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'opencode.db');
  for (const f of [file, `${file}-wal`, `${file}-shm`, `${file}-journal`]) fs.rmSync(f, { force: true });

  const db = new DatabaseSync(file);
  let messages = 0;
  let parts = 0;
  try {
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('BEGIN');
    /* The projects go in last, once their sessions' times are known; their keys are checked at the commit. */
    db.exec('PRAGMA defer_foreign_keys = ON');
    for (const sql of SCHEMA) db.exec(sql);
    const migration = db.prepare('INSERT INTO "migration" (id, time_completed) VALUES (?, ?)');
    for (const id of MIGRATIONS) migration.run(id, now);
    const session = db.prepare(`INSERT INTO session_v2 (id, project_id, workspace_id, parent_id, fork_session_id, fork_boundary, slug, directory, path, title, version,
      share_url, summary_additions, summary_deletions, summary_files, summary_diffs, metadata, cost, tokens_input, tokens_output, tokens_reasoning,
      tokens_cache_read, tokens_cache_write, revert, permission, agent, model, time_created, time_updated, time_busy, time_idle, time_viewed,
      idle_outcome, time_compacting, time_archived, time_suspended, resume_attempts)
      VALUES (?, ?, NULL, ?, NULL, NULL, ?, ?, '', ?, ?, NULL, NULL, NULL, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, 0)`);
    const sequence = db.prepare('INSERT INTO event_sequence (aggregate_id, seq, owner_id) VALUES (?, ?, NULL)');
    const message = db.prepare('INSERT INTO session_message (id, session_id, type, seq, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const part = db.prepare('INSERT INTO session_part (message_id, session_id, ordinal, type, call_id, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    const projects = new Map();
    for (const c of list) {
      const b = build(c, turnsOf(c, opts), ids.get(String(c.key)), idOf, now);
      const s = b.session;
      const t = s.tokens;
      session.run(s.id, s.project_id, s.parent_id, s.slug, s.directory, s.title, VERSION, s.cost, t.input, t.output, t.reasoning, t.cacheRead, t.cacheWrite,
        s.agent, s.model, s.time_created, s.time_updated, s.time_busy, s.time_idle, s.time_viewed, s.idle_outcome, s.time_archived);
      sequence.run(s.id, b.seq);
      for (const m of b.messages) {
        message.run(m.id, s.id, m.type, m.seq, m.created, m.updated, JSON.stringify(m.data));
        messages += 1;
        m.parts.forEach((p, i) => {
          part.run(m.id, s.id, i, p.type, p.callId, p.created, p.updated, JSON.stringify(p.data));
          parts += 1;
        });
      }
      const p = projects.get(s.directory);
      if (!p) projects.set(s.directory, { id: s.project_id, created: s.time_created, active: s.time_updated });
      else { p.created = Math.min(p.created, s.time_created); p.active = Math.max(p.active, s.time_updated); }
    }
    const project = db.prepare('INSERT INTO project (id, worktree, vcs, name, icon_url, icon_url_override, icon_color, time_created, time_updated, time_initialized, time_active, time_archived, sandboxes, commands) VALUES (?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?, NULL, ?, NULL, ?, NULL)');
    for (const [folder, p] of projects) project.run(p.id, folder, p.created, p.created, p.active, '[]');
    db.exec('COMMIT');
    /* As 2.4.1 leaves its database: in write-ahead mode, with everything checkpointed into the file on close. */
    db.exec('PRAGMA journal_mode = WAL');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (_) { /* not in a transaction */ }
    db.close();
    /* No half-written database is left for a window to read. */
    for (const f of [file, `${file}-wal`, `${file}-shm`, `${file}-journal`]) fs.rmSync(f, { force: true });
    throw e;
  }
  db.close();
  return { db: file, sessions: list.length, messages, parts, ids };
}

module.exports = { writeOpenCode, VERSION };
