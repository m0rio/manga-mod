// manga-mod: コマの絵を SVG の文字列に組み立てる。DOM も時計も使わない関数だけを置く。
// 効果の形（煙、集中線、くさび、きらめき）と配色は、
// Sakuga VFX の core.js（MIT, Copyright (c) 2026 Justin Finkelman）の描き方を SVG に写した。
// キャラクターの演出（職ごとの技、必殺技、覚醒、登場、完了、中断）は fx.js に置く。
//
// 動きの決まり（Sakuga VFX の決まりに合わせる）
// - 形はどれも、明るい面1色、影1色、線1本。ぼかしとグラデーションは使わない。
// - 効果は薄れて消えず、縮んで消える。
// - 静止時は無地。動くのは、出来事の直後と、実行中の印だけ。
// - 描き文字は1つの出来事に1語まで。
// - キャラクターだけは色も自由（輪郭は墨、面はベタ塗り）。ポーズは滑らかにつながず、コマを切り替えて見せる。
//
// 時間の扱い: 画像は1秒ごとに描き直される。動きを「出来事から t 秒たった所」から
// 再生するため、どのアニメーションにも負の遅延（-t 秒）を付ける。

import { CAST, STAGE, bust, castOf, emblem, figure, gripOf, headDefs, lookOf } from './chars.js'
import { EL, ENTER_AT, FX_CSS, MOVES, ambientFx, auraFx, awakenFx, doneFx, enterFx, failFx, specialFx, strikeFx } from './fx.js'
import { WORDS } from './words.js'

const TAU = Math.PI * 2

export const C = {
  card: '#ffffff',
  ink: '#1d1a4a',
  dim: '#6b66a0',
  soft: '#b8b3ff',
  line: '#5a4fd8',
  pri: '#8f8df7',
  acc: '#ff5fa8',
  track: '#c9cbe0',
  bad: '#e0325a',
  good: '#1f9363',
}

const FONT = "-apple-system,BlinkMacSystemFont,'Hiragino Sans','Yu Gothic UI','Segoe UI',sans-serif"

const CSS = `text{font-family:${FONT}}
.c{transform-box:fill-box;transform-origin:center}
@keyframes mm-pop{0%{transform:scale(0)}22%{transform:scale(1.14)}32%,55%{transform:scale(1)}100%{transform:scale(0)}}
@keyframes mm-drift{from{transform:translate(0,0)}to{transform:translate(var(--dx),var(--dy))}}
@keyframes mm-streak{0%{stroke-dashoffset:1}40%{stroke-dashoffset:0}100%{stroke-dashoffset:-1}}
@keyframes mm-fly{0%{transform:scale(.4)}100%{transform:scale(1.5)}}
@keyframes mm-shrink{0%,40%{transform:scale(1)}100%{transform:scale(0)}}
@keyframes mm-kira{0%{transform:scale(0) rotate(-14deg)}50%{transform:scale(1) rotate(0deg)}100%{transform:scale(0) rotate(14deg)}}
@keyframes mm-land{0%{transform:scale(.2)}12%{transform:scale(1.28)}22%{transform:scale(.93)}32%{transform:scale(1.04)}42%,86%{transform:scale(1)}100%{transform:scale(0)}}
@keyframes mm-jit{0%{transform:translate(.8px,.6px)}25%{transform:translate(-.7px,.5px)}50%{transform:translate(.5px,-.8px)}75%{transform:translate(-.6px,-.5px)}}
@keyframes mm-squash{0%{transform:scale(1.05,.62)}28%{transform:scale(.97,1.12)}50%{transform:scale(1.02,.96)}72%{transform:scale(.995,1.01)}100%{transform:scale(1,1)}}
@keyframes mm-skid{0%{transform:translateX(26px) skewX(-18deg)}45%{transform:translateX(-4px) skewX(6deg)}70%{transform:translateX(1px) skewX(-2deg)}100%{transform:translateX(0) skewX(0deg)}}
@keyframes mm-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes mm-lift{0%{transform:translateY(0) scale(1)}100%{transform:translateY(-9px) scale(0)}}
@keyframes mm-wob{0%,100%{transform:scale(.86)}50%{transform:scale(1.14)}}
@keyframes mm-on{from,to{opacity:1}}
@keyframes mm-ab{0%,49.9%{opacity:1}50%,100%{opacity:0}}
@keyframes mm-ba{0%,49.9%{opacity:0}50%,100%{opacity:1}}
${FX_CSS}
@media (prefers-reduced-motion:reduce){.fx{display:none}*{animation:none!important}.rm{opacity:1!important}}`

// ───────── 小道具 ─────────

const f = v => String(Math.round(v * 10) / 10)

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }

