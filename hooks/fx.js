// manga-mod: 演出。職ごとの「気」の色と技、必殺技、登場、覚醒、完了、中断の見せ場を SVG の文字列に組み立てる。
// DOM も時計も使わない関数だけを置く。
//
// 組み立ては pixelfx（https://github.com/patch-gg/pixelfx, MIT）の考え方にならった。コードと絵は写していない。
// - 段取り: 溜め（集まる）→ 解放（1〜2コマの白い決めコマ）→ 当たりで止める → 広がる → 余韻 → 消える。
// - 床の輪は平たい楕円。奥の半分は体の後ろ、手前の半分は体の前に描く。
// - 火の粉や石は、速く飛び出して、ゆっくり落ちる。1つずつ大きさ・速さ・間を変える。
//
// 絵の決まりは draw.js と同じ（Sakuga VFX）。面はベタ塗り、ぼかしとグラデーションは使わない。薄れて消えず、縮んで消える。
// 職の技だけは、職ごとの「気」の色（影・面・明るい面・芯の4色）で塗る。芯は白く、輪郭は影の色。
//
// 座標: どの関数も、キャラクターの足もとの中心を原点にする。右が +x、上が -y。
// 時間: c は「当たった瞬間から c 秒」。負なら、まだ振りかぶっている。t は「出来事から t 秒」。
// 絵は1秒ごとに描き直されるので、動きはどれも負の遅延で「いまの時点」から再生する。終わった動きは出さない。

const INK = '#1d1a4a'
const WHITE = '#ffffff'
const TAU = Math.PI * 2

/** 職ごとの「気」の色。deep は輪郭と影、mid は面、lit は明るい面、hot は芯。 */
export const EL = {
  hero: { deep: '#d6301a', mid: '#ff8a1e', lit: '#ffd23d', hot: '#fffbe0' },
  blade: { deep: '#d03c84', mid: '#ff5fa8', lit: '#ffc7e0', hot: '#ffffff' },
  scout: { deep: '#1d1a4a', mid: '#5a4fd8', lit: '#b8b3ff', hot: '#ffffff' },
  tactician: { deep: '#0f8a66', mid: '#3fd6a4', lit: '#c4f7e2', hot: '#ffffff' },
  brawn: { deep: '#74482a', mid: '#c98a4b', lit: '#f3d9a6', hot: '#fff8e6' },
  sage: { deep: '#b97a00', mid: '#ffcf3d', lit: '#fff3b0', hot: '#ffffff' },
  mage: { deep: '#6a2fc0', mid: '#c86bff', lit: '#f1cfff', hot: '#ffffff' },
  lancer: { deep: '#1d1a4a', mid: '#ffe03d', lit: '#fff9b8', hot: '#ffffff' },
  archer: { deep: '#0d7f96', mid: '#35c6e8', lit: '#c5f3ff', hot: '#ffffff' },
  guard: { deep: '#2b5fd0', mid: '#6fa8ff', lit: '#d3e6ff', hot: '#ffffff' },
}

/**
 * 職ごとの技。name は必殺技の名前、word はそのときの描き文字、enter は登場のしかた、
 * body は一撃のときの体の動き、shift はそのとき体が前へ出る量、trail は残像の数。
 */
export const MOVES = {
  hero: { name: '爆炎拳', word: 'don', enter: 'slam', body: 'fx-b-hit', shift: 4, trail: 0 },
  blade: { name: '桜花一閃', word: 'shu', enter: 'blink', body: 'fx-b-hit', shift: 4, trail: 1 },
  scout: { name: '瞬影', word: 'shu', enter: 'blink', body: 'fx-b-dash', shift: 7, trail: 3 },
  tactician: { name: '旋風陣', word: 'shu', enter: 'summon', body: 'fx-b-cast', shift: -2, trail: 0 },
  brawn: { name: '大地割り', word: 'don', enter: 'slam', body: 'fx-b-slam', shift: 0, trail: 0 },
  sage: { name: '言霊', word: 'pon', enter: 'summon', body: 'fx-b-cast', shift: -2, trail: 0 },
  mage: { name: '星辰弾', word: 'pon', enter: 'summon', body: 'fx-b-cast', shift: -2, trail: 0 },
  lancer: { name: '雷槍', word: 'shu', enter: 'slam', body: 'fx-b-hit', shift: 4, trail: 2 },
  archer: { name: '流星矢', word: 'shu', enter: 'blink', body: 'fx-b-shot', shift: -4, trail: 0 },
  guard: { name: '鉄壁', word: 'kachi', enter: 'slam', body: 'fx-b-hit', shift: 4, trail: 0 },
}

/** 効果の動き。draw.js の CSS に足して使う。 */
export const FX_CSS = `.cb{transform-box:fill-box;transform-origin:50% 100%}
.cl{transform-box:fill-box;transform-origin:0 50%}
.ns{vector-effect:non-scaling-stroke}
@keyframes fx-pop{0%{scale:0}10%{scale:1.2}20%,52%{scale:1}100%{scale:0}}
@keyframes fx-hold{0%{scale:0}7%{scale:1.14}14%,78%{scale:1}100%{scale:0}}
@keyframes fx-fl{0%{scale:0}5%{scale:.8}55%{scale:1.16}96%{scale:1.04}100%{scale:0}}
@keyframes fx-go{0%{translate:0 0;scale:0}4%{translate:0 0;scale:1}100%{translate:var(--x) var(--y);scale:0}}
@keyframes fx-shot{0%{translate:0 0;scale:0}5%{scale:1}78%{translate:var(--x) var(--y);scale:1}100%{translate:var(--x) var(--y);scale:0}}
@keyframes fx-stick{0%{translate:0 0;scale:0}4%{scale:1}30%,80%{translate:var(--x) var(--y);scale:1}100%{translate:var(--x) var(--y);scale:0}}
@keyframes fx-puff{0%{translate:0 0;scale:0}16%{scale:1.12}28%{scale:1}100%{translate:var(--x) var(--y);scale:0}}
@keyframes fx-ring{0%{scale:0}2%{scale:.14}100%{scale:1}}
@keyframes fx-thin{0%,45%{stroke-width:var(--w,4px)}100%{stroke-width:0}}
@keyframes fx-tx{0%{translate:0 0}100%{translate:var(--x) 0}}
@keyframes fx-ty{0%{transform:translateY(0);animation-timing-function:cubic-bezier(.15,.6,.4,1)}45%{transform:translateY(var(--h));animation-timing-function:cubic-bezier(.6,0,.85,.45)}100%{transform:translateY(var(--y,0px))}}
@keyframes fx-sz{0%{scale:0}6%,72%{scale:1}100%{scale:0}}
@keyframes fx-rot{to{rotate:var(--r,360deg)}}
@keyframes fx-cut{0%{scale:0;rotate:-44deg}3%{scale:.5;rotate:-40deg}20%{scale:1.07;rotate:0deg}30%,56%{scale:1;rotate:0deg}100%{scale:0;rotate:16deg}}
@keyframes fx-slit{0%{scale:0 1}9%{scale:1 1.5}16%,46%{scale:1 1}100%{scale:1 0}}
@keyframes fx-beam{0%{scale:0 .4}8%{scale:1 1.3}16%,58%{scale:1 1}100%{scale:1 0}}
@keyframes fx-crack{0%{stroke-dashoffset:1;stroke-width:var(--w,1.8px)}16%,62%{stroke-dashoffset:0;stroke-width:var(--w,1.8px)}100%{stroke-dashoffset:0;stroke-width:0}}
@keyframes fx-rise{0%{scale:1 0}14%{scale:1 1.16}24%,58%{scale:1 1}100%{scale:1 0}}
@keyframes fx-pillar{0%{scale:.2 0}12%{scale:1.2 1}24%,46%{scale:1 1}100%{scale:0 1}}
@keyframes fx-gather{0%{translate:var(--x) var(--y);scale:0}12%{scale:1}100%{translate:0 0;scale:0}}
@keyframes fx-swell{0%{scale:0}100%{scale:1}}
@keyframes fx-charge{0%{scale:0}80%{scale:1.06}99%{scale:1}100%{scale:0}}
@keyframes fx-bump{0%{scale:1.9}40%{scale:.92}100%{scale:1}}
@keyframes fx-band{0%{scale:1 0}9%{scale:1 1.12}16%,84%{scale:1 1}100%{scale:1 0}}
@keyframes fx-slide{0%{translate:var(--x) 0}16%{translate:0 0}84%{translate:var(--z,-6px) 0}100%{translate:var(--z,-6px) 0}}
@keyframes fx-run{from{translate:0 0}to{translate:var(--x) 0}}
@keyframes fx-stamp{0%{scale:3.2;rotate:-24deg}55%{scale:.86;rotate:3deg}75%{scale:1.08;rotate:0deg}100%{scale:1;rotate:0deg}}
@keyframes fx-orbit{from{translate:var(--x) 0}to{translate:calc(var(--x)*-1) 0}}
@keyframes fx-b-wind{0%{transform:translateX(2px)}100%{transform:translateX(-3px) scale(.97,1.04)}}
@keyframes fx-b-hit{0%{transform:translateX(-8px) scale(1.2,.94)}9%{transform:translateX(5px) scale(.95,1.03)}15%,40%{transform:translateX(4px)}100%{transform:translateX(0)}}
@keyframes fx-b-dash{0%{transform:translateX(-22px) scale(1.34,.9)}9%{transform:translateX(9px) scale(.94,1.03)}15%,42%{transform:translateX(7px)}100%{transform:translateX(0)}}
@keyframes fx-b-slam{0%{transform:translateY(-10px) scale(.94,1.12)}9%{transform:translateY(2px) scale(1.1,.88)}16%,40%{transform:translateY(0)}100%{transform:translateY(0)}}
@keyframes fx-b-cast{0%{transform:translateX(3px) scale(1.05,.96)}10%{transform:translateX(-3px) scale(.97,1.04)}18%,42%{transform:translateX(-2px)}100%{transform:translateX(0)}}
@keyframes fx-b-shot{0%{transform:translateX(2px)}8%{transform:translateX(-6px) scale(.95,1.03)}16%,40%{transform:translateX(-4px)}100%{transform:translateX(0)}}
@keyframes fx-quake{0%{transform:translate(0,3px)}14%{transform:translate(-2.4px,-2.4px)}28%{transform:translate(2px,2px)}42%{transform:translate(-1.6px,-1.2px)}58%{transform:translate(1.2px,1px)}76%{transform:translate(-.6px,-.5px)}100%{transform:translate(0,0)}}
@keyframes fx-recoil{0%{transform:translate(0,0) rotate(0deg)}18%{transform:translate(-9px,-5px) rotate(-16deg)}100%{transform:translate(-7px,-3px) rotate(-12deg)}}
@keyframes fx-thud{0%{transform:translateY(-12px)}34%{transform:translateY(0)}52%{transform:translateY(-4px)}70%,100%{transform:translateY(0)}}
@keyframes fx-leap{0%{transform:translateY(0) scale(1.1,.84)}16%{transform:translateY(-4px) scale(.94,1.1)}44%{transform:translateY(-17px) scale(1,1)}72%{transform:translateY(0) scale(1.06,.92)}86%{transform:translateY(-3px)}100%{transform:translateY(0)}}
@keyframes fx-in-slam{from{transform:translateY(-84px) scale(.9,1.16)}to{transform:translateY(0) scale(.9,1.16)}}
@keyframes fx-in-land{0%{transform:scale(1.22,.68)}30%{transform:scale(.94,1.1)}55%{transform:scale(1.03,.97)}100%{transform:scale(1,1)}}
@keyframes fx-in-blink{0%{transform:translateX(-56px) scale(1.5,.86)}55%{transform:translateX(6px) scale(.93,1.05)}100%{transform:translateX(0) scale(1,1)}}
@keyframes fx-in-rise{0%{transform:scale(.6,0)}55%{transform:scale(1.08,1.12)}100%{transform:scale(1,1)}}
@keyframes fx-surge{0%{transform:translateY(2px) scale(1.06,.9)}30%{transform:translateY(-2px) scale(.97,1.05)}100%{transform:translateY(0)}}`

