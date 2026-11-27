# ⚔ Teacher — an RPG study companion for Claude

Turn studying into a game, and get through a final exam even when you start late. Teacher is opt-in per chat: type `/teacher` in any chat to switch it on there. Other chats stay untouched.

## 🚨 Exam Rescue (always unlocked)

For when the exam is close:

- **Rescue plan**: asks for the exam date, hours left, format, syllabus and your confidence per topic, then ranks topics by exam weight × weakness, cuts low-yield material, and builds an hour-by-hour plan in 25/5 focus blocks, without an all-nighter.
- **Past paper drill**: paste old exam questions; it finds recurring question types and marks, gives the recognition cue and method for each, then drills you, timed by marks.
- **High-yield sheet**: the 20% of the material that earns most of the marks, followed by an instant 5-question quiz.
- **Best sources**: the 3–5 best real resources for the topic (textbook chapter, lecture, problem set), in priority order. It is told never to invent titles or links.
- **Night before**: a 60-minute retrieval-only review, an evening checklist with a sleep cut-off, an exam-day strategy and a 10-question rapid-fire recall.

## Skill tree, levels and quests

- **Pixel-art HUD**: hand-built 5x7 pixel font, level badge and segmented XP bar. Ranks: Novice → Apprentice → Scholar → Adept → Expert → Master → Sage.
- **Next move**: one button that suggests the most useful next step.
- **Skill tree**: 9 pixel-sprite skills across 5 tiers, with gold light flowing along unlocked branches.
  - Tier 1: ◆ Explain · ◐ Study with me
  - Tier 2: ⟲ Q/A Recall · ∑ Worked Problems
  - Tier 3: ◉ Exam Mode · ∴ Derive / Prove
  - Tier 4: ≠ Misconceptions · ▤ Exam Brief
  - Tier 5: ♛ Boss Fight (a 10-question mock final)
- **Quests** with progress bars, **8 achievements**, and a **Pomodoro** timer (25/5, +40 XP per focus round; `/pomodoro` starts or pauses it).

Type a topic in the message box first, or leave it empty to keep studying the current subject. Progress is kept per chat.

## The research behind it

Every request tells Claude to teach with methods that have strong evidence, and to make you produce answers instead of rereading:

- **Retrieval practice (the testing effect)**: Roediger, H. L., & Karpicke, J. D. (2006). Test-enhanced learning. *Psychological Science*, 17(3), 249–255.
- **Which techniques work**: Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J., & Willingham, D. T. (2013). Improving students' learning with effective learning techniques. *Psychological Science in the Public Interest*, 14(1), 4–58. It rates practice testing and distributed practice as high utility, and rereading and highlighting as low.
- **Spacing**: Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). Distributed practice in verbal recall tasks. *Psychological Bulletin*, 132(3), 354–380.
- **Interleaving**: Rohrer, D., & Taylor, K. (2007). The shuffling of mathematics problems improves learning. *Instructional Science*, 35, 481–498.
- **Sleep and memory**: Diekelmann, S., & Born, J. (2010). The memory function of sleep. *Nature Reviews Neuroscience*, 11, 114–126.

Claude is also told to name only real study sources (such as the course textbook, OpenStax, MIT OpenCourseWare or Khan Academy), and to flag anything it can't verify.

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
