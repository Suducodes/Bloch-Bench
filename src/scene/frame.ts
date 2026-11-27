// The one place where physics (z-up) meets three.js (y-up).
// physics (x, y, z) → three (y, z, x): +x points toward the default camera-left, +y right, +z up,
// which reproduces the textbook figure.
import * as THREE from 'three';
import type { Vec3 } from '../physics/qubit';

/** World units are 10 cm: the globe is 20 cm across, like a desk globe. */
export const R = 1;
export const CENTER = new THREE.Vector3(0, 1.52, 0);

export function toThree(v: Vec3, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(v[1], v[2], v[0]);
}
export function toWorld(v: Vec3, k = 1, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(v[1] * k, v[2] * k, v[0] * k).add(CENTER);
}
export function toPhys(v: THREE.Vector3): Vec3 {
  return [v.z, v.x, v.y];
}
