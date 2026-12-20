/* Amber Zenyk — 3D-сцена першого екрана.
   Справжні фото каменів клієнта стають об'ємними: з прозорості фото рахується карта висот,
   сітка «надувається», а шейдер додає світло, відблиски й світіння бурштину зсередини.
   Розміри й місця каменів задає CSS (.stone[data-stone]), сцена лише читає їх.
   Без WebGL2 або при помилці показуються звичайні фото (клас html.no-gl). */
import TEX_MAIN from '../img/hero/main.webp';
import TEX_INKL from '../img/hero/inkl.webp';
import TEX_MILK from '../img/hero/milk.webp';

const TEXTURES = { main: TEX_MAIN, inkl: TEX_INKL, milk: TEX_MILK };
const root = document.documentElement;
const hero = document.querySelector('.hero');
const canvas = document.getElementById('hero-gl');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;

let readySent = false;
function sendReady(ok) {
  if (readySent) return;
  readySent = true;
  root.classList.add(ok ? 'gl-ready' : 'no-gl');
  window.dispatchEvent(new CustomEvent('hero:ready', { detail: { gl: ok } }));
}
function fail(err) {
  if (err) console.warn('[hero] 3D вимкнено:', err);
  if (canvas) canvas.remove();
  sendReady(false);
}

