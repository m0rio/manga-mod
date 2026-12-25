// README の動く見本の台本。
// register.tsx が記録するのと同じ形（AgentRun、FileTouch）を、時刻ごとに組み立てる。
// 絵は hooks/draw.js がそのまま描く。ここは出来事を並べるだけ。

/** 1秒あたりのコマ数。1コマ 60 ミリ秒。当たった瞬間の決めコマ（0.09 秒）を、必ず1コマは拾える細かさにする。 */
export const FPS = 1000 / 60

export const ROOT = '/work/app'

/** 台本の 0 秒にあたる時刻。 */
const BASE = Date.UTC(2026, 0, 1, 9, 0, 0)
const at = t => BASE + t * 1000

const OPUS = 'claude-opus-5-6'
const SONNET = 'claude-sonnet-5-6'
const HAIKU = 'claude-haiku-5-5'

/** 出来事を並べる台本から、「t 秒の時点の記録」を返す関数を作る。負の時刻は、見本が始まる前に済んでいること。 */
const record = script => {
  const events = []
  const on = (t, run) => events.push({ t, run })
  const agentOf = (s, n) => s.agents.find(a => a.n === n)
  const fileOf = (s, path) => s.files.find(file => file.path === `${ROOT}/${path}`)

  /** サブエージェントが起動する。 */
  const spawn = (t, n, type, description, model, more = {}) =>
    on(t, s => {
      s.agents.push({
        id: `a${n}`,
        agentId: `agent-${n}`,
        n,
        type,
        description,
        model,
        status: 'running',
        startedAt: at(t),
        tools: 0,
        doing: '',
        ...more,
      })
    })

  /** ツールを呼ぶ。 */
  const call = (t, n, doing) =>
    on(t, s => {
      const a = agentOf(s, n)

      a.tools += 1
      a.doing = doing
      a.struckAt = at(t)
    })

  /** ファイルを読む。 */
  const read = (t, n, path) => {
    call(t, n, `Read ${path.split('/').pop()}`)
    on(t, s => {
      const file = fileOf(s, path)

      if (file === undefined) {
        s.files.push({ path: `${ROOT}/${path}`, state: 'read', edits: 0, added: 0, removed: 0, by: [String(n)], at: at(t), last: 'read', isBusy: false })
      } else {
        file.at = at(t)
        file.last = 'read'
        file.by = [...new Set([...file.by, String(n)])]
      }
    })
  }

  /** ファイルに書く。呼んだ時に「書き込みの最中」になり、took 秒あとに終わる。 */
  const write = (t, n, tool, path, added, removed, took = 0.6) => {
    call(t, n, `${tool} ${path.split('/').pop()}`)
    on(t, s => {
      const file = fileOf(s, path)

      if (file === undefined) {
        s.files.push({ path: `${ROOT}/${path}`, state: 'edit', edits: 0, added: 0, removed: 0, by: [], at: at(t), last: 'write', isBusy: true })
      } else {
        file.isBusy = true
      }
    })
    on(t + took, s => {
      const file = fileOf(s, path)

      file.state = tool === 'Write' && file.edits === 0 && file.state !== 'read' ? 'new' : 'edit'
      file.edits += 1
      file.added += added
      file.removed += removed
      file.by = [...new Set([...file.by, String(n)])]
      file.at = at(t + took)
      file.last = 'write'
      file.isBusy = false
    })
  }

  /** サブエージェントが終わる。 */
  const end = (t, n, status) =>
    on(t, s => {
      const a = agentOf(s, n)

      a.status = status
      a.endedAt = at(t)
    })

  script({ spawn, call, read, write, end })
  events.sort((a, b) => a.t - b.t)

  return t => {
    const s = { agents: [], files: [], at: at(t) }

    for (const event of events) {
      if (event.t <= t) {
        event.run(s)
      }
    }

    return s
  }
}

// ───────── 冒頭の見本: ひととおり ─────────

const whole = record(({ spawn, call, read, write, end }) => {
  spawn(-41, 1, 'general-purpose', '認証まわりを直す', OPUS, { tools: 10 })
  spawn(-18, 2, 'Explore', '呼び出し元を探す', HAIKU, { tools: 3 })
  read(-17, 2, 'package.json')
  read(-15, 2, 'src/routes/login.ts')
  read(-13, 2, 'src/routes/logout.ts')
  read(-11, 2, 'src/db/users.ts')
  read(-9, 2, 'src/session.ts')
  write(-7, 1, 'Edit', 'src/auth.ts', 18, 6)
  write(-4, 1, 'Edit', 'src/auth.ts', 4, 1)

  read(0.5, 1, 'src/auth.ts')
  spawn(1.1, 3, 'code-reviewer', '差分を見直す', SONNET)
  call(1.8, 2, 'Grep signIn')
  write(2.4, 1, 'Edit', 'src/auth.ts', 5, 2)
  read(3.1, 3, 'src/auth.ts')
  spawn(3.8, 4, 'test-runner', 'テストを足す', SONNET, { parentAgentId: 'agent-1' })
  read(4.5, 2, 'src/middleware.ts')
  write(5.1, 1, 'Edit', 'src/session.ts', 9, 1)
  write(5.9, 4, 'Write', 'src/auth.test.ts', 42, 0)
  call(6.7, 3, 'Grep token')
  end(7.4, 2, 'done')
  read(8.1, 1, 'src/routes/login.ts')
  call(8.7, 4, 'Bash npm test')
  end(9.5, 4, 'failed')
  read(10.1, 3, 'src/session.ts')
  write(10.8, 1, 'Edit', 'src/auth.ts', 3, 3)
  end(11.9, 3, 'done')
})

