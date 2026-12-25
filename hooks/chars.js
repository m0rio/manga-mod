// manga-mod: サブエージェントのキャラクター。少年漫画風の絵を、部品から SVG に組み立てる。
//
// 絵の決まり
// - 墨の太い輪郭、ベタ塗り、髪のツヤ。影は1色だけ。ぼかしとグラデーションは使わない。
// - 頭身は 2.5。頭を大きく、目を強く描く。右を向いた斜め顔。
// - 種類（subagentType）で「職」（武器と立ち姿）が決まる。髪型、髪色、体格、衣装、表情は1体ごとに変える。
//   同じ種類が何体いても、隣り合う番号は必ず違う見た目になる。
//
// どの部品も、少年漫画によくある型（つんつん髪、はちまき、道着、外套など）から自分で描いた。
// 特定の作品の人物には似せていない。足すときも、髪型・衣装・傷・小道具の組み合わせで
// 特定の人物と分かる絵にはしない。
//
// 演技の組み立て（構える、振りかぶる、当てる、戻る。当たった瞬間は止める）は
// pixelfx（https://github.com/patch-gg/pixelfx, MIT）の考え方にならった。コードと絵は写していない。
//
// 描き方: 関節の位置をポーズごとに決め、腕と脚は逆運動学で曲げる。
// 同じ色の部品は1つの path にまとめ、paint-order で輪郭を先に塗って、継ぎ目の線を消す。

const INK = '#1d1a4a'
const WHITE = '#ffffff'

/** 1体の絵の舞台。ox と floor は、足もとの中心の位置。 */
export const STAGE = { w: 88, h: 82, ox: 36, floor: 76 }

/** 絵の倍率。部品は頭の半径 13 を基準に描き、ここで舞台に合う大きさにする。 */
const SCALE = 1.1

// ───────── 数と形の小道具 ─────────

const f = v => {
  const s = String(Math.round(v * 10) / 10)

  return s.startsWith('0.') ? s.slice(1) : s.startsWith('-0.') ? `-${s.slice(2)}` : s
}
const P = (x, y) => `${f(x)} ${f(y)}`
const Pa = p => P(p[0], p[1])
const lerp = (a, b, t) => a + (b - a) * t
const add = (p, q) => [p[0] + q[0], p[1] + q[1]]
const mix = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)]
const rad = deg => (deg * Math.PI) / 180
const turn = (p, deg) => {
  const a = rad(deg)
  const c = Math.cos(a)
  const s = Math.sin(a)

  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]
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

/** 輪郭つきの面。輪郭は、囲む g の stroke を受け継ぐ。 */
const face = (d, fill) => `<path d="${d}" fill="${fill}"/>`
/** 輪郭なしの面。 */
const flat = (d, fill) => `<path d="${d}" fill="${fill}" stroke="none"/>`
/** 細い墨の線。 */
const pen = (d, w = 1) => `<path d="${d}" fill="none" stroke-width="${w}"/>`
/** 色の線。 */
const stroke = (d, color, w) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}"/>`

/** 円を path にする。腕や脚の関節に使う。 */
const dot = (c, r) => `M${P(c[0] - r, c[1])}a${f(r)} ${f(r)} 0 1 0 ${f(r * 2)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-r * 2)} 0Z`

/** 輪郭なしの小さな丸。 */
const bead = (c, r, fill) => `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="${f(r)}" fill="${fill}" stroke="none"/>`

/** 先細りの筒。両端を半円で丸める。hasStart が false なら、始まりの側は丸めない（前の筒の終わりに重なる）。 */
const tube = (p, q, a, b, hasStart = true) => {
  const dx = q[0] - p[0]
  const dy = q[1] - p[1]
  const d = Math.hypot(dx, dy) || 1
  const nx = -dy / d
  const ny = dx / d

  return (
    `M${P(p[0] + nx * a, p[1] + ny * a)}L${P(q[0] + nx * b, q[1] + ny * b)}` +
    `A${f(b)} ${f(b)} 0 0 0 ${P(q[0] - nx * b, q[1] - ny * b)}L${P(p[0] - nx * a, p[1] - ny * a)}` +
    (hasStart ? `A${f(a)} ${f(a)} 0 0 0 ${P(p[0] + nx * a, p[1] + ny * a)}` : '') +
    'Z'
  )
}

/** p から q へ、横にふくらむ弧でつなぐ。 */
const arcTo = (p, q, k) => {
  const mx = (p[0] + q[0]) / 2 - (q[1] - p[1]) * k
  const my = (p[1] + q[1]) / 2 + (q[0] - p[0]) * k

  return `Q${P(mx, my)} ${Pa(q)}`
}

/** 2本の骨の逆運動学。a から b へ届かせ、途中の関節の位置を返す。 */
const reach = (a, b, l1, l2, bend) => {
  let dx = b[0] - a[0]
  let dy = b[1] - a[1]
  let d = Math.hypot(dx, dy) || 0.01
  const max = l1 + l2 - 0.05
  const min = Math.abs(l1 - l2) + 0.05

  if (d > max) {
    dx = (dx / d) * max
    dy = (dy / d) * max
    d = max
  }
  if (d < min) {
    dx = (dx / d) * min
    dy = (dy / d) * min
    d = min
  }

  const t = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, l1 * l1 - t * t))
  const ux = dx / d
  const uy = dy / d

  return { mid: [a[0] + ux * t - uy * h * bend, a[1] + uy * t + ux * h * bend], end: [a[0] + dx, a[1] + dy] }
}

// ───────── 色 ─────────

// 肌: [面, 影]
const SKINS = [
  ['#ffe3c9', '#f2b592'],
  ['#fcd3ad', '#e9a57c'],
  ['#eeb688', '#cf8c5f'],
  ['#bd7c53', '#98593b'],
]

// 髪: [面, 影, ツヤ]
const HAIRS = {
  ink: ['#2b2860', '#1d1a4a', '#9d9bff'],
  red: ['#e8472b', '#ad2a17', '#ffa477'],
  orange: ['#ff9320', '#d16500', '#ffd27a'],
  gold: ['#ffd23d', '#e19c00', '#fff5b5'],
  silver: ['#f1f2fb', '#b9bcd8', '#ffffff'],
  blue: ['#3b7dee', '#2250b4', '#a5cbff'],
  green: ['#22b07a', '#127a55', '#9af0c8'],
  pink: ['#ff6fae', '#d03c84', '#ffc7e0'],
  violet: ['#8a5cf0', '#5a33c0', '#cdb9ff'],
  brown: ['#7d4b2c', '#522e19', '#c9925f'],
  aqua: ['#1cb8c8', '#0d808d', '#a4eef4'],
}

// 服: [面, 影]
const CLOTHS = {
  blue: ['#2f6fe0', '#2350b2'],
  red: ['#e2452f', '#b23120'],
  orange: ['#ff9320', '#d16500'],
  green: ['#1f9d68', '#14704a'],
  violet: ['#6a52c4', '#473591'],
  navy: ['#33316e', '#232150'],
  cream: ['#f7f1de', '#d9cfae'],
  teal: ['#19a8b8', '#0e7583'],
  pink: ['#ff5fa8', '#cf3d84'],
  slate: ['#8290b8', '#5d6a8e'],
  yellow: ['#ffcf3d', '#e19c00'],
  white: ['#ffffff', '#cfd2e6'],
}

const METAL = ['#dfe4f2', '#aab1cc']
const WOOD = ['#a8703f', '#74482a']
const GOLD = '#ffcf3d'

// ───────── 頭 ─────────
// 頭の座標: 中心が (0,0)。頭蓋の半径はおよそ 13。顔は右へ寄せて、斜め顔にする。

const RX = 12.6
const RY = 13

const SKULLS = {
  // あごのとがった、少年漫画の主人公の輪郭
  sharp:
    'M-12.6-2C-12.6-9.6-7.2-13 0-13S12.6-9.6 12.6-2C12.6 3.2 11.5 6.8 8.8 9.6L5.8 12.3C4.6 13.3 3 13.5 1.6 13-3 11.8-6.8 10-9.5 7-11.8 4.6-12.6 1.6-12.6-2Z',
  // 丸い、幼い輪郭
  round:
    'M-12.6-1.6C-12.6-9.5-7.2-13 0-13S12.6-9.5 12.6-1.6C12.6 4.2 10.8 8.4 7.6 10.9 4.8 13 1.2 13.4-2 12.5-8.4 10.8-12.6 5.6-12.6-1.6Z',
  // 四角いあごの、力自慢の輪郭
  square:
    'M-12.6-2C-12.6-9.6-7.2-13 0-13S12.7-9.6 12.7-2L12.4 6.4C12.1 10 10.2 12.3 7 12.8L1.2 13.2C-3.8 12.6-7.8 10.8-10.1 7.6-12 5-12.6 1.6-12.6-2Z',
}

const EYE = { near: [-2.4, 1.7, 5.8, 6.6], far: [7.5, 1.7, 4.4, 6.4] }
const MOUTH = [3.4, 8.5]

const polar = (deg, pad = 0) => {
  const a = rad(deg)

  return [Math.cos(a) * (RX + pad), Math.sin(a) * (RY + pad)]
}

