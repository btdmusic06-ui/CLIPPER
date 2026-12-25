// CLIPEX start animation: a dot of light drops onto the i and sweeps its beam across the name.
// One unit is one pixel of the 720 px wide logo film; (0, 0) is the centre of the name.
// Times are in seconds from the start of the film.
const letters = [
  'M-125.1 -1.0L-125.3 -10.8L-126.8 -20.2L-129.3 -28.9L-131.6 -34.3L-134.4 -39.2L-136.0 -41.6L-139.6 -45.9L-143.5 -49.7L-145.7 -51.4L-150.3 -54.3L-155.2 -56.6L-157.7 -57.5L-163.0 -58.7L-168.4 -59.2L-173.8 -58.9L-179.1 -57.9L-181.7 -57.2L-186.8 -55.1L-191.6 -52.4L-193.9 -50.9L-198.2 -47.3L-202.2 -43.2L-204.1 -40.9L-207.5 -36.1L-211.9 -28.0L-214.4 -22.0L-217.3 -12.2L-218.7 -5.2L-219.6 2.3L-220.2 10.2L-220.2 17.4L-219.4 27.3L-218.4 33.6L-216.2 42.4L-214.2 47.9L-210.6 55.4L-206.2 62.2L-202.9 66.2L-199.2 69.8L-195.3 73.0L-191.1 75.7L-184.4 78.8L-179.7 80.2L-172.6 81.4L-167.8 81.5L-160.6 80.7L-156.0 79.6L-149.3 76.9L-145.1 74.5L-139.2 70.1L-134.0 64.8L-130.9 60.8L-128.1 56.5L-124.8 49.7L-154.9 36.6L-157.1 41.1L-160.1 44.8L-163.3 47.1L-165.1 48.0L-167.0 48.5L-168.8 48.7L-170.6 48.6L-172.4 48.2L-174.2 47.5L-177.4 45.3L-179.4 43.3L-180.7 41.5L-182.6 38.3L-183.8 35.6L-185.3 31.0L-186.2 27.3L-187.3 18.7L-187.4 13.8L-187.2 8.3L-186.7 2.7L-185.9 -2.3L-184.8 -6.8L-183.5 -10.8L-182.1 -14.2L-179.8 -18.5L-178.3 -20.7L-176.0 -23.2L-174.5 -24.4L-172.6 -25.5L-170.9 -26.2L-169.1 -26.4L-167.4 -26.1L-166.1 -25.6L-164.7 -24.6L-163.1 -23.0L-161.0 -19.7L-159.2 -14.7L-158.5 -11.5L-158.0 -7.9L-157.8 -1.3Z',
  'M-114.1 -69.1L-117.9 -48.5L-120.1 -33.1L-121.6 -17.6L-122.2 -5.2L-122.1 7.0L-121.3 18.8L-119.6 30.2L-117.6 38.4L-114.8 46.3L-111.2 53.8L-108.3 58.5L-106.6 60.8L-102.8 65.0L-100.7 67.0L-96.2 70.6L-93.7 72.1L-88.3 74.8L-85.5 75.8L-79.7 77.4L-76.6 77.9L-70.8 78.4L-69.4 47.2L-72.4 47.0L-74.6 46.6L-77.9 45.2L-80.7 43.0L-83.5 39.6L-86.0 34.5L-88.2 27.9L-89.4 22.0L-90.6 13.2L-91.0 5.9L-91.1 -1.8L-90.8 -9.9L-90.1 -20.9L-89.2 -29.4L-87.6 -40.7L-85.7 -51.9L-83.6 -62.7Z',
  'M-61.1 -19.7L-61.4 -2.1L-61.1 12.8L-60.1 27.7L-58.5 44.0L-29.2 40.6L-30.7 25.3L-31.6 10.6L-31.9 -4.2L-31.6 -18.7Z',
  'M5.5 54.5L12.3 56.0L17.8 56.4L23.2 56.1L28.6 55.2L33.9 53.4L39.0 51.0L43.8 47.7L48.1 43.7L51.9 38.9L55.0 33.4L57.2 27.3L58.2 22.9L59.0 16.0L59.0 11.1L58.1 4.0L57.0 -0.5L55.4 -4.7L53.3 -8.6L50.8 -12.2L48.0 -15.3L44.9 -18.1L41.5 -20.4L37.9 -22.3L34.2 -23.8L30.4 -24.8L26.6 -25.4L22.7 -25.7L18.8 -25.6L15.0 -25.1L11.2 -24.3L7.5 -23.1L4.0 -21.6L-19.0 -26.2L-21.4 -12.7L-23.2 0.9L-24.4 14.5L-24.9 30.0L-24.7 43.5L-23.7 58.8L-22.3 72.0L-19.8 86.8L9.2 81.4L7.0 68.0ZM5.4 13.1L6.3 10.3L8.0 7.2L10.2 4.6L12.7 2.6L15.5 1.1L18.6 0.1L21.6 -0.3L25.0 0.0L27.3 0.8L29.7 2.3L31.2 4.0L32.5 6.5L33.2 9.0L33.6 12.3L33.5 16.1L33.0 19.4L32.2 22.0L30.8 24.8L29.0 26.9L26.3 28.9L23.1 30.3L20.2 30.9L17.2 31.0L14.3 30.6L11.6 29.7L8.7 28.1L6.4 26.0L5.1 24.0L4.8 23.3Z',
  'M133.9 25.1L132.6 2.1L131.9 2.2L131.0 -1.5L129.6 -5.6L126.8 -11.3L124.5 -14.8L121.9 -17.8L118.9 -20.5L115.7 -22.8L112.3 -24.6L108.7 -25.9L105.1 -26.8L101.3 -27.2L97.6 -27.1L93.9 -26.6L88.5 -24.9L85.1 -23.3L81.9 -21.3L77.4 -17.6L74.8 -14.7L72.4 -11.5L70.2 -8.0L68.4 -4.2L66.9 -0.2L65.8 4.1L64.9 8.6L64.5 13.4L64.4 18.3L64.6 23.0L65.1 27.5L65.9 31.7L67.8 37.7L70.2 43.2L72.3 46.6L74.5 49.6L77.1 52.4L79.8 54.9L82.8 57.0L85.9 58.8L89.1 60.2L92.4 61.3L95.8 62.1L99.3 62.5L102.7 62.6L106.1 62.3L109.5 61.8L114.5 60.3L119.3 58.2L122.3 56.5L125.2 54.4L127.9 52.1L130.5 49.5L132.8 46.6L135.0 43.5L136.8 40.4L116.6 29.4L115.1 32.1L112.9 34.7L111.1 36.3L108.6 37.9L106.0 39.0L103.4 39.5L100.9 39.6L98.5 39.2L95.2 37.7L93.7 36.6L92.3 35.0L90.0 31.5L88.6 27.7ZM89.6 4.7L91.4 1.3L94.0 -1.7L96.6 -3.4L99.5 -4.2L100.8 -4.2L102.5 -3.8L104.9 -2.3L107.1 0.4L108.5 3.6Z',
  'M140.1 -12.3L143.2 -2.7L147.1 6.5L151.6 15.2L157.1 23.9L163.2 18.0L168.0 12.0L172.4 5.2L175.9 -1.8L173.2 -7.3L170.9 -13.0L168.9 -18.8L167.3 -25.1L138.6 -18.2ZM186.7 -22.4L184.5 -12.5L183.1 -7.9L180.9 -2.0L179.0 2.2L176.3 7.4L174.1 11.1L170.9 15.8L168.3 19.0L164.7 23.0L161.8 25.7L157.8 29.1L153.6 32.1L149.2 34.7L144.7 36.9L141.1 38.4L151.7 65.9L156.7 63.9L161.7 61.5L169.7 56.8L174.3 53.6L178.8 50.1L185.7 43.7L189.6 39.5L193.3 35.0L198.9 27.1L202.0 22.0L204.8 16.7L209.0 7.3L211.7 -0.5L214.0 -8.8L215.4 -15.1L216.8 -23.8L187.5 -27.7ZM184.9 50.8L193.9 56.0L199.2 58.5L204.6 60.7L211.9 63.0L220.2 34.7L212.2 32.0L208.5 30.3L203.8 27.8L199.3 34.6L195.6 39.4L190.3 45.4Z',
];

