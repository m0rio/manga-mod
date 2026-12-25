import type { Cast } from './chars.js'

/** 職ごとの「気」の色。deep は輪郭と影、mid は面、lit は明るい面、hot は芯。 */
export declare const EL: Record<Cast, { deep: string; mid: string; lit: string; hot: string }>

/** 登場のしかた。slam は空から降る、blink は瞬いて現れる、summon は陣から立ち上がる。 */
export type Enter = 'slam' | 'blink' | 'summon'

/** 職ごとの技。name は必殺技の名前、word はそのときの描き文字、body は一撃のときの体の動き、shift は体が前へ出る量、trail は残像の数。 */
export declare const MOVES: Record<Cast, { name: string; word: 'don' | 'shu' | 'pon' | 'kachi'; enter: Enter; body: string; shift: number; trail: number }>

/** 登場のしかたごとの、姿が現れるまでの秒。 */
export declare const ENTER_AT: Record<Enter, number>

/** 効果の動き（CSS）。 */
export declare const FX_CSS: string

/** 効果の層。back は文字と体の後ろ、under は体のすぐ後ろ、front は体の前。quake は、舞台をゆらすか。どれも足もとの中心が原点。 */
export type Layers = { back: string; under: string; front: string; quake: boolean }

/** 武器を持つ手と、武器の先（chars.js の gripOf）。 */
export type Grip = { hand: [number, number]; tip: [number, number]; deg: number }

/** 一撃の効果。c は当たってからの秒（負なら、まだ振りかぶっている）。 */
export declare function strikeFx(
  cast: Cast,
  c: number,
  options: { seed: string; grip: Grip; power?: number; isHeavy?: boolean; flip?: number; reach?: number; W?: number },
): Layers
/** 必殺技の効果。いつもの一撃を大きく出して、行を横切る大技を重ねる。W は溜めの秒。 */
export declare function specialFx(cast: Cast, c: number, options: { seed: string; grip: Grip; flip?: number; reach?: number; W?: number }): Layers
/** 覚醒の瞬間。光の柱が立ち、床に輪が走り、石が浮く。 */
export declare function awakenFx(cast: Cast, c: number, options: { seed: string; level?: number; W?: number }): Layers
/** 闘気。背に立つ炎を、職の色で塗る。phase は、ゆらめきの位相（秒）。 */
export declare function auraFx(cast: Cast, seed: string, level: number, phase: number): string
/** 登場の効果。t は起動からの秒。 */
export declare function enterFx(cast: Cast, t: number, options: { seed: string }): Layers
/** 完了の効果。t は完了からの秒。 */
export declare function doneFx(cast: Cast, t: number, options: { seed: string }): Layers
/** 中断の効果。t は中断からの秒、fall は倒れるまでの秒。 */
export declare function failFx(cast: Cast, t: number, options: { seed: string; fall?: number }): Layers
/** 足もとから舞い上がる粒。ms は今の時刻。 */
export declare function ambientFx(cast: Cast, ms: number): string
