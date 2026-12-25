// X に載せる PV。アプリの画面は再現、パネルの絵は hooks/draw.js がそのまま描く。
import { agentTree, agentsPages, filesKoma } from '../../hooks/draw.js'

export const FPS = 60
export const DURATION = 33.6
const INK = '#1d1a4a', LINE = '#5a4fd8', SOFT = '#b8b3ff', ACC = '#ff5fa8', DIM = '#6b66a0', PAPER = '#f4f3fd'
const SANS = "'Hiragino Sans',sans-serif"
const canvas = document.querySelector('canvas')
const g = canvas.getContext('2d')
const BASE = Date.UTC(2026, 0, 1, 9, 0, 0)
const ROOT = '/work/app'
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const mix = (a, b, u) => a + (b - a) * u
const io = u => { const k = clamp(u); return k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2 }
const out = u => 1 - (1 - clamp(u)) ** 4

// ───── 台本（s は物語の秒）─────
const spawns = [
  [3.4, 1, 'general-purpose', 'バグを直す', 'claude-opus-5-6'],
  [3.9, 2, 'Explore', '原因の場所を探す', 'claude-haiku-5-5'],
  [4.4, 3, 'code-reviewer', '差分を見直す', 'claude-sonnet-5-6'],
  [4.9, 4, 'debugger', '再現して調べる', 'claude-opus-5-6'],
]
const calls = [
  [6.1, 2, 'Read session.ts'], [6.7, 4, 'Bash npm test'], [7.3, 3, 'Read auth.ts'], [7.9, 1, 'Edit auth.ts'],
  [9.2, 2, 'Read login.ts'], [9.8, 1, 'Edit session.ts'], [10.5, 3, 'Read session.ts'],
]
for (let i = 0; i < 7; i++) calls.push([11.3 + i * 0.17, 1, ['Read auth.ts', 'Grep token', 'Edit session.ts'][i % 3]])
calls.push([12.9, 1, 'Bash npm test'])
for (let i = 0; i < 13; i++) calls.push([11.5 + i * 0.26, 4, ['Grep stack', 'Read auth.ts', 'Bash npm test'][i % 3]])
calls.push([15.6, 4, 'Bash npm test'])
for (let i = 0; i < 5; i++) calls.push([11.4 + i * 0.7, 2, 'Grep signIn'], [11.7 + i * 0.7, 3, 'Read auth.ts'])
calls.sort((a, b) => a[0] - b[0])
const ends = { 2: 17.5, 3: 17.9, 4: 18.3, 1: 18.7 }
// [始まり, 終わり, だれ, 場所, 種類, +, −]
const touches = [
  [6.1, 6.1, 2, 'src/session.ts', 'read'], [7.3, 7.3, 3, 'src/auth.ts', 'read'], [7.9, 8.5, 1, 'src/auth.ts', 'write', 12, 4],
  [9.2, 9.2, 2, 'src/routes/login.ts', 'read'], [9.8, 10.3, 1, 'src/session.ts', 'write', 9, 2], [10.5, 10.5, 3, 'src/session.ts', 'read'],
]
const agentsAt = s => spawns.filter(v => v[0] <= s).map(([t, n, type, description, model]) => {
  const mine = calls.filter(c => c[1] === n && c[0] <= s), last = mine.at(-1), end = ends[n] <= s ? ends[n] : undefined
  return { id: `a${n}`, agentId: `agent-${n}`, n, type, description, model, status: end ? 'done' : 'running', startedAt: BASE + t * 1000,
    tools: mine.length, doing: last?.[2] ?? '', ...(last ? { struckAt: BASE + last[0] * 1000 } : {}), ...(end ? { endedAt: BASE + end * 1000 } : {}) }
})
const filesAt = s => {
  const list = []
  for (const [t0, t1, n, path, kind, add = 0, del = 0] of touches) {
    if (t0 > s) continue
    let file = list.find(v => v.path === `${ROOT}/${path}`)
    if (!file) list.push(file = { path: `${ROOT}/${path}`, state: 'read', edits: 0, added: 0, removed: 0, by: [], at: 0, last: 'read', isBusy: false })
    if (kind === 'write' && s < t1) { file.isBusy = true; continue }
    file.at = BASE + t1 * 1000; file.last = kind; file.isBusy = false; file.by = [...new Set([...file.by, String(n)])]
    if (kind === 'write') { file.state = 'edit'; file.edits++; file.added += add; file.removed += del }
  }
  return list
}