// "AI Video Studio" set in Montserrat Bold (SIL OFL), as outlines so no font has to load.
const caption = [
  'M-109.5 129 -101.1 110.1H-96.8L-88.3 129H-92.9L-99.8 112.3H-98.1L-105 129ZM-105.3 125 -104.1 121.6H-94.4L-93.2 125Z',
  'M-86.3 129V110.1H-81.9V129Z',
  '',
  'M-64.2 129 -72.3 110.1H-67.6L-60.5 126.8H-63.3L-56 110.1H-51.7L-59.8 129Z',
  'M-50 129V114.5H-45.8V129ZM-47.9 112.5Q-49 112.5 -49.8 111.8Q-50.5 111.1 -50.5 110.1Q-50.5 109.1 -49.8 108.4Q-49 107.7 -47.9 107.7Q-46.7 107.7 -46 108.4Q-45.2 109 -45.2 110Q-45.2 111.1 -46 111.8Q-46.7 112.5 -47.9 112.5Z',
  'M-35.6 129.2Q-37.7 129.2 -39.3 128.3Q-41 127.4 -41.9 125.7Q-42.9 124 -42.9 121.7Q-42.9 119.5 -41.9 117.8Q-41 116.1 -39.3 115.2Q-37.7 114.3 -35.6 114.3Q-33.8 114.3 -32.4 115.1Q-31 115.9 -30.3 117.5Q-29.5 119.2 -29.5 121.7Q-29.5 124.3 -30.2 125.9Q-31 127.6 -32.3 128.4Q-33.7 129.2 -35.6 129.2ZM-34.9 125.8Q-33.9 125.8 -33 125.3Q-32.2 124.8 -31.7 123.9Q-31.2 123 -31.2 121.7Q-31.2 120.5 -31.7 119.6Q-32.2 118.7 -33 118.2Q-33.9 117.7 -34.9 117.7Q-36 117.7 -36.8 118.2Q-37.6 118.7 -38.1 119.6Q-38.6 120.5 -38.6 121.7Q-38.6 123 -38.1 123.9Q-37.6 124.8 -36.8 125.3Q-36 125.8 -34.9 125.8ZM-31.1 129V126L-31 121.7L-31.3 117.4V109H-27.1V129Z',
  'M-16 129.2Q-18.5 129.2 -20.3 128.2Q-22.2 127.3 -23.2 125.6Q-24.2 123.9 -24.2 121.7Q-24.2 119.6 -23.2 117.9Q-22.2 116.2 -20.5 115.2Q-18.7 114.3 -16.5 114.3Q-14.4 114.3 -12.7 115.2Q-11 116.1 -10 117.8Q-9 119.4 -9 121.8Q-9 122 -9 122.4Q-9 122.7 -9 122.9H-20.8V120.5H-11.3L-12.9 121.2Q-12.9 120.1 -13.3 119.2Q-13.8 118.4 -14.6 117.9Q-15.4 117.4 -16.5 117.4Q-17.6 117.4 -18.4 117.9Q-19.2 118.4 -19.7 119.2Q-20.1 120.1 -20.1 121.2V121.9Q-20.1 123.1 -19.6 124Q-19.1 124.9 -18.1 125.4Q-17.1 125.9 -15.9 125.9Q-14.7 125.9 -13.8 125.5Q-13 125.1 -12.2 124.4L-10 126.9Q-11 128 -12.5 128.6Q-14 129.2 -16 129.2Z',
  'M0.8 129.2Q-1.6 129.2 -3.3 128.2Q-5.1 127.3 -6.2 125.6Q-7.2 123.9 -7.2 121.7Q-7.2 119.5 -6.2 117.9Q-5.1 116.2 -3.3 115.2Q-1.6 114.3 0.8 114.3Q3.1 114.3 4.9 115.2Q6.7 116.2 7.7 117.9Q8.7 119.5 8.7 121.7Q8.7 123.9 7.7 125.6Q6.7 127.3 4.9 128.2Q3.1 129.2 0.8 129.2ZM0.8 125.8Q1.8 125.8 2.7 125.3Q3.5 124.8 4 123.9Q4.5 123 4.5 121.7Q4.5 120.5 4 119.6Q3.5 118.7 2.7 118.2Q1.8 117.7 0.8 117.7Q-0.3 117.7 -1.1 118.2Q-2 118.7 -2.5 119.6Q-2.9 120.5 -2.9 121.7Q-2.9 123 -2.5 123.9Q-2 124.8 -1.1 125.3Q-0.3 125.8 0.8 125.8Z',
  '',
  'M25.7 129.3Q23.4 129.3 21.3 128.7Q19.3 128.1 18 127.1L19.5 123.8Q20.7 124.7 22.4 125.3Q24 125.8 25.7 125.8Q27 125.8 27.8 125.6Q28.6 125.3 29 124.8Q29.4 124.4 29.4 123.8Q29.4 123 28.8 122.6Q28.2 122.1 27.2 121.8Q26.2 121.6 25 121.3Q23.9 121.1 22.7 120.7Q21.5 120.3 20.5 119.7Q19.6 119.1 19 118.1Q18.4 117.2 18.4 115.6Q18.4 114 19.2 112.7Q20.1 111.4 21.9 110.6Q23.7 109.8 26.3 109.8Q28.1 109.8 29.9 110.2Q31.6 110.6 32.9 111.4L31.5 114.8Q30.2 114 28.9 113.6Q27.6 113.3 26.3 113.3Q25 113.3 24.2 113.6Q23.4 113.9 23.1 114.4Q22.7 114.8 22.7 115.4Q22.7 116.2 23.3 116.6Q23.9 117.1 24.9 117.3Q25.9 117.6 27 117.9Q28.2 118.1 29.4 118.5Q30.6 118.9 31.5 119.4Q32.5 120 33.1 121Q33.7 122 33.7 123.5Q33.7 125 32.8 126.4Q31.9 127.7 30.2 128.5Q28.4 129.3 25.7 129.3Z',
  'M42.4 129.2Q39.8 129.2 38.4 127.9Q36.9 126.6 36.9 124V111.3H41.1V123.9Q41.1 124.9 41.6 125.4Q42.1 125.9 42.9 125.9Q43.9 125.9 44.7 125.3L45.8 128.3Q45.1 128.8 44.2 129Q43.3 129.2 42.4 129.2ZM34.7 117.7V114.5H44.8V117.7Z',
  'M54.3 129.2Q52.5 129.2 51.1 128.5Q49.6 127.8 48.9 126.4Q48.1 124.9 48.1 122.7V114.5H52.3V122Q52.3 123.9 53 124.7Q53.8 125.6 55.2 125.6Q56.2 125.6 57 125.2Q57.7 124.7 58.1 123.9Q58.6 123 58.6 121.7V114.5H62.8V129H58.8V125L59.5 126.2Q58.8 127.7 57.4 128.4Q56 129.2 54.3 129.2Z',
  'M72.9 129.2Q70.9 129.2 69.3 128.3Q67.6 127.4 66.6 125.7Q65.7 124 65.7 121.7Q65.7 119.5 66.6 117.8Q67.6 116.1 69.3 115.2Q70.9 114.3 72.9 114.3Q74.8 114.3 76.2 115.1Q77.5 115.9 78.3 117.5Q79.1 119.2 79.1 121.7Q79.1 124.3 78.3 125.9Q77.6 127.6 76.2 128.4Q74.9 129.2 72.9 129.2ZM73.7 125.8Q74.7 125.8 75.5 125.3Q76.4 124.8 76.9 123.9Q77.4 123 77.4 121.7Q77.4 120.5 76.9 119.6Q76.4 118.7 75.5 118.2Q74.7 117.7 73.7 117.7Q72.6 117.7 71.8 118.2Q70.9 118.7 70.4 119.6Q70 120.5 70 121.7Q70 123 70.4 123.9Q70.9 124.8 71.8 125.3Q72.6 125.8 73.7 125.8ZM77.5 129V126L77.6 121.7L77.3 117.4V109H81.5V129Z',
  'M85.4 129V114.5H89.6V129ZM87.5 112.5Q86.3 112.5 85.6 111.8Q84.9 111.1 84.9 110.1Q84.9 109.1 85.6 108.4Q86.3 107.7 87.5 107.7Q88.7 107.7 89.4 108.4Q90.1 109 90.1 110Q90.1 111.1 89.4 111.8Q88.7 112.5 87.5 112.5Z',
  'M100.4 129.2Q98.1 129.2 96.3 128.2Q94.5 127.3 93.5 125.6Q92.4 123.9 92.4 121.7Q92.4 119.5 93.5 117.9Q94.5 116.2 96.3 115.2Q98.1 114.3 100.4 114.3Q102.7 114.3 104.5 115.2Q106.3 116.2 107.4 117.9Q108.4 119.5 108.4 121.7Q108.4 123.9 107.4 125.6Q106.3 127.3 104.5 128.2Q102.7 129.2 100.4 129.2ZM100.4 125.8Q101.5 125.8 102.3 125.3Q103.1 124.8 103.6 123.9Q104.1 123 104.1 121.7Q104.1 120.5 103.6 119.6Q103.1 118.7 102.3 118.2Q101.5 117.7 100.4 117.7Q99.4 117.7 98.5 118.2Q97.7 118.7 97.2 119.6Q96.7 120.5 96.7 121.7Q96.7 123 97.2 123.9Q97.7 124.8 98.5 125.3Q99.4 125.8 100.4 125.8Z',
];

