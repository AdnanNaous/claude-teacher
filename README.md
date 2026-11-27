# ◆ Teacher — a rigorous study mod for Claude

Teacher adds a clean, black-and-white study panel to Claude (desktop app and Claude Code). Every request is university level: precise definitions, formal notation, dense and structured, no filler. Type a topic in the message box, or leave it empty to keep studying the current subject.

**Modes**
- ◐ **Study with me**: a guided session, one chunk, one example, one check question at a time
- ◉ **Exam mode**: one question at a time, graded out of 10, weak areas ranked at the end
- ⟲ **Q/A active recall**: question first, answer only after you try, rated again / hard / good / easy

**Pomodoro**: 25 min focus, 5 min break, 15 min every 4th round, with a live countdown, Start / Pause / Skip / Reset, and the time in the status line. `/pomodoro` starts or pauses it.

**Tools**: ◆ Explain concept · ∴ Derive / prove · ∑ Worked problems · ≠ Misconceptions · ▤ Exam brief

A row above the message box gives one-tap access to **◆ Teacher** and the three modes; `/teacher` opens the panel.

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

Type `/teacher` to open the panel, or press **🎓 Teacher** above the message box.
