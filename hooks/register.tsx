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

const RIGOR_BASE =
  'Teach at university level. Be rigorous and dense: no filler, no emojis. Use precise definitions, correct terminology and formal notation where the field uses it. Prefer numbered points and short sections over prose. If something is uncertain or contested, say so.'

// What the research says works (cited so the person can check it).
const EVIDENCE =
  'Use evidence-based study methods: retrieval practice instead of rereading (the testing effect, Roediger & Karpicke 2006), spaced and interleaved practice (Cepeda et al. 2006; Rohrer & Taylor 2007), worked examples followed by faded practice, and self-explanation. Dunlosky et al. (2013) rate practice testing and distributed practice as high utility and rereading and highlighting as low utility, so make me produce answers rather than read them.'

// Real sources only.
const SOURCES =
  'When pointing to sources, name only real, well-known ones you are confident exist (the standard course textbook, OpenStax, MIT OpenCourseWare, Khan Academy, or a recognised classic in the field), say what each is best for and which chapter or lecture, and never invent titles, authors, page numbers or links. If you can search the web, check links before giving them; otherwise say they are unverified.'

const RIGOR = `${RIGOR_BASE} ${EVIDENCE} ${SOURCES}`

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

// Exam Rescue: always unlocked, for when the exam is close.
const RESCUE: Skill[] = [
  {
    id: 'rescue', name: 'Rescue plan', icon: '🚨', tier: 0, unlockAt: 1, xp: 20,
    hint: 'triage + hour-by-hour plan to the exam',
    ask: t => `${RIGOR}

EXAM RESCUE for ${about(t)}. I am short on time before a final exam. First ask me, in one short list: when the exam is, how many hours I can study before it, the exam format (multiple choice, problems, essays, open book), the syllabus or topic list, and my confidence 1-5 per topic. Then build a triage plan: rank topics by (likely exam weight x my weakness) and cut what is low-yield (80/20). Give an hour-by-hour schedule in 25-minute focus blocks with 5-minute breaks, every block built on retrieval and practice problems, not rereading. Protect sleep: no all-nighter, since sleep consolidates memory (Diekelmann & Born 2010). End each day with a 10-minute self-test on that day's topics. Keep the plan on one screen.`,
  },
  {
    id: 'pastpaper', name: 'Past paper drill', icon: '📄', tier: 0, unlockAt: 1, xp: 25,
    hint: 'paste old exam questions, find patterns, drill',
    ask: t => `${RIGOR}

Past paper drill for ${about(t)}. Ask me to paste past exam questions, practice problems or the syllabus. From them: (1) list the recurring question types with how often each appears and the marks they carry, (2) for each type give the recognition cue and the standard method in 3 lines, (3) then drill me: one question at a time, timed by marks (about 1 minute per mark), grade strictly, show the model answer, and re-ask the types I miss. If I have no past papers, write 5 realistic exam-style questions instead and say they are not from a real paper.`,
  },
  {
    id: 'highyield', name: 'High-yield sheet', icon: '⚡', tier: 0, unlockAt: 1, xp: 20,
    hint: 'the 20% that earns 80% of the marks',
    ask: t => `${RIGOR}

Make a high-yield sheet for ${about(t)}: the 20% of the material that earns most marks on a typical university exam. Sections: must-know definitions, key formulas or results (with when to use each), standard question types and the first step for each, and the top traps. One screen, maximum density. Then quiz me on it right away: 5 rapid questions, one at a time.`,
  },
  {
    id: 'sources', name: 'Best sources', icon: '📚', tier: 0, unlockAt: 1, xp: 10,
    hint: 'real textbooks, lectures and practice sets',
    ask: t => `${RIGOR}

Recommend the 3 to 5 best study sources for ${about(t)} when time is short, in priority order. For each: the exact resource (title and author, or the course and lecture number), the specific chapter, lecture or problem set to use, and why it beats the alternatives. Include at least one source of practice problems with solutions. Only list sources you are confident exist; mark anything uncertain.`,
  },
  {
    id: 'nightbefore', name: 'Night before', icon: '🌙', tier: 0, unlockAt: 1, xp: 15,
    hint: 'final review, sleep, exam-day strategy',
    ask: t => `${RIGOR}

The exam on ${about(t)} is tomorrow. Give me: (1) a 60-minute final review using only retrieval of high-yield material, no new topics, (2) a short evening checklist (materials, ID, calculator, route, alarm) and a clear cut-off time for sleep, with 7 to 9 hours because sleep helps memory consolidation, (3) an exam-day strategy: read the whole paper first, do sure marks first, budget time by marks, write something for every question, check units and signs. Then run a 10-question rapid-fire recall on the most likely exam content, one question at a time.`,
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
  green: '#7fd49a',
}

// Every drawing is 640 units wide and drawn at 640 px, so pixels stay 1:1.
const W = 640

// A chunky pixel frame (notched corners, bevel) centered on (cx, cy), size n.
const frame = (cx: number, cy: number, n: number, fill: string, edge: string, extra = '') => {
  const x = cx - n / 2
  const y = cy - n / 2
  const outer = `M${x + 2} ${y}h${n - 4}v2h2v${n - 4}h-2v2h-${n - 4}v-2h-2v-${n - 4}h2z`
  const inner = `M${x + 4} ${y + 2}h${n - 8}v2h2v${n - 8}h-2v2h-${n - 8}v-2h-2v-${n - 8}h2z`
  return (
    `<path d="${outer}" fill="${edge}"${extra}/><path d="${inner}" fill="${fill}"/>` +
    `<path d="M${x + 4} ${y + 2}h${n - 8}v2h-${n - 8}zM${x + 2} ${y + 4}h2v${n - 8}h-2z" fill="#ffffff" fill-opacity="0.10"/>` +
    `<path d="M${x + 4} ${y + n - 4}h${n - 8}v2h-${n - 8}zM${x + n - 4} ${y + 4}h2v${n - 8}h-2z" fill="#000000" fill-opacity="0.35"/>`
  )
}

const STYLE = `<style>
.flow { stroke-dasharray: 2 6; animation: flow 1.2s linear infinite; }
.pulse { animation: pulse 2.4s ease-in-out infinite; }
.blink { animation: blink 3.6s steps(2, end) infinite; }
.b2 { animation-delay: 1.2s; }
.b3 { animation-delay: 2.4s; }
.charge { animation: charge 1.6s steps(4, end) infinite; }
.colon { animation: blink 2s steps(2, end) infinite; }
@keyframes flow { to { stroke-dashoffset: -16; } }
@keyframes pulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
@keyframes blink { 0% { opacity: 0.15; } 50% { opacity: 1; } 100% { opacity: 0.15; } }
@keyframes charge { 0% { opacity: 0.4; } 100% { opacity: 1; } }
</style>`

const svgOpen = (h: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" shape-rendering="crispEdges">${STYLE}`

const backdrop = (h: number) =>
  `<defs><pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse"><rect x="0" y="0" width="1" height="1" fill="${C.grid}"/></pattern></defs>` +
  `<rect x="0" y="0" width="${W}" height="${h}" fill="${C.bg}"/>` +
  `<rect x="0" y="0" width="${W}" height="${h}" fill="url(#dots)"/>` +
  `<path d="M4 0h${W - 8}v2h-${W - 8}zM4 ${h - 2}h${W - 8}v2h-${W - 8}zM0 4h2v${h - 8}h-2zM${W - 2} 4h2v${h - 8}h-2zM2 2h2v2h-2zM${W - 4} 2h2v2h-2zM2 ${h - 4}h2v2h-2zM${W - 4} ${h - 4}h2v2h-2z" fill="${C.gold}" fill-opacity="0.35"/>`

const stars = (pts: [number, number][]) =>
  pts
    .map(([x, y], i) => `<rect class="blink${i % 3 === 1 ? ' b2' : i % 3 === 2 ? ' b3' : ''}" x="${x}" y="${y}" width="2" height="2" fill="${i % 2 ? C.gold : C.ink}"/>`)
    .join('')

// Segmented pixel bar.
const pixelBar = (x: number, y: number, segs: number, segW: number, h: number, filled: number, charge: boolean) => {
  let out = ''
  for (let i = 0; i < segs; i++) {
    const sx = x + i * (segW + 2)
    if (i < filled) {
      out += `<rect x="${sx}" y="${y}" width="${segW}" height="${h}" fill="${C.goldDeep}"/><rect x="${sx}" y="${y}" width="${segW}" height="${Math.ceil(h / 2.5)}" fill="${C.gold}"/><rect x="${sx}" y="${y}" width="2" height="2" fill="${C.goldLight}"/>`
    } else if (charge && i === filled) {
      out += `<rect class="charge" x="${sx}" y="${y}" width="${segW}" height="${h}" fill="${C.violetDeep}"/>`
    } else {
      out += `<rect x="${sx}" y="${y}" width="${segW}" height="${h}" fill="${C.dimmer}"/>`
    }
  }
  return out
}

const HUD_H = 112

const hud = (p: Progress) => {
  const lv = levelOf(p.xp)
  const segs = 30
  const filled = lv.isMax ? segs : Math.floor((lv.into / lv.need) * segs)
  const xpText = lv.isMax ? `${p.xp} XP  MAX` : `${lv.into}/${lv.need} XP`
  const toNext = lv.isMax ? 'MAX RANK' : `${lv.need - lv.into} XP TO ${(LEVELS[lv.level]?.name ?? '').toUpperCase()}`
  return `${svgOpen(HUD_H)}${backdrop(HUD_H)}
${frame(58, 56, 72, '#1a1524', C.gold, ' class="pulse"')}
${pixelLabel('LEVEL', 58, 30, 1, C.goldDeep)}
${pixelLabel(String(lv.level), 58, 42, 4, C.gold)}
${pixelLeft(lv.name, 114, 22, 3, C.ink)}
${pixelLeft(xpText, 114, 52, 1, C.dim)}
${pixelBar(114, 66, segs, 14, 12, filled, !lv.isMax)}
${pixelLeft(toNext, 114, 86, 1, C.violet)}
${sprite('star', W - 86, 20, 1, C.gold, C.goldLight)}
${pixelLeft(`${p.achievements.length}/${ACHIEVEMENTS.length}`, W - 72, 22, 1, C.ink)}
${pixelLeft(`${p.xp} XP`, W - 72, 34, 1, C.dim)}
${stars([[W - 30, 50], [W - 54, 94], [96, 100]])}
</svg>`
}

// Horizontal skill tree: tiers run left to right, light flows rightward.
const TREE_H = 250

const tree = (p: Progress) => {
  const lv = levelOf(p.xp)
  const N = 36
  const colX = [74, 196, 318, 440, 566]
  const rowY = [70, 166]
  type Node = { s: Skill; x: number; y: number; state: 'mastered' | 'open' | 'next' | 'locked' }
  const nodes: Record<string, Node> = {}
  for (let tier = 1; tier <= 5; tier++) {
    const row = SKILLS.filter(s => s.tier === tier)
    row.forEach((s, i) => {
      const x = colX[tier - 1]!
      const y = row.length === 1 ? Math.round((rowY[0]! + rowY[1]!) / 2) : rowY[i]!
      const open = lv.level >= s.unlockAt
      const state = open ? ((p.used[s.id] ?? 0) > 0 ? 'mastered' : 'open') : s.unlockAt === lv.level + 1 ? 'next' : 'locked'
      nodes[s.id] = { s, x, y, state }
    })
  }

  let links = ''
  for (const child of Object.values(nodes)) {
    for (const pid of PARENTS[child.s.id] ?? []) {
      const par = nodes[pid]!
      const x0 = par.x + N / 2 + 6
      const x1 = child.x - N / 2 - 6
      const mid = Math.round((x0 + x1) / 2)
      const d = `M${x0} ${par.y}H${mid}V${child.y}H${x1}`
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
    const isOpen = n.state === 'mastered' || n.state === 'open'
    if (isOpen) {
      body += `<rect class="pulse" x="${n.x - N / 2 - 4}" y="${n.y - N / 2 - 4}" width="${N + 8}" height="${N + 8}" fill="none" stroke="${C.gold}" stroke-width="1" stroke-dasharray="2 2"/>`
      body += frame(n.x, n.y, N, n.state === 'mastered' ? '#3a2d14' : '#1d1828', n.state === 'mastered' ? C.gold : C.goldDeep)
      body += sprite(s.id, n.x - 9, n.y - 11, 2, n.state === 'mastered' ? C.goldLight : C.gold, n.state === 'mastered' ? C.gold : '#6d5a2a')
      for (let i = 0; i < 3; i++) {
        body += `<rect x="${n.x - 7 + i * 5}" y="${n.y + 10}" width="3" height="3" fill="${i < Math.min(3, used) ? C.goldLight : '#3b3322'}"/>`
      }
    } else if (n.state === 'next') {
      body += frame(n.x, n.y, N, '#15121c', C.violet, ' class="pulse"')
      body += sprite('lock', n.x - 9, n.y - 10, 2, C.violet, C.violetDeep)
    } else {
      body += frame(n.x, n.y, N, '#110f17', C.dimmer)
      body += sprite('lock', n.x - 9, n.y - 10, 2, '#3d3650', '#211d2c')
    }
    body += pixelLabel(s.name, n.x, n.y + N / 2 + 7, 1, isOpen ? C.ink : n.state === 'next' ? C.violet : C.dim)
    const sub = isOpen ? `+${s.xp} XP` : n.state === 'next' ? `LV ${s.unlockAt} . ${lv.need - lv.into} XP` : `LV ${s.unlockAt}`
    body += pixelLabel(sub, n.x, n.y + N / 2 + 17, 1, isOpen ? C.goldDeep : n.state === 'next' ? C.violetDeep : C.dimmer)
  }

  let marks = ''
  colX.forEach((x, i) => {
    marks += pixelLabel(`TIER ${i + 1}`, x, 20, 1, lv.level >= i + 1 ? C.goldDeep : C.dimmer)
  })

  return `${svgOpen(TREE_H)}${backdrop(TREE_H)}
${marks}
${stars([[20, 40], [620, 30], [140, 230], [500, 120], [620, 220]])}
${links}
${body}
</svg>`
}

// Focus timer (left) and session quests (right).
const STATS_H = 140

const stats = (p: Progress, pomo: Pomodoro, left: number, phaseName: string, isRunning: boolean) => {
  const length = phaseLength(pomo)
  const segs = 25
  const done = pomo.phase === 'idle' ? 0 : Math.floor(((length - left) / length) * segs)
  const clock = mmss(left)
  const [mm, ss] = clock.split(':')
  const s = 5
  const digitsX = 26
  let out = `${svgOpen(STATS_H)}${backdrop(STATS_H)}`
  out += pixelLeft('FOCUS', 26, 18, 1, C.dim)
  out += pixelLeft(`${phaseName}${!isRunning && pomo.phase !== 'idle' ? ' . PAUSED' : ''}`, 70, 18, 1, pomo.phase === 'break' ? C.green : C.goldDeep)
  out += pixelLeft(mm!, digitsX, 36, s, C.ink)
  out += pixelLeft(':', digitsX + 2 * 6 * s - s, 36, s, C.gold, isRunning ? ' class="colon"' : '')
  out += pixelLeft(ss!, digitsX + 3 * 6 * s - 2 * s, 36, s, C.ink)
  out += pixelBar(26, 84, segs, 8, 8, done, isRunning)
  out += pixelLeft(`ROUNDS ${pomo.rounds}   +${FOCUS_XP} XP EACH`, 26, 104, 1, C.dim)
  out += `<rect x="318" y="16" width="2" height="${STATS_H - 32}" fill="${C.dimmer}"/>`
  out += pixelLeft('QUESTS', 340, 18, 1, C.dim)
  QUESTS.forEach((q, i) => {
    const v = Math.min(q.goal, q.value(p, pomo.rounds))
    const y = 36 + i * 32
    const ok = v >= q.goal
    out += `<rect x="340" y="${y}" width="8" height="8" fill="${ok ? C.gold : 'none'}" stroke="${ok ? C.gold : C.dim}"/>`
    out += pixelLeft(q.name, 356, y + 1, 1, ok ? C.goldLight : C.ink)
    out += pixelBar(356, y + 13, q.goal, Math.floor(200 / q.goal) - 2, 5, v, false)
    out += pixelLeft(`${v}/${q.goal}`, 572, y + 12, 1, ok ? C.gold : C.dim)
  })
  return out + '</svg>'
}

// Achievement badges.
const BADGES_H = 112

const badges = (p: Progress) => {
  let out = `${svgOpen(BADGES_H)}${backdrop(BADGES_H)}`
  out += pixelLeft(`ACHIEVEMENTS ${p.achievements.length}/${ACHIEVEMENTS.length}`, 26, 14, 1, C.dim)
  const step = (W - 40) / ACHIEVEMENTS.length
  ACHIEVEMENTS.forEach((a, i) => {
    const cx = Math.round(20 + step * i + step / 2)
    const got = p.achievements.includes(a.id)
    out += frame(cx, 52, 34, got ? '#3a2d14' : '#110f17', got ? C.gold : C.dimmer, got ? ' class="pulse"' : '')
    out += got ? sprite('star', cx - 9, 43, 2, C.gold, C.goldLight) : sprite('lock', cx - 9, 42, 2, '#3d3650', '#211d2c')
    out += pixelLabel(a.name, cx, 76, 1, got ? C.ink : C.dim)
  })
  return out + '</svg>'
}

// Exam Rescue banner: urgent amber-red strip.
const RESCUE_H = 44

const rescueBanner = () =>
  `${svgOpen(RESCUE_H)}<rect x="0" y="0" width="${W}" height="${RESCUE_H}" fill="#140a0c"/>` +
  `<rect x="0" y="0" width="${W}" height="${RESCUE_H}" fill="url(#dots)"/>` +
  `<defs><pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse"><rect x="0" y="0" width="1" height="1" fill="#2a1418"/></pattern></defs>` +
  `<path d="M4 0h${W - 8}v2h-${W - 8}zM4 ${RESCUE_H - 2}h${W - 8}v2h-${W - 8}zM0 4h2v${RESCUE_H - 8}h-2zM${W - 2} 4h2v${RESCUE_H - 8}h-2z" fill="#e0574f" fill-opacity="0.55"/>` +
  `<rect class="blink" x="22" y="18" width="8" height="8" fill="#ff6b5e"/>` +
  pixelLeft('EXAM RESCUE', 40, 15, 2, '#ffb4a8') +
  pixelLeft('ALWAYS UNLOCKED . RETRIEVAL . SPACING . SLEEP RESEARCH', 196, 19, 1, '#9c6a66') +
  '</svg>'

// The most useful next step, given progress and the timer.
type NextMove = { text: string; skill?: Skill; focus?: boolean }

const nextMove = (p: Progress, pomo: Pomodoro): NextMove => {
  const lv = levelOf(p.xp)
  const open = SKILLS.filter(s => lv.level >= s.unlockAt)
  if (total(p) === 0) {
    return { text: 'Start: Exam rescue plan  +20 XP', skill: RESCUE[0] }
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
    const ready = [RESCUE[0]!, ...SKILLS.filter(s => lv.level >= s.unlockAt).slice(-1)]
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
    // Pixel art on the apps; a compact text version in the terminal and editor.
    const drawsArt = e.surface === 'desktop' || e.surface === 'mobile'
    const Svg = drawsArt && 'Svg' in elements ? elements.Svg : undefined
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
    const unlocked = SKILLS.filter(s => lv.level >= s.unlockAt)
    const toggleFocus = () => (isRunning ? pomoPause($) : pomoStart($))
    const focusLabel = isRunning ? '❚❚ Pause' : pomo.phase === 'idle' ? '▶ Start focus' : '▶ Resume'

    // Minimized form.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column" gap={1}>
          <Text weight="semibold">
            ⚔ Lv {lv.level} {lv.name}
          </Text>
          <Text dimColor tabular>
            {phaseName} {mmss(left)}
          </Text>
          <Button key="focus" onPress={toggleFocus}>
            {focusLabel}
          </Button>
        </Box>
      )
    }

    const rescueButtons = (
      <Box flexDirection="row" flexWrap="wrap" gap={1} justifyContent="center">
        {RESCUE.map(r => (
          <Button key={`rescue-${r.id}`} variant="secondary" onPress={() => useSkill($, r)}>
            {r.icon} {r.name}
          </Button>
        ))}
      </Box>
    )

    const skillButtons = (
      <Box flexDirection="row" flexWrap="wrap" gap={1} justifyContent="center">
        {unlocked.map(s => (
          <Button key={`skill-${s.id}`} variant="secondary" onPress={() => useSkill($, s)}>
            {s.icon} {s.name}
          </Button>
        ))}
      </Box>
    )

    const focusButtons = (
      <Box flexDirection="row" gap={1} justifyContent="center">
        <Button key="go" variant="primary" onPress={toggleFocus}>
          {focusLabel}
        </Button>
        <Button key="reset" variant="secondary" onPress={() => pomoReset($)}>
          ↺ Reset
        </Button>
      </Box>
    )

    // Surfaces without SVG (terminal, VS Code): a compact text version.
    if (!Svg) {
      return (
        <Box flexDirection="column" gap={1}>
          <Text weight="semibold">
            ⚔ Lv {lv.level} {lv.name} · {lv.isMax ? `${p.xp} XP` : `${lv.into}/${lv.need} XP`}
          </Text>
          <Button key="next" variant="primary" onPress={() => (move.focus ? pomoStart($) : move.skill ? useSkill($, move.skill) : undefined)}>
            ▶ {move.text}
          </Button>
          <Text size="caption" weight="semibold" dimColor>
            EXAM RESCUE
          </Text>
          {rescueButtons}
          <Text size="caption" weight="semibold" dimColor>
            SKILLS
          </Text>
          {skillButtons}
          <Text dimColor size="footnote">
            Next unlock:{' '}
            {SKILLS.filter(s => s.unlockAt === lv.level + 1)
              .map(s => s.name)
              .join(', ') || 'all unlocked'}
          </Text>
          <Text size="caption" weight="semibold" dimColor>
            FOCUS
          </Text>
          <Text tabular>
            {mmss(left)} {phaseName} · rounds {pomo.rounds}
          </Text>
          {focusButtons}
          <Text size="caption" weight="semibold" dimColor>
            QUESTS
          </Text>
          {QUESTS.map(q => {
            const v = Math.min(q.goal, q.value(p, pomo.rounds))
            return (
              <Text key={q.name}>
                {v >= q.goal ? '✓' : '○'} {q.name} {v}/{q.goal}
              </Text>
            )
          })}
          <Text dimColor size="footnote">
            Achievements {p.achievements.length}/{ACHIEVEMENTS.length}
          </Text>
        </Box>
      )
    }

    return (
      <Box flexDirection="column" alignItems="center" gap={1}>
        <Svg source={hud(p)} alt={`Level ${lv.level} ${lv.name}, ${p.xp} XP`} width={W} height={HUD_H} isInteractive />

        <Button key="next" variant="primary" onPress={() => (move.focus ? pomoStart($) : move.skill ? useSkill($, move.skill) : undefined)}>
          ▶ {move.text}
        </Button>
        <Text dimColor size="footnote">
          Type a topic in the message box first, or leave it empty for the current subject.
        </Text>

        <Svg source={rescueBanner()} alt="Exam Rescue: always unlocked" width={W} height={RESCUE_H} isInteractive />
        {rescueButtons}

        <Svg source={tree(p)} alt="Skill tree: unlocked skills glow gold, locked ones show a padlock and their level" width={W} height={TREE_H} isInteractive />
        {skillButtons}

        <Svg source={stats(p, pomo, left, phaseName, isRunning)} alt={`Focus ${mmss(left)} ${phaseName}; quests`} width={W} height={STATS_H} isInteractive />
        {focusButtons}

        <Svg source={badges(p)} alt={`Achievements ${p.achievements.length} of ${ACHIEVEMENTS.length}`} width={W} height={BADGES_H} isInteractive />

        {p.log.slice(0, 3).map((line: string, i: number) => (
          <Text key={`log-${i}`} size="footnote" dimColor={i > 0} wrap="truncate-end">
            {line}
          </Text>
        ))}
      </Box>
    )
  })
}