// ───── 描く道具 ─────
const picture = async drawn => {
  const im = new Image()
  im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawn.source.replace('<style>', '<style>*{animation-play-state:paused!important}'))}`
  await im.decode()
  return im
}
const box = (x, y, w, h, r, fill, stroke, lw = 1) => {
  g.beginPath(); g.roundRect(x, y, w, h, r)
  if (fill) { g.fillStyle = fill; g.fill() }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke() }
}
const say = (s, x, y, size, { fill = INK, w = 400, align = 'left', font = SANS, edge, lw = 0 } = {}) => {
  g.font = `${w} ${size}px ${font}`; g.textAlign = align; g.lineJoin = 'round'
  if (edge) { g.strokeStyle = edge; g.lineWidth = lw; g.strokeText(s, x, y) }
  g.fillStyle = fill; g.fillText(s, x, y)
}
const paper = () => {
  g.fillStyle = PAPER; g.fillRect(0, 0, 1920, 1080)
  g.fillStyle = '#dcd9fb'
  for (let y = 0; y < 300; y += 18) for (let x = 0; x < 620 - y * 2; x += 18) {
    const r = 4.6 * (1 - (x + y * 2) / 620), k = (y / 18) % 2 ? 9 : 0
    if (r > 0.4) for (const [px, py] of [[1912 - x - k, 8 + y], [8 + x + k, 1072 - y]]) { g.beginPath(); g.arc(px, py, r, 0, 7); g.fill() }
  }
}
/** 斜めの帯の字幕。左から滑り込み、左へ抜ける。 */
const caption = (T, t0, t1, big, small, y = 470, x = 70) => {
  if (T < t0 || T > t1) return
  const dx = -1300 * (1 - out((T - t0) / 0.3)) - 1300 * clamp((T - t1 + 0.2) / 0.2) ** 2
  g.font = `900 72px ${SANS}`
  const w = Math.max(g.measureText(big).width + 90, 380)
  g.save(); g.translate(x + dx, y); g.transform(1, 0, -0.17, 1, 0, 0)
  g.fillStyle = ACC; g.fillRect(14, 14, w, 118); g.fillStyle = INK; g.fillRect(0, 0, w, 118)
  say(big, 45, 84, 72, { fill: '#fff', w: 900 })
  if (small) {
    g.font = `600 32px ${SANS}`
    const w2 = g.measureText(small).width + 56
    g.fillStyle = '#fff'; g.fillRect(-10, 146, w2, 60); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(-10, 146, w2, 60)
    say(small, 18, 188, 32, { w: 600 })
  }
  g.restore()
}
/** 白い集中線。 */
const rays = (cx, cy, r0, col, n, seed) => {
  g.fillStyle = col
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832 + Math.sin(i * 91.7 + seed) * 0.05, w = 0.008 + 0.012 * Math.abs(Math.sin(i * 37.3 + seed)), r = r0 * (1 + 0.35 * Math.abs(Math.sin(i * 17.9 + seed)))
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    g.lineTo(cx + Math.cos(a - w) * 1500, cy + Math.sin(a - w) * 1500); g.lineTo(cx + Math.cos(a + w) * 1500, cy + Math.sin(a + w) * 1500); g.fill()
  }
}

// ───── アプリの画面（再現）─────
const WIN = { x: 100, y: 60, w: 1720, h: 960 }
const PK = 1.2, PW = 340 * PK
const PX = WIN.x + WIN.w - PW - 22, PY = WIN.y + 70
const PROMPT = 'ログインがすぐ切れるバグを直して。調査とレビューも並行で。'
const rowY = (list, n) => PY + (46 + 26 + (agentTree(list).findIndex(r => r.agent.n === n) + 0.5) * 86) * PK

const drawApp = async s => {
  const { x, y, w, h } = WIN, open = io((s - 3.05) / 0.4)
  box(x + 14, y + 18, w, h, 22, SOFT); box(x, y, w, h, 22, '#fff', INK, 4)
  g.save(); g.beginPath(); g.roundRect(x + 2, y + 2, w - 4, h - 4, 20); g.clip()
  g.fillStyle = '#f3f2fb'; g.fillRect(x, y, 250, h)
  g.fillStyle = '#e2e0f4'; g.fillRect(x + 250, y, 2, h); g.fillRect(x + 250, y + 52, w, 2)
  ;['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(x + 30 + i * 24, y + 27, 7.5, 0, 7); g.fill() })
  box(x + 18, y + 72, 214, 40, 10, '#fff', '#d9d6f2', 1.5); say('＋ 新しいセッション', x + 34, y + 98, 15, { w: 600 })
  say('最近', x + 30, y + 150, 13, { fill: DIM })
  box(x + 18, y + 164, 214, 38, 9, '#dedbfa'); say('ログインのバグ修正', x + 32, y + 189, 15, { w: 600 })
  say('テストの追加', x + 32, y + 231, 15, { fill: DIM }); say('README の整理', x + 32, y + 273, 15, { fill: DIM })
  say('ログインのバグ修正', x + 276, y + 34, 16, { w: 600 })

  const left = x + 250, right = mix(x + w, PX - 22, open), cw = Math.min(right - left - 80, 900), cx = (left + right) / 2 - cw / 2
  const sent = s >= 2.3
  if (sent) {
    g.font = `400 20px ${SANS}`
    const bw = g.measureText(PROMPT).width + 44
    box(cx + cw - bw, y + 86 + 14 * (1 - out((s - 2.3) / 0.25)), bw, 56, 16, '#eceafb'); say(PROMPT, cx + cw - bw + 22, y + 121 + 14 * (1 - out((s - 2.3) / 0.25)), 20)
  }
  const reply = (t0, str, yy, more) => { if (s >= t0) say(str.slice(0, Math.ceil((s - t0) * 45)), cx, yy, 20, more) }
  reply(2.75, '手分けして進めます。サブエージェントを 4 体起動します。', y + 200)
  spawns.forEach(([t, , type, desc], i) => {
    if (s < t) return
    const n = i + 1, yy = y + 232 + i * 58, k = out((s - t) / 0.25), done = s >= ends[n]
    g.globalAlpha = k; box(cx, yy, cw, 46, 10, '#faf9ff', '#dcd9f5', 1.5)
    g.fillStyle = done ? '#1f9363' : LINE; g.beginPath(); g.arc(cx + 24, yy + 23, done ? 7 : 5 + 2 * Math.sin(s * 9 + i), 0, 7); g.fill()
    say(`Agent（${type}）`, cx + 44, yy + 30, 17, { w: 600 }); say(desc, cx + 300, yy + 30, 17, { fill: DIM })
    say(done ? '完了' : '実行中', cx + cw - 18, yy + 30, 15, { fill: done ? '#1f9363' : LINE, align: 'right', w: 600 }); g.globalAlpha = 1
  })
  reply(19.1, '直しました。原因は、トークンの更新もれです。', y + 520, { w: 600 })
  reply(19.7, '・auth.ts と session.ts を修正', y + 562); reply(20.1, '・テストはすべて成功', y + 598)

  box(cx, y + h - 116, cw, 84, 18, '#fff', !sent ? LINE : '#cfcbf0', 2)
  const typed = !sent ? PROMPT.slice(0, Math.floor(clamp((s - 0.35) / 1.55) * PROMPT.length)) : ''
  say(typed || (sent ? '返信する…' : '何をしますか？'), cx + 24, y + h - 67, 20, { fill: typed ? INK : '#a5a1cc' })
  g.font = `400 20px ${SANS}`
  if (!sent && typed && (s < 1.9 || s * 2 % 1 < 0.5)) { g.fillStyle = LINE; g.fillRect(cx + 27 + g.measureText(typed).width, y + h - 86, 2.5, 26) }
  const press = s > 2.15 && s < 2.35 ? 0.86 : 1
  g.fillStyle = typed ? LINE : '#c9c6ea'; g.beginPath(); g.arc(cx + cw - 42, y + h - 74, 20 * press, 0, 7); g.fill(); say('↑', cx + cw - 42, y + h - 66, 22, { fill: '#fff', w: 700, align: 'center' })

  if (open > 0) {
    const px = PX + (1 - open) * (PW + 60)
    g.fillStyle = '#e2e0f4'; g.fillRect(px - 20, y + 52, 2, h); g.fillStyle = '#fbfaff'; g.fillRect(px - 18, y + 54, PW + 60, h)
    const at = BASE + s * 1000, page = agentsPages(340, agentsAt(s), at).pages[0], files = filesKoma(340, filesAt(s), ROOT, at)
    g.drawImage(await picture(page), px, PY, PW, page.height * PK)
    g.drawImage(await picture(files), px, PY + (page.height + 6) * PK, PW, files.height * PK)
  }
  g.restore()
}

// ───── カメラ: [s, 倍率, 見る点 x, y, 画面での置き場 x] ─────
const wide = [1, 960, 540, 960]
const pc = PX + PW / 2
const four = [2.15, pc, PY + (72 + 172) * PK, 1370]
const shots = [
  [0, 1.32, 1080, 700, 960], [2.2, 1.32, 1080, 700, 960], [2.9, ...wide], [3.4, ...wide], [4.3, ...four], [8.5, ...four],
  [9.05, 2.15, pc, PY + 560 * PK, 1370], [10.9, 2.15, pc, PY + 560 * PK, 1370],
  [11.5, ...four], [12.6, ...four], [12.95, 4.1, pc, PY + (72 + 3.5 * 86) * PK, 960], [14.35, 4.1, pc, PY + (72 + 3.5 * 86) * PK, 960],
  [14.9, 3.5, pc, PY + (72 + 43) * PK, 1090], [17, 3.5, pc, PY + (72 + 43) * PK, 1090],
  [17.5, ...four], [19.0, ...four], [19.7, ...wide], [30, ...wide],
]
const cam = s => {
  let i = shots.findIndex(v => v[0] > s); if (i < 1) i = i === 0 ? 1 : shots.length - 1
  const a = shots[i - 1], b = shots[i], u = io((s - a[0]) / (b[0] - a[0]))
  return [Math.exp(mix(Math.log(a[1]), Math.log(b[1]), u)), mix(a[2], b[2], u), mix(a[3], b[3], u), mix(a[4], b[4], u)]
}
/** 画面の秒 → 物語の秒。当たりの前後だけ、ゆっくりにする。 */
const APP0 = 3.5
const warp = T => {
  let left = T - APP0, s = 0
  for (const [to, speed] of [[13.42, 1], [13.78, 0.45], [15.88, 1], [16.2, 0.5], [99, 1]]) {
    const need = (to - s) / speed
    if (left <= need) return s + left * speed
    left -= need; s = to
  }
}
const unwarp = s => { let a = APP0, b = 60; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; warp(m) < s ? a = m : b = m } return a }

/** 1体の行だけを、大きく切り出す。hit は技を呼んでからの秒。 */
const strip = async (type, n, name, hit, x, y, w, h) => {
  const at = BASE + 60000 + hit * 1000
  const page = agentsPages(330, [{ id: `m${n}`, agentId: `m${n}`, n, type, description: name, model: 'claude-opus-5-6', status: 'running', startedAt: BASE, tools: hit < 0 ? 9 : 10, doing: 'Bash npm test', ...(hit < 0 ? {} : { struckAt: BASE + 60000 }) }], at).pages[0]
  const k = w / 312
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = '#fff'; g.fillRect(x, y, w, h)
  g.drawImage(await picture(page), x - 10 * k, y + h / 2 - 114 * k, 330 * k, page.height * k); g.restore()
}
const DUEL = [
  [['code-reviewer', 3, '差分を見直す'], ['debugger', 4, '原因を突き止める']],
  [['refactor', 5, '重複をまとめる'], ['data-analyst', 6, 'ログを数える']],
  [['web-fetch', 7, '資料を取りに行く'], ['tester', 8, 'テストを走らせる']],
  [['Explore', 9, '呼び出し元を探す'], ['claude-code-guide', 10, '使い方を調べる']],
]
const APP1 = unwarp(21.6), DUEL_EACH = 1.2, END0 = APP1 + DUEL.length * DUEL_EACH

export const frame = async T => {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1
  if (T < 1.55) {
    const c = T + 0.12 - 0.56, sh = c > 0 && c < 0.3 ? (0.3 - c) * 60 : 0
    await strip('general-purpose', 1, 'バグを直す', T + 0.12, 0, 0, 1920, 1080)
    if (sh) g.drawImage(canvas, Math.sin(T * 190) * sh, Math.cos(T * 230) * sh)
    return
  }
  if (T < APP0) {
    const t = T - 1.55
    g.fillStyle = INK; g.fillRect(0, 0, 1920, 1080); rays(960, 540, 640, '#3a3480', 90, Math.floor(T * 12))
    const slam = (t0, fn) => { if (t < t0) return; const k = 1 + 1.6 * (1 - out((t - t0) / 0.22)); g.save(); g.translate(960, 540); g.scale(k, k); g.rotate(-0.045); fn(); g.restore() }
    slam(0, () => say('Claude Code の裏側で、', 0, -70, 84, { fill: '#fff', w: 800, align: 'center' }))
    slam(0.55, () => say('漫画が始まる。', 0, 110, 170, { fill: '#fff', w: 900, align: 'center', edge: ACC, lw: 26 }))
    return
  }
  if (T < APP1) {
    const s = warp(T), [k, cx, cy, ax] = cam(s)
    paper(); g.save()
    const q = s > 13.46 && s < 13.76 ? (13.76 - s) * 60 : s > 15.9 && s < 16.2 ? (16.2 - s) * 50 : 0
    g.translate(ax + Math.sin(T * 190) * q, 540 + Math.cos(T * 230) * q); g.scale(k, k); g.translate(-cx, -cy)
    await drawApp(s); g.restore()
    const cap = (a, b, ...rest) => caption(T, unwarp(a), unwarp(b), ...rest)
    cap(0.2, 2.6, 'いつも通り、頼む。', null, 170)
    cap(4.2, 5.9, '職を持って、出動。', '種類ごとにキャラが決まる')
    cap(6.0, 8.6, 'ツールのたび、技。', '読むと軽く、書くと重い')
    cap(9.0, 11.0, 'ファイルも見える。', 'だれが、どこを、何行変えたか')
    cap(13.0, 14.45, '10 手ごとに、必殺技！', null, 880)
    cap(15.2, 17.1, '15 手で、覚醒。', null, 880)
    cap(17.4, 19.1, '終われば、決めポーズ', null, 470, 20)
    say('※ アプリの画面は再現イメージ。時間は短縮しています', 24, 1062, 20, { fill: DIM, edge: '#fff', lw: 6 })
    return
  }
  if (T < END0) {
    const i = Math.floor((T - APP1) / DUEL_EACH), t = (T - APP1) % DUEL_EACH
    g.fillStyle = INK; g.fillRect(0, 0, 1920, 1080)
    for (const j of [0, 1]) {
      const [type, n, name] = DUEL[i][j], dx = (j ? 1 : -1) * 1920 * (1 - out(t / 0.16)), hit = t + 0.1
      await strip(type, n, name, hit, dx, j * 545, 1920, 535)
    }
    return
  }
  const t = T - END0
  paper(); rays(960, 430, 760, '#e3e0fc', 80, 3)
  const pop = (t0, y, fn) => { if (t < t0) return; const k = mix(1.5, 1, out((t - t0) / 0.25)); g.save(); g.translate(960, y); g.scale(k, k); fn(); g.restore() }
  pop(0, 400, () => { g.save(); g.rotate(-0.035); g.fillStyle = ACC; g.fillRect(-606, -126, 1240, 236); g.fillStyle = INK; g.fillRect(-620, -140, 1240, 236); say('manga-mod', 0, 34, 160, { fill: '#fff', w: 900, align: 'center' }); g.restore() })
  pop(0.3, 590, () => say('サブエージェントが漫画になる、Claude Code の mod', 0, 0, 44, { w: 700, align: 'center' }))
  pop(0.6, 740, () => { box(-760, -56, 1520, 100, 20, '#fff', INK, 5); say('/plugin install manga-mod --marketplace m0rio/manga-mod', 0, 11, 38, { w: 700, align: 'center', font: 'Menlo,monospace', fill: LINE }) })
  pop(0.9, 880, () => say('github.com/m0rio/manga-mod　MIT・無料', 0, 0, 36, { fill: DIM, w: 600, align: 'center' }))
}

const query = new URLSearchParams(location.search), only = query.get('t')
const PARTS = 4, part = query.get('part')
const list = only ? only.split(',').map(Number) : Array.from({ length: Math.round(DURATION * FPS) }, (_, i) => i / FPS)
try {
  await fetch('/log', { method: 'POST', body: `app終 ${APP1.toFixed(2)} 締め ${END0.toFixed(2)}` })
  for (const [i, T] of list.entries()) {
    if (part !== null && i % PARTS !== Number(part)) continue
    await frame(T)
    const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.96))
    await fetch(`/frame/${i}`, { method: 'POST', body: blob })
  }
  await fetch('/done', { method: 'POST' })
} catch (e) { await fetch('/log', { method: 'POST', body: String(e.stack) }); await fetch('/done', { method: 'POST' }) }