const dotX = -46.33;
const dotY = -47.07;
const dotSize = 19.5;
const green = [152, 255, 48] as const;
const hot = [231, 255, 108] as const;
const TAU = Math.PI * 2;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
function ease(x: number) {
  const u = clamp(x);
  return u * u * (3 - 2 * u);
}
const rgba = (c: readonly number[], a: number) =>
  'rgba(' + c.map(Math.round).join(',') + ',' + clamp(a).toFixed(4) + ')';

type Track = readonly (readonly number[])[];
/** Straight-line keyframes: each row is [time, ...values]. */
function at(track: Track, time: number, column: number) {
  let i = 1;
  while (i < track.length - 1 && track[i]![0]! < time) i++;
  const a = track[i - 1]!;
  const b = track[i]!;
  return a[column]! + (b[column]! - a[column]!) * clamp((time - a[0]!) / (b[0]! - a[0]!));
}

// Two bars of light: [time, x, half length].
const bars = [
  { y: -60, track: [[0, -1000, 64], [0.03, -640, 64], [0.07, -430, 64], [0.1, -238, 78], [0.13, -60, 70], [0.17, 102, 62],
    [0.2, 245, 57], [0.23, 378, 62], [0.27, 520, 62], [0.3, 680, 62], [0.37, 1060, 62]] },
  { y: 145, track: [[0.73, 1100, 62], [0.8, 720, 62], [0.83, 545, 62], [0.87, 400, 62], [0.9, 220, 66], [0.93, 33, 70],
    [0.97, -125, 66], [1, -267, 60], [1.03, -405, 55], [1.07, -560, 55], [1.17, -1060, 55]] },
] as const;
// The dot: [time, centre above its resting place, half height].
const drop = [[1.57, -642, 55], [1.6, -525, 55], [1.633, -405, 55], [1.667, -284.5, 56], [1.7, -163.5, 56],
  [1.733, -43, 55.5], [1.767, 14.5, 25], [1.8, 30.5, 23], [1.833, 41, 21.5], [1.867, 48, 20.5], [1.9, 51.5, 20],
  [1.933, 52, 19.5], [2, 48, 20.5], [2.1, 39.5, 20], [2.2, 26, 20.5], [2.3, 13.5, 20], [2.43, 5.5, 20], [2.57, 2, 20],
  [2.77, 0, 19.5]] as const;