// ───────── 出来事ごと ─────────

/** 短い台本を、順につないで1本にする。each は、1つの台本を見せる秒数。 */
const reel = (each, scripts) => {
  const parts = scripts.map(record)

  return t => parts[Math.min(parts.length - 1, Math.floor(t / each))](t % each)
}

// 起動のしかたは職で変わる。空から降る、瞬いて現れる、陣から立ち上がる。
const spawned = reel(2.6, [
  ({ spawn }) => spawn(0.4, 1, 'general-purpose', '認証まわりを直す', OPUS),
  ({ spawn }) => spawn(0.4, 1, 'Explore', '呼び出し元を探す', HAIKU),
  ({ spawn }) => spawn(0.4, 1, 'Plan', '進め方を決める', OPUS),
])

// ツールを呼ぶたびに、職の技を当てる。読むだけなら軽く、書く・実行するなら重く。
const struck = reel(2.8, [
  ({ spawn, call }) => {
    spawn(-20, 1, 'code-reviewer', '差分を見直す', SONNET, { tools: 4, doing: 'Read auth.ts' })
    call(0.3, 1, 'Grep signIn')
    call(1.5, 1, 'Edit session.ts')
  },
  ({ spawn, call }) => {
    spawn(-20, 1, 'debugger', '原因を突き止める', OPUS, { tools: 4, doing: 'Read auth.ts' })
    call(0.3, 1, 'Grep stack')
    call(1.5, 1, 'Bash npm test')
  },
  ({ spawn, call }) => {
    spawn(-20, 1, 'data-analyst', 'ログを数える', SONNET, { tools: 4, doing: 'Read log.csv' })
    call(0.3, 1, 'Read log.csv')
    call(1.5, 1, 'Bash sqlite3')
  },
])

// 10 手ごとに必殺技。顔と技の名前のカットインが入る。
const special = reel(2.8, [
  ({ spawn, call }) => {
    spawn(-40, 1, 'general-purpose', '認証まわりを直す', OPUS, { tools: 9, doing: 'Edit auth.ts' })
    call(0.4, 1, 'Bash npm test')
  },
  ({ spawn, call }) => {
    spawn(-40, 1, 'code-reviewer', '差分を見直す', SONNET, { tools: 19, doing: 'Read auth.ts' })
    call(0.4, 1, 'Edit session.ts')
  },
  ({ spawn, call }) => {
    spawn(-40, 1, 'debugger', '原因を突き止める', OPUS, { tools: 29, doing: 'Grep stack' })
    call(0.4, 1, 'Bash npm test')
  },
])

// 15 手・40 手で覚醒。闘気が立つ。
const aura = reel(3.2, [
  ({ spawn, call }) => {
    spawn(-50, 1, 'refactor', '重複をまとめる', OPUS, { tools: 14, doing: 'Edit auth.ts' })
    call(0.5, 1, 'Edit session.ts')
  },
  ({ spawn, call }) => {
    spawn(-90, 1, 'data-analyst', 'ログを数える', SONNET, { tools: 39, doing: 'Bash sqlite3' })
    call(0.5, 1, 'Bash sqlite3')
  },
])

const done = reel(3.2, [
  ({ spawn, call, end }) => {
    spawn(-25, 1, 'Explore', '呼び出し元を探す', HAIKU, { tools: 6, doing: 'Grep signIn' })
    call(0.3, 1, 'Read login.ts')
    end(1.1, 1, 'done')
  },
  ({ spawn, call, end }) => {
    spawn(-25, 1, 'tester', 'テストを走らせる', SONNET, { tools: 6, doing: 'Bash npm test' })
    call(0.3, 1, 'Bash npm test')
    end(1.1, 1, 'done')
  },
])

const failed = record(({ spawn, call, end }) => {
  spawn(-12, 1, 'test-runner', 'テストを足す', SONNET, { tools: 2, doing: 'Write auth.test.ts' })
  call(0.3, 1, 'Bash npm test')
  end(1.1, 1, 'failed')
})

const touched = record(({ spawn, read, write }) => {
  spawn(-30, 1, 'general-purpose', '認証まわりを直す', OPUS)
  spawn(-20, 2, 'Explore', '呼び出し元を探す', HAIKU)
  read(-10, 1, 'src/auth.ts')
  read(-8, 2, 'src/session.ts')
  read(-6, 2, 'package.json')

  read(0.4, 2, 'src/routes/login.ts')
  write(1.5, 1, 'Edit', 'src/auth.ts', 12, 3)
  write(3.1, 2, 'Write', 'src/auth.test.ts', 42, 0)
})

