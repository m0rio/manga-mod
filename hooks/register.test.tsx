import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { CAST, STAGE, bust, castOf, emblem, figure, gripOf, headDefs, hitPoint, lookOf, weaponOf } from './chars.js'
import type { Cast, Pose } from './chars.js'
import { agentsKoma, agentsPages, agentTree, beatOf, plainLines, trunksOf } from './draw.js'
import { EL, MOVES, awakenFx, doneFx, enterFx, failFx, specialFx, strikeFx } from './fx.js'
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

const CASTS: Cast[] = ['hero', 'blade', 'scout', 'tactician', 'brawn', 'sage', 'mage', 'lancer', 'archer', 'guard']
const POSES: Pose[] = ['idleA', 'idleB', 'windup', 'strike', 'cheer', 'down', 'jump', 'power']

/** エンジンの一覧に載る1体。 */
const listed = (id: string, status: string, over: Record<string, unknown> = {}) => ({
  id,
  type: 'general-purpose',
  description: `仕事 ${id}`,
  status,
  kind: 'local_agent',
  taskStatus: 'running',
  label: id,
  startTime: 900_000,
  cwd: '/work',
  tokenCount: 0,
  ...over,
})

/** エンジンの代わりに答える土台。開いたパネルの id を返す。roster は、エンジンの一覧の中身。 */
const world = (on: On, roster: { list: unknown[] } = { list: [] }) => {
  const opened: string[] & { clock?: ReturnType<typeof mock.clock> } = []

  opened.clock = mock.clock(on, { now: 1_000_000 })
  on('command.register', () => ({ value: { command: 'manga' } }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'look' } }))
  on('agent.list', () => ({ value: roster.list as never }))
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
  expect(source).toContain('&lt;b&gt;調べる&lt;/b&gt; &amp; &quot;読')
  expect(source).not.toContain('<b>')
  expect(source).toContain('Read a.ts')
  expect(source).toContain('opus 5.5')
  // Explore は斥候。墨の輪郭を持つ絵で描かれ、種別の一覧に職の名前が出る。
  expect(source).toContain('paint-order="stroke"')
  expect(source).toContain('斥候')
  expect(source).not.toMatch(/NaN|undefined/)
  await running.unmount()

  const terminal = await $.ui.mount({ ...PANE, surface: 'terminal' })

  expect((await terminal.find({ type: 'Text', text: /○ a\.ts/ }))?.text).toBe('  ○ a.ts  [1]')
  await terminal.unmount()

  await $.turn.complete({ answer: 'done', durationMs: 10, isAborted: false, turnId: 't1', agentId: 'agent-1', reason: 'answer' } as never)

  const ended = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await ended.findAll({ type: 'Svg' }))[0]?.props.alt).toBe('エージェント: 実行中 0 ・ 完了 1')
  await ended.unmount()
})

test('エージェントの種類で職が決まり、同じ種類でも1体ごとに見た目が変わる', async () => {
  expect(castOf('Explore')).toBe('scout')
  expect(castOf('Plan')).toBe('tactician')
  expect(castOf('general-purpose')).toBe('hero')
  expect(castOf('')).toBe('hero')
  expect(castOf('claude-code-guide')).toBe('sage')
  expect(castOf('code-reviewer')).toBe('blade')
  expect(castOf('web-fetch')).toBe('archer')
  expect(castOf('tester')).toBe('guard')
  expect(castOf('debugger')).toBe('lancer')
  expect(castOf('data-analyst')).toBe('mage')
  expect(castOf('refactor')).toBe('brawn')
  // 知らない種類も、名前でいつも同じ職になる。
  expect(castOf('my-own-agent')).toBe(castOf('my-own-agent'))
  expect(Object.keys(CAST)).toEqual(CASTS)

  // 同じ種類・同じ番号は、いつも同じ見た目。
  expect(lookOf('general-purpose', 3)).toEqual(lookOf('general-purpose', 3))

  for (const type of ['general-purpose', 'Explore', 'Plan', 'code-reviewer', 'x']) {
    const looks = Array.from({ length: 24 }, (_, i) => lookOf(type, i + 1))

    // 職は種類で決まり、番号では変わらない。
    expect(new Set(looks.map(look => look.cast)).size).toBe(1)
    // 隣り合う番号は、髪型も髪の色も必ず違う。
    for (let i = 1; i < looks.length; i++) {
      expect(looks[i]?.hair).not.toBe(looks[i - 1]?.hair)
      expect(looks[i]?.hairColor).not.toBe(looks[i - 1]?.hairColor)
    }
    // 24体は、だれも同じ見た目にならない。
    expect(new Set(looks.map(look => JSON.stringify({ ...look, seed: '' }))).size).toBe(24)
  }
})