/* ---------- маленька математика ---------- */
const m4 = {
  ident: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  persp(fov, asp, n, f) {
    const t = 1 / Math.tan(fov / 2), o = new Float32Array(16);
    o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
    return o;
  },
  trans(x, y, z) { const o = m4.ident(); o[12] = x; o[13] = y; o[14] = z; return o; },
  rx(a) { const c = Math.cos(a), s = Math.sin(a), o = m4.ident(); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; },
  ry(a) { const c = Math.cos(a), s = Math.sin(a), o = m4.ident(); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; },
  rz(a) { const c = Math.cos(a), s = Math.sin(a), o = m4.ident(); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; },
  scale(s) { const o = m4.ident(); o[0] = o[5] = o[10] = s; return o; },
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

/* ---------- шейдери ---------- */
const STONE_VS = `#version 300 es
precision highp float;
in vec2 aUv;
uniform sampler2D uHeight;
uniform mat4 uProj, uView, uModel;
uniform vec2 uSize;
uniform float uDepth, uSide;
out vec2 vUv; out vec3 vPosV;
void main() {
  float h = textureLod(uHeight, aUv, 0.0).r;
  vec3 p = vec3((aUv.x - 0.5) * uSize.x, (0.5 - aUv.y) * uSize.y, h * uDepth * uSide);
  vec4 vp = uView * uModel * vec4(p, 1.0);
  vPosV = vp.xyz; vUv = aUv;
  gl_Position = uProj * vp;
}`;

const STONE_FS = `#version 300 es
precision highp float;
in vec2 vUv; in vec3 vPosV;
uniform sampler2D uColor, uHeight, uWord;
uniform mat4 uView, uModel;
uniform vec2 uRes;
uniform float uWordOn, uShift, uWordStyle;
uniform vec2 uSize, uTexel;
uniform vec3 uLight;
uniform float uDepth, uBias, uFade, uSide, uGlow, uSweep, uSpec, uExposure;
out vec4 o;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float hgt(vec2 uv) { return texture(uHeight, uv).r; }
void main() {
  vec4 t = texture(uColor, vUv, uBias);
  float a = smoothstep(0.08, 0.6, t.a);
  if (a < 0.01) discard;
  // нормаль для кожного пікселя з карти висот: гладкий край без «сходинок» сітки
  vec2 e = uTexel * 1.25;
  float hC = hgt(vUv);
  float hx = hgt(vUv + vec2(e.x, 0.0)) - hgt(vUv - vec2(e.x, 0.0));
  float hy = hgt(vUv + vec2(0.0, e.y)) - hgt(vUv - vec2(0.0, e.y));
  vec3 n = normalize(vec3(-hx * uDepth / (2.0 * e.x * uSize.x), hy * uDepth / (2.0 * e.y * uSize.y), 1.0));
  if (uSide < 0.0) n.z = -n.z;
  vec3 N = normalize(mat3(uView) * mat3(uModel) * n);
  vec3 base = pow(t.rgb, vec3(2.2));
  vec3 V = normalize(-vPosV);
  vec3 L = normalize(uLight);
  float ndl = dot(N, L);
  vec3 col = base * (0.5 + 0.62 * smoothstep(-0.5, 1.0, ndl));
  // світіння зсередини: тонші місця пропускають більше світла
  float thin = 1.0 - hC;
  col += base * base * uGlow * (0.3 + 0.7 * thin);
  // смуга світла, що час від часу пробігає каменем
  float band = (vUv.x * 0.55 + vUv.y) - uSweep;
  col += base * (0.2 + base) * exp(-band * band * 90.0) * 0.85;
  // відблиски «софтбокса»
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  col += vec3(1.0, 0.93, 0.82) * (pow(nh, 70.0) * 0.8 + pow(nh, 14.0) * 0.1) * uSpec;
  // другий, холодніший відблиск з іншого боку
  vec3 H2 = normalize(normalize(vec3(0.75, 0.35, 0.55)) + V);
  col += vec3(0.85, 0.9, 1.0) * pow(max(dot(N, H2), 0.0), 90.0) * 0.35 * uSpec;
  // теплий ореол по краю
  float ndv = max(dot(N, V), 0.0);
  float fr = pow(1.0 - ndv, 2.4);
  col += vec3(1.0, 0.56, 0.16) * fr * 0.5;
  // слово позаду, видне крізь камінь і заломлене його формою
  if (uWordOn > 0.0) {
    vec2 suv = gl_FragCoord.xy / uRes + vec2(0.0, uShift);
    vec2 off = N.xy * (0.025 + 0.05 * hC) * vec2(uRes.y / uRes.x, 1.0);
    float wm = texture(uWord, suv - off).r;
    float wsoft = texture(uWord, suv - off * 1.35).b;
    if (uWordStyle < 0.5) col = mix(col, col * vec3(0.3, 0.17, 0.09), wm * 0.7 * uWordOn);
    else col += (base * 0.9 + vec3(0.25, 0.12, 0.02)) * (wm * 0.55 + wsoft * 0.25) * uWordOn;
  }
  // м'який край: на крутому боці камінь стає напівпрозорим, як справжній бурштин проти світла
  a *= mix(1.0, smoothstep(0.03, 0.3, ndv), smoothstep(0.7, 0.12, hC));
  if (uSide < 0.0) col *= 0.82;
  col = aces(col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));
  float alpha = a * uFade;
  o = vec4(col * alpha, alpha);
}`;

const GLOW_VS = `#version 300 es
precision highp float;
in vec2 aPos;
uniform mat4 uProj;
uniform vec3 uCenter;
uniform vec2 uRadius;
out vec2 vP;
void main() {
  vP = aPos;
  gl_Position = uProj * vec4(uCenter + vec3(aPos * uRadius, 0.0), 1.0);
}`;
const GLOW_FS = `#version 300 es
precision highp float;
in vec2 vP;
uniform vec3 uColor;
uniform float uIntensity;
out vec4 o;
void main() {
  float r2 = dot(vP, vP);
  float g = exp(-r2 * 4.2) * uIntensity;
  o = vec4(uColor * g, g * 0.42);
}`;

const WORD_VS = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;
const WORD_FS = `#version 300 es
precision highp float;
uniform sampler2D uWord;
uniform vec2 uRes, uLit;
uniform float uFade, uShift, uBreath;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes + vec2(0.0, uShift);
  vec3 w = texture(uWord, uv).rgb;
  vec2 d = (gl_FragCoord.xy - uLit) / uRes.y;
  float lit = exp(-dot(d, d) * 3.2);
  float a = w.g * (0.12 + 0.6 * lit) + w.r * (0.025 + 0.09 * lit) + w.b * 0.16 * lit * uBreath;
  a *= uFade;
  vec3 c = mix(vec3(0.66, 0.36, 0.13), vec3(1.0, 0.68, 0.3), lit);
  o = vec4(c * a, a);
}`;

const SNOW_VS = `#version 300 es
precision highp float;
in vec4 aSeed;
uniform mat4 uProj, uView;
uniform float uTime, uScale, uCamZ, uTan, uAspect, uScroll;
out float vAlpha; out float vSoft;
void main() {
  float z = mix(-3.2, 2.15, aSeed.z);
  float dist = uCamZ - z;
  float hh = dist * uTan * 1.08, hw = hh * uAspect;
  float speed = 0.16 + 0.34 * aSeed.w;
  float y = hh - mod(aSeed.y * 2.0 * hh + uTime * speed + uScroll * dist * 0.9, 2.0 * hh);
  float x = (aSeed.x - 0.5) * 2.0 * hw + sin(uTime * (0.25 + 0.5 * aSeed.w) + aSeed.y * 37.0) * 0.06 * dist;
  vec4 vp = uView * vec4(x, y, z, 1.0);
  gl_Position = uProj * vp;
  float size = mix(0.008, 0.026, aSeed.w * aSeed.w) * (aSeed.z > 0.93 ? 2.6 : 1.0);
  gl_PointSize = max(1.5, size * uScale / -vp.z);
  vSoft = smoothstep(0.75, 1.0, aSeed.z);
  vAlpha = (0.3 + 0.6 * aSeed.w) * (1.0 - 0.75 * vSoft) * smoothstep(0.0, 0.25, aSeed.z + 0.1);
}`;
const SNOW_FS = `#version 300 es
precision highp float;
in float vAlpha; in float vSoft;
uniform float uFade;
out vec4 o;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  float a = mix(smoothstep(1.0, 0.35, r), smoothstep(1.0, 0.0, r) * 0.8, vSoft);
  a *= vAlpha * uFade;
  vec3 c = mix(vec3(1.0, 0.97, 0.93), vec3(1.0, 0.86, 0.66), vSoft * 0.5);
  o = vec4(c * a, a);
}`;

/* ---------- WebGL-обгортки ---------- */
function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
function program(gl, vs, fs, attr) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, attr);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('image ' + src.slice(0, 30)));
    img.src = src;
  });
}

