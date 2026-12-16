# Skill search

Skill search lets the model search your skills by keyword and load one that fits your task. This helps when you have many skills installed and the list your agent gives the model leaves out a skill or cuts its description short.

## How the model finds a skill

In Claude Code and Codex, the work plan plugin that Agent Tower sets up for you always includes the `skill-search` skill. In OpenCode, Agent Tower adds `skill-search` to OpenCode's skills only while `agentTower.skillSearch` is `on`. The skill tells the model when to search, how to choose keywords, and how to read the results.

While search is on, the model gets a note with the full search command. The command names the Python executable that runs the work plan plugin, the plugin's search script, and your conversation's session ID. The note tells the model to run the command for a new task or before a procedure it doesn't know well, then load the skill that fits.

### Which skills it searches

The command searches the skill list Agent Tower keeps for your conversation. In Claude Code, the list includes the skills Claude Code listed to the model that have a `SKILL.md`, with the full description from each file. Claude Code's built-in skills and old-style commands in `.claude/commands/` have no `SKILL.md`, so search doesn't find them.

In Codex, the list includes every skill that's on for your conversation's folder and has a `SKILL.md` on disk. This includes skills that Codex leaves out of its own list for the model or whose descriptions it cuts short. Skills you turn off with `agentTower.chat.codex.disabledSkills` don't appear in search.

In OpenCode, the list includes every skill OpenCode lists that has a `SKILL.md` on disk. For Claude Code and Codex conversations, Agent Tower writes the list only while the work plan is on. See [Token costs](token-costs.md#choose-a-token-mode).

### What a search returns

The command ranks the skills against the model's keywords and returns up to five of the best matches. The results start with `Best matches for <keywords> among the <N> skills this conversation can use:`. Each match gives the name the model uses to load the skill, up to 300 characters of its description, and the path to its `SKILL.md`.

A search with no matches returns `No skill matched <keywords> among the <N> skills this conversation can use. Carry on without one, or search once more with other words.`

A conversation with no skill list returns `This conversation has no skill list yet (<file>), so there is nothing to search. Carry on without one.`

### How matches are ranked

Each plugin ships [skillfind](https://github.com/xnervwang/skillfind) version `0.1.0` with a later fix for read-only sandboxes (commit `2ded2f5`). To rank matches, `skillfind` gives the most weight to a skill's name, then its description, then its headings, then the rest of its text.

A keyword containing a Chinese, Japanese, or Korean character matches anywhere in the text and ignores spaces. Other keywords match whole words of Latin letters and digits.

## The default setting, `auto`

You can leave `agentTower.skillSearch` at its default, `auto`. Search turns on only when the list the agent gives the model leaves out skills or cuts descriptions short. Until Agent Tower has a skill list for your conversation, search stays off.

In Claude Code, Agent Tower reads the list Claude Code gave the model from your conversation's transcript on each of your messages and at the end of each turn.

| Conversation | Behavior with `auto` |
| --- | --- |
| Claude Code in Agent Tower's [chat pages](chat.md) | On in a conversation whose list, as Claude Code sent it to the model, gives a skill only its name or cuts a description short. A skill set to `name-only` in Claude Code's `skillOverrides` does not count. |
| Codex in Agent Tower's [chat pages](chat.md) | With Codex's default settings, the list gives the model only each skill's name and path, so skill search is on. Agent Tower writes a conversation's skill list when it opens, judged from Codex's config before its first turn, so the model gets the note with the first message, and looks at the list again about once a minute. |
| OpenCode in Agent Tower's [chat pages](chat.md) | OpenCode lists every skill with its full description, so `auto` leaves search off. Set `agentTower.skillSearch` to `on` to use it. On OpenCode 1 the work plan plugin does nothing, so there is no skill search. |

For Codex's own skill list settings, see [Chat pages](chat.md#settings).

## What skill search adds to your conversation

When search is on at the start of your conversation, the model gets the note with your first message. The note comes with your next message if you turn search on later or if `auto` turns it on because the list starts leaving out skills or cutting descriptions short.

Turning search off leaves the note in the conversation's context. You can turn search back on before the next compaction without the model getting the note twice. Each compaction replaces the conversation with a summary that leaves out the note, so the model gets it again afterward if search is on.

| What the model sees | When it appears | Approximate size |
| --- | --- | --- |
| Command note | With the first message that finds search on, and after each compaction | About 270 characters plus the command, about 420 characters in total; on Windows, 58 more for a sentence on PowerShell |
| `skill-search` name and one-line description in the agent's skill list | In Claude Code and Codex, every conversation that loads the work plan plugin, because the skill comes with the plugin; Codex lists the description only when its `omit_skill_descriptions` feature is off, and by default it is on. In OpenCode, only while `agentTower.skillSearch` is `on`. | About 235 characters for the description |
| Search results | Each time the model runs a search | 1,000 to 2,000 characters for five matches |
| Full `skill-search` text | Only when the model loads the `skill-search` skill itself | About 2,500 to 2,600 characters, not counting the header with the skill's name and description |

## Where search data is stored

`skillfind` caches the skill files it reads and keeps a log of the last 1,000 searches. Each entry records the time, the keywords, and the names and scores of the results. To stop logging searches, set `SKILLFIND_NO_LOG=1` in the agent's environment.

When `skillfind` can't write to the cache folder, it uses a private folder in the system's temporary folder. If it can't write to either location, as in a read-only sandbox, it searches without a cache and keeps no log.

| System | Cache and log directory |
| --- | --- |
| Linux | `$XDG_CACHE_HOME/skillfind` if `XDG_CACHE_HOME` is set; otherwise `~/.cache/skillfind` |
| macOS | `~/Library/Caches/skillfind` |
| Windows | `%LOCALAPPDATA%\skillfind` |

## Settings

You set `agentTower.skillSearch` once for your Claude Code, Codex, and OpenCode conversations. It's a user setting, so you can't set it for a single workspace.

Setting `agentTower.tokenMode` to `interface` (**Interface features**) turns skill search off regardless of `agentTower.skillSearch`. In every other token mode, `agentTower.skillSearch` controls search. The other per-feature settings apply only in **Custom**; see [Token costs](token-costs.md#custom-each-features-own-setting).

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.skillSearch` | `auto` | `auto` turns search on when the agent's list omits skills or cuts descriptions short. `on` gives the model the search command in every conversation; it finds skills where Agent Tower keeps a skill list for the conversation, which in Claude Code and Codex needs the work plan on. On OpenCode 1 the plugin does nothing. `off` disables it in every conversation. |

## Limits

Your model can search only the skills in the list Agent Tower keeps for your conversation. OpenCode doesn't filter its list by the conversation's permissions, so a result can name a skill OpenCode refuses to load in that conversation.

You need Python 3 for skill search, just as you do for the work plan. On OpenCode 1, the work plan plugin does nothing, so skill search isn't available.

## See also

- [Token costs](token-costs.md)
- [Settings and commands](settings.md)