// ───────── 数と形の小道具 ─────────

const f = v => {
  const s = String(Math.round(v * 10) / 10)

  return s.startsWith('0.') ? s.slice(1) : s.startsWith('-0.') ? `-${s.slice(2)}` : s
}

const sec = v => {
  const s = (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, '')

  return s === '-0' || s === '' ? '0' : s.replace(/^(-?)0\./, '$1.')
}

const hash = s => {
  let h = 2166136261

  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }

  return h >>> 0
}

/** 種から決まる乱数。描き直しても同じ形になる。 */
const rng = seed => {
  let a = hash(String(seed))

  return (lo = 1, hi) => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296

    return hi === undefined ? r * lo : lo + r * (hi - lo)
  }
}

const OUT = 'cubic-bezier(.2,.8,.3,1)'
const FAST = 'cubic-bezier(.1,.9,.2,1)'

/**
 * c 秒の時点で、o 秒に始まって d 秒続く動き。list は [名前, 緩急] の並びで、1つの形に重ねて掛ける。
 * もう終わっていれば null を返す（その形は出さない）。
 */
const mv = (c, o, d, list) =>
  c - o >= d ? null : list.map(([name, ease = 'linear']) => `${name} ${sec(d)}s ${ease} ${sec(o - c)}s both`).join(',')

/** 塗りと輪郭の属性。 */
const ink = (fill, stroke, w = 1.2) =>
  stroke === undefined ? `fill="${fill}"` : `fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`

/** 色をまとめて掛ける入れ物。中身が無ければ、入れ物ごと出さない。 */
const box = (paint, inner) => (inner === '' ? '' : `<g ${paint}>${inner}</g>`)

/** 動く形1つ。a が null（終わっている）なら出さない。 */
const sh = (d, paint, a, vars = '', cls = 'c') => (a === null ? '' : `<path class="${cls}" d="${d}" ${paint} style="${vars}animation:${a}"/>`)

/** 動く入れ物。中の形はまとめて動く。 */
const grp = (inner, a, vars = '', cls = 'c') => (a === null || inner === '' ? '' : `<g class="${cls}" style="${vars}animation:${a}">${inner}</g>`)

/** 原点を (x, y) に置いた入れ物。中の動きは、その点まわりになる。 */
const at = (x, y, inner, more = '') => (inner === '' ? '' : `<g transform="translate(${f(x)},${f(y)})${more}">${inner}</g>`)

/** 形のひな型（x,y の組で書いた path）を、回して、広げて、(x, y) に置く。 */
const tf = (d, x, y, deg = 0, s = 1, sy = s) => {
  const a = (deg * Math.PI) / 180
  const cs = Math.cos(a)
  const sn = Math.sin(a)

  return d.replace(/(-?\d*\.?\d+),(-?\d*\.?\d+)/g, (_, px, py) => {
    const u = Number(px) * s
    const v = Number(py) * sy

    return `${f(x + u * cs - v * sn)},${f(y + u * sn + v * cs)}`
  })
}

// ひな型。どれも原点が中心で、先が +x を向く。
const TONGUE = 'M0,-4C5,-5.6 9,-2.6 15,.8C9.6,1.4 6,5.2 0,4Q-3,0 0,-4Z'
const PETAL = 'M-4,0C-2.2,-3.4 2,-3.6 4,-1.3L3,0L4,1.3C2,3.6 -2.2,3.4 -4,0Z'
const LEAF = 'M-5,0Q0,-3.8 5,0Q0,3.8 -5,0Z'
const SHARD = 'M-3.6,0L0,-1.7L3.6,0L0,1.7Z'
const KUNAI = 'M-8,-.9L0,-.9L2.4,-3L10,0L2.4,3L0,.9L-8,.9Z'
const ARROW = 'M-14,-.8L3,-.8L3,-3L10,0L3,3L3,.8L-14,.8Z'
const BLADE = 'M0,-9Q8.4,0 0,9Q3.6,0 0,-9Z'

/** 四つ角の光。w は横の伸び、k は腰のくびれ。 */
const star4 = (x, y, r, w = 0.7, k = 0.16) => {
  const q = r * k
  const rw = r * w

  return (
    `M${f(x)},${f(y - r)}Q${f(x + q)},${f(y - q)} ${f(x + rw)},${f(y)}Q${f(x + q)},${f(y + q)} ${f(x)},${f(y + r)}` +
    `Q${f(x - q)},${f(y + q)} ${f(x - rw)},${f(y)}Q${f(x - q)},${f(y - q)} ${f(x)},${f(y - r)}Z`
  )
}

/** 星形や多角形の頂点。inner を 1 より小さくすると、1つおきにへこんで星になる。 */
const ngon = (x, y, r, n, turn = 0, inner = 1) => {
  let d = ''

  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * TAU
    const rr = i % 2 ? r * inner : r

    d += `${i ? 'L' : 'M'}${f(x + Math.cos(a) * rr)},${f(y + Math.sin(a) * rr)}`
  }

  return `${d}Z`
}

/** ぎざぎざの星。sx で横に伸ばす。 */
const jag = (rand, x, y, r, spikes, sx = 1, turn = 0) => {
  let d = ''
  const rot = rand(TAU)

  for (let i = 0; i < spikes * 2; i++) {
    const m = i % 2 ? rand(0.36, 0.5) : rand(0.78, 1.16)
    const a = rot + turn + (i / (spikes * 2)) * TAU

    d += `${i ? 'L' : 'M'}${f(x + Math.cos(a) * r * m * sx)},${f(y + Math.sin(a) * r * m)}`
  }

  return `${d}Z`
}

/** 石。 */
const rock = (rand, x, y, r) => {
  let d = ''
  const n = 5 + Math.floor(rand(2))
  const rot = rand(TAU)

  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU
    const rr = r * rand(0.72, 1.12)

    d += `${i ? 'L' : 'M'}${f(x + Math.cos(a) * rr)},${f(y + Math.sin(a) * rr)}`
  }

  return `${d}Z`
}

/** 雲の外形。まるいこぶを並べる。 */
const cloud = (rand, x, y, r, lobes = 6) => {
  const pts = []

  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * TAU + rand(-0.2, 0.2)
    const rr = r * rand(0.62, 0.86)

    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.82])
  }

  let d = `M${f(pts[0][0])},${f(pts[0][1])}`

  for (let i = 1; i <= lobes; i++) {
    const p = pts[i - 1]
    const q = pts[i % lobes]
    const rr = Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.6

    d += `A${f(rr)},${f(rr)} 0 0 1 ${f(q[0])},${f(q[1])}`
  }

  return `${d}Z`
}