/* Карта висот: евклідова відстань до краю (алгоритм Фельценшвальба), м'який круглий профіль, розмиття. */
function edt1d(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
function heightMap(img, maxSide) {
  const asp = img.width / img.height;
  const w = asp >= 1 ? maxSide : Math.round(maxSide * asp);
  const h = asp >= 1 ? Math.round(maxSide / asp) : maxSide;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const N = w * h, INF = 1e20;
  const grid = new Float64Array(N), alpha = new Float32Array(N), lum = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    alpha[i] = px[i * 4 + 3] / 255;
    lum[i] = (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11) / 255;
    grid[i] = alpha[i] > 0.5 ? INF : 0;
  }
  const L = Math.max(w, h), f = new Float64Array(L), d = new Float64Array(L), v = new Int32Array(L), z = new Float64Array(L + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) grid[y * w + x] = Math.sqrt(d[x]);
  }
  let dmax = 1;
  for (let i = 0; i < N; i++) if (grid[i] > dmax) dmax = grid[i];
  let hm = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = Math.min(1, grid[i] / dmax);
    hm[i] = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
  }
  // розмиття, щоб прибрати «хребет» по середині
  const r = Math.max(2, Math.round(Math.min(w, h) * 0.035));
  const tmp = new Float32Array(N);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      let acc = 0, cnt = 0;
      for (let x = -r; x < w; x++) {
        if (x + r < w) { acc += hm[y * w + x + r]; cnt++; }
        if (x - r - 1 >= 0) { acc -= hm[y * w + x - r - 1]; cnt--; }
        if (x >= 0) tmp[y * w + x] = acc / cnt;
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0, cnt = 0;
      for (let y = -r; y < h; y++) {
        if (y + r < h) { acc += tmp[(y + r) * w + x]; cnt++; }
        if (y - r - 1 >= 0) { acc -= tmp[(y - r - 1) * w + x]; cnt--; }
        if (y >= 0) hm[y * w + x] = acc / cnt;
      }
    }
  }
  const out = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const relief = (lum[i] - 0.5) * 0.012;
    out[i] = clamp(hm[i] * Math.min(1, alpha[i] * 1.4) + relief * alpha[i], 0, 1);
  }
  return { data: out, w, h };
}