test('どの職・どの個体・どのポーズも、壊れた数を含まない絵になる', async () => {
  for (const cast of CASTS) {
    expect(emblem(cast)).toContain('<')
    expect(weaponOf(cast).length).toBeGreaterThan(0)

    const [hx, hy] = hitPoint(cast)

    // 一撃の当たる所は、舞台の右端の近くに収まる。
    expect(hx).toBeGreaterThan(0)
    expect(hx).toBeLessThan(STAGE.w - STAGE.ox + 4)
    expect(hy).toBeLessThan(0)
  }

  const types = ['general-purpose', 'code-reviewer', 'Explore', 'Plan', 'refactor', 'claude-code-guide', 'data-analyst', 'debugger', 'web-fetch', 'tester']

  expect(types.map(castOf).sort()).toEqual([...CASTS].sort())
  for (const type of types) {
    for (let n = 1; n <= 30; n++) {
      const look = lookOf(type, n)
      const head = headDefs(look, 'c')

      expect(head).toContain('id="ch"')
      expect(head).not.toMatch(/NaN|undefined|Infinity/)
      for (const pose of POSES) {
        const drawn = figure(look, pose, 'c', 1)

        // 墨の輪郭を持ち、頭は defs の部品を使い回す。1コマは小さく収まる。
        expect(drawn).toContain('paint-order="stroke"')
        expect(drawn).toContain('href="#ch"')
        expect(drawn).not.toMatch(/NaN|undefined|Infinity/)
        expect(drawn.length).toBeLessThan(6000)
      }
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
  // run(1) は Explore（斥候）。踏み込んで当て、瞬いて現れる。
  expect(idle).toContain('animation:mm-ab ')
  expect(idle).not.toMatch(/fx-b-dash [.\d]/)
  expect(struck).toMatch(/fx-b-dash [.\d]/)
  expect(born).toMatch(/fx-in-blink [.\d]/)
  // 起動のしかたは職で変わる。熱血は空から降り、軍師は陣から立ち上がる。
  expect(agentsKoma(344, [run(7, { startedAt: at - 50 })], at).source).toMatch(/fx-in-slam [.\d]/)
  expect(agentsKoma(344, [run(2, { startedAt: at - 50 })], at).source).toMatch(/fx-in-rise [.\d]/)
  // 完了の直後は跳ね、中断の直後はのけぞる。
  expect(agentsKoma(344, [run(1, { status: 'done', endedAt: at - 50 })], at).source).toMatch(/fx-leap [.\d]/)
  expect(agentsKoma(344, [run(1, { status: 'failed', endedAt: at - 50 })], at).source).toMatch(/fx-recoil [.\d]/)
  // 終わったあとは動かない。チェックか × が付く。
  expect(done).not.toContain('animation:mm-ab ')
  expect(failed).not.toContain('animation:mm-ab ')
  expect(done).not.toBe(failed)
  for (const source of [idle, struck, born, done, failed]) {
    expect(source).not.toMatch(/NaN|undefined/)
  }

  // 道具を使い込むと闘気が立つ。15手で一段、40手でもう一段。
  const calm = agentsKoma(344, [run(1, { tools: 14 })], at).source
  const fired = agentsKoma(344, [run(1, { tools: 15 })], at).source
  const blazing = agentsKoma(344, [run(1, { tools: 40 })], at).source

  expect(calm).not.toContain('class="fx aura')
  expect(fired).toContain('class="fx aura1"')
  expect(blazing).toContain('class="fx aura2"')

  // 闘気が立つ回は覚醒。光の柱が立ち、力をこめた姿になり、「ゴゴゴ」が鳴る。
  const awoke = agentsKoma(344, [run(1, { tools: 15, struckAt: at - 50 })], at).source

  expect(beatOf(run(1, { tools: 15 })).kind).toBe('awaken')
  expect(awoke).toMatch(/fx-pillar [.\d]/)
  expect(awoke).toMatch(/fx-surge [.\d]/)
  expect(awoke).toContain('id="mm-w-gogo"')
  expect(struck).not.toContain('id="mm-w-gogo"')

  // 10 手ごとに必殺技。顔と技の名前のカットインが入り、技ごとの描き文字が鳴る。
  const special = agentsKoma(344, [run(1, { tools: 10, struckAt: at - 50 })], at).source

  expect(beatOf(run(1, { tools: 10 })).kind).toBe('special')
  expect(beatOf(run(1, { tools: 11 })).kind).toBe('strike')
  expect(beatOf(run(1, { tools: 40 })).kind).toBe('awaken')
  expect(special).toMatch(/fx-band [.\d]/)
  expect(special).toContain(`>${MOVES.scout.name}</text>`)
  expect(special).toContain(`id="mm-w-${MOVES.scout.word}"`)
  expect(struck).not.toMatch(/fx-band [.\d]/)
  for (const source of [awoke, special]) {
    expect(source).not.toMatch(/NaN|undefined|Infinity/)
  }

  // 同じ種類が並んでも、頭の部品は1体ごとに違う。
  const twins = agentsKoma(344, [run(7, {}), run(14, {})], at).source
  const heads = [...twins.matchAll(/<g id="([^"]+)h">(.*?)<\/g>/g)].map(match => match[2])

  expect(heads).toHaveLength(2)
  expect(heads[0]).not.toBe(heads[1])

  // 8体が同時に、一撃・必殺技・覚醒を出しても、画像の上限（131,072 字）に収まる。
  // 収まらない分は、見せ場から遠い行から効果を省く。いちばん新しい出来事の演出は残る。
  for (const tools of [3, 10, 15, 40]) {
    const crowd = agentsKoma(
      344,
      [1, 2, 3, 4, 5, 6, 7, 8].map(n => run(n, { struckAt: at - 50 - n * 40, tools, doing: 'Edit a.ts' })),
      at,
    ).source

    expect(crowd.length).toBeLessThan(131_072)
    expect(crowd).toMatch(/fx-(b-\w+|surge) [.\d]/)
  }

  // 完了と中断が重なっても収まる。
  const ending = agentsKoma(
    344,
    [1, 2, 3, 4, 5, 6, 7, 8].map(n => run(n, { status: n % 2 ? 'done' : 'failed', endedAt: at - 50 })),
    at,
  ).source

  expect(ending.length).toBeLessThan(131_072)
})

test('どの職の技も、どの時点でも、壊れた数を含まない絵になる', async () => {
  const types = ['general-purpose', 'code-reviewer', 'Explore', 'Plan', 'refactor', 'claude-code-guide', 'data-analyst', 'debugger', 'web-fetch', 'tester']
  const whole = (made: { back: string; under: string; front: string }) => made.back + made.under + made.front

  for (const cast of CASTS) {
    // 職ごとに、気の色（4色）と技が決まっている。
    expect(Object.keys(EL[cast])).toEqual(['deep', 'mid', 'lit', 'hot'])
    expect(MOVES[cast].name.length).toBeGreaterThan(0)
  }
  // 技の名前は、職ごとに違う。
  expect(new Set(CASTS.map(cast => MOVES[cast].name)).size).toBe(CASTS.length)

  for (const type of types) {
    for (const n of [1, 2, 3]) {
      const look = lookOf(type, n)
      const grip = gripOf(look)

      // 武器の先は、手より前にある（拳と、かざした手は、手のすぐ先）。
      expect(grip.tip[0]).toBeGreaterThan(0)
      expect(grip.tip[1]).toBeLessThan(0)
      expect(bust(look, 'c')).toContain('href="#ch"')
      // 当たる前（負の時刻）、当たった瞬間、余韻、消えたあと。
      for (const c of [-0.3, -0.05, 0, 0.08, 0.3, 0.7, 1.4, 5]) {
        const seed = `${type}${n}`
        const drawn = [
          whole(strikeFx(look.cast, c, { seed, grip, isHeavy: true })),
          whole(strikeFx(look.cast, c, { seed, grip, power: 0.82, flip: -1 })),
          whole(specialFx(look.cast, c, { seed, grip, reach: 220 })),
          whole(awakenFx(look.cast, c, { seed, level: 2 })),
          whole(enterFx(look.cast, c + 0.3, { seed })),
          whole(doneFx(look.cast, c + 0.3, { seed })),
          whole(failFx(look.cast, c + 0.3, { seed })),
        ]

        for (const source of drawn) {
          expect(source).not.toMatch(/NaN|undefined|Infinity|null/)
        }
        // 効果は、終われば何も残さない。
        if (c === 5) {
          expect(drawn.join('')).toBe('')
        }
      }
    }
  }
})

test('前の実行から残った「実行中」は、エンジンの一覧に合わせて閉じる', async ($, on) => {
  const roster = { list: [] as unknown[] }

  world(on, roster)

  let born = 0

  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: `agent-${++born}` }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  for (const description of ['待ち', '済み', '消えた', '落ちた']) {
    await $.agent.spawn({ prompt: 'go', description, subagentType: 'general-purpose' } as never)
  }

  // 待っているものは残す。終わっていたものは完了、一覧に無いものと失敗は中断。
  roster.list = [listed('agent-1', 'waiting'), listed('agent-2', 'completed'), listed('agent-4', 'killed')]
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await pane.findAll({ type: 'Svg' }))[0]?.props.alt).toBe('エージェント: 実行中 1 ・ 完了 1 ・ 中断 2')
  await pane.unmount()
})

