// PV の音。曲も効果音も、素材を使わずに波形から作る。使い方: node sound.mjs <出力.wav>
import { writeFileSync } from 'node:fs'
const SR = 48000, LEN = 33.6, N = Math.round(SR * LEN), TAU = Math.PI * 2
const bus = () => [new Float32Array(N), new Float32Array(N)]
const music = bus(), fx = bus()
let seed = 7
const noise = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1 }
/** t0 秒から dur 秒、f(経過秒) を足す。pan は −1〜1。 */
const put = (to, t0, dur, gain, f, pan = 0) => {
  const a = Math.round(t0 * SR), n = Math.round(dur * SR), l = gain * Math.sqrt((1 - pan) / 2) * 1.41, r = gain * Math.sqrt((1 + pan) / 2) * 1.41
  for (let i = 0; i < n; i++) { const j = a + i; if (j < 0) continue; if (j >= N) break; const v = f(i / SR) * Math.min(1, (n - i) / 200); to[0][j] += v * l; to[1][j] += v * r }
}
const lowpass = hz => { let y = 0; return (x, h = hz) => (y += (1 - Math.exp(-TAU * h / SR)) * (x - y)) }
const saw = p => 2 * (p - Math.floor(p + 0.5)), midi = m => 440 * 2 ** ((m - 69) / 12)

// 楽器
const kick = (t, g = 0.75) => put(music, t, 0.26, g, x => Math.sin(TAU * (48 * x + 5.2 * (1 - Math.exp(-x * 32)))) * Math.exp(-x * 13))
const snare = (t, g = 0.34) => { const lp = lowpass(1400); put(music, t, 0.2, g, x => { const n = noise(); return (n - lp(n)) * Math.exp(-x * 22) + 0.7 * Math.sin(TAU * 190 * x) * Math.exp(-x * 28) }) }
const hat = (t, g = 0.09) => { const lp = lowpass(7500); put(music, t, 0.05, g, x => { const n = noise(); return (n - lp(n)) * Math.exp(-x * 80) }, 0.25) }
const bass = (t, m, d, g = 0.3) => { const lp = lowpass(500), h = midi(m); put(music, t, d, g, x => lp(saw(h * x) + 0.5 * saw(h * 1.005 * x), 260 + 900 * Math.exp(-x * 14)) * Math.min(1, x * 300) * Math.exp(-x * 3)) }
const pluck = (t, m, g = 0.09, pan = 0) => { const lp = lowpass(3000), h = midi(m); for (const [dt, k] of [[0, 1], [0.3, 0.35], [0.6, 0.14]]) put(music, t + dt, 0.3, g * k, x => lp(Math.sign(Math.sin(TAU * h * x)) * 0.6 + saw(h * 1.004 * x), 900 + 4200 * Math.exp(-x * 16)) * Math.min(1, x * 400) * Math.exp(-x * 11), dt ? -pan : pan) }
const pad = (t, notes, d, g = 0.05) => notes.forEach((m, i) => { const lp = lowpass(1500), h = midi(m); put(music, t, d, g, x => lp(saw(h * x) + saw(h * 1.007 * x)) * Math.min(1, x * 25) * Math.min(1, (d - x) * 12), i % 2 ? 0.5 : -0.5) })