/** 目。kind で形を変える。isFar は奥の目（鼻の右）。 */
const eye = (kind, isFar, iris) => {
  const [cx, cy, w, h] = isFar ? EYE.far : EYE.near
  const s = isFar ? -1 : 1
  const xo = cx - (s * w) / 2
  const xi = cx + (s * w) / 2

  if (kind === 'happy') {
    return pen(`M${P(xo, cy + 1.2)}Q${P(cx, cy - h * 0.55)} ${P(xi, cy + 1.2)}`, 1.5)
  }
  if (kind === 'closed') {
    return pen(`M${P(xo, cy - 0.3)}Q${P(cx, cy + h * 0.3)} ${P(xi, cy - 0.6)}`, 1.4)
  }
  if (kind === 'x') {
    const r = w * 0.36

    return pen(`M${P(cx - r, cy - r)}L${P(cx + r, cy + r)}M${P(cx + r, cy - r)}L${P(cx - r, cy + r)}`, 1.5)
  }
  if (kind === 'dot') {
    return bead([cx, cy], isFar ? 1.35 : 1.6, INK) + bead([cx - 0.5, cy - 0.6], 0.5, WHITE)
  }

  // 白目の形と、上まぶたの線
  let white = ''
  let lid = ''
  let rx = w * 0.29
  let ry = h * 0.38
  let iy = cy + h * 0.04

  if (kind === 'round') {
    white = `M${P(xo, cy)}Q${P(xo, cy - h * 0.56)} ${P(cx, cy - h * 0.5)}Q${P(xi, cy - h * 0.56)} ${P(xi, cy)}Q${P(xi, cy + h * 0.5)} ${P(cx, cy + h * 0.5)}Q${P(xo, cy + h * 0.5)} ${P(xo, cy)}Z`
    lid = `M${P(xo - s * 0.5, cy - h * 0.12)}Q${P(xo + s * 0.2, cy - h * 0.6)} ${P(cx, cy - h * 0.52)}Q${P(xi, cy - h * 0.56)} ${P(xi, cy - h * 0.1)}`
    rx = w * 0.33
    ry = h * 0.42
  } else if (kind === 'cool') {
    const top = cy - h * 0.14

    white = `M${P(xo, top)}L${P(xi, top + 0.3)}Q${P(xi, cy + h * 0.36)} ${P(cx, cy + h * 0.38)}Q${P(xo, cy + h * 0.34)} ${P(xo, top)}Z`
    lid = `M${P(xo - s * 0.9, top - 0.5)}L${P(xi, top + 0.3)}`
    ry = h * 0.3
    iy = cy + h * 0.1
  } else if (kind === 'soft') {
    white = `M${P(xo, cy + 0.4)}Q${P(xo, cy - h * 0.5)} ${P(cx, cy - h * 0.46)}Q${P(xi, cy - h * 0.46)} ${P(xi, cy + 0.2)}Q${P(xi, cy + h * 0.46)} ${P(cx, cy + h * 0.46)}Q${P(xo, cy + h * 0.46)} ${P(xo, cy + 0.4)}Z`
    lid = `M${P(xo - s * 1, cy + 0.6)}Q${P(xo, cy - h * 0.56)} ${P(cx, cy - h * 0.5)}Q${P(xi, cy - h * 0.5)} ${P(xi, cy - h * 0.05)}`
    rx = w * 0.34
    ry = h * 0.4
  } else {
    // fierce と blank: 鼻へ向かって下がる、つり上がった目
    const to = cy - h * 0.5
    const ti = cy - h * 0.2

    white = `M${P(xo, to)}L${P(xi, ti)}L${P(xi - s * 0.2, cy + h * 0.3)}Q${P(cx, cy + h * 0.56)} ${P(xo + s * 0.5, cy + h * 0.34)}Z`
    lid = `M${P(xo - s * 0.9, to - 0.5)}L${P(xi, ti)}`
    rx = w * 0.27
    ry = h * 0.36
  }

  let out = flat(white, WHITE)

  if (kind !== 'blank') {
    const ix = cx + s * w * 0.05

    out +=
      `<ellipse cx="${f(ix)}" cy="${f(iy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${INK}" stroke="none"/>` +
      `<ellipse cx="${f(ix)}" cy="${f(iy + ry * 0.3)}" rx="${f(rx * 0.66)}" ry="${f(ry * 0.56)}" fill="${iris}" stroke="none"/>` +
      bead([ix - rx * 0.3, iy - ry * 0.42], Math.max(0.75, rx * 0.44), WHITE)
  }

  return out + pen(lid, kind === 'blank' ? 1.9 : 1.6)
}

/** まゆ。鼻の側を太くした、くさび形。mood: angry, calm, worry。 */
const brow = (mood, isFar, isThick) => {
  const [cx, cy, w, h] = isFar ? EYE.far : EYE.near
  const s = isFar ? -1 : 1
  const xo = cx - s * (w / 2 + 0.8)
  const xi = cx + s * (w / 2 + 0.1)
  const base = cy - h / 2 - 2.5
  const yo = base + (mood === 'angry' ? -0.9 : mood === 'worry' ? 1.1 : 0)
  const yi = base + (mood === 'angry' ? 1.7 : mood === 'worry' ? -1.3 : 0.2)
  const t = isThick ? 2.3 : 1.6

  return flat(`M${P(xo, yo)}L${P(xi, yi - t / 2)}L${P(xi, yi + t / 2)}Z`, INK)
}

/** 口。 */
const mouth = kind => {
  const [x, y] = MOUTH

  switch (kind) {
    case 'grin':
      return `<path d="M${P(x - 3.6, y - 1.5)}Q${P(x + 0.4, y - 0.3)} ${P(x + 4, y - 1.9)}Q${P(x + 3.8, y + 2.7)} ${P(x + 0.2, y + 2.7)}Q${P(x - 3, y + 2.5)} ${P(x - 3.6, y - 1.5)}Z" fill="${WHITE}" stroke-width="1.1"/>`
    case 'shout':
      return (
        `<path d="M${P(x - 3.3, y - 2.6)}Q${P(x + 0.6, y - 3.6)} ${P(x + 4, y - 2.8)}Q${P(x + 4.6, y + 3.4)} ${P(x + 0.6, y + 3.7)}Q${P(x - 3, y + 3.3)} ${P(x - 3.3, y - 2.6)}Z" fill="#7d1b3c" stroke-width="1.1"/>` +
        flat(`M${P(x - 2.7, y - 2.2)}Q${P(x + 0.6, y - 3)} ${P(x + 3.5, y - 2.3)}L${P(x + 3.4, y - 1)}Q${P(x + 0.5, y - 1.6)} ${P(x - 2.6, y - 0.9)}Z`, WHITE) +
        flat(`M${P(x - 1.6, y + 2.6)}Q${P(x + 0.8, y + 0.8)} ${P(x + 3, y + 2.4)}Q${P(x + 0.8, y + 3.6)} ${P(x - 1.6, y + 2.6)}Z`, '#ff7f9c')
      )
    case 'grit':
      return (
        `<path d="M${P(x - 3.3, y - 1.2)}L${P(x + 3.8, y - 1.7)}L${P(x + 3.5, y + 1.7)}L${P(x - 2.9, y + 1.9)}Z" fill="${WHITE}" stroke-width="1.1"/>` +
        pen(`M${P(x - 3, y + 0.3)}L${P(x + 3.6, y)}M${P(x - 0.8, y - 1.4)}L${P(x - 0.7, y + 1.8)}M${P(x + 1.6, y - 1.5)}L${P(x + 1.6, y + 1.7)}`, 0.6)
      )
    case 'open':
      return `<path d="M${P(x - 2.4, y - 1)}Q${P(x + 0.5, y - 1.6)} ${P(x + 3, y - 1.2)}Q${P(x + 2.6, y + 2.6)} ${P(x + 0.3, y + 2.6)}Q${P(x - 2, y + 2.4)} ${P(x - 2.4, y - 1)}Z" fill="#7d1b3c" stroke-width="1.1"/>`
    case 'smile':
      return pen(`M${P(x - 2.8, y - 0.2)}Q${P(x + 0.4, y + 2)} ${P(x + 3.2, y - 0.8)}`, 1.2)
    case 'smirk':
      return pen(`M${P(x - 2.2, y + 0.6)}Q${P(x + 1, y + 1.2)} ${P(x + 3.4, y - 1.2)}`, 1.2)
    case 'frown':
      return pen(`M${P(x - 2.2, y + 1.2)}Q${P(x + 0.4, y - 0.5)} ${P(x + 2.8, y + 0.9)}`, 1.2)
    case 'wavy':
      return pen(`M${P(x - 3.2, y + 0.6)}q1.1-1.7 2.2 0t2.2 0t2.2 0`, 1.2)
    default:
      return pen(`M${P(x - 1.8, y + 0.4)}L${P(x + 2.4, y + 0.1)}`, 1.2)
  }
}

/** 髪の外形。頭の上を a0 から a1（度）までまわり、n 本の房を立てる。n が 0 なら、なめらかな弧。 */
const crown = (rand, { n = 0, len = [0, 0], lean = 0, pad = 1.7, a0 = 166, a1 = 353, curve = 0.2, shape }) => {
  const start = polar(a0, pad)
  const end = polar(a1, pad)

  if (n === 0) {
    return { d: `M${Pa(start)}A${f(RX + pad)} ${f(RY + pad)} 0 1 1 ${Pa(end)}`, end }
  }

  const step = (a1 - a0) / n
  let d = `M${Pa(start)}`
  let from = start

  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n
    const l = lerp(len[0], len[1], rand()) * (shape === undefined ? 1 : shape(t))
    const tip = polar(a0 + step * (i + 0.5 + lean + rand(-0.12, 0.12)), pad + l)
    const to = i === n - 1 ? end : polar(a0 + step * (i + 1), pad + rand(-0.4, 0.3))

    d += arcTo(from, tip, curve) + arcTo(tip, to, -curve * 0.5)
    from = to
  }

  return { d, end }
}

/** 前髪。右のこめかみから左のもみあげまでの、生え際の線。 */
const BANGS = {
  // ぎざぎざの房。tips は房の数、drop は房の先の高さ。
  spikes: (rand, { tips = 4, drop = [-3, 0.5], lean = 0.8 }) => {
    let d = `L${P(12.4, -5.6)}`
    let from = [12.4, -5.6]

    for (let i = 0; i < tips; i++) {
      const t = tips === 1 ? 0.5 : i / (tips - 1)
      const x = lerp(9.6, -6.4, t)
      const tip = [x + lean + rand(-0.5, 0.5), lerp(drop[0], drop[1], rand())]
      const valley = [x - 16 / tips / 2 - 0.3, -8.6 + rand(-0.6, 0.8) + Math.abs(t - 0.45) * 2.2]

      d += arcTo(from, tip, -0.12) + arcTo(tip, valley, 0.1)
      from = valley
    }

    return `${d}L${P(-9.4, 5.2)}L${P(-12.6, 3.6)}Z`
  },
  // 左で分けて、右へ流す
  side: rand =>
    `L${P(12.9, -1)}L${P(11.4, 2.2 + rand(-0.6, 0.6))}Q${P(8.6, -3.4)} ${P(3.2, -3.4)}L${P(4.6, -0.6)}` +
    `Q${P(-1, -3.2)} ${P(-6.2, -7.4)}L${P(-7.8, -2)}L${P(-9.4, 5.4)}L${P(-12.6, 3.6)}Z`,
  // 切りそろえた前髪
  straight: rand =>
    `L${P(12.7, -0.4)}L${P(10.6, -0.2)}L${P(10.2, -2.6)}L${P(6.2, -2.3 + rand(-0.3, 0.3))}L${P(5.8, -1.2)}L${P(1.6, -1.6)}` +
    `L${P(1.2, -2.6)}L${P(-3.6, -2.2)}L${P(-4, -1)}L${P(-7.4, -1.2)}L${P(-8.2, 6.2)}L${P(-12.6, 5)}Z`,
  // まん中で分ける
  part: () =>
    `L${P(12.8, -0.6)}L${P(11.6, 2.4)}Q${P(10.2, -5.6)} ${P(3.2, -9.6)}Q${P(-3.4, -7.4)} ${P(-7.6, -0.6)}L${P(-9.2, 5.6)}L${P(-12.6, 3.6)}Z`,
  // 短く刈った生え際
  flat: () => `L${P(12.2, -5.2)}Q${P(4, -9.6)} ${P(-7.6, -6.4)}L${P(-8.8, -1.2)}L${P(-12.5, -0.4)}Z`,
}

