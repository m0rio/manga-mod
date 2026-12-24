export type AgentStatus = 'running' | 'done' | 'failed'

/** サブエージェント1体の記録。 */
export type AgentRun = {
  id: string
  agentId?: string
  /** 起動した側のエージェントの agentId。メインが起動したものには無い。 */
  parentAgentId?: string
  /** 起動した順の番号。ファイルの行の丸数字と対になる。 */
  n: number
  type: string
  description: string
  model: string
  status: AgentStatus
  startedAt: number
  endedAt?: number
  /** ツールを呼んだ回数。 */
  tools: number
  /** いまの動き（最後に呼んだツールと対象）。 */
  doing: string
  /** 最後にツールを呼んだ時刻。キャラクターの一撃の起点になる。 */
  struckAt?: number
}

export type FileState = 'read' | 'edit' | 'new'

/** 触ったファイル1つの記録。 */
export type FileTouch = {
  path: string
  state: FileState
  /** 書き込んだ回数。 */
  edits: number
  added: number
  removed: number
  /** 触った者。'主' はメイン（画面には出さない）、数字は AgentRun.n。 */
  by: string[]
  /** 最後に触った時刻。 */
  at: number
  /** 最後の出来事。演出の種類を決める。 */
  last: 'read' | 'write'
  /** 書き込みの最中。 */
  isBusy: boolean
}

export type Panel = {
  /** このセッションで一度、自動で開いたか。 */
  hasAutoOpened: boolean
  /** 作業フォルダ。ファイルの木の根。 */
  root: string
  /** 次のエージェントに振る番号の元。 */
  seq: number
  /** エージェントの木を、7体でたたまずにすべて見せるか。無いときはたたむ。 */
  isExpanded?: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'manga-mod': {
      agents: Shaped<AgentRun[]>
      files: Shaped<FileTouch[]>
      panel: Shaped<Panel>
      now: number
    }
  }
}