/** SVG の文字として安全にする。制御文字は空白にする。 */
export const esc = s =>
  String(s ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
    .replace(/[&<>"']/g, ch => ENTITIES[ch])

const isWide = ch => /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(ch)

/** 文字の幅の見積もり。画像の中では測れないので、字種ごとの平均で数える。 */
export const textWidth = (s, px) => {
  let em = 0

  for (const ch of String(s)) {
    em += isWide(ch) ? 1 : /[A-Z@MWmw%]/.test(ch) ? 0.74 : /[ilj.,:;|!' ()]/.test(ch) ? 0.32 : 0.6
  }

  return em * px
}

/** 幅に収まるように末尾を … で切る。 */
export const fit = (s, px, max) => {
  const whole = String(s)

  if (textWidth(whole, px) <= max) {
    return whole
  }

  let kept = ''

  for (const ch of whole) {
    if (textWidth(`${kept}${ch}…`, px) > max) {
      break
    }
    kept += ch
  }

  return `${kept}…`
}

/** 0:07、12:34、1:02:03 の形にする。 */
export const fmtTime = ms => {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')

  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

/** claude-opus-5-5-20261001 を opus 5.5 にする。 */
export const shortModel = model =>
  String(model ?? '')
    .replace(/^claude-/, '')
    .replace(/-\d{8}$/, '')
    .replace(/\[.*\]$/, '')
    .replace(/-(\d+)-(\d+)$/, ' $1.$2')
    .replace(/-(\d+)$/, ' $1')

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

/** t 秒前に始まった一度きりの動き。 */
const anim = (name, dur, t, ease = 'linear') => `animation:${name} ${dur}s ${ease} ${(-t).toFixed(2)}s both`

/** 繰り返す動き。時刻から位相を決めるので、描き直しても途切れない。 */
const loop = (name, dur, at, ease = 'ease-in-out') =>
  `animation:${name} ${dur}s ${ease} ${(-((at / 1000) % dur)).toFixed(2)}s infinite`

const makeCtx = () => ({ ids: 0, defs: [], words: new Set(), hasDots: false })

const text = (x, y, s, { size = 12, fill = C.ink, weight = 400, anchor = 'start', tabular = false } = {}) =>
  `<text x="${f(x)}" y="${f(y)}" font-size="${size}" fill="${fill}"` +
  (weight === 400 ? '' : ` font-weight="${weight}"`) +
  (anchor === 'start' ? '' : ` text-anchor="${anchor}"`) +
  (tabular ? ' style="font-variant-numeric:tabular-nums"' : '') +
  `>${esc(s)}</text>`

/** 原点を中心に動かす入れ物。外側で位置を決め、内側の動きは原点まわりになる。 */
const place = (x, y, style, inner) =>
  `<g transform="translate(${f(x)},${f(y)})"><g style="${style}">${inner}</g></g>`

// ───────── 効果 ─────────

/** 円の集まりを1つの形として描く。線、影の色、左上へずらした明るい面の順。 */
const blob = (ctx, cs, { lw = 1.5, lx = -1, deep = 1 } = {}) => {
  const id = `mm-b${ctx.ids++}`
  const r = cs[0][2]
  const circles = cs.map(([x, y, rr]) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rr)}"/>`).join('')

  ctx.defs.push(`<clipPath id="${id}">${circles}</clipPath>`)

  return (
    `<g fill="${C.line}" stroke="${C.line}" stroke-width="${lw * 2}">${circles}</g>` +
    `<g clip-path="url(#${id})"><g fill="${C.soft}">${circles}</g>` +
    `<g fill="${C.card}" transform="translate(${f(lx * r * 0.2 * deep)},${f(-r * 0.26 * deep)})">${circles}</g></g>`
  )
}

/** 煙。ふくらんで少し行き過ぎ、流れて、縮んで消える。 */
const puff = (ctx, x, y, t, { seed, size = 7, dx = 0, dy = -12, dur = 0.8, lobes = 4 }) => {
  const rand = rng(seed)
  const cs = [[0, 0, size]]

  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * TAU + rand(0.6)
    const d = rand(0.5, 0.95) * size

    cs.push([Math.cos(a) * d, Math.sin(a) * d * 0.8, rand(0.5, 0.85) * size])
  }

  return (
    `<g transform="translate(${f(x)},${f(y)})">` +
    `<g style="--dx:${dx}px;--dy:${dy}px;${anim('mm-drift', dur, t, 'cubic-bezier(.2,.7,.3,1)')}">` +
    `<g style="${anim('mm-pop', dur, t)}">${blob(ctx, cs, { lx: 0.5, deep: 1.5 })}</g></g></g>`
  )
}

/** 集中線。一方向へ伸びて、尾が追いついて消える。 */
const lines = (x, y, t, { seed, n = 5, len = 40, spread = 8, dur = 0.45, dir = 1 }) => {
  const rand = rng(seed)
  let out = ''

  for (let i = 0; i < n; i++) {
    const o = rand(-spread, spread)
    const l = len * rand(0.5, 1.3)
    const w = rand(1, 2.4)
    const d = rand(0, 0.25) * dur

    out +=
      `<line x1="0" y1="${f(o)}" x2="${f(dir * l)}" y2="${f(o)}" stroke="${C.line}" stroke-width="${f(w)}" ` +
      `stroke-linecap="round" pathLength="1" stroke-dasharray="1 2" style="${anim('mm-streak', dur - d, t - d)}"/>`
  }

  return `<g transform="translate(${f(x)},${f(y)})">${out}</g>`
}

/** くさび。何かを指して、そこから飛んでいく小さなピンクの三角。 */
const ticks = (x, y, t, { n = 3, r = 11, len = 7, dir = -0.9, fan = 0.42, dur = 0.42 }) => {
  let out = ''

  for (let i = 0; i < n; i++) {
    const a = dir + (i - (n - 1) / 2) * fan
    const r1 = r + len * 1.25
    const hw = 0.07 + 2.2 / (r1 + 8)

    out +=
      `<path class="c" style="${anim('mm-shrink', dur, t)}" fill="${C.acc}" d="` +
      `M${f(Math.cos(a) * r)},${f(Math.sin(a) * r)}` +
      `L${f(Math.cos(a - hw) * r1)},${f(Math.sin(a - hw) * r1)}` +
      `L${f(Math.cos(a + hw) * r1)},${f(Math.sin(a + hw) * r1)}Z"/>`
  }

  return place(x, y, anim('mm-fly', dur, t, 'cubic-bezier(.2,.7,.3,1)'), out)
}

/** きらめき。四つ角の光が開いて閉じる。 */
const kira = (x, y, t, { r = 8, dur = 0.6 }) => {
  const q = r * 0.16
  const d =
    `M0,${f(-r)}Q${f(q)},${f(-q)} ${f(r * 0.7)},0Q${f(q)},${f(q)} 0,${f(r)}` +
    `Q${f(-q)},${f(q)} ${f(-r * 0.7)},0Q${f(-q)},${f(-q)} 0,${f(-r)}Z`

  return place(x, y, anim('mm-kira', dur, t), `<path d="${d}" fill="${C.card}" stroke="${C.acc}" stroke-width="2" stroke-linejoin="round"/>`)
}

/** ゆれの印。書き込みの最中のファイルの両脇に出す、2本の弧。 */
const wob = (x, y, at, r = 8.5) => {
  const arc = (dir, rr) => {
    const c = dir > 0 ? 0 : Math.PI
    const x0 = Math.cos(c - 0.5) * rr
    const y0 = Math.sin(c - 0.5) * rr
    const x1 = Math.cos(c + 0.5) * rr
    const y1 = Math.sin(c + 0.5) * rr

    return `M${f(x0)},${f(y0)}A${f(rr)},${f(rr)} 0 0 1 ${f(x1)},${f(y1)}`
  }

  return place(
    x,
    y,
    loop('mm-wob', 0.5, at),
    `<path d="${arc(1, r)}${arc(-1, r)}" fill="none" stroke="${C.line}" stroke-width="1.6" stroke-linecap="round"/>`,
  )
}

/** 描き文字の形。ink は墨、hollow は白抜き、dots は網点。 */
const wordShape = (ctx, name, size, rot, style) => {
  const [w, h] = WORDS[name]
  const edge = style === 'ink' ? C.card : C.ink
  const fill = style === 'ink' ? C.ink : style === 'hollow' ? C.card : 'url(#mm-dots)'

  ctx.words.add(name)
  if (style === 'dots') {
    ctx.hasDots = true
  }

  return (
    `<g transform="rotate(${rot}) scale(${(size / w).toFixed(4)}) translate(${-w / 2},${-h / 2})">` +
    `<use href="#mm-w-${name}" fill="${edge}" stroke="${edge}" stroke-width="${f(w * 0.07)}" stroke-linejoin="round"/>` +
    `<use href="#mm-w-${name}" fill="${fill}"/></g>`
  )
}

/** 描き文字。ひとまわり大きく着地して、居る間は小刻みに震え、縮んで去る。 */
const sfx = (ctx, name, x, y, t, { size = 60, rot = -8, dur = 0.95, style = 'ink' }) =>
  `<g transform="translate(${f(x)},${f(y)})"><g style="${anim('mm-land', dur, t)}">` +
  `<g style="animation:mm-jit .16s steps(1) infinite">${wordShape(ctx, name, size, rot, style)}</g></g></g>`

// ───────── 印 ─────────

/** 札に出すのはサブエージェントの番号だけ。メイン（'主'）は、どの行にも付いて情報にならないので出さない。 */
const subsOf = by => by.filter(label => label !== '主')

/** 丸の中に番号。エージェントの行と、そのエージェントが触ったファイルの行を結ぶ。 */
const numBadge = (cx, cy, label, r = 8) =>
  `<circle cx="${f(cx)}" cy="${f(cy)}" r="${r}" fill="${C.soft}" stroke="${C.ink}" stroke-width="1.5"/>` +
  text(cx, cy + r * 0.42, label, { size: r * 1.2, weight: 700, anchor: 'middle' })

// ───────── キャラクター ─────────

/** 振りかぶりが終わって当たるまでと、一撃が終わるまで（秒）。 */
const CONTACT = 0.14
const STRIKE = 0.66
/** 効果が消えるまで（当たってからの秒）。 */
const LINGER = 1.1
/** 読むだけの道具。軽い技になる。それ以外（書く、実行する）は重い技。 */
const LIGHT = /^(read|grep|glob|ls|list|get|search|find|fetch|view|web|tool|todo|query|describe|notebookread)/i
/** 斬られてから倒れるまで（秒）。 */
const FALL = 0.2
/** 闘気が立つまでのツールの回数。2段目は、外にもう一枚、濃い炎が重なる。 */
const AURA = [15, 40]

/** 出来事から t0〜t1 秒の間だけ見せる。それ以外は消えている。more は一緒に掛ける動き。 */
const during = (t, t0, t1, inner, more = '') =>
  t >= t1 ? '' : `<g style="opacity:0;animation:mm-on ${(t1 - t0).toFixed(2)}s linear ${(t0 - t).toFixed(2)}s${more === '' ? '' : `,${more}`}">${inner}</g>`

/**
 * 出来事から t0 秒たったら見せて、そのまま次に描き直されるまで残す。more は一緒に掛ける動き。
 * 動きを減らす設定のときは、はじめから見せる（rm）。
 */
const after = (t, t0, inner, more = '') =>
  t >= t0
    ? `<g${more === '' ? '' : ` style="animation:${more}"`}>${inner}</g>`
    : `<g class="rm" style="opacity:0;animation:mm-on 1s linear ${(t0 - t).toFixed(2)}s forwards${more === '' ? '' : `,${more}`}">${inner}</g>`

/** 2コマを交互に見せる。 */
const flip = (dur, at, first, second) => {
  const phase = (-((at / 1000) % dur)).toFixed(2)

  return (
    `<g style="animation:mm-ab ${dur}s linear ${phase}s infinite">${first}</g>` +
    `<g style="opacity:0;animation:mm-ba ${dur}s linear ${phase}s infinite">${second}</g>`
  )
}

/** 丸の中のチェックと ×。キャラクターの足もとに添えて、色に頼らず状態を伝える。 */
const stateBadge = (x, y, status, t) => {
  const isFresh = t >= 0 && t < 1.2
  const ring = `<circle cx="${f(x)}" cy="${f(y)}" r="8" fill="${C.card}" stroke="${C.ink}" stroke-width="2"/>`

  if (status === 'done') {
    return (
      ring +
      `<path d="M${f(x - 4)},${f(y + 0.3)}l2.8,3l5.2,-6.2" fill="none" stroke="${C.acc}" stroke-width="2.6" ` +
      `stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1"` +
      (isFresh ? ` style="${anim('mm-draw', 0.28, t - 0.12, 'ease-out')}"` : '') +
      '/>'
    )
  }

  return ring + `<path d="M${f(x - 3.2)},${f(y - 3.2)}l6.4,6.4M${f(x + 3.2)},${f(y - 3.2)}l-6.4,6.4" fill="none" stroke="${C.bad}" stroke-width="2.4" stroke-linecap="round"/>`
}

/** 必殺技を出す間隔（ツールの回数）。 */
const SPECIAL = 10

/**
 * その一手が、どんな見せ場か。覚醒（闘気が立つ回）、必殺技（SPECIAL 回ごと）、いつもの一撃。
 * W は当たるまでの溜めの秒、level は覚醒の段。
 */
export const beatOf = a => {
  const level = AURA.indexOf(a.tools) + 1

  if (level > 0) {
    return { kind: 'awaken', W: 0.3, level }
  }

  return a.tools > 0 && a.tools % SPECIAL === 0 ? { kind: 'special', W: 0.56, level: 0 } : { kind: 'strike', W: CONTACT, level: 0 }
}

/** 必殺技のカットイン。斜めの帯が開いて、顔のアップと技の名前が入る。t は呼んでからの秒、dur は帯が出ている秒。 */
const cutIn = (ctx, x0, x1, cy, look, id, t, dur) => {
  if (t >= dur) {
    return ''
  }

  const e = EL[look.cast] ?? EL.hero
  const name = (MOVES[look.cast] ?? MOVES.hero).name
  const h = 25
  const slant = 12
  const span = x1 - x0
  const clip = `mm-k${ctx.ids++}`
  const shape = `M${f(x0 + slant)},${f(cy - h)}L${f(x1)},${f(cy - h)}L${f(x1 - slant)},${f(cy + h)}L${f(x0)},${f(cy + h)}Z`
  const rand = rng(`${id}cut`)
  const d = (-t).toFixed(2)
  const len = dur.toFixed(2)
  const ease = 'cubic-bezier(.2,.8,.3,1)'
  const size = Math.max(11, Math.min(21, (span - 84) / name.length))
  let speed = ''

  for (let i = 0; i < 7; i++) {
    const ly = cy - h + 4 + i * ((h * 2 - 8) / 6)
    const lx = x0 + rand(span)

    speed += `<line x1="${f(lx)}" y1="${f(ly)}" x2="${f(lx + rand(26, 70))}" y2="${f(ly)}" stroke="${i % 2 ? e.lit : e.deep}" stroke-width="${f(rand(1.4, 3))}"/>`
  }

  ctx.defs.push(`<clipPath id="${clip}"><path d="${shape}"/></clipPath>`)

  return (
    `<g class="c" style="animation:fx-band ${len}s ${ease} ${d}s both">` +
    `<g clip-path="url(#${clip})"><rect x="${f(x0)}" y="${f(cy - h)}" width="${f(span)}" height="${h * 2}" fill="${e.mid}"/>` +
    // 流れる線。同じ並びを2つつないで、切れ目なく流す。
    `<g stroke-linecap="round" style="--x:${f(-span)}px;animation:fx-run .4s linear ${d}s infinite">${speed}<g transform="translate(${f(span)},0)">${speed}</g></g>` +
    `<g transform="translate(${f(x0 + 38)},${f(cy + 6)})"><g style="--x:-34px;--z:3px;animation:fx-slide ${len}s ${ease} ${d}s both"><g transform="scale(2.1)">${bust(look, id)}</g></g></g>` +
    `<g transform="translate(${f(x0 + 74)},${f(cy + size * 0.36)})"><g style="--x:${f(span)}px;--z:-5px;animation:fx-slide ${len}s ${ease} ${d}s both">` +
    `<text font-size="${f(size)}" font-weight="900" fill="${C.card}" stroke="${C.ink}" stroke-width="4" stroke-linejoin="round" paint-order="stroke" transform="skewX(-10)">${esc(name)}</text></g></g></g>` +
    `<path d="${shape}" fill="none" stroke="${C.ink}" stroke-width="2.6" stroke-linejoin="round"/></g>`
  )
}

/**
 * サブエージェント1体。状態ごとのポーズと、出来事の直後の演技。
 * 起動: 職ごとの登場（降ってくる、瞬いて現れる、陣から立ち上がる）。実行中: 構えて弾む。
 * ツールを呼ぶたび: 振りかぶって、職の技を当てる。10 回ごとに必殺技、闘気が立つ回は覚醒。
 * 完了: 跳ねて拳を突き上げる。中断: 斬られてのけぞり、倒れる。
 * isLite のときは、絵を1コマだけにして、効果を付けない（絵の大きさの上限に収めるため）。
 */
const actor = (ctx, x, y, a, at, isLite = false, reach = 200) => {
  const look = lookOf(a.type, a.n)
  const cast = look.cast
  const id = `mm-c${ctx.ids++}`
  const move = MOVES[cast] ?? MOVES.hero
  const born = (at - a.startedAt) / 1000
  const hit = a.struckAt === undefined ? -1 : (at - a.struckAt) / 1000
  const ended = a.endedAt === undefined ? -1 : (at - a.endedAt) / 1000
  const midX = x + STAGE.ox
  const floor = y + STAGE.floor
  const frame = (pose, sway = 0) => figure(look, pose, id, sway)
  const neg = v => (-v).toFixed(2)
  /** 武器を持つ手と武器の先。体が前へ出ている分（dx）を足す。 */
  const gripAt = (name, dx = 0) => {
    const g = gripOf(look, name)

    return { hand: [g.hand[0] + dx, g.hand[1]], tip: [g.tip[0] + dx, g.tip[1]], deg: g.deg }
  }
  /** 足もとを原点にして描いた絵を、行の中の位置に置く。 */
  const here = inner => (inner === '' ? '' : `<g transform="translate(${f(midX)},${f(floor)})">${inner}</g>`)
  let pose = ''
  let under = ''
  let fx = ''
  let back = ''
  let quake = ''
  /** 効果を層に振り分ける。c は、ゆれの始まりからの秒。 */
  const layer = (made, c) => {
    if (made.under !== '') {
      under += `<g class="fx">${here(made.under)}</g>`
    }
    fx += here(made.front)
    back += here(made.back)
    if (made.quake && c < 0.34) {
      quake = `animation:fx-quake .34s linear ${neg(c)}s forwards`
    }
  }

  ctx.defs.push(headDefs(look, id))

  if (a.status === 'running') {
    const level = a.tools >= AURA[1] ? 2 : a.tools >= AURA[0] ? 1 : 0
    const beat = beatOf(a)
    const L = ENTER_AT[move.enter]
    const isStriking = hit >= 0 && hit < beat.W + LINGER

    if (isLite) {
      pose = frame('idleA')
    } else {
      // 絵の大きさを抑えるため、1体が同時に持つコマは2つまでにする。
      if (born >= 0 && born < L + 0.4) {
        if (move.enter === 'slam') {
          // 空から降って、着地の沈みで止まる。
          pose =
            during(born, 0, L, frame('jump'), `fx-in-slam ${L}s cubic-bezier(.6,0,.9,.5) ${neg(born)}s both`) +
            after(born, L, frame('idleB', 1), `fx-in-land .36s ease-out ${(L - born).toFixed(2)}s both`)
        } else if (move.enter === 'blink') {
          // 横から瞬いて現れる。通った跡に、薄い姿が残る。
          const sid = `${id}s`
          let ghosts = ''

          for (let k = 3; k >= 1; k--) {
            ghosts += during(born, 0.04, L + 0.08 + k * 0.05, `<use href="#${sid}" opacity="${f(0.5 - k * 0.11)}" transform="translate(${-6 - k * 10},0)"/>`)
          }
          pose = `<g class="fx">${ghosts}</g><g style="animation:fx-in-blink ${(L + 0.1).toFixed(2)}s cubic-bezier(.2,.8,.3,1) ${neg(born)}s both"><g id="${sid}">${frame('idleB', 1)}</g></g>`
        } else {
          // 足もとの陣から、光とともに立ち上がる。
          pose = `<g style="animation:fx-in-rise .3s cubic-bezier(.2,.8,.3,1) ${(L - 0.14 - born).toFixed(2)}s both">${frame('idleA')}</g>`
        }
      } else if (isStriking) {
        // 振りかぶって（溜めて）、当てた姿で止まる。次に描き直されると、構えに戻る。
        const W = beat.W
        const c = hit - W
        const seed = `${a.id}${a.tools}`
        const side = a.tools % 2 ? 1 : -1
        const isHeavy = !LIGHT.test(a.doing)
        const made =
          beat.kind === 'awaken'
            ? awakenFx(cast, c, { seed, level: beat.level, W })
            : beat.kind === 'special'
              ? specialFx(cast, c, { seed, grip: gripAt('strike', move.shift), flip: side, reach, W })
              : strikeFx(cast, c, { seed, grip: gripAt('strike', move.shift), power: isHeavy ? 1 : 0.82, isHeavy, flip: side, reach, W })
        const sid = `${id}s`
        let ghosts = ''

        // 残像。踏み込んだ跡に、薄い姿が残って、手前から消える。必殺技では1つ多い。
        if (beat.kind !== 'awaken') {
          for (let k = move.trail + (beat.kind === 'special' ? 1 : 0); k >= 1; k--) {
            ghosts += during(hit, W, W + 0.06 + k * 0.05, `<use href="#${sid}" opacity="${f(0.46 - k * 0.1)}" transform="translate(${-4 - k * 7},0)"/>`)
          }
        }
        pose =
          // 溜めの間は、小刻みに震える。
          during(hit, 0, W, frame('windup'), beat.kind === 'strike' ? `fx-b-wind ${W}s ease-out ${neg(hit)}s both` : 'mm-jit .1s steps(1) infinite') +
          (ghosts === '' ? '' : `<g class="fx">${ghosts}</g>`) +
          after(
            hit,
            W,
            `<g id="${sid}">${frame(beat.kind === 'awaken' ? 'power' : 'strike')}</g>`,
            beat.kind === 'awaken' ? `fx-surge .5s ease-out ${neg(c)}s both` : `${move.body} ${STRIKE - CONTACT}s linear ${neg(c)}s both`,
          )
        layer(made, c)
      } else {
        pose = flip(0.8, at, frame('idleA'), frame('idleB', 1))
      }
      if (born >= 0 && born < L + 1.2) {
        layer(enterFx(cast, born, { seed: a.id }), born - L)
      }
      if (level > 0) {
        // 闘気。立つ回は、解き放った瞬間から見せる（その前の段があれば、それを見せておく）。
        const isRising = isStriking && beat.kind === 'awaken' && hit < beat.W
        const flame = lv => here(auraFx(cast, a.id, lv, (at / 1000) % 0.36))
        const shown = isRising ? (level > 1 ? flame(level - 1) : '') + after(hit, beat.W, flame(level)) : flame(level)

        under = `<g class="fx aura${level}">${shown}</g>${under}`
      }
      // 足もとから舞い上がる粒。動いている印。
      under += here(ambientFx(cast, at))
    }
  } else if (a.status === 'done') {
    const isFresh = !isLite && ended >= 0 && ended < 1.5

    if (isFresh) {
      layer(doneFx(cast, ended, { seed: a.id }), 1)
    }
    pose = isFresh && ended < 0.6 ? `<g style="animation:fx-leap .6s ease-out ${neg(ended)}s both">${frame('cheer')}</g>` : frame('cheer')
  } else {
    const isFresh = !isLite && ended >= 0

    pose =
      isFresh && ended < FALL
        ? during(ended, 0, FALL, frame('windup'), `fx-recoil ${FALL}s ease-out ${neg(ended)}s both`) + after(ended, FALL, frame('down'), `fx-thud .4s ease-out ${(FALL - ended).toFixed(2)}s both`)
        : isFresh && ended < FALL + 0.4
          ? `<g style="animation:fx-thud .4s ease-out ${(FALL - ended).toFixed(2)}s both">${frame('down')}</g>`
          : frame('down')
    if (isFresh && ended < FALL + 2.4) {
      layer(failFx(cast, ended, { seed: a.id, fall: FALL }), 1)
    }
  }

  const isDown = a.status === 'failed'
  // 完了の印は、判子のように押される。
  const badge =
    a.status === 'running'
      ? ''
      : a.status === 'done' && !isLite && ended >= 0 && ended < 0.7
        ? `<g class="c rm" style="opacity:0;animation:mm-on 1s linear ${(0.26 - ended).toFixed(2)}s forwards,fx-stamp .34s cubic-bezier(.2,.8,.3,1) ${(0.26 - ended).toFixed(2)}s both">${stateBadge(x + STAGE.w - 12, floor - 9, 'done', ended - 0.3)}</g>`
        : stateBadge(x + STAGE.w - 12, isDown ? floor - 24 : floor - 9, a.status, ended)

  return {
    body:
      `<ellipse cx="${f(isDown ? midX + 8 : midX)}" cy="${f(floor)}" rx="${isDown ? 38 : 21}" ry="3.4" fill="${C.soft}"/>` +
      under +
      here(quake === '' ? pose : `<g style="${quake}">${pose}</g>`) +
      badge,
    fx,
    back,
    look,
    id,
  }
}

/** ファイルの印。形で見分ける: ○ 読んだ、◆ 編集した、★ 新しく作った。 */
const fileMark = (x, y, state) => {
  if (state === 'read') {
    return `<circle cx="${f(x)}" cy="${f(y)}" r="3.8" fill="${C.card}" stroke="${C.dim}" stroke-width="1.6"/>`
  }
  if (state === 'edit') {
    return `<path d="M${f(x)},${f(y - 5.6)}l5.6,5.6l-5.6,5.6l-5.6,-5.6Z" fill="${C.acc}" stroke="${C.ink}" stroke-width="1.5" stroke-linejoin="round"/>`
  }

  const r = 7.2
  const q = r * 0.2

  return (
    `<path transform="translate(${f(x)},${f(y)})" d="M0,${f(-r)}Q${f(q)},${f(-q)} ${f(r)},0Q${f(q)},${f(q)} 0,${f(r)}` +
    `Q${f(-q)},${f(q)} ${f(-r)},0Q${f(-q)},${f(-q)} 0,${f(-r)}Z" fill="${C.acc}" stroke="${C.ink}" stroke-width="1.5" stroke-linejoin="round"/>`
  )
}

const folderMark = (x, y) =>
  `<path transform="translate(${f(x)},${f(y)})" d="M0.5,0h4l1.6,1.8h6.4v7.2h-12Z" fill="${C.soft}" stroke="${C.ink}" stroke-width="1.4" stroke-linejoin="round"/>`

// ───────── コマ ─────────

/** コマ1枚。墨の枠、右下へずれたラベンダーの影、角の網点、見出しの札。 */
const koma = (ctx, W, H, title, summary, body, fx, back = '') => {
  const cardW = W - 12
  const cardH = H - 13
  const right = 3 + cardW
  const titleW = textWidth(title, 12) + 22
  const words = [...ctx.words].map(name => `<path id="mm-w-${name}" d="${WORDS[name][2]}"/>`).join('')
  const dots = ctx.hasDots
    ? `<pattern id="mm-dots" width="22" height="44" patternUnits="userSpaceOnUse"><rect width="22" height="44" fill="${C.card}"/>` +
      `<g fill="${C.ink}"><circle cx="0" cy="0" r="5.2"/><circle cx="22" cy="0" r="5.2"/><circle cx="0" cy="44" r="5.2"/>` +
      `<circle cx="22" cy="44" r="5.2"/><circle cx="11" cy="22" r="5.2"/></g></pattern>`
    : ''

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<style>${CSS}</style><defs>` +
    `<clipPath id="mm-card"><rect x="3" y="3" width="${cardW}" height="${cardH}" rx="15"/></clipPath>` +
    `<pattern id="mm-tone" width="6" height="6" patternUnits="userSpaceOnUse"><g fill="${C.soft}">` +
    `<circle cx="1.5" cy="1.5" r="1.1"/><circle cx="4.5" cy="4.5" r="1.1"/></g></pattern>` +
    `${dots}${words}${ctx.defs.join('')}</defs>` +
    `<rect x="9" y="10" width="${cardW}" height="${cardH}" rx="15" fill="${C.soft}"/>` +
    `<rect x="3" y="3" width="${cardW}" height="${cardH}" rx="15" fill="${C.card}"/>` +
    `<polygon points="${right - 96},3 ${right},3 ${right},50" fill="url(#mm-tone)" clip-path="url(#mm-card)"/>` +
    (back === '' ? '' : `<g class="fx" clip-path="url(#mm-card)">${back}</g>`) +
    `<rect x="3" y="3" width="${cardW}" height="${cardH}" rx="15" fill="none" stroke="${C.ink}" stroke-width="3.2"/>` +
    `<g transform="rotate(-2 ${f(16 + titleW / 2)} 24)"><rect x="16" y="13" width="${f(titleW)}" height="22" rx="7" fill="${C.ink}"/>` +
    `${text(27, 28.3, title, { size: 12, weight: 700, fill: C.card })}</g>` +
    `<g stroke="${C.card}" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke">` +
    `${text(W - 24, 28.5, fit(summary, 10.5, W - 24 - 16 - titleW - 12), { size: 10.5, fill: C.dim, anchor: 'end' })}</g>` +
    `${body}<g class="fx">${fx}</g></svg>`
  )
}

const AGENT_ROW = STAGE.h + 4
const MAX_AGENTS = 7
/** 「すべて展開」で載せる上限。これより多い分は「ほか N 体」と書く。 */
const MAX_OPEN = 60
/** 絵1枚に載せる行数。絵の大きさの上限に収めるため、これを超えたら次の絵に続ける。 */
const PAGE = 8
/** 絵1枚の大きさの上限（字数）。Svg の source は 131,072 字まで。余裕を残す。 */
const MAX_SOURCE = 124_000
const TOP = 46

const INDENT = 14
const MAX_DEPTH = 4
const ROOT_ROW = 26
/** 段 k の縦の幹の位置。段 0 の幹は、根（メイン）から下りる。 */
const trunkX = k => 11 + k * INDENT

/** 親子の順に並べる。親のすぐ下に、その親が起動した子を置く。親が一覧に無い子は、いちばん上の段に置く。 */
export const agentTree = agents => {
  const running = agents.filter(a => a.status === 'running').sort((a, b) => b.startedAt - a.startedAt)
  const ended = agents.filter(a => a.status !== 'running').sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))
  const ordered = [...running, ...ended]
  const byId = new Map(agents.filter(a => a.agentId !== undefined).map(a => [a.agentId, a]))
  const parentOf = a => (a.parentAgentId === undefined || a.parentAgentId === a.agentId ? undefined : byId.get(a.parentAgentId))
  const kids = new Map()
  const out = []
  const seen = new Set()

  for (const a of ordered) {
    const parent = parentOf(a)

    if (parent !== undefined) {
      kids.set(parent, [...(kids.get(parent) ?? []), a])
    }
  }

  const walk = (a, depth, parent) => {
    if (seen.has(a.id)) {
      return
    }
    seen.add(a.id)
    out.push({ agent: a, depth: Math.min(depth, MAX_DEPTH), parent })
    for (const child of kids.get(a) ?? []) {
      walk(child, depth + 1, a)
    }
  }

  for (const a of ordered) {
    if (parentOf(a) === undefined) {
      walk(a, 0, undefined)
    }
  }
  // 親子が輪になった記録が残っていても、だれも落とさない。
  for (const a of ordered) {
    walk(a, 0, undefined)
  }

  return out
}

