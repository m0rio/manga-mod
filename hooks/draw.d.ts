import type { AgentRun, FileTouch } from '../types'

export type Drawn = { source: string; height: number; alt: string }

export type TreeRow =
  | { kind: 'dir'; depth: number; name: string }
  | { kind: 'file'; depth: number; name: string; file: FileTouch }

export declare const C: Record<'card' | 'ink' | 'dim' | 'soft' | 'line' | 'pri' | 'acc' | 'track' | 'bad' | 'good', string>

export declare function esc(text: unknown): string
export declare function textWidth(text: string, px: number): number
export declare function fit(text: string, px: number, max: number): string
export declare function fmtTime(ms: number): string
export declare function shortModel(model: string): string
export declare function treeRows(files: readonly FileTouch[], root: string): TreeRow[]
export declare function agentTree(agents: readonly AgentRun[]): { agent: AgentRun; depth: number; parent: AgentRun | undefined }[]
/** その一手が、どんな見せ場か。覚醒（闘気が立つ回）、必殺技（10 手ごと）、いつもの一撃。W は当たるまでの溜めの秒。 */
export declare function beatOf(agent: Pick<AgentRun, 'tools'>): { kind: 'strike' | 'special' | 'awaken'; W: number; level: number }
export declare function trunksOf(rows: readonly { depth: number }[]): boolean[][]
export declare function agentsPages(width: number, agents: readonly AgentRun[], at: number, isOpen?: boolean): { pages: Drawn[]; total: number; canFold: boolean }
export declare function agentsKoma(width: number, agents: readonly AgentRun[], at: number): Drawn
export declare function filesKoma(width: number, files: readonly FileTouch[], root: string, at: number): Drawn
export declare function glance(width: number, agents: readonly AgentRun[], files: readonly FileTouch[]): Drawn
export declare function plainLines(agents: readonly AgentRun[], files: readonly FileTouch[], root: string, at: number, isOpen?: boolean): string[]
