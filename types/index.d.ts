export type PomodoroPhase = 'idle' | 'focus' | 'break'

export type Pomodoro = {
  phase: PomodoroPhase
  // When the running phase ends (ms since epoch), or null while paused/idle.
  endsAt: number | null
  // Time left while paused, or null.
  pausedLeftMs: number | null
  // Completed focus rounds this chat.
  rounds: number
}

// RPG progress for this chat only.
export type Progress = {
  // True once /teacher was used in this chat: shows the row above the prompt.
  isActive: boolean
  xp: number
  // How many times each skill was used, by skill id.
  used: Record<string, number>
  // Distinct topics studied.
  topics: string[]
  // Achievement ids unlocked.
  achievements: string[]
  // Last few actions, newest first.
  log: string[]
}

declare module 'claude-code' {
  interface PluginState {
    teacher: {
      progress: Shaped<Progress>
      pomodoro: Shaped<Pomodoro>
      now: number
    }
  }
}