/** 稲妻。p から q へ、折れながら細っていく。 */
const bolt = (rand, p, q, amp, w) => {
  const n = 5
  const dx = q[0] - p[0]
  const dy = q[1] - p[1]
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  const top = []
  const bottom = []

  for (let i = 0; i <= n; i++) {
    const u = i / n
    const off = i === 0 || i === n ? 0 : (i % 2 ? 1 : -1) * amp * rand(0.5, 1)
    const cx = p[0] + dx * u + nx * off
    const cy = p[1] + dy * u + ny * off
    const half = w * (1 - u * 0.8) + 0.3

    top.push([cx + nx * half, cy + ny * half])
    bottom.push([cx - nx * half, cy - ny * half])
  }

  return [...top, ...bottom.reverse()].map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)},${f(y)}`).join('') + 'Z'
}

/** 三日月。原点から len の長さで、ang の向きに開く。 */
const crescent = (len, ang, thick) => {
  const R = len * 0.9
  const cx = -Math.cos(ang - Math.PI / 2) * R * 0.86
  const cy = -Math.sin(ang - Math.PI / 2) * R * 0.86
  const a0 = ang - Math.PI / 2 - 0.62
  const sweep = 1.24
  const N = 12
  let d = ''

  for (let i = 0; i <= N; i++) {
    const a = a0 + sweep * (i / N)

    d += `${i ? 'L' : 'M'}${f(cx + Math.cos(a) * R)},${f(cy + Math.sin(a) * R)}`
  }
  for (let i = N; i >= 0; i--) {
    const q = i / N
    const a = a0 + sweep * q
    const rr = R - thick * Math.sin(q * Math.PI) ** 0.7

    d += `L${f(cx + Math.cos(a) * rr)},${f(cy + Math.sin(a) * rr)}`
  }

  return `${d}Z`
}

// ───────── 部品 ─────────

/** 決めコマ。当たった瞬間の1コマだけ出る、墨のぎざぎざと白い星。漫画のベタフラッシュ。 */
const impact = (c, x, y, r, { rand, o = 0, sx = 1.2 }) =>
  grp(`<path d="${jag(rand, x, y, r, 8, sx)}" fill="${INK}"/><path d="${star4(x, y, r * 0.7, sx * 0.9, 0.14)}" fill="${WHITE}"/>`, mv(c, o, 0.09, [['fx-fl']]))

/** 弧の斬撃。原点を軸に、半径 R で a0 から a1 まで振った刃の跡。先（a1）の側が太い。 */
const arcSlash = (R, a0, a1, thick) => {
  const N = 14
  let d = ''

  for (let i = 0; i <= N; i++) {
    const a = a0 + (a1 - a0) * (i / N)

    d += `${i ? 'L' : 'M'}${f(Math.cos(a) * R)},${f(Math.sin(a) * R)}`
  }
  for (let i = N; i >= 0; i--) {
    const q = i / N
    const a = a0 + (a1 - a0) * q
    const rr = R - thick * Math.sin(Math.PI * q ** 1.5) ** 0.8

    d += `L${f(Math.cos(a) * rr)},${f(Math.sin(a) * rr)}`
  }

  return `${d}Z`
}

/** 輪。広がりながら、線が細って消える。奥行きを出すときは ry を小さくする。 */
const ring = (c, x, y, rx, ry, col, { o = 0, d = 0.36, w = 4, ease = OUT } = {}) => {
  const a = mv(c, o, d, [['fx-ring', ease], ['fx-thin', 'cubic-bezier(.5,0,.9,.5)']])

  return a === null
    ? ''
    : `<ellipse class="c ns" cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="none" stroke="${col}" style="--w:${w}px;animation:${a}"/>`
}

/** 床の輪の半分。side が -1 なら奥（体の後ろ）、1 なら手前（体の前）。 */
const halfRing = (c, x, y, rx, ry, col, side, { o = 0, d = 0.46, w = 4 } = {}) => {
  const a = mv(c, o, d, [['fx-ring', OUT], ['fx-thin', 'cubic-bezier(.5,0,.9,.5)']])

  return a === null
    ? ''
    : at(x, y, `<path class="ns" d="M${f(-rx)},0A${f(rx)},${f(ry)} 0 0 ${side < 0 ? 1 : 0} ${f(rx)},0" fill="none" stroke="${col}" stroke-linecap="round" style="--w:${w}px;animation:${a}"/>`)
}

/** ぎざぎざの星を3枚重ねた、当たりの炸裂。影の色、面、芯の順。 */
const blast = (c, x, y, r, e, { rand, o = 0, d = 0.46, sx = 1, spikes = 9, name = 'fx-pop' }) =>
  grp(
    `<path d="${jag(rand, x, y, r, spikes, sx)}" ${ink(e.mid, e.deep, 1.5)}/>` +
      `<path d="${jag(rand, x, y, r * 0.66, spikes, sx, 0.2)}" fill="${e.lit}"/>` +
      `<path d="${jag(rand, x, y, r * 0.36, spikes - 2, sx, 0.4)}" fill="${e.hot}"/>`,
    mv(c, o, d, [[name, OUT]]),
  )

/** 飛び散る火花。細いくさびが、外へ飛びながら縮む。 */
const sparks = (c, x, y, e, { rand, n = 5, dir = 0, fan = 1.2, r0 = 4, len = 7, go = 16, o = 0, d = 0.36, fill = e.lit, line = e.deep }) => {
  let out = ''

  for (let i = 0; i < n; i++) {
    const a = dir + (n === 1 ? 0 : (i / (n - 1) - 0.5) * fan) + rand(-0.12, 0.12)
    const l = len * rand(0.7, 1.3)
    const g = go * rand(0.7, 1.3)
    const px = x + Math.cos(a) * r0
    const py = y + Math.sin(a) * r0

    out += sh(
      tf('M0,-1.1L1,0L0,1.1L-.3,0Z', px, py, (a * 180) / Math.PI, l, 1.2),
      '',
      mv(c, o + rand(0.04), d * rand(0.8, 1.2), [['fx-go', OUT]]),
      `--x:${f(Math.cos(a) * g)}px;--y:${f(Math.sin(a) * g)}px;`,
    )
  }

  return out === '' ? '' : box(ink(fill, line, 0.8), out)
}

/** 舞い上がる粒。ひし形が、ゆっくり上って縮む。 */
const motes = (c, x, y, e, { rand, n = 4, spread = 12, up = 20, o = 0, d = 0.7, size = 1, fill = e.mid, line = e.deep }) => {
  let out = ''

  for (let i = 0; i < n; i++) {
    const px = x + rand(-spread, spread)
    const py = y + rand(-spread * 0.6, spread * 0.6)

    out += sh(
      tf(SHARD, px, py, rand(-40, 40), 0.56 * size * rand(0.7, 1.3)),
      '',
      mv(c, o + rand(0.14), d * rand(0.75, 1.2), [['fx-go', OUT]]),
      `--x:${f(rand(-5, 9))}px;--y:${f(-up * rand(0.6, 1.3))}px;`,
    )
  }

  return out === '' ? '' : box(ink(fill, line, 0.8), out)
}

/** 流線。一方向へ伸びて、尾が追いついて消える。 */
const streaks = (c, x, y, { rand, n = 4, len = 24, spread = 14, dir = -1, o = 0, d = 0.34, col = '#5a4fd8' }) => {
  let out = ''

  for (let i = 0; i < n; i++) {
    const oy = rand(-spread, spread)
    const l = len * rand(0.5, 1.3)
    const lag = rand(0.25) * d
    const a = mv(c, o + lag, d - lag, [['mm-streak']])

    if (a !== null) {
      out += `<line x1="${f(x)}" y1="${f(y + oy)}" x2="${f(x + dir * l)}" y2="${f(y + oy)}" stroke-width="${f(rand(1, 2.4))}" pathLength="1" stroke-dasharray="1 2" style="animation:${a}"/>`
    }
  }

  return out === '' ? '' : `<g stroke="${col}" stroke-linecap="round">${out}</g>`
}

/** 放物線で飛ぶ形。横は等速、縦は上がって落ちる。回りながら、最後に縮んで消える。 */
const toss = (c, d, { x, h, y = 0, o = 0, dur = 0.7, rot = 0 }) =>
  sh(
    d,
    '',
    mv(c, o, dur, [['fx-tx'], ['fx-ty'], ['fx-sz'], ...(rot === 0 ? [] : [['fx-rot']])]),
    `--x:${f(x)}px;--h:${f(h)}px;--y:${f(y)}px;${rot === 0 ? '' : `--r:${Math.round(rot)}deg;`}`,
  )

/** 煙。ふくらんで、流れて、縮んで消える。影の色の雲に、左上へずらした明るい面を重ねる。 */
const puff = (c, x, y, r, { rand, dx = 0, dy = -8, o = 0, d = 0.7, fill = WHITE, shade = '#b8b3ff', line = '#5a4fd8', lobes = 6 }) => {
  const a = mv(c, o, d, [['fx-puff', OUT]])

  if (a === null) {
    return ''
  }

  const seed = rand(1e6)

  return (
    `<g class="c" style="--x:${f(dx)}px;--y:${f(dy)}px;animation:${a}">` +
    `<path d="${cloud(rng(seed), x, y, r, lobes)}" ${ink(shade, line, 1.4)}/>` +
    `<path d="${cloud(rng(seed), x - r * 0.1, y - r * 0.16, r * 0.76, lobes)}" fill="${fill}"/></g>`
  )
}

/** 炎の舌。dir の向きへ飛びながら縮む。 */
const tongues = (c, x, y, e, { rand, n = 3, dir = 0, fan = 0.6, len = 13, go = 18, o = 0, d = 0.42 }) => {
  let out = ''

  for (let i = 0; i < n; i++) {
    const a = dir + (n === 1 ? 0 : (i / (n - 1) - 0.5) * fan)
    const deg = (a * 180) / Math.PI + rand(-8, 8)
    const s = (len / 15) * rand(0.8, 1.25)
    const px = x + Math.cos(a + Math.PI / 2) * (i - (n - 1) / 2) * 7
    const py = y + Math.sin(a + Math.PI / 2) * (i - (n - 1) / 2) * 7
    const g = go * rand(0.7, 1.25)
    const anim = mv(c, o + i * 0.025, d * rand(0.85, 1.15), [['fx-go', OUT]])

    out += grp(
      `<path d="${tf(TONGUE, px, py, deg, s)}" ${ink(e.mid, e.deep, 1.2)}/><path d="${tf(TONGUE, px + Math.cos(a) * 1.5, py + Math.sin(a) * 1.5, deg, s * 0.55)}" fill="${e.lit}"/>`,
      anim,
      `--x:${f(Math.cos(a) * g)}px;--y:${f(Math.sin(a) * g - 3)}px;`,
    )
  }

  return out
}

/** 稲妻。2つの形を交互に見せて、ちらつかせる。 */
const zap = (c, p, q, e, { rand, amp = 5, w = 2.6, o = 0, d = 0.3 }) => {
  if (c - o >= d) {
    return ''
  }

  const seed = rand(1e6)
  const one = salt =>
    `<path d="${bolt(rng(`${seed}${salt}`), p, q, amp, w)}" ${ink(e.mid, e.deep, 1.6)}/><path d="${bolt(rng(`${seed}${salt}`), p, q, amp, w * 0.3)}" fill="${e.hot}"/>`
  const phase = sec(o - c)

  return grp(
    `<g style="animation:mm-ab .1s linear ${phase}s infinite">${one('a')}</g><g style="opacity:0;animation:mm-ba .1s linear ${phase}s infinite">${one('b')}</g>`,
    mv(c, o, d, [['fx-hold']]),
  )
}

/** うずまき。開きながら回り、縮んで消える。濃い線に、明るい線を重ねる。 */
const swirl = (c, x, y, r, e, { o = 0, d = 0.6 } = {}) => {
  const spin = mv(c, o, d, [['fx-pop', OUT], ['fx-rot', OUT]])

  if (spin === null) {
    return ''
  }

  let path = ''

  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * TAU * 1.7
    const rr = 2 + (i / 18) * r

    path += `${i ? 'L' : 'M'}${f(Math.cos(a) * rr)},${f(Math.sin(a) * rr)}`
  }

  return at(
    x,
    y,
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round" style="--r:-320deg;animation:${spin}"><path d="${path}" stroke="${e.deep}" stroke-width="3.6"/><path d="${path}" stroke="${e.lit}" stroke-width="1.4"/></g>`,
  )
}

// ───────── 職ごとの一撃 ─────────
// どれも { back, under, front, quake } を返す。
// back は文字と体の後ろ（大きな形、行を横切るもの）、under は体のすぐ後ろ、front は体の前（火花、欠片、決めコマ）。
// quake は、舞台をゆらすか。tip は武器の先、hand は武器を持つ手、deg は武器の向き。

