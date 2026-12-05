export type FlowEvent = {
  ts: string
  feature?: string
  phase?: string
  step?: string
  event?: string
  note?: string
  resource?: string
  who?: string
  wait_ms?: number
  held_ms?: number
  kind?: string
  selection?: string
  start?: string
  end?: string
  result?: string
  passed?: number
  failed?: number
  skipped?: number
}

export type FlowFeature = {
  id: string
  title: string
  status: string
  order: number
  created?: string
  approvedAt?: string
  fixAttempts?: number
  fixLimit?: number
  reworkRound?: number
}

export type FlowSnapshot = {
  found: boolean
  root?: string
  reworkLimit?: number
  error?: string
  activeId?: string
  currentStep?: string
  next?: string
  updated?: string
  waiting: { item: string; who: string; what: string }[]
  log: { date: string; event: string }[]
  features: FlowFeature[]
  events: FlowEvent[]
}

declare module 'claude-code' {
  interface PluginState {
    jd: { flowSnapshot: Shaped<FlowSnapshot>; flowRoot: string; flowFrame: number }
  }
}