// 効果音
const boom = (t, g = 0.9) => { const lp = lowpass(900); put(fx, t, 1.1, g, x => Math.sin(TAU * (36 * x + 7 * (1 - Math.exp(-x * 16)))) * Math.exp(-x * 4.2) + 0.9 * lp(noise(), 300 + 5000 * Math.exp(-x * 18)) * Math.exp(-x * 7)) }
const whoosh = (t, d = 0.28, g = 0.3, pan = 0) => { const a = lowpass(), b = lowpass(); put(fx, t, d, g, x => { const u = x / d, n = noise(), h = 500 + 4500 * Math.sin(Math.PI * u); return (a(n, h) - b(n, h * 0.4)) * Math.sin(Math.PI * u) ** 1.5 * 1.6 }, pan) }
const slash = (t, g = 0.3) => { whoosh(t - 0.05, 0.16, g * 1.2, 0.3); put(fx, t, 0.35, g * 0.35, x => (Math.sin(TAU * 2630 * x) + Math.sin(TAU * 3970 * x) * 0.6) * Math.exp(-x * 17), 0.3) }
const punch = (t, g = 0.4) => { const lp = lowpass(2200); put(fx, t, 0.2, g, x => Math.sin(TAU * (70 * x + 3 * (1 - Math.exp(-x * 40)))) * Math.exp(-x * 18) + lp(noise()) * Math.exp(-x * 40)) }
const riser = (t, d, g = 0.22) => { const a = lowpass(), b = lowpass(); put(fx, t, d, g, x => { const u = x / d, n = noise(), h = 300 + 6000 * u * u; return ((a(n, h) - b(n, h * 0.5)) * 1.5 + 0.35 * saw(110 * x + 165 * x * u)) * u * u }) }
const tick = (t, g = 0.13) => { const lp = lowpass(2500 + 900 * noise()); put(fx, t, 0.03, g, x => lp(noise()) * Math.exp(-x * 190), 0.1) }
const chime = (t, notes, g = 0.12) => notes.forEach((m, i) => put(fx, t + i * 0.065, 0.7, g, x => (Math.sin(TAU * midi(m) * x) + 0.3 * Math.sin(TAU * midi(m) * 2.76 * x) * Math.exp(-x * 9)) * Math.exp(-x * 7), i % 2 ? 0.35 : -0.35))

// 物語の秒 → 画面の秒（pv.js の warp の逆）
const unwarp = s => { let T = 3.5, from = 0; for (const [to, v] of [[13.42, 1], [13.78, 0.45], [15.88, 1], [16.2, 0.5], [99, 1]]) { if (s <= to) return T + (s - from) / v; T += (to - from) / v; from = to } }
const at = unwarp

// ───── 曲: 150 BPM。25.86 秒（10 職の必殺技の頭）を小節の頭に合わせる ─────
const B = 0.4, M0 = 25.86 - 14 * 4 * B, chords = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [57, 60, 64]]
const hush = [at(12.9) - 0.05, at(13.46)], hush2 = [at(15.55), at(15.9)] // 溜めの間は曲を止める
const quiet = t => hush.concat(hush2).length && ((t >= hush[0] && t < hush[1]) || (t >= hush2[0] && t < hush2[1]))
for (let bar = 0; bar < 17; bar++) {
  const t = M0 + bar * 4 * B, ch = chords[bar % 4], full = bar >= 2, hot = bar >= 14
  if (!quiet(t)) pad(t, ch, 4 * B, full ? 0.045 : 0.035)
  for (let i = 0; i < 16; i++) {
    const u = t + i * B / 4
    if (quiet(u)) continue
    if (i % 4 === 0 && (full || i === 0)) kick(u, full ? 0.7 : 0.45)
    if (full && (i === 4 || i === 12)) snare(u)
    if (hot && i === 14) snare(u, 0.2)
    if (i % 2 === 0 && bar >= 1) hat(u, i % 4 === 2 ? 0.12 : 0.07)
    if (i % 2 === 0) bass(u, ch[0] - 24 + (i === 14 ? 12 : 0), B / 2, full ? 0.32 : 0.2)
    if (full ? i % 2 === 0 || hot : i % 4 === 0) pluck(u, ch[[0, 2, 1, 2, 0, 1, 2, 1][(i >> (hot ? 0 : 1)) % 8]] + (i % 8 >= 6 ? 24 : 12), hot ? 0.075 : 0.085, i % 4 ? 0.4 : -0.4)
  }
}
// 締め
kick(30.66, 0.8); pad(30.66, [45, 57, 60, 64, 69], 2.7, 0.06); bass(30.66, 33, 1.6, 0.4)

