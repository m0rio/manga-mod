import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ThemeSetArgs } from 'claude-code'

import type { AgentRun, FileTouch, Panel } from '../types'
import { agentsPages, filesKoma, glance, plainLines } from './draw.js'
import { makeColors } from './make-colors.js'

// 漫画のコマで、サブエージェントの実行状況と、触ったファイルの編集状態を見せる。
// 絵は draw.js が SVG に組み立てる（サブエージェントのキャラクターは chars.js）。ここは出来事を記録して、描き直しを頼むだけ。

const PLUGIN = 'manga-mod'
const PANE = 'manga-koma'
const TITLE = '漫画のコマ'
const MAIN = '主'
const OTHER = '別'
/** 演出が終わるまでの時間。この間は1秒ごとに描き直す。 */
const FX_MS = 3000

const agents = atom({ plugin: 'manga-mod', key: 'agents' } as const, [], { shape: 'agents-1' })
const files = atom({ plugin: 'manga-mod', key: 'files' } as const, [], { shape: 'files-1' })
const panel = atom({ plugin: 'manga-mod', key: 'panel' } as const, { hasAutoOpened: false, root: '', seq: 0 }, { shape: 'panel-1' })
const now = atom({ plugin: 'manga-mod', key: 'now' } as const, 0)

// ───────── 配色: Sakuga VFX の白い紙、墨、すみれ色の線、ピンクの差し色 ─────────

const INK = '#1d1a4a'

const { theme } = makeColors({
  label: 'Manga mod',
  only: 'light',
  roles: { accent: '#5a4fd8', danger: '#e0325a', success: '#1f9363', warning: '#b97a00', pro: '#ff5fa8' },
  light: {
    gray: {
      anchors: {
        'surface-0': '#f7f6ff',
        'surface-1': '#fbfaff',
        'surface-2': '#ffffff',
        'text-primary': INK,
        'text-secondary': '#474381',
        'text-muted': '#625d99',
      },
    },
  },
})

const BASE: ThemeSetArgs = { colors: theme }

// 自分の発言は、墨の枠と、右下へずれたラベンダーの影の付いた札にする。
const LOOK: ThemeSetArgs = {
  ...BASE,
  style: {
    Heading: { fontWeight: 'bold' },
    UserMessage: {
      color: INK,
      backgroundColor: '#ffffff',
      borderColor: INK,
      borderWidth: 3,
      radius: 15,
      paddingX: 14,
      paddingY: 10,
      shadow: { x: 6, y: 7, blur: 0, color: '#b8b3ff' },
    },
  },
}

// ───────── 出来事から記録へ ─────────

type Target = { path: string; kind: 'read' | 'write' }

/** 編集系ツールの結果のうち、ここで読む部分。 */
type WriteRecord = {
  type?: unknown
  content?: unknown
  staged?: unknown
  structuredPatch?: unknown
}

const baseName = (path: string) => path.split('/').filter(Boolean).at(-1) ?? path

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

const stringField = (e: object, key: string): string | undefined => {
  const value: unknown = (e as Record<string, unknown>)[key]

  return typeof value === 'string' && value !== '' ? value : undefined
}

/** ツール呼び出しが触るファイル。読むだけか、書くか。 */
const targetOf = (e: { tool: string }, root: string): Target | undefined => {
  const kind = e.tool === 'Read' ? 'read' : e.tool === 'Edit' || e.tool === 'Write' || e.tool === 'NotebookEdit' ? 'write' : undefined
  const raw = stringField(e, e.tool === 'NotebookEdit' ? 'notebook_path' : 'file_path')

  if (kind === undefined || raw === undefined) {
    return undefined
  }

  return { kind, path: raw.startsWith('/') || root === '' ? raw : `${root.replace(/\/+$/, '')}/${raw}` }
}

