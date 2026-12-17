const KEY = 'abillion.flowTarget'

export interface FlowTarget {
  projectId: number
  projectName: string
  flowId: number
  flowName: string
  nodeId?: number | null
  nodeName?: string | null
}

export function readFlowTarget(): FlowTarget | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as FlowTarget
    if (!parsed?.flowId || !parsed?.projectId) return null
    return parsed
  } catch {
    return null
  }
}

export function writeFlowTarget(target: FlowTarget) {
  localStorage.setItem(KEY, JSON.stringify(target))
}

export function clearFlowTarget() {
  localStorage.removeItem(KEY)
}