// 髪型。cap は頭の上の外形、bangs は前髪、back は頭の後ろに描く形、shine はツヤの位置。
const HAIR_STYLES = {
  // つんつん: 四方へ立つ房
  spiky: { cap: { n: 7, len: [6.5, 9.5], curve: 0.16 }, bangs: ['spikes', { tips: 4, drop: [-3.4, 0] }], back: 'nape' },
  // 炎: 後ろへなびく、長い房
  flame: { cap: { n: 6, len: [8, 12.5], lean: -0.42, curve: 0.3, shape: t => 0.6 + 0.6 * Math.sin(t * Math.PI) }, bangs: ['spikes', { tips: 3, drop: [-3.6, -1], lean: 1.4 }], back: 'nape' },
  // ぼさぼさ: 短い房がたくさん
  messy: { cap: { n: 10, len: [2.6, 4.8], curve: 0.24, lean: 0.1 }, bangs: ['spikes', { tips: 5, drop: [-3, 0.6], lean: 0.4 }], back: 'nape' },
  // 流し髪: なめらかな頭に、長く流した前髪
  swept: { cap: { n: 4, len: [1.2, 2.4], curve: 0.3, lean: 0.3, pad: 2.1 }, bangs: ['side', {}], back: 'nape' },
  // おかっぱ
  bowl: { cap: { n: 0, pad: 2.4 }, bangs: ['straight', {}], back: 'bob' },
  // 長髪
  long: { cap: { n: 5, len: [1, 2.2], curve: 0.3, pad: 2 }, bangs: ['part', {}], back: 'long' },
  // 高く結った髪
  pony: { cap: { n: 5, len: [1.2, 2.6], curve: 0.28, pad: 1.9 }, bangs: ['spikes', { tips: 3, drop: [-3, 0.4], lean: 1 }], back: 'pony' },
  // 二つ結び
  twin: { cap: { n: 0, pad: 2.2 }, bangs: ['spikes', { tips: 4, drop: [-2.6, 0.4], lean: 0.3 }], back: 'twin' },
  // とさか
  mohawk: { cap: { n: 5, len: [9, 13], a0: 232, a1: 322, curve: 0.12, pad: 0.4 }, bangs: ['flat', {}], back: 'none', isShaved: true },
  // 短髪
  buzz: { cap: { n: 0, pad: 0.9 }, bangs: ['flat', {}], back: 'none' },
  // まげ
  knot: { cap: { n: 0, pad: 1.7 }, bangs: ['part', {}], back: 'bun' },
  // 丸く大きい髪
  puff: { cap: { n: 9, len: [4.6, 5.6], curve: 0.5, pad: 2.6, a0: 150, a1: 368 }, bangs: ['spikes', { tips: 4, drop: [-5, -3.4], lean: 0 }], back: 'puff' },
  // 野生: 長い房が、たてがみのように広がる
  wild: { cap: { n: 8, len: [5.5, 10.5], curve: 0.26, lean: -0.15 }, bangs: ['spikes', { tips: 4, drop: [-2.4, 1.6], lean: 0.2 }], back: 'mane' },
  // 三つ編み
  braid: { cap: { n: 0, pad: 2 }, bangs: ['spikes', { tips: 3, drop: [-3, 0], lean: 0.6 }], back: 'braid' },
}

/** 頭の後ろに描く髪。 */
const hairBack = (kind, rand, [base, dark], tie) => {
  switch (kind) {
    case 'nape':
      return face(
        `M${P(-11, -4)}L${P(-17.4 + rand(-0.8, 0.8), 2.6)}L${P(-12.6, 4.4)}L${P(-16.4 + rand(-0.8, 0.8), 9.4)}L${P(-10.6, 8.6)}L${P(-11.4 + rand(-0.6, 0.6), 14)}L${P(-4, 10)}Z`,
        dark,
      )
    case 'bob':
      return face(
        `M${P(-13.6, -5)}Q${P(-17.2, 3)} ${P(-15.6, 10.4)}L${P(-12.4, 13.6)}L${P(-10.6, 10.8)}L${P(-7.6, 13.2)}L${P(-4, 9)}L${P(6, 10)}L${P(11.4, 12.6)}L${P(13.6, 8.4)}Q${P(15.6, 2)} ${P(13.4, -5)}Z`,
        dark,
      )
    case 'long':
      return face(
        `M${P(-13.4, -6)}Q${P(-18.6, 6)} ${P(-17.4, 20)}L${P(-18.6, 28.5)}L${P(-13.6, 25)}L${P(-12, 30.5)}L${P(-7.6, 25.6)}L${P(-4.6, 29)}L${P(-1.4, 23)}L${P(8, 15)}L${P(12.6, 17.4)}L${P(14, 10)}Q${P(15.2, 2)} ${P(13, -6)}Z`,
        dark,
      )
    case 'pony':
      return (
        face(
          `M${P(-9.4, -10.6)}Q${P(-22.5, -15.5)} ${P(-26.8, -3.5)}Q${P(-29, 3.5)} ${P(-25.4, 12.4)}L${P(-24.6, 5.6)}L${P(-21.4, 9.8)}` +
            `Q${P(-23, 0)} ${P(-17.4, -4.6)}Q${P(-14, -6.6)} ${P(-10.6, -4.6)}Z`,
          base,
        ) + face(`M${P(-12.4, -11.6)}L${P(-8.2, -9.4)}L${P(-10.2, -4.4)}L${P(-14.2, -6.8)}Z`, tie)
      )
    case 'twin':
      return (
        face(`M${P(-12.6, -5)}Q${P(-22.6, -5.6)} ${P(-22.4, 8)}L${P(-21, 17.6)}L${P(-18.4, 12)}L${P(-16.6, 16.6)}Q${P(-13, 6)} ${P(-11.6, 2)}Z`, base) +
        face(`M${P(11.4, -6.4)}Q${P(21.6, -6.6)} ${P(21, 6.6)}L${P(19.6, 15.6)}L${P(17.2, 10.6)}L${P(15.4, 14.6)}Q${P(13.4, 5)} ${P(11.6, 1)}Z`, dark) +
        face(dot([-13.2, -3.4], 2), tie) +
        face(dot([12.6, -4.6], 1.8), tie)
      )
    case 'bun':
      return face(dot([-4.6, -15.6], 4.6), base) + face(`M${P(-8.4, -13.4)}L${P(-1, -12.8)}L${P(-1.2, -10.6)}L${P(-8.2, -11)}Z`, tie)
    case 'puff':
      return face(
        `M${P(-13, 2)}Q${P(-21, 3)} ${P(-18.6, 9.6)}Q${P(-17.6, 14.4)} ${P(-12, 13)}Q${P(-9, 13.6)} ${P(-7, 9.6)}Z` +
          `M${P(13, 1)}Q${P(20.6, 2)} ${P(18.4, 8.4)}Q${P(17, 12.6)} ${P(12.4, 10.4)}Z`,
        dark,
      )
    case 'mane':
      return face(
        `M${P(-12, -6)}L${P(-21.4 + rand(-1, 1), -3.4)}L${P(-15.6, 1.6)}L${P(-22.6 + rand(-1, 1), 6.6)}L${P(-15.6, 8.6)}L${P(-20.4 + rand(-1, 1), 16.4)}` +
          `L${P(-13, 13.6)}L${P(-13.6, 21 + rand(-1, 1))}L${P(-7.4, 15.4)}L${P(-4, 19)}L${P(-1, 11)}L${P(9, 11)}L${P(14.6, 15.4)}L${P(13.6, 8)}L${P(18.4, 7.4)}L${P(13, 0)}Z`,
        dark,
      )
    case 'braid':
      return (
        face(
          `M${P(-11.4, 2)}L${P(-16.4, 6.4)}L${P(-12, 10)}L${P(-17.6, 14.4)}L${P(-13.2, 18)}L${P(-18.6, 22.4)}L${P(-14.6, 26)}` +
            `L${P(-11.4, 22.4)}L${P(-13.2, 18)}L${P(-9, 14.4)}L${P(-12, 10)}L${P(-7.4, 6.4)}Z`,
          base,
        ) + face(`M${P(-18.2, 23.2)}L${P(-13.2, 21.6)}L${P(-12.4, 24.6)}L${P(-16.6, 30.4)}L${P(-19.4, 27.4)}Z`, tie)
      )
    default:
      return ''
  }
}

/** 髪のツヤ。ぎざぎざの帯。 */
const shine = (color, pad) => {
  const band = [-78, -62, -46, -30]
  const top = band.map(a => polar(a, pad - 3.6))
  let d = `M${Pa(top[0])}`

  for (let i = 1; i < top.length; i++) {
    d += `L${Pa(top[i])}`
  }
  for (let i = band.length - 1; i > 0; i--) {
    d += `L${Pa(polar(band[i] - 3, pad - 5.4))}L${Pa(polar(band[i] - 8, pad - 7))}`
  }

  return flat(`${d}Z`, color)
}

