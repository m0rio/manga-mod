// manga-mod: サブエージェントのキャラクター。ドット絵を文字の格子で持ち、SVG の path に直す。
//
// 6人とも、少年漫画によくある「型」（熱血、剣士、忍び、軍師、怪力、学者）から自分で描いた。
// 特定の作品の人物には似せていない。足すときも、髪型・衣装・傷・小道具で特定の人物と分かる絵にはしない。
//
// 演技の組み立て（構える、振りかぶる、当てる、戻る。当たった瞬間は止める）は
// pixelfx（https://github.com/patch-gg/pixelfx, MIT）の考え方にならった。コードと絵は写していない。
//
// 絵の作り方: 頭（人ごと）と体（ポーズごと、全員で共通）を別々に描いて重ね、
// 透明なマスのうち絵に接するマスを墨で埋めて、輪郭線にする。

const INK = '#1d1a4a'

/** 1体の絵の大きさ（マスの数）と、1マスの画素数。 */
export const SPRITE = { w: 24, h: 23, scale: 3 }

// 色の記号
// k 墨  e 目  w 白  s 肌  d 肌の影  h 髪  j 髪の影  x 差し色  y 差し色2
// a 服  c 服の影  l 袖  m 手  t 帯  b 下衣  f 履物  p q 小道具

const HEADS = {
  // 熱血: つんつんした短い髪、はちまき、歯を見せて笑う
  hero: [
    '..h.hh.hh.h.',
    '.hhhhhhhhhh.',
    'hhhhhhhhhhh.',
    'xxxxxxxxxxx.',
    'xjhhsssssss.',
    '.jhhssesses.',
    'x.jhssesses.',
    '..jsssssssd.',
    '...ssswwws..',
    '....sssss...',
  ],
  // 剣士: 高く結った長い髪、細い目、への字の口
  blade: [
    '.....hhhhh..',
    'hh.hhhhhhhh.',
    'hhxhhhhhhhh.',
    'hh.hhhhhhhh.',
    'hh.jhhhhssh.',
    'h..jhhsssss.',
    'h..jhseesee.',
    '...jsssssss.',
    '....ssssks..',
    '.....ssss...',
  ],
  // 斥候: 頭巾と口当て、なびく襟巻き
  scout: [
    '...hhhhhh...',
    '..hhhhhhhh..',
    '.hhhhhhhhhh.',
    '.hhhhhhhhhh.',
    '.hhjjjjjjjj.',
    '.hhjsssssss.',
    '.hhjswesswe.',
    '.hhxxxxxxxx.',
    'xxhxxxxxxxx.',
    'xxx.xxxxxx..',
  ],
  // 軍師: 分けた髪、眼鏡、小さな笑み
  tactician: [
    '............',
    '...hhhhhhh..',
    '..hhhhhhhhh.',
    '.hhhhhhhhhh.',
    '.hhhhjhhhss.',
    '.hhjxwexwes.',
    '.hhsswwswws.',
    '..hsssssssd.',
    '...sssskks..',
    '....sssss...',
  ],
  // 怪力: まげ、太い眉、丸い顔、赤いほお
  brawn: [
    '.....hhh....',
    '.....hhh....',
    '..hhhhhhhhh.',
    '.hhhhhhhhhhh',
    '.hhsssssssss',
    '.hsssjjsjjss',
    '.hssssessess',
    '.sssxxssssxx',
    '..sswwwwwss.',
    '...sssssss..',
  ],
  // 学者: 角帽と房、白い眉とひげ
  sage: [
    'xxxxxxxxxxxx',
    'y.xxxxxxxx..',
    'y.xxxxxxxx..',
    'y.hssssssss.',
    '..hssjjsjjs.',
    '..hsssesses.',
    '..hhsssdsss.',
    '..hhhhhhhhh.',
    '...hhhjhhh..',
    '...hhhhhhh..',
    '....hhhhh...',
    '.....hhh....',
  ],
}