/** 木の線。行ごとに、段 0 から自分の段までの幹が、その行の下へ続くかを返す。続くのは、あとに同じ段の兄弟がいるとき。 */
export const trunksOf = rows =>
  rows.map((row, i) => {
    const out = []

    for (let k = 0; k <= row.depth; k++) {
      const next = rows.slice(i + 1).find(later => later.depth <= k)

      out.push(next !== undefined && next.depth === k)
    }

    return out
  })

/** 木の根。メイン（この会話）を小さな丸で置き、そこから段 0 の幹を下ろす。 */
const rootRow = y =>
  `<path d="M${f(trunkX(0))} ${f(y + 12)}V${f(y + ROOT_ROW)}" fill="none" stroke="${C.ink}" stroke-width="1.8" stroke-linecap="round"/>` +
  `<circle cx="${f(trunkX(0))}" cy="${f(y + 12)}" r="5" fill="${C.ink}"/>` +
  text(trunkX(0) + 12, y + 16, 'メイン', { size: 11.5, weight: 700 }) +
  text(trunkX(0) + 12 + textWidth('メイン', 11.5) + 6, y + 16, 'この会話', { size: 10, fill: C.dim })

const agentRow = (ctx, W, y, a, at, hasRule, depth = 0, parent = undefined, trunks = [], isLite = false) => {
  const cy = y + AGENT_ROW / 2
  const right = W - 24
  const sx = 14 + depth * INDENT
  const tx = sx + STAGE.w + 2
  let lines = ''

  for (let k = 0; k < depth; k++) {
    if (trunks[k]) {
      lines += `M${f(trunkX(k))} ${f(y)}V${f(y + AGENT_ROW)}`
    }
  }
  lines += `M${f(trunkX(depth))} ${f(y)}V${f(cy + 14)}H${f(trunkX(depth) + 8)}`
  if (trunks[depth]) {
    lines += `M${f(trunkX(depth))} ${f(cy + 14)}V${f(y + AGENT_ROW)}`
  }

  const elbow = `<path d="${lines}" fill="none" stroke="${C.ink}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
  const kin = parent === undefined ? '' : `${parent.n}の子 ・ `
  const isRunning = a.status === 'running'
  const born = (at - a.startedAt) / 1000
  const ended = a.endedAt === undefined ? -1 : (at - a.endedAt) / 1000
  const room = right - 46 - tx
  const doing = isRunning ? `▸ ${a.doing || '考え中'}` : a.status === 'done' ? '完了' : '中断'
  const who = actor(ctx, sx, y + 2, a, at, isLite, right - (sx + STAGE.ox))
  const hit = a.struckAt === undefined ? -1 : (at - a.struckAt) / 1000
  const beat = beatOf(a)
  const move = MOVES[who.look.cast] ?? MOVES.hero
  const land = ENTER_AT[move.enter]
  const count = text(right, cy + 4.5, `${a.tools}手`, { size: 10, fill: C.dim, anchor: 'end', tabular: true })
  const letters =
    text(tx + 21, cy - 12, fit(a.description || a.type, 13, room - 21), { size: 13, weight: 700 }) +
    text(tx, cy + 4.5, fit(`${kin}${a.type} ・ ${shortModel(a.model)}`, 10.5, room + 6), { size: 10.5, fill: C.dim }) +
    text(tx, cy + 20.5, fit(doing, 11, right - tx), {
      size: 11,
      fill: isRunning ? C.line : a.status === 'done' ? C.dim : C.bad,
      weight: isRunning ? 600 : 400,
    }) +
    text(right, cy - 11.5, fmtTime((a.endedAt ?? at) - a.startedAt), { size: 12.5, weight: 700, anchor: 'end', tabular: true }) +
    // 手数は、当たった瞬間に弾む。
    (!isLite && isRunning && hit >= 0 && hit < beat.W + 0.3
      ? `<g class="c fx-n" style="animation:fx-bump .3s cubic-bezier(.2,.8,.3,1) ${(beat.W - hit).toFixed(2)}s forwards">${count}</g>`
      : count)
  // 効果が文字の後ろを横切る間は、文字に白いふちを付けて読めるようにする。
  let words =
    numBadge(tx + 8, cy - 16.5, String(a.n)) +
    (who.back === '' ? letters : `<g stroke="${C.card}" stroke-width="3.2" stroke-linejoin="round" paint-order="stroke">${letters}</g>`)
  let fx = who.fx

  if (!isLite && isRunning && born >= land && born < land + 0.6) {
    words = place(W / 2, cy, anim('mm-squash', 0.6, born - land), `<g transform="translate(${f(-W / 2)},${f(-cy)})">${words}</g>`)
  }
  // 描き文字は、1つの出来事に1語。文字の行に重ねず、右下の空きに置く。
  if (!isLite && isRunning && born >= 0 && born < land + 1.1) {
    // 登場: 降ってくれば「ドン」、瞬いて現れれば「シュッ」、陣から立てば「ポン」。
    const word = move.enter === 'slam' ? 'don' : move.enter === 'blink' ? 'shu' : 'pon'

    fx += during(born, land, land + 1.1, sfx(ctx, word, right - 30, cy + 25, born - land, { size: 46, rot: -8, style: 'hollow', dur: 1 }))
  } else if (!isLite && isRunning && hit >= 0 && beat.kind === 'awaken' && hit < beat.W + 1.2) {
    // 覚醒: 闘気が立った瞬間に「ゴゴゴ」。
    fx += during(hit, beat.W, beat.W + 1.2, sfx(ctx, 'gogo', right - 30, cy + 29, hit - beat.W, { size: 52, rot: -6, style: 'dots', dur: 1.15 }))
  } else if (!isLite && isRunning && hit >= 0 && beat.kind === 'special' && hit < beat.W + 1.2) {
    // 必殺技: 溜めの間は、顔と技の名前のカットイン。当たった瞬間に、技ごとの描き文字。
    fx +=
      cutIn(ctx, tx - 8, right + 6, cy, who.look, who.id, hit, beat.W + 0.14) +
      during(hit, beat.W, beat.W + 1.2, sfx(ctx, move.word, right - 34, cy + 22, hit - beat.W, { size: 60, rot: -9, dur: 1.15 }))
  }
  if (!isLite && a.status === 'done' && ended >= 0 && ended < 1.3) {
    fx += sfx(ctx, 'don', right - 32, cy + 25, ended, { size: 50, rot: -9, dur: 1.15 })
  }

  return {
    body:
      (hasRule ? `<line x1="${f(tx)}" y1="${y}" x2="${right}" y2="${y}" stroke="${C.track}" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="0.1 5"/>` : '') +
      elbow +
      words +
      who.body,
    fx,
    back: who.back,
  }
}

const LEGEND_ROW = 24
const MAX_TYPES = 8

/** 種別の一覧。どの職がどの種類のエージェントかを、職のしるしと名前と体数で並べる。 */
const typeLegend = (W, y, agents) => {
  const left = 18
  const right = W - 24
  const counts = new Map()

  for (const a of agents) {
    const type = a.type || 'general-purpose'

    counts.set(type, (counts.get(type) ?? 0) + 1)
  }

  const types = [...counts].sort((a, b) => b[1] - a[1] || byName(a[0], b[0])).slice(0, MAX_TYPES)
  let body = `<line x1="${left}" y1="${y}" x2="${right}" y2="${y}" stroke="${C.track}" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="0.1 5"/>`
  let x = left
  let top = y + 6

  for (const [type, count] of types) {
    const cast = castOf(type)
    const name = CAST[cast]
    const label = fit(`${type} ×${count}`, 10, right - left - 22 - textWidth(name, 10) - 8)
    const width = 22 + textWidth(name, 10) + 5 + textWidth(label, 10) + 12

    if (x > left && x + width > right + 12) {
      x = left
      top += LEGEND_ROW
    }
    body +=
      `<g transform="translate(${f(x + 9)},${f(top + 11)})">${emblem(cast)}</g>` +
      text(x + 22, top + 15, name, { size: 10, weight: 700 }) +
      text(x + 22 + textWidth(name, 10) + 5, top + 15, label, { size: 10, fill: C.dim })
    x += width
  }

  return { body, height: top + LEGEND_ROW - y }
}

/** いちばん新しい出来事（起動、ツール、完了）から、どれだけたったか（ミリ秒）。 */
const sinceEvent = (a, at) => Math.min(...[a.startedAt, a.struckAt, a.endedAt].filter(v => v !== undefined && v <= at).map(v => at - v), Infinity)

/**
 * コマ1: サブエージェント。メインを根にした木で、親のすぐ下に子を並べる。実行中を上に、新しい順。
 * たたんだときは MAX_AGENTS 体まで。展開したときは PAGE 体ごとに絵を分けて続ける。
 */
export const agentsPages = (W, agents, at, isOpen = false) => {
  const running = agents.filter(a => a.status === 'running')
  const ended = agents.filter(a => a.status !== 'running')
  const rows = agentTree(agents).slice(0, isOpen ? MAX_OPEN : MAX_AGENTS)
  const trunks = trunksOf(rows)
  const more = agents.length - rows.length
  const done = ended.filter(a => a.status === 'done').length
  const failed = ended.length - done
  const summary = [`実行中 ${running.length}`, `完了 ${done}`, ...(failed > 0 ? [`中断 ${failed}`] : [])].join(' ・ ')
  const count = Math.max(1, Math.ceil(rows.length / PAGE))
  const pages = []

  for (let p = 0; p < count; p++) {
    const isLast = p === count - 1
    const title = p === 0 ? 'エージェント' : `エージェント つづき ${p + 1}/${count}`
    const shown = rows.slice(p * PAGE, (p + 1) * PAGE)
    /** lite は、効果を省いて1コマの絵にするエージェントの id。 */
    const draw = lite => {
      const ctx = makeCtx()
      let body = ''
      let fx = ''
      let back = ''
      let y = TOP

      if (rows.length === 0) {
        body += text(W / 2 - 4, TOP + 22, 'まだ誰も動いていない', { size: 11.5, fill: C.dim, anchor: 'middle' })
        y += 34
      } else if (p === 0) {
        body += rootRow(y)
        y += ROOT_ROW
      }
      shown.forEach(({ agent, depth, parent }, i) => {
        const row = agentRow(ctx, W, y, agent, at, i > 0, depth, parent, trunks[p * PAGE + i], lite.has(agent.id))

        body += row.body
        fx += row.fx
        back += row.back
        y += AGENT_ROW
      })
      if (isLast && more > 0) {
        body += text(W / 2 - 4, y + 12, `ほか ${more} 体`, { size: 10.5, fill: C.dim, anchor: 'middle' })
        y += 20
      }
      if (isLast && agents.length > 0) {
        const legend = typeLegend(W, y, agents)

        body += legend.body
        y += legend.height
      }

      const H = y + 6 + 13

      return { source: koma(ctx, W, H, title, summary, body, fx, back), height: H, alt: `${title}: ${summary}` }
    }
    // 大勢が同時に動いて絵が上限を超えるときは、見せ場から遠い行から順に、効果を省いた1コマの絵にする。
    // いま起きたばかりの出来事ほど、最後まで残る。絵が出ないよりよい。
    const lite = new Set()
    let page = draw(lite)

    if (page.source.length > MAX_SOURCE) {
      const stale = shown.map(row => row.agent).sort((a, b) => sinceEvent(b, at) - sinceEvent(a, at))

      for (const agent of stale) {
        lite.add(agent.id)
        page = draw(lite)
        if (page.source.length <= MAX_SOURCE) {
          break
        }
      }
    }
    pages.push(page)
  }

  return { pages, total: agents.length, canFold: agents.length > MAX_AGENTS }
}

/** たたんだときの1枚。 */
export const agentsKoma = (W, agents, at) => agentsPages(W, agents, at).pages[0]

const FILE_ROW = 24
const MAX_FILES = 30

const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/** 触ったファイルを、親フォルダつきの木の行に並べる。子が1つだけのフォルダは a/b とつなぐ。 */
export const treeRows = (files, root) => {
  const base = String(root ?? '').replace(/\/+$/, '')
  const tree = { dirs: new Map(), files: [] }

  for (const file of files) {
    const isInside = base !== '' && file.path.startsWith(`${base}/`)
    const segs = (isInside ? file.path.slice(base.length + 1) : file.path).split('/').filter(Boolean)
    const dirs = isInside ? segs.slice(0, -1) : ['outside']
    const name = isInside ? (segs.at(-1) ?? file.path) : segs.slice(-2).join('/') || file.path
    let node = tree

    for (const dir of dirs) {
      if (!node.dirs.has(dir)) {
        node.dirs.set(dir, { dirs: new Map(), files: [] })
      }
      node = node.dirs.get(dir)
    }
    node.files.push({ name, file })
  }

  const rows = []
  const walk = (node, depth) => {
    for (const [name, child] of [...node.dirs].sort((a, b) => byName(a[0], b[0]))) {
      let label = name
      let cur = child

      while (cur.files.length === 0 && cur.dirs.size === 1) {
        const [[next, deeper]] = [...cur.dirs]

        label += `/${next}`
        cur = deeper
      }
      rows.push({ kind: 'dir', depth, name: label })
      walk(cur, depth + 1)
    }
    for (const entry of [...node.files].sort((a, b) => byName(a.name, b.name))) {
      rows.push({ kind: 'file', depth, name: entry.name, file: entry.file })
    }
  }

  walk(tree, 0)

  return rows
}

const fileRow = (ctx, W, y, row, at, hasWord) => {
  const cy = y + FILE_ROW / 2
  const depth = Math.min(row.depth, 6)
  const x = 20 + depth * 14
  const right = W - 24
  let body = ''
  let fx = ''

  for (let d = 0; d < depth; d++) {
    const gx = 26 + d * 14

    body += `<line x1="${gx}" y1="${y}" x2="${gx}" y2="${y + FILE_ROW}" stroke="${C.track}" stroke-width="1.2"/>`
  }
  if (row.kind === 'dir') {
    body += folderMark(x, cy - 5) + text(x + 18, cy + 4.2, fit(`${row.name}/`, 12, right - x - 18), { size: 12, weight: 700 })

    return { body, fx }
  }

  const file = row.file
  const t = (at - file.at) / 1000
  const isWrite = file.last === 'write'
  const subs = subsOf(file.by)
  const who = subs.slice(-3)
  let xr = right

  for (let i = who.length - 1; i >= 0; i--) {
    body += numBadge(xr - 7.5, cy, who[i], 7.5)
    xr -= 17
  }
  if (subs.length > who.length) {
    body += text(xr, cy + 4, '…', { size: 11, fill: C.dim, anchor: 'end' })
    xr -= 12
  }
  xr -= 3
  if (file.removed > 0) {
    const label = `−${file.removed}`

    body += text(xr, cy + 4, label, { size: 11, weight: 700, fill: C.bad, anchor: 'end', tabular: true })
    xr -= textWidth(label, 11) + 6
  }
  if (file.added > 0) {
    const label = `+${file.added}`

    body += text(xr, cy + 4, label, { size: 11, weight: 700, fill: C.good, anchor: 'end', tabular: true })
    xr -= textWidth(label, 11) + 6
  }
  if (file.edits > 1) {
    const label = `×${file.edits}`

    body += text(xr, cy + 4, label, { size: 10, fill: C.dim, anchor: 'end', tabular: true })
    xr -= textWidth(label, 10) + 6
  }

  const name = fit(row.name, 12, xr - (x + 18) - 6)
  let main =
    fileMark(x + 6, cy, file.state) +
    text(x + 18, cy + 4.2, name, {
      size: 12,
      weight: file.state === 'read' ? 400 : 600,
      fill: file.isBusy ? C.line : file.state === 'read' ? C.dim : C.ink,
    })

  if (file.isBusy) {
    main += wob(x + 6, cy, at)
  } else if (isWrite && t >= 0 && t < 0.6) {
    main = place(x, cy, anim('mm-skid', 0.5, t, 'ease-out'), `<g transform="translate(${f(-x)},${f(-cy)})">${main}</g>`)
  }
  body += main

  if (!file.isBusy && isWrite && t >= 0 && t < 1.3) {
    // 流線と描き文字は、名前と数字の間の空きに置く。空きが狭いときは縮め、もっと狭ければ出さない。数字に重ねない。
    const from = x + 22 + textWidth(name, 12)
    const gap = Math.max(0, xr - from)

    fx +=
      puff(ctx, x - 2, cy + 7, t, { seed: `${file.path}a`, size: 3.6, dx: -9, dy: -5, dur: 0.7, lobes: 3 }) +
      puff(ctx, x + 5, cy + 9, t, { seed: `${file.path}b`, size: 3, dx: -3, dy: 4, dur: 0.6, lobes: 3 }) +
      (gap >= 16 ? lines(from + 2, cy, t, { seed: `${file.path}l`, len: Math.min(34, gap - 4) }) : '') +
      ticks(x + 6, cy, t, { dir: -1.1 })
    if (hasWord && gap >= 44) {
      fx += sfx(ctx, 'zuza', from + gap / 2, cy - 1, t, { size: Math.min(70, gap - 6), rot: -7, style: 'dots', dur: 1.1 })
    }
  }
  if (!isWrite && t >= 0 && t < 0.7) {
    fx += kira(x + 6, cy, t, { r: 8 })
  }

  return { body, fx }
}

/** コマ2: 触ったファイルの木。多いときは、最近触った順に MAX_FILES 件までを載せる。 */
export const filesKoma = (W, files, root, at) => {
  const ctx = makeCtx()
  const shown = [...files].sort((a, b) => b.at - a.at).slice(0, MAX_FILES)
  const more = files.length - shown.length
  const rows = treeRows(shown, root)
  const count = state => files.filter(file => file.state === state).length
  const added = files.reduce((sum, file) => sum + file.added, 0)
  const removed = files.reduce((sum, file) => sum + file.removed, 0)
  const summary =
    `編集 ${count('edit')} ・ 新規 ${count('new')} ・ 読 ${count('read')}` + (added + removed > 0 ? ` ・ +${added} −${removed}` : '')
  // 描き文字は、書き込んだばかりの新しい2件までにする。並んで鳴ると読めないため。
  const loud = new Set(
    shown
      .filter(file => file.last === 'write' && !file.isBusy && at - file.at < 1300)
      .slice(0, 2)
      .map(file => file.path),
  )
  let body = ''
  let fx = ''
  let y = TOP

  if (rows.length === 0) {
    body += text(W / 2 - 4, TOP + 22, 'まだ何も触っていない', { size: 11.5, fill: C.dim, anchor: 'middle' })
    y += 34
  }
  for (const row of rows) {
    const drawn = fileRow(ctx, W, y, row, at, row.kind === 'file' && loud.has(row.file.path))

    body += drawn.body
    fx += drawn.fx
    y += FILE_ROW
  }
  if (more > 0) {
    body += text(W / 2 - 4, y + 13, `ほか ${more} 件`, { size: 10.5, fill: C.dim, anchor: 'middle' })
    y += 20
  }
  if (rows.length > 0) {
    const ly = y + 14

    body +=
      `<line x1="18" y1="${y + 3}" x2="${W - 24}" y2="${y + 3}" stroke="${C.track}" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="0.1 5"/>` +
      fileMark(24, ly, 'read') +
      text(33, ly + 3.5, '読んだ', { size: 10, fill: C.dim }) +
      fileMark(76, ly, 'edit') +
      text(86, ly + 3.5, '編集', { size: 10, fill: C.dim }) +
      fileMark(120, ly, 'new') +
      text(131, ly + 3.5, '新規', { size: 10, fill: C.dim })
    y += 24
  }

  const H = y + 6 + 13

  return {
    source: koma(ctx, W, H, 'ファイル', summary, body, fx),
    height: H,
    alt: `ファイル: ${summary}`,
  }
}

/** 小さく畳まれたときの一目用。数だけを出す。 */
export const glance = (W, agents, files) => {
  const running = agents.filter(a => a.status === 'running').length
  const written = files.filter(file => file.state !== 'read').length
  const H = 46
  const label = `実行中 ${running} ・ 書いた ${written}`

  return {
    source:
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><style>${CSS}</style>` +
      `<rect x="7" y="8" width="${W - 10}" height="${H - 11}" rx="12" fill="${C.soft}"/>` +
      `<rect x="2.5" y="2.5" width="${W - 10}" height="${H - 11}" rx="12" fill="${C.card}" stroke="${C.ink}" stroke-width="3"/>` +
      fileMark(20, 20, running > 0 ? 'new' : 'read') +
      text(32, 24.5, fit(label, 12, W - 48), { size: 12, weight: 700 }) +
      '</svg>',
    height: H,
    alt: label,
  }
}

