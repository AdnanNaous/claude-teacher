export type RecentLesson = { label: string; icon: string; topic: string | null }

export type PomodoroPhase = 'idle' | 'focus' | 'break'

export type Pomodoro = {
  phase: PomodoroPhase
  // When the running phase ends (ms since epoch), or null while paused/idle.
  endsAt: number | null
  // Time left while paused, or null.
  pausedLeftMs: number | null
  // Completed focus rounds this session.
  rounds: number
}

declare module 'claude-code' {
  interface PluginState {
    teacher: {
      recent: Shaped<RecentLesson[]>
      pomodoro: Shaped<Pomodoro>
      now: number
    }
  }
}