test('起動を聞けなかったエージェントも、動いたときに一覧から引き取って載せる', async ($, on) => {
  const roster = { list: [listed('agent-9', 'running', { type: 'Explore', description: '先に走っていた' })] as unknown[] }
  const opened = world(on, roster)

  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Read', file_path: '/work/a.ts', agentId: 'agent-9' } as never)
  await $.tool.call({ tool: 'Read', file_path: '/work/b.ts', agentId: 'agent-9' } as never)
  expect(opened).toEqual(['manga-koma'])

  const terminal = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const lines = (await terminal.findAll({ type: 'Text' })).map(node => String(node.text))

  // 1体だけ載り、触ったファイルには「別」でなく番号が付く。
  expect(lines.filter(line => /\d+\. 先に走っていた/.test(line))).toHaveLength(1)
  expect(lines).toContain('  ○ a.ts  [1]')
  expect(lines.join('\n')).not.toContain('別')
  await terminal.unmount()

  // 終わりの出来事が来なくても、一覧で終わっていれば、数秒のうちに完了にする。
  roster.list = [listed('agent-9', 'completed')]
  await opened.clock?.advance(4000)

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect((await pane.findAll({ type: 'Svg' }))[0]?.props.alt).toBe('エージェント: 実行中 0 ・ 完了 1')
  await pane.unmount()
})

test('起動を肩代わりされて id の無いものは載せない', async ($, on) => {
  const opened = world(on)

  on('agent.spawn', () => ({ model: 'claude-opus-5-5' }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({ prompt: 'go', description: '幻', subagentType: 'general-purpose' } as never)
  expect(opened).toEqual([])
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