const STRIKES = {
  /** 熱血: 炎の拳。当たった所で炎が弾け、炎の舌が前へ飛ぶ。 */
  hero: (c, { e, p, rand, isHeavy, tip }) => {
    const x = tip[0] + 5
    const y = tip[1]

    return {
      back:
        ring(c, x + 2, y, 11 * p, 27 * p, e.deep, { o: 0.03, d: 0.4, w: 5 }) +
        (isHeavy ? ring(c, x + 9, y, 8 * p, 20 * p, e.mid, { o: 0.11, d: 0.36, w: 4 }) : '') +
        tongues(c, x + 9, y, e, { rand, n: isHeavy ? 5 : 3, fan: 1.15, len: 19 * p, go: 27 * p, o: 0.05, d: 0.5 }) +
        blast(c, x + 4, y, 19 * p, e, { rand, o: 0.03, d: 0.5, sx: 1.25, spikes: 10 }),
      front:
        impact(c, x + 7, y, 17 * p, { rand }) +
        sparks(c, x + 4, y, e, { rand, n: isHeavy ? 6 : 4, fan: 2.5, go: 23 * p, len: 8, o: 0.04, fill: e.lit }) +
        motes(c, x + 8, y - 4, e, { rand, n: isHeavy ? 6 : 4, spread: 14, up: 26, o: 0.1 }),
      under: streaks(c, -16, -34, { rand, n: 5, len: 26, spread: 16 }),
      quake: isHeavy,
    }
  },

  /** 剣士: 桜の一閃。刃の跡が大きな弧を描き、細い斬り筋が遅れて開き、花びらが散る。 */
  blade: (c, { e, p, rand, isHeavy, flip, tip, hand, deg }) => {
    const R = Math.hypot(tip[0] - hand[0], tip[1] - hand[1]) + 5
    const a1 = (deg * Math.PI) / 180 + 0.14
    const a0 = a1 - (flip > 0 ? 1.8 : 2.3)
    const arc = (r, o, w) => {
      const a = mv(c, o, 0.52, [['fx-cut', OUT]])

      return a === null
        ? ''
        : at(
            hand[0],
            hand[1],
            `<g style="animation:${a}"><path d="${arcSlash(r, a0, a1, w)}" ${ink(e.mid, e.deep, 1.4)}/><path d="${arcSlash(r - 1.4, a0 + 0.16, a1 - 0.03, w * 0.42)}" fill="${e.hot}"/></g>`,
          )
    }
    let petals = ''

    for (let i = 0; i < (isHeavy ? 8 : 5); i++) {
      petals += toss(c, tf(PETAL, tip[0] + rand(-16, 6), tip[1] + rand(-24, 6) * flip, rand(360), rand(0.9, 1.5)), {
        x: rand(8, 38),
        h: -rand(8, 22),
        y: rand(8, 26),
        o: 0.05 + rand(0.12),
        dur: rand(0.75, 1.1),
        rot: rand(-420, 420),
      })
    }

    const far = isHeavy ? 88 : 60
    const slit =
      sh(`M0,0Q${f(far / 2)},-3.4 ${far},0Q${f(far / 2)},3.4 0,0Z`, ink(e.mid, e.deep, 1), mv(c, 0.04, 0.54, [['fx-slit', FAST]]), '', 'cl') +
      sh(`M3,0Q${f(far / 2)},-1.3 ${far - 5},0Q${f(far / 2)},1.3 3,0Z`, `fill="${e.hot}"`, mv(c, 0.04, 0.54, [['fx-slit', FAST]]), '', 'cl')

    return {
      back: arc(R * p, 0.01, 12 * p) + (isHeavy ? arc(R * 0.66, 0.09, 8) : '') + at(tip[0] - 6, tip[1] * 1 - 2 * flip, slit, ` rotate(${-7 * flip})`),
      front:
        box(ink(e.lit, e.deep, 0.9), petals) +
        impact(c, tip[0] + 2, tip[1], 13 * p, { rand }) +
        sh(star4(tip[0] + far * 0.6, tip[1] - 5 * flip, 8, 1.6, 0.1), ink(WHITE, e.deep, 1.1), mv(c, 0.1, 0.36, [['fx-pop', OUT]])) +
        sparks(c, tip[0] + 2, tip[1], e, { rand, n: isHeavy ? 5 : 3, dir: 0.2 * flip, fan: 1.6, go: 20, o: 0.05 }),
      under: streaks(c, -16, -34, { rand, n: 5, len: 24, spread: 16 }),
    }
  },

  /** 斥候: 影の苦無。残像を引いて踏み込み、影の十字が切れて、苦無が扇に飛んで刺さる。 */
  scout: (c, { e, p, rand, isHeavy, flip, tip }) => {
    const x = tip[0] + 7
    const y = tip[1]
    let knives = ''
    const n = isHeavy ? 3 : 2

    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * 0.34 * flip
      const go = (isHeavy ? 46 : 32) + rand(-4, 6)
      const deg = (a * 180) / Math.PI

      knives += grp(
        `<path d="${tf('M-40,0L-12,-2.6L-12,2.6Z', x, y, deg)}" ${ink(e.lit, e.mid, 1)}/>` +
          `<path d="${tf(KUNAI, x, y, deg, 1.6)}" ${ink('#c3c7e6', INK, 1.3)}/>`,
        mv(c, 0.03 + i * 0.04, 0.66, [['fx-stick', FAST]]),
        `--x:${f(Math.cos(a) * go)}px;--y:${f(Math.sin(a) * go)}px;`,
      )
    }

    const mark = (ang, o) => {
      const a = mv(c, o, 0.46, [['fx-cut', OUT]])

      return a === null
        ? ''
        : at(x, y, `<g style="animation:${a}"><path d="${crescent(42 * p, ang, 7.4 * p)}" ${ink(e.deep, e.lit, 1.2)}/><path d="${crescent(42 * p, ang, 2.6 * p)}" fill="${e.lit}"/></g>`)
    }

    return {
      back: mark(-0.8, 0.02) + mark(0.8, 0.08) + ring(c, x, y, 16 * p, 16 * p, e.mid, { o: 0.05, d: 0.34, w: 3 }) + knives,
      front: impact(c, x, y, 13 * p, { rand, o: 0.01 }) + sparks(c, x, y, e, { rand, n: isHeavy ? 6 : 4, fan: 5, go: 20, o: 0.06, fill: e.lit, line: e.deep }),
      under:
        puff(c, -10, -6, 7, { rand, dx: -16, dy: -5, o: 0, d: 0.6, shade: e.lit, line: e.mid }) +
        puff(c, -2, -4, 5, { rand, dx: -9, dy: -8, o: 0.04, d: 0.5, shade: e.lit, line: e.mid }) +
        streaks(c, -12, -30, { rand, n: 6, len: 32, spread: 22, col: e.mid }),
    }
  },

  /** 軍師: 風の刃。扇のひと振りで、うずが巻き、風の刃が前へ重なって飛び、葉が舞い上がる。 */
  tactician: (c, { e, p, rand, isHeavy, tip }) => {
    const x = tip[0] + 5
    const y = tip[1] - 2
    let blades = ''
    const n = isHeavy ? 3 : 2

    for (let i = 0; i < n; i++) {
      const s = [2.5, 1.9, 3][i] * p
      const py = y + [0, -11, 10][i]

      blades += grp(
        `<path d="${tf(BLADE, x, py, 0, s)}" ${ink(e.mid, e.deep, 1.3)}/><path d="${tf('M1.4,-6.4Q6.2,0 1.4,6.4Q4,0 1.4,-6.4Z', x, py, 0, s)}" fill="${e.hot}"/>`,
        mv(c, 0.03 + i * 0.08, 0.56, [['fx-go', OUT]]),
        `--x:${f((isHeavy ? 52 : 36) + i * 8)}px;--y:${f([0, -4, 4][i])}px;`,
      )
    }

    let leaves = ''

    for (let i = 0; i < (isHeavy ? 7 : 4); i++) {
      leaves += toss(c, tf(LEAF, x + rand(-12, 8), y + rand(-12, 16), rand(360), rand(0.8, 1.25)), {
        x: rand(12, 44),
        h: -rand(14, 30),
        y: -rand(0, 12),
        o: 0.05 + rand(0.14),
        dur: rand(0.65, 1),
        rot: rand(-500, 500),
      })
    }

    return {
      back: swirl(c, x, y, 17 * p, e, { o: 0.02, d: 0.6 }) + blades,
      front: box(ink(e.mid, e.deep, 0.9), leaves) + impact(c, x, y, 11 * p, { rand }),
      under: streaks(c, -14, -34, { rand, n: 4, len: 22, spread: 15, col: e.mid }),
    }
  },

  /** 怪力: 大地割り。槌が床を打ち、輪が走り、床が割れて、石が跳ね上がる。 */
  brawn: (c, { e, p, rand, isHeavy, tip }) => {
    const x = tip[0] + 3
    const y = 0
    let stones = ''
    const n = isHeavy ? 8 : 5

    for (let i = 0; i < n; i++) {
      stones += toss(c, rock(rand, x + rand(-7, 7), y - 3, rand(2.2, 4.4) * p), {
        x: rand(-26, 30),
        h: -rand(16, 40) * p,
        y: 1,
        o: 0.03 + rand(0.07),
        dur: rand(0.55, 0.9),
        rot: rand(-300, 300),
      })
    }

    const crack = (pts, o, w) => {
      const a = mv(c, o, 0.85, [['fx-crack', FAST]])

      return a === null ? '' : `<path d="M${pts}" pathLength="1" stroke-dasharray="1" style="--w:${w}px;animation:${a}"/>`
    }
    const k = isHeavy ? 1.4 : 1
    const cracks =
      crack(`${f(x)},${y}l${f(6 * k)},1.8l${f(5 * k)},-2l${f(7 * k)},2.4l${f(6 * k)},-1.6l${f(7 * k)},1.4`, 0.02, 2.2) +
      crack(`${f(x)},${y}l${f(-6 * k)},2l${f(-5 * k)},-1.8l${f(-7 * k)},2l${f(-6 * k)},-1.2`, 0.03, 2) +
      crack(`${f(x)},${y}l2.4,3.4l-2.8,3l2,2.6`, 0.04, 1.7) +
      crack(`${f(x + 11 * k)},${y - 0.2}l3.4,4l-1.2,2.4`, 0.09, 1.3) +
      crack(`${f(x - 11 * k)},${y + 0.2}l-3,3.6l1.4,2`, 0.1, 1.3)

    return {
      back: halfRing(c, x, y, 50 * p, 10 * p, e.deep, -1, { o: 0.02, w: 5 }) + halfRing(c, x, y, 32 * p, 6.5 * p, e.mid, -1, { o: 0.12, w: 4 }),
      front:
        halfRing(c, x, y, 50 * p, 10 * p, e.deep, 1, { o: 0.02, w: 5 }) +
        halfRing(c, x, y, 32 * p, 6.5 * p, e.mid, 1, { o: 0.12, w: 4 }) +
        box(`fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round"`, cracks) +
        puff(c, x - 12, y - 6, 8.4 * p, { rand, dx: -22, dy: -7, o: 0.03, d: 0.8, shade: e.lit, line: e.deep }) +
        puff(c, x + 13, y - 6, 7.4 * p, { rand, dx: 21, dy: -8, o: 0.05, d: 0.8, shade: e.lit, line: e.deep }) +
        (isHeavy ? puff(c, x, y - 10, 6.4, { rand, dx: 3, dy: -18, o: 0.09, d: 0.7, shade: e.lit, line: e.deep }) : '') +
        blast(c, x, y - 5, 17 * p, e, { rand, o: 0.02, d: 0.5, sx: 1.6, spikes: 9 }) +
        box(ink(e.mid, INK, 1.1), stones) +
        impact(c, x, y - 5, 15 * p, { rand, sx: 1.7 }),
      quake: true,
    }
  },

  /** 学者: 言霊。かざした手から光が差し、文字の玉が飛び、頁が舞う。 */
  sage: (c, { e, p, rand, isHeavy, glyphs, tip }) => {
    const x = tip[0] + 3
    const y = tip[1]
    let orbs = ''
    const n = isHeavy ? 3 : 2

    for (let i = 0; i < n; i++) {
      const py = y + (i - (n - 1) / 2) * 15
      const r = 7.4 * p

      orbs += grp(
        `<circle cx="${f(x + 6)}" cy="${f(py)}" r="${f(r)}" ${ink(e.lit, e.deep, 1.5)}/>` +
          `<text x="${f(x + 6)}" y="${f(py + r * 0.5)}" font-size="${f(r * 1.36)}" font-weight="700" text-anchor="middle" fill="${INK}">${glyphs[i % glyphs.length]}</text>`,
        mv(c, 0.04 + i * 0.07, 0.62, [['fx-shot', OUT]]),
        `--x:${f((isHeavy ? 44 : 30) + rand(-3, 8))}px;--y:${f((i - (n - 1) / 2) * 6)}px;`,
      )
    }

    let pages = ''

    for (let i = 0; i < (isHeavy ? 5 : 3); i++) {
      const px = 10 + rand(-3, 7)
      const py = -30 + rand(-3, 3)
      const turn = rand(-30, 30)

      pages += grp(
        `<path d="${tf('M-4.2,-5.4L4.2,-5.4L4.2,5.4L-4.2,5.4Z', px, py, turn)}" ${ink(WHITE, INK, 1.1)}/>` +
          `<path d="${tf('M-2.2,-2.6L2.2,-2.6M-2.2,0L2.2,0M-2.2,2.6L1,2.6', px, py, turn)}" fill="none" stroke="${e.deep}" stroke-width=".9"/>`,
        mv(c, 0.03 + i * 0.05, rand(0.65, 0.95), [['fx-tx'], ['fx-ty'], ['fx-sz'], ['fx-rot']]),
        `--x:${f(rand(-18, 34))}px;--h:${f(-rand(24, 42))}px;--y:${f(-rand(4, 18))}px;--r:${Math.round(rand(-300, 300))}deg;`,
      )
    }

    // 光の筋。手から扇に開く。
    let rays = ''

    for (let i = 0; i < 7; i++) {
      const a = -1.05 + i * 0.35
      const l = (i % 2 ? 19 : 29) * p

      rays += `M${f(x + Math.cos(a - 0.1) * 7)},${f(y + Math.sin(a - 0.1) * 7)}L${f(x + Math.cos(a) * l)},${f(y + Math.sin(a) * l)}L${f(x + Math.cos(a + 0.1) * 7)},${f(y + Math.sin(a + 0.1) * 7)}Z`
    }

    return {
      back: sh(rays, ink(e.lit, e.deep, 1.1), mv(c, 0.02, 0.5, [['fx-pop', OUT]])) + ring(c, x, y, 20 * p, 20 * p, e.mid, { o: 0.04, d: 0.36, w: 4 }) + orbs,
      front:
        pages +
        impact(c, x, y, 13 * p, { rand }) +
        sh(star4(x - 6, y - 17, 6.4), ink(WHITE, e.deep, 1.2), mv(c, 0.12, 0.44, [['fx-pop']])) +
        sh(star4(x + 14, y + 14, 4.6), ink(WHITE, e.deep, 1.2), mv(c, 0.2, 0.4, [['fx-pop']])),
    }
  },

  /** 術士: 魔法陣。足もとに陣が回り、杖の先に輪が開いて、星が弾ける。 */
  mage: (c, { e, p, rand, isHeavy, W, tip }) => {
    const x = tip[0] + 2
    const y = tip[1]
    // 足もとの陣。振りかぶりのうちに現れて、回る。
    const circle = mv(c, -W, W + 0.86, [['fx-hold', OUT], ['fx-rot']])
    const floor =
      circle === null
        ? ''
        : `<g transform="scale(1,.3)"><g fill="none" stroke-linejoin="round" style="--r:200deg;animation:${circle}">` +
          `<circle r="${f(30 * p)}" stroke="${e.deep}" stroke-width="2.4"/><circle r="${f(23 * p)}" stroke="${e.mid}" stroke-width="3.6"/>` +
          `<path d="${ngon(0, 0, 23 * p, 3, -Math.PI / 2)}${ngon(0, 0, 23 * p, 3, Math.PI / 2)}" stroke="${e.deep}" stroke-width="2.6"/></g></g>`
    // 杖の先の輪。こちらを向いた陣が、開いて回る。
    const turn = mv(c, 0.02, 0.62, [['fx-pop', OUT], ['fx-rot']])
    const r = 17 * p
    let ticks = ''

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU

      ticks += `M${f(Math.cos(a) * r * 0.76)},${f(Math.sin(a) * r * 0.76)}L${f(Math.cos(a) * r)},${f(Math.sin(a) * r)}`
    }

    const rune =
      turn === null
        ? ''
        : at(
            x,
            y,
            `<g style="--r:160deg;animation:${turn}"><circle r="${f(r)}" fill="${e.lit}" stroke="${e.deep}" stroke-width="1.8"/>` +
              `<circle r="${f(r * 0.76)}" fill="${WHITE}" stroke="${e.mid}" stroke-width="1.4"/><path d="${ticks}" fill="none" stroke="${e.deep}" stroke-width="1.3"/>` +
              `<path d="${ngon(0, 0, r * 0.76, 4, 0.4)}${ngon(0, 0, r * 0.76, 4, 0.4 + Math.PI / 4)}" fill="none" stroke="${e.mid}" stroke-width="1.2" stroke-linejoin="round"/></g>`,
          )
    let stars = ''

    for (let i = 0; i < (isHeavy ? 6 : 4); i++) {
      const a = -1.3 + i * (isHeavy ? 0.52 : 0.86)
      const g = (isHeavy ? 36 : 26) * rand(0.85, 1.2)

      stars += sh(star4(x + Math.cos(a) * 6, y + Math.sin(a) * 6, rand(4.4, 6.6)), '', mv(c, 0.06 + i * 0.03, 0.56, [['fx-shot', OUT]]), `--x:${f(Math.cos(a) * g)}px;--y:${f(Math.sin(a) * g)}px;`)
    }

    return {
      under: floor,
      back:
        rune +
        sh(ngon(x, y, 12 * p, 12, 0.2, 0.42), ink(e.mid, e.deep, 1.3), mv(c, 0.03, 0.5, [['fx-pop', OUT]])) +
        sh(ngon(x, y, 6.4 * p, 12, 0.5, 0.42), `fill="${e.hot}"`, mv(c, 0.03, 0.5, [['fx-pop', OUT]])) +
        box(ink(e.lit, e.deep, 1.1), stars),
      front: impact(c, x, y, 13 * p, { rand }) + motes(c, 0, -6, e, { rand, n: isHeavy ? 6 : 4, spread: 20, up: 28, o: -0.06, d: 0.9, size: 1.3, fill: e.lit }),
    }
  },

  /** 槍兵: 雷の突き。穂先から光のくさびが伸び、稲妻が前へ抜けて、雷が弾ける。 */
  lancer: (c, { e, p, rand, isHeavy, tip, hand }) => {
    const x = tip[0] + 1
    const y = tip[1]
    const far = isHeavy ? 72 : 48
    const wedge = (h, paint) => sh(`M${f(x - 4)},${f(y - h)}L${f(x + far)},${f(y)}L${f(x - 4)},${f(y + h)}Z`, paint, mv(c, 0.01, 0.42, [['fx-slit', FAST]]), '', 'cl')

    return {
      back:
        wedge(6 * p, ink(e.mid, e.deep, 1.3)) +
        wedge(2.4 * p, `fill="${e.hot}"`) +
        zap(c, [x + 4, y], [x + far * 0.86, y + rand(-7, 7)], e, { rand, amp: 9 * p, w: 4.4 * p, o: 0.03, d: 0.4 }) +
        zap(c, [x, y - 2], [x + 20, y - 24 * p], e, { rand, amp: 5, w: 3, o: 0.05, d: 0.3 }) +
        zap(c, [x, y + 2], [x + 18, y + 20 * p], e, { rand, amp: 5, w: 3, o: 0.09, d: 0.3 }) +
        ring(c, x + 2, y, 8 * p, 23 * p, e.deep, { o: 0.03, d: 0.34, w: 4 }) +
        blast(c, x + 4, y, 13 * p, e, { rand, o: 0.02, d: 0.44, sx: 1.5, spikes: 8 }),
      front:
        impact(c, x + 2, y, 14 * p, { rand, sx: 1.5 }) +
        sparks(c, x + 3, y, e, { rand, n: isHeavy ? 7 : 4, fan: 3, go: 26, len: 9, o: 0.05, fill: e.mid, line: e.deep }),
      under:
        streaks(c, hand[0] - 14, y, { rand, n: 5, len: 44, spread: 6, dir: 1, o: -0.02, d: 0.28, col: e.deep }) + streaks(c, -16, -34, { rand, n: 4, len: 24, spread: 15 }),
      quake: isHeavy,
    }
  },

  /** 射手: 流れ星の矢。弦が鳴り、矢が尾を引いて行を横切り、先で星がまたたく。 */
  archer: (c, { e, p, rand, isHeavy, reach, tip }) => {
    const x = tip[0]
    const y = tip[1]
    const far = Math.max(70, reach - x - 18)
    const dur = isHeavy ? 0.34 : 0.3
    const fly = mv(c, 0.02, dur, [['fx-tx', 'cubic-bezier(.25,.7,.6,1)'], ['fx-sz']])
    const tail = 70 * p
    const arrow =
      fly === null
        ? ''
        : `<g class="c" style="--x:${f(far)}px;animation:${fly}">` +
          `<path d="M${f(x - tail)},${f(y)}L${f(x)},${f(y - 6 * p)}L${f(x + 5)},${f(y)}L${f(x)},${f(y + 6 * p)}Z" ${ink(e.mid, e.deep, 1.2)}/>` +
          `<path d="M${f(x - tail * 0.62)},${f(y)}L${f(x)},${f(y - 2.6 * p)}L${f(x + 2)},${f(y)}L${f(x)},${f(y + 2.6 * p)}Z" fill="${e.hot}"/>` +
          `<path d="${tf(ARROW, x + 7, y, 0, 1.4)}" ${ink(WHITE, INK, 1.2)}/></g>`
    let twinkles = ''
    const n = isHeavy ? 6 : 4

    for (let i = 0; i < n; i++) {
      const u = (i + 0.6) / n

      twinkles += sh(star4(x + far * u, y + rand(-8, 8), rand(3.6, 6.6)), '', mv(c, 0.03 + u * dur * 0.8, 0.42, [['fx-pop']]))
    }

    return {
      back:
        arrow +
        box(ink(WHITE, e.deep, 1.1), twinkles) +
        sh(star4(x + far + 10, y, 13 * p, 1.2, 0.1), ink(e.hot, e.deep, 1.3), mv(c, dur - 0.04, 0.46, [['fx-pop', OUT]])) +
        ring(c, x + far + 10, y, 12 * p, 12 * p, e.mid, { o: dur - 0.04, d: 0.34, w: 4 }) +
        ring(c, x - 3, y, 6, 21 * p, e.deep, { o: 0, d: 0.3, w: 4 }),
      front: impact(c, x + 6, y, 11 * p, { rand, sx: 1.6 }) + sparks(c, x + 2, y, e, { rand, n: isHeavy ? 5 : 3, fan: 2.2, go: 16, o: 0.03 }),
      under: streaks(c, -14, -34, { rand, n: 3, len: 16, spread: 14, dir: -1, col: e.mid }),
    }
  },

  /** 守護: 鉄壁。六角の壁が前に立ち、十字の光が走り、火花がはじける。 */
  guard: (c, { e, p, rand, isHeavy, tip }) => {
    const x = tip[0] + 3
    const y = tip[1] - 3
    const col = isHeavy ? [[-7, -27], [1.5, -13.5], [4, 0], [1.5, 13.5], [-7, 27], [13, -6.75], [13, 6.75], [10, -20.25], [10, 20.25]] : [[-7, -27], [1.5, -13.5], [4, 0], [1.5, 13.5], [-7, 27]]
    let wall = ''

    for (const [dx, dy] of col) {
      wall += sh(ngon(x + dx * p, y + dy * p, 7.6 * p, 6, Math.PI / 6), '', mv(c, 0.02 + Math.abs(dy) * 0.002 + (dx > 8 ? 0.07 : 0), 0.6, [['fx-hold', OUT]]))
    }

    return {
      back:
        box(ink(e.lit, e.deep, 1.6), wall) +
        ring(c, x + 4, y, 10 * p, 30 * p, e.deep, { o: 0.04, d: 0.36, w: 4 }) +
        sh(star4(x + 4, y, 20 * p, 1, 0.08), ink(e.hot, e.mid, 1.3), mv(c, 0.03, 0.46, [['fx-pop', OUT]])),
      front: impact(c, x + 4, y, 14 * p, { rand }) + sparks(c, x + 5, y, e, { rand, n: isHeavy ? 7 : 5, fan: 3, go: 22, len: 8, o: 0.05, fill: '#ffd23d', line: INK }),
      under: streaks(c, -16, -34, { rand, n: 4, len: 22, spread: 15 }),
      quake: isHeavy,
    }
  },
}

