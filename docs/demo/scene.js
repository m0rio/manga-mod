// README の動く見本の台本。
// register.tsx が記録するのと同じ形（AgentRun、FileTouch）を、時刻ごとに組み立てる。
// 絵は hooks/draw.js がそのまま描く。ここは出来事を並べるだけ。

/** 1周の長さ（秒）と、1秒あたりのコマ数。make.py もこの2行を読む。 */
export const DURATION = 13.6
export const FPS = 12.5

export const ROOT = '/work/app'

/** 台本の 0 秒にあたる時刻。 */
const BASE = Date.UTC(2026, 0, 1, 9, 0, 0)
const at = t => BASE + t * 1000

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

// ───────── 見本が始まる前に済んでいること ─────────

spawn(-41, 1, 'general-purpose', '認証まわりを直す', 'claude-opus-5-6', { tools: 10 })
spawn(-18, 2, 'Explore', '呼び出し元を探す', 'claude-haiku-5-5', { tools: 3 })
read(-17, 2, 'package.json')
read(-15, 2, 'src/routes/login.ts')
read(-13, 2, 'src/routes/logout.ts')
read(-11, 2, 'src/db/users.ts')
read(-9, 2, 'src/session.ts')
write(-7, 1, 'Edit', 'src/auth.ts', 18, 6)
write(-4, 1, 'Edit', 'src/auth.ts', 4, 1)

// ───────── 見本 ─────────

read(0.5, 1, 'src/auth.ts')
spawn(1.1, 3, 'code-reviewer', '差分を見直す', 'claude-sonnet-5-6')
call(1.8, 2, 'Grep signIn')
write(2.4, 1, 'Edit', 'src/auth.ts', 5, 2)
read(3.1, 3, 'src/auth.ts')
spawn(3.8, 4, 'test-runner', 'テストを足す', 'claude-sonnet-5-6', { parentAgentId: 'agent-1' })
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

events.sort((a, b) => a.t - b.t)

/** t 秒の時点の記録。 */
export const stateAt = t => {
  const s = { agents: [], files: [], at: at(t) }

  for (const event of events) {
    if (event.t <= t) {
      event.run(s)
    }
  }

  return s
}
