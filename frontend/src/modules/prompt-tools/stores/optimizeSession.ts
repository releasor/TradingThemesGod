import type { FrameworkId } from '@/modules/prompt-tools/domain/frameworks'

export type OptimizeSession = {
  source: string
  smartOn: boolean
  frameworks: FrameworkId[]
  extraGoal: string
  result: string
  runId: number | null
  versions: { text: string; label: string }[]
  versionIndex: number
  instruction: string
  error: string | null
  lastAction: { kind: 'optimize' } | { kind: 'iterate'; instruction: string } | null
  compareMode: 'off' | 'prev' | 'source'
  testMessage: string
  testOutputs: { a: string; b: string } | null
  showingResult: boolean
}

let session: OptimizeSession | null = null

export function readOptimizeSession() {
  return session
}

export function writeOptimizeSession(next: OptimizeSession) {
  session = next
}

export function clearOptimizeSession() {
  session = null
}