/** 頭の部品。back は頭の後ろ、skull は顔の土台、front は顔の上に重ねる髪とかぶりもの。 */
const headParts = look => {
  const rand = rng(`${look.seed}:hair`)
  const style = HAIR_STYLES[look.hair] ?? HAIR_STYLES.spiky
  const hair = HAIRS[look.hairColor] ?? HAIRS.ink
  const [skin, skinDark] = SKINS[look.skin] ?? SKINS[0]
  const [cloth, clothDark] = CLOTHS[look.cloth] ?? CLOTHS.blue
  const accent = look.accent
  const gear = look.gear
  const pad = style.cap.pad ?? 1.7
  let back = look.hair === 'bald' ? '' : hairBack(style.back, rand, hair, accent)
  let front = ''

  // 顔の土台: 耳、頭蓋、ほお、鼻
  const skull =
    face(`M${P(-10.4, 0)}C${P(-14.6, -1.4)} ${P(-15.4, 4.6)} ${P(-12, 6.6)}L${P(-9.6, 6.4)}Z`, skinDark) +
    face(SKULLS[look.jaw] ?? SKULLS.sharp, skin) +
    flat(`M${P(-9.4, 6.9)}Q${P(-5, 11)} ${P(1.6, 12.6)}Q${P(-3.4, 12.6)} ${P(-7, 10.6)}Z`, skinDark) +
    pen(`M${P(6, 4.4)}L${P(6.7, 5.5)}`, 0.9) +
    (look.hasBlush ? flat(`M${P(-5.6, 6)}l3.4-.3M${P(9, 5.8)}l2.2-.2`, 'none') + stroke(`M${P(-5.8, 6.2)}l3.6-.3M${P(8.8, 6)}l2.4-.2`, '#ff8fa8', 1.5) : '')

  // 顔に付けるもの（髪の下）
  if (gear.includes('plaster')) {
    front += `<path d="M${P(3.4, 5)}L${P(8.6, 3.8)}L${P(9, 5.8)}L${P(3.8, 7)}Z" fill="${WHITE}" stroke-width="1"/>`
  }
  if (gear.includes('mask')) {
    front +=
      face(
        `M${P(-10.6, 5)}Q${P(-3, 2.6)} ${P(4.8, 4)}L${P(12.9, 3)}C${P(12.6, 6.6)} ${P(11, 8.4)} ${P(9, 10)}L${P(6, 12.8)}C${P(4.6, 13.9)} ${P(3, 14)} ${P(1.4, 13.5)}C${P(-3.6, 12.2)} ${P(-8.2, 10)} ${P(-10.6, 5)}Z`,
        accent,
      ) + pen(`M${P(-6, 8.6)}Q${P(0, 7)} ${P(8.6, 7.6)}`, 0.8)
  }
  if (gear.includes('beard')) {
    front +=
      face(
        `M${P(-9.8, 5.4)}Q${P(-4, 8.4)} ${P(0.6, 6.6)}L${P(3.4, 7.6)}L${P(6.2, 6.4)}Q${P(9.6, 7.6)} ${P(12.4, 4.6)}L${P(11.6, 11.4)}L${P(8.4, 10.6)}L${P(7.6, 16.6)}` +
          `L${P(4.2, 14.6)}L${P(2.2, 20.6)}L${P(-1, 15.6)}L${P(-4.4, 17.4)}L${P(-5.4, 12.6)}L${P(-9, 12.4)}Z`,
        hair[0],
      ) + pen(`M${P(3.4, 9.6)}L${P(3.2, 12)}`, 0.8)
  }
  if (gear.includes('glasses')) {
    front +=
      `<path d="M${P(-6.2, -1.6)}h7.4v6.6h-7.4ZM${P(4.8, -1.4)}h5.6v6.2h-5.6Z" fill="${WHITE}" fill-opacity=".2" stroke-width="1"/>` +
      pen(`M${P(1.2, 1)}L${P(4.8, 1)}M${P(-6.2, 0.6)}L${P(-10.6, 0)}`, 1.1) +
      stroke(`M${P(-4.6, 3.6)}l2.6-3.4`, WHITE, 0.9)
  }

  // 頭の上の髪
  if (look.hair !== 'bald') {
    const cap = crown(rand, style.cap)
    const [kind, opts] = style.bangs

    if (style.isShaved) {
      // 刈り上げ: 頭の横を影の色で塗り、その上にとさかを立てる
      const side = crown(rand, { n: 0, pad: 0.7 })

      front += face(`${side.d}${BANGS.flat(rand, {})}`, skinDark)
      front += face(`${cap.d}L${P(9.4, -8.6)}Q${P(2, -11.4)} ${P(-5.6, -9.4)}Z`, hair[0])
    } else {
      front += face(`${cap.d}${BANGS[kind](rand, opts)}`, hair[0]) + shine(hair[2], pad)
    }
  } else {
    front += stroke(`M${P(2, -10)}Q${P(7, -9.4)} ${P(9.4, -5.6)}`, WHITE, 1.4)
  }

  // かぶりもの（髪の上）
  if (gear.includes('band')) {
    front += face(
      `M${P(-14, -5.2)}Q${P(2, -1.2)} ${P(13.9, -6.2)}L${P(13.6, -2.6)}Q${P(2, 2.4)} ${P(-14.1, -1.6)}Z`,
      accent,
    )
  }
  if (gear.includes('goggles')) {
    front +=
      face(`M${P(-14, -6.6)}Q${P(2, -3.4)} ${P(13.9, -7.4)}L${P(13.7, -5.4)}Q${P(2, -1.2)} ${P(-14.1, -4.4)}Z`, '#33316e') +
      face(`M${P(-6.4, -8.8)}h7.6v5.8h-7.6ZM${P(4, -8.6)}h6.4v5.4h-6.4Z`, '#a4eef4') +
      stroke(`M${P(-4.8, -4.6)}l2.4-2.8M${P(5.4, -4.6)}l2-2.4`, WHITE, 1)
  }
  if (gear.includes('circlet')) {
    front += stroke(`M${P(-13.6, -5.4)}Q${P(2, -2)} ${P(13.6, -6.4)}`, INK, 3) + stroke(`M${P(-13.6, -5.4)}Q${P(2, -2)} ${P(13.6, -6.4)}`, GOLD, 1.4) + face(dot([3.4, -3.6], 1.7), accent)
  }
  if (gear.includes('patch')) {
    front += pen(`M${P(-13.6, -8.4)}L${P(13.2, 1.4)}`, 1.2) + flat(`M${P(4.8, -1.4)}L${P(10.8, -0.6)}L${P(10.2, 4.8)}Q${P(7.4, 6)} ${P(5, 4.4)}Z`, INK)
  }
  if (gear.includes('hood')) {
    back += face(`M${P(-13, -8)}Q${P(-20.6, 2)} ${P(-13.6, 15.4)}L${P(9, 16)}L${P(13, 8)}Z`, clothDark)
    front += face(
      `M${P(-14.6, 7)}C${P(-17.6, -6)} ${P(-11, -16.6)} ${P(0.6, -16.4)}C${P(9.6, -16.2)} ${P(15.2, -10.6)} ${P(14.6, -1.2)}L${P(12.6, 2.6)}` +
        `Q${P(13, -8)} ${P(3, -10)}Q${P(-6.4, -10.4)} ${P(-8.6, -1)}L${P(-9, 8.4)}Z`,
      cloth,
    )
  }
  if (gear.includes('helmet')) {
    front +=
      face(
        `M${P(-14.4, -1.6)}C${P(-15, -11.6)} ${P(-8, -16)} ${P(0.6, -16)}C${P(9, -16)} ${P(14.6, -11)} ${P(14.4, -3.4)}L${P(12.8, -3.4)}Q${P(3, -8.4)} ${P(-8, -4.4)}L${P(-8.8, 4.6)}L${P(-12.6, 3.6)}Z`,
        METAL[0],
      ) +
      flat(`M${P(-12.6, -4)}C${P(-12.4, -11)} ${P(-7, -14.2)} ${P(-1, -14.4)}Q${P(-8, -11)} ${P(-10, -3.4)}Z`, METAL[1]) +
      face(`M${P(-2, -16.4)}Q${P(-7, -24)} ${P(-15.6, -22.6)}Q${P(-11, -19.6)} ${P(-10.6, -14.6)}Q${P(-6, -17)} ${P(2.6, -15.6)}Z`, accent)
  }
  if (gear.includes('hat')) {
    // つばの広い、先の折れた三角帽
    front +=
      face(
        `M${P(-9.6, -9.6)}Q${P(-9, -19)} ${P(-4.6, -23.6)}L${P(-14.6, -24.4)}Q${P(-3, -29.6)} ${P(4.6, -22)}Q${P(8.6, -16)} ${P(10.4, -10.4)}Z`,
        cloth,
      ) +
      face(`M${P(-9.9, -13.6)}Q${P(0.6, -10.6)} ${P(10, -13.6)}L${P(10.6, -10)}Q${P(0.6, -6.8)} ${P(-9.8, -9.6)}Z`, accent) +
      face(`M${P(-20, -8.4)}Q${P(0, -14)} ${P(20.6, -9.6)}Q${P(22.6, -6.4)} ${P(19, -5)}Q${P(0, -1)} ${P(-18.6, -4)}Q${P(-22, -5.4)} ${P(-20, -8.4)}Z`, cloth) +
      flat(`M${P(-17.4, -5.6)}Q${P(0, -2.6)} ${P(18, -6.4)}Q${P(0, -0.4)} ${P(-17.4, -4.4)}Z`, clothDark)
  }
  if (gear.includes('cap')) {
    // 羽根つきの帽子
    front +=
      face(`M${P(-14.4, -4.4)}Q${P(-16, -15.6)} ${P(-3, -17.4)}Q${P(11, -18.4)} ${P(14.6, -7.6)}Q${P(2, -3.4)} ${P(-14.4, -4.4)}Z`, cloth) +
      face(`M${P(-14.4, -4.6)}Q${P(2, -3.4)} ${P(14.6, -7.6)}L${P(20.4, -3)}Q${P(4, 1)} ${P(-13.6, -1.6)}Z`, clothDark) +
      face(`M${P(-9, -12)}Q${P(-17, -24)} ${P(-24.6, -22.6)}Q${P(-19, -16)} ${P(-11.6, -9)}Z`, accent)
  }

  return { back, skull, front }
}

/** 表情。pose と気質から、目・まゆ・口を決める。 */
const expression = (look, pose) => {
  const t = look.temper
  let eyes = look.eyes
  let mood = t === 'hot' ? 'angry' : t === 'gentle' ? 'calm' : 'angry'
  let lips = look.mouth

  if (pose === 'windup') {
    mood = 'angry'
    lips = 'grit'
  } else if (pose === 'strike') {
    mood = 'angry'
    lips = t === 'cool' ? 'grit' : 'shout'
    eyes = t === 'hot' && look.eyes !== 'dot' ? 'blank' : look.eyes
  } else if (pose === 'cheer') {
    mood = 'calm'
    eyes = t === 'cool' ? 'closed' : 'happy'
    lips = t === 'cool' ? 'smirk' : 'grin'
  } else if (pose === 'down') {
    mood = 'worry'
    eyes = 'x'
    lips = 'wavy'
  } else if (pose === 'jump') {
    lips = t === 'cool' ? look.mouth : 'open'
  } else if (pose === 'power') {
    mood = 'angry'
    lips = 'shout'
    eyes = t === 'cool' || look.eyes === 'dot' ? look.eyes : 'blank'
  } else if (pose === 'glare') {
    // 決め顔（カットイン用）: にらんで、歯を食いしばる
    mood = 'angry'
    lips = t === 'cool' ? 'flat' : t === 'gentle' ? 'grit' : 'grin'
    eyes = look.eyes === 'dot' || look.eyes === 'soft' || look.eyes === 'round' ? 'fierce' : look.eyes
  }

  const hasMask = look.gear.includes('mask') || look.gear.includes('beard')
  const isPatched = look.gear.includes('patch')

  return (
    eye(eyes, false, look.iris) +
    (isPatched ? '' : eye(eyes, true, look.iris)) +
    brow(mood, false, look.build === 'bulky') +
    (isPatched ? '' : brow(mood, true, look.build === 'bulky')) +
    (hasMask ? '' : mouth(lips))
  )
}

// ───────── 体 ─────────

// 体格。sh は肩幅の半分、hip は腰幅の半分、aw と lw は腕と脚の太さ（付け根、関節、先）。
const BUILDS = {
  std: { sh: 8.6, hip: 5.9, torso: 13.4, thigh: 9.4, shin: 9.6, upper: 8.2, lower: 8, aw: [3.4, 3, 2.8], lw: [4, 3.6, 3.7], fist: 3.9, head: 1 },
  bulky: { sh: 12, hip: 7, torso: 15, thigh: 9.2, shin: 9.4, upper: 9.2, lower: 8.6, aw: [5.2, 4.7, 4], lw: [4.9, 4.4, 4.4], fist: 5, head: 0.96 },
  slim: { sh: 7.6, hip: 5.2, torso: 14.4, thigh: 11, shin: 11.2, upper: 8.8, lower: 8.6, aw: [2.9, 2.6, 2.4], lw: [3.5, 3.1, 3.2], fist: 3.5, head: 0.93 },
  small: { sh: 7.4, hip: 5.5, torso: 11.4, thigh: 7.6, shin: 7.8, upper: 7.2, lower: 7, aw: [3.1, 2.8, 2.6], lw: [3.7, 3.4, 3.5], fist: 3.6, head: 1.06 },
}

// ポーズ。hx は腰の横の位置、k は腰の高さ（脚の長さに対する割合）、lean は体の傾き（度、前が正）、
// tilt は頭の傾き、feet は足首の位置（手前、奥）、lift は宙に浮く高さ。
const POSES = {
  idleA: { hx: -0.5, k: 0.88, lean: 5, tilt: 0, feet: [[-9, 0], [8.8, 0]] },
  idleB: { hx: -0.5, k: 0.82, lean: 7, tilt: 1, feet: [[-9.2, 0], [9, 0]] },
  windup: { hx: -3.6, k: 0.8, lean: -12, tilt: -5, feet: [[-10.4, 0], [7.8, 0]] },
  strike: { hx: 3, k: 0.68, lean: 21, tilt: 4, feet: [[-13, 0], [12.4, 0]] },
  cheer: { hx: 0, k: 0.93, lean: -3, tilt: -6, feet: [[-6.4, 0], [6.6, 0]] },
  jump: { hx: 0, k: 0.52, lean: 10, tilt: 4, feet: [[-7, -7.5], [6, -10]], lift: 0 },
  down: { hx: 0, k: 0.97, lean: 0, tilt: -10, feet: [[-3.6, 0], [4.4, 0]], nod: 4.4 },
  // 気合いを入れる: 足を開いて腰を落とし、胸を張って天を仰ぐ
  power: { hx: 0, k: 0.74, lean: -5, tilt: -9, feet: [[-12.4, 0], [12, 0]] },
}

