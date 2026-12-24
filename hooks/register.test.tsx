import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { CAST, castOf, gridOf, SPRITE } from './chars.js'
import { agentsKoma, agentsPages, agentTree, plainLines, trunksOf } from './draw.js'
import type { AgentRun } from '../types'

const PANE = {
  plugin: 'manga-mod',
  component: 'Pane',
  requestId: 'manga-koma',
  props: {
    title: '漫画のコマ',
    isFocused: false,
    bodyColumns: 44,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

/** エンジンの代わりに答える土台。開いたパネルの id を返す。 */
const world = (on: On) => {
  const opened: string[] = []

  mock.clock(on, { now: 1_000_000 })
  on('command.register', () => ({ value: { command: 'manga' } }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'look' } }))
  on('agent.list', () => ({ value: [] }))
  on('ui.open', (_$, e) => {
    opened.push(e.id)

    return { value: { isPlaced: true } }
  })
  on('session.start', (_$, e) => ({ cwd: e.cwd }))

  return opened
}

test('書いたファイルと読んだファイルがコマに載り、最初の書き込みで一度だけ開く', async ($, on) => {
  const opened = world(on)

  on('tool.call', (_$, e) => {
    if (e.tool === 'Write') {
      return { result: { type: 'create', filePath: e.file_path, content: 'a\nb\nc\n', structuredPatch: [], originalFile: null } }
    }
    if (e.tool === 'Edit') {
      return {
        result: {
          filePath: e.file_path,
          oldString: 'a',
          newString: 'z',
          originalFile: 'a\nb\nc\n',
          structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 2, lines: ['-a', '+z', '+y', ' b'] }],
          userModified: false,
          replaceAll: false,
        },
      }
    }

    return { result: {} }
  })

  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Read', file_path: '/work/docs/guide.md' } as never)
  expect(opened).toEqual([])
  await $.tool.call({ tool: 'Write', file_path: '/work/src/new.ts', content: 'a\nb\nc\n' } as never)
  await $.tool.call({ tool: 'Edit', file_path: '/work/src/new.ts', old_string: 'a', new_string: 'z' } as never)
  await $.tool.call({ tool: 'Edit', file_path: '/work/src/old.ts', old_string: 'a', new_string: 'z' } as never)
  expect(opened).toEqual(['manga-koma'])

  const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const drawn = await desktop.findAll({ type: 'Svg' })

  expect(drawn.map(el => String(el.props.alt))).toEqual([
    'エージェント: 実行中 0 ・ 完了 0',
    'ファイル: 編集 1 ・ 新規 1 ・ 読 1 ・ +7 −2',
  ])
  expect(String(drawn[1]?.props.source)).toContain('guide.md')
  await desktop.unmount()

  const terminal = await $.ui.mount({ ...PANE, surface: 'terminal' })

  expect((await terminal.find({ type: 'Text', text: /new\.ts/ }))?.text).toBe('    ★ new.ts  +5 −1')
  expect((await terminal.find({ type: 'Text', text: /guide\.md/ }))?.text).toBe('    ○ guide.md')
  await terminal.unmount()
})

test('断られた書き込みは行を残さない', async ($, on) => {
  const opened = world(on)

  on('tool.call', () => ({ deny: 'no' }))

  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Write', file_path: '/work/secret.env', content: 'x' } as never)
  expect(opened).toEqual([])

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })

  expect(await ui.find({ type: 'Text', text: /secret/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /ファイル/ }))?.text).toBe('ファイル 0')
  await ui.unmount()
})

