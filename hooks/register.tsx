import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Pomodoro, Progress } from '../types'

// =============================================================================
// Teacher: an RPG-style study companion. Opt-in per chat: type /teacher.
// =============================================================================

const PANE = 'teacher'
const TITLE = 'Teacher'

const FOCUS_MS = 25 * 60 * 1000
const BREAK_MS = 5 * 60 * 1000
const LONG_BREAK_MS = 15 * 60 * 1000
const FOCUS_XP = 40

// ---- state (this chat only) -------------------------------------------------

const EMPTY: Progress = { isActive: false, xp: 0, used: {}, topics: [], achievements: [], log: [] }

const progress = atom({ plugin: 'teacher', key: 'progress' } as const, EMPTY, { shape: 'progress-1' })
const pomodoro = atom(
  { plugin: 'teacher', key: 'pomodoro' } as const,
  { phase: 'idle', endsAt: null, pausedLeftMs: null, rounds: 0 } as Pomodoro,
  { shape: 'pomodoro-1' },
)
// Written once a second while the timer runs, so the countdown redraws.
const now = atom({ plugin: 'teacher', key: 'now' } as const, 0)

// ---- levels -----------------------------------------------------------------

const LEVELS = [
  { at: 0, name: 'Novice' },
  { at: 100, name: 'Apprentice' },
  { at: 250, name: 'Scholar' },
  { at: 450, name: 'Adept' },
  { at: 700, name: 'Expert' },
  { at: 1000, name: 'Master' },
  { at: 1400, name: 'Sage' },
]

const levelOf = (xp: number) => {
  let i = 0
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1]!.at) i++
  const cur = LEVELS[i]!
  const nxt = LEVELS[i + 1]
  return {
    level: i + 1,
    name: cur.name,
    into: xp - cur.at,
    need: nxt ? nxt.at - cur.at : 0,
    isMax: !nxt,
  }
}

// ---- skills -----------------------------------------------------------------

const about = (topic: string | undefined) =>
  topic ? `"${topic}"` : 'the subject we have been studying in this conversation'

const RIGOR =
  'Teach at university level. Be rigorous and dense: no filler, no emojis. Use precise definitions, correct terminology and formal notation where the field uses it. Prefer numbered points and short sections over prose. If something is uncertain or contested, say so.'

type Skill = {
  id: string
  name: string
  icon: string
  tier: number
  unlockAt: number // level
  xp: number
  hint: string
  ask: (topic: string | undefined) => string
}