const GLYPHS = ['あ', '文', '字', 'A', '?', '!', '{', '#', '知', '理']

/**
 * 一撃の効果。c は当たってからの秒。
 * power は大きさ（軽い技は小さく、重い技は大きく）、flip は向きの変化（±1）、reach は行の右端までの距離、W は振りかぶりの長さ。
 * grip は武器を持つ手と武器の先（chars.js の gripOf）。体の踏み込みの分は、足してから渡す。
 */
export const strikeFx = (cast, c, { seed, grip, power = 1, isHeavy = false, flip = 1, reach = 200, W = 0.14 }) => {
  const rand = rng(`${seed}:${cast}`)
  const pick = Math.floor(rand(GLYPHS.length))
  const glyphs = [0, 1, 2].map(i => GLYPHS[(pick + i * 3) % GLYPHS.length])
  const made = (STRIKES[cast] ?? STRIKES.hero)(c, { e: EL[cast] ?? EL.hero, p: power, rand, isHeavy, flip, reach, W, glyphs, tip: grip.tip, hand: grip.hand, deg: grip.deg })

  return { back: made.back ?? '', under: made.under ?? '', front: made.front ?? '', quake: made.quake === true }
}

// ───────── 必殺技 ─────────

/** 針の形。原点から far まで伸びる、細い菱形。 */
const needle = (far, h, x0 = 0) => `M${f(x0)},0Q${f(far / 2)},${f(-h)} ${f(far)},0Q${f(far / 2)},${f(h)} ${f(x0)},0Z`