test('サブエージェントは起動で載り、触ったファイルに番号が付き、終わると完了になる', async ($, on) => {
  const opened = world(on)

  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 'agent-1' }))
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', (_$, e) => ({ text: e.answer }))

  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({ prompt: 'look', description: '<b>調べる</b> & "読む"', subagentType: 'Explore' } as never)
  expect(opened).toEqual(['manga-koma'])
  await $.tool.call({ tool: 'Read', file_path: '/work/a.ts', agentId: 'agent-1' } as never)

  const running = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const top = (await running.findAll({ type: 'Svg' }))[0]
  const source = String(top?.props.source)

  expect(top?.props.alt).toBe('エージェント: 実行中 1 ・ 完了 0')
  // 説明文は絵の中で文字として出る。タグにはならない。
  expect(source).toContain('&lt;b&gt;調べる&lt;/b&gt; &amp; &quot;読む&quot;')
  expect(source).not.toContain('<b>')
  expect(source).toContain('Read a.ts')
  expect(source).toContain('opus 5.5')
  // Explore は斥候。ドット絵として、口当ての色で描かれる。
  expect(source).toContain('crispEdges')
  expect(source).toContain('#19b5a5')
  await running.unmount()

  const terminal = await $.ui.mount({ ...PANE, surface: 'terminal' })

  expect((await terminal.find({ type: 'Text', text: /○ a\.ts/ }))?.text).toBe('  ○ a.ts  [1]')
  await terminal.unmount()

  await $.turn.complete({ answer: 'done', durationMs: 10, isAborted: false, turnId: 't1', agentId: 'agent-1', reason: 'answer' } as never)

  const ended = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await ended.findAll({ type: 'Svg' }))[0]?.props.alt).toBe('エージェント: 実行中 0 ・ 完了 1')
  await ended.unmount()
})

test('エージェントの種類でキャラクターが決まり、同じ種類はいつも同じ顔になる', async () => {
  expect(castOf('Explore')).toBe('scout')
  expect(castOf('Plan')).toBe('tactician')
  expect(castOf('general-purpose')).toBe('hero')
  expect(castOf('claude-code-guide')).toBe('sage')
  expect(castOf('code-reviewer')).toBe(castOf('code-reviewer'))
  expect(['blade', 'brawn']).toContain(castOf('code-reviewer'))
  expect(Object.keys(CAST)).toEqual(['hero', 'blade', 'scout', 'tactician', 'brawn', 'sage'])

  // どの絵も決めた大きさに収まり、輪郭の墨を持つ。
  for (const cast of ['hero', 'blade', 'scout', 'tactician', 'brawn', 'sage'] as const) {
    for (const pose of ['idleA', 'idleB', 'windup', 'strike', 'cheer', 'down', 'jump'] as const) {
      const grid = gridOf(cast, pose)

      expect(grid.length).toBe(SPRITE.h)
      expect(grid.every(row => row.length === SPRITE.w)).toBe(true)
      expect(grid.flat()).toContain('k')
    }
  }
})

test('状態ごとにポーズが変わり、絵は大きさの上限に収まる', async () => {
  const at = 5_000_000
  const run = (n: number, over: Partial<AgentRun>): AgentRun => ({
    id: `a${n}`,
    agentId: `a${n}`,
    n,
    type: ['general-purpose', 'Explore', 'Plan', 'claude-code-guide', 'code-reviewer', 'refactor', 'tester'][n % 7] ?? 'x',
    description: `仕事 ${n}`,
    model: 'claude-opus-5-5',
    status: 'running',
    startedAt: at - 60_000,
    tools: 3,
    doing: 'Read a.ts',
    ...over,
  })
  const idle = agentsKoma(344, [run(1, {})], at).source
  const struck = agentsKoma(344, [run(1, { struckAt: at - 50 })], at).source
  const born = agentsKoma(344, [run(1, { startedAt: at - 50 })], at).source
  const done = agentsKoma(344, [run(1, { status: 'done', endedAt: at - 30_000 })], at).source
  const failed = agentsKoma(344, [run(1, { status: 'failed', endedAt: at - 30_000 })], at).source

  // 構えは2コマを交互に見せる。一撃と起動は、その間だけ別のコマを出す。
  expect(idle).toContain('animation:mm-ab ')
  expect(idle).not.toMatch(/mm-lunge \d/)
  expect(struck).toMatch(/mm-lunge \d/)
  expect(born).toMatch(/mm-dive \d/)
  // 終わったあとは動かない。チェックか × が付く。
  expect(done).not.toContain('animation:mm-ab ')
  expect(failed).not.toContain('animation:mm-ab ')
  expect(done).not.toBe(failed)

  // 7体が同時に一撃を出しても、画像の上限（131,072 字）に収まる。
  const crowd = agentsKoma(
    344,
    [1, 2, 3, 4, 5, 6, 7, 8].map(n => run(n, { struckAt: at - 50 })),
    at,
  ).source

  expect(crowd.length).toBeLessThan(131_072)
})