const PALETTES = {
  hero: { s: '#ffd9b8', d: '#f0a987', h: '#d9482b', j: '#a52f1c', x: '#ffffff', a: '#2f6fe0', c: '#234fb0', t: '#ffcf3d', b: '#2b2b55', f: '#d9482b' },
  blade: { s: '#f6d2b0', h: '#2b3160', j: '#1d1a4a', x: '#e0325a', a: '#7f8fb5', c: '#5d6b8a', t: '#f1eef9', b: '#39405c', f: '#c9a070', p: '#39405c', q: '#eef3fb' },
  scout: { s: '#f0c8a4', h: '#5b47a8', j: '#3f3080', x: '#19b5a5', a: '#5b47a8', c: '#3f3080', t: '#19b5a5', b: '#3f3080', f: '#2a2050', p: '#2a2050', q: '#dfe6f0' },
  tactician: { s: '#fbe0c4', d: '#e9bfa0', h: '#2c5a52', j: '#1b3b36', x: '#1d1a4a', w: '#d6f0ff', a: '#f6f0dc', c: '#d8cfae', t: '#b0485a', b: '#f6f0dc', f: '#2c5a52', p: '#b0485a', q: '#ffffff', y: '#ff5fa8' },
  brawn: { s: '#f2b98a', d: '#d9966a', h: '#3a2a22', j: '#3a2a22', x: '#ff8fa0', a: '#e0452f', c: '#b43322', l: '#f2b98a', t: '#ffcf3d', b: '#f7f3e8', f: '#3a2a22', p: '#ffffff', q: '#1d1a4a' },
  sage: { s: '#f6d6b8', d: '#dba987', h: '#f6f6fc', j: '#c3c5dc', x: '#1f7f88', y: '#ffcf3d', a: '#1f7f88', c: '#17606a', t: '#ffcf3d', b: '#1f7f88', f: '#5a3d2b', p: '#b0485a', q: '#ffcf3d' },
}

// 小道具。line は手から dir の向きへ1マスずつ並べる。blob は手の位置に置く小さな絵。
const PROPS = {
  hero: undefined,
  blade: { kind: 'line', hand: 'front', tail: 'p', cells: 'yqqqqq' },
  scout: { kind: 'line', hand: 'front', tail: 'p', cells: 'qqq' },
  tactician: { kind: 'blob', hand: 'front', ax: 3, ay: 4, rows: ['.qqqqq.', 'qyqyqyq', '.qyqyq.', '..qpq..', '...p...'] },
  brawn: { kind: 'blob', hand: 'back', ax: 1, ay: 3, rows: ['.p.', 'ppp', 'qqq'] },
  sage: { kind: 'blob', hand: 'front', ax: 0, ay: 2, rows: ['pppp', 'pqqp', 'pppp', 'wwww'] },
}