/** 光の帯。手もとが太く、先がとがる。影の色、面、芯の3枚を重ねる。一気に伸びて、細って消える。 */
const beam = (c, x, y, far, h, e, { o = 0, d = 0.5 } = {}) => {
  const a = mv(c, o, d, [['fx-beam', FAST]])

  if (a === null) {
    return ''
  }

  const lens = (k, inset) =>
    `M${f(x + inset)},${f(y)}Q${f(x + far * 0.26)},${f(y - h * k)} ${f(x + far - inset * 2)},${f(y)}Q${f(x + far * 0.26)},${f(y + h * k)} ${f(x + inset)},${f(y)}Z`

  return `<g class="cl" style="animation:${a}"><path d="${lens(1, 0)}" ${ink(e.mid, e.deep, 1.4)}/><path d="${lens(0.6, 3)}" fill="${e.lit}"/><path d="${lens(0.26, 7)}" fill="${e.hot}"/></g>`
}

/** 溜め。まわりから粒が集まり、芯が育つ。当たる瞬間（c = 0）に消える。 */
const gather = (c, x, y, e, { rand, W, n = 6, r = 30 }) => {
  let out = ''

  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(0.5)
    const d = r * rand(0.7, 1.2)
    const lag = rand(0.45) * W

    out += sh(
      tf(SHARD, x, y, (a * 180) / Math.PI, rand(0.9, 1.5)),
      '',
      mv(c, -W + lag, W - lag, [['fx-gather', 'cubic-bezier(.5,0,.9,.5)']]),
      `--x:${f(Math.cos(a) * d)}px;--y:${f(Math.sin(a) * d)}px;`,
    )
  }

  return (out === '' ? '' : box(ink(e.lit, e.deep, 0.8), out)) + sh(star4(x, y, 9, 0.8, 0.2), ink(e.hot, e.deep, 1.3), mv(c, -W, W, [['fx-swell', 'ease-in']]))
}

// 必殺技で足す、行を横切る大技。back は文字の後ろ、front は前。
const FINISH = {
  /** 熱血: 炎の帯が行を貫き、道すじで次々に弾ける。 */
  hero: (c, { e, rand, reach, tip }) => {
    const x = tip[0] + 8
    const y = tip[1]
    const far = reach - x - 6
    let pops = ''

    for (let i = 0; i < 3; i++) {
      pops += blast(c, x + far * (0.34 + i * 0.27), y + rand(-5, 5), 14 + i * 3, e, { rand, o: 0.1 + i * 0.08, d: 0.44, spikes: 8 })
    }

    return { back: beam(c, x, y, far, 17, e, { o: 0.02, d: 0.62 }) + pops + tongues(c, x + 24, y, e, { rand, n: 6, fan: 0.9, len: 24, go: 76, o: 0.06, d: 0.62 }) }
  },

  /** 剣士: 三筋の斬り筋が行を走り、花びらが吹雪く。 */
  blade: (c, { e, rand, reach, tip }) => {
    const x = tip[0] - 6
    const y = tip[1]
    const far = reach - x - 4
    let cuts = ''
    let petals = ''

    for (const [i, deg] of [-8, 3, 12].entries()) {
      const a = mv(c, 0.05 + i * 0.07, 0.52, [['fx-slit', FAST]])

      cuts += at(x, y, sh(needle(far, 4), ink(e.mid, e.deep, 1), a, '', 'cl') + sh(needle(far - 6, 1.5, 4), `fill="${e.hot}"`, a, '', 'cl'), ` rotate(${deg})`)
    }
    for (let i = 0; i < 10; i++) {
      petals += toss(c, tf(PETAL, x + rand(10, far), y + rand(-16, 8), rand(360), rand(1, 1.7)), {
        x: rand(-6, 28),
        h: -rand(8, 24),
        y: rand(10, 30),
        o: 0.1 + rand(0.3),
        dur: rand(0.8, 1.2),
        rot: rand(-420, 420),
      })
    }

    return { back: cuts, front: box(ink(e.lit, e.deep, 0.9), petals) }
  },

  /** 斥候: 影の十字が、行に沿って三度切れる。 */
  scout: (c, { e, reach, tip }) => {
    const y = tip[1]
    const step = Math.min(46, (reach - tip[0] - 40) / 3)
    let out = ''

    for (let i = 0; i < 3; i++) {
      const x = tip[0] + 34 + i * step
      const o = 0.1 + i * 0.08

      for (const ang of [-0.8, 0.8]) {
        const a = mv(c, o + (ang > 0 ? 0.04 : 0), 0.42, [['fx-cut', OUT]])

        if (a !== null) {
          out += at(x, y + (i % 2 ? 5 : -5), `<g style="animation:${a}"><path d="${crescent(36, ang, 6.4)}" ${ink(e.deep, e.lit, 1.1)}/><path d="${crescent(36, ang, 2.2)}" fill="${e.lit}"/></g>`)
        }
      }
      out += ring(c, x, y, 14, 14, e.mid, { o: o + 0.03, d: 0.3, w: 3 })
    }

    return { back: out }
  },

  /** 軍師: つむじ風が三つ、大きくなりながら行を渡る。 */
  tactician: (c, { e, rand, tip }) => {
    const y = tip[1] - 2
    let out = ''
    let leaves = ''

    for (let i = 0; i < 3; i++) {
      out += swirl(c, tip[0] + 30 + i * 36, y + (i % 2 ? 6 : -4), 13 + i * 5, e, { o: 0.1 + i * 0.09, d: 0.6 })
    }
    for (let i = 0; i < 8; i++) {
      leaves += toss(c, tf(LEAF, tip[0] + rand(10, 120), y + rand(-12, 16), rand(360), rand(0.9, 1.4)), {
        x: rand(10, 40),
        h: -rand(16, 34),
        y: -rand(0, 14),
        o: 0.1 + rand(0.3),
        dur: rand(0.7, 1.1),
        rot: rand(-500, 500),
      })
    }

    return { back: out, front: box(ink(e.mid, e.deep, 0.9), leaves) }
  },

  /** 怪力: 床の割れ目が行の端まで走り、岩の牙が次々に突き出る。 */
  brawn: (c, { e, rand, reach, tip }) => {
    const x = tip[0] + 3
    const far = reach - x - 10
    let spikes = ''
    let d = `M${f(x)},0`

    for (let i = 0; i < 5; i++) {
      const px = x + 18 + (far - 26) * (i / 4)
      const h = rand(18, 30) * (1 - i * 0.09)
      const w = rand(6, 9)

      spikes += sh(
        `M${f(px - w)},0L${f(px - w * 0.3)},${f(-h * 0.62)}L${f(px + rand(-2, 2))},${f(-h)}L${f(px + w * 0.5)},${f(-h * 0.5)}L${f(px + w)},0Z`,
        '',
        mv(c, 0.07 + i * 0.055, 0.72, [['fx-rise', OUT]]),
        '',
        'cb',
      )
    }
    for (let i = 1; i <= 9; i++) {
      d += `L${f(x + (far * i) / 9)},${f((i % 2 ? 2.4 : -1) * rand(0.6, 1.2))}`
    }

    const a = mv(c, 0.03, 0.95, [['fx-crack', FAST]])

    return {
      back:
        box(ink(e.mid, INK, 1.2), spikes) +
        (a === null ? '' : `<path d="${d}" fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1" style="--w:2.8px;animation:${a}"/>`),
    }
  },

  /** 学者: 文字の輪が、回りながら開く。 */
  sage: (c, { e, tip, glyphs }) => {
    const x = tip[0] + 48
    const y = tip[1] - 2
    const spin = mv(c, 0.08, 0.84, [['fx-hold', OUT], ['fx-rot']])
    let letters = ''

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU

      letters += `<text x="${f(Math.cos(a) * 25)}" y="${f(Math.sin(a) * 25 + 4)}">${glyphs[i % glyphs.length]}</text>`
    }

    return {
      back:
        spin === null
          ? ''
          : at(
              x,
              y,
              `<g style="--r:150deg;animation:${spin}"><circle r="33" fill="${e.lit}" stroke="${e.deep}" stroke-width="1.8"/><circle r="17" fill="${WHITE}" stroke="${e.mid}" stroke-width="1.6"/>` +
                `<g font-size="11" font-weight="700" text-anchor="middle" fill="${INK}">${letters}</g></g>`,
            ),
    }
  },

  /** 術士: 大きな星が尾を引いて飛び、行の端で弾ける。 */
  mage: (c, { e, rand, reach, tip }) => {
    const x = tip[0] + 4
    const y = tip[1]
    const far = reach - x - 24
    const fly = mv(c, 0.05, 0.4, [['fx-tx', 'cubic-bezier(.3,.6,.6,1)'], ['fx-sz']])

    return {
      back:
        (fly === null
          ? ''
          : `<g class="c" style="--x:${f(far)}px;animation:${fly}"><path d="M${f(x - 50)},${f(y)}L${f(x)},${f(y - 8)}L${f(x)},${f(y + 8)}Z" ${ink(e.mid, e.deep, 1.2)}/>` +
            `<path d="${star4(x + 2, y, 16, 1, 0.2)}" ${ink(e.hot, e.deep, 1.4)}/></g>`) +
        blast(c, x + far + 4, y, 21, e, { rand, o: 0.4, d: 0.5, spikes: 10 }) +
        ring(c, x + far + 4, y, 26, 26, e.mid, { o: 0.42, d: 0.4, w: 5 }),
    }
  },

  /** 槍兵: 雷の帯が行を貫き、行の端で弾ける。 */
  lancer: (c, { e, rand, reach, tip }) => {
    const x = tip[0] + 2
    const y = tip[1]
    const far = reach - x - 8

    return {
      back:
        beam(c, x, y, far, 12, e, { o: 0.02, d: 0.56 }) +
        zap(c, [x + 10, y - 3], [x + far * 0.9, y - 12], e, { rand, amp: 10, w: 4.4, o: 0.05, d: 0.44 }) +
        zap(c, [x + 10, y + 3], [x + far * 0.8, y + 12], e, { rand, amp: 10, w: 4.4, o: 0.1, d: 0.44 }) +
        blast(c, x + far, y, 18, e, { rand, o: 0.1, d: 0.46, spikes: 9 }),
    }
  },

  /** 射手: 上下に二の矢、三の矢。 */
  archer: (c, { e, reach, tip }) => {
    const x = tip[0]
    const far = Math.max(70, reach - x - 18)
    let out = ''

    for (const [i, dy] of [-11, 11].entries()) {
      const y = tip[1] + dy
      const o = 0.1 + i * 0.08
      const fly = mv(c, o, 0.32, [['fx-tx', 'cubic-bezier(.25,.7,.6,1)'], ['fx-sz']])

      if (fly !== null) {
        out +=
          `<g class="c" style="--x:${f(far)}px;animation:${fly}"><path d="M${f(x - 60)},${f(y)}L${f(x)},${f(y - 5)}L${f(x + 5)},${f(y)}L${f(x)},${f(y + 5)}Z" ${ink(e.mid, e.deep, 1.2)}/>` +
          `<path d="${tf(ARROW, x + 7, y, 0, 1.3)}" ${ink(WHITE, INK, 1.2)}/></g>`
      }
      out += sh(star4(x + far + 10, y, 11, 1.2, 0.1), ink(e.hot, e.deep, 1.3), mv(c, o + 0.28, 0.42, [['fx-pop', OUT]]))
    }

    return { back: out }
  },

  /** 守護: 壁がもう二枚、前へ押し出される。 */
  guard: (c, { e, tip }) => {
    const y = tip[1] - 3
    let wall = ''

    for (let k = 1; k <= 2; k++) {
      for (let j = -2; j <= 2; j++) {
        wall += sh(ngon(tip[0] + 6 + k * 19 + (j % 2 ? 0 : 6), y + j * 13.5, 7.6, 6, Math.PI / 6), '', mv(c, 0.08 + k * 0.08 + Math.abs(j) * 0.012, 0.56, [['fx-hold', OUT]]))
      }
    }

    return { back: box(ink(e.lit, e.deep, 1.6), wall) + ring(c, tip[0] + 30, y, 16, 44, e.deep, { o: 0.12, d: 0.44, w: 5 }) }
  },
}

