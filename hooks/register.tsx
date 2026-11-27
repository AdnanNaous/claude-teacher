import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Pomodoro, RecentLesson } from '../types'

const PANE = 'teacher'
const TITLE = 'Teacher'

const FOCUS_MS = 25 * 60 * 1000
const BREAK_MS = 5 * 60 * 1000
const LONG_BREAK_MS = 15 * 60 * 1000

// Session state (survives reloads).
const recent = atom({ plugin: 'teacher', key: 'recent' } as const, [], { shape: 'recent-1' })
const pomodoro = atom(
  { plugin: 'teacher', key: 'pomodoro' } as const,
  { phase: 'idle', endsAt: null, pausedLeftMs: null, rounds: 0 } as Pomodoro,
  { shape: 'pomodoro-1' },
)
// Written once a second while the timer runs, so the countdown redraws.
const now = atom({ plugin: 'teacher', key: 'now' } as const, 0)

type Lesson = { label: string; icon: string; hint: string; ask: (topic: string | undefined) => string }

const about = (topic: string | undefined) =>
  topic ? `"${topic}"` : 'the subject we have been studying in this conversation'

// Shared standard for every request: university level, dense, no filler.
const RIGOR =
  'Teach at university level. Be rigorous and dense: no filler, no motivational talk, no emojis. Use precise definitions, correct terminology and formal notation where the field uses it. Prefer numbered points and short sections over prose. If something is uncertain or contested, say so.'

// The four main study modes.
const MODES: Lesson[] = [
  {
    label: 'Study with me',
    icon: '◐',
    hint: 'guided session, one chunk at a time',
    ask: t => `${RIGOR}\n\nStudy ${about(t)} with me as a focused study partner. First ask what I already know and set a concrete goal for this session (one line). Then teach in small chunks: one idea, one example, one check question. Wait for my answer before the next chunk. Every 3 chunks, give a 3-line recap. Keep going until I say stop.`,
  },
  {
    label: 'Exam mode',
    icon: '◉',
    hint: 'timed-style questions, graded /10',
    ask: t => `${RIGOR}\n\nExamine me on ${about(t)} like a university final. Ask ONE question at a time, mixing conceptual, computational and proof-style questions. Wait for my answer, grade it out of 10 with a model answer and the exact gap in mine, then ask the next. After 5 questions give the total score and a ranked list of weak areas.`,
  },
  {
    label: 'Q/A active recall',
    icon: '⟲',
    hint: 'question first, answer after you try',
    ask: t => `${RIGOR}\n\nRun active recall on ${about(t)}. Ask ONE question that forces retrieval (define, derive, compare, predict, explain why). Do NOT show the answer. Wait for my attempt, then show the correct answer, what I missed, and ask me to rate it: again / hard / good / easy. Re-ask "again" items later in the session. Continue until I say stop.`,
  },
]

// Extra tools, one tap each.
const TOOLS: Lesson[] = [
  {
    label: 'Explain concept',
    icon: '◆',
    hint: 'definition, intuition, formal, limits',
    ask: t => `${RIGOR}\n\nTeach ${about(t)}: (1) one-sentence definition, (2) intuition in two or three lines, (3) the formal statement or model, (4) key assumptions and where it breaks down. End with one probing question.`,
  },
  {
    label: 'Derive / prove',
    icon: '∴',
    hint: 'first principles, numbered steps',
    ask: t => `${RIGOR}\n\nDerive or prove the central result of ${about(t)} from first principles. Number each step and justify it. Flag the step most students get wrong.`,
  },
  {
    label: 'Worked problems',
    icon: '∑',
    hint: '3 problems, standard to exam-hard',
    ask: t => `${RIGOR}\n\nSolve 3 problems on ${about(t)}, from standard to exam-hard. For each: the problem, the approach in one line, the full solution, and the general technique it teaches.`,
  },
  {
    label: 'Misconceptions',
    icon: '≠',
    hint: 'wrong belief → correction',
    ask: t => `${RIGOR}\n\nList the most common misconceptions about ${about(t)} at university level. For each: the wrong belief, why it is tempting, and the precise correction.`,
  },
  {
    label: 'Exam brief',
    icon: '▤',
    hint: 'one page, maximum density',
    ask: t => `${RIGOR}\n\nWrite a one-page exam brief for ${about(t)}: core definitions, key results and formulas, standard techniques, typical exam traps.`,
  },
]