/** 「いまの動き」に出す短い一言。 */
const doingOf = (e: { tool: string }): string => {
  const tool = e.tool.startsWith('mcp__') ? (e.tool.split('__').at(-1) ?? e.tool) : e.tool
  const path = stringField(e, 'file_path') ?? stringField(e, 'notebook_path') ?? stringField(e, 'path')
  const detail =
    path !== undefined
      ? baseName(path)
      : (stringField(e, 'command') ?? stringField(e, 'pattern') ?? stringField(e, 'query') ?? stringField(e, 'description') ?? '')

  return clip(`${tool} ${detail.replace(/\s+/g, ' ')}`.trim(), 60)
}

/** 差分から、増えた行と減った行を数える。 */
const countLines = (record: WriteRecord): { added: number; removed: number } => {
  let added = 0
  let removed = 0
  const hunks: unknown[] = Array.isArray(record.structuredPatch) ? record.structuredPatch : []

  for (const hunk of hunks) {
    const lines: unknown = (hunk as { lines?: unknown } | null)?.lines

    for (const line of Array.isArray(lines) ? lines : []) {
      if (typeof line === 'string' && line.startsWith('+')) {
        added += 1
      } else if (typeof line === 'string' && line.startsWith('-')) {
        removed += 1
      }
    }
  }
  // 新しく作ったファイルは差分が空なので、中身の行数を増えた行とする。
  if (hunks.length === 0 && record.type === 'create' && typeof record.content === 'string' && record.content !== '') {
    added = record.content.replace(/\n$/, '').split('\n').length
  }

  return { added, removed }
}

const without = (list: readonly string[], item: string) => list.filter(one => one !== item)

/** 記録の失敗でツールやエージェントを止めない。 */
const safe = async ($: EngineInterface, what: string, work: () => Promise<void>) => {
  try {
    await work()
  } catch (error) {
    $.ui.log(`${PLUGIN}: ${what}: ${String(error)}`)
  }
}

const stamp = async ($: EngineInterface) => {
  const at = await $.clock.now()

  await update($, now, () => at)

  return at
}

/** セッションで最初の出来事のときに、一度だけパネルを開く。 */
const autoOpen = async ($: EngineInterface) => {
  const current: Panel = await read($, panel)

  if (current.hasAutoOpened) {
    return
  }
  await update($, panel, prev => ({ ...prev, hasAutoOpened: true }))
  void $.ui.open({ id: PANE, title: TITLE })
}

/** だれが触ったかの札。メインは「主」（画面には出さない）、サブエージェントは起動順の番号。 */
const labelOf = async ($: EngineInterface, agentId: string | undefined) => {
  if (agentId === undefined) {
    return MAIN
  }

  const list: AgentRun[] = await read($, agents)
  const run = list.find(a => a.agentId === agentId)

  return run === undefined ? OTHER : String(run.n)
}

/** 止まっていたエージェントが動き出した。止まっていた間は経過時間に数えない。 */
const revive = (a: AgentRun, at: number): AgentRun => {
  if (a.status === 'running') {
    return a
  }

  const { endedAt, ...rest } = a

  return { ...rest, status: 'running', startedAt: at - Math.max(0, (endedAt ?? at) - a.startedAt), doing: '' }
}

/** 一覧に1体足す。番号は、足すその場で決める。同時に起動したエージェントが同じ番号にならないようにする。 */
const enlist = async ($: EngineInterface, fresh: Omit<AgentRun, 'n'>) => {
  const current: Panel = await read($, panel)
  let n = current.seq + 1

  await update($, agents, prev => {
    if (prev.some(a => a.id === fresh.id)) {
      return prev
    }
    n = Math.max(current.seq, ...prev.map(a => a.n)) + 1

    return [...prev, { ...fresh, n }].slice(-200)
  })
  await update($, panel, prev => ({ ...prev, seq: Math.max(prev.seq, n) }))
}

/**
 * 記録に無いエージェントが動いていたら、エンジンの一覧から引き取って載せる。
 * mod を読み込む前に起動したものや、起動の出来事を聞けなかったものが、ここで載る。
 */