function gridMesh(gl, cols, rows) {
  const verts = new Float32Array((cols + 1) * (rows + 1) * 2);
  let k = 0;
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) { verts[k++] = x / cols; verts[k++] = y / rows; }
  const idx = new Uint32Array(cols * rows * 6);
  k = 0;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const a = y * (cols + 1) + x, b = a + 1, c = a + cols + 1, d = c + 1;
    // проти годинникової стрілки, якщо дивитися з +z (y сітки росте вниз)
    idx[k++] = a; idx[k++] = c; idx[k++] = b;
    idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: idx.length };
}

/* ---------- сцена ---------- */
async function start() {
  if (!hero || !canvas) return fail('no canvas');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return fail('webgl2 unavailable');

  const slots = [...hero.querySelectorAll('.stone[data-stone]')];
  const imgs = await Promise.all(slots.map(s => loadImage(TEXTURES[s.dataset.stone])));

  const stoneProg = program(gl, STONE_VS, STONE_FS, 'aUv');
  const glowProg = program(gl, GLOW_VS, GLOW_FS, 'aPos');
  const snowProg = program(gl, SNOW_VS, SNOW_FS, 'aSeed');
  const wordProg = program(gl, WORD_VS, WORD_FS, 'aPos');

  const stones = slots.map((slot, i) => {
    const img = imgs[i];
    const big = slot.dataset.stone === 'main';
    const hmData = heightMap(img, big ? 360 : 220);
    const color = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, color);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    const height = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, height);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, hmData.w, hmData.h, 0, gl.RED, gl.FLOAT, hmData.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const asp = img.width / img.height;
    const cols = big ? 120 : 100;
    const mesh = gridMesh(gl, asp >= 1 ? cols : Math.round(cols * asp), asp >= 1 ? Math.round(cols / asp) : cols);
    return {
      slot, name: slot.dataset.stone, asp, color, height, mesh,
      texel: [1 / hmData.w, 1 / hmData.h],
      phase: i * 1.7 + 0.4,
      fade: 0, spinV: 0, spin: 0,
      layout: null,
    };
  });

  // світіння: квадрат на весь «ореол»
  const quad = gl.createVertexArray();
  gl.bindVertexArray(quad);
  const qb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, qb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // сніг: кожна сніжинка — 4 випадкові числа, рух рахує шейдер
  const FLAKES = reduceMotion ? 0 : (coarse ? 260 : 520);
  const snowVao = gl.createVertexArray();
  gl.bindVertexArray(snowVao);
  const seeds = new Float32Array(FLAKES * 4);
  let rs = 20261220;
  const rnd = () => (rs = (rs * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < FLAKES; i++) { seeds[i * 4] = rnd(); seeds[i * 4 + 1] = rnd(); seeds[i * 4 + 2] = rnd(); seeds[i * 4 + 3] = rnd(); }
  const sb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, sb);
  gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  /* ----- слово «БУРШТИН» позаду каменів (режим glass) ----- */
  const wordMode = root.dataset.word || 'glass';
  const wordStyle = new URLSearchParams(location.search).get('wstyle') === 'glow' ? 1 : 0;
  const wordEl = hero.querySelector('.hero-word .w-base');
  const useWord = wordMode === 'glass' && !!wordEl;
  const wordTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, wordTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  let wordReady = false, wordTop0 = 0, wordShift = 0, wordTimer = 0;
  const wc = document.createElement('canvas');
  const wctx = wc.getContext('2d');
  function buildWord() {
    if (!useWord) return;
    const wcs = getComputedStyle(wordEl);
    const FONT_TEST = `${wcs.fontWeight} 64px ${wcs.fontFamily}`;
    if (document.fonts && !document.fonts.check(FONT_TEST) && !buildWord.waited) {
      buildWord.waited = true;
      document.fonts.load(FONT_TEST).finally(buildWord);
      return;
    }
    const r = wordEl.getBoundingClientRect();
    if (!r.width) return;
    const fs = parseFloat(wcs.fontSize);
    const ls = parseFloat(wcs.letterSpacing) || 0;
    const s = Math.min(window.devicePixelRatio || 1, 1.5);
    wc.width = Math.round(W * s); wc.height = Math.round(H * s);
    const T = wordEl.textContent.trim();
    wctx.globalCompositeOperation = 'source-over';
    wctx.filter = 'none';
    wctx.fillStyle = '#000';
    wctx.fillRect(0, 0, wc.width, wc.height);
    wctx.font = `${wcs.fontWeight} ${fs * s}px ${wcs.fontFamily}`;
    if ('letterSpacing' in wctx) wctx.letterSpacing = `${ls * s}px`;
    wctx.textAlign = 'center';
    wctx.textBaseline = 'alphabetic';
    const m = wctx.measureText(T);
    const cx = (r.left - heroRect.left + r.width / 2) * s;
    const cy = (r.top - heroRect.top + r.height / 2) * s;
    const y = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    wctx.globalCompositeOperation = 'lighter';
    // B: м'яке розмите світіння, R: заливка, G: контур
    wctx.filter = `blur(${Math.round(fs * s * 0.07)}px)`;
    wctx.fillStyle = '#0000ff';
    wctx.fillText(T, cx, y);
    wctx.filter = 'none';
    wctx.fillStyle = '#ff0000';
    wctx.fillText(T, cx, y);
    // G: контур лише по зовнішньому краю літер (strokeText малює й внутрішні лінії шрифту)
    const tc = buildWord.tc || (buildWord.tc = document.createElement('canvas'));
    tc.width = wc.width; tc.height = wc.height;
    const t = tc.getContext('2d');
    t.font = wctx.font;
    if ('letterSpacing' in t) t.letterSpacing = wctx.letterSpacing;
    t.textAlign = 'center'; t.textBaseline = 'alphabetic';
    t.fillStyle = '#fff';
    const lw = Math.max(1.1 * s, fs * s * 0.0062);
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; t.fillText(T, cx + Math.cos(a) * lw, y + Math.sin(a) * lw); }
    t.globalCompositeOperation = 'destination-out';
    t.fillText(T, cx, y);
    t.globalCompositeOperation = 'source-in';
    t.fillStyle = '#00ff00';
    t.fillRect(0, 0, tc.width, tc.height);
    wctx.drawImage(tc, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, wordTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, wc);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    wordTop0 = r.top - heroRect.top;
    wordShift = 0;
    wordReady = true;
  }
  function trackWord() {
    if (!wordReady) return;
    const r = wordEl.getBoundingClientRect();
    wordShift = (r.top - heroRect.top - wordTop0) / Math.max(1, H);
  }

  /* ----- розміри та розкладка ----- */
  const FOV = 30 * Math.PI / 180, CAMZ = 6, TAN = Math.tan(FOV / 2);
  let W = 1, H = 1, dpr = 1, maxDpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.75 : 2);
  let proj = m4.ident();
  const view = m4.trans(0, 0, -CAMZ);
  let heroRect = hero.getBoundingClientRect();

  function measure() {
    heroRect = hero.getBoundingClientRect();
    W = Math.max(1, Math.round(heroRect.width));
    H = Math.max(1, Math.round(heroRect.height));
    resizeCanvas();
    proj = m4.persp(FOV, W / H, 0.1, 50);
    for (const s of stones) {
      const r = s.slot.getBoundingClientRect();
      const cs = getComputedStyle(s.slot);
      const z = parseFloat(cs.getPropertyValue('--z')) || 0;
      const tilt = (parseFloat(cs.getPropertyValue('--tilt')) || 0) * Math.PI / 180;
      const blur = parseFloat(cs.getPropertyValue('--blur')) || 0;
      const unit = 2 * (CAMZ - z) * TAN / H; // світових одиниць на піксель на цій глибині
      const cx = r.left - heroRect.left + r.width / 2, cy = r.top - heroRect.top + r.height / 2;
      // висота слота = висота каменя; ширину беремо з пропорцій фото
      const hWorld = r.height * unit;
      s.layout = {
        x: (cx - W / 2) * unit, y: (H / 2 - cy) * unit, z, tilt, blur,
        w: hWorld * s.asp, h: hWorld, unit,
        depth: hWorld * Math.min(1, s.asp) * (s.name === 'main' ? 0.4 : 0.3),
      };
    }
    if (useWord) { clearTimeout(wordTimer); wordTimer = setTimeout(buildWord, wordReady ? 180 : 0); }
  }
  function resizeCanvas() {
    const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  }
  dpr = maxDpr;
  measure();
  const ro = new ResizeObserver(() => measure());
  ro.observe(hero);
  window.addEventListener('resize', measure);
  window.addEventListener('az:wordfit', () => { if (useWord) { clearTimeout(wordTimer); wordTimer = setTimeout(buildWord, 30); } });
  document.fonts && document.fonts.ready.then(measure);

  /* ----- взаємодія ----- */
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let drag = null;
  if (!reduceMotion) {
    window.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      pointer.tx = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
      pointer.ty = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1);
    }, { passive: true });
    // нахил телефона (Android дає його без запиту)
    window.addEventListener('deviceorientation', e => {
      if (e.gamma == null) return;
      pointer.tx = clamp(e.gamma / 28, -1, 1);
      pointer.ty = clamp((e.beta - 40) / 30, -1, 1);
    }, { passive: true });
    // потягнути камінь: на ПК мишкою, на телефоні горизонтальним свайпом (вертикальний гортає сторінку)
    const grab = hero.querySelector('.hero-grab') || canvas;
    grab.addEventListener('pointerdown', e => {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, last: e.clientX, t: performance.now(), active: e.pointerType !== 'touch' };
      if (drag.active) grab.setPointerCapture(e.pointerId);
    });
    grab.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.active) {
        const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
        if (dy > 8 && dy > dx) { drag = null; return; }
        if (dx > 8) { drag.active = true; try { grab.setPointerCapture(e.pointerId); } catch (_) {} }
        else return;
      }
      const dx = e.clientX - drag.last;
      drag.last = e.clientX;
      const main = stones[0];
      main.spin += dx * 0.0065;
      main.spinV = dx * 0.0065;
      hero.classList.add('was-dragged');
    });
    const end = e => { if (drag && e.pointerId === drag.id) drag = null; };
    grab.addEventListener('pointerup', end);
    grab.addEventListener('pointercancel', end);
  }

  /* ----- видимість і продуктивність ----- */
  let visible = true, running = true;
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) kick(); }, { threshold: 0 }).observe(hero);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });

  let frames = 0, slowFrames = 0, lastT = performance.now(), t0 = lastT, raf = 0;
  function kick() { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); } }

  gl.clearColor(0, 0, 0, 0);

  function drawStone(s, time, scroll) {
    const L = s.layout; if (!L) return;
    const idle = reduceMotion ? 0 : 1;
    const isMain = s.name === 'main';
    // м'яке «пружинне» повернення після перетягування
    if (!drag || stones[0] !== s) {
      s.spinV *= 0.94;
      s.spin += s.spinV;
      s.spin *= 0.965;
    }
    const k = isMain ? 1 : (L.z < 0 ? 0.6 : 0.9);
    const ry = Math.sin(time * 0.33 + s.phase) * 0.42 * idle + pointer.x * 0.5 * k + s.spin;
    const rx = Math.sin(time * 0.27 + s.phase * 1.3) * 0.14 * idle - pointer.y * 0.28 * k;
    const bob = Math.sin(time * 0.62 + s.phase) * 0.018 * L.h * idle;
    // паралакс під час гортання: ближчі камені їдуть швидше
    const par = scroll * L.unit * H * (isMain ? 0.42 : (L.z < 0 ? 0.25 : 0.7));
    const intro = smooth(clamp(s.fade, 0, 1));
    const sc = lerp(0.86, 1, intro);
    const model = m4.mul(
      m4.trans(L.x + pointer.x * 0.06 * k * L.h * 0.3, L.y + bob + par, L.z),
      m4.mul(m4.rz(L.tilt + (1 - intro) * 0.25), m4.mul(m4.rx(rx), m4.mul(m4.ry(ry), m4.scale(sc))))
    );
    const u = stoneProg.u;
    gl.uniformMatrix4fv(u.uModel, false, model);
    gl.uniform2f(u.uSize, L.w, L.h);
    gl.uniform2f(u.uTexel, s.texel[0], s.texel[1]);
    gl.uniform1f(u.uDepth, L.depth);
    gl.uniform1f(u.uBias, L.blur);
    gl.uniform1f(u.uFade, intro);
    gl.uniform1f(u.uGlow, isMain ? 0.75 : 0.45);
    gl.uniform1f(u.uSpec, L.blur > 0.5 ? 0.35 : 1);
    gl.uniform1f(u.uExposure, isMain ? 1.08 : 1.0);
    const sweepPeriod = 7.5;
    const st = ((time + s.phase * 2.1) % sweepPeriod) / sweepPeriod;
    gl.uniform1f(u.uSweep, reduceMotion ? -9 : lerp(-0.6, 2.2, st));
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.color); gl.uniform1i(u.uColor, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, s.height); gl.uniform1i(u.uHeight, 1);
    gl.bindVertexArray(s.mesh.vao);
    // спершу тильний бік, потім лицьовий
    gl.frontFace(gl.CW);
    gl.uniform1f(u.uSide, -1);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 4);
    gl.drawElements(gl.TRIANGLES, s.mesh.count, gl.UNSIGNED_INT, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.frontFace(gl.CCW);
    gl.uniform1f(u.uSide, 1);
    gl.drawElements(gl.TRIANGLES, s.mesh.count, gl.UNSIGNED_INT, 0);
    s.screen = { par };
  }

  function frame(now) {
    raf = 0;
    if (!visible || document.hidden) return;
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    const time = (now - t0) / 1000;

    // адаптивна якість: якщо кадри повільні, знижуємо роздільність
    frames++;
    if (dt > 0.026) slowFrames++;
    if (frames % 90 === 0) {
      if (slowFrames > 30 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); resizeCanvas(); }
      slowFrames = 0;
    }

    pointer.x = lerp(pointer.x, pointer.tx, 1 - Math.pow(0.002, dt));
    pointer.y = lerp(pointer.y, pointer.ty, 1 - Math.pow(0.002, dt));
    const scroll = clamp(-heroRect.top / Math.max(1, H), 0, 1.2);
    if (scroll !== frame.lastScroll) { frame.lastScroll = scroll; trackWord(); }

    stones.forEach((s, i) => { if (time > 0.15 + i * 0.22) s.fade = Math.min(1, s.fade + dt / (reduceMotion ? 0.01 : 1.4)); });

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // ореоли
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(glowProg.p);
    gl.uniformMatrix4fv(glowProg.u.uProj, false, proj);
    gl.bindVertexArray(quad);
    for (const s of stones) {
      const L = s.layout; if (!L) continue;
      const isMain = s.name === 'main';
      const par = scroll * L.unit * H * (isMain ? 0.42 : (L.z < 0 ? 0.25 : 0.7));
      const pulse = 1 + Math.sin(time * 0.8 + s.phase) * 0.06 * (reduceMotion ? 0 : 1);
      const intro = smooth(clamp(s.fade, 0, 1));
      gl.uniform3f(glowProg.u.uCenter, L.x, L.y + par, L.z - CAMZ - L.depth);
      const R = Math.max(L.w, L.h) * (isMain ? 0.95 : 0.8);
      gl.uniform2f(glowProg.u.uRadius, R * 1.05, R);
      gl.uniform3f(glowProg.u.uColor, 1.0, 0.52, 0.12);
      gl.uniform1f(glowProg.u.uIntensity, (isMain ? 0.6 : 0.32) * pulse * intro);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // слово позаду каменів
    if (wordReady) {
      const main = stones.find(s => s.name === 'main');
      const L = main && main.layout;
      const sx = canvas.width / W, sy = canvas.height / H;
      const mx = L ? W / 2 + L.x / L.unit : W / 2, my = L ? H / 2 - (L.y + scroll * L.unit * H * 0.42) / L.unit : H / 2;
      gl.useProgram(wordProg.p);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, wordTex);
      gl.uniform1i(wordProg.u.uWord, 2);
      gl.uniform2f(wordProg.u.uRes, canvas.width, canvas.height);
      gl.uniform2f(wordProg.u.uLit, (mx + pointer.x * W * 0.08) * sx, canvas.height - (my + pointer.y * H * 0.05) * sy);
      gl.uniform1f(wordProg.u.uFade, smooth(clamp((time - 0.2) / 1.8, 0, 1)));
      gl.uniform1f(wordProg.u.uShift, wordShift);
      gl.uniform1f(wordProg.u.uBreath, reduceMotion ? 1 : 0.8 + 0.2 * Math.sin(time * 0.9));
      gl.bindVertexArray(quad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // камені: від дальніх до ближчих
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(stoneProg.p);
    gl.uniformMatrix4fv(stoneProg.u.uProj, false, proj);
    gl.uniformMatrix4fv(stoneProg.u.uView, false, view);
    const lx = -0.55 + pointer.x * 0.6, ly = 0.62 - pointer.y * 0.5;
    gl.uniform3f(stoneProg.u.uLight, lx, ly, 0.75);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, wordTex);
    gl.uniform1i(stoneProg.u.uWord, 2);
    gl.uniform2f(stoneProg.u.uRes, canvas.width, canvas.height);
    gl.uniform1f(stoneProg.u.uWordOn, wordReady ? smooth(clamp((time - 0.2) / 1.8, 0, 1)) : 0);
    gl.uniform1f(stoneProg.u.uShift, wordShift);
    gl.uniform1f(stoneProg.u.uWordStyle, wordStyle);
    const order = [...stones].sort((a, b) => (a.layout ? a.layout.z : 0) - (b.layout ? b.layout.z : 0));
    for (const s of order) drawStone(s, time, scroll);
    gl.disable(gl.CULL_FACE);

    // сніг
    if (FLAKES) {
      gl.depthMask(false);
      gl.useProgram(snowProg.p);
      const u = snowProg.u;
      gl.uniformMatrix4fv(u.uProj, false, proj);
      gl.uniformMatrix4fv(u.uView, false, view);
      gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uScale, (canvas.height) / (2 * TAN));
      gl.uniform1f(u.uCamZ, CAMZ);
      gl.uniform1f(u.uTan, TAN);
      gl.uniform1f(u.uAspect, W / H);
      gl.uniform1f(u.uScroll, scroll * 0.35);
      gl.uniform1f(u.uFade, smooth(clamp(time / 2.2, 0, 1)));
      gl.bindVertexArray(snowVao);
      gl.drawArrays(gl.POINTS, 0, FLAKES);
      gl.depthMask(true);
    }
    gl.bindVertexArray(null);

    if (!readySent) sendReady(true);
    // світло для слова позаду
    if (frames % 3 === 0) {
      hero.style.setProperty('--lx', (50 + pointer.x * 7).toFixed(2) + '%');
      hero.style.setProperty('--ly', (50 + pointer.y * 6).toFixed(2) + '%');
    }
    if (running) raf = requestAnimationFrame(frame);
  }

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; fail('context lost'); });
  window.addEventListener('scroll', () => { heroRect = hero.getBoundingClientRect(); trackWord(); if (visible) kick(); }, { passive: true });
  kick();
}

start().catch(fail);