// The beam: [time, direction in degrees, half width].
const beam = [[2.3, 90, 10], [2.33, 90, 12], [2.4, 125, 14], [2.467, 152, 18], [2.533, 176, 25], [2.633, 182, 29],
  [2.8, 174.5, 24.5], [3.267, 174.5, 24.5], [3.4, 178, 33], [3.467, 166, 28], [3.567, 157, 24], [3.7, 151, 22],
  [4.067, 146, 20], [4.167, 143, 19], [4.267, 136, 17], [4.367, 112, 16], [4.467, 86, 20], [4.567, 62, 25],
  [4.7, 48, 31], [5.167, 48, 31], [5.267, 56, 28], [5.367, 70, 23], [5.433, 82, 21], [5.467, 95, 18], [5.5, 108, 18],
  [5.533, 124, 19], [5.567, 138, 20], [5.6, 148, 22], [5.633, 154, 23], [5.7, 162, 25], [5.767, 167, 26],
  [5.967, 175, 29]] as const;

/** Everything has settled here; reduced motion shows only this frame. */
export const HOLD_FRAME = 7.3;
export const INTRO_SECONDS = 7.35;

function surface() {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  return ctx && { canvas, ctx };
}

export function createClippaMotion(canvas: HTMLCanvasElement) {
  const main = canvas.getContext('2d');
  const front = surface();
  const back = surface();
  const soft = surface();
  const tiny = surface();
  if (!main || !front || !back || !soft || !tiny) return null;
  const word = new Path2D(letters.join(' '));
  const glyphs = caption.map((d) => new Path2D(d));

  /** Light that fades with distance, like exp(-(r - from) / decay). */
  const falloff = (ctx: CanvasRenderingContext2D, from: number, decay: number, power: number,
    color: readonly number[]) => {
    const reach = from + decay * 5;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, reach);
    g.addColorStop(0, rgba(color, power));
    for (let i = 0; i <= 10; i++) {
      const r = from + (decay * 5 * i) / 10;
      g.addColorStop(r / reach, rgba(color, power * (Math.exp((from - r) / decay) - 0.0067)));
    }
    ctx.fillStyle = g;
    ctx.fillRect(-reach, -reach, 2 * reach, 2 * reach);
  };

  return (time: number) => {
    const w = canvas.width;
    const h = canvas.height;
    if (!w || !h) return;
    const zoom = 1 + 0.0078 * (time - 0.93);
    const unit = Math.min(w / 560, h / 640) * zoom;
    const originX = w / 2;
    const originY = h / 2 - 20 * unit;
    const place = (ctx: CanvasRenderingContext2D, k = 1) =>
      ctx.setTransform(unit * k, 0, 0, unit * k, originX * k, originY * k);
    const reset = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, height);
    };

    reset(main, w, h);
    const settled = ease((time - 5.967) / 0.267);
    place(main);
    main.lineWidth = Math.max(0.9, 1 / unit);
    main.strokeStyle = 'rgba(128,166,112,' + 0.5 * (1 - settled) + ')';
    main.stroke(word);

    for (const { y, track } of bars) {
      if (time < track[0]![0] || time > track[track.length - 1]![0]) continue;
      const x = at(track, time, 1);
      const half = at(track, time, 2);
      // Letters light up as the bar passes.
      main.save();
      main.clip(word);
      main.translate(x, y);
      main.scale((half + 118) / 118, 1);
      const near = main.createRadialGradient(0, 0, 0, 0, 0, 148);
      near.addColorStop(0, rgba(green, 1));
      near.addColorStop(0.2, rgba(green, 1));
      near.addColorStop(1, rgba(green, 0));
      main.fillStyle = near;
      main.fillRect(-148, -148, 296, 296);
      main.restore();
      main.save();
      main.globalCompositeOperation = 'lighter';
      main.translate(x, y);
      main.scale((half + 30) / 44, 1);
      falloff(main, 10, 32, 0.5, [92, 220, 22]);
      main.restore();
      main.lineCap = 'round';
      for (const [width, alpha] of [[31, 0.25], [28.5, 0.45], [26, 1]] as const) {
        main.lineWidth = width;
        main.strokeStyle = rgba(hot, alpha);
        main.beginPath();
        main.moveTo(x - half + 13.5, y);
        main.lineTo(x + half - 13.5, y);
        main.stroke();
      }
    }

    if (time > drop[0][0]) {
      const y = dotY + at(drop, time, 1);
      const tall = at(drop, time, 2);
      const lit = ease((time - 2.233) / 0.467);
      const dim = 1 - clamp((time - 5.467) / 0.733);
      const fill = clamp((time - 5.433) / 0.667);

      if (lit > 0 && dim > 0) {
        const angle = (at(beam, time, 1) * Math.PI) / 180;
        const wide = at(beam, time, 2) / 360;
        const power = 0.75 * ease((time - 2.233) / 0.533) + 0.25 * ease((time - 2.5) / 0.4);
        const cone = (ctx: CanvasRenderingContext2D, edge: number, alpha: number) => {
          const g = ctx.createConicGradient(angle - Math.PI, dotX, y);
          g.addColorStop(0, rgba(green, 0));
          g.addColorStop(0.5 - wide - edge, rgba(green, 0));
          g.addColorStop(0.5 - wide + edge, rgba(green, alpha));
          g.addColorStop(0.5 + wide - edge, rgba(green, alpha));
          g.addColorStop(0.5 + wide + edge, rgba(green, 0));
          g.addColorStop(1, rgba(green, 0));
          return g;
        };

        // Small copies of the lit letters, smeared away from the dot, make the rays.
        const k = 0.25;
        const sw = Math.ceil(w * k);
        const sh = Math.ceil(h * k);
        for (const s of [front, back, soft]) {
          if (s.canvas.width !== sw || s.canvas.height !== sh) {
            s.canvas.width = sw;
            s.canvas.height = sh;
          }
        }
        let a = front;
        let b = back;
        reset(a.ctx, sw, sh);
        place(a.ctx, k);
        a.ctx.fillStyle = cone(a.ctx, 0.006, power);
        a.ctx.fill(word);

        // Soft glow around the lit letters: shrink, then let the browser smooth it back up.
        const tw = Math.max(2, Math.ceil(sw / 9 / Math.max(1, unit)));
        const th = Math.max(2, Math.ceil(sh / 9 / Math.max(1, unit)));
        tiny.canvas.width = tw;
        tiny.canvas.height = th;
        tiny.ctx.imageSmoothingQuality = 'high';
        tiny.ctx.drawImage(a.canvas, 0, 0, tw, th);

        const px = (originX + dotX * unit) * k;
        const py = (originY + y * unit) * k;
        for (let i = 0; i < 6; i++) {
          const steps = 2 ** i;
          const grow = 3 ** (steps / 63);
          const keep = 0.02 ** (steps / 63);
          reset(b.ctx, sw, sh);
          b.ctx.globalAlpha = 1 / (1 + keep);
          b.ctx.drawImage(a.canvas, 0, 0);
          b.ctx.globalCompositeOperation = 'lighter';
          b.ctx.globalAlpha = keep / (1 + keep);
          b.ctx.setTransform(grow, 0, 0, grow, px * (1 - grow), py * (1 - grow));
          b.ctx.drawImage(a.canvas, 0, 0);
          [a, b] = [b, a];
        }
        // The bright start of the beam, next to the dot.
        reset(soft.ctx, sw, sh);
        place(soft.ctx, k);
        soft.ctx.save();
        soft.ctx.translate(dotX, y);
        falloff(soft.ctx, 15, 62, 1, green);
        soft.ctx.restore();
        soft.ctx.globalCompositeOperation = 'destination-in';
        soft.ctx.fillStyle = cone(soft.ctx, 0.007, 1);
        soft.ctx.fillRect(-w, -h, 2 * w, 2 * h);

        main.save();
        main.setTransform(1, 0, 0, 1, 0, 0);
        main.globalCompositeOperation = 'lighter';
        main.imageSmoothingQuality = 'high';
        main.globalAlpha = 0.72 * dim;
        main.drawImage(a.canvas, 0, 0, w, h);
        main.globalAlpha = 0.16 * dim;
        main.drawImage(tiny.canvas, 0, 0, w, h);
        main.globalAlpha = 0.55 * power * dim;
        main.drawImage(soft.canvas, 0, 0, w, h);
        main.restore();
        main.save();
        main.globalCompositeOperation = 'lighter';
        main.translate(dotX, y);
        falloff(main, 15, 42, 0.56 * lit * dim, [105, 250, 25]);
        falloff(main, 0, 110, 0.11 * lit * dim, [105, 250, 25]);
        main.restore();

        main.fillStyle = cone(main, 0.0055, power);
        main.fill(word);
      }
      if (fill > 0) {
        main.fillStyle = rgba(green, fill);
        main.fill(word);
      }

      const heat = lit * (1 - ease((time - 5.567) / 0.7));
      main.fillStyle = rgba(green.map((c, i) => c + (hot[i]! - c) * heat), 1);
      main.beginPath();
      if (tall > 26) {
        main.roundRect(dotX - dotSize, y - tall, 2 * dotSize, 2 * tall, dotSize);
      } else {
        main.ellipse(dotX, y, dotSize, tall, 0, 0, TAU);
      }
      main.fill();
    }

    // The caption rises letter by letter from behind a straight edge.
    if (time > 5.367) {
      main.save();
      main.beginPath();
      main.rect(-240, 90, 480, 40);
      main.clip();
      main.fillStyle = '#fafff6';
      glyphs.forEach((glyph, i) => {
        const u = clamp((time - 5.367 - (i * 0.6) / glyphs.length) / 0.3);
        if (!u) return;
        const lift = 36 * (1 - u) ** 2.2;
        main.translate(0, lift);
        main.fill(glyph);
        main.translate(0, -lift);
      });
      main.restore();
    }

    const dark = 1 - clamp(time / 0.28);
    if (dark > 0) {
      main.setTransform(1, 0, 0, 1, 0, 0);
      main.fillStyle = 'rgba(0,0,0,' + dark + ')';
      main.fillRect(0, 0, w, h);
    }
  };
}