const adopt = async ($: EngineInterface, agentId: string, at: number) => {
  const list: AgentRun[] = await read($, agents)

  if (list.some(a => a.agentId === agentId)) {
    return
  }

  const info = (await $.agent.list()).find(a => a.id === agentId)

  if (info === undefined) {
    return
  }
  await enlist($, {
    id: agentId,
    agentId,
    ...(info.parentId === undefined ? {} : { parentAgentId: info.parentId }),
    type: info.type,
    description: clip(info.description, 80),
    model: info.model ?? '',
    status: 'running',
    startedAt: Math.min(at, info.startTime > 0 ? info.startTime : at),
    tools: 0,
    doing: '',
  })
  await autoOpen($)
}

const latestOf = (list: readonly AgentRun[], touched: readonly FileTouch[]) =>
  Math.max(0, ...list.map(a => a.endedAt ?? a.startedAt), ...touched.map(file => file.at))

export const register: Register = on => {
  let isTicking = false

  on('session.start', async ($, e, next) => {
    try {
      await $.theme.set(LOOK)
    } catch (error) {
      $.ui.log(`${PLUGIN}: ${String(error)}`)
      await safe($, 'theme', async () => {
        await $.theme.set(BASE)
      })
    }

    await safe($, 'session.start', async () => {
      await $.command.register({
        name: 'manga',
        description: '漫画のコマのパネルを開く・閉じる（/manga clear で記録を消す）',
      })
      await update($, panel, prev => ({ ...prev, root: e.cwd }))

      // 前の実行から残った「実行中」を、エンジンの一覧と突き合わせる。
      // 動いている・待っているものは残す。終わっていたものは完了、一覧に無いものと失敗は中断にする。
      const listed = new Map((await $.agent.list()).map(a => [a.id, a.status]))
      const at = await $.clock.now()

      await update($, agents, list =>
        list.map((a): AgentRun => {
          if (a.status !== 'running') {
            return a
          }

          const status = a.agentId === undefined ? undefined : listed.get(a.agentId)

          if (status === 'running' || status === 'pending' || status === 'waiting') {
            return a
          }

          return { ...a, status: status === 'completed' || status === 'idle' ? 'done' : 'failed', endedAt: at }
        }),
      )
      await update($, files, list => list.map((file): FileTouch => (file.isBusy ? { ...file, isBusy: false } : file)))
    })

    // 動いている間と、演出が終わるまでの間だけ、1秒ごとに描き直す。静かなときは何もしない。
    // session.start は同じ読み込みの中で何度か来ることがある。時計は1つだけ回す。
    if (isTicking) {
      return next(e)
    }
    isTicking = true

    let ticks = 0

    $.clock.every(1000, async () => {
      const list: AgentRun[] = await read($, agents)
      const touched: FileTouch[] = await read($, files)
      const shown: number = await read($, now)

      // 終わりの出来事を聞き逃しても「実行中」のまま残さない。3秒ごとに、エンジンの一覧で確かめる。
      // 手もとでループを回さない遠隔のエージェントは、ここでしか終わりが分からない。
      if (++ticks % 3 === 0 && list.some(a => a.status === 'running')) {
        await safe($, 'agent.list', async () => {
          const ended = new Map(
            (await $.agent.list()).flatMap((a): [string, AgentRun['status']][] =>
              a.status === 'completed' ? [[a.id, 'done']] : a.status === 'failed' || a.status === 'killed' ? [[a.id, 'failed']] : [],
            ),
          )

          if (list.some(a => a.status === 'running' && a.agentId !== undefined && ended.has(a.agentId))) {
            const at = await $.clock.now()

            await update($, agents, prev =>
              prev.map((a): AgentRun => {
                const status = a.status === 'running' && a.agentId !== undefined ? ended.get(a.agentId) : undefined

                return status === undefined ? a : { ...a, status, endedAt: at }
              }),
            )
          }
        })
      }
      const isLive = list.some(a => a.status === 'running') || touched.some(file => file.isBusy) || shown < latestOf(list, touched) + FX_MS

      if (isLive) {
        await stamp($)
      }
    })

    return next(e)
  })

  on('command.run', { command: 'manga' }, async ($, e) => {
    if (e.args.trim() === 'clear') {
      await update($, agents, list => list.filter(a => a.status === 'running'))
      await update($, files, list => list.filter(file => file.isBusy))
      await stamp($)

      return { text: '漫画のコマの記録を消した。' }
    }

    const isOpen = (await $.ui.panes()).some(pane => pane.id === PANE)

    if (isOpen) {
      await $.ui.close({ id: PANE })

      return { text: '漫画のコマを閉じた。' }
    }
    await update($, panel, prev => ({ ...prev, hasAutoOpened: true }))
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: '漫画のコマを開いた。' }
  })

  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)

    if (started.deny !== undefined) {
      return started
    }

    await safe($, 'agent.spawn', async () => {
      const at = await $.clock.now()
      const id = started.agentId ?? e.resume?.agentId

      // id が無いのは、ほかの mod が起動を肩代わりして、エンジンが何も起動しなかったとき。
      // 載せると終わりを聞けず「実行中」のまま残るので、載せない。
      if (id === undefined) {
        return
      }

      const list: AgentRun[] = await read($, agents)

      if (list.some(a => a.id === id)) {
        await update($, agents, prev => prev.map(a => (a.id === id ? revive(a, at) : a)))
      } else {
        await enlist($, {
          id,
          agentId: id,
          ...(e.parentAgentId === undefined ? {} : { parentAgentId: e.parentAgentId }),
          type: e.subagentType,
          description: clip(e.description, 80),
          model: started.model,
          status: 'running',
          startedAt: at,
          tools: 0,
          doing: '',
        })
      }
      await update($, now, () => at)
      await autoOpen($)
    })

    return started
  }).catch((_$, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    const who = e.agentId

    if (who !== undefined) {
      await safe($, 'turn.start', async () => {
        const list: AgentRun[] = await read($, agents)
        const at = await $.clock.now()

        if (!list.some(a => a.agentId === who)) {
          await adopt($, who, at)
          await update($, now, () => at)
        } else if (list.some(a => a.agentId === who && a.status !== 'running')) {
          await update($, agents, prev => prev.map(a => (a.agentId === who ? revive(a, at) : a)))
          await update($, now, () => at)
        }
      })
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const who = e.agentId

    if (who !== undefined) {
      await safe($, 'turn.complete', async () => {
        const at = await $.clock.now()

        await update($, agents, list =>
          list.map((a): AgentRun => (a.agentId === who ? { ...a, status: e.reason === 'answer' ? 'done' : 'failed', endedAt: at } : a)),
        )
        await update($, now, () => at)
      })
    }

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const who = e.agentId
    let target: Target | undefined
    let by = MAIN

    await safe($, 'tool.call', async () => {
      const current: Panel = await read($, panel)
      const found = targetOf(e, current.root)

      if (who === undefined && found === undefined) {
        return
      }

      const at = await $.clock.now()

      if (who !== undefined) {
        await adopt($, who, at)
      }
      by = await labelOf($, who)
      if (who !== undefined) {
        const doing = doingOf(e)

        await update($, agents, list => list.map((a): AgentRun => (a.agentId === who ? { ...a, tools: a.tools + 1, doing, struckAt: at } : a)))
      }
      if (found !== undefined) {
        const { path, kind } = found

        await update($, files, list => {
          const known = list.find(file => file.path === path)

          if (kind === 'write') {
            // 書き込みの最中の印を付ける。結果は呼び出しが戻ってから記録する。
            return known === undefined
              ? [...list, { path, state: 'edit', edits: 0, added: 0, removed: 0, by: [], at, last: 'write', isBusy: true } satisfies FileTouch].slice(-300)
              : list.map(file => (file.path === path ? { ...file, isBusy: true } : file))
          }

          return known === undefined
            ? [...list, { path, state: 'read', edits: 0, added: 0, removed: 0, by: [by], at, last: 'read', isBusy: false } satisfies FileTouch].slice(-300)
            : list.map((file): FileTouch => (file.path === path ? { ...file, by: [...without(file.by, by), by], at, last: 'read' } : file))
        })
      }
      await update($, now, () => at)
      target = found
    })

    const written = target as Target | undefined

    if (written === undefined || written.kind !== 'write') {
      return next(e)
    }

    /** 書き込みの結果を記録する。失敗や保留なら、最中の印だけを外す。 */
    const settle = (record: WriteRecord | undefined) =>
      safe($, 'tool.call', async () => {
        const at = await $.clock.now()
        const isWritten = record !== undefined && record.staged !== true
        const delta = isWritten ? countLines(record) : { added: 0, removed: 0 }

        await update($, files, list =>
          list.flatMap((file): FileTouch[] => {
            if (file.path !== written.path) {
              return [file]
            }
            if (!isWritten) {
              // 一度も書けていないのに、書き込みのためだけに載せた行は消す。
              return file.edits === 0 && file.state === 'edit' ? [] : [{ ...file, isBusy: false }]
            }

            return [
              {
                ...file,
                state: record.type === 'create' || (file.state === 'new' && file.edits > 0) ? 'new' : 'edit',
                edits: file.edits + 1,
                added: file.added + delta.added,
                removed: file.removed + delta.removed,
                by: [...without(file.by, by), by],
                at,
                last: 'write',
                isBusy: false,
              },
            ]
          }),
        )
        await update($, now, () => at)
        if (isWritten) {
          await autoOpen($)
        }
      })

    try {
      const ran = await next(e)
      const hasWorked = ran.deny === undefined && ran.isError !== true

      await settle(hasWorked ? (ran.result as WriteRecord) : undefined)

      return ran
    } catch (error) {
      await settle(undefined)
      throw error
    }
  }).catch((_$, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Button, Text } = ui
    const list: AgentRun[] = await read($, agents)
    const touched: FileTouch[] = await read($, files)
    const current: Panel = await read($, panel)
    const shown: number = await read($, now)
    const at = Math.max(shown, latestOf(list, touched))
    const isOpen = current.isExpanded === true
    const fold = (total: number) => (
      <Button
        key="fold"
        label={isOpen ? 'たたむ（7体まで）' : `すべて展開（${total}体）`}
        onPress={() => update($, panel, prev => ({ ...prev, isExpanded: !isOpen }))}
      />
    )

    // ターミナルは絵を描けない。絵を持つ画面でだけ SVG のコマにする。
    if (e.surface !== 'terminal' && 'Svg' in ui) {
      const { Svg } = ui
      const width = Math.max(240, Math.min(640, (e.props.bodyColumns || 40) * 8 - 8))

      if (e.props.placement === 'widget') {
        const small = glance(Math.min(width, 260), list, touched)

        return <Svg key="glance" source={small.source} alt={small.alt} width={Math.min(width, 260)} height={small.height} />
      }

      const top = agentsPages(width, list, at, isOpen)
      const bottom = filesKoma(width, touched, current.root, at)

      return (
        <Box flexDirection="column">
          {top.pages.map((page, i) => (
            <Svg key={`agents-${i}`} source={page.source} alt={page.alt} width={width} height={page.height} />
          ))}
          {top.canFold ? fold(top.total) : null}
          <Svg key="files" source={bottom.source} alt={bottom.alt} width={width} height={bottom.height} />
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        {plainLines(list, touched, current.root, at, isOpen).map(line => (
          <Text>{line}</Text>
        ))}
        {list.length > 7 ? fold(list.length) : null}
      </Box>
    )
  })
}
