import type { Light } from './stage';

export const LIGHTS = {
  day: { sky: ['#3fa3e6', '#bfe6f7', '#fff1d8'], sun: '#fff2d2', sunPower: 3.5, sunFrom: [-0.65, 1, 0.75], up: '#cfe8ff', down: '#d9956a', fill: 1.55, fog: '#f0d7bf', fogNear: 26, fogFar: 120, rim: '#ffe9bd', exposure: 1.04, saturation: 1.16, contrast: 1.04, lift: [0, 0.004, 0.02], gain: [1, 1, 1], bloom: 0.45 },
  sunset: { sky: ['#3d86cf', '#f7a58c', '#ffdfb0'], sun: '#ffdcab', sunPower: 3.7, sunFrom: [-0.9, 0.72, 0.65], up: '#c9d2ff', down: '#b56a62', fill: 1.75, fog: '#f7ae8d', fogNear: 24, fogFar: 125, rim: '#ffcf8a', exposure: 1.06, saturation: 1.14, contrast: 0.99, lift: [0.01, 0.005, 0.04], gain: [0.99, 1, 1.05], bloom: 0.6 },
  dusk: { sky: ['#28336f', '#a5527f', '#ff9469'], sun: '#ff9c78', sunPower: 2.4, sunFrom: [-1, 0.4, 0.2], up: '#8f86d8', down: '#5a3357', fill: 1.35, fog: '#8d4f7c', fogNear: 16, fogFar: 85, rim: '#ff9a74', exposure: 1.02, saturation: 1.12, contrast: 1.05, lift: [0.015, 0, 0.05], gain: [1, 0.98, 1.05], bloom: 0.95 },
  night: { sky: ['#0b1238', '#223a78', '#47639e'], sun: '#9fc0ff', sunPower: 1.75, sunFrom: [0.6, 1, 0.35], up: '#6f83c4', down: '#3a2c58', fill: 1.6, fog: '#253a72', fogNear: 14, fogFar: 80, rim: '#a9ccff', exposure: 1.08, saturation: 1.12, contrast: 1.04, lift: [0.004, 0.008, 0.05], gain: [1.02, 1, 1.03], bloom: 1.1 },
  studio: { sky: ['#ffffff', '#f4efe6', '#e8e0d2'], sun: '#fff6e6', sunPower: 2.7, sunFrom: [-0.6, 1.1, 0.8], up: '#ffffff', down: '#d8cbb8', fill: 1.9, fog: '#f3ede2', fogNear: 30, fogFar: 90, rim: '#ffffff', exposure: 1.02, saturation: 1.12, contrast: 1.03, lift: [0, 0, 0.01], gain: [1, 1, 1], bloom: 0.25 },
} satisfies Record<string, Light>;
export type LightName = keyof typeof LIGHTS;