const BANNER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 56" preserveAspectRatio="xMidYMid meet">
<style>
.sweep { animation: sweep 8s ease-in-out infinite; }
.pulse { animation: pulse 3.5s ease-in-out infinite; }
@keyframes sweep { 0% { transform: translateX(-200px); } 60%, 100% { transform: translateX(420px); } }
@keyframes pulse { 0%, 100% { opacity: 0.3; } 50% { opacity: 1; } }
</style>
<defs>
<linearGradient id="pane" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#1a1a1c"/>
<stop offset="1" stop-color="#0a0a0b"/>
</linearGradient>
<linearGradient id="shine" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#ffffff" stop-opacity="0"/>
<stop offset="0.5" stop-color="#ffffff" stop-opacity="0.12"/>
<stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
</linearGradient>
<clipPath id="clip"><rect x="0" y="0" width="320" height="56" rx="12"/></clipPath>
</defs>
<g clip-path="url(#clip)">
<rect width="320" height="56" fill="url(#pane)"/>
<rect width="320" height="22" fill="#ffffff" opacity="0.035"/>
<rect class="sweep" x="0" y="-20" width="110" height="100" fill="url(#shine)" transform="skewX(-20)"/>
</g>
<circle class="pulse" cx="22" cy="28" r="2.6" fill="#ffffff"/>
<text x="34" y="33" font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="14" font-weight="600" letter-spacing="6" fill="#f5f5f7">TEACHER</text>
<text x="300" y="33" text-anchor="end" font-family="Segoe UI, Helvetica Neue, Arial, sans-serif" font-size="8" letter-spacing="2.5" fill="#8e8e93">UNIVERSITY LEVEL</text>
</svg>`

// ---- helpers ----------------------------------------------------------------

const openPane = async ($: EngineInterface) => {
  const opened = await $.ui.open({ id: PANE, title: TITLE })
  if (!opened.isPlaced) {
    $.ui.log(`teacher: panel waiting: ${opened.reason}`)
  }
  return opened
}

// Use whatever is typed in the message box as the topic, then clear it and
// send the request.
const teachWith = async ($: EngineInterface, lesson: Lesson) => {
  const { text } = await $.prompt.read()
  const topic = text.trim() || undefined
  if (topic) {
    await $.prompt.fill({ text: '', mode: 'replace' })
  }
  await update($, recent, list =>
    [{ label: lesson.label, icon: lesson.icon, topic: topic ?? null }, ...list].slice(0, 4),
  )
  await $.prompt.submit({ text: lesson.ask(topic), asUser: true })
}

const mmss = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const phaseLength = (p: Pomodoro) =>
  p.phase === 'focus' ? FOCUS_MS : p.rounds > 0 && p.rounds % 4 === 0 ? LONG_BREAK_MS : BREAK_MS

// ---- module ----------------------------------------------------------------

// The ticking timer lives in the module; state lives in atoms.
let ticker: Timer | undefined

const stopTicker = () => {
  ticker?.cancel()
  ticker = undefined
}

const tick = async ($: EngineInterface) => {
  const t = await $.clock.now()
  await update($, now, () => t)
  const p = await read($, pomodoro)
  if (p.phase === 'idle' || p.endsAt === null) {
    stopTicker()
    $.ui.status(undefined)
    return
  }
  const left = p.endsAt - t
  $.ui.status(`${p.phase === 'focus' ? '◉ Focus' : '◌ Break'} ${mmss(left)}`)
  if (left > 0) {
    return
  }
  // Phase finished: switch focus <-> break and keep going.
  if (p.phase === 'focus') {
    const next: Pomodoro = { phase: 'break', endsAt: null, pausedLeftMs: null, rounds: p.rounds + 1 }
    next.endsAt = t + phaseLength(next)
    await update($, pomodoro, (): Pomodoro => next)
    $.ui.toast(`Focus round ${next.rounds} done. Break: ${mmss(phaseLength(next))}.`)
  } else {
    await update($, pomodoro, (): Pomodoro => ({ ...p, phase: 'focus', endsAt: t + FOCUS_MS, pausedLeftMs: null }))
    $.ui.toast('Break over. Back to focus.')
  }
}

const startTicker = ($: EngineInterface) => {
  if (!ticker) {
    ticker = $.clock.every(1000, () => void tick($))
  }
  void tick($)
}

const pomoStart = async ($: EngineInterface) => {
  const t = await $.clock.now()
  await update($, pomodoro, (p): Pomodoro =>
    p.phase === 'idle'
      ? { phase: 'focus', endsAt: t + FOCUS_MS, pausedLeftMs: null, rounds: p.rounds }
      : { ...p, endsAt: t + (p.pausedLeftMs ?? phaseLength(p)), pausedLeftMs: null },
  )
  startTicker($)
}
const pomoPause = async ($: EngineInterface) => {
  const t = await $.clock.now()
  await update($, pomodoro, (p): Pomodoro =>
    p.endsAt === null ? p : { ...p, endsAt: null, pausedLeftMs: Math.max(0, p.endsAt - t) },
  )
  stopTicker()
  const p = await read($, pomodoro)
  $.ui.status(p.pausedLeftMs !== null ? `◉ Paused ${mmss(p.pausedLeftMs)}` : undefined)
}
const pomoSkip = async ($: EngineInterface) => {
  const t = await $.clock.now()
  await update($, pomodoro, (p): Pomodoro => ({ ...p, endsAt: t, pausedLeftMs: null }))
  startTicker($)
}
const pomoReset = async ($: EngineInterface) => {
  stopTicker()
  await update($, pomodoro, (): Pomodoro => ({ phase: 'idle', endsAt: null, pausedLeftMs: null, rounds: 0 }))
  $.ui.status(undefined)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'teacher', description: 'Open the Teacher study panel' })
    await $.command.register({ name: 'pomodoro', description: 'Start or pause the Teacher Pomodoro timer' })
    void openPane($)
    // Resume a running timer after a reload.
    const p = await read($, pomodoro)
    if (p.endsAt !== null) {
      startTicker($)
    }
    return next(e)
  })

  on('session.attach', async ($, e, next) => {
    const result = await next(e)
    void openPane($)
    return result
  })

  on('command.run', { command: 'teacher' }, async $ => {
    const opened = await openPane($)
    return {
      text: opened.isPlaced ? 'Teacher panel opened.' : `Teacher panel is waiting to be placed: ${opened.reason}`,
    }
  })

  on('command.run', { command: 'pomodoro' }, async $ => {
    const p = await read($, pomodoro)
    if (p.endsAt !== null) {
      await pomoPause($)
      return { text: 'Pomodoro paused.' }
    }
    await pomoStart($)
    return { text: 'Pomodoro running: 25 min focus, 5 min break, long break every 4 rounds.' }
  })

  // Compact row above the message box.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }
    const { Box, Button } = $.ui.resolve(e)
    return (
      <Box flexDirection="row" gap={1}>
        <Button key="open" variant="primary" onPress={() => openPane($)}>
          ◆ Teacher
        </Button>
        {MODES.map(mode => (
          <Button key={mode.label} dimColor onPress={() => teachWith($, mode)}>
            {mode.icon} {mode.label}
          </Button>
        ))}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const Svg = 'Svg' in elements ? elements.Svg : undefined
    const Progress = 'Progress' in elements ? elements.Progress : undefined
    const history = await read($, recent)
    const p = await read($, pomodoro)
    const t = await read($, now)

    const length = phaseLength(p)
    const left =
      p.phase === 'idle' ? FOCUS_MS : p.endsAt !== null ? Math.max(0, p.endsAt - t) : (p.pausedLeftMs ?? length)
    const isRunning = p.endsAt !== null
    const phaseName = p.phase === 'idle' ? 'READY' : p.phase === 'focus' ? 'FOCUS' : 'BREAK'

    const heading = (label: string) => (
      <Text size="caption" weight="semibold" dimColor>
        {label}
      </Text>
    )

    const row = (item: Lesson) => (
      <Box key={item.label} flexDirection="column">
        <Button key={item.label} plain onPress={() => teachWith($, item)}>
          {item.icon}  {item.label}
        </Button>
        <Text dimColor size="footnote">
          {'    '}
          {item.hint}
        </Text>
      </Box>
    )

    // Minimized form.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column" gap={1}>
          <Text weight="semibold">
            ◆ {phaseName} {mmss(left)}
          </Text>
          <Button onPress={() => (isRunning ? pomoPause($) : pomoStart($))}>
            {isRunning ? 'Pause' : 'Start'}
          </Button>
          {MODES.map(mode => (
            <Button key={mode.label} plain onPress={() => teachWith($, mode)}>
              {mode.icon} {mode.label}
            </Button>
          ))}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1}>
        {Svg ? <Svg source={BANNER} alt="Teacher, university level" /> : <Text weight="semibold">◆ T E A C H E R</Text>}

        <Text dimColor size="footnote">
          Topic = text in the message box. Empty = current subject.
        </Text>

        {heading('MODES')}
        {MODES.map(row)}

        {heading('POMODORO')}
        <Box flexDirection="column">
          <Text>
            <Text weight="semibold" tabular>
              {mmss(left)}
            </Text>
            <Text dimColor>
              {'  '}
              {phaseName}
              {isRunning || p.phase === 'idle' ? '' : ' · paused'} · round {p.rounds + (p.phase === 'focus' ? 1 : 0)}
            </Text>
          </Text>
          {Progress && p.phase !== 'idle' ? (
            <Progress label={phaseName} value={length - left} max={length} valueText={mmss(left)} />
          ) : null}
          <Box flexDirection="row" gap={1}>
            <Button key="go" variant="primary" onPress={() => (isRunning ? pomoPause($) : pomoStart($))}>
              {isRunning ? 'Pause' : p.phase === 'idle' ? 'Start focus' : 'Resume'}
            </Button>
            <Button key="skip" dimColor onPress={() => pomoSkip($)}>
              Skip
            </Button>
            <Button key="reset" dimColor onPress={() => pomoReset($)}>
              Reset
            </Button>
          </Box>
          <Text dimColor size="footnote">
            25 min focus · 5 min break · 15 min every 4th
          </Text>
        </Box>

        {heading('TOOLS')}
        {TOOLS.map(row)}

        {heading('LOG')}
        {history.length === 0 ? (
          <Text dimColor size="footnote">
            —
          </Text>
        ) : (
          history.map((item: RecentLesson, i: number) => (
            <Text key={String(i)} size="footnote" wrap="truncate-end">
              {item.icon} {item.label}
              <Text dimColor>{item.topic ? `  ${item.topic}` : '  current subject'}</Text>
            </Text>
          ))
        )}
      </Box>
    )
  })
}
