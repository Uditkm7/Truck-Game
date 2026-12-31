// Highway Dhaba 3D — True 360° Open-World Indian Plains & Highway Grid Engine (Pure WebGL 1.0 PBR)
// Features:
// • Zero blocking mountains — drive ANYWHERE in 360° (roads, villages, open plains, full U-turns & return trips!)
// • Infinite N-S & E-W Indian Highway Grid with crossroads, glowing streetlamps, Dhabas & Petrol Pumps
// • Real bicycle-model steering + reverse + off-road dust physics + soft landmark collision
// • Indian Traffic Pool (Trucks, State Express Buses, 3-Wheeler Autos, Sedans) with horn-yield smart AI
// • Dynamic Resolution Scaling (DRS), 3-tier LOD, State Cache, Zero-GC frame loop, Lightning & Audio FX

(function () {
  'use strict';

  // ---------------- Math Helpers (Column-Major Mat4) ----------------
  const M4 = {
    create() {
      const m = new Float32Array(16);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },
    mul(out, a, b) {
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      for (let i = 0; i < 4; i++) {
        const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
        out[i * 4]     = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
        out[i * 4 + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
        out[i * 4 + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
        out[i * 4 + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
      }
      return out;
    },
    perspective(out, fovyRad, aspect, near, far) {
      const f = 1.0 / Math.tan(fovyRad * 0.5);
      const nf = 1.0 / (near - far);
      out.fill(0);
      out[0] = f / aspect;
      out[5] = f;
      out[10] = (far + near) * nf;
      out[11] = -1;
      out[14] = (2 * far * near) * nf;
      return out;
    },
    lookAt(out, ex, ey, ez, cx, cy, cz, ux, uy, uz) {
      let zx = ex - cx, zy = ey - cy, zz = ez - cz;
      let zl = Math.hypot(zx, zy, zz) || 1;
      zx /= zl; zy /= zl; zz /= zl;
      let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
      let xl = Math.hypot(xx, xy, xz) || 1;
      xx /= xl; xy /= xl; xz /= xl;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
      out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
      out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
      out[12] = -(xx * ex + xy * ey + xz * ez);
      out[13] = -(yx * ex + yy * ey + yz * ez);
      out[14] = -(zx * ex + zy * ey + zz * ez);
      out[15] = 1;
      return out;
    },
    trs(out, x, y, z, rx, ry, rz, sx, sy, sz) {
      const cx = Math.cos(rx), sxr = Math.sin(rx);
      const cy = Math.cos(ry), syr = Math.sin(ry);
      const cz = Math.cos(rz), szr = Math.sin(rz);
      out[0] = (cy * cz + syr * sxr * szr) * sx;
      out[1] = (cx * szr) * sx;
      out[2] = (-syr * cz + cy * sxr * szr) * sx;
      out[3] = 0;
      out[4] = (-cy * szr + syr * sxr * cz) * sy;
      out[5] = (cx * cz) * sy;
      out[6] = (syr * szr + cy * sxr * cz) * sy;
      out[7] = 0;
      out[8] = (syr * cx) * sz;
      out[9] = (-sxr) * sz;
      out[10] = (cy * cx) * sz;
      out[11] = 0;
      out[12] = x; out[13] = y; out[14] = z; out[15] = 1;
      return out;
    },
    normalFromMat4(out3, m) {
      const a00 = m[0], a01 = m[1], a02 = m[2];
      const a10 = m[4], a11 = m[5], a12 = m[6];
      const a20 = m[8], a21 = m[9], a22 = m[10];
      const b01 = a22 * a11 - a12 * a21;
      const b11 = -a22 * a10 + a12 * a20;
      const b21 = a21 * a10 - a11 * a20;
      let det = a00 * b01 + a01 * b11 + a02 * b21;
      if (Math.abs(det) < 1e-8) det = 1;
      const id = 1.0 / det;
      out3[0] = b01 * id;
      out3[1] = (-a22 * a01 + a02 * a21) * id;
      out3[2] = (a12 * a01 - a02 * a11) * id;
      out3[3] = b11 * id;
      out3[4] = (a22 * a00 - a02 * a20) * id;
      out3[5] = (-a12 * a00 + a02 * a10) * id;
      out3[6] = b21 * id;
      out3[7] = (-a21 * a00 + a01 * a20) * id;
      out3[8] = (a11 * a00 - a01 * a10) * id;
      return out3;
    }
  };

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerp3(out, a, b, t) {
    out[0] = lerp(a[0], b[0], t);
    out[1] = lerp(a[1], b[1], t);
    out[2] = lerp(a[2], b[2], t);
  }
  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  function lerpAngle(a, b, t) { return a + wrapAngle(b - a) * t; }
  function toWorldOut(out, ox, oy, oz, yaw, lx, ly, lz) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    out[0] = ox + lx * c + lz * s;
    out[1] = oy + ly;
    out[2] = oz - lx * s + lz * c;
    return out;
  }

  // Deterministic sector hash so landmarks persist whenever you U-turn and drive back!
  function hash2(gx, gz, salt) {
    const n = Math.sin(gx * 127.1 + gz * 311.7 + (salt || 0) * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  // ---------------- Open-World Grid Constants ----------------
  const GRID_STEP = 260;       // N-S & E-W highways every 260m
  const ROAD_W = 14.0;
  const ROAD_HALF = 7.0;
  const TILE_SIZE = 120;       // Endless ground tiling patch size
  const SEG_LEN = 65;          // Highway mesh draw segment length

  function nearestGridX(x) { return Math.round(x / GRID_STEP) * GRID_STEP; }
  function nearestGridZ(z) { return Math.round(z / GRID_STEP) * GRID_STEP; }
  function isOnRoad(x, z) {
    return Math.abs(x - nearestGridX(x)) <= ROAD_HALF || Math.abs(z - nearestGridZ(z)) <= ROAD_HALF;
  }

  // Deterministic sector cache (stores trees, huts, water tower, Dhaba/Petrol station)
  const sectorCache = new Map();
  function getSector(gx, gz) {
    const key = gx + ',' + gz;
    let s = sectorCache.get(key);
    if (s) return s;

    const baseX = gx * GRID_STEP;
    const baseZ = gz * GRID_STEP;
    const isStart = (gx === 0 && gz === 0);
    // Every sector has either a glowing Dhaba or a 24x7 Petrol Pump near the N-S highway
    const poiType = (isStart || ((Math.abs(gx + gz) % 2) === 0)) ? 'dhaba' : 'petrol';
    const poiZ = isStart ? -92 : baseZ - 92 - (hash2(gx, gz, 1) > 0.5 ? 0 : 12);
    const poiX = baseX - 16.5;
    const signIdx = Math.abs(gx * 3 + gz * 7) % 5;

    // Small village cluster inside the open plain (well clear of both highways!)
    const houses = [];
    const vx = baseX + 58 + hash2(gx, gz, 3) * 110;
    const vz = baseZ - 58 - hash2(gx, gz, 4) * 110;
    const houseCount = isStart ? 3 : (2 + Math.floor(hash2(gx, gz, 5) * 4));
    for (let i = 0; i < houseCount; i++) {
      const hx = vx + (i % 2 === 0 ? -10 : 12) + (hash2(gx, gz, 10 + i) - 0.5) * 14;
      const hz = vz - Math.floor(i / 2) * 18 + (hash2(gx, gz, 20 + i) - 0.5) * 10;
      const hw = 7.5 + hash2(gx, gz, 30 + i) * 5.0;
      const hh = 3.8 + hash2(gx, gz, 40 + i) * 3.0;
      const hd = 6.5 + hash2(gx, gz, 50 + i) * 4.5;
      houses.push({ x: hx, z: hz, w: hw, h: hh, d: hd, yaw: hash2(gx, gz, 60 + i) > 0.5 ? 0 : Math.PI * 0.5, lit: hash2(gx, gz, 70 + i) > 0.2 });
    }
    const tower = { x: vx + 22, z: vz - 6, r: 2.2 };

    // Scattered open-plain trees & low boulders (NEVER blocking roads or POIs)
    const trees = [];
    const treeCount = 16;
    for (let i = 0; i < treeCount; i++) {
      const tx = baseX + 16 + hash2(gx, gz, 100 + i) * (GRID_STEP - 32);
      const tz = baseZ - 16 - hash2(gx, gz, 130 + i) * (GRID_STEP - 32);
      if (Math.hypot(tx - poiX, tz - poiZ) < 30) continue;
      if (Math.hypot(tx - vx, tz - vz) < 30) continue;
      trees.push({
        x: tx, z: tz,
        scale: 0.9 + hash2(gx, gz, 160 + i) * 0.85,
        rot: hash2(gx, gz, 190 + i) * 6.28
      });
    }
    const boulders = [];
    for (let i = 0; i < 6; i++) {
      const bx = baseX + 20 + hash2(gx, gz, 210 + i) * (GRID_STEP - 40);
      const bz = baseZ - 20 - hash2(gx, gz, 230 + i) * (GRID_STEP - 40);
      if (Math.hypot(bx - poiX, bz - poiZ) < 28) continue;
      boulders.push({ x: bx, z: bz, s: 1.0 + hash2(gx, gz, 250 + i) * 1.4 });
    }

    s = {
      key, gx, gz, baseX, baseZ,
      poi: { type: poiType, x: poiX, z: poiZ, signIdx, visitedAt: -999 },
      houses, tower, trees, boulders
    };
    if (sectorCache.size > 40) {
      const firstKey = sectorCache.keys().next().value;
      sectorCache.delete(firstKey);
    }
    sectorCache.set(key, s);
    return s;
  }

  // ---------------- Geometry Builders ----------------
  function makeMesh(gl, pos, norm, uv, idx) {
    const m = {
      vPos: gl.createBuffer(),
      vNorm: gl.createBuffer(),
      vUv: gl.createBuffer(),
      iBuf: gl.createBuffer(),
      count: idx.length
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vPos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vNorm);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(norm), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vUv);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.iBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    return m;
  }

  function createBoxMesh(gl, w, h, d) {
    const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
    const faces = [
      { n: [0, 0, 1],  v: [[-hw,-hh, hd],[ hw,-hh, hd],[ hw, hh, hd],[-hw, hh, hd]] },
      { n: [0, 0,-1],  v: [[ hw,-hh,-hd],[-hw,-hh,-hd],[-hw, hh,-hd],[ hw, hh,-hd]] },
      { n: [ 1, 0, 0], v: [[ hw,-hh, hd],[ hw,-hh,-hd],[ hw, hh,-hd],[ hw, hh, hd]] },
      { n: [-1, 0, 0], v: [[-hw,-hh,-hd],[-hw,-hh, hd],[-hw, hh, hd],[-hw, hh,-hd]] },
      { n: [0, 1, 0],  v: [[-hw, hh, hd],[ hw, hh, hd],[ hw, hh,-hd],[-hw, hh,-hd]] },
      { n: [0,-1, 0],  v: [[-hw,-hh,-hd],[ hw,-hh,-hd],[ hw,-hh, hd],[-hw,-hh, hd]] }
    ];
    const p = [], n = [], u = [], ix = [];
    faces.forEach((f, fi) => {
      const base = fi * 4;
      f.v.forEach((pt) => { p.push(pt[0], pt[1], pt[2]); n.push(f.n[0], f.n[1], f.n[2]); });
      u.push(0, 1, 1, 1, 1, 0, 0, 0);
      ix.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
    return makeMesh(gl, p, n, u, ix);
  }

  function createQuadMesh(gl, w, h, horizontal) {
    const hw = w * 0.5, hh = h * 0.5;
    if (horizontal) {
      return makeMesh(gl,
        [-hw,0, hh,  hw,0, hh,  hw,0,-hh, -hw,0,-hh],
        [0,1,0, 0,1,0, 0,1,0, 0,1,0],
        [0,1, 1,1, 1,0, 0,0],
        [0,1,2, 0,2,3]
      );
    }
    return makeMesh(gl,
      [-hw,-hh,0,  hw,-hh,0,  hw, hh,0, -hw, hh,0],
      [0,0,1, 0,0,1, 0,0,1, 0,0,1],
      [0,1, 1,1, 1,0, 0,0],
      [0,1,2, 0,2,3]
    );
  }

  function createCylinderMesh(gl, rTop, rBot, h, segs, axisX) {
    const p = [], n = [], u = [], ix = [];
    const hh = h * 0.5;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, a = t * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      if (axisX) {
        p.push(-hh, ca * rTop, sa * rTop,  hh, ca * rBot, sa * rBot);
        n.push(0, ca, sa,  0, ca, sa);
      } else {
        p.push(ca * rTop, hh, sa * rTop,  ca * rBot, -hh, sa * rBot);
        n.push(ca, 0, sa,  ca, 0, sa);
      }
      u.push(t, 0, t, 1);
    }
    for (let i = 0; i < segs; i++) {
      const b = i * 2;
      ix.push(b, b + 1, b + 3, b, b + 3, b + 2);
    }
    return makeMesh(gl, p, n, u, ix);
  }

  function createPineTreeMesh(gl) {
    const p = [], n = [], u = [], ix = [];
    function addCone(rTop, rBot, h, yCenter, segs) {
      const base = p.length / 3, hh = h * 0.5;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs, a = t * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const jit = 1.0 + Math.sin(i * 2.7) * 0.08;
        p.push(ca * rTop, yCenter + hh, sa * rTop,  ca * rBot * jit, yCenter - hh, sa * rBot * jit);
        n.push(ca * 0.85, 0.52, sa * 0.85,  ca * 0.85, 0.35, sa * 0.85);
        u.push(t, 0, t, 1);
      }
      for (let i = 0; i < segs; i++) {
        const b = base + i * 2;
        ix.push(b, b + 1, b + 3, b, b + 3, b + 2);
      }
    }
    addCone(0.22, 0.32, 2.0, 1.0, 6);
    addCone(0.25, 2.35, 2.6, 2.8, 7);
    addCone(0.18, 1.75, 2.3, 4.5, 7);
    addCone(0.0,  1.15, 2.2, 6.1, 7);
    return makeMesh(gl, p, n, u, ix);
  }

  function createSkyCube(gl) {
    const s = 1;
    const v = [
      -s,-s,-s,  s,-s,-s,  s, s,-s, -s, s,-s,
      -s,-s, s,  s,-s, s,  s, s, s, -s, s, s
    ];
    const ix = [
      0,1,2,0,2,3, 4,5,6,4,6,7, 0,4,7,0,7,3,
      1,5,6,1,6,2, 3,2,6,3,6,7, 0,1,5,0,5,4
    ];
    const b = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    return { vBuf: b, iBuf: ib, count: ix.length };
  }

  // ---------------- Weather Moods & Quality Tiers (Linear Light Space!) ----------------
  const WEATHERS = {
    NIGHT_RAIN: {
      zenith: [0.008, 0.018, 0.055], horizon: [0.032, 0.068, 0.135], fog: [0.022, 0.045, 0.092],
      fogDensity: 0.0068, moonCol: [0.28, 0.42, 0.72], ambient: [0.062, 0.105, 0.175],
      shadowTint: [0.85, 0.96, 1.12], hiTint: [1.12, 1.01, 0.88],
      exposure: 1.18, wetness: 1.0, rain: 1.0, stars: 0.35
    },
    FOGGY_DUSK: {
      zenith: [0.05, 0.035, 0.11], horizon: [0.26, 0.12, 0.10], fog: [0.10, 0.068, 0.092],
      fogDensity: 0.0092, moonCol: [0.62, 0.36, 0.24], ambient: [0.13, 0.092, 0.125],
      shadowTint: [0.94, 0.88, 1.06], hiTint: [1.16, 0.96, 0.84],
      exposure: 1.14, wetness: 0.65, rain: 0.28, stars: 0.20
    },
    CLEAR_NIGHT: {
      zenith: [0.004, 0.010, 0.035], horizon: [0.018, 0.042, 0.095], fog: [0.012, 0.026, 0.062],
      fogDensity: 0.0042, moonCol: [0.44, 0.58, 0.90], ambient: [0.072, 0.115, 0.20],
      shadowTint: [0.88, 0.96, 1.12], hiTint: [1.08, 1.02, 0.94],
      exposure: 1.24, wetness: 0.35, rain: 0.0, stars: 1.0
    }
  };

  const QUALITY = {
    LOW:      { dprCap: 1.15, minDrs: 0.78, rainCount: 110, sprayCount: 28, beamLayers: 1, cullDist: 280, lodNear: 60, lodMid: 140 },
    BALANCED: { dprCap: 1.50, minDrs: 0.85, rainCount: 240, sprayCount: 52, beamLayers: 2, cullDist: 360, lodNear: 82, lodMid: 185 },
    HIGH:     { dprCap: 1.95, minDrs: 0.90, rainCount: 340, sprayCount: 76, beamLayers: 2, cullDist: 440, lodNear: 105, lodMid: 230 }
  };

  // ---------------- WebGL Initialization ----------------
  const canvas = document.getElementById('glCanvas');
  const glNoticeEl = document.getElementById('glNotice');
  function setGlNotice(msg) {
    if (!glNoticeEl) return;
    if (msg) { glNoticeEl.textContent = msg; glNoticeEl.style.display = 'block'; }
    else { glNoticeEl.style.display = 'none'; }
  }

  const gl =
    canvas.getContext('webgl', { antialias: true, alpha: false, depth: true, stencil: false, preserveDrawingBuffer: true }) ||
    canvas.getContext('webgl', { antialias: false, alpha: false, depth: true, stencil: false, preserveDrawingBuffer: true }) ||
    canvas.getContext('webgl', { antialias: false, alpha: false }) ||
    canvas.getContext('experimental-webgl', { antialias: false, alpha: false }) ||
    canvas.getContext('experimental-webgl');

  if (!gl) {
    document.getElementById('fallbackMsg').style.display = 'flex';
    return;
  }

  function detectRecommendedQuality() {
    let renderer = '';
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
    } catch (_) {}
    const mem = navigator.deviceMemory || 4;
    const cores = navigator.hardwareConcurrency || 4;
    const isLowGpu = /powervr|mali-4|mali-t|mali-g31|mali-g52|adreno.*(3\d\d|4\d\d|505|506|510|610)|swiftshader|llvmpipe/.test(renderer);
    const isFlagship = /adreno.*(650|660|7\d\d|8\d\d)|mali-g7[6-9]|mali-g615|mali-g710|immortalis|apple gpu|xclipse/.test(renderer);
    if (isLowGpu || mem <= 3 || cores <= 4) return 'LOW';
    if (isFlagship && mem >= 6 && cores >= 6) return 'HIGH';
    return 'BALANCED';
  }

  let shaders = null, tex = null, meshes = null;
  let pbrLoc = {}, skyLoc = {}, addLoc = {}, lineLoc = {};
  let rainPosBuf = null, rainAlphaBuf = null;
  const audio = new DhabaAudio();
  let loggedFirstFrame = false;
  let renderErrorLogged = false;
  const maxAttribs = Math.min(8, gl.getParameter(gl.MAX_VERTEX_ATTRIBS) || 4);

  const glCache = { prog: null, mesh: null, tex0: null, tex1: null };
  function resetGlCache() { glCache.prog = null; glCache.mesh = null; glCache.tex0 = null; glCache.tex1 = null; }
  function useProg(prog) {
    if (!prog) return false;
    if (glCache.prog !== prog) {
      for (let i = 0; i < maxAttribs; i++) gl.disableVertexAttribArray(i);
      gl.useProgram(prog);
      glCache.prog = prog;
      glCache.mesh = null;
    }
    return true;
  }
  function bindTex0(t) { if (glCache.tex0 !== t) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); glCache.tex0 = t; } }
  function bindTex1(t) { if (glCache.tex1 !== t) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t); glCache.tex1 = t; } }

  function cacheUniforms() {
    pbrLoc = {};
    if (shaders.pbr) {
      ['aPos','aNormal','aUv'].forEach((a) => pbrLoc[a] = gl.getAttribLocation(shaders.pbr, a));
      ['uModel','uViewProj','uNormalMat','uTex','uRoughTex','uUseTex','uUseRoughTex','uBaseColor',
       'uEmissive','uRoughness','uMetalness','uClearCoat','uWetness','uAlpha','uUvScaleX','uUvScaleY',
       'uCamPos','uMoonDir','uMoonColor','uAmbientColor','uFogColor','uFogDensity','uExposure',
       'uShadowTint','uHiTint','uTime','uHeadOrigin','uHeadDir','uHeadPower','uHeadColor','uLightning'].forEach((u) => {
        pbrLoc[u] = gl.getUniformLocation(shaders.pbr, u);
      });
      for (let i = 0; i < 4; i++) {
        pbrLoc[`uLightPos${i}`] = gl.getUniformLocation(shaders.pbr, `uLightPos[${i}]`);
        pbrLoc[`uLightCol${i}`] = gl.getUniformLocation(shaders.pbr, `uLightCol[${i}]`);
        pbrLoc[`uLightRange${i}`] = gl.getUniformLocation(shaders.pbr, `uLightRange[${i}]`);
      }
    }
    skyLoc = shaders.sky ? {
      aPos: gl.getAttribLocation(shaders.sky, 'aPos'),
      uVP: gl.getUniformLocation(shaders.sky, 'uViewProjNoTrans'),
      uZenith: gl.getUniformLocation(shaders.sky, 'uZenithColor'),
      uHorizon: gl.getUniformLocation(shaders.sky, 'uHorizonColor'),
      uMoonDir: gl.getUniformLocation(shaders.sky, 'uMoonDir'),
      uMoonCol: gl.getUniformLocation(shaders.sky, 'uMoonColor'),
      uStars: gl.getUniformLocation(shaders.sky, 'uStarVis'),
      uTime: gl.getUniformLocation(shaders.sky, 'uTime'),
      uExp: gl.getUniformLocation(shaders.sky, 'uExposure'),
      uLightning: gl.getUniformLocation(shaders.sky, 'uLightning')
    } : {};
    addLoc = shaders.add ? {
      aPos: gl.getAttribLocation(shaders.add, 'aPos'),
      aUv: gl.getAttribLocation(shaders.add, 'aUv'),
      uModel: gl.getUniformLocation(shaders.add, 'uModel'),
      uVP: gl.getUniformLocation(shaders.add, 'uViewProj'),
      uTex: gl.getUniformLocation(shaders.add, 'uTex'),
      uUseTex: gl.getUniformLocation(shaders.add, 'uUseTex'),
      uColor: gl.getUniformLocation(shaders.add, 'uColor'),
      uAlpha: gl.getUniformLocation(shaders.add, 'uAlpha'),
      uFadePow: gl.getUniformLocation(shaders.add, 'uFadePow')
    } : {};
    lineLoc = shaders.line ? {
      aPos: gl.getAttribLocation(shaders.line, 'aPos'),
      aAlpha: gl.getAttribLocation(shaders.line, 'aAlpha'),
      uVP: gl.getUniformLocation(shaders.line, 'uViewProj'),
      uColor: gl.getUniformLocation(shaders.line, 'uColor'),
      uGlobalAlpha: gl.getUniformLocation(shaders.line, 'uGlobalAlpha')
    } : {};
  }

  function initGpuResources() {
    resetGlCache();
    try {
      shaders = DhabaShaders.createAll(gl);
      if (!shaders.pbr) {
        setGlNotice('Shader error: ' + ((shaders.errors && shaders.errors.join(' | ')) || 'PBR missing'));
      } else {
        setGlNotice('');
      }
      tex = DhabaTextures.createAll(gl);
      meshes = {
        box: createBoxMesh(gl, 1, 1, 1),
        quadV: createQuadMesh(gl, 1, 1, false),
        quadH: createQuadMesh(gl, 1, 1, true),
        wheel: createCylinderMesh(gl, 0.56, 0.56, 0.34, 12, true),
        pole: createCylinderMesh(gl, 0.09, 0.12, 1.0, 6, false),
        tank: createCylinderMesh(gl, 2.2, 2.2, 3.2, 10, false),
        pine: createPineTreeMesh(gl),
        sky: createSkyCube(gl)
      };
      cacheUniforms();
      rainPosBuf = gl.createBuffer();
      rainAlphaBuf = gl.createBuffer();
      loggedFirstFrame = false;
    } catch (e) {
      console.error('initGpuResources failed:', e && (e.stack || e.message || e));
      setGlNotice('3D Init Error: ' + (e && e.message ? e.message : String(e)));
    }
  }

  let contextLost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); contextLost = true; setGlNotice('Restoring 3D graphics...');
  }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false; setGlNotice(''); initGpuResources(); resize();
  }, false);

  initGpuResources();

  // ---------------- Pre-Allocated Zero-GC Buffers & Constants ----------------
  const matProj = M4.create(), matView = M4.create(), matVP = M4.create(), matVPNoTrans = M4.create();
  const viewNoT = new Float32Array(16), matModel = M4.create(), matNorm = new Float32Array(9);
  const tmpW = new Float32Array(3), camPos = new Float32Array(3), lookAt = new Float32Array(3);
  const headOrig = new Float32Array(3), headFwd = new Float32Array(3);
  const moonDir = new Float32Array([0.32, 0.42, -0.84]);
  const lightPos = new Float32Array(12), lightCol = new Float32Array(12), lightRange = new Float32Array(4);
  const sortedOnBuf = [];

  const C_WHITE = [1, 1, 1], C_BLACK = [0, 0, 0], C_ZERO = [0, 0, 0];
  const C_CHASSIS = [0.07, 0.08, 0.10], C_TARP = [0.82, 0.86, 0.88], C_GOLD_TRIM = [0.78, 0.44, 0.08];
  const C_ROOF = [0.86, 0.50, 0.10], C_CHROME = [0.82, 0.86, 0.90], C_GLASS = [0.04, 0.08, 0.14];
  const C_MIRROR = [0.10, 0.11, 0.13], C_WHEEL = [0.06, 0.065, 0.08], C_AMB_EM = [3.0, 1.45, 0.28];
  const C_AMB_COL = [1, 0.78, 0.26], C_HEAD_COL = [1, 0.96, 0.88], C_TAIL_COL = [1, 0.14, 0.08];
  const C_HEAD_HI = [4.5, 4.0, 2.8], C_HEAD_LO = [2.6, 2.25, 1.6], C_HEAD_TRF = [4.2, 3.7, 2.6];
  const C_TAIL_NORM = [2.6, 0.14, 0.06], C_TAIL_BRAKE = [6.0, 0.36, 0.12];
  const C_PLATE_EM = [1.4, 1.25, 0.95], C_MUDFLAP = [0.06, 0.06, 0.07];
  const C_PLAYER_CAB = [0.68, 0.10, 0.09], C_PARKED_CAB = [0.12, 0.28, 0.38];
  const C_PLAIN = [0.85, 0.90, 0.84], C_ROAD_CROSS = [0.14, 0.15, 0.17], C_MARKING = [0.88, 0.90, 0.92];
  const C_PINE = [0.08, 0.18, 0.12], C_BOULDER = [0.22, 0.24, 0.27], C_POLE = [0.18, 0.21, 0.26];
  const C_LAMP_EM = [4.6, 2.5, 0.75], C_BAY = [0.12, 0.13, 0.16], C_BLD = [0.22, 0.13, 0.09];
  const C_AWN = [0.46, 0.20, 0.08], C_WIN_EM = [3.4, 1.75, 0.48], C_SIGN_EM = [1.35, 0.92, 0.38];
  const C_HOUSE = [0.28, 0.26, 0.24], C_TOWER = [0.32, 0.34, 0.38];
  const C_PETROL_RED = [0.76, 0.12, 0.10], C_PETROL_WHT = [0.88, 0.90, 0.94], C_PETROL_EM = [2.8, 2.5, 2.1];
  const C_BEAM = [1.0, 0.90, 0.68], C_REFL_RED = [1.0, 0.14, 0.06], C_REFL_WHT = [0.95, 0.92, 0.82];
  const C_REFL_AMB = [1.0, 0.58, 0.18], C_HALO_AMB = [1.0, 0.68, 0.24], C_GREEN_BAY = [0.18, 1.0, 0.64];
  const C_SPRAY = [0.68, 0.78, 0.90], C_DUST = [0.42, 0.35, 0.26], C_SMOKE = [0.24, 0.27, 0.32];
  const C_BUS_WIN = [2.8, 1.85, 0.72], C_BUS_ROUTE = [2.9, 1.35, 0.22], C_BUS_STRIPE = [0.92, 0.72, 0.18];
  const C_AUTO_GREEN = [0.08, 0.42, 0.18], C_AUTO_YELLOW = [0.92, 0.72, 0.10];

  const WHEEL_OFFSETS = [
    [-1.12, 0.56, -2.25, 1], [1.12, 0.56, -2.25, 1],
    [-1.12, 0.56,  0.95, 0], [1.12, 0.56,  0.95, 0],
    [-1.12, 0.56,  2.22, 0], [1.12, 0.56,  2.22, 0]
  ];
  const SEDAN_WHEELS = [[-0.92,0.38,-1.35],[0.92,0.38,-1.35],[-0.92,0.38,1.35],[0.92,0.38,1.35]];
  const BUS_WHEELS = [[-1.18,0.56,-2.75],[1.18,0.56,-2.75],[-1.18,0.56,2.45],[1.18,0.56,2.45]];
  const AUTO_WHEELS = [[0,0.30,-1.18],[-0.62,0.30,0.88],[0.62,0.30,0.88]];

  const PAINT_PRESETS = {
    crimson: [0.68, 0.10, 0.09], indigo: [0.10, 0.24, 0.68],
    emerald: [0.08, 0.46, 0.28], saffron: [0.86, 0.46, 0.08], stealth: [0.11, 0.14, 0.19]
  };
  const BEAM_PRESETS = {
    halogen: [1.0, 0.92, 0.72], crystal: [0.92, 0.97, 1.0], amber: [1.0, 0.72, 0.26]
  };
  const ENGINE_PRESETS = {
    stock:   { maxSpeed: 32.0, accel: 1.0 },
    turbo:   { maxSpeed: 36.0, accel: 1.18 },
    express: { maxSpeed: 40.5, accel: 1.34 }
  };
  const PLAYER_MASS = 8500;
  const VEHICLE_SPECS = {
    bus:   { mass: 11000, hitRad: 3.5 },
    truck: { mass: 9000,  hitRad: 3.2 },
    sedan: { mass: 1400,  hitRad: 2.55 },
    auto:  { mass: 650,   hitRad: 2.05 }
  };
  // 6-speed heavy diesel gearbox ratios (speeds in m/s at redline = 1.0 RPM)
  const GEAR_TOP_MS = [0, 7.2, 12.2, 17.8, 23.8, 29.8, 36.5];

  // ---------------- Open-World State ----------------
  const recommendedQ = detectRecommendedQuality();
  const state = {
    mode: 'MENU', gameOverReason: '',
    x: -3.2, z: -18, yaw: 0, camYaw: 0,
    vx: 0, vz: -12, angVel: 0,
    speed: 12, vLat: 0, slipIntensity: 0, driftAcc: 0,
    gearNum: 2, rpmNorm: 0.42, shiftTimer: 0,
    accelLong: 0, accelLat: 0,
    susp: [0, 0, 0, 0], suspV: [0, 0, 0, 0],
    surfaceLabel: 'WET',
    steerAngle: 0, wheelSpin: 0,
    pitch: 0, roll: 0, bounce: 0, bounceV: 0, shake: 0,
    dist: 0, onRoad: true,
    fuel: 100, health: 100, score: 0, combo: 1, dhabasVisited: 0, bestDistKm: 0,
    coins: 0, coinDistAcc: 0, paintKey: 'crimson', beamTintKey: 'halogen', engineKey: 'stock',
    highBeam: true, cameraMode: 0, weatherKey: 'NIGHT_RAIN', qualityKey: recommendedQ,
    soundOn: true, hapticsOn: true, flashTimer: 0,
    bannerText: '', bannerTimer: 0, hazardText: '', time: 0, lastTelTime: 0, lastHornBonusTime: -10,
    lastGear: 'N', prevBrake: false, rumbleActive: false, exhaustTimer: 0,
    lightning: 0, lightningCooldown: 7.5, thunderTimer: -1, thunderIntensity: 0.7,
    autoDrs: true, drsScale: 1.0, emaFrameMs: 16.6, currentFps: 60,
    framesInWindow: 0, fpsWindowStart: performance.now(), lastDrsAdjust: 0,
    engineStartMs: performance.now()
  };
  const input = { left: false, right: false, gas: false, brake: false, horn: false, tilt: 0, useTilt: false, wheel: 0, useWheel: false };

  const curW = {
    zenith: new Float32Array(WEATHERS.NIGHT_RAIN.zenith),
    horizon: new Float32Array(WEATHERS.NIGHT_RAIN.horizon),
    fog: new Float32Array(WEATHERS.NIGHT_RAIN.fog),
    fogDensity: WEATHERS.NIGHT_RAIN.fogDensity,
    moonCol: new Float32Array(WEATHERS.NIGHT_RAIN.moonCol),
    ambient: new Float32Array(WEATHERS.NIGHT_RAIN.ambient),
    shadowTint: new Float32Array(WEATHERS.NIGHT_RAIN.shadowTint),
    hiTint: new Float32Array(WEATHERS.NIGHT_RAIN.hiTint),
    exposure: WEATHERS.NIGHT_RAIN.exposure,
    wetness: WEATHERS.NIGHT_RAIN.wetness,
    rain: WEATHERS.NIGHT_RAIN.rain,
    stars: WEATHERS.NIGHT_RAIN.stars
  };

  // ---------------- Open-World Cross-Grid AI Traffic (N-S & E-W Highways!) ----------------
  const traffic = [];
  const vehicleColors = [
    [0.14, 0.42, 0.72], [0.82, 0.56, 0.12], [0.16, 0.58, 0.42],
    [0.72, 0.16, 0.18], [0.78, 0.82, 0.88], [0.64, 0.28, 0.14],
    [0.12, 0.36, 0.62], [0.78, 0.18, 0.12], [0.22, 0.48, 0.34], [0.74, 0.52, 0.16]
  ];
  const trafficTypes = ['truck', 'bus', 'auto', 'sedan', 'truck', 'bus', 'sedan', 'auto', 'truck', 'sedan'];

  function spawnTrafficVehicle(v, initial) {
    const axis = v.id < 6 ? 'z' : 'x'; // 6 on N-S highways, 4 on E-W highways
    const dir = (v.id % 2 === 0) ? -1 : 1; // -1 = North/West, +1 = South/East
    const baseLane = (axis === 'z')
      ? (dir === -1 ? -3.3 : 3.3)
      : (dir === -1 ? 3.3 : -3.3);
    const baseSpeed = v.type === 'auto' ? 8.2 : (v.type === 'bus' ? 14.5 : (v.type === 'truck' ? 11.8 : 16.5));
    v.axis = axis;
    v.dir = dir;
    v.baseLane = baseLane;
    v.laneOffset = baseLane;
    v.speed = baseSpeed;
    v.yaw = axis === 'z' ? (dir === -1 ? 0 : Math.PI) : (dir === -1 ? Math.PI * 0.5 : -Math.PI * 0.5);
    const spec = VEHICLE_SPECS[v.type] || VEHICLE_SPECS.sedan;
    v.mass = spec.mass;
    v.hitRad = spec.hitRad;
    v.vx = -Math.sin(v.yaw) * baseSpeed;
    v.vz = -Math.cos(v.yaw) * baseSpeed;
    v.angVel = 0;
    v.hitTimer = 0;
    v.yieldTimer = 0; v.yielded = false; v.whooshed = false; v.passed = false; v.dipperFlash = 0;

    if (axis === 'z') {
      v.x = nearestGridX(state.x) + baseLane;
      const distOff = initial ? (60 + v.id * 48) : (165 + Math.random() * 140);
      v.z = state.z + (Math.random() < 0.65 ? -1 : 1) * distOff;
    } else {
      v.z = nearestGridZ(state.z) + baseLane;
      const distOff = initial ? ((v.id - 5) * 65 - 120) : (160 + Math.random() * 130);
      v.x = state.x + (Math.random() < 0.5 ? -1 : 1) * distOff;
    }
  }
  for (let i = 0; i < 10; i++) {
    const spec = VEHICLE_SPECS[trafficTypes[i]] || VEHICLE_SPECS.sedan;
    const v = {
      id: i, type: trafficTypes[i], isTruck: trafficTypes[i] === 'truck' || trafficTypes[i] === 'bus',
      mass: spec.mass, hitRad: spec.hitRad,
      axis: 'z', dir: -1, x: 0, z: 0, vx: 0, vz: 0, angVel: 0, hitTimer: 0,
      yaw: 0, baseLane: -3.3, laneOffset: -3.3, speed: 12,
      col: vehicleColors[i % vehicleColors.length],
      yieldTimer: 0, yielded: false, whooshed: false, passed: false, dipperFlash: 0
    };
    spawnTrafficVehicle(v, true);
    traffic.push(v);
  }

  // Rain & Particle Pools
  const MAX_RAIN = 340;
  const rainData = [];
  const rainPosArr = new Float32Array(MAX_RAIN * 6);
  const rainAlphaArr = new Float32Array(MAX_RAIN * 2);
  for (let i = 0; i < MAX_RAIN; i++) {
    rainData.push({ ox: (Math.random() - 0.5) * 34, oy: Math.random() * 18, oz: (Math.random() - 0.5) * 42, spd: 22 + Math.random() * 10 });
  }
  const MAX_SPRAY = 76;
  const sprayPool = [];
  for (let i = 0; i < MAX_SPRAY; i++) {
    sprayPool.push({ active: false, kind: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.55, size: 0.5 });
  }
  let sprayCursor = 0;

  function spawnParticle(kind, x, y, z, vx, vy, vz, maxLife, size) {
    const sp = sprayPool[sprayCursor % MAX_SPRAY];
    sprayCursor++;
    sp.active = true; sp.kind = kind;
    sp.x = x; sp.y = y; sp.z = z;
    sp.vx = vx; sp.vy = vy; sp.vz = vz;
    sp.life = 0; sp.maxLife = maxLife; sp.size = size;
  }

  // ---------------- Native Bridge Helpers ----------------
  function callAndroid(method, ...args) {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge[method] === 'function') {
        window.AndroidBridge[method](...args);
      }
    } catch (_) {}
  }
  function showFlash(rgba, dur) {
    state.flashTimer = dur;
    const el = document.getElementById('flash');
    if (el) { el.style.background = rgba; el.style.opacity = '1'; }
  }
  function setBanner(text, dur) { state.bannerText = text; state.bannerTimer = dur; }
  function triggerHaptic(type) { if (state.hapticsOn) callAndroid('triggerHaptic', type); }

  const COMPASS_LABELS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

  function findNearestPoi(px, pz) {
    const cgx = Math.floor(px / GRID_STEP);
    const cgz = Math.ceil(pz / GRID_STEP);
    let best = null, bestD = 99999;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const sec = getSector(cgx + dx, cgz + dz);
        const dd = Math.hypot(sec.poi.x - px, sec.poi.z - pz);
        if (dd < bestD) { bestD = dd; best = sec.poi; }
      }
    }
    return { poi: best, dist: bestD };
  }

  function pushTelemetry(force) {
    const now = performance.now();
    if (!force && now - state.lastTelTime < 75) return;
    state.lastTelTime = now;

    const kmh = Math.round(Math.hypot(state.vx, state.vz) * 3.6);
    let gear = 'N';
    if (state.speed < -0.5) gear = 'R';
    else if (kmh > 1) gear = 'D' + state.gearNum;
    state.lastGear = gear;

    const headingDeg = ((-state.yaw * 180 / Math.PI) % 360 + 360) % 360;
    const compass = COMPASS_LABELS[Math.round(headingDeg / 45) % 8];
    const nearPoi = findNearestPoi(state.x, state.z);

    // Compact radar snapshot (relative offsets in meters within ±280m window)
    const poisArr = [];
    const cgx = Math.floor(state.x / GRID_STEP);
    const cgz = Math.ceil(state.z / GRID_STEP);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const p = getSector(cgx + dx, cgz + dz).poi;
        const rdx = Math.round(p.x - state.x), rdz = Math.round(p.z - state.z);
        if (Math.abs(rdx) < 310 && Math.abs(rdz) < 310) {
          poisArr.push([rdx, rdz, p.type === 'dhaba' ? 'd' : 'p']);
        }
      }
    }
    const vehArr = [];
    for (let i = 0; i < traffic.length; i++) {
      const v = traffic[i];
      const rdx = Math.round(v.x - state.x), rdz = Math.round(v.z - state.z);
      if (Math.abs(rdx) < 260 && Math.abs(rdz) < 260) {
        vehArr.push([rdx, rdz, v.type === 'bus' || v.type === 'truck' ? 'T' : 'c']);
      }
    }

    callAndroid('onTelemetry', JSON.stringify({
      mode: state.mode,
      reason: state.gameOverReason,
      speedKmh: kmh,
      gear,
      rpm: Number(clamp(state.rpmNorm, 0.08, 1.0).toFixed(2)),
      slip: Number(clamp(state.slipIntensity, 0, 1).toFixed(2)),
      surface: state.surfaceLabel,
      distKm: Number((state.dist / 1000).toFixed(2)),
      nextDhabaM: Math.round(nearPoi.dist),
      fuel: Math.round(state.fuel),
      health: Math.round(state.health),
      score: Math.round(state.score),
      coins: Math.round(state.coins),
      combo: state.combo,
      dhabas: state.dhabasVisited,
      bestKm: Number(state.bestDistKm.toFixed(2)),
      highBeam: state.highBeam,
      cameraMode: state.cameraMode,
      weather: state.weatherKey,
      quality: state.qualityKey,
      paint: state.paintKey,
      beamTint: state.beamTintKey,
      engine: state.engineKey,
      soundOn: state.soundOn,
      hapticsOn: state.hapticsOn,
      banner: state.bannerTimer > 0 ? state.bannerText : '',
      hazard: state.mode === 'PLAYING' ? state.hazardText : '',
      fps: state.currentFps,
      drsPct: Math.round(state.drsScale * 100),
      autoDrs: state.autoDrs,
      // Open-World Radar & Compass telemetry
      px: Number(state.x.toFixed(1)),
      pz: Number(state.z.toFixed(1)),
      headingDeg: Math.round(headingDeg),
      compass,
      onRoad: state.onRoad,
      gridStep: GRID_STEP,
      pois: poisArr,
      vehs: vehArr
    }));
  }

  // ---------------- Dynamic Resolution Resize ----------------
  let lastViewW = 0, lastViewH = 0;
  function resize() {
    const q = QUALITY[state.qualityKey] || QUALITY.BALANCED;
    const baseDpr = Math.min(window.devicePixelRatio || 1, q.dprCap);
    const effDpr = Math.max(0.55, baseDpr * state.drsScale);
    const cw = canvas.clientWidth || window.innerWidth || 1;
    const ch = canvas.clientHeight || window.innerHeight || 1;
    lastViewW = cw; lastViewH = ch;
    const w = Math.max(1, Math.floor(cw * effDpr));
    const h = Math.max(1, Math.floor(ch * effDpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  function syncCanvasSize() {
    const cw = canvas.clientWidth || window.innerWidth || 1;
    const ch = canvas.clientHeight || window.innerHeight || 1;
    if (cw !== lastViewW || ch !== lastViewH) resize();
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------------- State-Cached Draw Helpers ----------------
  function bindMesh(loc, mesh) {
    if (glCache.mesh === mesh) return;
    glCache.mesh = mesh;
    if (loc.aPos !== undefined && loc.aPos >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vPos);
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
    }
    if (loc.aNormal !== undefined && loc.aNormal >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vNorm);
      gl.enableVertexAttribArray(loc.aNormal);
      gl.vertexAttribPointer(loc.aNormal, 3, gl.FLOAT, false, 0, 0);
    }
    if (loc.aUv !== undefined && loc.aUv >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vUv);
      gl.enableVertexAttribArray(loc.aUv);
      gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.iBuf);
  }

  function drawPbr(mesh, x, y, z, rx, ry, rz, sx, sy, sz, col, em, rough, metal, coat, texObj, roughTexObj, uvX, uvY) {
    M4.trs(matModel, x, y, z, rx, ry, rz, sx, sy, sz);
    M4.normalFromMat4(matNorm, matModel);
    if (pbrLoc.uModel) gl.uniformMatrix4fv(pbrLoc.uModel, false, matModel);
    if (pbrLoc.uNormalMat) gl.uniformMatrix3fv(pbrLoc.uNormalMat, false, matNorm);
    if (pbrLoc.uBaseColor) gl.uniform3f(pbrLoc.uBaseColor, col[0], col[1], col[2]);
    if (pbrLoc.uEmissive) gl.uniform3f(pbrLoc.uEmissive, em[0], em[1], em[2]);
    if (pbrLoc.uRoughness) gl.uniform1f(pbrLoc.uRoughness, rough);
    if (pbrLoc.uMetalness) gl.uniform1f(pbrLoc.uMetalness, metal);
    if (pbrLoc.uClearCoat) gl.uniform1f(pbrLoc.uClearCoat, coat);
    if (pbrLoc.uAlpha) gl.uniform1f(pbrLoc.uAlpha, 1.0);
    if (pbrLoc.uUvScaleX) gl.uniform1f(pbrLoc.uUvScaleX, uvX || 1.0);
    if (pbrLoc.uUvScaleY) gl.uniform1f(pbrLoc.uUvScaleY, uvY || 1.0);
    if (texObj && pbrLoc.uTex) {
      bindTex0(texObj); gl.uniform1i(pbrLoc.uTex, 0);
      if (pbrLoc.uUseTex) gl.uniform1f(pbrLoc.uUseTex, 1.0);
    } else if (pbrLoc.uUseTex) {
      gl.uniform1f(pbrLoc.uUseTex, 0.0);
    }
    if (roughTexObj && pbrLoc.uRoughTex) {
      bindTex1(roughTexObj); gl.uniform1i(pbrLoc.uRoughTex, 1);
      if (pbrLoc.uUseRoughTex) gl.uniform1f(pbrLoc.uUseRoughTex, 1.0);
    } else if (pbrLoc.uUseRoughTex) {
      gl.uniform1f(pbrLoc.uUseRoughTex, 0.0);
    }
    bindMesh(pbrLoc, mesh);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  function drawAddQuad(mesh, x, y, z, rx, ry, rz, sx, sy, sz, color, alpha, texObj, fadePow) {
    M4.trs(matModel, x, y, z, rx, ry, rz, sx, sy, sz);
    gl.uniformMatrix4fv(addLoc.uModel, false, matModel);
    gl.uniform3f(addLoc.uColor, color[0], color[1], color[2]);
    gl.uniform1f(addLoc.uAlpha, alpha);
    gl.uniform1f(addLoc.uFadePow, fadePow || 1.8);
    if (texObj) {
      bindTex0(texObj); gl.uniform1i(addLoc.uTex, 0);
      gl.uniform1f(addLoc.uUseTex, 1.0);
    } else {
      gl.uniform1f(addLoc.uUseTex, 0.0);
    }
    bindMesh(addLoc, mesh);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  function drawLocalPbr(wx, wy, wz, yaw, pitch, roll, mesh, lx, ly, lz, rx, ry, rz, sx, sy, sz, col, em, rough, metal, coat, texObj) {
    toWorldOut(tmpW, wx, wy, wz, yaw, lx, ly, lz);
    drawPbr(mesh, tmpW[0], tmpW[1], tmpW[2], pitch + rx, yaw + ry, roll + rz, sx, sy, sz, col, em, rough, metal, coat, texObj, null);
  }

  // ---------------- Vehicles (3-Tier LOD Indian Truck, Bus, Auto, Sedan) ----------------
  function drawIndianTruck(wx, wy, wz, yaw, pitch, roll, bodyCol, isPlayer, brakeAmt, steerAmt, spin, lod) {
    if (lod === 2 && !isPlayer) {
      drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 1.85, 0.3, 0, 0, 0, 2.38, 2.55, 6.4, bodyCol, C_ZERO, 0.35, 0.25, 0.3, null);
      drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 1.12, -3.0, 0, 0, 0, 2.1, 0.28, 0.14, C_HEAD_COL, C_HEAD_TRF, 0.2, 0, 0, null);
      return;
    }
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 2.05, 0.92, 0, 0, 0, 2.38, 2.15, 4.45, C_TARP, C_ZERO, 0.48, 0, 0.35, tex.tarp);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 1.88, -2.02, 0, 0, 0, 2.26, 1.72, 1.56, bodyCol, C_ZERO, 0.18, 0.38, 1.0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 1.38, -3.12, 0.08, 0, 0, 1.86, 0.86, 1.05, bodyCol, C_ZERO, 0.16, 0.42, 1.0, null);
    const headEm = isPlayer ? (state.highBeam ? C_HEAD_HI : C_HEAD_LO) : C_HEAD_TRF;
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, -0.82, 1.12, -3.68, 0, 0, 0, 0.38, 0.22, 0.08, C_HEAD_COL, headEm, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box,  0.82, 1.12, -3.68, 0, 0, 0, 0.38, 0.22, 0.08, C_HEAD_COL, headEm, 0.2, 0, 0, null);
    const tailEm = brakeAmt > 0.1 ? C_TAIL_BRAKE : C_TAIL_NORM;
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, -0.88, 1.02, 3.18, 0, 0, 0, 0.42, 0.18, 0.08, C_TAIL_COL, tailEm, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box,  0.88, 1.02, 3.18, 0, 0, 0, 0.42, 0.18, 0.08, C_TAIL_COL, tailEm, 0.2, 0, 0, null);
    if (lod === 1 && !isPlayer) return;

    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 0.68, 0, 0, 0, 0, 2.0, 0.34, 6.7, C_CHASSIS, C_ZERO, 0.72, 0.4, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 1.18, 0.92, 0, 0, 0, 2.46, 0.42, 4.5, C_GOLD_TRIM, C_ZERO, 0.32, 0.25, 0.85, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.quadV, 0, 1.98, 3.16, 0, 0, 0, 2.26, 1.92, 1, C_WHITE, C_ZERO, 0.28, 0, 0.92, tex.truckRear);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 0.46, 3.06, 0, 0, 0, 2.28, 0.32, 0.08, C_MUDFLAP, C_ZERO, 0.95, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 0.78, 3.18, 0, 0, 0, 2.38, 0.16, 0.16, C_CHROME, C_ZERO, 0.35, 0.75, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 0.96, 3.19, 0, 0, 0, 0.56, 0.10, 0.05, C_HEAD_COL, C_PLATE_EM, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, -1.04, 3.05, 3.14, 0, 0, 0, 0.16, 0.12, 0.12, C_AMB_COL, C_AMB_EM, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box,  0.00, 3.05, 3.14, 0, 0, 0, 0.18, 0.12, 0.12, C_AMB_COL, C_AMB_EM, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box,  1.04, 3.05, 3.14, 0, 0, 0, 0.16, 0.12, 0.12, C_AMB_COL, C_AMB_EM, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 2.90, -2.02, 0, 0, 0, 2.18, 0.36, 1.46, C_ROOF, C_ZERO, 0.2, 0.25, 1.0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 1.36, -3.66, 0, 0, 0, 1.34, 0.62, 0.08, C_CHROME, C_ZERO, 0.14, 0.95, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 0.72, -3.62, 0, 0, 0, 2.38, 0.34, 0.28, C_WHITE, C_ZERO, 0.38, 0.3, 0, tex.barricade);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, 0, 2.12, -2.81, 0, 0, 0, 1.98, 0.74, 0.08, C_GLASS, C_ZERO, 0.06, 0.85, 1.0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, -1.26, 2.02, -2.55, 0, 0, 0, 0.14, 0.44, 0.22, C_MIRROR, C_ZERO, 0.4, 0.6, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box,  1.26, 2.02, -2.55, 0, 0, 0, 0.14, 0.44, 0.22, C_MIRROR, C_ZERO, 0.4, 0.6, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.pole, 1.20, 2.15, -1.22, 0, 0, 0, 1.0, 2.55, 1.0, C_CHROME, C_ZERO, 0.18, 0.95, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box, -0.78, 3.12, -2.72, 0, 0, 0, 0.18, 0.12, 0.12, C_AMB_COL, C_AMB_EM, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box,  0.00, 3.12, -2.72, 0, 0, 0, 0.18, 0.12, 0.12, C_AMB_COL, C_AMB_EM, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.box,  0.78, 3.12, -2.72, 0, 0, 0, 0.18, 0.12, 0.12, C_AMB_COL, C_AMB_EM, 0.2, 0, 0, null);
    for (let i = 0; i < 6; i++) {
      const wo = WHEEL_OFFSETS[i];
      drawLocalPbr(wx, wy, wz, yaw, pitch, roll, meshes.wheel, wo[0], wo[1], wo[2], spin, wo[3] ? steerAmt : 0, 0, 1, 1, 1, C_WHEEL, C_ZERO, 0.88, 0.05, 0, null);
    }
  }

  function drawSedan(wx, wy, wz, yaw, bodyCol, lod) {
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 0.66, 0, 0, 0, 0, 1.88, 0.62, 4.35, bodyCol, C_ZERO, 0.16, 0.45, 1.0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 1.24, 0.18, 0, 0, 0, 1.62, 0.58, 2.25, bodyCol, C_ZERO, 0.16, 0.4, 1.0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, -0.68, 0.70, -2.20, 0, 0, 0, 0.34, 0.16, 0.08, C_HEAD_COL, C_HEAD_TRF, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box,  0.68, 0.70, -2.20, 0, 0, 0, 0.34, 0.16, 0.08, C_HEAD_COL, C_HEAD_TRF, 0.2, 0, 0, null);
    if (lod >= 1) return;
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 1.26, -0.96, 0.3, 0, 0, 1.54, 0.48, 0.08, C_GLASS, C_ZERO, 0.08, 0.8, 1.0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, -0.68, 0.72,  2.20, 0, 0, 0, 0.36, 0.16, 0.08, C_TAIL_COL, C_TAIL_NORM, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box,  0.68, 0.72,  2.20, 0, 0, 0, 0.36, 0.16, 0.08, C_TAIL_COL, C_TAIL_NORM, 0.2, 0, 0, null);
    for (let i = 0; i < 4; i++) {
      const wo = SEDAN_WHEELS[i];
      drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.wheel, wo[0], wo[1], wo[2], 0, 0, 0, 0.72, 0.68, 0.68, C_WHEEL, C_ZERO, 0.85, 0, 0, null);
    }
  }

  function drawBus(wx, wy, wz, yaw, bodyCol, lod) {
    if (lod === 2) {
      drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 1.92, 0, 0, 0, 0, 2.48, 2.75, 8.2, bodyCol, C_ZERO, 0.28, 0.25, 0.4, null);
      drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 1.05, -4.15, 0, 0, 0, 2.1, 0.26, 0.14, C_HEAD_COL, C_HEAD_TRF, 0.2, 0, 0, null);
      return;
    }
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 1.95, 0, 0, 0, 0, 2.46, 2.65, 8.0, bodyCol, C_ZERO, 0.22, 0.30, 0.85, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 1.24, 0, 0, 0, 0, 2.50, 0.34, 8.04, C_BUS_STRIPE, C_ZERO, 0.30, 0.18, 0.7, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 2.38, 0.25, 0, 0, 0, 2.50, 0.78, 6.2, C_AMB_COL, C_BUS_WIN, 0.15, 0.2, 0.9, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, -0.86, 0.98, -4.04, 0, 0, 0, 0.38, 0.22, 0.08, C_HEAD_COL, C_HEAD_TRF, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box,  0.86, 0.98, -4.04, 0, 0, 0, 0.38, 0.22, 0.08, C_HEAD_COL, C_HEAD_TRF, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, -0.92, 1.05,  4.04, 0, 0, 0, 0.36, 0.30, 0.08, C_TAIL_COL, C_TAIL_NORM, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box,  0.92, 1.05,  4.04, 0, 0, 0, 0.36, 0.30, 0.08, C_TAIL_COL, C_TAIL_NORM, 0.2, 0, 0, null);
    if (lod >= 1) return;
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 2.15, -4.02, 0, 0, 0, 2.26, 1.24, 0.08, C_GLASS, C_ZERO, 0.06, 0.85, 1.0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 2.98, -4.02, 0, 0, 0, 1.38, 0.28, 0.08, C_AMB_COL, C_BUS_ROUTE, 0.2, 0, 0, null);
    for (let i = 0; i < 4; i++) {
      const wo = BUS_WHEELS[i];
      drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.wheel, wo[0], wo[1], wo[2], 0, 0, 0, 1.0, 1.0, 1.0, C_WHEEL, C_ZERO, 0.88, 0, 0, null);
    }
  }

  function drawAuto(wx, wy, wz, yaw, lod) {
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 0.72, 0, 0, 0, 0, 1.38, 0.72, 2.75, C_AUTO_GREEN, C_ZERO, 0.34, 0.2, 0.6, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 1.42, 0.18, 0, 0, 0, 1.36, 0.72, 2.25, C_AUTO_YELLOW, C_ZERO, 0.78, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 0.74, -1.40, 0, 0, 0, 0.28, 0.22, 0.08, C_HEAD_COL, C_HEAD_TRF, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, -0.52, 0.72, 1.40, 0, 0, 0, 0.18, 0.14, 0.08, C_TAIL_COL, C_TAIL_NORM, 0.2, 0, 0, null);
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box,  0.52, 0.72, 1.40, 0, 0, 0, 0.18, 0.14, 0.08, C_TAIL_COL, C_TAIL_NORM, 0.2, 0, 0, null);
    if (lod >= 1) return;
    drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.box, 0, 1.32, -0.96, 0.18, 0, 0, 1.12, 0.56, 0.08, C_GLASS, C_ZERO, 0.08, 0.75, 0.9, null);
    for (let i = 0; i < 3; i++) {
      const wo = AUTO_WHEELS[i];
      drawLocalPbr(wx, wy, wz, yaw, 0, 0, meshes.wheel, wo[0], wo[1], wo[2], 0, 0, 0, 0.56, 0.52, 0.52, C_WHEEL, C_ZERO, 0.85, 0, 0, null);
    }
  }

  // ---------------- DRS Performance Governor ----------------
  function updateDrsGovernor(now, rawMs) {
    state.framesInWindow++;
    if (now - state.fpsWindowStart >= 500) {
      state.currentFps = Math.round((state.framesInWindow * 1000) / Math.max(1, now - state.fpsWindowStart));
      state.framesInWindow = 0;
      state.fpsWindowStart = now;
    }
    state.emaFrameMs += (clamp(rawMs, 4, 100) - state.emaFrameMs) * 0.08;
    if (!state.autoDrs || state.mode === 'PAUSED' || now - state.engineStartMs < 2200 || now - state.lastDrsAdjust < 850) return;

    const q = QUALITY[state.qualityKey] || QUALITY.BALANCED;
    if (state.emaFrameMs > 23.5 && state.drsScale > q.minDrs) {
      state.drsScale = Math.max(q.minDrs, state.drsScale - 0.08);
      state.lastDrsAdjust = now;
      resize();
    } else if (state.emaFrameMs < 17.8 && state.drsScale < 1.0) {
      state.drsScale = Math.min(1.0, state.drsScale + 0.06);
      state.lastDrsAdjust = now;
      resize();
    }
  }

  // ---------------- Main Open-World Update Loop ----------------
  function update(dt) {
    state.time += dt;
    const isMenu = state.mode === 'MENU';
    const isPlaying = state.mode === 'PLAYING';

    const targetW = WEATHERS[state.weatherKey] || WEATHERS.NIGHT_RAIN;
    const wt = Math.min(1, dt * 1.4);
    lerp3(curW.zenith, curW.zenith, targetW.zenith, wt);
    lerp3(curW.horizon, curW.horizon, targetW.horizon, wt);
    lerp3(curW.fog, curW.fog, targetW.fog, wt);
    lerp3(curW.moonCol, curW.moonCol, targetW.moonCol, wt);
    lerp3(curW.ambient, curW.ambient, targetW.ambient, wt);
    lerp3(curW.shadowTint, curW.shadowTint, targetW.shadowTint, wt);
    lerp3(curW.hiTint, curW.hiTint, targetW.hiTint, wt);
    curW.fogDensity = lerp(curW.fogDensity, targetW.fogDensity, wt);
    curW.exposure = lerp(curW.exposure, targetW.exposure, wt);
    curW.wetness = lerp(curW.wetness, targetW.wetness, wt);
    curW.rain = lerp(curW.rain, targetW.rain, wt);
    curW.stars = lerp(curW.stars, targetW.stars, wt);

    if (state.flashTimer > 0) {
      state.flashTimer = Math.max(0, state.flashTimer - dt);
      const el = document.getElementById('flash');
      if (el) el.style.opacity = String(state.flashTimer * 2.5);
    }
    if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);

    let targetSteer = 0, throttle = 0, brake = 0;

    if (isMenu) {
      // Gently cruise around the open world North past the glowing Dhaba
      state.speed = lerp(state.speed, 13.5, dt * 1.4);
      state.yaw = lerpAngle(state.yaw, 0, dt * 2.0);
      state.vx = -Math.sin(state.yaw) * state.speed;
      state.vz = -Math.cos(state.yaw) * state.speed;
      state.z += state.vz * dt;
      if (state.z < -240) state.z = -12;
      state.wheelSpin -= state.speed * dt * 1.78;
      state.gearNum = 2; state.rpmNorm = 0.48; state.slipIntensity = 0; state.vLat = 0;
      state.onRoad = true;
      state.surfaceLabel = curW.wetness > 0.55 ? 'WET' : 'ROAD';
      throttle = 0.4;
      audio.setSkid(0, true);
      state.camYaw = lerpAngle(state.camYaw, state.yaw + Math.sin(state.time * 0.25) * 0.22, dt * 2.5);
    } else if (isPlaying) {
      if (input.useWheel) {
        targetSteer = clamp(input.wheel, -1, 1);
      } else if (input.useTilt) {
        targetSteer = clamp(input.tilt * 1.35, -1, 1);
      } else {
        if (input.left) targetSteer -= 1;
        if (input.right) targetSteer += 1;
      }
      if (input.gas) throttle = 1;
      if (input.brake) brake = 1;

      const eng = ENGINE_PRESETS[state.engineKey] || ENGINE_PRESETS.stock;
      const engScale = eng.maxSpeed / 32.0;
      const SUBSTEPS = 2;
      const subDt = dt / SUBSTEPS;

      // Smooth steering wheel / front tire angle (speed-sensitive damping)
      state.steerAngle = lerp(state.steerAngle, targetSteer * 0.46, dt * 7.8);

      let prevVFwd = state.speed;
      let absMoveTotal = 0;
      let curSlip = 0;

      for (let step = 0; step < SUBSTEPS; step++) {
        state.onRoad = isOnRoad(state.x, state.z);
        const wet = clamp(curW.wetness, 0, 1);
        const muLat = state.onRoad
          ? lerp(7.8, 4.4, wet)     // Dry tarmac vs slick wet rain road
          : lerp(3.5, 2.35, wet);   // Dry dirt/grass vs slippery mud!
        const rollDrag = state.onRoad ? lerp(1.15, 1.45, wet) : lerp(2.8, 3.8, wet);
        const surfMaxMult = state.onRoad ? 1.0 : lerp(0.84, 0.74, wet);
        const maxSpeed = eng.maxSpeed * surfMaxMult;

        state.surfaceLabel = state.onRoad
          ? (wet > 0.55 ? 'WET' : 'ROAD')
          : (wet > 0.55 ? 'MUD' : 'OFF-ROAD');

        // World basis vectors from yaw (0 = North/-Z)
        const fX = -Math.sin(state.yaw), fZ = -Math.cos(state.yaw);
        const rX = Math.cos(state.yaw),  rZ = -Math.sin(state.yaw);

        // Decompose real velocity vector into local forward & lateral slip speed
        let vFwd = state.vx * fX + state.vz * fZ;
        let vLat = state.vx * rX + state.vz * rZ;

        // 6-Speed Diesel Gearbox & Torque Curve
        if (state.shiftTimer > 0) state.shiftTimer = Math.max(0, state.shiftTimer - subDt);
        const absFwd = Math.abs(vFwd);
        if (vFwd < -0.5) {
          state.rpmNorm = clamp(0.18 + (absFwd / 10.0) * 0.72, 0.14, 0.95);
        } else {
          const gTop = GEAR_TOP_MS[state.gearNum] * engScale;
          let rpm = clamp(0.16 + (vFwd / Math.max(1, gTop)) * 0.84, 0.12, 1.02);
          if (state.shiftTimer <= 0 && throttle > 0.1 && rpm > 0.91 && state.gearNum < 6) {
            state.gearNum++;
            state.shiftTimer = 0.20;
            audio.playGearShift();
            rpm = clamp(0.16 + (vFwd / Math.max(1, GEAR_TOP_MS[state.gearNum] * engScale)) * 0.84, 0.28, 0.95);
          } else if (state.shiftTimer <= 0 && rpm < 0.36 && state.gearNum > 1) {
            state.gearNum--;
            state.shiftTimer = 0.14;
            rpm = clamp(0.16 + (vFwd / Math.max(1, GEAR_TOP_MS[state.gearNum] * engScale)) * 0.84, 0.24, 0.95);
          }
          state.rpmNorm = lerp(state.rpmNorm, rpm, subDt * 9.0);
        }

        // Authentic diesel torque curve (strongest between 40% - 82% RPM)
        const rpmCenter = state.rpmNorm - 0.62;
        const torqueCurve = clamp(1.18 - rpmCenter * rpmCenter * 1.95, 0.56, 1.22);
        const gearMult = state.gearNum === 1 ? 1.38 : (state.gearNum === 2 ? 1.18 : (state.gearNum === 3 ? 1.04 : (state.gearNum === 4 ? 0.92 : (state.gearNum === 5 ? 0.82 : 0.74))));
        const clutchMult = state.shiftTimer > 0 ? 0.32 : 1.0;

        let driveAcc = 0;
        if (throttle > 0) {
          if (vFwd < maxSpeed) {
            driveAcc = 7.4 * eng.accel * torqueCurve * gearMult * clutchMult;
          }
          // Slight wheelspin loss on wet/mud launch
          if (vFwd < 10 && (!state.onRoad || wet > 0.55)) {
            driveAcc *= state.onRoad ? 0.86 : 0.74;
          }
        } else if (brake > 0) {
          if (vFwd > 0.4) {
            // ABS-tuned braking grip (takes longer to stop on rain/mud!)
            const brakeGrip = state.onRoad ? lerp(21.5, 14.5, wet) : lerp(12.5, 9.2, wet);
            driveAcc = -brakeGrip;
          } else {
            driveAcc = -9.2;
          }
        } else {
          // Diesel engine braking in lower gears
          const engBrake = vFwd > 0.5 ? (1.65 * (7 - state.gearNum) * 0.25) : 0;
          if (vFwd > 0.2) driveAcc = -engBrake;
          else if (vFwd < -0.2) driveAcc = 3.2;
        }

        // Quadratic aerodynamic drag + rolling resistance
        const aeroDrag = 0.0082 * vFwd * absFwd;
        const rollRes = vFwd > 0.15 ? rollDrag : (vFwd < -0.15 ? -rollDrag : 0);
        vFwd += (driveAcc - aeroDrag - rollRes) * subDt;
        vFwd = clamp(vFwd, -10.5, maxSpeed * 1.06);
        if (Math.abs(vFwd) < 0.08 && throttle === 0 && brake === 0) vFwd = 0;

        // Lateral tire grip force (allows real rear-end drift on wet road & off-road!)
        const weightFrontBias = clamp(1.0 - (state.accelLong / 28.0) * 0.22, 0.78, 1.18);
        const maxLatForce = muLat * (1.0 + clamp(Math.abs(vFwd) / 28, 0, 0.35)) * weightFrontBias;
        const latGripForce = clamp(-vLat * muLat * 1.85, -maxLatForce * 2.2, maxLatForce * 2.2);
        vLat += latGripForce * subDt;

        // Yaw angular rate from steering + slip damping (controlled sim-arcade stability)
        const dirSign = vFwd >= 0 ? 1 : -1;
        const speedTurn = clamp(Math.abs(vFwd) / 6.5, 0.0, 1.0);
        const hiSpdScale = lerp(1.0, 0.64, clamp((Math.abs(vFwd) - 14) / 26, 0, 1));
        const gripTurn = state.onRoad ? lerp(1.0, 0.88, wet) : 0.94;
        const desiredAngVel = -targetSteer * 1.72 * speedTurn * hiSpdScale * gripTurn * dirSign;
        state.angVel = lerp(state.angVel, desiredAngVel, subDt * lerp(4.2, 8.2, state.onRoad ? (1 - wet * 0.4) : 0.35));
        state.yaw = wrapAngle(state.yaw + state.angVel * subDt);

        // Reconstruct world velocity & integrate position
        const nfX = -Math.sin(state.yaw), nfZ = -Math.cos(state.yaw);
        const nrX = Math.cos(state.yaw),  nrZ = -Math.sin(state.yaw);
        state.vx = nfX * vFwd + nrX * vLat;
        state.vz = nfZ * vFwd + nrZ * vLat;

        const dxStep = state.vx * subDt;
        const dzStep = state.vz * subDt;
        state.x += dxStep;
        state.z += dzStep;
        absMoveTotal += Math.hypot(dxStep, dzStep);

        // Weight transfer accelerations
        state.accelLong = lerp(state.accelLong, clamp((vFwd - prevVFwd) / Math.max(0.001, subDt), -22, 16), subDt * 6.5);
        state.accelLat = lerp(state.accelLat, clamp(vFwd * state.angVel, -18, 18), subDt * 6.5);
        prevVFwd = vFwd;

        state.speed = vFwd;
        state.vLat = vLat;
        const slipRatio = Math.abs(vFwd) > 5.5 ? clamp((Math.abs(vLat) - 1.35) / 5.5, 0, 1) : 0;
        const brakeSkid = (brake > 0 && vFwd > 9.0 && (!state.onRoad || wet > 0.5)) ? clamp((vFwd - 8) / 22, 0, 0.65) : 0;
        curSlip = Math.max(curSlip, slipRatio, brakeSkid);
      }

      state.slipIntensity = lerp(state.slipIntensity, curSlip, dt * 8.0);
      audio.setSkid(state.slipIntensity, state.onRoad);

      // Drift bonus scoring when pulling a smooth controlled slide
      if (state.slipIntensity > 0.38 && Math.abs(state.speed) > 9.0) {
        state.driftAcc += dt;
        state.score += dt * 45 * state.slipIntensity * state.combo;
        if (state.driftAcc > 1.35) {
          state.driftAcc = 0;
          state.coins += 12;
          setBanner(state.onRoad ? 'WET DRIFT +12 COINS' : 'DIRT DRIFT +12 COINS', 1.1);
        }
      } else {
        state.driftAcc = Math.max(0, state.driftAcc - dt * 0.8);
      }

      if (state.prevBrake && !input.brake && state.speed > 7.0) audio.playAirBrake();
      state.prevBrake = !!input.brake;

      // Dynamic camera gently trails behind velocity heading during drifts!
      const velYaw = Math.hypot(state.vx, state.vz) > 4.0 && state.speed > 0.5
        ? Math.atan2(-state.vx, -state.vz)
        : state.yaw;
      const targetCamYaw = lerpAngle(state.yaw, velYaw, 0.38);
      state.camYaw = lerpAngle(state.camYaw, targetCamYaw, dt * (state.speed < -0.5 ? 2.4 : 4.8));

      // Distance, score & coin tracking
      state.dist += absMoveTotal;
      state.wheelSpin -= state.speed * dt * 1.78;
      state.score += Math.max(0, state.speed) * dt * 1.15 * state.combo;
      state.coinDistAcc += absMoveTotal;
      if (state.coinDistAcc >= 18) {
        const earned = Math.floor(state.coinDistAcc / 18);
        state.coinDistAcc -= earned * 18;
        state.coins += earned;
      }

      const speedAbs = Math.abs(state.speed);
      const fuelDrain = (0.38 + throttle * (0.72 + state.rpmNorm * 0.42) + (speedAbs / eng.maxSpeed) * 0.32) * (state.onRoad ? 1.0 : 1.16);
      state.fuel = Math.max(0, state.fuel - fuelDrain * dt);

      // Off-road subtle tire bump feel
      const wantRumble = !state.onRoad && speedAbs > 6.5;
      if (wantRumble !== state.rumbleActive) {
        state.rumbleActive = wantRumble;
        audio.setRumble(wantRumble);
      }
      if (!state.onRoad && speedAbs > 9.0) {
        state.shake = Math.max(state.shake, 0.05 + clamp(speedAbs / 95, 0, 0.08));
        // Excite individual wheel springs from uneven rural terrain
        const bump = Math.sin(state.x * 0.85) * Math.cos(state.z * 0.72) * (speedAbs / 24);
        state.suspV[0] += bump * 0.45;
        state.suspV[1] -= bump * 0.42;
        state.suspV[2] -= bump * 0.35;
        state.suspV[3] += bump * 0.38;
      }

      const km = state.dist / 1000;
      if (km > state.bestDistKm) state.bestDistKm = km;

      // Rigid-body impulse collisions against world structures, trees, boulders & water tower
      const cgx = Math.floor(state.x / GRID_STEP);
      const cgz = Math.ceil(state.z / GRID_STEP);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const sec = getSector(cgx + dx, cgz + dz);
          // Check POI refuel / repair bay!
          const p = sec.poi;
          const pDist = Math.hypot(state.x - (p.x + 6.5), state.z - p.z);
          if (pDist < 12.5 && state.time - p.visitedAt > 25.0) {
            p.visitedAt = state.time;
            state.fuel = 100;
            state.health = Math.min(100, state.health + (p.type === 'dhaba' ? 35 : 15));
            state.dhabasVisited += 1;
            state.combo = Math.min(5, state.combo + 1);
            const bonus = 500 + state.combo * 100;
            state.score += bonus;
            state.coins += 120;
            callAndroid('saveCoins', String(Math.round(state.coins)));
            audio.playDhabaChime();
            triggerHaptic('dhaba');
            showFlash('rgba(44, 227, 168, 0.28)', 0.35);
            setBanner((p.type === 'dhaba' ? 'DHABA STOP! ' : 'FUEL FULL! ') + '+120 COINS', 2.6);
          }

          // Trees (solid elastic bounce with angular deflect)
          for (let ti = 0; ti < sec.trees.length; ti++) {
            const tr = sec.trees[ti];
            const tx = state.x - tr.x, tz = state.z - tr.z;
            const d2 = tx * tx + tz * tz;
            if (d2 < 2.6 * 2.6 && d2 > 0.001) {
              const dl = Math.sqrt(d2), nx = tx / dl, nz = tz / dl;
              state.x = tr.x + nx * 2.72;
              state.z = tr.z + nz * 2.72;
              const vn = state.vx * nx + state.vz * nz;
              if (vn < 0) {
                state.vx -= 1.45 * vn * nx;
                state.vz -= 1.45 * vn * nz;
                state.vx *= 0.72; state.vz *= 0.72;
                const impact = Math.abs(vn);
                if (impact > 4.0) {
                  state.health = Math.max(0, state.health - Math.min(10, Math.round(impact * 0.45)));
                  state.shake = Math.max(state.shake, clamp(impact * 0.04, 0.22, 0.55));
                  state.suspV[0] += 1.6; state.suspV[1] += 1.6;
                  audio.playImpact(clamp(impact / 18, 0.3, 0.9)); triggerHaptic('bump');
                }
              }
            }
          }

          // Boulders (NOW solid! Deflect & kick suspension up like real off-road rocks)
          for (let bi = 0; bi < sec.boulders.length; bi++) {
            const b = sec.boulders[bi];
            const rad = b.s * 0.92 + 1.45;
            const bx = state.x - b.x, bz = state.z - b.z;
            const d2 = bx * bx + bz * bz;
            if (d2 < rad * rad && d2 > 0.001) {
              const dl = Math.sqrt(d2), nx = bx / dl, nz = bz / dl;
              state.x = b.x + nx * (rad + 0.12);
              state.z = b.z + nz * (rad + 0.12);
              const vn = state.vx * nx + state.vz * nz;
              if (vn < 0) {
                state.vx -= 1.38 * vn * nx;
                state.vz -= 1.38 * vn * nz;
                state.vx *= 0.78; state.vz *= 0.78;
                state.suspV[0] += 2.2; state.suspV[1] += 1.8;
                state.bounceV += 2.4;
                const impact = Math.abs(vn);
                if (impact > 5.0) {
                  state.health = Math.max(0, state.health - Math.min(8, Math.round(impact * 0.32)));
                  state.shake = Math.max(state.shake, clamp(impact * 0.035, 0.2, 0.45));
                  audio.playImpact(clamp(impact / 20, 0.28, 0.75)); triggerHaptic('bump');
                }
              }
            }
          }

          // Village Houses (solid wall reflection)
          for (let hi = 0; hi < sec.houses.length; hi++) {
            const h = sec.houses[hi];
            const rad = Math.max(h.w, h.d) * 0.52 + 1.45;
            const hx = state.x - h.x, hz = state.z - h.z;
            const d2 = hx * hx + hz * hz;
            if (d2 < rad * rad && d2 > 0.001) {
              const dl = Math.sqrt(d2), nx = hx / dl, nz = hz / dl;
              state.x = h.x + nx * (rad + 0.16);
              state.z = h.z + nz * (rad + 0.16);
              const vn = state.vx * nx + state.vz * nz;
              if (vn < 0) {
                state.vx -= 1.32 * vn * nx;
                state.vz -= 1.32 * vn * nz;
                state.vx *= 0.62; state.vz *= 0.62;
                const impact = Math.abs(vn);
                if (impact > 4.5) {
                  state.health = Math.max(0, state.health - Math.min(14, Math.round(impact * 0.55)));
                  state.shake = Math.max(state.shake, clamp(impact * 0.045, 0.28, 0.65));
                  state.suspV[0] += 2.0; state.suspV[1] += 2.0;
                  audio.playImpact(clamp(impact / 16, 0.4, 0.95)); triggerHaptic('heavy');
                }
              }
            }
          }

          // Water Tower pillar (NOW solid!)
          const wt = sec.tower;
          const wtx = state.x - wt.x, wtz = state.z - wt.z;
          const wd2 = wtx * wtx + wtz * wtz;
          if (wd2 < 3.4 * 3.4 && wd2 > 0.001) {
            const dl = Math.sqrt(wd2), nx = wtx / dl, nz = wtz / dl;
            state.x = wt.x + nx * 3.55;
            state.z = wt.z + nz * 3.55;
            const vn = state.vx * nx + state.vz * nz;
            if (vn < 0) {
              state.vx -= 1.35 * vn * nx;
              state.vz -= 1.35 * vn * nz;
              state.vx *= 0.58; state.vz *= 0.58;
              if (Math.abs(vn) > 4.5) {
                state.health = Math.max(0, state.health - 9);
                state.shake = Math.max(state.shake, 0.48);
                audio.playImpact(0.75); triggerHaptic('heavy');
              }
            }
          }
        }
      }

      if (state.fuel <= 0 || state.health <= 0) {
        state.mode = 'GAMEOVER';
        state.gameOverReason = state.fuel <= 0 ? 'OUT OF FUEL' : 'TRUCK DISABLED';
        audio.setHorn(false);
        audio.setRumble(false);
        audio.setSkid(0, true);
        callAndroid('saveBestDistance', state.bestDistKm.toFixed(2));
        callAndroid('saveCoins', String(Math.round(state.coins)));
        triggerHaptic('heavy');
        pushTelemetry(true);
      }

      if (state.fuel < 22 && state.bannerTimer <= 0 && Math.floor(state.time) % 4 === 0) {
        setBanner('LOW FUEL • CHECK RADAR FOR DHABA/PUMP', 1.5);
      }
    } else {
      audio.setSkid(0, true);
    }

    // 4-Wheel Spring-Damper Suspension Simulation (FL, FR, RL, RR)
    const targetPitchOff = isPlaying ? clamp(state.accelLong * 0.011, -0.22, 0.16) : 0;
    const targetRollOff  = isPlaying ? clamp(state.accelLat * 0.014, -0.24, 0.24) : 0;
    const cornerTargets = [
      targetPitchOff + targetRollOff,  // FL
      targetPitchOff - targetRollOff,  // FR
      -targetPitchOff + targetRollOff, // RL
      -targetPitchOff - targetRollOff  // RR
    ];
    for (let c = 0; c < 4; c++) {
      const f = (cornerTargets[c] - state.susp[c]) * 54.0 - state.suspV[c] * 8.4;
      state.suspV[c] += f * dt;
      state.susp[c] = clamp(state.susp[c] + state.suspV[c] * dt, -0.28, 0.28);
    }
    const frontAvg = (state.susp[0] + state.susp[1]) * 0.5;
    const rearAvg  = (state.susp[2] + state.susp[3]) * 0.5;
    const leftAvg  = (state.susp[0] + state.susp[2]) * 0.5;
    const rightAvg = (state.susp[1] + state.susp[3]) * 0.5;
    state.pitch = (frontAvg - rearAvg) * 0.26;
    state.roll  = (leftAvg - rightAvg) * 0.34;
    state.bounceV += (-state.bounce * 84 - state.bounceV * 10.5) * dt;
    state.bounce += state.bounceV * dt;
    state.shake = Math.max(0, state.shake - dt * 1.65);

    // Dynamic lightning & thunder in Night Rain
    if (curW.rain > 0.62) {
      state.lightningCooldown -= dt;
      if (state.lightningCooldown <= 0) {
        state.lightning = 0.92 + Math.random() * 0.35;
        state.lightningCooldown = 10.0 + Math.random() * 10.0;
        state.thunderIntensity = 0.65 + Math.random() * 0.35;
        state.thunderTimer = 0.8 + Math.random() * 1.1;
      }
    }
    if (state.lightning > 0) state.lightning = Math.max(0, state.lightning - dt * 3.8);
    if (state.thunderTimer > 0) {
      state.thunderTimer -= dt;
      if (state.thunderTimer <= 0) audio.playThunder(state.thunderIntensity);
    }

    // Live Open-World Context Alert Pill
    const nearPoi = findNearestPoi(state.x, state.z);
    if (isPlaying) {
      if (state.slipIntensity > 0.42 && Math.abs(state.speed) > 9.0) {
        state.hazardText = state.onRoad ? 'WET SLIP • DRIFT' : 'LOOSE GRIP • DRIFT';
      } else if (nearPoi.dist < 85 && state.time - nearPoi.poi.visitedAt > 25) {
        state.hazardText = nearPoi.poi.type === 'dhaba' ? 'DHABA NEARBY' : 'PETROL PUMP NEARBY';
      } else if (!state.onRoad) {
        state.hazardText = curW.wetness > 0.55 ? 'MUDDY OFF-ROAD' : 'OFF-ROAD FREE ROAM';
      } else {
        state.hazardText = '';
      }
    } else {
      state.hazardText = '';
    }

    // Horn & Smart Yield AI (360° dot-product!)
    audio.setHorn(input.horn && isPlaying);
    const pFwdX = -Math.sin(state.yaw), pFwdZ = -Math.cos(state.yaw);
    if (input.horn && isPlaying) {
      for (let i = 0; i < traffic.length; i++) {
        const v = traffic[i];
        const rx = v.x - state.x, rz = v.z - state.z;
        const dist = Math.hypot(rx, rz);
        if (dist > 82 || dist < 3) continue;
        const inFront = (rx * pFwdX + rz * pFwdZ) / dist;
        if (inFront < 0.55) continue;
        const vFwdX = -Math.sin(v.yaw), vFwdZ = -Math.cos(v.yaw);
        const align = vFwdX * pFwdX + vFwdZ * pFwdZ;
        if (align < -0.5 && v.dipperFlash <= 0) {
          v.dipperFlash = 0.9;
          if (state.time - state.lastHornBonusTime > 5.0) {
            state.lastHornBonusTime = state.time; state.score += 75; state.coins += 20;
            setBanner('HORN SALUTE +75', 1.2);
          }
        } else if (align > 0.5 && !v.yielded) {
          v.yielded = true; v.yieldTimer = 4.2; state.score += 50; state.coins += 15;
          setBanner('SIDE GIVEN +50', 1.15);
        }
      }
    }

    // Update N-S & E-W Open-World Traffic with Real Mass-Based Impulse Collisions!
    for (let i = 0; i < traffic.length; i++) {
      const v = traffic[i];
      if (v.dipperFlash > 0) v.dipperFlash = Math.max(0, v.dipperFlash - dt);

      if (v.hitTimer > 0) {
        // Post-collision rigid-body coasting & spin recovery
        v.hitTimer = Math.max(0, v.hitTimer - dt);
        v.x += v.vx * dt;
        v.z += v.vz * dt;
        v.yaw = wrapAngle(v.yaw + v.angVel * dt);
        v.vx *= Math.exp(-1.9 * dt);
        v.vz *= Math.exp(-1.9 * dt);
        v.angVel *= Math.exp(-2.8 * dt);
        if (v.hitTimer <= 0) {
          const baseYaw = v.axis === 'z' ? (v.dir === -1 ? 0 : Math.PI) : (v.dir === -1 ? Math.PI * 0.5 : -Math.PI * 0.5);
          v.yaw = baseYaw;
        }
      } else {
        if (v.yieldTimer > 0) {
          v.yieldTimer = Math.max(0, v.yieldTimer - dt);
          const target = v.baseLane + (v.dir === -1 ? -1.8 : 1.8) * (v.axis === 'z' ? 1 : -1);
          v.laneOffset = lerp(v.laneOffset, target, dt * 2.1);
        } else {
          v.laneOffset = lerp(v.laneOffset, v.baseLane, dt * 0.9);
        }

        if (v.axis === 'z') {
          const roadBase = nearestGridX(v.x);
          const targetX = roadBase + v.laneOffset;
          v.vx = (targetX - v.x) * 3.5;
          v.vz = v.dir * v.speed;
          v.x = lerp(v.x, targetX, dt * 3.5);
          v.z += v.vz * dt;
        } else {
          const roadBase = nearestGridZ(v.z);
          const targetZ = roadBase + v.laneOffset;
          v.vx = v.dir * v.speed;
          v.vz = (targetZ - v.z) * 3.5;
          v.x += v.vx * dt;
          v.z = lerp(v.z, targetZ, dt * 3.5);
        }
        const targetYaw = v.axis === 'z' ? (v.dir === -1 ? 0 : Math.PI) : (v.dir === -1 ? Math.PI * 0.5 : -Math.PI * 0.5);
        v.yaw = lerpAngle(v.yaw, targetYaw, dt * 3.0);
      }

      const dPlayer = Math.hypot(v.x - state.x, v.z - state.z);
      if (dPlayer > 330) {
        spawnTrafficVehicle(v, false);
        continue;
      }
      if (isPlaying) {
        const hitRad = v.hitRad || 2.8;
        const minDist = hitRad + 1.15;
        if (dPlayer < minDist && dPlayer > 0.001) {
          // True conservation-of-momentum collision impulse!
          const nx = (state.x - v.x) / dPlayer;
          const nz = (state.z - v.z) / dPlayer;
          const overlap = minDist - dPlayer + 0.08;
          const invM1 = 1.0 / PLAYER_MASS;
          const invM2 = 1.0 / (v.mass || 2000);
          const invSum = invM1 + invM2;

          // Separate bodies proportional to inverse mass
          state.x += nx * overlap * (invM1 / invSum);
          state.z += nz * overlap * (invM1 / invSum);
          v.x -= nx * overlap * (invM2 / invSum);
          v.z -= nz * overlap * (invM2 / invSum);

          // Relative velocity along collision normal
          const rvx = state.vx - v.vx;
          const rvz = state.vz - v.vz;
          const velAlongN = rvx * nx + rvz * nz;

          if (velAlongN < 0) {
            const restitution = 0.42;
            const impulse = -(1 + restitution) * velAlongN / invSum;
            state.vx += impulse * invM1 * nx;
            state.vz += impulse * invM1 * nz;
            v.vx -= impulse * invM2 * nx;
            v.vz -= impulse * invM2 * nz;

            // Cross-product angular kick spins lighter vehicles dramatically!
            const cross = (nx * rvz - nz * rvx);
            state.angVel = clamp(state.angVel + cross * invM1 * 180, -2.5, 2.5);
            v.angVel = clamp(v.angVel - cross * invM2 * 620, -6.5, 6.5);
            v.hitTimer = 1.65;

            const impactSpd = Math.abs(velAlongN);
            const dmg = Math.min(24, Math.max(4, Math.round(impactSpd * 0.72 * (v.mass / 5500))));
            state.health = Math.max(0, state.health - dmg);
            state.combo = 1;
            state.shake = Math.max(state.shake, clamp(impactSpd * 0.045, 0.25, 0.85));
            state.bounceV += clamp(impactSpd * 0.22, 1.2, 4.5);
            state.suspV[0] += 2.2; state.suspV[1] += 2.2;
            audio.playImpact(clamp(impactSpd / 18, 0.4, 1.0));
            triggerHaptic('heavy');
            showFlash('rgba(255,48,40,0.44)', 0.30);
            setBanner(v.mass < 2000 ? 'LIGHT HIT! VEHICLE SPUN' : 'HEAVY IMPACT!', 1.25);
          }
        } else {
          if (!v.whooshed && dPlayer < 6.4 && Math.abs(state.speed) > 12) {
            v.whooshed = true; audio.playWhoosh();
          }
          if (!v.passed && dPlayer < 5.0 && Math.abs(state.speed) > 14) {
            v.passed = true; state.score += 150; state.coins += 35; state.combo = Math.min(5, state.combo + 1);
            audio.playOvertake(); setBanner(`CLOSE PASS +150 (${state.combo}x)`, 1.2);
          }
        }
      }
    }

    // Rain fall
    const q = QUALITY[state.qualityKey] || QUALITY.BALANCED;
    const rc = Math.floor(q.rainCount * curW.rain);
    for (let i = 0; i < rc; i++) {
      const r = rainData[i];
      r.oy -= r.spd * dt;
      if (r.oy < 0) r.oy += 18;
    }

    // Tire Spray (wet tarmac) / Off-Road Dust / Drift Tire Smoke + Exhaust Smoke
    const speedKmh = Math.hypot(state.vx, state.vz) * 3.6;
    if ((speedKmh > 16 && (curW.wetness > 0.25 || !state.onRoad)) || state.slipIntensity > 0.32) {
      const isDrifting = state.slipIntensity > 0.32;
      const spawns = (state.qualityKey === 'HIGH' || isDrifting) ? 2 : 1;
      const pKind = !state.onRoad ? 2 : (isDrifting && curW.wetness < 0.45 ? 1 : 0);
      for (let s = 0; s < spawns; s++) {
        const side = s % 2 === 0 ? -1.12 : 1.12;
        toWorldOut(tmpW, state.x, 0, state.z, state.yaw, side, 0.25, 2.75);
        const lift = isDrifting ? 1.8 : 1.2;
        spawnParticle(pKind, tmpW[0], tmpW[1], tmpW[2], (Math.random() - 0.5) * 1.9, 0.7 + Math.random() * lift * (speedKmh / 85), (Math.random() - 0.5) * 1.9, isDrifting ? 0.68 : (state.onRoad ? 0.42 : 0.65), isDrifting ? 1.05 : (state.onRoad ? (0.55 + speedKmh / 140) : (0.85 + speedKmh / 95)));
      }
    }
    state.exhaustTimer += dt * (throttle > 0 ? 7.0 + state.rpmNorm * 8.0 : 4.2);
    if (state.exhaustTimer >= 1.0 && state.cameraMode !== 2) {
      state.exhaustTimer = 0;
      toWorldOut(tmpW, state.x, 0, state.z, state.yaw, 1.20, 3.48, -1.22);
      spawnParticle(1, tmpW[0], tmpW[1], tmpW[2], -pFwdX * 1.6 + (Math.random() - 0.5) * 0.4, 1.4 + Math.random() * 0.8, -pFwdZ * 1.6 + (Math.random() - 0.5) * 0.4, 0.75, 0.36 + throttle * 0.28);
    }
    for (let i = 0; i < MAX_SPRAY; i++) {
      const sp = sprayPool[i];
      if (!sp.active) continue;
      sp.life += dt;
      if (sp.life >= sp.maxLife) { sp.active = false; continue; }
      sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.z += sp.vz * dt;
      if (sp.kind === 0) sp.vy -= 1.8 * dt;
      else sp.vy += 0.55 * dt;
    }

    // Animated Cabin Overlay
    const cabEl = document.getElementById('cabinOverlay');
    if (cabEl) {
      const inCab = state.cameraMode === 2 && !isMenu;
      cabEl.classList.toggle('active', inCab);
      if (inCab) {
        const wheelEl = document.getElementById('cabWheel');
        if (wheelEl) wheelEl.style.transform = `rotate(${(state.steerAngle * 145).toFixed(1)}deg)`;
        const dropsEl = document.getElementById('cabDrops');
        if (dropsEl) dropsEl.style.opacity = String(clamp(curW.rain * 0.92, 0, 0.95).toFixed(2));
        if (curW.rain > 0.08) {
          const ang = -15 - Math.abs(Math.sin(state.time * 3.1)) * 112;
          document.getElementById('wiperL').style.transform = `rotate(${ang}deg)`;
          document.getElementById('wiperR').style.transform = `rotate(${ang}deg)`;
        }
      }
    }

    audio.update(speedKmh, throttle, state.cameraMode === 2 && isPlaying, curW.rain, isPlaying, state.rpmNorm);
    if (isPlaying || isMenu) pushTelemetry(false);
  }

  // ---------------- Main Open-World 360° Render Loop ----------------
  function render() {
    if (contextLost || gl.isContextLost()) {
      if (!contextLost) { contextLost = true; setGlNotice('Restoring 3D graphics...'); }
      return;
    }
    if (!shaders || !shaders.pbr || !meshes) return;
    syncCanvasSize();

    const q = QUALITY[state.qualityKey] || QUALITY.BALANCED;
    const tY = Math.max(-0.08, state.bounce * 0.14);
    const shakeX = (Math.random() - 0.5) * state.shake * 0.55;
    const shakeY = (Math.random() - 0.5) * state.shake * 0.45;
    const speedFov = lerp(58, 69, clamp(Math.abs(state.speed) / 36, 0, 1));

    if (state.mode === 'MENU') {
      toWorldOut(camPos, state.x, tY, state.z, state.camYaw, 2.2, 3.85, 10.6);
      toWorldOut(lookAt, state.x, tY, state.z, state.yaw, -0.6, 2.0, -16.0);
    } else if (state.cameraMode === 1) {
      toWorldOut(camPos, state.x, tY, state.z, state.camYaw, 0, 2.4, 9.0);
      toWorldOut(lookAt, state.x, tY, state.z, state.yaw, 0, 1.5, -24.0);
    } else if (state.cameraMode === 2) {
      toWorldOut(camPos, state.x, tY, state.z, state.yaw, 0.48, 2.55 + state.bounce * 0.08, -2.55);
      toWorldOut(lookAt, state.x, tY, state.z, state.yaw, 0.35 + state.steerAngle * 2.2, 2.2, -32.0);
    } else {
      toWorldOut(camPos, state.x, tY, state.z, state.camYaw, shakeX, 3.9 + shakeY, 10.4);
      toWorldOut(lookAt, state.x, tY, state.z, state.yaw, state.steerAngle * 1.4, 2.05, -24.0);
    }

    const aspect = canvas.width / Math.max(1, canvas.height);
    M4.perspective(matProj, (speedFov * Math.PI) / 180, aspect, 0.4, q.cullDist + 160);
    M4.lookAt(matView, camPos[0], camPos[1], camPos[2], lookAt[0], lookAt[1], lookAt[2], 0, 1, 0);
    M4.mul(matVP, matProj, matView);

    viewNoT.set(matView);
    viewNoT[12] = viewNoT[13] = viewNoT[14] = 0;
    M4.mul(matVPNoTrans, matProj, viewNoT);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(curW.fog[0], curW.fog[1], curW.fog[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    // 1) HDRI Night Sky Dome
    if (shaders.sky && skyLoc.aPos >= 0) {
      gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
      useProg(shaders.sky);
      if (skyLoc.uVP) gl.uniformMatrix4fv(skyLoc.uVP, false, matVPNoTrans);
      if (skyLoc.uZenith) gl.uniform3fv(skyLoc.uZenith, curW.zenith);
      if (skyLoc.uHorizon) gl.uniform3fv(skyLoc.uHorizon, curW.horizon);
      if (skyLoc.uMoonDir) gl.uniform3fv(skyLoc.uMoonDir, moonDir);
      if (skyLoc.uMoonCol) gl.uniform3fv(skyLoc.uMoonCol, curW.moonCol);
      if (skyLoc.uStars) gl.uniform1f(skyLoc.uStars, curW.stars);
      if (skyLoc.uTime) gl.uniform1f(skyLoc.uTime, state.time);
      if (skyLoc.uExp) gl.uniform1f(skyLoc.uExp, curW.exposure);
      if (skyLoc.uLightning) gl.uniform1f(skyLoc.uLightning, state.lightning);
      gl.bindBuffer(gl.ARRAY_BUFFER, meshes.sky.vBuf);
      gl.enableVertexAttribArray(skyLoc.aPos);
      gl.vertexAttribPointer(skyLoc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, meshes.sky.iBuf);
      gl.drawElements(gl.TRIANGLES, meshes.sky.count, gl.UNSIGNED_SHORT, 0);
      gl.depthFunc(gl.LESS); gl.depthMask(true);
    }

    // 2) Nearest 4 Dynamic Point Lights (Nearest Dhaba/Petrol + Nearest Crossroads Lamp + 2 Traffic Headlights)
    lightPos.fill(-999); lightCol.fill(0); lightRange.fill(0);
    const nearPoi = findNearestPoi(state.x, state.z);
    if (nearPoi.poi && nearPoi.dist < 175) {
      const p = nearPoi.poi;
      lightPos[0] = p.x + 2.5; lightPos[1] = 4.6; lightPos[2] = p.z;
      if (p.type === 'dhaba') { lightCol[0] = 4.8; lightCol[1] = 2.3; lightCol[2] = 0.7; }
      else { lightCol[0] = 4.4; lightCol[1] = 4.2; lightCol[2] = 3.8; }
      lightRange[0] = 68;
    }
    const lxNear = nearestGridX(state.x), lzNear = Math.round(state.z / SEG_LEN) * SEG_LEN;
    lightPos[3] = lxNear + 6.5; lightPos[4] = 7.2; lightPos[5] = lzNear;
    lightCol[3] = 3.2; lightCol[4] = 1.9; lightCol[5] = 0.62; lightRange[1] = 56;

    sortedOnBuf.length = 0;
    for (let i = 0; i < traffic.length; i++) {
      const v = traffic[i];
      if (Math.hypot(v.x - state.x, v.z - state.z) < 160) sortedOnBuf.push(v);
    }
    sortedOnBuf.sort((a, b) => Math.hypot(a.x - state.x, a.z - state.z) - Math.hypot(b.x - state.x, b.z - state.z));
    for (let i = 0; i < sortedOnBuf.length && i < 2; i++) {
      const v = sortedOnBuf[i], idx = (i + 2) * 3, boost = v.dipperFlash > 0 ? 1.55 : 1.0;
      toWorldOut(tmpW, v.x, 1.4, v.z, v.yaw, 0, 0, -4.0);
      lightPos[idx] = tmpW[0]; lightPos[idx + 1] = tmpW[1]; lightPos[idx + 2] = tmpW[2];
      lightCol[idx] = 2.4 * boost; lightCol[idx + 1] = 2.3 * boost; lightCol[idx + 2] = 2.1 * boost;
      lightRange[i + 2] = 52;
    }

    // 3) PBR Shader Pass
    useProg(shaders.pbr);
    if (pbrLoc.uViewProj) gl.uniformMatrix4fv(pbrLoc.uViewProj, false, matVP);
    if (pbrLoc.uCamPos) gl.uniform3fv(pbrLoc.uCamPos, camPos);
    if (pbrLoc.uMoonDir) gl.uniform3fv(pbrLoc.uMoonDir, moonDir);
    if (pbrLoc.uMoonColor) gl.uniform3fv(pbrLoc.uMoonColor, curW.moonCol);
    if (pbrLoc.uAmbientColor) gl.uniform3fv(pbrLoc.uAmbientColor, curW.ambient);
    if (pbrLoc.uFogColor) gl.uniform3fv(pbrLoc.uFogColor, curW.fog);
    if (pbrLoc.uFogDensity) gl.uniform1f(pbrLoc.uFogDensity, curW.fogDensity);
    if (pbrLoc.uExposure) gl.uniform1f(pbrLoc.uExposure, curW.exposure);
    if (pbrLoc.uShadowTint) gl.uniform3fv(pbrLoc.uShadowTint, curW.shadowTint);
    if (pbrLoc.uHiTint) gl.uniform3fv(pbrLoc.uHiTint, curW.hiTint);
    if (pbrLoc.uTime) gl.uniform1f(pbrLoc.uTime, state.time);
    if (pbrLoc.uWetness) gl.uniform1f(pbrLoc.uWetness, curW.wetness);
    for (let i = 0; i < 4; i++) {
      if (pbrLoc[`uLightPos${i}`]) gl.uniform3f(pbrLoc[`uLightPos${i}`], lightPos[i * 3], lightPos[i * 3 + 1], lightPos[i * 3 + 2]);
      if (pbrLoc[`uLightCol${i}`]) gl.uniform3f(pbrLoc[`uLightCol${i}`], lightCol[i * 3], lightCol[i * 3 + 1], lightCol[i * 3 + 2]);
      if (pbrLoc[`uLightRange${i}`]) gl.uniform1f(pbrLoc[`uLightRange${i}`], lightRange[i]);
    }
    const beamRgb = BEAM_PRESETS[state.beamTintKey] || BEAM_PRESETS.halogen;
    toWorldOut(headOrig, state.x, tY, state.z, state.yaw, 0, 1.35, -3.5);
    headFwd[0] = -Math.sin(state.yaw); headFwd[1] = -0.09; headFwd[2] = -Math.cos(state.yaw);
    if (pbrLoc.uHeadOrigin) gl.uniform3fv(pbrLoc.uHeadOrigin, headOrig);
    if (pbrLoc.uHeadDir) gl.uniform3fv(pbrLoc.uHeadDir, headFwd);
    if (pbrLoc.uHeadPower) gl.uniform1f(pbrLoc.uHeadPower, state.highBeam ? 4.5 : 2.5);
    if (pbrLoc.uHeadColor) gl.uniform3f(pbrLoc.uHeadColor, beamRgb[0], beamRgb[1], beamRgb[2]);
    if (pbrLoc.uLightning) gl.uniform1f(pbrLoc.uLightning, state.lightning);

    // 4) Infinite Flat Open-World Plain Ground Grid (NO mountains!)
    const tx0 = Math.round(state.x / TILE_SIZE);
    const tz0 = Math.round(state.z / TILE_SIZE);
    const tileR = state.qualityKey === 'LOW' ? 2 : 3;
    for (let ix = -tileR; ix <= tileR; ix++) {
      for (let iz = -tileR; iz <= tileR; iz++) {
        drawPbr(meshes.quadH, (tx0 + ix) * TILE_SIZE, 0, (tz0 + iz) * TILE_SIZE, 0, 0, 0, TILE_SIZE, 1, TILE_SIZE, C_PLAIN, C_ZERO, 0.94, 0, 0, tex.plain, null, 4.0, 4.0);
      }
    }

    // 5) Infinite N-S & E-W Indian Highway Grid + Crossroads + Streetlamps
    const gxBase = nearestGridX(state.x);
    const gzBase = nearestGridZ(state.z);
    const roadSpan = state.qualityKey === 'LOW' ? 260 : 325;

    for (let ox = -GRID_STEP; ox <= GRID_STEP; ox += GRID_STEP) {
      const rx = gxBase + ox;
      if (Math.abs(rx - state.x) > q.cullDist + 40) continue;
      const zStart = Math.floor((state.z - roadSpan) / SEG_LEN) * SEG_LEN;
      for (let rz = zStart; rz <= state.z + roadSpan; rz += SEG_LEN) {
        if (Math.abs(rz - state.z) > q.cullDist) continue;
        drawPbr(meshes.quadH, rx, 0.03, rz, 0, 0, 0, ROAD_W, 1, SEG_LEN, C_WHITE, C_ZERO, 0.45, 0.1, 0, tex.roadDiff, tex.roadRough, 1.0, SEG_LEN / 18.0);
        // Roadside sodium streetlamp on alternate segments
        if (Math.abs(rz % (SEG_LEN * 2)) < 2 && Math.hypot(rx - state.x, rz - state.z) < 250) {
          drawPbr(meshes.pole, rx + 8.0, 3.8, rz, 0, 0, 0, 1.0, 7.6, 1.0, C_POLE, C_ZERO, 0.4, 0.7, 0, null, null);
          drawPbr(meshes.box, rx + 6.9, 7.45, rz, 0, 0, 0, 2.2, 0.16, 0.22, C_POLE, C_ZERO, 0.35, 0.7, 0, null, null);
          drawPbr(meshes.box, rx + 6.1, 7.32, rz, 0, 0, 0, 0.62, 0.14, 0.38, C_AMB_COL, C_LAMP_EM, 0.2, 0, 0, null, null);
        }
      }
    }
    for (let oz = -GRID_STEP; oz <= GRID_STEP; oz += GRID_STEP) {
      const rz = gzBase + oz;
      if (Math.abs(rz - state.z) > q.cullDist + 40) continue;
      const xStart = Math.floor((state.x - roadSpan) / SEG_LEN) * SEG_LEN;
      for (let rx = xStart; rx <= state.x + roadSpan; rx += SEG_LEN) {
        if (Math.abs(rx - state.x) > q.cullDist) continue;
        drawPbr(meshes.quadH, rx, 0.04, rz, 0, Math.PI * 0.5, 0, ROAD_W, 1, SEG_LEN, C_WHITE, C_ZERO, 0.45, 0.1, 0, tex.roadDiff, tex.roadRough, 1.0, SEG_LEN / 18.0);
      }
    }
    // Clean Asphalt Crossroads Pads & Stop Lines
    for (let ox = -GRID_STEP; ox <= GRID_STEP; ox += GRID_STEP) {
      for (let oz = -GRID_STEP; oz <= GRID_STEP; oz += GRID_STEP) {
        const ix = gxBase + ox, iz = gzBase + oz;
        if (Math.hypot(ix - state.x, iz - state.z) > q.cullDist) continue;
        drawPbr(meshes.quadH, ix, 0.055, iz, 0, 0, 0, ROAD_W + 0.6, 1, ROAD_W + 0.6, C_ROAD_CROSS, C_ZERO, 0.42, 0.1, 0, null, null);
        drawPbr(meshes.quadH, ix, 0.062, iz - 7.8, 0, 0, 0, ROAD_W - 2.0, 1, 0.65, C_MARKING, C_ZERO, 0.5, 0, 0, null, null);
        drawPbr(meshes.quadH, ix, 0.062, iz + 7.8, 0, 0, 0, ROAD_W - 2.0, 1, 0.65, C_MARKING, C_ZERO, 0.5, 0, 0, null, null);
        drawPbr(meshes.quadH, ix - 7.8, 0.062, iz, 0, 0, 0, 0.65, 1, ROAD_W - 2.0, C_MARKING, C_ZERO, 0.5, 0, 0, null, null);
        drawPbr(meshes.quadH, ix + 7.8, 0.062, iz, 0, 0, 0, 0.65, 1, ROAD_W - 2.0, C_MARKING, C_ZERO, 0.5, 0, 0, null, null);
      }
    }

    // 6) Deterministic Sector Landmarks (Dhabas, Petrol Pumps, Villages, Open Plains Trees)
    const cgx = Math.floor(state.x / GRID_STEP);
    const cgz = Math.ceil(state.z / GRID_STEP);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const sec = getSector(cgx + dx, cgz + dz);
        const p = sec.poi;
        const pDist = Math.hypot(p.x - state.x, p.z - state.z);
        if (pDist < q.cullDist) {
          drawPbr(meshes.box, p.x + 5.0, -0.02, p.z, 0, 0, 0, 14.0, 0.08, 32.0, C_BAY, C_ZERO, 0.45, 0, 0, null, null);
          if (p.type === 'dhaba') {
            drawPbr(meshes.box, p.x - 1.5, 2.2, p.z, 0, 0, 0, 5.2, 4.4, 15.0, C_BLD, C_ZERO, 0.82, 0, 0, null, null);
            drawPbr(meshes.box, p.x + 0.8, 3.8, p.z, 0, 0, 0.16, 4.8, 0.22, 16.4, C_AWN, C_ZERO, 0.52, 0.4, 0, null, null);
            drawPbr(meshes.box, p.x + 1.15, 1.9, p.z, 0, 0, 0, 0.18, 2.1, 10.5, C_AMB_COL, C_WIN_EM, 0.3, 0, 0, null, null);
            drawPbr(meshes.quadV, p.x + 3.2, 4.8, p.z + 7.2, 0, 0, 0, 5.8, 2.2, 1, C_WHITE, C_SIGN_EM, 0.3, 0, 0, tex.dhabaSigns[p.signIdx], null);
            const pkLod = pDist < q.lodNear ? 0 : (pDist < q.lodMid ? 1 : 2);
            drawIndianTruck(p.x + 5.0, 0, p.z - 10.0, 0.06, 0, 0, C_PARKED_CAB, false, 0, 0, 0, pkLod);
          } else {
            // 24x7 Indian Highway Petrol Pump Canopy
            drawPbr(meshes.box, p.x + 2.5, 5.2, p.z, 0, 0, 0, 12.0, 0.85, 18.0, C_PETROL_RED, C_ZERO, 0.3, 0.3, 0.8, null, null);
            drawPbr(meshes.box, p.x + 2.5, 4.72, p.z, 0, 0, 0, 11.4, 0.18, 17.4, C_PETROL_WHT, C_PETROL_EM, 0.2, 0, 0, null, null);
            drawPbr(meshes.pole, p.x - 1.5, 2.5, p.z - 6.0, 0, 0, 0, 1.8, 5.0, 1.8, C_CHROME, C_ZERO, 0.3, 0.7, 0, null, null);
            drawPbr(meshes.pole, p.x - 1.5, 2.5, p.z + 6.0, 0, 0, 0, 1.8, 5.0, 1.8, C_CHROME, C_ZERO, 0.3, 0.7, 0, null, null);
            drawPbr(meshes.pole, p.x + 6.2, 2.5, p.z - 6.0, 0, 0, 0, 1.8, 5.0, 1.8, C_CHROME, C_ZERO, 0.3, 0.7, 0, null, null);
            drawPbr(meshes.pole, p.x + 6.2, 2.5, p.z + 6.0, 0, 0, 0, 1.8, 5.0, 1.8, C_CHROME, C_ZERO, 0.3, 0.7, 0, null, null);
            drawPbr(meshes.box, p.x + 2.4, 1.0, p.z - 2.6, 0, 0, 0, 1.4, 2.0, 0.9, C_PETROL_RED, C_ZERO, 0.35, 0.3, 0.6, null, null);
            drawPbr(meshes.box, p.x + 2.4, 1.0, p.z + 2.6, 0, 0, 0, 1.4, 2.0, 0.9, C_PETROL_RED, C_ZERO, 0.35, 0.3, 0.6, null, null);
            drawPbr(meshes.quadV, p.x + 2.5, 6.6, p.z + 8.8, 0, 0, 0, 6.2, 2.2, 1, C_WHITE, C_SIGN_EM, 0.3, 0, 0, tex.petrolSign, null);
          }
        }
        // Rural Village Houses & Water Tower
        for (let hi = 0; hi < sec.houses.length; hi++) {
          const h = sec.houses[hi];
          if (Math.hypot(h.x - state.x, h.z - state.z) > q.cullDist) continue;
          drawPbr(meshes.box, h.x, h.h * 0.5, h.z, 0, h.yaw, 0, h.w, h.h, h.d, C_HOUSE, C_ZERO, 0.88, 0, 0, null, null);
          if (h.lit) {
            drawPbr(meshes.box, h.x, 1.6, h.z + h.d * 0.5 + 0.08, 0, h.yaw, 0, 1.8, 1.1, 0.12, C_AMB_COL, C_WIN_EM, 0.3, 0, 0, null, null);
          }
        }
        if (Math.hypot(sec.tower.x - state.x, sec.tower.z - state.z) < q.cullDist) {
          const t = sec.tower;
          drawPbr(meshes.pole, t.x, 4.5, t.z, 0, 0, 0, 3.6, 9.0, 3.6, C_TOWER, C_ZERO, 0.8, 0.2, 0, null, null);
          drawPbr(meshes.tank, t.x, 10.2, t.z, 0, 0, 0, 1.15, 1.0, 1.15, C_PETROL_WHT, C_ZERO, 0.72, 0.1, 0, null, null);
        }
        // Open Plains Trees & Low Boulders
        for (let ti = 0; ti < sec.trees.length; ti++) {
          const tr = sec.trees[ti];
          if (Math.hypot(tr.x - state.x, tr.z - state.z) > q.cullDist * 0.82) continue;
          drawPbr(meshes.pine, tr.x, 0, tr.z, 0, tr.rot, 0, tr.scale, tr.scale * 1.12, tr.scale, C_PINE, C_ZERO, 0.92, 0, 0, null, null);
        }
        for (let bi = 0; bi < sec.boulders.length; bi++) {
          const b = sec.boulders[bi];
          if (Math.hypot(b.x - state.x, b.z - state.z) > q.cullDist * 0.7) continue;
          drawPbr(meshes.box, b.x, b.s * 0.4, b.z, 0.18, b.s, 0.12, b.s * 1.4, b.s * 0.85, b.s * 1.2, C_BOULDER, C_ZERO, 0.95, 0, 0, null, null);
        }
      }
    }

    // 7) Traffic Vehicles
    for (let i = 0; i < traffic.length; i++) {
      const v = traffic[i], dP = Math.hypot(v.x - state.x, v.z - state.z);
      if (dP > q.cullDist) continue;
      const lod = dP < q.lodNear ? 0 : (dP < q.lodMid ? 1 : 2);
      if (v.type === 'truck') drawIndianTruck(v.x, 0, v.z, v.yaw, 0, 0, v.col, false, 0, 0, state.wheelSpin * 0.6, lod);
      else if (v.type === 'bus') drawBus(v.x, 0, v.z, v.yaw, v.col, lod);
      else if (v.type === 'auto') drawAuto(v.x, 0, v.z, v.yaw, lod);
      else drawSedan(v.x, 0, v.z, v.yaw, v.col, lod);
    }

    // 8) Player Hero Truck
    const playerCabCol = PAINT_PRESETS[state.paintKey] || C_PLAYER_CAB;
    if (state.cameraMode !== 2 || state.mode === 'MENU') {
      drawIndianTruck(state.x, tY, state.z, state.yaw, state.pitch, state.roll, playerCabCol, true, input.brake ? 1 : 0, state.steerAngle, state.wheelSpin, 0);
    }

    // 9) Contact AO Shadows, Light Cones, Halos & Particles
    if (shaders.add) {
      gl.enable(gl.BLEND); gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      useProg(shaders.add);
      if (addLoc.uVP) gl.uniformMatrix4fv(addLoc.uVP, false, matVP);
      if (state.cameraMode !== 2 || state.mode === 'MENU') {
        drawAddQuad(meshes.quadH, state.x, 0.075, state.z, 0, state.yaw, 0, 3.8, 1, 8.6, C_BLACK, 0.92, tex.shadow);
      }
      for (let i = 0; i < traffic.length; i++) {
        const v = traffic[i];
        if (Math.hypot(v.x - state.x, v.z - state.z) > 190) continue;
        const sw = v.type === 'bus' ? 3.8 : (v.type === 'truck' ? 3.5 : (v.type === 'auto' ? 2.0 : 2.7));
        const sl = v.type === 'bus' ? 9.6 : (v.type === 'truck' ? 8.2 : (v.type === 'auto' ? 3.4 : 5.4));
        drawAddQuad(meshes.quadH, v.x, 0.075, v.z, 0, v.yaw, 0, sw, 1, sl, C_BLACK, 0.85, tex.shadow);
      }

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      const beamLen = state.highBeam ? 44 : 28;
      const beamAlpha = (state.highBeam ? 0.30 : 0.20) * (0.72 + curW.fogDensity * 44);
      const curBeamCol = BEAM_PRESETS[state.beamTintKey] || C_BEAM;
      for (let layer = 0; layer < q.beamLayers; layer++) {
        const sc = layer === 0 ? 1.0 : 1.52, al = layer === 0 ? beamAlpha : beamAlpha * 0.44;
        toWorldOut(tmpW, state.x, tY, state.z, state.yaw, -0.82, 0.88, -3.7 - beamLen * 0.5);
        drawAddQuad(meshes.quadH, tmpW[0], tmpW[1], tmpW[2], 0.03, state.yaw, 0, 3.8 * sc, 1, beamLen, curBeamCol, al, null, 1.48);
        toWorldOut(tmpW, state.x, tY, state.z, state.yaw,  0.82, 0.88, -3.7 - beamLen * 0.5);
        drawAddQuad(meshes.quadH, tmpW[0], tmpW[1], tmpW[2], 0.03, state.yaw, 0, 3.8 * sc, 1, beamLen, curBeamCol, al, null, 1.48);
      }
      if (curW.wetness > 0.15 && (state.cameraMode !== 2 || state.mode === 'MENU')) {
        const refA = (input.brake ? 0.78 : 0.46) * curW.wetness;
        toWorldOut(tmpW, state.x, 0, state.z, state.yaw, -0.88, 0.09, 5.8);
        drawAddQuad(meshes.quadH, tmpW[0], tmpW[1], tmpW[2], 0, state.yaw, 0, 1.35, 1, 6.4, C_REFL_RED, refA, tex.redGlow);
        toWorldOut(tmpW, state.x, 0, state.z, state.yaw,  0.88, 0.09, 5.8);
        drawAddQuad(meshes.quadH, tmpW[0], tmpW[1], tmpW[2], 0, state.yaw, 0, 1.35, 1, 6.4, C_REFL_RED, refA, tex.redGlow);
      }
      // Traffic headlight halos
      for (let i = 0; i < traffic.length; i++) {
        const v = traffic[i];
        if (Math.hypot(v.x - state.x, v.z - state.z) > 200) continue;
        const boost = v.dipperFlash > 0 ? 1.55 : 1.0;
        if (v.type === 'auto') {
          toWorldOut(tmpW, v.x, 0.78, v.z, v.yaw, 0, 0, -1.65);
          drawAddQuad(meshes.quadV, tmpW[0], tmpW[1], tmpW[2], 0, state.camYaw, 0, 2.2 * boost, 2.2 * boost, 1, C_HEAD_COL, 0.65, tex.whiteGlow);
        } else {
          const zG = v.type === 'bus' ? -4.25 : -3.85;
          toWorldOut(tmpW, v.x, 1.05, v.z, v.yaw, -0.78, 0, zG);
          drawAddQuad(meshes.quadV, tmpW[0], tmpW[1], tmpW[2], 0, state.camYaw, 0, 2.4 * boost, 2.4 * boost, 1, C_HEAD_COL, 0.68, tex.whiteGlow);
          toWorldOut(tmpW, v.x, 1.05, v.z, v.yaw,  0.78, 0, zG);
          drawAddQuad(meshes.quadV, tmpW[0], tmpW[1], tmpW[2], 0, state.camYaw, 0, 2.4 * boost, 2.4 * boost, 1, C_HEAD_COL, 0.68, tex.whiteGlow);
        }
      }
      // Dhaba / Petrol Station Glowing Green Service Bays & Amber Bulbs
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const p = getSector(cgx + dx, cgz + dz).poi;
          if (Math.hypot(p.x - state.x, p.z - state.z) > q.cullDist) continue;
          drawAddQuad(meshes.quadH, p.x + 6.5, 0.11, p.z, 0, 0, 0, 9.0, 1, 20.0, C_GREEN_BAY, 0.36 + 0.14 * Math.sin(state.time * 4.0), tex.greenGlow);
          if (p.type === 'dhaba') {
            for (let b = -6; b <= 6; b += 3) {
              drawAddQuad(meshes.quadV, p.x + 2.8, 3.65, p.z + b, 0, state.camYaw, 0, 1.85, 1.85, 1, C_HALO_AMB, 0.78, tex.amberGlow);
            }
            drawAddQuad(meshes.quadH, p.x + 5.5, 0.08, p.z, 0, 0, 0, 14.0, 1, 24.0, C_REFL_AMB, 0.28 * curW.wetness, tex.amberGlow);
          } else {
            drawAddQuad(meshes.quadH, p.x + 4.5, 0.08, p.z, 0, 0, 0, 16.0, 1, 22.0, C_REFL_WHT, 0.30 * curW.wetness, tex.whiteGlow);
          }
        }
      }

      // Water Spray / Off-Road Dust / Exhaust Smoke
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (let i = 0; i < MAX_SPRAY; i++) {
        const sp = sprayPool[i];
        if (!sp.active) continue;
        const lifeT = sp.life / sp.maxLife;
        const s = sp.size * (0.6 + lifeT * (sp.kind === 1 ? 2.2 : 1.6));
        const col = sp.kind === 1 ? C_SMOKE : (sp.kind === 2 ? C_DUST : C_SPRAY);
        const a = (1.0 - lifeT) * (sp.kind === 1 ? 0.30 : (sp.kind === 2 ? 0.42 : 0.36));
        drawAddQuad(meshes.quadV, sp.x, sp.y, sp.z, 0, state.camYaw, 0, s, s, 1, col, a, tex.spray);
      }
    }

    // 10) Rain Streaks
    if (shaders.line && curW.rain > 0.04) {
      gl.enable(gl.BLEND); gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const rc = Math.floor(q.rainCount * curW.rain);
      const slantX = -0.35 - state.steerAngle * 0.3;
      const slantZ = 0.55 + Math.abs(state.speed) * 0.025;
      for (let i = 0; i < rc; i++) {
        const r = rainData[i], rx = camPos[0] + r.ox, ry = camPos[1] - 3.5 + r.oy, rz = camPos[2] + r.oz, b = i * 6;
        rainPosArr[b] = rx; rainPosArr[b + 1] = ry; rainPosArr[b + 2] = rz;
        rainPosArr[b + 3] = rx + slantX; rainPosArr[b + 4] = ry - 1.3; rainPosArr[b + 5] = rz + slantZ;
        rainAlphaArr[i * 2] = 0.08; rainAlphaArr[i * 2 + 1] = 0.58;
      }
      useProg(shaders.line);
      if (lineLoc.uVP) gl.uniformMatrix4fv(lineLoc.uVP, false, matVP);
      if (lineLoc.uColor) gl.uniform3f(lineLoc.uColor, 0.72, 0.84, 0.96);
      if (lineLoc.uGlobalAlpha) gl.uniform1f(lineLoc.uGlobalAlpha, 0.42 * curW.rain);
      gl.bindBuffer(gl.ARRAY_BUFFER, rainPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, rainPosArr.subarray(0, rc * 6), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(lineLoc.aPos);
      gl.vertexAttribPointer(lineLoc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, rainAlphaBuf);
      gl.bufferData(gl.ARRAY_BUFFER, rainAlphaArr.subarray(0, rc * 2), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(lineLoc.aAlpha);
      gl.vertexAttribPointer(lineLoc.aAlpha, 1, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.LINES, 0, rc * 2);
    }

    gl.depthMask(true); gl.disable(gl.BLEND);
    if (!loggedFirstFrame) {
      loggedFirstFrame = true;
      console.log('Open-World first frame OK |', canvas.width + 'x' + canvas.height);
    }
  }

  let lastTs = performance.now();
  function frame(ts) {
    const rawMs = ts - lastTs; lastTs = ts;
    const dt = clamp(rawMs * 0.001, 0.001, 0.05);
    updateDrsGovernor(ts, rawMs);
    if (state.mode !== 'PAUSED') update(dt);
    try { render(); } catch (e) {
      if (!renderErrorLogged) {
        renderErrorLogged = true;
        console.error('render() error:', e && (e.stack || e.message || e));
        setGlNotice('3D Render Error: ' + (e && e.message ? e.message : String(e)));
      }
    }
    requestAnimationFrame(frame);
  }

  function resetGame() {
    state.x = -3.2; state.z = 0; state.yaw = 0; state.camYaw = 0;
    state.vx = 0; state.vz = -6.5; state.angVel = 0;
    state.dist = 0; state.speed = 6.5; state.vLat = 0; state.slipIntensity = 0; state.driftAcc = 0;
    state.gearNum = 1; state.rpmNorm = 0.36; state.shiftTimer = 0;
    state.accelLong = 0; state.accelLat = 0;
    state.susp = [0, 0, 0, 0]; state.suspV = [0, 0, 0, 0];
    state.surfaceLabel = 'WET';
    state.steerAngle = 0;
    state.pitch = state.roll = state.bounce = state.bounceV = state.shake = 0;
    state.fuel = 100; state.health = 100; state.score = 0; state.combo = 1;
    state.dhabasVisited = 0; state.gameOverReason = ''; state.onRoad = true;
    state.coinDistAcc = 0; state.hazardText = ''; state.lastGear = 'N'; state.prevBrake = false;
    state.rumbleActive = false; audio.setRumble(false); audio.setSkid(0, true);
    state.bannerText = 'REAL PHYSICS • DRIFT & FREE ROAM'; state.bannerTimer = 2.6;
    sectorCache.clear();
    for (let i = 0; i < traffic.length; i++) spawnTrafficVehicle(traffic[i], true);
  }

  window.HighwayGame = {
    start() { audio.unlock(); resetGame(); state.mode = 'PLAYING'; audio.resume(); pushTelemetry(true); },
    pause() { if (state.mode === 'PLAYING') { state.mode = 'PAUSED'; audio.pause(); pushTelemetry(true); } },
    resume() { audio.unlock(); if (state.mode === 'PAUSED') { state.mode = 'PLAYING'; audio.resume(); pushTelemetry(true); } },
    restart() { audio.unlock(); resetGame(); state.mode = 'PLAYING'; audio.resume(); pushTelemetry(true); },
    setInput(key, active) { if (key in input) input[key] = !!active; if (active) audio.unlock(); },
    setTilt(val) { input.tilt = clamp(Number(val) || 0, -1, 1); },
    setUseTilt(on) { input.useTilt = !!on; },
    setWheelSteer(val) { input.wheel = clamp(Number(val) || 0, -1, 1); },
    setUseWheel(on) { input.useWheel = !!on; if (!on) input.wheel = 0; },
    setGarage(paintKey, beamKey, engineKey) {
      if (PAINT_PRESETS[paintKey]) state.paintKey = paintKey;
      if (BEAM_PRESETS[beamKey]) state.beamTintKey = beamKey;
      if (ENGINE_PRESETS[engineKey]) state.engineKey = engineKey;
      pushTelemetry(true);
    },
    initProgress(coins, paintKey, beamKey, engineKey) {
      const c = parseInt(coins, 10);
      if (!isNaN(c) && c >= 0) state.coins = c;
      if (PAINT_PRESETS[paintKey]) state.paintKey = paintKey;
      if (BEAM_PRESETS[beamKey]) state.beamTintKey = beamKey;
      if (ENGINE_PRESETS[engineKey]) state.engineKey = engineKey;
      pushTelemetry(true);
    },
    setCoins(coins) {
      const c = parseInt(coins, 10);
      if (!isNaN(c) && c >= 0) state.coins = c;
      pushTelemetry(true);
    },
    toggleBeam() { audio.unlock(); state.highBeam = !state.highBeam; setBanner(state.highBeam ? 'HIGH BEAM ON' : 'LOW BEAM', 1.0); pushTelemetry(true); },
    cycleCamera() {
      audio.unlock();
      state.cameraMode = (state.cameraMode + 1) % 3;
      setBanner(['CHASE VIEW', 'LOW HERO CAM', 'CABIN HOOD'][state.cameraMode], 1.1);
      pushTelemetry(true);
    },
    setQuality(key) { if (QUALITY[key]) { state.qualityKey = key; state.drsScale = 1.0; resize(); pushTelemetry(true); } },
    setWeather(key) { if (WEATHERS[key]) { state.weatherKey = key; pushTelemetry(true); } },
    setSound(on) { state.soundOn = !!on; audio.unlock(); audio.setEnabled(state.soundOn); pushTelemetry(true); },
    setHaptics(on) { state.hapticsOn = !!on; pushTelemetry(true); },
    setAutoDrs(on) { state.autoDrs = !!on; if (!on) { state.drsScale = 1.0; resize(); } pushTelemetry(true); },
    onMemoryPressure(level) {
      if (level >= 15) { state.qualityKey = 'LOW'; state.drsScale = 0.78; resize(); }
      else if (level >= 10 && state.drsScale > 0.85) { state.drsScale = 0.85; resize(); }
      pushTelemetry(true);
    },
    onAppResume() {
      lastTs = performance.now();
      resetGlCache();
      if (gl.isContextLost()) { contextLost = true; setGlNotice('Restoring 3D graphics...'); }
      else { if (contextLost) { contextLost = false; setGlNotice(''); initGpuResources(); } resize(); }
      pushTelemetry(true);
    },
    getRecommendedQuality() { return recommendedQ; },
    initBest(km) { const n = parseFloat(km); if (!isNaN(n) && n > state.bestDistKm) state.bestDistKm = n; pushTelemetry(true); }
  };

  requestAnimationFrame(frame);
  pushTelemetry(true);
})();