const SKILLS: Skill[] = [
  {
    id: 'explain', name: 'Explain', icon: '◆', tier: 1, unlockAt: 1, xp: 10,
    hint: 'definition · intuition · formal · limits',
    ask: t => `${RIGOR}\n\nTeach ${about(t)}: (1) one-sentence definition, (2) intuition in two or three lines, (3) the formal statement or model, (4) key assumptions and where it breaks down. End with one probing question.`,
  },
  {
    id: 'study', name: 'Study with me', icon: '◐', tier: 1, unlockAt: 1, xp: 15,
    hint: 'guided session, chunk by chunk',
    ask: t => `${RIGOR}\n\nStudy ${about(t)} with me as a focused study partner. First ask what I already know and set a concrete goal for this session (one line). Then teach in small chunks: one idea, one example, one check question. Wait for my answer before the next chunk. Every 3 chunks, give a 3-line recap. Keep going until I say stop.`,
  },
  {
    id: 'recall', name: 'Q/A Recall', icon: '⟲', tier: 2, unlockAt: 2, xp: 20,
    hint: 'question first, answer after you try',
    ask: t => `${RIGOR}\n\nRun active recall on ${about(t)}. Ask ONE question that forces retrieval (define, derive, compare, predict, explain why). Do NOT show the answer. Wait for my attempt, then show the correct answer, what I missed, and ask me to rate it: again / hard / good / easy. Re-ask "again" items later. Continue until I say stop.`,
  },
  {
    id: 'problems', name: 'Worked Problems', icon: '∑', tier: 2, unlockAt: 2, xp: 20,
    hint: '3 problems, standard → exam-hard',
    ask: t => `${RIGOR}\n\nSolve 3 problems on ${about(t)}, from standard to exam-hard. For each: the problem, the approach in one line, the full solution, and the general technique it teaches.`,
  },
  {
    id: 'exam', name: 'Exam Mode', icon: '◉', tier: 3, unlockAt: 3, xp: 30,
    hint: '5 questions, graded /10',
    ask: t => `${RIGOR}\n\nExamine me on ${about(t)} like a university final. Ask ONE question at a time, mixing conceptual, computational and proof-style questions. Wait for my answer, grade it out of 10 with a model answer and the exact gap in mine, then ask the next. After 5 questions give the total score and a ranked list of weak areas.`,
  },
  {
    id: 'derive', name: 'Derive / Prove', icon: '∴', tier: 3, unlockAt: 3, xp: 30,
    hint: 'first principles, numbered steps',
    ask: t => `${RIGOR}\n\nDerive or prove the central result of ${about(t)} from first principles. Number each step and justify it. Flag the step most students get wrong.`,
  },
  {
    id: 'traps', name: 'Misconceptions', icon: '≠', tier: 4, unlockAt: 4, xp: 25,
    hint: 'wrong belief → correction',
    ask: t => `${RIGOR}\n\nList the most common misconceptions about ${about(t)} at university level. For each: the wrong belief, why it is tempting, and the precise correction.`,
  },
  {
    id: 'brief', name: 'Exam Brief', icon: '▤', tier: 4, unlockAt: 4, xp: 25,
    hint: 'one page, maximum density',
    ask: t => `${RIGOR}\n\nWrite a one-page exam brief for ${about(t)}: core definitions, key results and formulas, standard techniques, typical exam traps.`,
  },
  {
    id: 'boss', name: 'Boss Fight', icon: '♛', tier: 5, unlockAt: 5, xp: 80,
    hint: 'mock final: 10 questions, no hints',
    ask: t => `${RIGOR}\n\nBOSS FIGHT: run a full mock final exam on ${about(t)}. 10 questions, ONE at a time, increasing difficulty, no hints. Grade each out of 10 strictly after my answer. At the end: total out of 100, a letter grade, and the 3 topics that cost me the most points.`,
  },
]

// ---- achievements -----------------------------------------------------------

type Achievement = { id: string; name: string; icon: string; desc: string; test: (p: Progress, rounds: number) => boolean }

const total = (p: Progress) => Object.values(p.used).reduce((a, b) => a + b, 0)

const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', name: 'First Steps', icon: '✦', desc: 'Use your first skill', test: p => total(p) >= 1 },
  { id: 'focus', name: 'Deep Focus', icon: '◷', desc: 'Finish a focus round', test: (_, r) => r >= 1 },
  { id: 'marathon', name: 'Marathon', icon: '∞', desc: 'Finish 4 focus rounds', test: (_, r) => r >= 4 },
  { id: 'examinee', name: 'Examinee', icon: '◉', desc: 'Enter Exam Mode', test: p => (p.used['exam'] ?? 0) >= 1 },
  { id: 'polymath', name: 'Polymath', icon: '❖', desc: 'Study 3 different topics', test: p => p.topics.length >= 3 },
  { id: 'versatile', name: 'Versatile', icon: '✧', desc: 'Use 5 different skills', test: p => Object.keys(p.used).length >= 5 },
  { id: 'scholar', name: 'Scholar', icon: '✪', desc: 'Reach level 3', test: p => levelOf(p.xp).level >= 3 },
  { id: 'boss', name: 'Boss Slayer', icon: '♛', desc: 'Start a Boss Fight', test: p => (p.used['boss'] ?? 0) >= 1 },
]

// ---- quests (session goals) -------------------------------------------------

type Quest = { name: string; goal: number; value: (p: Progress, rounds: number) => number }

const QUESTS: Quest[] = [
  { name: 'Finish 2 focus rounds', goal: 2, value: (_, r) => r },
  { name: 'Use 3 different skills', goal: 3, value: p => Object.keys(p.used).length },
  { name: 'Do 1 recall or exam set', goal: 1, value: p => (p.used['recall'] ?? 0) + (p.used['exam'] ?? 0) },
]

