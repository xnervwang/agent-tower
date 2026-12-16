# Skill search

When you have many skills installed, the list of skills the agent sends to the model may leave out a skill or cut its description short. Skill search lets the model search by keyword and load a skill that fits your task.

## How the model finds a skill

Agent Tower installs a [work plan](work-plan.md) plugin in Claude Code, Codex and OpenCode. The plugin includes the `skill-search` skill, which tells the model when to search, how to pick keywords and how to read the results.

When skill search is on, the model gets a note with the full search command. The command includes the path to the Python interpreter that runs the work plan plugin, the path to the plugin's search script and the conversation's session ID. The model runs the command with its shell tool when it starts a new task or before it uses a procedure it does not know well. The command searches the skill list Agent Tower keeps for your conversation. In a Claude Code conversation, Agent Tower includes each skill Claude Code sent to the model and gets its full description from its `SKILL.md`. The Codex list includes every skill Codex has, even those it leaves out of the list it sends to the model. Agent Tower writes the list for either agent only while the work plan is on (see [Token costs](token-costs.md#choose-a-token-mode)). In an OpenCode conversation, the command searches every skill OpenCode lists. For each agent, the command ranks those skills against a few keywords the model chooses and returns up to five of the best matches. Each result gives the name the model uses to load the skill, its description and the path to the `SKILL.md` file that holds its instructions.

Each plugin ships [skillfind](https://github.com/xnervwang/skillfind) to rank the matches: version `0.1.0` with a later fix for read-only sandboxes (commit `2ded2f5`). skillfind checks each skill's name, description, headings and remaining text. A Chinese keyword can match anywhere in the text. Other keywords match whole words.

## The default setting, `auto`

With `agentTower.skillSearch` at its default, `auto`, skill search turns on only when the agent's list for your conversation leaves out skills or cuts descriptions short.

| Conversation | Behavior with `auto` |
| --- | --- |
| Claude Code in Agent Tower's [chat pages](chat.md) | On in a conversation whose list, as Claude Code sent it to the model, gives a skill only its name or cuts a description short. A skill set to `name-only` in Claude Code's `skillOverrides` does not count. |
| Codex in Agent Tower's [chat pages](chat.md) | With Codex's default settings, the list gives the model only each skill's name and path, so skill search is on. Agent Tower writes a conversation's skill list when it opens, judged from Codex's config before its first turn, so the model gets the note with the first message, and looks at the list again about once a minute. |
| OpenCode in Agent Tower's [chat pages](chat.md) | OpenCode lists every skill with its full description, so `auto` leaves search off. Set `agentTower.skillSearch` to `on` to use it. On OpenCode 1 the work plan plugin does nothing, so there is no skill search. |

## What skill search adds to your conversation

If search is on when you start a conversation, the model gets the command note with your first message. If you turn search on later, or `auto` turns it on because the agent's list starts leaving skills out or cutting descriptions short, the note comes with your next message. Switching search off leaves the note in place. If you switch it back on before the next context compaction, the model already has the note and gets no duplicate. Each compaction replaces the conversation with a summary that omits the note, so the model gets it again afterward if search is on.

| What the model sees | When it appears | Approximate size |
| --- | --- | --- |
| Command note | With the first message that finds search on, and after each compaction | About 270 characters plus the command, about 420 characters in total; on Windows, 58 more for a sentence on PowerShell |
| `skill-search` name and one-line description in the agent's skill list | In Claude Code and Codex, every conversation that loads the work plan plugin, because the skill comes with the plugin; Codex lists the description only when its `omit_skill_descriptions` feature is off, and by default it is on. In OpenCode, only while search is on. | About 235 characters for the description |
| Search results | Each time the model runs a search | 1,000 to 2,000 characters for five matches |
| Full `skill-search` text | Only when the model loads the `skill-search` skill itself | About 2,600 characters, not counting the header with the skill's name and description |

## Where search data is stored

skillfind caches the skill files it has read and keeps a log of the last 1,000 searches. Each log entry contains the time, the keywords and the names and scores of the top results. To turn off search logging, set `SKILLFIND_NO_LOG=1` in the agent's environment.

| System | Cache and log directory |
| --- | --- |
| Linux | `$XDG_CACHE_HOME/skillfind` if `XDG_CACHE_HOME` is set; otherwise `~/.cache/skillfind` |
| macOS | `~/Library/Caches/skillfind` |
| Windows | `%LOCALAPPDATA%\skillfind` |

When that directory can't be written, skillfind uses a private folder in the system's temporary directory. When neither can be written, as in a read-only sandbox, it searches without a cache and keeps no log.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.skillSearch` | `auto` | `auto` turns search on when the agent's list omits skills or cuts descriptions short. `on` gives the model the search command in every conversation; it finds skills where Agent Tower keeps a skill list for the conversation, which in Claude Code and Codex needs the work plan on. On OpenCode 1 the plugin does nothing. `off` disables it in every conversation. |

Claude Code, Codex and OpenCode conversations all use this user setting. You cannot set it for a single workspace.

If you set `agentTower.tokenMode` to `interface` (**Interface features**), skill search is off regardless of `agentTower.skillSearch`. In every other token mode, `agentTower.skillSearch` controls skill search. The other per-feature settings apply only in **Custom**. See [Token costs](token-costs.md#custom-each-features-own-setting).

## Limits

Search covers only the skills Agent Tower lists for your conversation. OpenCode does not filter that list by the conversation's permissions. A result can name a skill that OpenCode refuses to load in your conversation.

Skill search requires Python 3, as does the work plan.

## See also

- [Token costs](token-costs.md)
- [Settings and commands](settings.md)