// 腕。ポーズごとの手の位置（肩の中心から。手前、奥）と、ひじの曲がる向き、武器の向き（度）。
// 武器の種類ごとに持ち方が違う。
const ARMS = {
  fist: {
    idleA: { near: [-6.4, 10.6, 1], far: [13, 2.6, -1] },
    idleB: { near: [-6, 11.6, 1], far: [13.2, 3.8, -1] },
    windup: { near: [-13.4, 0.6, -1], far: [11.6, 3.6, -1] },
    strike: { near: [19.6, 2.4, 1], far: [-2.6, 9, 1] },
    cheer: { near: [-11.4, -17, 1], far: [8.6, 10.4, -1] },
    jump: { near: [-12, -5, 1], far: [12.6, -7, -1] },
    down: { near: [3, 11, 1], far: [10, 9, -1] },
    power: { near: [-12.6, 8.6, -1], far: [14.6, 7.6, 1] },
  },
  // 片手で持つ武器（刀、槌、杖、槍など）
  held: {
    idleA: { near: [8.6, 6.6, 1, -58], far: [-2.6, 9.6, 1] },
    idleB: { near: [8.8, 7.6, 1, -54], far: [-2.4, 10.4, 1] },
    windup: { near: [-9.6, -8.6, -1, -128], far: [10.6, 4.6, -1] },
    strike: { near: [17.6, 3.6, 1, 8], far: [-3.6, 8.6, 1] },
    cheer: { near: [-12.6, -7.6, -1, -68], far: [8.6, 10.4, -1] },
    jump: { near: [-9, -9.6, 1, -112], far: [12, -5, -1] },
    down: { near: [3, 11, 1], far: [10, 9, -1] },
    power: { near: [-13.6, 6.6, -1, -118], far: [14.6, 7.6, 1] },
  },
  // 肩に担ぐ（槌）
  carry: {
    idleA: { near: [-4.6, 3.4, 1, -146, true], far: [10.6, 9.6, -1] },
    idleB: { near: [-4.4, 4.4, 1, -144, true], far: [10.8, 10.6, -1] },
    windup: { near: [-9.6, -8.6, -1, -128], far: [10.6, 4.6, -1] },
    strike: { near: [15.6, 8.6, 1, 62], far: [-3.6, 8.6, 1] },
    cheer: { near: [-12.6, -9.6, -1, -74], far: [8.6, 10.4, -1] },
    jump: { near: [-9, -9.6, 1, -112], far: [12, -5, -1] },
    down: { near: [3, 11, 1], far: [10, 9, -1] },
    power: { near: [-13.6, 6.6, -1, -104], far: [14.6, 7.6, 1] },
  },
  // 長い柄（杖、槍）: 奥の手で、体の前に立てて持つ
  pole: {
    idleA: { near: [-6.4, 10.6, 1], far: [14.6, 6.6, -1, -86] },
    idleB: { near: [-6, 11.6, 1], far: [14.8, 7.6, -1, -84] },
    windup: { near: [9.6, 4.6, 1], far: [-1.6, 2.6, 1, -10] },
    strike: { near: [5.6, 6.6, 1], far: [10.6, 4.6, -1, 3] },
    cheer: { near: [-11.4, -17, 1], far: [14.6, 5.6, -1, -88] },
    jump: { near: [-12, -5, 1], far: [10, -2, -1, -36] },
    down: { near: [3, 11, 1], far: [10, 9, -1] },
    power: { near: [-12.6, 8.6, -1], far: [15.6, 4.6, 1, -90] },
  },
  // 低く構える（苦無、扇）: 顔の前を空ける
  low: {
    idleA: { near: [9.6, 9.6, 1, -26], far: [-3, 9.6, 1] },
    idleB: { near: [9.8, 10.6, 1, -22], far: [-2.8, 10.4, 1] },
    windup: { near: [-9.6, -6.6, -1, -124], far: [10.6, 4.6, -1] },
    strike: { near: [17.6, 2.6, 1, 2], far: [-3.6, 8.6, 1] },
    cheer: { near: [-12.6, -7.6, -1, -66], far: [8.6, 10.4, -1] },
    jump: { near: [-9, -9.6, 1, -112], far: [12, -5, -1] },
    down: { near: [3, 11, 1], far: [10, 9, -1] },
    power: { near: [-13.6, 7.6, -1, -122], far: [14.6, 7.6, 1] },
  },
  // 本: 開いて持ち、もう片方の手をかざす
  book: {
    idleA: { near: [7.6, 7.4, 1, 0], far: [11.6, 9.6, -1] },
    idleB: { near: [7.8, 8.2, 1, 0], far: [11.8, 10.4, -1] },
    windup: { near: [5.6, 6.6, 1, -8], far: [3.6, -12.6, -1] },
    strike: { near: [6.6, 8.6, 1, 6], far: [17.6, -0.6, -1] },
    cheer: { near: [-10.4, -16.4, 1, -10], far: [8.6, 10.4, -1] },
    jump: { near: [-9, -6.6, 1, -10], far: [12, -5, -1] },
    down: { near: [3, 11, 1], far: [10, 9, -1] },
    power: { near: [-11.6, -8.6, 1, -10], far: [14.6, 7.6, 1] },
  },
  // 弓: 奥の手で構え、手前の手で引く
  bow: {
    idleA: { near: [-2.6, 8.6, 1], far: [12.6, 3.6, -1, 0] },
    idleB: { near: [-2.4, 9.4, 1], far: [12.8, 4.6, -1, 0] },
    windup: { near: [-6.6, 1.6, -1], far: [14.6, 0.6, -1, 0] },
    strike: { near: [-11.6, 0.6, -1], far: [16.6, 0.6, -1, 0] },
    cheer: { near: [-11.4, -17, 1], far: [12.6, -9.6, -1, -30] },
    jump: { near: [-12, -5, 1], far: [12.6, -7, -1, -20] },
    down: { near: [3, 11, 1], far: [10, 9, -1] },
    power: { near: [-12.6, 8.6, -1], far: [15.6, 2.6, 1, -8] },
  },
  // 盾: 奥の手で前に構え、手前の手に剣
  shield: {
    idleA: { near: [-8.6, 9.6, 1, 166], far: [11.6, 5.6, -1] },
    idleB: { near: [-8.4, 10.6, 1, 162], far: [11.8, 6.6, -1] },
    windup: { near: [-11.6, -7.6, -1, -124], far: [10.6, 5.6, -1] },
    strike: { near: [18.6, 2.6, 1, 6], far: [4.6, 8.6, -1] },
    cheer: { near: [-12.6, -8.6, -1, -70], far: [10.6, 8.4, -1] },
    jump: { near: [-9, -9.6, 1, -112], far: [12, -3, -1] },
    down: { near: [3, 11, 1], far: [10, 9, -1] },
    power: { near: [-13.6, 6.6, -1, -118], far: [13.6, 6.6, 1] },
  },
}

/** 武器。手の位置を原点に、先が +x を向く形で描く。 */
const WEAPONS = {
  fist: undefined,
  katana: accent =>
    face(`M4 -1.5L26.4 -1.7L30 .9L4 1.4Z`, WHITE) +
    stroke('M5 .5L27.6 .3', '#b8b3ff', 0.8) +
    face('M-4.4 -1.3h8v2.6h-8Z', accent) +
    face('M3.2 -3.2h1.9v6.4h-1.9Z', GOLD),
  hammer: accent =>
    face('M-5 -1.2h24v2.4h-24Z', WOOD[0]) +
    face('M15.4 -8.4h11.2v16.8h-11.2Z', METAL[0]) +
    flat('M15.9 3.4h10.2v4.4h-10.2Z', METAL[1]) +
    face('M19.4 -8.6h3.2v17.2h-3.2Z', accent),
  kunai: accent =>
    face('M2.4 0L5.4 -2.4L13.6 0L5.4 2.4Z', METAL[0]) + stroke('M5 0L12 0', METAL[1], 0.8) + face('M-3.6 -1h6v2h-6Z', accent) + pen(dot([-5.6, 0], 1.6), 1.2),
  fan: accent =>
    face('M-4.6 -1h6v2h-6Z', WOOD[0]) +
    face('M1 0L8.6 -10.4A13.4 13.4 0 0 1 8.6 10.4Z', WHITE) +
    flat('M7.2 -8.4L8.6 -10.4A13.4 13.4 0 0 1 8.6 10.4L7.2 8.4A10.8 10.8 0 0 0 7.2 -8.4Z', accent) +
    pen('M1 0L11.4 -5.6M1 0L13 0M1 0L11.4 5.6', 0.7),
  book: accent =>
    face('M-6.4 -1.2L0 1L6.4 -1.2L6.4 -7.6L0 -5.6L-6.4 -7.6Z', accent) +
    face('M-5.4 -2.4L0 -.4L5.4 -2.4L5.4 -8.2L0 -6.2L-5.4 -8.2Z', WHITE) +
    pen('M0 -.4L0 -6.2M-3.8 -5.6L-1.4 -4.8M-3.8 -3.8L-1.4 -3M1.6 -4.8L4 -5.6M1.6 -3L4 -3.8', 0.6),
  staff: accent =>
    face('M-12 -1h29v2h-29Z', WOOD[0]) +
    face('M16 0L19.4 -5.4L24.8 -5.8L21.6 -1.4L25.6 0L21.6 1.4L24.8 5.8L19.4 5.4Z', GOLD) +
    face(dot([21.2, 0], 3.1), accent) +
    flat(dot([20.2, -1], 1), WHITE),
  spear: accent =>
    face('M-15 -.9h34v1.8h-34Z', WOOD[0]) +
    face('M18.6 -2.9L21 -3.6L30 0L21 3.6L18.6 2.9Z', METAL[0]) +
    stroke('M20 0L27.6 0', METAL[1], 0.8) +
    face('M15.4 -1.6L18.6 -1.6L17.6 4.6L16.4 2.6L15.6 4.8Z', accent),
  bow: (accent, isDrawn) =>
    (isDrawn ? '' : pen('M-1.6 -13.8L-1.6 13.8', 0.7)) +
    stroke('M-1.6 -14Q7.6 -7 3.4 0Q7.6 7 -1.6 14', INK, 4.2) +
    stroke('M-1.6 -14Q7.6 -7 3.4 0Q7.6 7 -1.6 14', WOOD[0], 1.8) +
    face('M1.6 -2.2h3.4v4.4h-3.4Z', accent),
  sword: accent =>
    face('M3.6 -2L18.6 -2L22.4 0L18.6 2L3.6 2Z', WHITE) +
    stroke('M5 0L19.4 0', '#b8b3ff', 0.8) +
    face('M-3.6 -1.2h6.6v2.4h-6.6Z', accent) +
    face('M2.6 -4h2v8h-2Z', GOLD),
}

/** 拳の指の線。前腕の向きの先に、短い線を2本入れる。 */
const knuckles = (from, at, r) => {
  const dx = at[0] - from[0]
  const dy = at[1] - from[1]
  const d = Math.hypot(dx, dy) || 1
  const ux = dx / d
  const uy = dy / d
  const tick = k => {
    const x = at[0] + ux * r * 0.86 - uy * r * k
    const y = at[1] + uy * r * 0.86 + ux * r * k

    return `M${P(x, y)}L${P(x - ux * r * 0.66, y - uy * r * 0.66)}`
  }

  return pen(tick(-0.3) + tick(0.34), 0.8)
}