/** 絵を描けない画面（ターミナル）用の、文字だけの行。 */
export const plainLines = (agents, files, root, at, isOpen = false) => {
  const out = []

  out.push(`エージェント ${agents.length}`)
  const rows = agentTree(agents).slice(0, isOpen ? MAX_OPEN : MAX_AGENTS)
  const trunks = trunksOf(rows)

  if (rows.length > 0) {
    out.push('  ● メイン')
  }
  rows.forEach(({ agent: a, depth }, i) => {
    const state = a.status === 'running' ? `▸ ${a.doing || '考え中'}` : a.status === 'done' ? '完了' : '中断'
    const stem = trunks[i].map((goesOn, k) => (k < depth ? (goesOn ? '│ ' : '  ') : goesOn ? '├ ' : '└ ')).join('')

    out.push(`  ${stem}${a.n}. ${a.description || a.type}  ${fmtTime((a.endedAt ?? at) - a.startedAt)}  ${a.tools}手  ${state}`)
  })
  if (agents.length > rows.length) {
    out.push(`  ほか ${agents.length - rows.length} 体`)
  }
  out.push(`ファイル ${files.length}`)
  for (const row of treeRows([...files].sort((a, b) => b.at - a.at).slice(0, MAX_FILES), root)) {
    const pad = '  '.repeat(row.depth + 1)

    if (row.kind === 'dir') {
      out.push(`${pad}${row.name}/`)
      continue
    }

    const file = row.file
    const mark = file.state === 'read' ? '○' : file.state === 'edit' ? '◆' : '★'
    const delta = file.added + file.removed > 0 ? `  +${file.added} −${file.removed}` : ''

    const subs = subsOf(file.by)
    const by = subs.length > 0 ? `  [${subs.join(' ')}]` : ''

    out.push(`${pad}${mark} ${row.name}${delta}${by}`)
  }

  return out
}