// ポーズ。head は頭の左上、body は体（頭の後ろ）、over は頭の前に出る腕。
// hand は前の手、off は後ろの手、dir は線の小道具が伸びる向き。
const POSES = {
  // 構え
  idleA: {
    head: [3, 2],
    top: 12,
    body: [
      '......aaaaaa',
      '.....laaaaaa..m',
      '....llaaaaaall',
      '....m.aaaaaa',
      '......tttttt',
      '......bbbbbb',
      '.....bbb..bbb',
      '.....bb....bb',
      '....bbb....bbb',
      '....fff....ffff',
    ],
    hand: [14, 13],
    off: [4, 15],
    dir: [1, -1],
  },
  // 構えの沈み。ひざを曲げて1マス下がる
  idleB: {
    head: [3, 3],
    top: 13,
    body: [
      '......aaaaaa',
      '.....laaaaaa..m',
      '....llaaaaaall',
      '....m.aaaaaa',
      '......tttttt',
      '.....bbbbbbbb',
      '....bbb....bbb',
      '...bbbb....bbbb',
      '...ffff....fffff',
    ],
    hand: [14, 14],
    off: [4, 16],
    dir: [1, -1],
  },
  // 振りかぶる。体を引いて、前の腕を頭の上へ
  windup: {
    head: [2, 2],
    top: 12,
    body: [
      '.....aaaaaaa',
      '....laaaaaa',
      '...llaaaaaa',
      '...m.aaaaaa',
      '.....tttttt',
      '.....bbbbbb',
      '....bbb.bbbb',
      '....bb....bbb',
      '...bbb.....bbb',
      '...fff.....ffff',
    ],
    overTop: 6,
    over: ['..............m', '..............l', '..............l', '.............ll', '.............l', '............ll'],
    hand: [14, 6],
    off: [3, 15],
    dir: [-1, -1],
  },
  // 当てる。踏み込んで、前の腕をまっすぐ伸ばす
  strike: {
    head: [5, 3],
    top: 13,
    body: [
      '........aaaaaalllm',
      '......llaaaaaa',
      '....ml.aaaaaa',
      '.......tttttt',
      '......bbbbbbbb',
      '....bbbb....bbb',
      '...bbb.......bbb',
      '..bbb........bbb',
      '.fff.........ffff',
    ],
    hand: [17, 13],
    off: [4, 15],
    dir: [1, 0],
  },
  // 拳を突き上げる
  cheer: {
    head: [3, 2],
    top: 12,
    body: [
      '......aaaaaaa',
      '.....laaaaaa',
      '....llaaaaaa',
      '.....maaaaaa',
      '......tttttt',
      '......bbbbbb',
      '.....bbb..bbb',
      '.....bb....bb',
      '....bbb....bbb',
      '....fff....ffff',
    ],
    overTop: 5,
    over: ['...............m', '...............l', '...............l', '...............l', '..............ll', '..............l', '.............ll'],
    hand: [15, 5],
    off: [5, 15],
    dir: [0, -1],
  },
  // 倒れる。あおむけ。頭は左へ90度まわす
  down: {
    head: [1, 10],
    isLying: true,
    top: 16,
    body: ['...........llllm', '...........aaaaa', '...........aaaaat....ff', '...........aaaaatbbbbff', '...........aaaaatbbbbff', '...........aaaaatbbbbff'],
  },
  // 飛び込む。ひざを抱えて宙にいる
  jump: {
    head: [3, 1],
    top: 11,
    body: ['...m..aaaaaa..m', '....llaaaaaall', '......aaaaaa', '......tttttt', '.....bbbbbbbb', '....bbb..bbbb', '....bbf...bbf', '....ff....ff'],
    hand: [14, 11],
    off: [3, 11],
    dir: [1, -1],
  },
}

/** キャラクターの名前（型の名前）。 */
export const CAST = { hero: '熱血', blade: '剣士', scout: '斥候', tactician: '軍師', brawn: '怪力', sage: '学者' }

const hash = s => {
  let h = 2166136261

  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }

  return h >>> 0
}

/** エージェントの種類から、キャラクターを決める。同じ種類はいつも同じ顔になる。 */
export const castOf = type => {
  const name = String(type ?? '').toLowerCase()

  if (/explore|scout|search|grep|find/.test(name)) {
    return 'scout'
  }
  if (/plan|architect|design/.test(name)) {
    return 'tactician'
  }
  if (/guide|research|doc|fetch|web|learn/.test(name)) {
    return 'sage'
  }
  if (name === '' || name === 'general-purpose' || name === 'claude' || name === 'fork') {
    return 'hero'
  }

  return hash(name) % 2 === 0 ? 'blade' : 'brawn'
}

const stamp = (grid, rows, x, y) => {
  rows.forEach((row, j) => {
    ;[...row].forEach((ch, i) => {
      const gx = x + i
      const gy = y + j

      if (ch !== '.' && gx >= 0 && gx < SPRITE.w && gy >= 0 && gy < SPRITE.h) {
        grid[gy][gx] = ch
      }
    })
  })
}