/**
 * 必殺技の効果。c は当たってからの秒。W は溜めの長さ。
 * いつもの一撃をひとまわり大きく出して、行を横切る大技を重ねる。溜めの間は、武器の先に粒が集まる。
 */
export const specialFx = (cast, c, { seed, grip, flip = 1, reach = 200, W = 0.56 }) => {
  const e = EL[cast] ?? EL.hero
  const base = strikeFx(cast, c, { seed, grip, power: 1.25, isHeavy: true, flip, reach, W })
  const rand = rng(`${seed}:${cast}:sp`)
  const pick = Math.floor(rand(GLYPHS.length))
  const glyphs = GLYPHS.map((_, i) => GLYPHS[(pick + i * 3) % GLYPHS.length])
  const more = (FINISH[cast] ?? FINISH.hero)(c, { e, rand, reach, flip, glyphs, tip: grip.tip, hand: grip.hand })

  // 溜めの間は、背に気が立ちのぼって、武器の先に粒が集まる。当たる瞬間に消える。
  const charge = mv(c, -W, W, [['fx-charge', OUT]])

  return {
    back: (more.back ?? '') + base.back,
    under: (charge === null ? '' : `<g style="animation:${charge}">${auraFx(cast, seed, 1, 0)}</g>`) + base.under,
    front: base.front + (more.front ?? '') + (c < 0 ? gather(c, grip.tip[0] + 2, grip.tip[1], e, { rand, W, n: 7, r: 34 }) : ''),
    quake: true,
  }
}

// ───────── 覚醒 ─────────

/**
 * 覚醒の瞬間。光の柱が立ち、床に輪が走り、石が浮く。c は解き放ってからの秒、W は溜めの長さ。
 * level は段（1 か 2）。2段目はひとまわり大きい。
 */
export const awakenFx = (cast, c, { seed, level = 1, W = 0.3 }) => {
  const e = EL[cast] ?? EL.hero
  const rand = rng(`${seed}:${cast}:aw${level}`)
  const k = level > 1 ? 1.22 : 1
  const up = mv(c, 0, 0.84, [['fx-pillar', OUT]])
  const col = (w, fill) => `<path d="M${f(-w)},6L${f(-w * 0.84)},-164L${f(w * 0.84)},-164L${f(w)},6Z" fill="${fill}"/>`
  let stones = ''

  for (let i = 0; i < 7; i++) {
    stones += toss(c, rock(rand, rand(-28, 28), -2, rand(2, 4.2)), { x: rand(-8, 8), h: -rand(30, 62), y: -rand(18, 40), o: rand(0.16), dur: rand(0.7, 1.1), rot: rand(-200, 200) })
  }

  return {
    back: up === null ? '' : `<g class="cb" style="animation:${up}">${col(31 * k, e.mid)}${col(24 * k, e.lit)}${col(12 * k, e.hot)}</g>`,
    under:
      halfRing(c, 0, 0, 54 * k, 11 * k, e.deep, -1, { o: 0.02, w: 5 }) +
      halfRing(c, 0, 0, 38 * k, 7.6 * k, e.mid, -1, { o: 0.14, w: 4 }) +
      blast(c, 0, -32, 35 * k, e, { rand, o: 0.01, d: 0.62, spikes: 12 }),
    front:
      halfRing(c, 0, 0, 54 * k, 11 * k, e.deep, 1, { o: 0.02, w: 5 }) +
      halfRing(c, 0, 0, 38 * k, 7.6 * k, e.mid, 1, { o: 0.14, w: 4 }) +
      box(ink(e.mid, INK, 1.1), stones) +
      motes(c, 0, -22, e, { rand, n: 8, spread: 26, up: 46, o: 0, d: 1, size: 1.3 }) +
      impact(c, 0, -34, 27, { rand }) +
      (c < 0 ? gather(c, 0, -30, e, { rand, W, n: 8, r: 42 }) : ''),
    quake: true,
  }
}

/**
 * 闘気。たくさん働いたエージェントの背に立つ炎。2つの形を交互に見せて、ゆらめかせる（phase は秒の位相）。
 * 職の「気」の色で塗る。2段目は外にもう一枚、濃い炎が重なる。
 */
export const auraFx = (cast, seed, level, phase) => {
  const e = EL[cast] ?? EL.hero
  const flame = (salt, grow, fill) => {
    const rand = rng(`${seed}${salt}`)
    const n = 6
    const rx = 27 * grow
    const ry = 60 * grow
    const cy = -ry * 0.4
    const on = (t, k) => [Math.cos(Math.PI * (1 + t)) * rx * k, Math.sin(Math.PI * (1 + t)) * ry * k]
    // 炎の舌: ふくらんで立ち上がり、えぐれて戻る
    const bend = (p, q, k) => {
      const mx = (p[0] + q[0]) / 2
      const my = (p[1] + q[1]) / 2
      const d = Math.hypot(mx, my - cy) || 1

      return `Q${f(mx + (mx / d) * k)},${f(my + ((my - cy) / d) * k)} ${f(q[0])},${f(q[1])}`
    }
    let from = [-rx, 0]
    let d = `M${f(from[0])},0`

    for (let i = 0; i < n; i++) {
      const tip = on((i + 0.5) / n + rand(-0.03, 0.03), rand(1, 1.2))
      const to = i === n - 1 ? [rx, 0] : on((i + 1) / n, 0.8)

      tip[1] -= 5
      d += bend(from, tip, 4) + bend(tip, to, -3)
      from = to
    }

    return `<path d="${d}Z" fill="${fill}"/>`
  }
  const shape = salt => (level > 1 ? flame(`${salt}o`, 1.14, e.mid) : '') + flame(salt, 1, e.lit) + flame(`${salt}i`, 0.7, WHITE)

  return (
    `<g style="animation:mm-ab .36s linear ${sec(-phase)}s infinite">${shape('a')}</g>` +
    `<g style="opacity:0;animation:mm-ba .36s linear ${sec(-phase)}s infinite">${shape('b')}</g>`
  )
}

// ───────── 登場 ─────────

/** 登場のしかたごとの、姿が現れるまでの秒。 */
export const ENTER_AT = { slam: 0.24, blink: 0.12, summon: 0.4 }

/**
 * 登場の効果。t は起動からの秒。
 * slam は空から降って床を割る。blink は横から瞬いて現れる。summon は足もとの陣から光とともに立ち上がる。
 */