/** 盾。奥の手に付ける。 */
const shieldOf = (at, accent) =>
  `<g transform="translate(${Pa(at)})">` +
  face('M-6.4 -9.4L6.6 -9.4L7.6 1.6Q6.6 8.6 .2 11.4Q-6.4 8.6 -7.4 1.6Z', METAL[0]) +
  flat('M.2 -8L5.4 -8L6.2 1.6Q5.4 7.2 .2 9.8Z', METAL[1]) +
  face('M-2.4 -4.4L2.6 -4.4L3 1.6L.2 5L-2.8 1.6Z', accent) +
  '</g>'

/** 靴。足首を原点に、つま先が右を向く。 */
const shoe = (a, color, deg = 0) =>
  `<path transform="translate(${Pa(a)})${deg === 0 ? '' : ` rotate(${deg})`}" d="M-3.8 -1.6Q.6 -3.2 3.4 -1.6Q8.6 -1 8.6 2.1L-4 2.1Z" fill="${color}"/>`

/** ポーズを解く。腰・肩・手の位置を、足もとの中心を原点にして返す（倍率を掛ける前）。 */
const rig = (look, poseName) => {
  const pose = POSES[poseName] ?? POSES.idleA
  const B = BUILDS[look.build] ?? BUILDS.std
  const kit = KITS[look.cast] ?? KITS.hero
  const grip = ARMS[kit.grip] ?? ARMS.fist
  const arms = grip[poseName] ?? grip.idleA
  const ankle = 2.1
  const legs = B.thigh + B.shin
  const armScale = (B.upper + B.lower) / 15
  const hip = [pose.hx, -ankle - legs * pose.k]
  const up = turn([0, -1], pose.lean)
  const across = turn([1, 0], pose.lean)
  const S = add(hip, [up[0] * B.torso, up[1] * B.torso])
  const at = (u, v) => add(mix(S, hip, v), [across[0] * u * lerp(B.sh, B.hip, v), across[1] * u * lerp(B.sh, B.hip, v)])
  const nearSh = at(-0.86, 0.08)
  const farSh = at(0.84, 0.06)
  const hand = spec => add(S, [spec[0] * armScale, spec[1] * armScale])
  const nearArm = reach(nearSh, hand(arms.near), B.upper, B.lower, arms.near[2])
  const farArm = reach(farSh, hand(arms.far), B.upper, B.lower, arms.far[2])

  return { pose, B, kit, arms, ankle, legs, hip, up, S, at, nearSh, farSh, nearArm, farArm }
}

// 武器の先までの長さ（手から）。効果の出どころを、武器の先に合わせるのに使う。
const TIPS = { fist: 3, katana: 29, hammer: 21, kunai: 13, fan: 12, book: 3, staff: 21.5, spear: 29.5, bow: 8, sword: 22 }

/**
 * 武器を持つ手と、武器の先の位置。足もとの中心を原点にした、絵の上の座標で返す。deg は武器の向き（度）。
 * 1体ごとの体格で腕の長さが違うので、効果の出どころは、これで1体ずつ合わせる。
 */
export const gripOf = (look, poseName = 'strike') => {
  const { kit, arms, nearArm, farArm } = rig(look, poseName)
  // 武器を持つのは、向きの決まっている側の手。本は、かざした奥の手から術を放つ。拳は手前の手。
  const isFar = kit.weapon === 'book' || (arms.near[3] === undefined && arms.far[3] !== undefined)
  const arm = isFar ? farArm : nearArm
  const set = isFar ? arms.far[3] : arms.near[3]
  // 向きの無い手（拳、かざした手）は、前腕の向きを使う。
  const deg = set === undefined || kit.weapon === 'book' ? (Math.atan2(arm.end[1] - arm.mid[1], arm.end[0] - arm.mid[0]) * 180) / Math.PI : set
  const reachOut = turn([TIPS[kit.weapon] ?? 3, 0], deg)

  return {
    hand: [arm.end[0] * SCALE, arm.end[1] * SCALE],
    tip: [(arm.end[0] + reachOut[0]) * SCALE, (arm.end[1] + reachOut[1]) * SCALE],
    deg,
  }
}

/**
 * 1体の1ポーズ。足もとの中心が原点。id は頭の部品（headDefs）に付けた名前。
 * sway は布のなびき（0 か 1）。構えの2コマで変える。
 */