/** 左へ90度まわす。頭のてっぺんが左、顔が上を向く。 */
const turnLeft = rows => {
  const w = Math.max(...rows.map(row => row.length))

  return Array.from({ length: w }, (_, y) => rows.map(row => row[w - 1 - y] ?? '.').join(''))
}

const drawProp = (grid, prop, pose) => {
  if (prop === undefined || pose.hand === undefined) {
    return
  }

  const [hx, hy] = prop.hand === 'back' ? pose.off : pose.hand

  if (prop.kind === 'blob') {
    stamp(grid, prop.rows, hx - prop.ax + (prop.hand === 'back' ? 0 : 1), hy - prop.ay)

    return
  }

  const [dx, dy] = pose.dir

  stamp(grid, [prop.tail], hx - dx, hy - dy)
  ;[...prop.cells].forEach((ch, i) => stamp(grid, [ch], hx + dx * (i + 1), hy + dy * (i + 1)))
}

/** 絵に接する透明なマスを墨で埋める。 */
const outline = grid =>
  grid.map((row, y) =>
    row.map((ch, x) => {
      if (ch !== '.') {
        return ch
      }

      const isEdge =
        (grid[y - 1]?.[x] ?? '.') !== '.' || (grid[y + 1]?.[x] ?? '.') !== '.' || (row[x - 1] ?? '.') !== '.' || (row[x + 1] ?? '.') !== '.'

      return isEdge ? 'k' : '.'
    }),
  )

const colorOf = (pal, ch) => {
  const direct = pal[ch]

  if (direct !== undefined) {
    return direct
  }
  if (ch === 'w') {
    return '#ffffff'
  }
  if (ch === 'm' || ch === 'd') {
    return pal.s
  }
  if (ch === 'l') {
    return pal.c
  }

  return INK
}

/** 格子を、色ごとの path にまとめる。横に続く同じ色は1本の帯にする。 */
const toPaths = (grid, pal) => {
  const byColor = new Map()

  grid.forEach((row, y) => {
    let x = 0

    while (x < row.length) {
      const ch = row[x]
      let n = 1

      while (x + n < row.length && row[x + n] === ch) {
        n += 1
      }
      if (ch !== '.') {
        const color = colorOf(pal, ch)

        byColor.set(color, `${byColor.get(color) ?? ''}M${x} ${y}h${n}v1h-${n}z`)
      }
      x += n
    }
  })

  return [...byColor].map(([color, d]) => `<path fill="${color}" d="${d}"/>`).join('')
}

/** 1体の1ポーズの格子。 */
export const gridOf = (cast, poseName) => {
  const pose = POSES[poseName] ?? POSES.idleA
  const head = HEADS[cast] ?? HEADS.hero
  const grid = Array.from({ length: SPRITE.h }, () => Array(SPRITE.w).fill('.'))

  stamp(grid, pose.body, 0, pose.top)
  if (pose.isLying) {
    const lying = turnLeft(head)

    stamp(grid, lying, pose.head[0], SPRITE.h - 1 - lying.length)
  } else {
    stamp(grid, head, pose.head[0], pose.head[1])
  }
  drawProp(grid, PROPS[cast], pose)
  if (pose.over !== undefined) {
    stamp(grid, pose.over, 0, pose.overTop)
  }

  return outline(grid)
}

const cache = new Map()

/** 1体の1ポーズの絵。1マスを1として描くので、置く側で scale(SPRITE.scale) を掛ける。 */
export const sprite = (cast, poseName) => {
  const key = `${cast}:${poseName}`
  const known = cache.get(key)

  if (known !== undefined) {
    return known
  }

  const drawn = toPaths(gridOf(cast, poseName), PALETTES[cast] ?? PALETTES.hero)

  cache.set(key, drawn)

  return drawn
}