// ───── 効果音 ─────
riser(0, 0.42, 0.25); boom(0.44); whoosh(0.46, 0.7, 0.35, 0.5)           // つかみの必殺技
boom(1.57, 0.55); boom(2.12, 0.9); whoosh(3.3, 0.35, 0.35)               // 題字
for (let i = 0; i < 24; i++) tick(at(0.35 + i * 1.55 / 24 + noise() * 0.012))
chime(at(2.2), [76, 83], 0.1); whoosh(at(3.05), 0.35, 0.25, 0.6)         // 送信、パネル
boom(at(3.64), 0.42); slash(at(4.02), 0.2); slash(at(4.52), 0.2); boom(at(5.14), 0.42)  // 登場
slash(at(6.24)); punch(at(6.84), 0.45); slash(at(7.44)); punch(at(8.04), 0.6)            // 技
slash(at(9.34), 0.18); whoosh(at(9.8), 0.3, 0.2, 0.5); punch(at(10.3), 0.35); slash(at(10.64), 0.18)
for (let i = 0; i < 7; i++) punch(at(11.44 + i * 0.17), 0.16 + i * 0.03)  // 連打
riser(at(12.9), at(13.46) - at(12.9), 0.32); boom(at(13.46), 1); whoosh(at(13.48), 0.9, 0.4, 0.5)
riser(at(15.5), at(15.9) - at(15.5), 0.3); boom(at(15.9), 0.95); put(fx, at(15.9), 1.6, 0.16, x => (saw(55 * x) + saw(82.5 * x)) * (0.6 + 0.4 * Math.sin(TAU * 11 * x)) * Math.exp(-x * 1.8))
;[17.5, 17.9, 18.3, 18.7].forEach((s, i) => chime(at(s), [69 + i * 2, 76 + i * 2, 81 + i * 2], 0.1))
chime(at(19.1), [72, 76, 81], 0.07)
for (let i = 0; i < 4; i++) { const t = 25.86 + i * 1.2; whoosh(t - 0.06, 0.22, 0.35, i % 2 ? 0.5 : -0.5); riser(t + 0.1, 0.36, 0.2); boom(t + 0.46, 0.8); slash(t + 0.48, 0.25) }
boom(30.66, 0.85); [30.96, 31.26, 31.56].forEach((t, i) => chime(t, [[76], [81], [81, 88]][i], 0.11))

// ───── まとめる: 大きな効果音のときは曲を下げ、最後にやわらかく頭を抑える ─────
const outBuf = Buffer.alloc(44 + N * 4)
let env = 0, peak = 0, sum = 0
const mixed = [new Float32Array(N), new Float32Array(N)]
for (let i = 0; i < N; i++) {
  const loud = Math.max(Math.abs(fx[0][i]), Math.abs(fx[1][i]))
  env = Math.max(loud, env * 0.99988)
  const duck = 1 - 0.6 * Math.min(1, env * 1.3), fade = Math.min(1, i / 200, (N - i) / (SR * 0.5))
  for (const c of [0, 1]) { const v = Math.tanh((music[c][i] * duck + fx[c][i]) * 1.25) * 0.89 * fade; mixed[c][i] = v; peak = Math.max(peak, Math.abs(v)); sum += v * v }
}
outBuf.write('RIFF', 0); outBuf.writeUInt32LE(36 + N * 4, 4); outBuf.write('WAVEfmt ', 8); outBuf.writeUInt32LE(16, 16); outBuf.writeUInt16LE(1, 20); outBuf.writeUInt16LE(2, 22)
outBuf.writeUInt32LE(SR, 24); outBuf.writeUInt32LE(SR * 4, 28); outBuf.writeUInt16LE(4, 32); outBuf.writeUInt16LE(16, 34); outBuf.write('data', 36); outBuf.writeUInt32LE(N * 4, 40)
for (let i = 0; i < N; i++) for (const c of [0, 1]) outBuf.writeInt16LE(Math.round(mixed[c][i] * 32767), 44 + i * 4 + c * 2)
writeFileSync(process.argv[2], outBuf)
console.log(`最大 ${(20 * Math.log10(peak)).toFixed(1)} dB、平均 ${(10 * Math.log10(sum / N / 2)).toFixed(1)} dB、NaN ${mixed[0].some(Number.isNaN)}`)
let row = ''
for (let k = 0; k < LEN / 0.4 - 1; k++) { let e = 0; for (let i = 0; i < 19200; i++) e += mixed[0][k * 19200 + i] ** 2; row += `${(k * 0.4).toFixed(1)}:${(10 * Math.log10(e / 19200 + 1e-9)).toFixed(0)} ` }
console.log(row)
