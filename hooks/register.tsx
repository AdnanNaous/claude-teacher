import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Pomodoro, Progress } from '../types'

import { pixelLabel, pixelLeft, sprite } from './pixel'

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

// Which skill each one grows from (the tree's branches).
const PARENTS: Record<string, string[]> = {
  recall: ['explain'],
  problems: ['study'],
  exam: ['recall'],
  derive: ['problems'],
  traps: ['exam'],
  brief: ['derive'],
  boss: ['traps', 'brief'],
}

const C = {
  bg: '#0c0a12',
  grid: '#1b1726',
  gold: '#f6d27a',
  goldDeep: '#b8862b',
  goldLight: '#fff1c2',
  ink: '#e9e3d4',
  dim: '#5d566e',
  dimmer: '#2d283a',
  violet: '#8d7fc0',
  violetDeep: '#3a3157',
}

// A chunky pixel frame (notched corners) centered on (cx, cy), size n.
const frame = (cx: number, cy: number, n: number, fill: string, edge: string, extra = '') => {
  const x = cx - n / 2
  const y = cy - n / 2
  const outer = `M${x + 2} ${y}h${n - 4}v2h2v${n - 4}h-2v2h-${n - 4}v-2h-2v-${n - 4}h2z`
  const inner = `M${x + 4} ${y + 2}h${n - 8}v2h2v${n - 8}h-2v2h-${n - 8}v-2h-2v-${n - 8}h2z`
  return `<path d="${outer}" fill="${edge}"${extra}/><path d="${inner}" fill="${fill}"/>` +
    // bevel: light top-left, dark bottom-right
    `<path d="M${x + 4} ${y + 2}h${n - 8}v2h-${n - 8}zM${x + 2} ${y + 4}h2v${n - 8}h-2z" fill="#ffffff" fill-opacity="0.10"/>` +
    `<path d="M${x + 4} ${y + n - 4}h${n - 8}v2h-${n - 8}zM${x + n - 4} ${y + 4}h2v${n - 8}h-2z" fill="#000000" fill-opacity="0.35"/>`
}

const STYLE = `<style>
.flow { stroke-dasharray: 2 6; animation: flow 1.2s linear infinite; }
.pulse { animation: pulse 2.4s ease-in-out infinite; }
.blink { animation: blink 3.6s steps(2, end) infinite; }
.b2 { animation-delay: 1.2s; }
.b3 { animation-delay: 2.4s; }
.charge { animation: charge 1.6s steps(4, end) infinite; }
@keyframes flow { to { stroke-dashoffset: -16; } }
@keyframes pulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
@keyframes blink { 0% { opacity: 0.15; } 50% { opacity: 1; } 100% { opacity: 0.15; } }
@keyframes charge { 0% { opacity: 0.4; } 100% { opacity: 1; } }
</style>`

const backdrop = (w: number, h: number) =>
  `<defs><pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse"><rect x="0" y="0" width="1" height="1" fill="${C.grid}"/></pattern></defs>` +
  `<rect x="0" y="0" width="${w}" height="${h}" fill="${C.bg}"/>` +
  `<rect x="0" y="0" width="${w}" height="${h}" fill="url(#dots)"/>` +
  // pixel border, notched corners
  `<path d="M4 0h${w - 8}v2h-${w - 8}zM4 ${h - 2}h${w - 8}v2h-${w - 8}zM0 4h2v${h - 8}h-2zM${w - 2} 4h2v${h - 8}h-2zM2 2h2v2h-2zM${w - 4} 2h2v2h-2zM2 ${h - 4}h2v2h-2zM${w - 4} ${h - 4}h2v2h-2z" fill="${C.gold}" fill-opacity="0.35"/>`