export const figure = (look, poseName, id, sway = 0) => {
  const { pose, B, kit, arms, ankle, legs, hip, up, S, at, nearSh, farSh, nearArm, farArm } = rig(look, poseName)
  const [skin, skinDark] = SKINS[look.skin] ?? SKINS[0]
  const [cloth, clothDark] = CLOTHS[look.cloth] ?? CLOTHS.blue
  const [pants, pantsDark] = CLOTHS[look.pants] ?? CLOTHS.navy
  const { accent, wear } = look
  const hs = B.head
  const head = add(S, [up[0] * 11.4 * hs + 1 + (pose.nod ?? 0), up[1] * 11.4 * hs])
  const nearHip = add(hip, [-B.hip * 0.5, 0])
  const farHip = add(hip, [B.hip * 0.5, 0])
  const nearFoot = [pose.feet[0][0], pose.feet[0][1] - ankle]
  const farFoot = [pose.feet[1][0], pose.feet[1][1] - ankle]
  const nearLeg = reach(nearHip, nearFoot, B.thigh, B.shin, poseName === 'jump' ? -1 : 1)
  const farLeg = reach(farHip, farFoot, B.thigh, B.shin, -1)
  const isLong = wear === 'robe' || wear === 'coat'
  const isBare = wear === 'tank' || wear === 'ninja'
  const hasSleeve = !isBare
  const flare = look.legs === 'baggy' ? 1.3 : look.legs === 'hakama' ? 1.7 : 1
  const w = sway === 0 ? 0 : 1.6
  let out = ''

  // ── 後ろになびくもの ──
  const gear = look.gear

  const isDown = poseName === 'down'

  if (gear.includes('cape') && !isDown) {
    const a = at(-1, 0.04)
    const b = at(0.9, 0.02)

    out += face(
      `M${Pa(a)}L${Pa(b)}L${P(hip[0] + 3, hip[1] + 4)}L${P(hip[0] - 4 - w, hip[1] + 13)}L${P(hip[0] - 8, hip[1] + 8.6)}L${P(hip[0] - 13.6 - w * 1.6, hip[1] + 12)}` +
        `L${P(hip[0] - 14.6 - w, hip[1] + 4.6)}L${P(hip[0] - 20 - w * 2, hip[1] + 4)}Q${P(S[0] - 17, S[1] + 6)} ${Pa(a)}Z`,
      look.capeColor,
    )
  }
  if (gear.includes('scarf') && !isDown) {
    const a = at(-0.9, 0.06)

    out += face(
      `M${Pa(a)}Q${P(a[0] - 8, a[1] - 5 + w)} ${P(a[0] - 16, a[1] - 1.6 - w)}L${P(a[0] - 21.6, a[1] - 5 + w * 1.6)}L${P(a[0] - 19, a[1] + 1 - w)}` +
        `L${P(a[0] - 23, a[1] + 4.6 + w)}Q${P(a[0] - 10, a[1] + 1 + w)} ${P(a[0] + 1, a[1] + 4)}Z`,
      accent,
    )
  }
  if (gear.includes('band') && !isDown) {
    const a = add(head, turn([-13 * hs, -3.4 * hs], pose.tilt))

    out += face(
      `M${Pa(a)}L${P(a[0] - 8.6, a[1] - 3.6 + w)}L${P(a[0] - 7, a[1] - 0.4 + w)}Z` + `M${Pa(a)}L${P(a[0] - 9.6, a[1] + 2.6 - w)}L${P(a[0] - 6.6, a[1] + 4.6 - w)}Z`,
      accent,
    )
  }
  if (wear === 'coat') {
    out += face(
      `M${Pa(at(-1.05, 0.5))}L${P(hip[0] - 11 - w, hip[1] + 11)}L${P(hip[0] - 6.4, hip[1] + 8.6)}L${P(hip[0] - 4.6 - w, hip[1] + 13.4)}L${P(hip[0] + 1.6, hip[1] + 8)}L${Pa(at(1.05, 0.9))}Z`,
      clothDark,
    )
  }

  const headAt = `translate(${Pa(head)})${pose.tilt === 0 ? '' : ` rotate(${pose.tilt})`}${hs === 1 ? '' : ` scale(${hs})`}`

  out += `<use href="#${id}b" transform="${headAt}"/>`

  // ── 奥の腕と脚 ──
  const farSleeve = hasSleeve ? clothDark : skinDark
  const farFore = wear === 'gi' || wear === 'armor' || isBare ? skinDark : clothDark

  if (farSleeve === farFore) {
    out += face(tube(farSh, farArm.mid, B.aw[0], B.aw[1]) + tube(farArm.mid, farArm.end, B.aw[1], B.aw[2], false), farSleeve)
  } else {
    out += face(tube(farArm.mid, farArm.end, B.aw[1], B.aw[2]), farFore) + face(tube(farSh, farArm.mid, B.aw[0], B.aw[1] + 0.3), farSleeve)
  }
  out += face(dot(farArm.end, B.fist * 0.92), look.glove ?? skinDark)

  const legWear = (leg, hipAt, color, skinColor) => {
    if (look.legs === 'shorts') {
      return face(tube(leg.mid, leg.end, B.lw[1] * 0.86, B.lw[2] * 0.8), skinColor) + face(tube(hipAt, leg.mid, B.lw[0], B.lw[1] * 1.12), color)
    }

    return face(tube(hipAt, leg.mid, B.lw[0], B.lw[1]) + tube(leg.mid, leg.end, B.lw[1], B.lw[2] * flare, false), color)
  }

  const tip = poseName === 'jump' ? 24 : 0

  out += legWear(farLeg, farHip, pantsDark, skinDark) + shoe(farLeg.end, look.shoe, tip)
  out += legWear(nearLeg, nearHip, pants, skin) + shoe(nearLeg.end, look.shoe, tip)

  // ── 胴 ──
  const tl = at(-1, 0)
  const tr = at(0.94, 0)
  const body = `M${Pa(tl)}Q${Pa(add(S, [up[0] * 2.4, up[1] * 2.4]))} ${Pa(tr)}L${Pa(at(1.04, 1.06))}L${Pa(at(-1.04, 1.06))}Z`

  if (isLong) {
    // 裾の長い服: 腰から下へ広がる
    const hemY = wear === 'robe' ? -3.4 : -9
    const spread = wear === 'robe' ? 3.4 : 5

    out += face(
      `${body}M${Pa(at(-1.04, 0.7))}L${Pa(at(1.04, 0.7))}L${P(farFoot[0] + spread, Math.min(hemY, farFoot[1] - 1) + w * 0.6)}L${P(hip[0] + 1, hemY + 1.6)}L${P(nearFoot[0] - spread - w, Math.min(hemY, nearFoot[1] - 1))}Z`,
      cloth,
    )
  } else {
    out += face(body, isBare && wear === 'tank' ? cloth : cloth)
  }

  // 影: 体の左の3分の1を影の色にする
  out += flat(`M${Pa(at(-0.98, 0.08))}L${Pa(at(-0.42, 0.1))}L${Pa(at(-0.54, 1.02))}L${Pa(at(-1, 1.02))}Z`, clothDark)

  if (wear === 'gi' || wear === 'ninja') {
    // 前合わせ: 中の肌着と、えりの線
    out += flat(`M${Pa(at(-0.14, 0.02))}L${Pa(at(0.6, 0.02))}L${Pa(at(0.22, 0.58))}Z`, wear === 'ninja' ? pantsDark : WHITE) + pen(`M${Pa(at(-0.3, 0.02))}L${Pa(at(0.26, 0.66))}L${Pa(at(0.7, 0.04))}`, 1.1)
  } else if (wear === 'jacket' || wear === 'coat') {
    // 前を開けた上着: 中のシャツと、立てたえり
    out +=
      flat(`M${Pa(at(-0.06, 0.02))}L${Pa(at(0.56, 0.02))}L${Pa(at(0.46, 1.04))}L${Pa(at(0.04, 1.04))}Z`, look.inner) +
      pen(`M${Pa(at(-0.06, 0.02))}L${Pa(at(0.04, 1.04))}M${Pa(at(0.56, 0.02))}L${Pa(at(0.46, 1.04))}`, 1.1) +
      flat(dot(at(-0.3, 0.5), 0.8) + dot(at(-0.26, 0.8), 0.8), GOLD)
  } else if (wear === 'armor') {
    out +=
      face(`M${Pa(at(-0.7, 0.04))}L${Pa(at(0.78, 0.04))}L${Pa(at(0.7, 0.62))}L${Pa(at(0.1, 0.8))}L${Pa(at(-0.6, 0.62))}Z`, METAL[0]) +
      flat(`M${Pa(at(-0.62, 0.1))}L${Pa(at(-0.1, 0.1))}L${Pa(at(-0.06, 0.7))}L${Pa(at(-0.54, 0.58))}Z`, METAL[1]) +
      pen(`M${Pa(at(0.08, 0.1))}L${Pa(at(0.1, 0.78))}`, 0.9)
  } else if (wear === 'hoodie') {
    out += pen(`M${Pa(at(-0.4, 0.66))}L${Pa(at(0.5, 0.66))}L${Pa(at(0.56, 0.98))}`, 1) + stroke(`M${Pa(at(0.1, 0.04))}L${Pa(at(0.06, 0.4))}M${Pa(at(0.4, 0.04))}L${Pa(at(0.42, 0.36))}`, WHITE, 1.1)
  } else if (wear === 'tank') {
    out += pen(`M${Pa(at(-0.3, 0.02))}Q${Pa(at(0.2, 0.36))} ${Pa(at(0.66, 0.02))}`, 1.1)
  } else if (wear === 'robe') {
    out += flat(`M${Pa(at(-0.06, 0.02))}L${Pa(at(0.5, 0.02))}L${Pa(at(0.34, 0.7))}L${Pa(at(0.1, 0.7))}Z`, accent) + pen(`M${Pa(at(-0.06, 0.02))}L${Pa(at(0.1, 0.7))}M${Pa(at(0.5, 0.02))}L${Pa(at(0.34, 0.7))}`, 1)
  }

  // 帯
  if (wear !== 'armor' || true) {
    const beltColor = wear === 'armor' ? WOOD[0] : look.belt

    out += face(`M${Pa(at(-1.06, 0.74))}L${Pa(at(1.06, 0.74))}L${Pa(at(1.06, 0.98))}L${Pa(at(-1.06, 0.98))}Z`, beltColor)
    if (wear === 'gi' || wear === 'ninja' || wear === 'robe') {
      const knot = at(-0.5, 0.86)

      out += face(`M${Pa(knot)}L${P(knot[0] - 4.2 - w * 0.5, knot[1] + 6.6)}L${P(knot[0] - 1.4, knot[1] + 5.4)}L${P(knot[0] + 0.6, knot[1] + 7.6)}L${P(knot[0] + 1.6, knot[1] + 0.4)}Z`, beltColor)
    } else {
      out += face(`M${Pa(at(0.04, 0.72))}L${Pa(at(0.5, 0.72))}L${Pa(at(0.5, 1))}L${Pa(at(0.04, 1))}Z`, GOLD)
    }
  }

  // 首もとの布
  if (gear.includes('scarf')) {
    out += face(`M${Pa(at(-1.12, -0.06))}Q${Pa(at(0, 0.34))} ${Pa(at(1.1, -0.1))}L${Pa(at(1.04, 0.24))}Q${Pa(at(0, 0.62))} ${Pa(at(-1.08, 0.3))}Z`, accent)
  }
  if (gear.includes('cape')) {
    out += face(`M${Pa(at(-1.1, -0.04))}Q${Pa(at(0, 0.3))} ${Pa(at(1.08, -0.08))}L${Pa(at(1, 0.16))}Q${Pa(at(0, 0.5))} ${Pa(at(-1.04, 0.2))}Z`, look.capeColor) + face(dot(at(0.5, 0.2), 1.5), GOLD)
  }

  // 奥の手で持つ武器は、体の前、頭の後ろに置く（弓は頭の前）
  const draw = WEAPONS[kit.weapon]
  const farDeg = arms.far[3]
  let farHeld = ''

  if (draw !== undefined && farDeg !== undefined) {
    const isDrawn = kit.weapon === 'bow' && poseName === 'windup'

    farHeld = `<g transform="translate(${Pa(farArm.end)}) rotate(${farDeg})">${draw(accent, isDrawn)}</g>` + face(dot(farArm.end, B.fist * 0.92), look.glove ?? skin)
    if (isDrawn) {
      // 引きしぼった弦と、つがえた矢
      const n = nearArm.end
      const b = farArm.end

      farHeld +=
        pen(`M${P(b[0] - 1.6, b[1] - 13.8)}L${Pa(n)}L${P(b[0] - 1.6, b[1] + 13.8)}`, 0.7) +
        face(`M${P(n[0], n[1] - 0.7)}L${P(b[0] + 6, b[1] - 0.7)}l0-1.6l4.4 2.3l-4.4 2.3l0-1.6L${P(n[0], n[1] + 0.7)}Z`, METAL[0])
    }
  }
  if (kit.isFront !== true) {
    out += farHeld
  }

  // 盾は体の前、頭の下に置く
  if (kit.weapon === 'sword' && poseName !== 'down') {
    out += shieldOf(add(farArm.end, [1.6, 0.6]), accent)
  }

  // ── 頭と、手前の手の武器 ──
  const nearSleeve = hasSleeve ? cloth : skin
  const nearFore = wear === 'gi' || wear === 'armor' || isBare ? skin : cloth
  const deg = arms.near[3]
  const held = draw !== undefined && deg !== undefined ? `<g transform="translate(${Pa(nearArm.end)}) rotate(${deg})">${draw(accent)}</g>` : ''
  const isBehind = arms.near[4] === true

  out +=
    (isBehind ? held : '') +
    `<g transform="${headAt}"><use href="#${id}h"/>${expression(look, poseName)}<use href="#${id}f"/></g>` +
    (kit.isFront === true ? farHeld : '') +
    (isBehind ? '' : held)
  if (nearSleeve === nearFore) {
    out += face(tube(nearSh, nearArm.mid, B.aw[0], B.aw[1]) + tube(nearArm.mid, nearArm.end, B.aw[1], B.aw[2], false), nearSleeve)
  } else {
    out += face(tube(nearArm.mid, nearArm.end, B.aw[1], B.aw[2]), nearFore) + face(tube(nearSh, nearArm.mid, B.aw[0], B.aw[1] + 0.3), nearSleeve)
  }
  if (look.wraps && (nearSleeve !== nearFore || isBare)) {
    // 前腕に巻いた布
    out += face(tube(mix(nearArm.mid, nearArm.end, 0.42), mix(nearArm.mid, nearArm.end, 0.86), B.aw[1] + 0.2, B.aw[2] + 0.3), accent)
  }
  if (wear === 'armor') {
    out += face(dot(add(nearSh, [-0.6, -0.4]), B.aw[0] + 1.5), METAL[0]) + flat(dot(add(nearSh, [-1.4, 0.4]), B.aw[0] * 0.6), METAL[1])
  }
  out += face(dot(nearArm.end, B.fist), look.glove ?? skin) + knuckles(nearArm.mid, nearArm.end, B.fist)

  const open = `stroke="${INK}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke" fill="none">`

  if (poseName !== 'down') {
    return `<g transform="scale(${SCALE})" ${open}${out}</g>`
  }

  // 倒れる: あおむけに寝かせ、武器は床に落とす。
  const top = (ankle + legs * pose.k + B.torso + 11.4 * hs + (RY + 9) * hs) * SCALE
  const dropped = draw === undefined || kit.weapon === 'book' ? '' : `<g transform="translate(${f(top - STAGE.ox - 34)} -2.4) scale(${SCALE}) rotate(${kit.grip === 'pole' ? 2 : -6})">${draw(accent)}</g>`

  return (
    `<clipPath id="${id}c"><path d="M-60 -90h170v91.6h-170Z"/></clipPath>` +
    `<g clip-path="url(#${id}c)" ${open}<g transform="translate(${f(top - STAGE.ox + 2)} ${f(-(RX + 1.2) * hs * SCALE)}) rotate(-90) scale(${SCALE})">${out}</g>${dropped}</g>`
  )
}

/** 頭の部品を defs に置く形で返す。1体につき1回だけ置き、どのポーズからも use で呼ぶ。 */
export const headDefs = (look, id) => {
  const parts = headParts(look)

  return `<g id="${id}b">${parts.back}</g><g id="${id}h">${parts.skull}</g><g id="${id}f">${parts.front}</g>`
}

/** 顔のアップ。頭の中心が原点。必殺技のカットインに使う。id は headDefs に付けた名前。 */
export const bust = (look, id, pose = 'glare') =>
  `<g stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke" fill="none">` +
  `<use href="#${id}b"/><use href="#${id}h"/>${expression(look, pose)}<use href="#${id}f"/></g>`

// ───────── 職と、1体ごとの見た目 ─────────

/** 職の名前。 */
export const CAST = {
  hero: '熱血',
  blade: '剣士',
  scout: '斥候',
  tactician: '軍師',
  brawn: '怪力',
  sage: '学者',
  mage: '術士',
  lancer: '槍兵',
  archer: '射手',
  guard: '守護',
}

