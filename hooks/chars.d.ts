export type Cast = 'hero' | 'blade' | 'scout' | 'tactician' | 'brawn' | 'sage' | 'mage' | 'lancer' | 'archer' | 'guard'
export type Pose = 'idleA' | 'idleB' | 'windup' | 'strike' | 'cheer' | 'down' | 'jump' | 'power'
export type Weapon = 'fist' | 'katana' | 'kunai' | 'fan' | 'hammer' | 'book' | 'staff' | 'spear' | 'bow' | 'sword'

/** 1体の見た目。種類で職が決まり、番号で残りが決まる。 */
export type Look = {
  cast: Cast
  seed: string
  temper: 'hot' | 'cool' | 'gentle'
  build: 'std' | 'bulky' | 'slim' | 'small'
  hair: string
  hairColor: string
  jaw: 'sharp' | 'round' | 'square'
  skin: number
  eyes: string
  mouth: string
  iris: string
  gear: string[]
  wear: string
  legs: string
  cloth: string
  pants: string
  accent: string
  inner: string
  belt: string
  capeColor: string
  shoe: string
  hasBlush: boolean
  wraps: boolean
  glove?: string
}

export declare const STAGE: { w: number; h: number; ox: number; floor: number }
export declare const CAST: Record<Cast, string>

export declare function castOf(type: string): Cast
export declare function lookOf(type: string, n?: number): Look
export declare function figure(look: Look, pose: Pose, id: string, sway?: number): string
export declare function headDefs(look: Look, id: string): string
export declare function bust(look: Look, id: string, pose?: Pose | 'glare'): string
export declare function hitPoint(cast: Cast): [number, number]
export declare function gripOf(look: Look, pose?: Pose): { hand: [number, number]; tip: [number, number]; deg: number }
export declare function weaponOf(cast: Cast): Weapon
export declare function emblem(cast: Cast): string