export const enterFx = (cast, t, { seed }) => {
  const e = EL[cast] ?? EL.hero
  const kind = (MOVES[cast] ?? MOVES.hero).enter
  const rand = rng(`${seed}:${cast}:in`)
  const c = t - ENTER_AT[kind]

  if (kind === 'slam') {
    let stones = ''

    for (let i = 0; i < 6; i++) {
      stones += toss(c, rock(rand, rand(-12, 12), -3, rand(2, 4)), { x: rand(-30, 30), h: -rand(16, 36), y: 1, o: 0.02 + rand(0.06), dur: rand(0.55, 0.9), rot: rand(-300, 300) })
    }

    return {
      back: '',
      under:
        halfRing(c, 0, 0, 48, 10, e.deep, -1, { o: 0.01, w: 5 }) +
        halfRing(c, 0, 0, 30, 6.4, e.mid, -1, { o: 0.12, w: 4 }) +
        fall(c, e, rand),
      front:
        halfRing(c, 0, 0, 48, 10, e.deep, 1, { o: 0.01, w: 5 }) +
        halfRing(c, 0, 0, 30, 6.4, e.mid, 1, { o: 0.12, w: 4 }) +
        puff(c, -16, -5, 8, { rand, dx: -22, dy: -7, o: 0.02, d: 0.8, shade: e.lit, line: e.deep }) +
        puff(c, 17, -5, 7, { rand, dx: 21, dy: -8, o: 0.04, d: 0.8, shade: e.lit, line: e.deep }) +
        blast(c, 0, -4, 16, e, { rand, o: 0.01, d: 0.42, sx: 1.8, spikes: 9 }) +
        box(ink(e.mid, INK, 1.1), stones) +
        impact(c, 0, -5, 16, { rand, sx: 1.8 }),
      quake: true,
    }
  }
  if (kind === 'blink') {
    let bits = ''
    const shape = cast === 'blade' ? PETAL : cast === 'archer' ? null : SHARD

    for (let i = 0; i < 6; i++) {
      const px = rand(-14, 14)
      const py = -rand(8, 56)

      bits += toss(c, shape === null ? star4(px, py, rand(2.6, 4.4)) : tf(shape, px, py, rand(360), rand(1, 1.5)), {
        x: rand(8, 34),
        h: -rand(6, 18),
        y: rand(4, 18),
        o: rand(0.1),
        dur: rand(0.6, 0.95),
        rot: rand(-400, 400),
      })
    }

    return {
      back: sh(star4(0, -34, 62, 0.16, 0.05), ink(e.lit, e.deep, 1.2), mv(c, 0, 0.34, [['fx-pop', OUT]])) + ring(c, 0, -34, 10, 34, e.mid, { o: 0.02, d: 0.32, w: 4 }),
      under: streaks(c, -10, -34, { rand, n: 7, len: 46, spread: 26, o: -0.1, d: 0.36, col: e.mid }),
      front: box(ink(e.lit, e.deep, 0.9), bits) + impact(c, 2, -34, 20, { rand, sx: 0.7 }) + sparks(c, 0, -34, e, { rand, n: 5, fan: 5.4, go: 26, len: 9, o: 0.03 }),
      quake: false,
    }
  }

  // summon
  const turn = mv(t, 0, ENTER_AT.summon + 0.7, [['fx-hold', OUT], ['fx-rot']])
  const up = mv(c, -0.1, 0.62, [['fx-pillar', OUT]])
  const col = (w, fill) => `<path d="M${f(-w)},2L${f(-w * 0.86)},-128L${f(w * 0.86)},-128L${f(w)},2Z" fill="${fill}"/>`

  return {
    back: up === null ? '' : `<g class="cb" style="animation:${up}">${col(24, e.mid)}${col(18, e.lit)}${col(9, e.hot)}</g>`,
    under:
      turn === null
        ? ''
        : `<g transform="scale(1,.3)"><g fill="none" stroke-linejoin="round" style="--r:260deg;animation:${turn}">` +
          `<circle r="32" stroke="${e.deep}" stroke-width="2.4"/><circle r="25" stroke="${e.mid}" stroke-width="3.6"/>` +
          `<path d="${ngon(0, 0, 25, 3, -Math.PI / 2)}${ngon(0, 0, 25, 3, Math.PI / 2)}" stroke="${e.deep}" stroke-width="2.6"/></g></g>`,
    front:
      motes(c, 0, -10, e, { rand, n: 8, spread: 22, up: 50, o: -0.2, d: 1, size: 1.4, fill: e.lit }) +
      sh(star4(-20, -58, 7), ink(WHITE, e.deep, 1.2), mv(c, 0.1, 0.46, [['fx-pop']])) +
      sh(star4(22, -40, 5.4), ink(WHITE, e.deep, 1.2), mv(c, 0.2, 0.42, [['fx-pop']])) +
      ring(c, 0, -2, 40, 9, e.mid, { o: 0, d: 0.4, w: 4 }) +
      impact(c, 0, -34, 18, { rand, sx: 0.9 }),
    quake: false,
  }
}

/** 落ちてくる筋。空から床へ、縦の線が走る。 */
const fall = (c, e, rand) => {
  let out = ''

  for (let i = 0; i < 5; i++) {
    const x = rand(-16, 16)
    const a = mv(c, -0.2 + rand(0.06), 0.3, [['mm-streak']])

    if (a !== null) {
      out += `<line x1="${f(x)}" y1="${f(-rand(96, 130))}" x2="${f(x)}" y2="${f(-rand(20, 40))}" stroke-width="${f(rand(1.2, 2.6))}" pathLength="1" stroke-dasharray="1 2" style="animation:${a}"/>`
    }
  }

  return out === '' ? '' : `<g stroke="${e.mid}" stroke-linecap="round">${out}</g>`
}

// ───────── 完了と中断 ─────────

/** 完了の効果。後光が開き、紙吹雪が舞い、星がまたたく。t は完了からの秒。 */
export const doneFx = (cast, t, { seed }) => {
  const e = EL[cast] ?? EL.hero
  const rand = rng(`${seed}:${cast}:ok`)
  const spin = mv(t, 0.04, 1.05, [['fx-hold', OUT], ['fx-rot']])
  let rays = ''
  let bits = ''

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU
    const r1 = i % 2 ? 44 : 58
    const w = 0.11

    rays += `M${f(Math.cos(a - w) * 17)},${f(Math.sin(a - w) * 17)}L${f(Math.cos(a) * r1)},${f(Math.sin(a) * r1)}L${f(Math.cos(a + w) * 17)},${f(Math.sin(a + w) * 17)}Z`
  }

  const tints = [e.mid, '#ff5fa8', e.lit, '#8f8df7']

  for (let i = 0; i < 12; i++) {
    const d = i % 3 ? `M-2.4,-1.4L2.4,-1.4L2.4,1.4L-2.4,1.4Z` : SHARD

    bits += box(
      `fill="${tints[i % 4]}"`,
      toss(t, tf(d, rand(-10, 10), -rand(40, 56), rand(360), rand(0.9, 1.4)), { x: rand(-40, 46), h: -rand(18, 44), y: rand(30, 58), o: 0.04 + rand(0.16), dur: rand(0.9, 1.4), rot: rand(-600, 600) }),
    )
  }

  return {
    back: '',
    under:
      (spin === null ? '' : at(0, -38, `<path d="${rays}" ${ink(e.lit, e.mid, 1.2)} style="--r:50deg;animation:${spin}"/>`)) +
      ring(t, 0, -38, 46, 46, e.mid, { o: 0.02, d: 0.5, w: 5 }) +
      impact(t, 0, -40, 30, { rand, o: 0 }),
    front:
      box(`stroke="${INK}" stroke-width=".7" stroke-linejoin="round"`, bits) +
      sh(star4(25, -66, 8), ink(WHITE, e.deep, 1.3), mv(t, 0.12, 0.5, [['fx-pop']])) +
      sh(star4(-27, -52, 6), ink(WHITE, e.deep, 1.3), mv(t, 0.26, 0.46, [['fx-pop']])) +
      sh(star4(30, -30, 5), ink(WHITE, e.deep, 1.3), mv(t, 0.4, 0.42, [['fx-pop']])),
    quake: false,
  }
}

const BAD = { deep: '#8a1535', mid: '#e0325a', lit: '#ff9bb0', hot: '#ffffff' }

/** 中断の効果。赤い十字に斬られ、欠片が散り、倒れた所に土煙が立って、目を回す。t は中断からの秒、fall は倒れるまでの秒。 */
export const failFx = (cast, t, { seed, fall: down = 0.2 }) => {
  const rand = rng(`${seed}:${cast}:ng`)
  const c = t - down
  const cut = (ang, o) => {
    const a = mv(t, o, 0.5, [['fx-cut', OUT]])

    return a === null ? '' : at(4, -36, `<g style="animation:${a}"><path d="${crescent(62, ang, 10)}" ${ink(BAD.mid, BAD.deep, 1.4)}/><path d="${crescent(62, ang, 3.6)}" fill="${WHITE}"/></g>`)
  }
  // 目を回す星。頭の上を左右に回る。
  let dizzy = ''

  if (c < 2.2) {
    for (let i = 0; i < 3; i++) {
      dizzy +=
        `<g style="--x:11px;animation:fx-orbit .5s ease-in-out ${sec(-((Math.max(c, 0) + i * 0.33) % 1))}s infinite alternate">` +
        `<path d="${star4(0, i % 2 ? -3 : 0, 3.6)}" ${ink('#ffd23d', INK, 1)}/></g>`
    }
    dizzy = grp(at(-23, -38, dizzy), mv(c, 0.05, 2.15, [['fx-hold']]))
  }

  return {
    back: '',
    under: '',
    front:
      cut(-0.8, 0) +
      cut(0.8, 0.06) +
      impact(t, 4, -36, 22, { rand }) +
      sparks(t, 4, -36, BAD, { rand, n: 7, fan: 6, go: 30, len: 9, o: 0.03, d: 0.44 }) +
      puff(c, -4, -4, 8, { rand, dx: -16, dy: -8, o: 0, d: 0.8 }) +
      puff(c, 22, -4, 9, { rand, dx: 18, dy: -9, o: 0.04, d: 0.85 }) +
      dizzy,
    quake: false,
  }
}

// ───────── いつもの粒 ─────────

// 職ごとの、足もとから舞い上がる粒の形。
const MOTE = {
  hero: () => 'M0,-3.4Q2.6,-.6 1.6,1.8Q0,3 -1.6,1.8Q-2.6,-.6 0,-3.4Z',
  blade: () => tf(PETAL, 0, 0, -30, 0.7),
  scout: () => tf(SHARD, 0, 0, 90, 0.8),
  tactician: () => tf(LEAF, 0, 0, -40, 0.6),
  brawn: () => 'M-2,-1L0,-2.2L2.2,-.6L1.2,1.8L-1.6,1.6Z',
  sage: () => 'M-1.8,-2.4L1.8,-2.4L1.8,2.4L-1.8,2.4Z',
  mage: () => star4(0, 0, 3.2),
  lancer: () => 'M-.6,-3.4L1.6,-.6L.2,-.4L1,3.2L-1.8,.2L-.2,0Z',
  archer: () => star4(0, 0, 2.8, 1, 0.3),
  guard: () => ngon(0, 0, 2.5, 6, Math.PI / 6),
}

/** 足もとから舞い上がる粒。動いている印。職の「気」の色と形で、3つが順に上る。ms は今の時刻。 */
export const ambientFx = (cast, ms) => {
  const e = EL[cast] ?? EL.hero
  const d = (MOTE[cast] ?? MOTE.brawn)()
  let out = ''

  for (let i = 0; i < 3; i++) {
    out += `<g transform="translate(${-16 + i * 16},-1)"><path d="${d}" style="animation:mm-lift 1.1s ease-in ${sec(-(((ms + i * 370) / 1000) % 1.1))}s infinite"/></g>`
  }

  return box(ink(e.lit, e.deep, 1), out)
}
