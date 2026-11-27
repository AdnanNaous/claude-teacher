# ⚔ Teacher — an RPG study companion for Claude

Turn a study session into a game. Teacher is opt-in per chat: type `/teacher` in any chat to switch it on there. Other chats stay untouched.

- **Pixel-art HUD**: a hand-built 5x7 pixel font, level badge and a segmented XP bar. Ranks: Novice → Apprentice → Scholar → Adept → Expert → Master → Sage.
- **Next move**: one button that suggests the most useful next step (a new skill, a focus round, or the best XP).
- **Skill tree**: 9 pixel-sprite skills across 5 tiers, joined by branches with flowing gold light once unlocked; padlocks show the level each one needs.
  - Tier 1: ◆ Explain · ◐ Study with me
  - Tier 2: ⟲ Q/A Recall · ∑ Worked Problems
  - Tier 3: ◉ Exam Mode · ∴ Derive / Prove
  - Tier 4: ≠ Misconceptions · ▤ Exam Brief
  - Tier 5: ♛ Boss Fight (a 10-question mock final)
- **Quests**: session goals with progress bars.
- **Achievements**: 8 to unlock, from First Steps to Boss Slayer.
- **Pomodoro**: 25 / 5 focus timer, +40 XP for each focus round. `/pomodoro` starts or pauses it.

Every skill sends a university-level request: precise, dense, no filler. Type a topic in the message box first, or leave it empty to keep studying the current subject. Progress is kept per chat.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install teacher --marketplace AdnanNaous/claude-teacher
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin install teacher --marketplace AdnanNaous/claude-teacher
```

## Use

In any chat, type `/teacher`. The panel opens and a ⚔ level row appears above the message box, in that chat only.
