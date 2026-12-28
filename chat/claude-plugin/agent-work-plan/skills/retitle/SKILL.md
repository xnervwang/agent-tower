---
name: retitle
description: Load when the user asks to rename this conversation or its title no longer describes the work.
version: 1.0.0
tags: [conversation, title, agent-tower]
---
<!-- Source: agent-tower shared/plugin/skills/retitle/SKILL.md; sync-shared.js copies it, so edit it there. -->

# Rename this conversation

The title appears in the editor tab and in the Agent Tower conversation list. You can rename only the conversation you are in.

## When to rename

If a supervisor manages this conversation (its messages to you begin "Sent by the supervisor"), the supervisor looks after its title. Rename it yourself only if the user asks in this turn.

Otherwise, rename only for one of these reasons:

- The user asks for a rename in this turn.
- The title is still generic or a placeholder, such as "New conversation" or the first words of the first message, and you can now name the work.
- The discussion has clearly turned to different work.

## When not to rename

Do not rename more than once for the same reason. The agent or its extension may set or regenerate the title. That alone is no reason to change it back.

If the user set the title by hand or asked for it, the VS Code window that hosts this conversation refuses to change it unless the user asks again. If a new title would help, record it as a suggestion first (see How to rename). Then suggest it once in your reply and say why. If the user agrees, rename and mark it as asked for.

Without a request from the user, you can change a title that this conversation or its supervisor set at most once in 24 hours. If the window refuses for this reason, its reply gives the earliest time you can rename again.

## What makes a good title

Sum up the work as a whole. Write in the conversation's language and use words the user would look for in a list. Leave out session IDs. Include a file path only if the file is the subject.

Keep the width at or below 32. A CJK or full-width character, or an emoji, counts as 2, and any other character as 1. That allows about 32 English letters or 16 Chinese characters. The window refuses a wider title without cutting it.

Leave out dates, percentages, progress words such as "done" or "WIP" in any language, progress counts such as (3/5), and check marks. They go stale. If the user did not ask for the rename, a date, a percentage, "WIP" anywhere or a check mark gets a "Not renamed" answer. So does a progress count in brackets, such as (3/5), or a count such as "step 3 of 5". Other progress words, such as "done", "finished" or "in progress", cause a refusal only in brackets or when a colon, dash or bar sets them off at the start or end of the title. "Show done rows" passes this check. Leave out marks such as an envelope or a crown. The extensions strip them from requested titles.

## How to rename

Run `hooks/retitle.js` from the plugin folder two levels above the base directory this skill was loaded from. Start it
as the row command in the injected block starts Node, with everything in front of the path of `plan-row.js` there in
place of `node` below. Put the title in a here-document in the command itself.
The window checks the request against this command in the conversation's transcript and refuses a title redirected from
a file.

```bash
node <plugin folder>/hooks/retitle.js <<'EOF'
New title
EOF
```

Add `--asked` when the user asked for this rename in this turn. To record a suggestion without renaming, add
`--suggest`. Put the title on the first line of the here-document and the reason on the following lines.

```bash
node <plugin folder>/hooks/retitle.js --suggest <<'EOF'
New title
Why the title should change
EOF
```

When using Claude Code's PowerShell tool, put the title in a single-quoted here-string and pipe it to `retitle.js`;
PowerShell has no here-documents. Open the here-string with `@'` and start the closing `'@` in column 1. Keep the first
line to set `$OutputEncoding` to UTF-8 because Windows PowerShell 5.1 pipes text to programs as ASCII by default and
loses non-ASCII characters in the title. Place `--asked` or `--suggest` after the script path. With `--suggest`, put the
reason on the lines after the title inside the here-string. In PowerShell, when those words start with `$env:ELECTRON_RUN_AS_NODE='1';`, put that statement first, on a line of its own.

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new($false)
@'
New title
'@ | node "<plugin folder>\hooks\retitle.js"
```

If the user asked for this rename in this turn, mark it that way. The window honors that mark only if the user typed their latest message in this conversation no more than 30 minutes before the request. A message a supervisor sent for the user does not count. For a rename that meets these conditions, only the width limit applies.

The VS Code window hosting this conversation checks that the request came from this conversation and renames it. It usually answers within about 15 seconds, and within about 25 at most.

## What the answer means

"Renamed" gives the title as set, with extra spaces and marks removed. If the user asked for the rename, tell them the new title in one short sentence. Otherwise, say nothing about it.

If the answer is "Not renamed: … is kept as a suggestion", suggest the title as When not to rename says, and do not retry.

Any other "Not renamed" answer gives the reason. If the answer says the title is empty, supply a title and try once more. If it says the title is too wide, shorten it to the stated limit and try once more. If it quotes a date, percentage, progress word, count or mark, name the work without it and try once more. If the reason is that the user named this conversation, record the new title as a suggestion instead. If the reason is that this conversation or its supervisor renamed it in the last day, leave the title as it is. For any other refusal, tell the user the reason and stop.

If no window took the request, the conversation was not renamed. If a window took the request but did not answer in time, the result is unclear. In either case, do not retry. Report the result if the user asked for the rename.
