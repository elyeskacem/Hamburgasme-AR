import type * as THREE from 'three'

export interface Aim {
  /** Point on the table under the middle of the screen, in engine units, or null if there is none. */
  point: THREE.Vector3 | null
}

/** What the page needs from an AR engine, whichever one the phone can run. */
export interface ARSession {
  /** True when the phone's own AR measures the room, false when the scale has to be set by hand. */
  readonly measured: boolean
  readonly camera: THREE.PerspectiveCamera
  /** Holds everything on the table, in metres. Its scale turns metres into the engine's units. */
  readonly world: THREE.Group
  /** False until the engine knows where the table is. */
  ready: boolean
  aim(): Aim
  /** The camera picture with the posters in it, or null if the browser won't share the camera picture. */
  capture(): Promise<Blob | null>
  stop(): Promise<void>
}

export interface SessionEvents {
  onFrame(): void
  /** The camera stopped for a moment. The engine may come back with another scale. */
  onInterrupted(): void
  /** The session ended by itself, for instance with the phone's back button. */
  onEnd(): void
}

export class ARError extends Error {
  constructor(message: string, readonly kind: 'camera' | 'motion' | 'unsupported' | 'load' | 'other' = 'other') {
    super(message)
  }
}