// 職ごとの持ち物と、見た目の候補。候補の中から、1体ごとに順に選ぶ。
const KITS = {
  hero: {
    weapon: 'fist',
    hit: [27, -37],
    grip: 'fist',
    hair: ['spiky', 'flame', 'messy', 'wild', 'mohawk', 'pony', 'swept'],
    gear: [['band'], [], ['goggles'], ['plaster'], ['scarf'], ['band', 'plaster'], []],
    build: ['std', 'std', 'small', 'std', 'slim'],
    wear: ['gi', 'jacket', 'tank', 'hoodie'],
    temper: ['hot', 'hot', 'hot', 'cool', 'gentle'],
    legs: ['baggy', 'baggy', 'shorts', 'plain'],
  },
  blade: {
    weapon: 'katana',
    hit: [39, -36],
    grip: 'held',
    hair: ['pony', 'swept', 'long', 'spiky', 'knot', 'messy', 'braid'],
    gear: [[], ['scarf'], ['band'], ['patch'], [], ['cape']],
    build: ['slim', 'std', 'slim', 'small'],
    wear: ['gi', 'coat', 'jacket'],
    temper: ['cool', 'cool', 'hot', 'gentle'],
    legs: ['hakama', 'plain', 'baggy'],
  },
  scout: {
    weapon: 'kunai',
    hit: [35, -37],
    grip: 'low',
    hair: ['messy', 'swept', 'spiky', 'pony', 'bowl', 'braid'],
    gear: [['mask', 'scarf'], ['hood'], ['mask'], ['goggles', 'scarf'], ['hood', 'mask'], ['scarf']],
    build: ['small', 'slim', 'std'],
    wear: ['ninja', 'hoodie', 'tank'],
    temper: ['cool', 'gentle', 'hot'],
    legs: ['plain', 'baggy', 'shorts'],
  },
  tactician: {
    weapon: 'fan',
    hit: [35, -38],
    grip: 'low',
    hair: ['swept', 'bowl', 'long', 'knot', 'pony', 'braid'],
    gear: [['glasses'], [], ['glasses', 'cape'], ['circlet'], ['cape']],
    build: ['slim', 'std', 'small'],
    wear: ['coat', 'robe', 'jacket'],
    temper: ['cool', 'cool', 'gentle'],
    legs: ['plain', 'hakama'],
  },
  brawn: {
    weapon: 'hammer',
    hit: [37, -28],
    grip: 'carry',
    hair: ['knot', 'buzz', 'mohawk', 'messy', 'puff', 'wild', 'bald'],
    gear: [[], ['plaster'], ['band'], ['beard'], [], ['goggles']],
    build: ['bulky'],
    wear: ['tank', 'gi', 'armor'],
    temper: ['hot', 'gentle', 'hot'],
    legs: ['baggy', 'plain', 'shorts'],
  },
  sage: {
    weapon: 'book',
    hit: [28, -42],
    grip: 'book',
    hair: ['long', 'bowl', 'knot', 'swept', 'bald', 'puff', 'braid'],
    gear: [['glasses'], ['beard'], ['glasses', 'beard'], ['circlet'], ['glasses', 'cape']],
    build: ['small', 'std', 'slim'],
    wear: ['robe', 'coat', 'robe'],
    temper: ['gentle', 'cool', 'gentle'],
    legs: ['plain'],
  },
  mage: {
    weapon: 'staff',
    hit: [37, -35],
    grip: 'pole',
    hair: ['long', 'twin', 'bowl', 'swept', 'wild', 'braid', 'puff'],
    gear: [['hat'], ['hood'], ['hat', 'cape'], ['circlet', 'cape'], ['hat', 'glasses']],
    build: ['small', 'slim', 'std'],
    wear: ['robe', 'coat', 'robe'],
    temper: ['gentle', 'cool', 'hot'],
    legs: ['plain'],
  },
  lancer: {
    weapon: 'spear',
    hit: [39, -35],
    grip: 'pole',
    hair: ['flame', 'pony', 'spiky', 'long', 'mohawk', 'swept'],
    gear: [['band'], ['helmet'], ['scarf'], [], ['cape'], ['helmet', 'scarf']],
    build: ['std', 'slim', 'bulky'],
    wear: ['armor', 'gi', 'jacket'],
    temper: ['hot', 'cool', 'hot'],
    legs: ['baggy', 'plain'],
  },
  archer: {
    weapon: 'bow',
    hit: [39, -39],
    grip: 'bow',
    isFront: true,
    hair: ['swept', 'pony', 'twin', 'messy', 'braid', 'long'],
    gear: [['cap'], ['goggles'], ['hood'], ['cap', 'scarf'], [], ['band']],
    build: ['slim', 'small', 'std'],
    wear: ['jacket', 'hoodie', 'tank', 'coat'],
    temper: ['cool', 'gentle', 'hot'],
    legs: ['plain', 'shorts', 'baggy'],
  },
  guard: {
    weapon: 'sword',
    hit: [37, -37],
    grip: 'shield',
    hair: ['buzz', 'spiky', 'bowl', 'knot', 'swept', 'pony'],
    gear: [['helmet'], [], ['band'], ['helmet', 'cape'], ['plaster'], ['cape']],
    build: ['bulky', 'std', 'std'],
    wear: ['armor', 'armor', 'jacket'],
    temper: ['gentle', 'hot', 'cool'],
    legs: ['plain', 'baggy'],
  },
}

const OTHERS = ['blade', 'brawn', 'mage', 'lancer', 'archer', 'guard']

/** エージェントの種類から、職を決める。同じ種類はいつも同じ職になる。 */
export const castOf = type => {
  const name = String(type ?? '').toLowerCase()

  if (name === '' || name === 'general-purpose' || name === 'claude' || name === 'fork') {
    return 'hero'
  }
  if (/explore|scout|search|grep|find|locat/.test(name)) {
    return 'scout'
  }
  if (/plan|architect|design|strateg/.test(name)) {
    return 'tactician'
  }
  if (/guide|research|doc|learn|explain|writer|summar/.test(name)) {
    return 'sage'
  }
  if (/fetch|web|browser|crawl|http|scrap/.test(name)) {
    return 'archer'
  }
  if (/review|audit|lint|critic|simplif/.test(name)) {
    return 'blade'
  }
  if (/test|qa|secur|verif|valid|guard|check/.test(name)) {
    return 'guard'
  }
  if (/data|sql|analy|stat|math|ml|model|magic/.test(name)) {
    return 'mage'
  }
  if (/debug|fix|bug|trace|probe/.test(name)) {
    return 'lancer'
  }
  if (/build|refactor|migrat|implement|code|deploy|infra/.test(name)) {
    return 'brawn'
  }

  return OTHERS[hash(name) % OTHERS.length]
}

const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b))

const HAIR_COLORS = Object.keys(HAIRS)
const CLOTH_COLORS = ['blue', 'red', 'orange', 'green', 'violet', 'navy', 'cream', 'teal', 'pink', 'slate', 'yellow']
const PANTS_COLORS = ['navy', 'cream', 'slate', 'navy', 'violet', 'white', 'teal']
const ACCENTS = ['#ffcf3d', '#ff5fa8', '#19b5a5', '#ffffff', '#e2452f', '#5a4fd8', '#ff9320', '#8fe36b']
const SHOES = ['#e2452f', '#33316e', '#7d4b2c', '#ffffff', '#ffcf3d', '#1f9d68']
const IRISES = ['#5a4fd8', '#19a8b8', '#e2452f', '#1f9d68', '#b97a00', '#ff5fa8', '#7d4b2c']
const EYES = { hot: ['fierce', 'round', 'fierce', 'dot'], cool: ['cool', 'fierce', 'cool'], gentle: ['soft', 'round', 'soft', 'dot'] }
const MOUTHS = { hot: ['grin', 'smirk', 'grin', 'flat'], cool: ['flat', 'smirk', 'frown'], gentle: ['smile', 'flat', 'smile'] }

/**
 * 1体の見た目。種類で職が決まり、番号 n で残りが決まる。
 * 候補を番号の順にたどるので、隣り合う番号は、髪型も色も必ず違うものになる。
 */
export const lookOf = (type, n = 1) => {
  const cast = castOf(type)
  const kit = KITS[cast]
  const key = String(type ?? '').toLowerCase()
  const k = Math.max(1, Math.floor(Number(n)) || 1)
  const pick = (list, salt, want = 1) => {
    let stride = want

    while (list.length > 1 && (stride % list.length === 0 || gcd(stride, list.length) !== 1)) {
      stride += 1
    }

    return list[(hash(`${salt}:${key}`) + k * stride) % list.length]
  }
  const temper = pick(kit.temper, 'temper', 1)
  const build = pick(kit.build, 'build', 1)
  const hair = pick(kit.hair, 'hair', 1)
  const hairColor = pick(HAIR_COLORS, 'hairColor', 3)
  const cloth = pick(CLOTH_COLORS, 'cloth', 4)
  let accent = pick(ACCENTS, 'accent', 3)
  const [clothBase] = CLOTHS[cloth]
  const wear = pick(kit.wear, 'wear', 1)
  let pants = pick(PANTS_COLORS, 'pants', 2)

  // 差し色が服や髪と同じ色なら、ずらす。
  if (accent === clothBase || accent === HAIRS[hairColor][0]) {
    accent = ACCENTS[(ACCENTS.indexOf(accent) + 1) % ACCENTS.length]
  }
  if (pants === cloth) {
    pants = pants === 'navy' ? 'cream' : 'navy'
  }

  return {
    cast,
    seed: `${key}#${k}`,
    temper,
    build,
    hair,
    hairColor,
    jaw: build === 'bulky' ? 'square' : build === 'small' || temper === 'gentle' ? 'round' : 'sharp',
    skin: pick([0, 1, 0, 2, 1, 3, 0], 'skin', 1),
    eyes: pick(EYES[temper], 'eyes', 1),
    mouth: pick(MOUTHS[temper], 'mouth', 1),
    iris: pick(IRISES, 'iris', 2),
    gear: pick(kit.gear, 'gear', 1),
    wear,
    legs: wear === 'robe' ? 'plain' : pick(kit.legs, 'legs', 1),
    cloth,
    pants,
    accent,
    inner: cloth === 'white' || cloth === 'cream' ? '#33316e' : WHITE,
    belt: pick(['#33316e', '#ffcf3d', '#ffffff', '#7d4b2c', '#e2452f'], 'belt', 2),
    capeColor: pick(['#e2452f', '#33316e', '#6a52c4', '#ffffff', '#1f9d68'], 'cape', 2),
    shoe: pick(SHOES, 'shoe', 1),
    hasBlush: temper === 'gentle' || pick([false, false, true], 'blush', 1),
    wraps: pick([true, false, true], 'wraps', 1),
    glove: cast === 'hero' && pick([true, false], 'glove', 1) ? accent : undefined,
  }
}

/** 一撃の当たる所。足もとの中心から。効果を置く位置に使う。 */
export const hitPoint = cast => (KITS[cast] ?? KITS.hero).hit

/** 職の武器の種類。効果の形を決めるのに使う。 */
export const weaponOf = cast => (KITS[cast] ?? KITS.hero).weapon

/** 職のしるし。武器を小さく描く。種別の一覧に使う。 */
export const emblem = cast => {
  const kit = KITS[cast] ?? KITS.hero
  const draw = WEAPONS[kit.weapon]
  const inner =
    draw === undefined
      ? face('M-5 -3.6Q-5 -5.4 -3 -5.4L3 -5.4Q5.6 -5.4 5.6 -2.8L5.6 2.4Q5.6 5 3 5L-2.4 5Q-5 5 -5 2.4Z', '#ffcf3d') + pen('M5.4 -1.8L1.6 -1.8M5.4 1.4L1.6 1.4M-5 0Q-1 -.6 -1.4 2.6', 0.9)
      : `<g transform="rotate(-45) scale(${kit.weapon === 'book' || kit.weapon === 'fan' || kit.weapon === 'bow' ? 0.9 : 0.62}) translate(${kit.weapon === 'book' ? '0 4' : kit.weapon === 'fan' ? '-5 0' : kit.weapon === 'bow' ? '-2 0' : '-9 0'})">${draw('#ff5fa8')}</g>`

  return `<g stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke" fill="none">${inner}</g>`
}
