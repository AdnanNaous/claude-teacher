# ◆ Teacher — a rigorous study mod for Claude

Teacher adds a monochrome, glass-style study panel to Claude (desktop app and Claude Code). Every request is university level: precise definitions, formal notation, dense and structured, no filler. Type a topic in the message box, or leave it empty to keep studying the current subject, then press an action:

- **01 Learn**: ◆ Core concept · ∴ Derive / prove · ∑ Worked problems
- **02 Practice**: ◉ Exam mode (graded /10) · ⟲ Active recall · ⌘ Feynman check
- **03 Review**: ≠ Misconceptions · ▤ One-page brief · → Roadmap

It also adds a row above the message box with a **◆ Teacher** button and three quick actions, a log of your last lessons, an animated black-glass banner in the desktop app, and a `/teacher` command that opens the panel.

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
