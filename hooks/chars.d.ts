export type Cast = 'hero' | 'blade' | 'scout' | 'tactician' | 'brawn' | 'sage'
export type Pose = 'idleA' | 'idleB' | 'windup' | 'strike' | 'cheer' | 'down' | 'jump'

export declare const SPRITE: { w: number; h: number; scale: number }
export declare const CAST: Record<Cast, string>

export declare function castOf(type: string): Cast
export declare function gridOf(cast: Cast, pose: Pose): string[][]
export declare function sprite(cast: Cast, pose: Pose): string
