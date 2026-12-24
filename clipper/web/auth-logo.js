/* The sign-in logo: the CLIPEX C as a real-time 3D object, drawn with WebGL and no libraries.
   Three glossy ribbons wind around an open ring. Without WebGL the flat logo image stays in place. */
(() => {
  'use strict';
  const canvas = document.getElementById('authLogo');
  if (!canvas) return;
  const holder = canvas.parentElement;
  const zone = document.getElementById('authGate') || holder;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const gl = canvas.getContext('webgl', {
    alpha: true, premultipliedAlpha: true, antialias: false, failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return;

  const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uFlow, uGrow;
uniform vec2 uTurn;
const float PI = 3.14159265, TAU = 6.2831853;
const float START = 0.76, SPAN = 4.76;   // the C runs from its top tip, round the left, to its bottom tip
const float RING = 0.66;

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float along(vec3 p){                      // 0 at the top tip, 1 at the bottom tip
  float a = atan(p.y, p.x) - START;
  float gap = (TAU - SPAN) * 0.5;
  if (a < -gap) a += TAU;
  return clamp(a / SPAN, 0.0, 1.0);
}

float ribbon(vec3 p, float s){            // three ribbons, wound round the ring
  float round_ = atan(p.z, length(p.xy) - RING);
  return round_ / TAU * 3.0 + s * 2.3 - uFlow;
}

float smoothTip(float s){ return smoothstep(0.0, 0.07, min(s, 1.0 - s)); }   // ribbons melt together at the tips

float map(vec3 p){
  float s = along(p);
  float halfSpan = SPAN * 0.5 * uGrow;
  float mid = START + halfSpan;
  vec2 q = rot(mid - PI * 0.5) * p.xy;    // put the middle of the visible arc on +y
  q.x = abs(q.x);
  vec2 sc = vec2(sin(halfSpan), cos(halfSpan));
  float k = (sc.y * q.x > sc.x * q.y) ? dot(q, sc) : length(q);
  float d = sqrt(max(dot(p, p) + RING * RING - 2.0 * RING * k, 0.0));
  float tip = abs(s * 2.0 - 1.0);
  float thick = 0.225 + 0.05 * tip * tip;
  float f = fract(ribbon(p, s));
  float lift = mix(0.5, f * smoothstep(1.0, 0.9, f), smoothTip(s));
  return d - thick - 0.05 * lift + 0.02;
}

vec3 normalAt(vec3 p){
  vec2 e = vec2(0.0022, -0.0022);
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}

vec3 brand(float t){                      // the logo's own colours, as a loop
  t = fract(t) * 5.0;
  vec3 mint = vec3(0.20, 0.93, 0.66), sky = vec3(0.10, 0.55, 1.0), blue = vec3(0.20, 0.27, 1.0);
  vec3 violet = vec3(0.50, 0.20, 1.0), pink = vec3(0.74, 0.16, 0.98);
  if (t < 1.0) return mix(mint, sky, smoothstep(0.0, 1.0, t));
  if (t < 2.0) return mix(sky, blue, smoothstep(0.0, 1.0, t - 1.0));
  if (t < 3.0) return mix(blue, violet, smoothstep(0.0, 1.0, t - 2.0));
  if (t < 4.0) return mix(violet, pink, smoothstep(0.0, 1.0, t - 3.0));
  return mix(pink, mint, smoothstep(0.0, 1.0, t - 4.0));
}

vec3 studio(vec3 d){                      // what the glossy surface reflects: a dark room with three lamps
  vec3 c = mix(vec3(0.015, 0.015, 0.035), vec3(0.07, 0.08, 0.16), d.y * 0.5 + 0.5);
  float top = smoothstep(0.72, 0.86, dot(d, normalize(vec3(-0.45, 0.85, 0.55))));
  float side = smoothstep(0.93, 0.98, dot(normalize(vec3(d.x, d.y * 0.28, d.z)), normalize(vec3(0.92, 0.0, 0.42))));
  float low = smoothstep(0.80, 0.98, dot(d, normalize(vec3(-0.5, -0.8, 0.25))));
  return c + top * vec3(2.3, 2.4, 2.6) + side * vec3(0.9, 1.1, 1.7) + low * vec3(0.7, 0.25, 1.1);
}

vec4 shade(vec2 uv){
  vec3 ro = vec3(0.0, 0.0, 4.4), rd = normalize(vec3(uv, -3.75));
  mat2 yaw = rot(uTurn.x), pitch = rot(uTurn.y);
  ro.yz = pitch * ro.yz; rd.yz = pitch * rd.yz;
  ro.xz = yaw * ro.xz;   rd.xz = yaw * rd.xz;
  float b = dot(ro, rd), h = b * b - dot(ro, ro) + 1.12;
  if (h < 0.0) return vec4(0.0);
  float t = -b - sqrt(h), far = -b + sqrt(h);
  float d = 1.0;
  for (int i = 0; i < 56; i++){
    d = map(ro + rd * t);
    if (d < 0.0012 || t > far) break;
    t += d * 0.72;
  }
  if (d > 0.01) return vec4(0.0);
  vec3 p = ro + rd * t, n = normalAt(p);
  float s = along(p), u = ribbon(p, s), f = fract(u);
  vec3 base = brand(0.12 + floor(u) / 3.0 + f * 0.30 + s * 0.55);
  // turn directions back to the room, so the lamps stay still while the C moves
  vec3 N = n, V = -rd;
  N.xz = N.xz * yaw; V.xz = V.xz * yaw;
  N.yz = N.yz * pitch; V.yz = V.yz * pitch;
  float ao = clamp(0.35 + 0.65 * map(p + n * 0.13) / 0.13, 0.0, 1.0);
  float key = max(dot(N, normalize(vec3(-0.5, 0.8, 0.65))), 0.0);
  float fill = 0.5 + 0.5 * dot(N, normalize(vec3(0.7, -0.2, 0.6)));
  float facing = max(dot(N, V), 0.0);
  float fres = 0.075 + 0.925 * pow(1.0 - facing, 5.0);
  vec3 col = base * (1.05 * key + 0.50 * fill + 0.12) * ao;
  col += base * pow(1.0 - facing, 2.0) * 0.35;                       // light bleeding through the edge
  float seam = smoothstep(0.80, 0.885, f) * smoothstep(0.97, 0.90, f) * smoothTip(s);
  col += mix(base, vec3(0.85, 0.95, 1.0), 0.65) * seam * 0.55;        // the pale line where ribbons overlap
  col += studio(reflect(-V, N)) * fres * (0.4 + 0.6 * ao) + pow(max(dot(reflect(-V, N), normalize(vec3(-0.45, 0.85, 0.55))), 0.0), 70.0) * 0.9;
  col = col / (1.0 + max(max(col.r, col.g), col.b) * 0.22);
  return vec4(pow(clamp(col, 0.0, 1.0), vec3(0.86)), 1.0);
}

void main(){
  vec4 c = vec4(0.0);
  for (int i = 0; i < 4; i++){
    vec2 o = i == 0 ? vec2(-0.125, -0.375) : i == 1 ? vec2(0.375, -0.125) : i == 2 ? vec2(-0.375, 0.125) : vec2(0.125, 0.375);
    c += shade((gl_FragCoord.xy + o - 0.5 * uRes) / uRes.y * 2.0);
  }
  gl_FragColor = c * 0.25;
}`;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  let uniforms;
  try {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    uniforms = Object.fromEntries(['uRes', 'uFlow', 'uGrow', 'uTurn'].map((n) => [n, gl.getUniformLocation(program, n)]));
  } catch (error) {
    console.warn('3D logo unavailable, showing the flat one:', error.message);
    return;
  }

  const easeOut = (x) => 1 - (1 - x) ** 4;
  const easeInOut = (x) => (x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2);
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const TURN_EVERY = 10;
  let time = 0, flow = 0, speed = 1, last = 0, frame = 0, visible = true, hovered = false;
  const aim = { x: 0, y: 0 }, look = { x: 0, y: 0 };

  function draw(grow, yaw, pitch) {
    const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (!size) return;
    if (canvas.width !== size) { canvas.width = size; canvas.height = size; }
    gl.viewport(0, 0, size, size);
    gl.uniform2f(uniforms.uRes, size, size);
    gl.uniform1f(uniforms.uFlow, flow);
    gl.uniform1f(uniforms.uGrow, grow);
    gl.uniform2f(uniforms.uTurn, yaw, pitch);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min((now - (last || now)) / 1000, 0.05);
    last = now;
    time += dt;
    speed += ((hovered ? 3.2 : 1) - speed) * Math.min(1, dt * 4);
    flow += dt * 0.16 * speed;
    look.x += (aim.x - look.x) * Math.min(1, dt * 5);
    look.y += (aim.y - look.y) * Math.min(1, dt * 5);
    const intro = clamp01(time / 1.7);
    const settled = easeOut(intro);
    const turn = easeInOut(clamp01(((time % TURN_EVERY) - 6) / 2.2)) * Math.PI * 2;
    const yaw = -0.28 + Math.sin(time * 0.7) * 0.2 + look.x * 0.55 + turn - (1 - settled) * 2.6;
    const pitch = 0.12 + Math.sin(time * 0.53) * 0.08 + look.y * 0.4;
    draw(0.02 + 0.98 * easeInOut(clamp01(time / 1.35)), yaw, pitch);
  }

  function update() {
    cancelAnimationFrame(frame);
    last = 0;
    if (still.matches) { flow = 0.3; draw(1, -0.28, 0.12); }
    else if (visible) frame = requestAnimationFrame(tick);
  }

  zone.addEventListener('pointermove', (event) => {
    const box = canvas.getBoundingClientRect();
    aim.x = Math.max(-1, Math.min(1, (event.clientX - box.left - box.width / 2) / 420));
    aim.y = Math.max(-1, Math.min(1, (event.clientY - box.top - box.height / 2) / 420));
  }, { passive: true });
  zone.addEventListener('pointerleave', () => { aim.x = 0; aim.y = 0; });
  holder.addEventListener('pointerenter', () => { hovered = true; });
  holder.addEventListener('pointerleave', () => { hovered = false; });
  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(frame); holder.classList.remove('is-live'); });
  still.addEventListener('change', update);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(holder);

  holder.classList.add('is-live');
  update();
})();