test('子は起動した親のすぐ下に並び、同時に起動しても番号は重ならない', async ($, on) => {
  world(on)

  let born = 0

  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: `agent-${++born}` }))

  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await Promise.all(
    ['一', '二', '三'].map(description => $.agent.spawn({ prompt: 'go', description, subagentType: 'general-purpose' } as never)),
  )
  await $.agent.spawn({ prompt: 'go', description: '孫', subagentType: 'Explore', parentAgentId: 'agent-1' } as never)

  const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const rows = (await pane.findAll({ type: 'Text' })).map(node => String(node.text)).filter(line => /^\s+[│├└ ]*\d+\. /.test(line))

  // 番号は 1 から 4 まで、どれも1回ずつ。
  expect(rows.map(line => line.match(/(\d+)\. /)?.[1]).sort()).toEqual(['1', '2', '3', '4'])
  // 孫は、起動した agent-1 の行のすぐ下に、木の線で一段下げて出る。
  const child = rows.findIndex(line => line.includes('孫'))

  expect(rows[child]).toMatch(/^ {2}│ └ 4\. 孫/)
  expect(rows[child - 1]).toMatch(/^ {2}├ \d+\. 一/)
  expect(rows.at(-1)).toMatch(/^ {2}└ /)
  expect(rows[child - 1]).toContain('一')
  await pane.unmount()
})

test('親が一覧に無い子や、輪になった親子も、落とさずに並べる', async () => {
  const run = (n: number, over: Partial<AgentRun>): AgentRun => ({
    id: `a${n}`,
    agentId: `a${n}`,
    n,
    type: 'general-purpose',
    description: `仕事 ${n}`,
    model: 'claude-opus-5-5',
    status: 'running',
    startedAt: n,
    tools: 0,
    doing: '',
    ...over,
  })
  const list = [run(1, { parentAgentId: 'gone' }), run(2, { parentAgentId: 'a3' }), run(3, { parentAgentId: 'a2' })]
  const tree = agentTree(list)

  expect(tree.map(row => row.agent.n).sort()).toEqual([1, 2, 3])
  expect(tree.find(row => row.agent.n === 1)?.depth).toBe(0)
  expect(plainLines(list, [], '/work', 10).filter(line => /\d+\. /.test(line))).toHaveLength(3)
})

test('木の線は兄弟が続く間だけ下へ延び、展開すると全員が絵を分けて載る', async ($, on) => {
  // 段の並び 0,1,1,0 では、最初の子の幹は続き、最後の子と最後の親の幹は止まる。
  expect(trunksOf([{ depth: 0 }, { depth: 1 }, { depth: 1 }, { depth: 0 }])).toEqual([[true], [true, true], [true, false], [false]])

  const at = 5_000_000
  const list = Array.from({ length: 20 }, (_, i): AgentRun => ({
    id: `a${i + 1}`,
    agentId: `a${i + 1}`,
    n: i + 1,
    type: 'general-purpose',
    description: `仕事 ${i + 1}`,
    model: 'claude-opus-5-5',
    status: 'running',
    startedAt: at - 50 - i,
    struckAt: at - 50,
    tools: 1,
    doing: '',
    ...(i % 3 === 1 ? { parentAgentId: `a${i}` } : {}),
  }))
  const folded = agentsPages(344, list, at)
  const open = agentsPages(344, list, at, true)

  expect(folded.pages).toHaveLength(1)
  expect(folded.canFold).toBe(true)
  expect(folded.pages[0]?.source).toContain('ほか 13 体')
  expect(folded.pages[0]?.source).toContain('メイン')
  // 20体は 8体ごとに3枚。どの絵も大きさの上限に収まり、「ほか」は出ない。
  expect(open.pages).toHaveLength(3)
  expect(open.pages.every(page => page.source.length < 131_072)).toBe(true)
  expect(open.pages.map(page => page.source).join('')).not.toContain('ほか ')
  expect(plainLines(list, [], '/work', at, true).filter(line => /\d+\. 仕事/.test(line))).toHaveLength(20)

  // パネルのボタンで、たたむ・展開を切り替える。
  world(on)

  let born = 0

  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: `agent-${++born}` }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 9; i++) {
    await $.agent.spawn({ prompt: 'go', description: `隊 ${i}`, subagentType: 'general-purpose' } as never)
  }

  const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const count = async () => (await pane.findAll({ type: 'Text' })).filter(node => /\d+\. 隊/.test(String(node.text))).length

  expect(await count()).toBe(7)
  await pane.press({ key: 'fold' })
  expect(await count()).toBe(9)
  await pane.unmount()
})