const hud = (p: Progress) => {
  const lv = levelOf(p.xp)
  const W = 340
  const H = 92
  const segs = 20
  const filled = lv.isMax ? segs : Math.floor((lv.into / lv.need) * segs)
  const segW = 10
  const gap = 2
  const barX = 82
  const barY = 58
  let bar = ''
  for (let i = 0; i < segs; i++) {
    const x = barX + i * (segW + gap)
    if (i < filled) {
      bar += `<rect x="${x}" y="${barY}" width="${segW}" height="10" fill="${C.goldDeep}"/>`
      bar += `<rect x="${x}" y="${barY}" width="${segW}" height="4" fill="${C.gold}"/>`
      bar += `<rect x="${x}" y="${barY}" width="2" height="2" fill="${C.goldLight}"/>`
    } else if (i === filled) {
      bar += `<rect class="charge" x="${x}" y="${barY}" width="${segW}" height="10" fill="${C.violetDeep}"/>`
    } else {
      bar += `<rect x="${x}" y="${barY}" width="${segW}" height="10" fill="${C.dimmer}"/>`
    }
  }
  const xpText = lv.isMax ? `${p.xp} XP  MAX` : `${lv.into}/${lv.need} XP`
  const toNext = lv.isMax ? '' : `${lv.need - lv.into} XP TO ${(LEVELS[lv.level]?.name ?? '').toUpperCase()}`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">
${STYLE}
${backdrop(W, H)}
${frame(40, 46, 52, '#1a1524', C.gold, ' class="pulse"')}
${pixelLabel('LV', 40, 26, 1, C.goldDeep)}
${pixelLabel(String(lv.level), 40, 36, 3, C.gold)}
${pixelLeft(lv.name, barX, 16, 2, C.ink)}
${pixelLeft(xpText, barX, 38, 1, C.dim)}
${toNext ? pixelLeft(toNext, barX, 76, 1, C.violet) : ''}
${bar}
${sprite('star', W - 62, 14, 1, C.gold, C.goldLight)}
${pixelLeft(`${p.achievements.length}/${ACHIEVEMENTS.length}`, W - 48, 16, 1, C.ink)}
<rect class="blink" x="${W - 24}" y="40" width="2" height="2" fill="${C.goldLight}"/>
<rect class="blink b2" x="${W - 40}" y="72" width="2" height="2" fill="${C.ink}"/>
</svg>`
}

const tree = (p: Progress) => {
  const lv = levelOf(p.xp)
  const W = 340
  const rowH = 86
  const tiers = [1, 2, 3, 4, 5]
  const H = tiers.length * rowH + 30
  const N = 34 // node size
  type Node = { s: Skill; x: number; y: number; state: 'mastered' | 'open' | 'next' | 'locked' }
  const nodes: Record<string, Node> = {}
  tiers.forEach((tier, ti) => {
    const row = SKILLS.filter(s => s.tier === tier)
    row.forEach((s, i) => {
      const x = row.length === 1 ? W / 2 : i === 0 ? 100 : 240
      const y = H - 50 - ti * rowH
      const open = lv.level >= s.unlockAt
      const state = open ? ((p.used[s.id] ?? 0) > 0 ? 'mastered' : 'open') : s.unlockAt === lv.level + 1 ? 'next' : 'locked'
      nodes[s.id] = { s, x, y, state }
    })
  })

  // Branches: stepped pixel paths from parent up to child.
  let links = ''
  for (const child of Object.values(nodes)) {
    for (const pid of PARENTS[child.s.id] ?? []) {
      const par = nodes[pid]!
      const y0 = par.y - N / 2
      const y1 = child.y + N / 2 + 27
      const mid = Math.round((y0 + y1) / 2)
      const d = `M${par.x} ${y0}V${mid}H${child.x}V${y1}`
      const open = child.state === 'mastered' || child.state === 'open'
      links += open
        ? `<path d="${d}" fill="none" stroke="${C.goldDeep}" stroke-width="2"/><path class="flow" d="${d}" fill="none" stroke="${C.goldLight}" stroke-width="2"/>`
        : `<path d="${d}" fill="none" stroke="${child.state === 'next' ? C.violetDeep : C.dimmer}" stroke-width="2" stroke-dasharray="2 2"/>`
    }
  }

  let body = ''
  for (const n of Object.values(nodes)) {
    const used = p.used[n.s.id] ?? 0
    const s = n.s
    if (n.state === 'mastered') {
      body += `<rect class="pulse" x="${n.x - N / 2 - 4}" y="${n.y - N / 2 - 4}" width="${N + 8}" height="${N + 8}" fill="none" stroke="${C.gold}" stroke-width="1" stroke-dasharray="2 2"/>`
      body += frame(n.x, n.y, N, '#3a2d14', C.gold)
      body += sprite(s.id, n.x - 9, n.y - 11, 2, C.goldLight, C.gold)
    } else if (n.state === 'open') {
      body += `<rect class="pulse" x="${n.x - N / 2 - 4}" y="${n.y - N / 2 - 4}" width="${N + 8}" height="${N + 8}" fill="none" stroke="${C.gold}" stroke-width="1" stroke-dasharray="2 2"/>`
      body += frame(n.x, n.y, N, '#1d1828', C.goldDeep)
      body += sprite(s.id, n.x - 9, n.y - 11, 2, C.gold, '#6d5a2a')
    } else if (n.state === 'next') {
      body += frame(n.x, n.y, N, '#15121c', C.violet, ' class="pulse"')
      body += sprite('lock', n.x - 9, n.y - 11, 2, C.violet, C.violetDeep)
    } else {
      body += frame(n.x, n.y, N, '#110f17', C.dimmer)
      body += sprite('lock', n.x - 9, n.y - 11, 2, '#3d3650', '#211d2c')
    }
    // mastery pips (uses, up to 3)
    if (n.state === 'mastered' || n.state === 'open') {
      for (let i = 0; i < 3; i++) {
        body += `<rect x="${n.x - 7 + i * 5}" y="${n.y + 10}" width="3" height="3" fill="${i < Math.min(3, used) ? C.goldLight : '#3b3322'}"/>`
      }
    }
    // labels
    const isOpen = n.state === 'mastered' || n.state === 'open'
    body += pixelLabel(s.name, n.x, n.y + N / 2 + 6, 1, isOpen ? C.ink : n.state === 'next' ? C.violet : C.dim)
    const sub = isOpen
      ? `+${s.xp} XP`
      : n.state === 'next'
        ? `LV ${s.unlockAt}  ${lv.need - lv.into} XP`
        : `LV ${s.unlockAt}`
    body += pixelLabel(sub, n.x, n.y + N / 2 + 16, 1, isOpen ? C.goldDeep : n.state === 'next' ? C.violetDeep : C.dimmer)
  }

  // tier markers on the left
  let marks = ''
  tiers.forEach((tier, ti) => {
    const y = H - 50 - ti * rowH
    marks += pixelLeft(`T${tier}`, 12, y - 3, 1, lv.level >= tier ? C.goldDeep : C.dimmer)
  })

  const stars =
    `<rect class="blink" x="300" y="22" width="2" height="2" fill="${C.ink}"/>` +
    `<rect class="blink b2" x="40" y="60" width="2" height="2" fill="${C.gold}"/>` +
    `<rect class="blink b3" x="310" y="170" width="2" height="2" fill="${C.ink}"/>` +
    `<rect class="blink" x="28" y="250" width="2" height="2" fill="${C.ink}"/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">
${STYLE}
${backdrop(W, H)}
${pixelLeft('SKILL TREE', 12, 12, 1, C.dim)}
${stars}
${marks}
${links}
${body}
</svg>`
}

// The most useful next step, given progress and the timer.
type NextMove = { text: string; skill?: Skill; focus?: boolean }

const nextMove = (p: Progress, pomo: Pomodoro): NextMove => {
  const lv = levelOf(p.xp)
  const open = SKILLS.filter(s => lv.level >= s.unlockAt)
  if (total(p) === 0) {
    return { text: 'Start: Explain your topic  +10 XP', skill: SKILLS[0] }
  }
  const fresh = open.find(s => (p.used[s.id] ?? 0) === 0)
  if (fresh) {
    return { text: `New skill ready: ${fresh.name}  +${fresh.xp} XP`, skill: fresh }
  }
  if (pomo.phase === 'idle' && pomo.rounds < 2) {
    return { text: `Lock in: start a focus round  +${FOCUS_XP} XP`, focus: true }
  }
  const best = [...open].sort((a, b) => b.xp - a.xp)[0]!
  return {
    text: lv.isMax ? `Keep sharp: ${best.name}` : `${best.name}  +${best.xp} XP · ${lv.need - lv.into} XP to level ${lv.level + 1}`,
    skill: best,
  }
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
    const move = nextMove(p, pomo)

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
          <Svg source={hud(p)} alt={`Level ${lv.level} ${lv.name}, ${p.xp} XP`} isInteractive />
        ) : (
          <Text weight="semibold">
            ⚔ Lv {lv.level} {lv.name} · {p.xp} XP
          </Text>
        )}

        <Text dimColor size="footnote">
          Topic = text in the message box. Empty = current subject.
        </Text>

        <Button key="next" variant="primary" onPress={() => (move.focus ? pomoStart($) : move.skill ? useSkill($, move.skill) : undefined)}>
          ▶ {move.text}
        </Button>

        {Svg ? (
          <Svg source={tree(p)} alt="Skill tree: unlocked skills glow gold, locked ones show a padlock and their level" isInteractive />
        ) : (
          heading('SKILL TREE')
        )}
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