// ---- drawings ---------------------------------------------------------------

const hud = (p: Progress) => {
  const lv = levelOf(p.xp)
  const ratio = lv.isMax ? 1 : lv.into / lv.need
  const barW = 196
  const fill = Math.max(6, Math.round(barW * ratio))
  const xpText = lv.isMax ? `${p.xp} XP · MAX` : `${lv.into} / ${lv.need} XP`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 84" preserveAspectRatio="xMidYMid meet">
<style>
.glow { animation: glow 3s ease-in-out infinite; }
.shine { animation: shine 3.5s linear infinite; }
@keyframes glow { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
@keyframes shine { 0% { transform: translateX(-60px); } 100% { transform: translateX(260px); } }
</style>
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#17131f"/>
<stop offset="1" stop-color="#0b0a10"/>
</linearGradient>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#b8862b"/>
<stop offset="1" stop-color="#f6d27a"/>
</linearGradient>
<linearGradient id="sheen" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#ffffff" stop-opacity="0"/>
<stop offset="0.5" stop-color="#ffffff" stop-opacity="0.45"/>
<stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
</linearGradient>
<clipPath id="bar"><rect x="104" y="52" width="${fill}" height="10" rx="5"/></clipPath>
</defs>
<rect x="1" y="1" width="318" height="82" rx="14" fill="url(#bg)" stroke="#f6d27a" stroke-opacity="0.25"/>
<polygon class="glow" points="52,10 84,28 84,58 52,76 20,58 20,28" fill="none" stroke="#f6d27a" stroke-width="1.5"/>
<polygon points="52,16 79,31 79,55 52,70 25,55 25,31" fill="#1f1a2b" stroke="#f6d27a" stroke-opacity="0.5"/>
<text x="52" y="38" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="8" letter-spacing="2" fill="#bfae86">LV</text>
<text x="52" y="58" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#f6d27a">${lv.level}</text>
<text x="104" y="30" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="#f3efe6">${lv.name.toUpperCase()}</text>
<text x="104" y="44" font-family="Segoe UI, Arial, sans-serif" font-size="8.5" letter-spacing="1.5" fill="#8f879e">${xpText}</text>
<rect x="104" y="52" width="${barW}" height="10" rx="5" fill="#2a2436"/>
<rect x="104" y="52" width="${fill}" height="10" rx="5" fill="url(#gold)"/>
<g clip-path="url(#bar)"><rect class="shine" x="104" y="52" width="50" height="10" fill="url(#sheen)"/></g>
<text x="300" y="30" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="8.5" letter-spacing="1.5" fill="#8f879e">${p.achievements.length}/${ACHIEVEMENTS.length} ★</text>
</svg>`
}

const tree = (p: Progress) => {
  const lv = levelOf(p.xp).level
  const tiers = [1, 2, 3, 4, 5]
  const W = 320
  const rowH = 46
  const H = tiers.length * rowH + 8
  type Node = { s: Skill; x: number; y: number; open: boolean }
  const nodes: Node[] = []
  tiers.forEach((tier, ti) => {
    const row = SKILLS.filter(s => s.tier === tier)
    row.forEach((s, i) => {
      const x = Math.round(((i + 1) * W) / (row.length + 1))
      const y = H - 22 - ti * rowH
      nodes.push({ s, x, y, open: lv >= s.unlockAt })
    })
  })
  const links: string[] = []
  for (const a of nodes) {
    for (const b of nodes) {
      if (b.s.tier === a.s.tier + 1) {
        const on = a.open && b.open
        links.push(
          `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${on ? '#f6d27a' : '#3a3346'}" stroke-opacity="${on ? 0.55 : 0.6}" stroke-width="${on ? 1.4 : 1}"${on ? '' : ' stroke-dasharray="3 3"'}/>`,
        )
      }
    }
  }
  const dots = nodes.map(n => {
    const used = p.used[n.s.id] ?? 0
    const ring = n.open
      ? `<circle class="pulse" cx="${n.x}" cy="${n.y}" r="13" fill="none" stroke="#f6d27a" stroke-opacity="0.35"/>`
      : ''
    const body = n.open
      ? `<circle cx="${n.x}" cy="${n.y}" r="10" fill="${used > 0 ? '#f6d27a' : '#2b2338'}" stroke="#f6d27a"/>`
      : `<circle cx="${n.x}" cy="${n.y}" r="10" fill="#15121c" stroke="#4a4258"/>`
    const glyph = n.open
      ? `<text x="${n.x}" y="${n.y + 4}" text-anchor="middle" font-size="10" font-family="Segoe UI Symbol, Arial" fill="${used > 0 ? '#1a1422' : '#f6d27a'}">${n.s.icon}</text>`
      : `<text x="${n.x}" y="${n.y + 3.5}" text-anchor="middle" font-size="8" font-family="Segoe UI, Arial" fill="#6d6580">${n.s.unlockAt}</text>`
    const label = `<text x="${n.x}" y="${n.y + 21}" text-anchor="middle" font-size="7" letter-spacing="0.6" font-family="Segoe UI, Arial" fill="${n.open ? '#d9d2c3' : '#5b546a'}">${n.s.name.toUpperCase()}</text>`
    return ring + body + glyph + label
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
<style>
.pulse { animation: pulse 2.8s ease-in-out infinite; }
@keyframes pulse { 0%, 100% { opacity: 0.25; } 50% { opacity: 1; } }
</style>
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="14" fill="#0e0c13" stroke="#f6d27a" stroke-opacity="0.15"/>
${links.join('\n')}
${dots.join('\n')}
</svg>`
}

// ---- actions (top level: they take $) ---------------------------------------

const openPane = async ($: EngineInterface) => {
  await update($, progress, (p): Progress => ({ ...p, isActive: true }))
  const opened = await $.ui.open({ id: PANE, title: TITLE })
  if (!opened.isPlaced) {
    $.ui.log(`teacher: panel waiting: ${opened.reason}`)
  }
  return opened
}

// Apply an XP gain, then announce level-ups and new achievements.
const gain = async ($: EngineInterface, xp: number, change: (p: Progress) => Progress, note: string) => {
  const before = await read($, progress)
  const rounds = (await read($, pomodoro)).rounds
  const after0 = change({ ...before, xp: before.xp + xp })
  const fresh = ACHIEVEMENTS.filter(a => !after0.achievements.includes(a.id) && a.test(after0, rounds))
  const after: Progress = {
    ...after0,
    achievements: [...after0.achievements, ...fresh.map(a => a.id)],
    log: [`+${xp} XP  ${note}`, ...after0.log].slice(0, 5),
  }
  await update($, progress, (): Progress => after)

  const l0 = levelOf(before.xp)
  const l1 = levelOf(after.xp)
  if (l1.level > l0.level) {
    const unlocked = SKILLS.filter(s => s.unlockAt > l0.level && s.unlockAt <= l1.level).map(s => s.name)
    $.ui.toast(`▲ LEVEL ${l1.level}: ${l1.name}${unlocked.length ? `. Unlocked: ${unlocked.join(', ')}` : ''}`)
  }
  for (const a of fresh) {
    $.ui.toast(`★ Achievement: ${a.name} (${a.desc})`)
  }
  $.ui.status(`⚔ Lv ${l1.level} ${l1.name} · ${after.xp} XP`)
}

// Use a skill: topic from the message box (then cleared), XP, send the request.
const useSkill = async ($: EngineInterface, skill: Skill) => {
  const p = await read($, progress)
  if (levelOf(p.xp).level < skill.unlockAt) {
    $.ui.toast(`🔒 ${skill.name} unlocks at level ${skill.unlockAt}`)
    return
  }
  const { text } = await $.prompt.read()
  const topic = text.trim() || undefined
  if (topic) {
    await $.prompt.fill({ text: '', mode: 'replace' })
  }
  await gain(
    $,
    skill.xp,
    q => ({
      ...q,
      used: { ...q.used, [skill.id]: (q.used[skill.id] ?? 0) + 1 },
      topics: topic && !q.topics.includes(topic.toLowerCase()) ? [...q.topics, topic.toLowerCase()] : q.topics,
    }),
    `${skill.name}${topic ? ` · ${topic}` : ''}`,
  )
  await $.prompt.submit({ text: skill.ask(topic), asUser: true })
}

// ---- pomodoro ---------------------------------------------------------------

const mmss = (ms: number) => {
  const t = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

const phaseLength = (p: Pomodoro) =>
  p.phase === 'focus' ? FOCUS_MS : p.rounds > 0 && p.rounds % 4 === 0 ? LONG_BREAK_MS : BREAK_MS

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
    return
  }
  const left = p.endsAt - t
  const lv = levelOf((await read($, progress)).xp)
  $.ui.status(`${p.phase === 'focus' ? '◷ Focus' : '◌ Break'} ${mmss(left)} · ⚔ Lv ${lv.level}`)
  if (left > 0) {
    return
  }
  if (p.phase === 'focus') {
    const next: Pomodoro = { phase: 'break', endsAt: null, pausedLeftMs: null, rounds: p.rounds + 1 }
    next.endsAt = t + phaseLength(next)
    await update($, pomodoro, (): Pomodoro => next)
    $.ui.toast(`◷ Focus round ${next.rounds} complete. Break ${mmss(phaseLength(next))}.`)
    await gain($, FOCUS_XP, q => q, `Focus round ${next.rounds}`)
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
  $.ui.status(p.pausedLeftMs !== null ? `◷ Paused ${mmss(p.pausedLeftMs)}` : undefined)
}

const pomoReset = async ($: EngineInterface) => {
  stopTicker()
  await update($, pomodoro, (p): Pomodoro => ({ phase: 'idle', endsAt: null, pausedLeftMs: null, rounds: p.rounds }))
  $.ui.status(undefined)
}

// ---- hooks ------------------------------------------------------------------

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'teacher', description: 'Open Teacher: skill tree, quests, Pomodoro (this chat only)' })
    await $.command.register({ name: 'pomodoro', description: 'Start or pause the Teacher Pomodoro timer' })
    // Nothing shows until /teacher is used in this chat. After a reload in a
    // chat where it is on, resume the timer.
    const p = await read($, pomodoro)
    if ((await read($, progress)).isActive && p.endsAt !== null) {
      startTicker($)
    }
    return next(e)
  })

  on('command.run', { command: 'teacher' }, async $ => {
    const opened = await openPane($)
    return {
      text: opened.isPlaced ? 'Teacher is on in this chat.' : `Teacher is waiting to be placed: ${opened.reason}`,
    }
  })

  on('command.run', { command: 'pomodoro' }, async $ => {
    await update($, progress, (p): Progress => ({ ...p, isActive: true }))
    const p = await read($, pomodoro)
    if (p.endsAt !== null) {
      await pomoPause($)
      return { text: 'Pomodoro paused.' }
    }
    await pomoStart($)
    return { text: `Pomodoro running: 25 min focus (+${FOCUS_XP} XP), 5 min break.` }
  })

  // The row above the message box, only in chats where Teacher is on.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const p = await read($, progress)
    if (e.props.hasSurvey || !p.isActive) {
      return next(e)
    }
    const { Box, Button, Text } = $.ui.resolve(e)
    const lv = levelOf(p.xp)
    const filled = lv.isMax ? 10 : Math.round((lv.into / lv.need) * 10)
    const bar = '▰'.repeat(filled) + '▱'.repeat(10 - filled)
    const ready = SKILLS.filter(s => lv.level >= s.unlockAt).slice(-2)
    return (
      <Box flexDirection="row" gap={1}>
        <Button key="open" variant="primary" onPress={() => openPane($)}>
          ⚔ Lv {lv.level}
        </Button>
        <Text dimColor>{bar}</Text>
        {ready.map(s => (
          <Button key={s.id} dimColor onPress={() => useSkill($, s)}>
            {s.icon} {s.name}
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
    const p = await read($, progress)
    const pomo = await read($, pomodoro)
    const t = await read($, now)
    const lv = levelOf(p.xp)

    const length = phaseLength(pomo)
    const left =
      pomo.phase === 'idle' ? FOCUS_MS : pomo.endsAt !== null ? Math.max(0, pomo.endsAt - t) : (pomo.pausedLeftMs ?? length)
    const isRunning = pomo.endsAt !== null
    const phaseName = pomo.phase === 'idle' ? 'READY' : pomo.phase === 'focus' ? 'FOCUS' : 'BREAK'

    const heading = (label: string) => (
      <Text size="caption" weight="semibold" dimColor>
        {label}
      </Text>
    )

    // Minimized form.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column" gap={1}>
          <Text weight="semibold">
            ⚔ Lv {lv.level} {lv.name}
          </Text>
          <Text dimColor>
            {phaseName} {mmss(left)}
          </Text>
          <Button key="focus" onPress={() => (isRunning ? pomoPause($) : pomoStart($))}>
            {isRunning ? 'Pause' : 'Focus'}
          </Button>
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1}>
        {Svg ? (
          <Svg source={hud(p)} alt={`Level ${lv.level} ${lv.name}, ${p.xp} XP`} />
        ) : (
          <Text weight="semibold">
            ⚔ Lv {lv.level} {lv.name} · {p.xp} XP
          </Text>
        )}

        <Text dimColor size="footnote">
          Topic = text in the message box. Empty = current subject.
        </Text>

        {heading('SKILL TREE')}
        {Svg ? <Svg source={tree(p)} alt="Skill tree: unlocked skills glow gold, locked ones show their level" /> : null}
        {SKILLS.map(s => {
          const open = lv.level >= s.unlockAt
          return (
            <Box key={s.id} flexDirection="column">
              <Button key={`skill-${s.id}`} plain dimColor={!open} onPress={() => useSkill($, s)}>
                {open ? s.icon : '🔒'}  {s.name}  {open ? `+${s.xp} XP` : `Lv ${s.unlockAt}`}
              </Button>
              <Text dimColor size="footnote">
                {'     '}
                {s.hint}
                {(p.used[s.id] ?? 0) > 0 ? `  ·  used ${p.used[s.id]}×` : ''}
              </Text>
            </Box>
          )
        })}

        {heading('QUESTS')}
        {QUESTS.map(q => {
          const v = Math.min(q.goal, q.value(p, pomo.rounds))
          return Progress ? (
            <Progress key={q.name} label={`${v >= q.goal ? '✓' : '○'} ${q.name}`} value={v} max={q.goal} valueText={`${v}/${q.goal}`} />
          ) : (
            <Text key={q.name}>
              {v >= q.goal ? '✓' : '○'} {q.name} {v}/{q.goal}
            </Text>
          )
        })}

        {heading(`FOCUS · +${FOCUS_XP} XP / ROUND`)}
        <Text>
          <Text weight="semibold" tabular>
            {mmss(left)}
          </Text>
          <Text dimColor>
            {'  '}
            {phaseName}
            {isRunning || pomo.phase === 'idle' ? '' : ' · paused'} · rounds {pomo.rounds}
          </Text>
        </Text>
        {Progress && pomo.phase !== 'idle' ? (
          <Progress label={phaseName} value={length - left} max={length} valueText={mmss(left)} />
        ) : null}
        <Box flexDirection="row" gap={1}>
          <Button key="go" variant="primary" onPress={() => (isRunning ? pomoPause($) : pomoStart($))}>
            {isRunning ? 'Pause' : pomo.phase === 'idle' ? 'Start focus' : 'Resume'}
          </Button>
          <Button key="reset" dimColor onPress={() => pomoReset($)}>
            Reset
          </Button>
        </Box>

        {heading(`ACHIEVEMENTS · ${p.achievements.length}/${ACHIEVEMENTS.length}`)}
        {ACHIEVEMENTS.map(a => {
          const got = p.achievements.includes(a.id)
          return (
            <Text key={a.id} dimColor={!got} size="footnote">
              {got ? a.icon : '·'}  {a.name}
              <Text dimColor>{'  '}{a.desc}</Text>
            </Text>
          )
        })}

        {heading('LOG')}
        {p.log.length === 0 ? (
          <Text dimColor size="footnote">
            Use a skill to earn your first XP.
          </Text>
        ) : (
          p.log.map((line: string, i: number) => (
            <Text key={String(i)} size="footnote" dimColor={i > 0} wrap="truncate-end">
              {line}
            </Text>
          ))
        )}
      </Box>
    )
  })
}