// ───────── キャラクター ─────────

/** 10 の職。順に一撃を当てる。 */
const CASTS = [
  ['general-purpose', '機能を作る', OPUS, 'Edit auth.ts'],
  ['Explore', '呼び出し元を探す', HAIKU, 'Bash rg signIn'],
  ['Plan', '進め方を決める', OPUS, 'Write plan.md'],
  ['claude-code-guide', '使い方を調べる', SONNET, 'Write notes.md'],
  ['web-fetch', '資料を取りに行く', HAIKU, 'Bash curl docs'],
  ['code-reviewer', '差分を見直す', SONNET, 'Edit auth.ts'],
  ['tester', 'テストを走らせる', SONNET, 'Bash npm test'],
  ['data-analyst', 'ログを数える', SONNET, 'Bash sqlite3'],
  ['debugger', '原因を突き止める', OPUS, 'Edit trace.ts'],
  ['refactor', '重複をまとめる', OPUS, 'Edit users.ts'],
]

const castsOf = from =>
  record(({ spawn, call }) => {
    CASTS.slice(from, from + 5).forEach(([type, description, model, doing], i) => {
      const n = from + i + 1

      // 新しい順に並ぶので、上から順になるように起動の時刻をずらす。
      spawn(-20 - i, n, type, description, model, { tools: 1 + ((n * 7) % 8), doing })
      call(0.4 + (from + i) * 0.55, n, doing)
    })
  })

/** 10 の職の必殺技。順に、溜めて、放つ。 */
const specialsOf = from =>
  record(({ spawn, call }) => {
    CASTS.slice(from, from + 5).forEach(([type, description, model], i) => {
      const n = from + i + 1

      spawn(-40 - i, n, type, description, model, { tools: 9 + (n % 3) * 10, doing: 'Read auth.ts' })
      call(0.4 + i * 1.1, n, 'Bash npm test')
    })
  })

/** 同じ種類を5体。番号ごとに見た目が変わる。 */
const looks = record(({ spawn }) => {
  ;['画面を直す', 'API を直す', '型を直す', '文言を直す', '設定を直す'].forEach((description, i) => {
    spawn(0.3 + i * 0.55, i + 1, 'general-purpose', description, SONNET)
  })
})

/** 親子。子は、起動した親のすぐ下に線でつながる。 */
const tree = record(({ spawn }) => {
  spawn(0.3, 1, 'general-purpose', '機能を作る', OPUS)
  spawn(1.1, 2, 'Explore', '呼び出し元を探す', HAIKU, { parentAgentId: 'agent-1' })
  spawn(1.9, 3, 'Plan', '進め方を決める', OPUS, { parentAgentId: 'agent-1' })
  spawn(2.7, 4, 'code-reviewer', '案を見直す', SONNET, { parentAgentId: 'agent-3' })
  spawn(3.5, 5, 'tester', 'テストを走らせる', SONNET)
})

/**
 * 場面の一覧。docs/<名前>.gif になる。
 * duration は1周の秒数、pad は余白、panels は左から並べるコマ（kind、幅、その時点の記録を返す関数）。
 */
export const SCENES = {
  demo: { duration: 13.6, pad: 16, panels: [{ kind: 'agents', W: 340, at: whole }, { kind: 'files', W: 340, at: whole }] },
  'fx-spawn': { duration: 7.8, pad: 10, panels: [{ kind: 'agents', W: 300, at: spawned }] },
  'fx-strike': { duration: 8.4, pad: 10, panels: [{ kind: 'agents', W: 300, at: struck }] },
  'fx-special': { duration: 8.4, pad: 10, panels: [{ kind: 'agents', W: 300, at: special }] },
  'fx-aura': { duration: 6.4, pad: 10, panels: [{ kind: 'agents', W: 300, at: aura }] },
  'fx-done': { duration: 6.4, pad: 10, panels: [{ kind: 'agents', W: 300, at: done }] },
  'fx-failed': { duration: 3.2, pad: 10, panels: [{ kind: 'agents', W: 300, at: failed }] },
  'fx-files': { duration: 5.4, pad: 10, panels: [{ kind: 'files', W: 300, at: touched }] },
  casts: { duration: 7.2, pad: 16, panels: [{ kind: 'agents', W: 340, at: castsOf(0) }, { kind: 'agents', W: 340, at: castsOf(5) }] },
  specials: { duration: 7.4, pad: 16, panels: [{ kind: 'agents', W: 340, at: specialsOf(0) }, { kind: 'agents', W: 340, at: specialsOf(5) }] },
  looks: { duration: 5, pad: 12, panels: [{ kind: 'agents', W: 340, at: looks }] },
  tree: { duration: 5.6, pad: 12, panels: [{ kind: 'agents', W: 340, at: tree }] },
}
