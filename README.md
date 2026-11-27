# ⚔ Teacher — an RPG study companion for Claude

Turn a study session into a game. Teacher is opt-in per chat: type `/teacher` in any chat to switch it on there. Other chats stay untouched.

- **Level & XP HUD**: Novice → Apprentice → Scholar → Adept → Expert → Master → Sage, with an animated XP bar.
- **Skill tree**: 9 skills across 5 tiers. Locked skills unlock as you level up.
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
