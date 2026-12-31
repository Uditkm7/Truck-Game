// Highway Dhaba 3D — Universal Mathematical Real Map Engine (Phase 1)
// Features:
//  - Bicubic (Catmull-Rom) DEM elevation interpolation + SDF-masked fBm micro-relief
//  - O(1) Spatial Hash Grid (32m cells) for road grading, surface lookup, collisions & radar
//  - Signed Distance Field (SDF) road carving & embankments (flat carriageway on hills)
//  - Centripetal Catmull-Rom spline road smoothing + miter-clamped parallel offset ribbons
//  - Discrete curvature (kappa) analysis + automatic outer-edge guardrail generation
//  - True 2D Ear-Clipping polygon triangulation for exact L/U/T buildings, lakes & parks
//  - Merged WebGL 1.0 static meshes (massive draw-call reduction, strict Uint16 vertex safety)

(function (global) {
  'use strict';

  const CELL_SIZE = 32;
  const MAX_VERTS_U16 = 62000;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0 || 1e-5), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function hash2(ix, iz) {
    const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  }
  function valueNoise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }
  function fbm(x, z) {
    let val = 0, amp = 0.55, freq = 0.011;
    for (let o = 0; o < 3; o++) {
      val += (valueNoise(x * freq, z * freq) - 0.5) * 2.0 * amp;
      freq *= 2.07;
      amp *= 0.48;
    }
    return val;
  }
  function cubicCR(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (
      (2 * p1) +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  }

  function makeMesh(gl, pos, norm, uv, idx) {
    if (!pos.length || !idx.length) return null;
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

  function disposeMesh(gl, m) {
    if (!m || !gl) return;
    if (m.vPos) gl.deleteBuffer(m.vPos);
    if (m.vNorm) gl.deleteBuffer(m.vNorm);
    if (m.vUv) gl.deleteBuffer(m.vUv);
    if (m.iBuf) gl.deleteBuffer(m.iBuf);
  }

  function newBuilder() {
    return { pos: [], norm: [], uv: [], idx: [], vCount: 0 };
  }

  // =========================================================================
  // Spatial Hash Grid (O(1) lookup for segments, buildings, and trees)
  // =========================================================================
  function cellKey(cx, cz) {
    return (cx + 1024) * 2048 + (cz + 1024);
  }
  function createSpatialHash() {
    return new Map();
  }
  function hashInsertBox(map, minX, minZ, maxX, maxZ, item) {
    const x0 = Math.floor(minX / CELL_SIZE), x1 = Math.floor(maxX / CELL_SIZE);
    const z0 = Math.floor(minZ / CELL_SIZE), z1 = Math.floor(maxZ / CELL_SIZE);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const k = cellKey(cx, cz);
        let bucket = map.get(k);
        if (!bucket) { bucket = []; map.set(k, bucket); }
        bucket.push(item);
      }
    }
  }
  function hashQueryRadius(map, x, z, radius, out) {
    out.length = 0;
    const x0 = Math.floor((x - radius) / CELL_SIZE), x1 = Math.floor((x + radius) / CELL_SIZE);
    const z0 = Math.floor((z - radius) / CELL_SIZE), z1 = Math.floor((z + radius) / CELL_SIZE);
    const stamp = ++queryStamp;
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const bucket = map.get(cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (item._qs === stamp) continue;
          item._qs = stamp;
          out.push(item);
        }
      }
    }
    return out;
  }
  let queryStamp = 1;
  const scratchQuery = [];

  // =========================================================================
  // 2D Ear-Clipping Polygon Triangulation (XZ plane, +Y upward normals)
  // =========================================================================
  function signedAreaXZ(poly) {
    // Positive when vertices wind CCW looking from +Y downward (normal points +Y)
    let area = 0;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      area += (a[1] * b[0] - a[0] * b[1]);
    }
    return area * 0.5;
  }
  function cleanPolygon(raw) {
    if (!Array.isArray(raw) || raw.length < 3) return null;
    const pts = [];
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i];
      const x = Number(p[0]), z = Number(p[1]);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      if (pts.length > 0) {
        const prev = pts[pts.length - 1];
        if (Math.hypot(x - prev[0], z - prev[1]) < 0.25) continue;
      }
      pts.push([x, z]);
    }
    if (pts.length >= 3) {
      const f = pts[0], l = pts[pts.length - 1];
      if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 0.25) pts.pop();
    }
    if (pts.length < 3) return null;
    // Remove nearly collinear vertices
    const pruned = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length];
      const b = pts[i];
      const c = pts[(i + 1) % pts.length];
      const ux = b[0] - a[0], uz = b[1] - a[1];
      const vx = c[0] - b[0], vz = c[1] - b[1];
      const cr = Math.abs(uz * vx - ux * vz);
      const scale = Math.hypot(ux, uz) * Math.hypot(vx, vz);
      if (scale > 1e-4 && cr / scale > 0.015) pruned.push(b);
    }
    const finalPts = pruned.length >= 3 ? pruned : pts;
    const area = signedAreaXZ(finalPts);
    if (Math.abs(area) < 0.8) return null;
    if (area < 0) finalPts.reverse();
    return finalPts;
  }
  function crossXZ(ax, az, bx, bz, cx, cz) {
    // Positive => left turn (convex in +Y-up XZ winding)
    return (bz - az) * (cx - bx) - (bx - ax) * (cz - bz);
  }
  function ptInTriXZ(px, pz, ax, az, bx, bz, cx, cz) {
    const c1 = crossXZ(ax, az, bx, bz, px, pz);
    const c2 = crossXZ(bx, bz, cx, cz, px, pz);
    const c3 = crossXZ(cx, cz, ax, az, px, pz);
    return c1 >= -1e-4 && c2 >= -1e-4 && c3 >= -1e-4;
  }
  function earClipXZ(poly) {
    const n = poly.length;
    if (n < 3) return [];
    if (n === 3) return [0, 1, 2];
    const verts = [];
    for (let i = 0; i < n; i++) verts.push(i);
    const tris = [];
    let guard = n * n + 8;
    let idx = 0;
    while (verts.length > 3 && guard-- > 0) {
      const m = verts.length;
      const i0 = verts[(idx + m - 1) % m];
      const i1 = verts[idx % m];
      const i2 = verts[(idx + 1) % m];
      const a = poly[i0], b = poly[i1], c = poly[i2];
      if (crossXZ(a[0], a[1], b[0], b[1], c[0], c[1]) > 1e-4) {
        let contains = false;
        for (let k = 0; k < m; k++) {
          const ik = verts[k];
          if (ik === i0 || ik === i1 || ik === i2) continue;
          const p = poly[ik];
          if (ptInTriXZ(p[0], p[1], a[0], a[1], b[0], b[1], c[0], c[1])) {
            contains = true;
            break;
          }
        }
        if (!contains) {
          tris.push(i0, i1, i2);
          verts.splice(idx % m, 1);
          idx = idx % verts.length;
          continue;
        }
      }
      idx = (idx + 1) % m;
    }
    if (verts.length === 3) tris.push(verts[0], verts[1], verts[2]);
    // Fallback fan if polygon was mildly self-intersecting in OSM
    if (tris.length < (n - 2) * 3) {
      tris.length = 0;
      for (let i = 1; i < n - 1; i++) tris.push(0, i, i + 1);
    }
    return tris;
  }

  // =========================================================================
  // Centripetal Catmull-Rom Spline Smoothing (alpha = 0.5, loop-free)
  // =========================================================================
  function evalCentripetalCR(p0, p1, p2, p3, t) {
    const d01 = Math.max(0.05, Math.hypot(p1[0] - p0[0], p1[1] - p0[1]));
    const d12 = Math.max(0.05, Math.hypot(p2[0] - p1[0], p2[1] - p1[1]));
    const d23 = Math.max(0.05, Math.hypot(p3[0] - p2[0], p3[1] - p2[1]));
    const t0 = 0;
    const t1 = t0 + Math.sqrt(d01);
    const t2 = t1 + Math.sqrt(d12);
    const t3 = t2 + Math.sqrt(d23);
    const u = t1 + (t2 - t1) * t;
    const a1x = ((t1 - u) * p0[0] + (u - t0) * p1[0]) / (t1 - t0);
    const a1z = ((t1 - u) * p0[1] + (u - t0) * p1[1]) / (t1 - t0);
    const a2x = ((t2 - u) * p1[0] + (u - t1) * p2[0]) / (t2 - t1);
    const a2z = ((t2 - u) * p1[1] + (u - t1) * p2[1]) / (t2 - t1);
    const a3x = ((t3 - u) * p2[0] + (u - t2) * p3[0]) / (t3 - t2);
    const a3z = ((t3 - u) * p2[1] + (u - t2) * p3[1]) / (t3 - t2);
    const b1x = ((t2 - u) * a1x + (u - t0) * a2x) / (t2 - t0);
    const b1z = ((t2 - u) * a1z + (u - t0) * a2z) / (t2 - t0);
    const b2x = ((t3 - u) * a2x + (u - t1) * a3x) / (t3 - t1);
    const b2z = ((t3 - u) * a2z + (u - t1) * a3z) / (t3 - t1);
    return [
      ((t2 - u) * b1x + (u - t1) * b2x) / (t2 - t1),
      ((t2 - u) * b1z + (u - t1) * b2z) / (t2 - t1)
    ];
  }

  function smoothRoadPolyline(rawPts, cls) {
    if (rawPts.length < 2) return rawPts;
    const pts = [];
    for (let i = 0; i < rawPts.length; i++) {
      const x = Number(rawPts[i][0]), z = Number(rawPts[i][1]);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      if (pts.length > 0 && Math.hypot(x - pts[pts.length - 1][0], z - pts[pts.length - 1][1]) < 0.8) continue;
      pts.push([x, z]);
    }
    if (pts.length <= 2) return pts;
    const out = [pts[0]];
    const maxSub = (cls === 'h' || cls === 'm') ? 4 : 3;
    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i], p2 = pts[i + 1];
      const p0 = i > 0 ? pts[i - 1] : [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]];
      const p3 = i + 2 < pts.length ? pts[i + 2] : [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
      const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      // Estimate turn angle to allocate curve detail where hairpins actually are
      const v1x = p1[0] - p0[0], v1z = p1[1] - p0[1];
      const v2x = p2[0] - p1[0], v2z = p2[1] - p1[1];
      const l1 = Math.hypot(v1x, v1z) || 1, l2 = Math.hypot(v2x, v2z) || 1;
      const turn = 1 - clamp((v1x * v2x + v1z * v2z) / (l1 * l2), -1, 1);
      const sub = segLen < 6 ? 1 : (turn > 0.08 ? maxSub : (segLen > 32 ? 2 : 1));
      for (let s = 1; s <= sub; s++) {
        out.push(evalCentripetalCR(p0, p1, p2, p3, s / sub));
      }
    }
    return out;
  }

  // =========================================================================
  // World State
  // =========================================================================
  const state = {
    active: false,
    name: '',
    lat: 0,
    lon: 0,
    span: 640,
    gridN: 9,
    elev: null,
    elevRelief: 0,
    roads: [],
    roadSegs: [],
    roadHash: createSpatialHash(),
    roadGraph: [],       // Connected paved road edges for live AI traffic
    endpointMap: new Map(),
    traffic: [],         // [{ roadIdx, segIdx, t, dir, speed, cruise, type, col, x, y, z, yaw, pitch, roll }]
    buildings: [],
    buildingHash: createSpatialHash(),
    areas: [],
    trees: [],
    treeHash: createSpatialHash(),
    pois: [],
    spawn: { x: 0, z: 0, yaw: 0 },
    sunDir: [0.45, 0.72, -0.52],
    biome: {
      key: 'PLAINS',
      label: 'PLAINS',
      groundCol: [0.56, 0.64, 0.44],
      parkCol: [0.34, 0.54, 0.26],
      waterCol: [0.18, 0.44, 0.70],
      homeCol: [0.90, 0.84, 0.74],
      terraCol: [0.82, 0.56, 0.42],
      commCol: [0.68, 0.76, 0.86],
      indCol: [0.64, 0.62, 0.60],
      roofCol: [0.46, 0.42, 0.38],
      pitchedCol: [0.54, 0.26, 0.20],
      foliageCol: [0.22, 0.44, 0.20],
      trunkCol: [0.34, 0.24, 0.16],
      treeStyle: 'canopy',
      slopedRoofs: false,
      avgElev: 200,
      slopeVar: 0,
      bldDensity: 0,
      waterFrac: 0,
      dirtRatio: 0
    },
    // Procedural PBR facade textures (residential stucco+windows & commercial glass grid)
    facadeHomeTex: null,
    facadeCommTex: null,
    // Merged GPU meshes (Phase 1 & 2 massive draw-call reduction!)
    terrainMesh: null,
    pavedRoadMesh: null,
    dirtRoadMesh: null,
    junctionMesh: null,
    guardrailMesh: null,
    waterMesh: null,
    parkMesh: null,
    bldHomeMesh: null,
    bldTerraMesh: null,
    bldCommMesh: null,
    bldIndMesh: null,
    bldRoofMesh: null,
    bldPitchMesh: null,
    treeTrunkMesh: null,
    treeFoliageMesh: null
  };

  function getDemVal(gx, gz) {
    const n = state.gridN;
    const x = clamp(gx, 0, n - 1);
    const z = clamp(gz, 0, n - 1);
    return state.elev[z * n + x];
  }

  // Bicubic (Catmull-Rom) DEM elevation + subtle off-road fBm micro-relief
  function sampleRawDemY(x, z) {
    if (!state.active && !state.elev) return 0;
    const span = state.span, n = state.gridN;
    if (!state.elev || n < 2) return 0;
    const u = clamp((x + span) / (span * 2), 0, 1) * (n - 1);
    const v = clamp((z + span) / (span * 2), 0, 1) * (n - 1);
    const ix = Math.floor(u), iz = Math.floor(v);
    const fx = u - ix, fz = v - iz;
    const rows = [0, 0, 0, 0];
    for (let rz = -1; rz <= 2; rz++) {
      rows[rz + 1] = cubicCR(
        getDemVal(ix - 1, iz + rz),
        getDemVal(ix, iz + rz),
        getDemVal(ix + 1, iz + rz),
        getDemVal(ix + 2, iz + rz),
        fx
      );
    }
    return cubicCR(rows[0], rows[1], rows[2], rows[3], fz);
  }

  // Fast O(1) SDF query against nearby road segments for terrain carving & physics
  function sampleNearestRoad(x, z) {
    const segs = hashQueryRadius(state.roadHash, x, z, 22, scratchQuery);
    let bestD = 9999;
    let bestHalf = 0;
    let bestDirt = false;
    let bestRoadY = 0;
    let bestKappa = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const vx = s.bx - s.ax, vz = s.bz - s.az;
      const t = s.len2 > 0.01 ? clamp(((x - s.ax) * vx + (z - s.az) * vz) / s.len2, 0, 1) : 0;
      const px = s.ax + vx * t, pz = s.az + vz * t;
      const d = Math.hypot(x - px, z - pz);
      const edgeDist = d - s.halfW;
      if (edgeDist < bestD - bestHalf) {
        bestD = d;
        bestHalf = s.halfW;
        bestDirt = s.cls === 'd';
        bestRoadY = s.ay + (s.by - s.ay) * t;
        bestKappa = s.kappa || 0;
      }
    }
    return {
      found: bestD < 999,
      onRoad: bestD <= bestHalf + 0.55,
      isDirt: bestDirt && bestD < bestHalf + 6.0,
      dist: bestD,
      halfW: bestHalf,
      roadY: bestRoadY,
      kappa: bestKappa
    };
  }

  // Unified SDF-carved terrain height used by terrain mesh, roads, buildings, wheels & camera
  function getGroundY(x, z) {
    if (!state.elev || state.gridN < 2) return 0;
    const baseDem = sampleRawDemY(x, z);
    const sdf = sampleNearestRoad(x, z);
    const reliefAmp = clamp(0.45 + state.elevRelief * 0.04, 0.45, 1.35);
    const micro = fbm(x, z) * reliefAmp;
    if (!sdf.found) return baseDem + micro;
    // Flat carriageway inside halfW + 1.2m; smooth embankment blend out to halfW + 14.5m
    const bankOuter = sdf.halfW + 14.5;
    if (sdf.dist >= bankOuter) return baseDem + micro;
    const t = smoothstep(sdf.halfW + 1.0, bankOuter, sdf.dist);
    return sdf.roadY * (1 - t) + (baseDem + micro) * t;
  }

  function getGroundSlope(x, z, yaw) {
    if (!state.active) return { pitch: 0, roll: 0 };
    const fX = -Math.sin(yaw), fZ = -Math.cos(yaw);
    const rX = Math.cos(yaw), rZ = -Math.sin(yaw);
    const d = 2.6;
    const yf = getGroundY(x + fX * d, z + fZ * d);
    const yb = getGroundY(x - fX * d, z - fZ * d);
    const yr = getGroundY(x + rX * d, z + rZ * d);
    const yl = getGroundY(x - rX * d, z - rZ * d);
    return {
      pitch: clamp(Math.atan2(yf - yb, d * 2), -0.45, 0.45),
      roll: clamp(Math.atan2(yl - yr, d * 2), -0.45, 0.45)
    };
  }

  function sampleRoadSurface(x, z) {
    const sdf = sampleNearestRoad(x, z);
    return {
      onRoad: sdf.onRoad,
      isDirt: sdf.isDirt,
      dist: sdf.dist,
      kappa: sdf.onRoad ? sdf.kappa : 0
    };
  }

  function queryNearbyBuildings(x, z, radius) {
    return hashQueryRadius(state.buildingHash, x, z, radius || 34, []).slice();
  }

  function queryNearbyTrees(x, z, radius) {
    return hashQueryRadius(state.treeHash, x, z, radius || 12, []).slice();
  }

  function getRadarSegments(px, pz, maxDist) {
    const candidates = hashQueryRadius(state.roadHash, px, pz, maxDist, scratchQuery);
    const out = [];
    for (let i = 0; i < candidates.length && out.length < 110; i++) {
      const s = candidates[i];
      out.push([
        Math.round(s.ax - px), Math.round(s.az - pz),
        Math.round(s.bx - px), Math.round(s.bz - pz),
        s.cls === 'h' ? 3 : (s.cls === 'm' ? 2 : 1)
      ]);
    }
    return out;
  }

  // =========================================================================
  // Mesh Builders
  // =========================================================================
  function buildTerrainMesh(gl) {
    const res = 38;
    const span = state.span;
    const pos = [], norm = [], uv = [], idx = [];
    const heights = new Float32Array((res + 1) * (res + 1));
    for (let gz = 0; gz <= res; gz++) {
      const z = -span + (gz / res) * span * 2;
      for (let gx = 0; gx <= res; gx++) {
        const x = -span + (gx / res) * span * 2;
        heights[gz * (res + 1) + gx] = getGroundY(x, z);
      }
    }
    const stride = res + 1;
    const step = (span * 2) / res;
    for (let gz = 0; gz <= res; gz++) {
      const z = -span + (gz / res) * span * 2;
      for (let gx = 0; gx <= res; gx++) {
        const x = -span + (gx / res) * span * 2;
        const y = heights[gz * stride + gx];
        pos.push(x, y, z);
        // Post-SDF central-difference normal so embankments & road cuts shade crisply
        const hL = heights[gz * stride + Math.max(0, gx - 1)];
        const hR = heights[gz * stride + Math.min(res, gx + 1)];
        const hD = heights[Math.max(0, gz - 1) * stride + gx];
        const hU = heights[Math.min(res, gz + 1) * stride + gx];
        const nx = (hL - hR) / (step * 2);
        const nz = (hD - hU) / (step * 2);
        const nl = Math.hypot(nx, 1, nz) || 1;
        norm.push(nx / nl, 1 / nl, nz / nl);
        uv.push((gx / res) * 32, (gz / res) * 32);
      }
    }
    for (let gz = 0; gz < res; gz++) {
      for (let gx = 0; gx < res; gx++) {
        const a = gz * stride + gx;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    return makeMesh(gl, pos, norm, uv, idx);
  }

  function appendGuardrailPost(b, x, y, z, tx, tz) {
    if (b.vCount + 8 >= MAX_VERTS_U16) return;
    const w = 0.09, h = 0.92;
    const px = -tz * w, pz = tx * w;
    const dx = tx * w, dz = tz * w;
    const base = b.vCount;
    // Slim post quad cross (2 crossed planes = ultra cheap & visible from every angle)
    b.pos.push(
      x - px, y, z - pz,  x + px, y, z + pz,  x + px, y + h, z + pz,  x - px, y + h, z - pz,
      x - dx, y, z - dz,  x + dx, y, z + dz,  x + dx, y + h, z + dz,  x - dx, y + h, z - dz
    );
    b.norm.push(
      tx, 0.25, tz,  tx, 0.25, tz,  tx, 0.25, tz,  tx, 0.25, tz,
      -tz, 0.25, tx,  -tz, 0.25, tx,  -tz, 0.25, tx,  -tz, 0.25, tx
    );
    b.uv.push(0, 0, 1, 0, 1, 1, 0, 1,  0, 0, 1, 0, 1, 1, 0, 1);
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    b.idx.push(base + 4, base + 5, base + 6, base + 4, base + 6, base + 7);
    b.vCount += 8;
  }

  function buildRoadAndGuardrailMeshes(gl) {
    const paved = newBuilder();
    const dirt = newBuilder();
    const rail = newBuilder();

    for (let i = 0; i < state.roads.length; i++) {
      const r = state.roads[i];
      const pts = r.pts;
      if (pts.length < 2) continue;
      const isDirt = r.cls === 'd';
      const target = isDirt ? dirt : paved;
      const halfW = r.w * 0.5;
      const yLift = r.cls === 'h' ? 0.16 : (r.cls === 'm' ? 0.14 : (r.cls === 's' ? 0.12 : (isDirt ? 0.08 : 0.10)));

      // Precompute miter-clamped parallel offset frames (zero twisting/pinching on hairpins!)
      const leftPts = [], rightPts = [], yPts = [], kappas = [];
      for (let j = 0; j < pts.length; j++) {
        const cur = pts[j];
        const prev = j > 0 ? pts[j - 1] : null;
        const next = j < pts.length - 1 ? pts[j + 1] : null;
        let d1x = 0, d1z = 0, l1 = 0, d2x = 0, d2z = 0, l2 = 0;
        if (prev) {
          d1x = cur[0] - prev[0]; d1z = cur[1] - prev[1];
          l1 = Math.hypot(d1x, d1z) || 1; d1x /= l1; d1z /= l1;
        }
        if (next) {
          d2x = next[0] - cur[0]; d2z = next[1] - cur[1];
          l2 = Math.hypot(d2x, d2z) || 1; d2x /= l2; d2z /= l2;
        }
        let tx, tz;
        if (prev && next) {
          tx = d1x + d2x; tz = d1z + d2z;
          const tl = Math.hypot(tx, tz);
          if (tl < 0.001) { tx = d2x; tz = d2z; } else { tx /= tl; tz /= tl; }
        } else if (next) { tx = d2x; tz = d2z; }
        else { tx = d1x; tz = d1z; }

        const nx = -tz, nz = tx;
        let miterScale = 1.0;
        if (prev && next) {
          const pnx = -d2z, pnz = d2x;
          const dot = nx * pnx + nz * pnz;
          miterScale = dot > 0.35 ? clamp(1.0 / dot, 1.0, 1.75) : 1.0;
        }
        const ox = nx * halfW * miterScale;
        const oz = nz * halfW * miterScale;
        leftPts.push([cur[0] - ox, cur[1] - oz]);
        rightPts.push([cur[0] + ox, cur[1] + oz]);
        yPts.push(sampleRawDemY(cur[0], cur[1]) + yLift);

        // Signed discrete curvature kappa: + means left bend (outer edge = right side)
        let sk = 0;
        if (prev && next) {
          const cr = (cur[0] - prev[0]) * (next[1] - prev[1]) - (cur[1] - prev[1]) * (next[0] - prev[0]);
          const d02 = Math.hypot(next[0] - prev[0], next[1] - prev[1]);
          const denom = l1 * l2 * d02;
          if (denom > 0.1) sk = (2 * cr) / denom;
        }
        kappas.push(sk);
      }

      let distAcc = 0;
      for (let j = 0; j < pts.length - 1; j++) {
        if (target.vCount + 4 >= MAX_VERTS_U16) break;
        const x0L = leftPts[j][0], z0L = leftPts[j][1];
        const x0R = rightPts[j][0], z0R = rightPts[j][1];
        const x1L = leftPts[j + 1][0], z1L = leftPts[j + 1][1];
        const x1R = rightPts[j + 1][0], z1R = rightPts[j + 1][1];
        const y0 = yPts[j], y1 = yPts[j + 1];
        const segLen = Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]);
        const l0 = distAcc / 16.0;
        distAcc += segLen;
        const l1 = distAcc / 16.0;

        // Exact road-slope normal
        const tx = (pts[j + 1][0] - pts[j][0]) / (segLen || 1);
        const tz = (pts[j + 1][1] - pts[j][1]) / (segLen || 1);
        const slopePitch = (y1 - y0) / (segLen || 1);
        const nrmX = -tx * slopePitch, nrmZ = -tz * slopePitch;
        const nl = Math.hypot(nrmX, 1, nrmZ) || 1;
        const nnx = nrmX / nl, nny = 1 / nl, nnz = nrmZ / nl;

        const base = target.vCount;
        target.pos.push(
          x0L, y0, z0L,  x0R, y0, z0R,
          x1L, y1, z1L,  x1R, y1, z1R
        );
        target.norm.push(nnx, nny, nnz,  nnx, nny, nnz,  nnx, nny, nnz,  nnx, nny, nnz);
        target.uv.push(0, l0,  1, l0,  0, l1,  1, l1);
        target.idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        target.vCount += 4;

        // Automatic outer-edge guardrail on sharp curves (|kappa| > 0.015) or steep hill drop-offs
        if (!isDirt && rail.vCount + 8 < MAX_VERTS_U16) {
          const sk = (kappas[j] + kappas[j + 1]) * 0.5;
          const midX = (pts[j][0] + pts[j + 1][0]) * 0.5;
          const midZ = (pts[j][1] + pts[j + 1][1]) * 0.5;
          const px = -tz, pz = tx;
          const dropL = ((y0 + y1) * 0.5) - sampleRawDemY(midX - px * (halfW + 10), midZ - pz * (halfW + 10));
          const dropR = ((y0 + y1) * 0.5) - sampleRawDemY(midX + px * (halfW + 10), midZ + pz * (halfW + 10));
          const putRight = sk > 0.015 || dropR > 1.8;
          const putLeft = sk < -0.015 || dropL > 1.8;
          if (putRight) appendGuardRailSeg(rail, x0R, y0, z0R, x1R, y1, z1R, tx, tz, px, pz, 1);
          if (putLeft) appendGuardRailSeg(rail, x0L, y0, z0L, x1L, y1, z1L, tx, tz, px, pz, -1);
        }
      }
    }
    return {
      paved: makeMesh(gl, paved.pos, paved.norm, paved.uv, paved.idx),
      dirt: makeMesh(gl, dirt.pos, dirt.norm, dirt.uv, dirt.idx),
      rail: makeMesh(gl, rail.pos, rail.norm, rail.uv, rail.idx)
    };
  }

  function appendGuardRailSeg(b, ax, ay, az, bx, by, bz, tx, tz, px, pz, side) {
    if (b.vCount + 4 >= MAX_VERTS_U16) return;
    const off = 0.25 * side;
    const axo = ax + px * off, azo = az + pz * off;
    const bxo = bx + px * off, bzo = bz + pz * off;
    const base = b.vCount;
    // Steel beam ribbon (0.48m -> 0.88m height)
    b.pos.push(
      axo, ay + 0.48, azo,  bxo, by + 0.48, bzo,
      axo, ay + 0.88, azo,  bxo, by + 0.88, bzo
    );
    const nx = px * side, nz = pz * side;
    b.norm.push(nx, 0.2, nz,  nx, 0.2, nz,  nx, 0.2, nz,  nx, 0.2, nz);
    b.uv.push(0, 0,  1, 0,  0, 1,  1, 1);
    b.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    // Double-sided so visible from both road and outside
    b.idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    b.vCount += 4;
    appendGuardrailPost(b, axo, ay, azo, tx, tz);
  }

  // =========================================================================
  // Exact Ear-Clipped Building Extrusion (Merged by architectural class)
  // =========================================================================
  function getBuildingWorldPoly(b) {
    if (Array.isArray(b.fp) && b.fp.length >= 3) {
      const worldPts = b.fp.map((p) => [b.x + Number(p[0]), b.z + Number(p[1])]);
      const cleaned = cleanPolygon(worldPts);
      if (cleaned) return cleaned;
    }
    // Safe fallback: oriented bounding box (OBB)
    const hw = b.w * 0.5, hd = b.d * 0.5;
    const cy = Math.cos(b.y || 0), sy = Math.sin(b.y || 0);
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    const wp = corners.map(([lx, lz]) => [b.x + lx * cy + lz * sy, b.z - lx * sy + lz * cy]);
    return cleanPolygon(wp);
  }

  function appendExtrudedPolygon(body, roof, poly, baseY, height, sinkDepth) {
    const n = poly.length;
    if (n < 3) return;
    const tris = earClipXZ(poly);
    const topY = baseY + height;
    const botY = baseY - sinkDepth;
    if (body.vCount + n * 5 >= MAX_VERTS_U16) return;

    // 1) Walls with true outward edge normals & world-meter UV scale
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      // Verified outward normal for +Y-up XZ CCW polygon
      const nx = -dz / len, nz = dx / len;
      const base = body.vCount;
      body.pos.push(
        a[0], botY, a[1],
        b[0], botY, b[1],
        a[0], topY, a[1],
        b[0], topY, b[1]
      );
      body.norm.push(nx, 0, nz,  nx, 0, nz,  nx, 0, nz,  nx, 0, nz);
      const uLen = len / 6.0;
      const vLen = (height + sinkDepth) / 3.4;
      body.uv.push(0, 0,  uLen, 0,  0, vLen,  uLen, vLen);
      body.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      body.vCount += 4;
    }

    // 2) Roof cap (Ear-Clipped exact polygon, facing +Y upward)
    const rBase = body.vCount;
    for (let i = 0; i < n; i++) {
      body.pos.push(poly[i][0], topY, poly[i][1]);
      body.norm.push(0, 1, 0);
      body.uv.push(poly[i][0] * 0.08, poly[i][1] * 0.08);
    }
    for (let t = 0; t < tris.length; t += 3) {
      body.idx.push(rBase + tris[t], rBase + tris[t + 1], rBase + tris[t + 2]);
    }
    body.vCount += n;

    // 3) Subtle raised rooftop parapet rim (0.38m lip)
    if (roof && roof.vCount + n * 4 < MAX_VERTS_U16) {
      const pTop = topY + 0.38;
      for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const nx = -dz / len, nz = dx / len;
        const base = roof.vCount;
        roof.pos.push(
          a[0], topY, a[1],  b[0], topY, b[1],
          a[0], pTop, a[1],  b[0], pTop, b[1]
        );
        roof.norm.push(nx, 0.15, nz,  nx, 0.15, nz,  nx, 0.15, nz,  nx, 0.15, nz);
        roof.uv.push(0, 0,  len / 4, 0,  0, 0.2,  len / 4, 0.2);
        roof.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        roof.vCount += 4;
      }
    }
  }

  // =========================================================================
  // 6-Signal Universal Biome Classifier (ZERO hardcoded city names!)
  // =========================================================================
  function classifyBiome(data, buildings, areas, roadSegs) {
    const absLat = Math.abs(Number(data.lat) || 22);
    const minE = Number(data.minElev);
    const maxE = Number(data.maxElev);
    const avgElev = Number.isFinite(Number(data.avgElev))
      ? Number(data.avgElev)
      : ((Number.isFinite(minE) && Number.isFinite(maxE)) ? (minE + maxE) * 0.5 : 220);

    // Signal 3: Terrain slope RMS gradient across DEM grid
    const n = state.gridN;
    const cellStep = (state.span * 2) / Math.max(1, n - 1);
    let slopeSum2 = 0, slopeCnt = 0;
    for (let gz = 0; gz < n - 1; gz++) {
      for (let gx = 0; gx < n - 1; gx++) {
        const dx = (state.elev[gz * n + gx + 1] - state.elev[gz * n + gx]) / cellStep;
        const dz = (state.elev[(gz + 1) * n + gx] - state.elev[gz * n + gx]) / cellStep;
        slopeSum2 += dx * dx + dz * dz;
        slopeCnt++;
      }
    }
    const slopeVar = Math.sqrt(slopeSum2 / Math.max(1, slopeCnt));

    // Signal 4: Building density (buildings / km^2)
    const spanKm = (state.span * 2) / 1000.0;
    const areaKm2 = Math.max(0.25, spanKm * spanKm);
    const bldDensity = buildings.length / areaKm2;

    // Signal 5: Water polygon coverage fraction
    let waterArea = 0;
    for (let i = 0; i < areas.length; i++) {
      if (areas[i].k === 'w') waterArea += (areas[i].w || 0) * (areas[i].d || 0) * 0.65;
    }
    const waterFrac = clamp(waterArea / (state.span * state.span * 4), 0, 1);

    // Signal 6: Unpaved / dirt road ratio
    let totalLen = 0, dirtLen = 0;
    for (let i = 0; i < roadSegs.length; i++) {
      const l = Math.sqrt(roadSegs[i].len2);
      totalLen += l;
      if (roadSegs[i].cls === 'd') dirtLen += l;
    }
    const dirtRatio = totalLen > 1 ? dirtLen / totalLen : 0;

    let key = 'PLAINS';
    if (avgElev > 1050 || (avgElev > 520 && slopeVar > 0.13) || slopeVar > 0.22) {
      key = 'ALPINE';
    } else if (waterFrac > 0.055 && avgElev < 180) {
      key = 'COASTAL';
    } else if (bldDensity > 135 && dirtRatio < 0.24) {
      key = 'METRO';
    } else if (avgElev >= 120 && avgElev <= 620 && absLat >= 20 && absLat <= 32 && waterFrac < 0.015 && slopeVar < 0.10) {
      key = 'DESERT';
    }

    const PRESETS = {
      ALPINE: {
        label: 'ALPINE',
        groundCol: [0.46, 0.56, 0.40],
        parkCol: [0.24, 0.42, 0.22],
        waterCol: [0.16, 0.42, 0.62],
        homeCol: [0.90, 0.86, 0.80],
        terraCol: [0.76, 0.58, 0.46],
        commCol: [0.68, 0.74, 0.80],
        indCol: [0.58, 0.58, 0.60],
        roofCol: [0.36, 0.39, 0.44],
        pitchedCol: [0.46, 0.20, 0.18],
        foliageCol: [0.15, 0.32, 0.19],
        trunkCol: [0.30, 0.21, 0.14],
        treeStyle: 'pine',
        slopedRoofs: true
      },
      COASTAL: {
        label: 'COASTAL',
        groundCol: [0.68, 0.66, 0.48],
        parkCol: [0.28, 0.56, 0.26],
        waterCol: [0.10, 0.48, 0.72],
        homeCol: [0.95, 0.90, 0.80],
        terraCol: [0.88, 0.58, 0.44],
        commCol: [0.74, 0.82, 0.90],
        indCol: [0.66, 0.64, 0.62],
        roofCol: [0.52, 0.44, 0.38],
        pitchedCol: [0.68, 0.28, 0.18],
        foliageCol: [0.20, 0.50, 0.20],
        trunkCol: [0.40, 0.30, 0.20],
        treeStyle: 'palm',
        slopedRoofs: true
      },
      METRO: {
        label: 'METRO',
        groundCol: [0.54, 0.56, 0.52],
        parkCol: [0.30, 0.52, 0.26],
        waterCol: [0.18, 0.44, 0.68],
        homeCol: [0.88, 0.85, 0.80],
        terraCol: [0.78, 0.62, 0.52],
        commCol: [0.64, 0.74, 0.86],
        indCol: [0.60, 0.60, 0.62],
        roofCol: [0.42, 0.44, 0.48],
        pitchedCol: [0.48, 0.26, 0.22],
        foliageCol: [0.20, 0.42, 0.20],
        trunkCol: [0.32, 0.24, 0.18],
        treeStyle: 'canopy',
        slopedRoofs: false
      },
      DESERT: {
        label: 'DESERT',
        groundCol: [0.76, 0.64, 0.46],
        parkCol: [0.42, 0.52, 0.28],
        waterCol: [0.20, 0.48, 0.68],
        homeCol: [0.92, 0.76, 0.64],
        terraCol: [0.86, 0.56, 0.46],
        commCol: [0.80, 0.72, 0.64],
        indCol: [0.70, 0.62, 0.54],
        roofCol: [0.58, 0.42, 0.34],
        pitchedCol: [0.64, 0.34, 0.26],
        foliageCol: [0.32, 0.44, 0.22],
        trunkCol: [0.38, 0.28, 0.18],
        treeStyle: 'canopy',
        slopedRoofs: false
      },
      PLAINS: {
        label: 'PLAINS',
        groundCol: [0.58, 0.64, 0.44],
        parkCol: [0.34, 0.54, 0.26],
        waterCol: [0.18, 0.44, 0.70],
        homeCol: [0.92, 0.86, 0.76],
        terraCol: [0.84, 0.56, 0.42],
        commCol: [0.68, 0.76, 0.86],
        indCol: [0.64, 0.62, 0.60],
        roofCol: [0.48, 0.42, 0.38],
        pitchedCol: [0.58, 0.28, 0.20],
        foliageCol: [0.22, 0.46, 0.20],
        trunkCol: [0.34, 0.24, 0.16],
        treeStyle: 'canopy',
        slopedRoofs: false
      }
    };
    const p = PRESETS[key];
    return Object.assign({ key, avgElev: Math.round(avgElev), slopeVar, bldDensity: Math.round(bldDensity), waterFrac, dirtRatio }, p);
  }

  // =========================================================================
  // Procedural PBR Facade Textures (2 bays wide x 1 floor high tileable)
  // =========================================================================
  function uploadCanvasTexture(gl, canvas) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  function ensureFacadeTextures(gl) {
    if (typeof document === 'undefined' || !gl || !gl.createTexture) return;
    if (!state.facadeHomeTex) {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      // Neutral bright plaster so vertex baseColor tints per biome cleanly
      ctx.fillStyle = '#ece8df';
      ctx.fillRect(0, 0, 256, 256);
      // Subtle plaster grain
      for (let i = 0; i < 650; i++) {
        const x = (i * 73) % 256, y = (i * 137) % 256;
        ctx.fillStyle = i % 2 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.06)';
        ctx.fillRect(x, y, 4, 3);
      }
      // Floor slab ledge at top (v=0) and base shadow (v=1)
      ctx.fillStyle = '#c8c0b4';
      ctx.fillRect(0, 0, 256, 20);
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(0, 20, 256, 8);
      ctx.fillStyle = '#d4cdc0';
      ctx.fillRect(0, 240, 256, 16);
      // 2 window bays with recessed mullions, lintels & balcony shadows
      for (let bay = 0; bay < 2; bay++) {
        const wx = 28 + bay * 128;
        ctx.fillStyle = '#c2b9aa';
        ctx.fillRect(wx - 6, 62, 84, 14);
        ctx.fillStyle = '#2d3f54';
        ctx.fillRect(wx, 76, 72, 102);
        // Subtle sky reflection gradient inside glass
        const g = ctx.createLinearGradient(wx, 76, wx + 72, 178);
        g.addColorStop(0, 'rgba(155,205,240,0.42)');
        g.addColorStop(1, 'rgba(30,45,65,0.15)');
        ctx.fillStyle = g;
        ctx.fillRect(wx + 4, 80, 64, 94);
        // Window mullions
        ctx.fillStyle = '#dfd9ce';
        ctx.fillRect(wx + 34, 76, 4, 102);
        ctx.fillRect(wx, 124, 72, 4);
        // Sill / mini balcony slab
        ctx.fillStyle = '#bcb4a6';
        ctx.fillRect(wx - 8, 178, 88, 12);
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(wx - 6, 190, 84, 6);
      }
      state.facadeHomeTex = uploadCanvasTexture(gl, c);
    }
    if (!state.facadeCommTex) {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#cfd8e2';
      ctx.fillRect(0, 0, 256, 256);
      // Concrete spandrel band
      ctx.fillStyle = '#8d99a6';
      ctx.fillRect(0, 0, 256, 46);
      ctx.fillRect(0, 224, 256, 32);
      // 4 glass curtain-wall panes
      for (let p = 0; p < 4; p++) {
        const px = 8 + p * 62;
        const g = ctx.createLinearGradient(px, 50, px + 54, 220);
        g.addColorStop(0, p % 2 === 0 ? '#5c84a8' : '#4a7094');
        g.addColorStop(0.55, '#8cb8dc');
        g.addColorStop(1, '#2b4764');
        ctx.fillStyle = g;
        ctx.fillRect(px, 50, 54, 170);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(px + 4, 54, 14, 162);
      }
      state.facadeCommTex = uploadCanvasTexture(gl, c);
    }
  }

  // =========================================================================
  // Building Extrusion + Procedural Roof Grammar (Pitched / Dome / Tank)
  // =========================================================================
  function appendBox(b, cx, by, cz, w, h, d) {
    if (b.vCount + 24 >= MAX_VERTS_U16) return;
    const hw = w * 0.5, hd = d * 0.5;
    const faces = [
      [[cx - hw, by, cz + hd], [cx + hw, by, cz + hd], [cx - hw, by + h, cz + hd], [cx + hw, by + h, cz + hd], [0, 0, 1]],
      [[cx + hw, by, cz - hd], [cx - hw, by, cz - hd], [cx + hw, by + h, cz - hd], [cx - hw, by + h, cz - hd], [0, 0, -1]],
      [[cx + hw, by, cz + hd], [cx + hw, by, cz - hd], [cx + hw, by + h, cz + hd], [cx + hw, by + h, cz - hd], [1, 0, 0]],
      [[cx - hw, by, cz - hd], [cx - hw, by, cz + hd], [cx - hw, by + h, cz - hd], [cx - hw, by + h, cz + hd], [-1, 0, 0]],
      [[cx - hw, by + h, cz + hd], [cx + hw, by + h, cz + hd], [cx - hw, by + h, cz - hd], [cx + hw, by + h, cz - hd], [0, 1, 0]]
    ];
    for (let f = 0; f < faces.length; f++) {
      const [p0, p1, p2, p3, n] = faces[f];
      const base = b.vCount;
      b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
      b.norm.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
      b.uv.push(0.02, 0.02, 0.08, 0.02, 0.02, 0.08, 0.08, 0.08);
      b.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      b.vCount += 4;
    }
  }

  function appendPitchedRoof(pitch, poly, cx, cz, topY, ridgeH) {
    const n = poly.length;
    if (n < 3 || pitch.vCount + n * 3 >= MAX_VERTS_U16) return;
    const apexY = topY + ridgeH;
    // Slight eave overhang by scaling corners outward 1.07x from centroid
    for (let i = 0; i < n; i++) {
      const a0 = poly[i], b0 = poly[(i + 1) % n];
      const ax = cx + (a0[0] - cx) * 1.07, az = cz + (a0[1] - cz) * 1.07;
      const bx = cx + (b0[0] - cx) * 1.07, bz = cz + (b0[1] - cz) * 1.07;
      // Face normal of (a, b, apex) matching outward+upward CCW winding
      const ux = bx - ax, uy = 0, uz = bz - az;
      const vx = cx - ax, vy = apexY - topY, vz = cz - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const base = pitch.vCount;
      pitch.pos.push(ax, topY, az, bx, topY, bz, cx, apexY, cz);
      pitch.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      pitch.uv.push(0, 0, 1, 0, 0.5, 1);
      pitch.idx.push(base, base + 1, base + 2);
      pitch.vCount += 3;
    }
  }

  function appendDomeSpire(roof, cx, cz, topY, radius) {
    const segs = 8, rings = 3;
    if (roof.vCount + segs * rings * 4 >= MAX_VERTS_U16) return;
    for (let r = 0; r < rings; r++) {
      const t0 = r / rings, t1 = (r + 1) / rings;
      const r0 = radius * Math.cos(t0 * Math.PI * 0.48);
      const r1 = radius * Math.cos(t1 * Math.PI * 0.48) * (r === rings - 1 ? 0.15 : 1);
      const y0 = topY + Math.sin(t0 * Math.PI * 0.48) * radius * 1.15;
      const y1 = topY + Math.sin(t1 * Math.PI * 0.48) * radius * 1.25;
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2;
        const a1 = ((s + 1) / segs) * Math.PI * 2;
        const p0x = cx + Math.cos(a0) * r0, p0z = cz + Math.sin(a0) * r0;
        const p1x = cx + Math.cos(a1) * r0, p1z = cz + Math.sin(a1) * r0;
        const p2x = cx + Math.cos(a0) * r1, p2z = cz + Math.sin(a0) * r1;
        const p3x = cx + Math.cos(a1) * r1, p3z = cz + Math.sin(a1) * r1;
        const am = (a0 + a1) * 0.5;
        const nx = Math.cos(am) * 0.8, nz = Math.sin(am) * 0.8;
        const base = roof.vCount;
        roof.pos.push(p0x, y0, p0z, p1x, y0, p1z, p2x, y1, p2z, p3x, y1, p3z);
        roof.norm.push(nx, 0.55, nz, nx, 0.55, nz, nx, 0.72, nz, nx, 0.72, nz);
        roof.uv.push(0.02, 0.02, 0.08, 0.02, 0.02, 0.08, 0.08, 0.08);
        roof.idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        roof.vCount += 4;
      }
    }
  }

  function appendExtrudedPolygon(body, roof, pitch, poly, baseY, height, sinkDepth, bldMeta) {
    const n = poly.length;
    if (n < 3) return;
    const tris = earClipXZ(poly);
    const topY = baseY + height;
    const botY = baseY - sinkDepth;
    if (body.vCount + n * 5 >= MAX_VERTS_U16) return;

    // 1) Walls with upright world-meter UV scale (u = 6m/2-bays, v = 3.4m/floor)
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const nx = -dz / len, nz = dx / len;
      const base = body.vCount;
      body.pos.push(
        a[0], botY, a[1],
        b[0], botY, b[1],
        a[0], topY, a[1],
        b[0], topY, b[1]
      );
      body.norm.push(nx, 0, nz,  nx, 0, nz,  nx, 0, nz,  nx, 0, nz);
      const uLen = len / 6.0;
      const vLen = (height + sinkDepth) / 3.4;
      // v=0 at top cornice, v=vLen at base so canvas windows render upright!
      body.uv.push(0, vLen,  uLen, vLen,  0, 0,  uLen, 0);
      body.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      body.vCount += 4;
    }

    // 2) Roof cap (solid plaster corner UV so no windows ever appear on flat roofs!)
    const rBase = body.vCount;
    for (let i = 0; i < n; i++) {
      body.pos.push(poly[i][0], topY, poly[i][1]);
      body.norm.push(0, 1, 0);
      body.uv.push(0.02, 0.02);
    }
    for (let t = 0; t < tris.length; t += 3) {
      body.idx.push(rBase + tris[t], rBase + tris[t + 1], rBase + tris[t + 2]);
    }
    body.vCount += n;

    // 3) Roof Grammar: dome/shikhara, sloped hipped roof (alpine/coastal), or parapet + tank/AC
    const cx = bldMeta.x, cz = bldMeta.z;
    const minSpan = Math.min(bldMeta.w || 8, bldMeta.d || 8);
    const wantDome = bldMeta.k === 't' || bldMeta.rf === 'd';
    const wantPitch = !wantDome && pitch && (bldMeta.rf === 'p' || (state.biome.slopedRoofs && bldMeta.k === 'h' && n <= 8 && height < 18));

    if (wantDome && roof) {
      appendDomeSpire(roof, cx, cz, topY, clamp(minSpan * 0.34, 2.0, 5.2));
    } else if (wantPitch) {
      appendPitchedRoof(pitch, poly, cx, cz, topY, clamp(minSpan * 0.28, 1.5, 4.4));
    } else if (roof && roof.vCount + n * 4 < MAX_VERTS_U16) {
      const pTop = topY + 0.42;
      for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const nx = -dz / len, nz = dx / len;
        const base = roof.vCount;
        roof.pos.push(
          a[0], topY, a[1],  b[0], topY, b[1],
          a[0], pTop, a[1],  b[0], pTop, b[1]
        );
        roof.norm.push(nx, 0.15, nz,  nx, 0.15, nz,  nx, 0.15, nz,  nx, 0.15, nz);
        roof.uv.push(0.02, 0.02,  0.08, 0.02,  0.02, 0.08,  0.08, 0.08);
        roof.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        roof.vCount += 4;
      }
      // Deterministic rooftop water tank / AC penthouse for realistic Indian skylines
      const seed = hash2(cx * 0.37, cz * 0.41);
      if (seed > 0.46 && minSpan > 5.0) {
        const ox = cx + (hash2(cz * 0.2, cx * 0.3) - 0.5) * minSpan * 0.35;
        const oz = cz + (hash2(cx * 0.5, cz * 0.1) - 0.5) * minSpan * 0.35;
        if (bldMeta.k === 'c' || height > 12) {
          appendBox(roof, ox, topY, oz, 2.8, 2.0, 2.8);
        } else {
          appendBox(roof, ox, topY, oz, 1.4, 1.5, 1.4);
        }
      }
    }
  }

  function buildBuildingMeshes(gl) {
    const bHome = newBuilder(), bTerra = newBuilder(), bComm = newBuilder(), bInd = newBuilder(), bRoof = newBuilder(), bPitch = newBuilder();
    for (let i = 0; i < state.buildings.length; i++) {
      const b = state.buildings[i];
      const poly = getBuildingWorldPoly(b);
      if (!poly) continue;
      b._poly = poly;
      let minY = 99999, maxY = -99999;
      for (let p = 0; p < poly.length; p++) {
        const gy = getGroundY(poly[p][0], poly[p][1]);
        if (gy < minY) minY = gy;
        if (gy > maxY) maxY = gy;
      }
      const sink = clamp((maxY - minY) + 1.4, 1.4, 8.5);
      const baseY = maxY;
      const target = b.k === 'c' ? bComm : (b.k === 'i' ? bInd : (i % 3 === 0 ? bTerra : bHome));
      appendExtrudedPolygon(target, bRoof, bPitch, poly, baseY, b.h || 5.5, sink, b);
    }
    return {
      home: makeMesh(gl, bHome.pos, bHome.norm, bHome.uv, bHome.idx),
      terra: makeMesh(gl, bTerra.pos, bTerra.norm, bTerra.uv, bTerra.idx),
      comm: makeMesh(gl, bComm.pos, bComm.norm, bComm.uv, bComm.idx),
      ind: makeMesh(gl, bInd.pos, bInd.norm, bInd.uv, bInd.idx),
      roof: makeMesh(gl, bRoof.pos, bRoof.norm, bRoof.uv, bRoof.idx),
      pitch: makeMesh(gl, bPitch.pos, bPitch.norm, bPitch.uv, bPitch.idx)
    };
  }

  // =========================================================================
  // Smooth Intersection Hubs (Graph nodes where degree >= 3!)
  // =========================================================================
  function buildJunctionMesh(gl) {
    const nodes = new Map();
    const snap = 3.5;
    function addEnd(x, z, w, isDirt) {
      if (isDirt) return;
      const k = Math.round(x / snap) + ',' + Math.round(z / snap);
      let n = nodes.get(k);
      if (!n) { n = { x, z, deg: 0, maxW: w }; nodes.set(k, n); }
      n.deg++;
      if (w > n.maxW) n.maxW = w;
    }
    for (let i = 0; i < state.roads.length; i++) {
      const r = state.roads[i];
      if (r.pts.length < 2) continue;
      const isDirt = r.cls === 'd';
      const f = r.pts[0], l = r.pts[r.pts.length - 1];
      addEnd(f[0], f[1], r.w, isDirt);
      addEnd(l[0], l[1], r.w, isDirt);
    }
    const b = newBuilder();
    const segs = 12;
    nodes.forEach((n) => {
      if (n.deg < 3 || b.vCount + segs + 1 >= MAX_VERTS_U16) return;
      const rad = Math.max(4.5, n.maxW * 0.62);
      const cy = sampleRawDemY(n.x, n.z) + 0.165;
      const cIdx = b.vCount;
      b.pos.push(n.x, cy, n.z);
      b.norm.push(0, 1, 0);
      b.uv.push(0.5, 0.5);
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const vx = n.x + Math.cos(a) * rad;
        const vz = n.z + Math.sin(a) * rad;
        b.pos.push(vx, cy, vz);
        b.norm.push(0, 1, 0);
        b.uv.push(0.5 + Math.cos(a) * 0.3, 0.5 + Math.sin(a) * 0.3);
      }
      for (let s = 0; s < segs; s++) {
        const next = (s + 1) % segs;
        b.idx.push(cIdx, cIdx + 1 + next, cIdx + 1 + s);
      }
      b.vCount += segs + 1;
    });
    return makeMesh(gl, b.pos, b.norm, b.uv, b.idx);
  }

  // =========================================================================
  // Merged Biome-Specific Trees (2 draw calls total for all 150 trees!)
  // =========================================================================
  function appendCone(b, cx, by, cz, r, h, segs) {
    if (b.vCount + segs * 3 >= MAX_VERTS_U16) return;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      const x0 = cx + Math.cos(a0) * r, z0 = cz + Math.sin(a0) * r;
      const x1 = cx + Math.cos(a1) * r, z1 = cz + Math.sin(a1) * r;
      const base = b.vCount;
      b.pos.push(x0, by, z0, x1, by, z1, cx, by + h, cz);
      const nx = Math.cos(am) * 0.82, nz = Math.sin(am) * 0.82;
      b.norm.push(nx, 0.55, nz, nx, 0.55, nz, nx, 0.72, nz);
      b.uv.push(0, 0, 1, 0, 0.5, 1);
      b.idx.push(base, base + 2, base + 1);
      b.vCount += 3;
    }
  }

  function buildTreeMeshes(gl) {
    const trunks = newBuilder();
    const foliage = newBuilder();
    const style = state.biome.treeStyle || 'canopy';
    for (let i = 0; i < state.trees.length; i++) {
      const tr = state.trees[i];
      const ty = getGroundY(tr.x, tr.z);
      const s = tr.s || 1.0;
      if (style === 'pine') {
        appendBox(trunks, tr.x, ty, tr.z, 0.45 * s, 2.8 * s, 0.45 * s);
        appendCone(foliage, tr.x, ty + 2.0 * s, tr.z, 2.3 * s, 4.6 * s, 7);
        appendCone(foliage, tr.x, ty + 4.4 * s, tr.z, 1.65 * s, 3.8 * s, 7);
      } else if (style === 'palm') {
        appendBox(trunks, tr.x, ty, tr.z, 0.36 * s, 7.6 * s, 0.36 * s);
        // Radiating tropical palm fronds (6 drooping blade triangles)
        const crownY = ty + 7.5 * s;
        for (let f = 0; f < 6 && foliage.vCount + 4 < MAX_VERTS_U16; f++) {
          const ang = tr.r + (f / 6) * Math.PI * 2;
          const dx = Math.cos(ang), dz = Math.sin(ang);
          const px = -dz * 0.52 * s, pz = dx * 0.52 * s;
          const tipX = tr.x + dx * 3.8 * s, tipZ = tr.z + dz * 3.8 * s;
          const tipY = crownY - 1.1 * s;
          const midX = tr.x + dx * 1.9 * s, midZ = tr.z + dz * 1.9 * s;
          const base = foliage.vCount;
          foliage.pos.push(
            tr.x, crownY + 0.15 * s, tr.z,
            midX - px, crownY + 0.65 * s, midZ - pz,
            midX + px, crownY + 0.65 * s, midZ + pz,
            tipX, tipY, tipZ
          );
          foliage.norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0.7, 0);
          foliage.uv.push(0, 0, 0.5, 0.5, 0.5, 0.5, 1, 1);
          foliage.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
          foliage.idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
          foliage.vCount += 4;
        }
      } else {
        // Broad neem / banyan canopy
        appendBox(trunks, tr.x, ty, tr.z, 0.58 * s, 3.2 * s, 0.58 * s);
        appendCone(foliage, tr.x, ty + 2.6 * s, tr.z, 2.9 * s, 3.6 * s, 7);
        appendCone(foliage, tr.x, ty + 4.0 * s, tr.z, 2.2 * s, 2.8 * s, 7);
      }
    }
    return {
      trunks: makeMesh(gl, trunks.pos, trunks.norm, trunks.uv, trunks.idx),
      foliage: makeMesh(gl, foliage.pos, foliage.norm, foliage.uv, foliage.idx)
    };
  }

  function buildAreaMeshes(gl) {
    const water = newBuilder();
    const park = newBuilder();
    for (let i = 0; i < state.areas.length; i++) {
      const a = state.areas[i];
      if (a.k !== 'w' && a.k !== 'g' && a.k !== 'f') continue;
      let poly = Array.isArray(a.fp) && a.fp.length >= 3 ? cleanPolygon(a.fp) : null;
      if (!poly) {
        const hw = a.w * 0.5, hd = a.d * 0.5;
        poly = cleanPolygon([[a.x - hw, a.z - hd], [a.x + hw, a.z - hd], [a.x + hw, a.z + hd], [a.x - hw, a.z + hd]]);
      }
      if (!poly) continue;
      const target = a.k === 'w' ? water : park;
      const lift = a.k === 'w' ? 0.06 : 0.02;
      if (target.vCount + poly.length >= MAX_VERTS_U16) continue;
      const tris = earClipXZ(poly);
      const base = target.vCount;
      for (let p = 0; p < poly.length; p++) {
        const vx = poly[p][0], vz = poly[p][1];
        target.pos.push(vx, getGroundY(vx, vz) + lift, vz);
        target.norm.push(0, 1, 0);
        target.uv.push(vx * 0.04, vz * 0.04);
      }
      for (let t = 0; t < tris.length; t += 3) {
        target.idx.push(base + tris[t], base + tris[t + 1], base + tris[t + 2]);
      }
      target.vCount += poly.length;
    }
    return {
      water: makeMesh(gl, water.pos, water.norm, water.uv, water.idx),
      park: makeMesh(gl, park.pos, park.norm, park.uv, park.idx)
    };
  }

  // =========================================================================
  // Lifecycle: Clear & Load
  // =========================================================================
  function clear(gl) {
    disposeMesh(gl, state.terrainMesh);
    disposeMesh(gl, state.pavedRoadMesh);
    disposeMesh(gl, state.dirtRoadMesh);
    disposeMesh(gl, state.junctionMesh);
    disposeMesh(gl, state.guardrailMesh);
    disposeMesh(gl, state.waterMesh);
    disposeMesh(gl, state.parkMesh);
    disposeMesh(gl, state.bldHomeMesh);
    disposeMesh(gl, state.bldTerraMesh);
    disposeMesh(gl, state.bldCommMesh);
    disposeMesh(gl, state.bldIndMesh);
    disposeMesh(gl, state.bldRoofMesh);
    disposeMesh(gl, state.bldPitchMesh);
    disposeMesh(gl, state.treeTrunkMesh);
    disposeMesh(gl, state.treeFoliageMesh);
    state.terrainMesh = state.pavedRoadMesh = state.dirtRoadMesh = state.junctionMesh = state.guardrailMesh = null;
    state.waterMesh = state.parkMesh = null;
    state.bldHomeMesh = state.bldTerraMesh = state.bldCommMesh = state.bldIndMesh = state.bldRoofMesh = state.bldPitchMesh = null;
    state.treeTrunkMesh = state.treeFoliageMesh = null;
    state.active = false;
    state.roads = [];
    state.roadSegs = [];
    state.roadHash = createSpatialHash();
    state.roadGraph = [];
    state.endpointMap = new Map();
    state.traffic = [];
    state.buildings = [];
    state.buildingHash = createSpatialHash();
    state.areas = [];
    state.trees = [];
    state.treeHash = createSpatialHash();
    state.pois = [];
  }

  function load(gl, data) {
    clear(gl);
    state.name = data.name || 'Real Area';
    state.lat = Number(data.lat) || 22.0;
    state.lon = Number(data.lon) || 78.0;
    state.span = Math.max(250, Number(data.span) || 640);
    state.gridN = Math.max(2, Number(data.gridN) || 9);
    state.elev = Array.isArray(data.elev) && data.elev.length === state.gridN * state.gridN
      ? data.elev.map(Number)
      : new Array(state.gridN * state.gridN).fill(0);

    let minE = 9999, maxE = -9999;
    for (let i = 0; i < state.elev.length; i++) {
      if (state.elev[i] < minE) minE = state.elev[i];
      if (state.elev[i] > maxE) maxE = state.elev[i];
    }
    state.elevRelief = Math.max(0, maxE - minE);

    const rawRoads = Array.isArray(data.roads) ? data.roads : [];
    state.buildings = Array.isArray(data.buildings) ? data.buildings : [];
    state.areas = Array.isArray(data.areas) ? data.areas : [];
    state.pois = (Array.isArray(data.pois) ? data.pois : []).map((p) => ({
      x: Number(p.x) || 0, z: Number(p.z) || 0,
      t: p.t === 'petrol' ? 'petrol' : 'dhaba',
      n: p.n || 'Stop',
      visitedAt: -999
    }));

    // 1) Smooth road polylines using Centripetal Catmull-Rom splines & populate O(1) Spatial Hash
    state.roads = [];
    state.roadSegs = [];
    state.roadHash = createSpatialHash();
    let bestSpawn = null, bestScore = 99999;

    for (let i = 0; i < rawRoads.length; i++) {
      const r = rawRoads[i];
      const cls = r.c || r.cls || 'r';
      const w = Number(r.w) || 6.5;
      const halfW = w * 0.5;
      const pts = smoothRoadPolyline(r.p || r.pts || [], cls);
      if (pts.length < 2) continue;
      state.roads.push({ cls, w, pts });

      for (let j = 0; j < pts.length - 1; j++) {
        const ax = pts[j][0], az = pts[j][1];
        const bx = pts[j + 1][0], bz = pts[j + 1][1];
        const dx = bx - ax, dz = bz - az;
        const len2 = dx * dx + dz * dz;
        if (len2 < 0.8) continue;

        let kappa = 0;
        if (j > 0) {
          const px = pts[j - 1][0], pz = pts[j - 1][1];
          const l1 = Math.hypot(ax - px, az - pz);
          const l2 = Math.sqrt(len2);
          const l3 = Math.hypot(bx - px, bz - pz);
          const denom = l1 * l2 * l3;
          if (denom > 0.2) {
            kappa = (2 * Math.abs((ax - px) * (bz - pz) - (az - pz) * (bx - px))) / denom;
          }
        }

        const seg = {
          ax, az, bx, bz, len2,
          ay: sampleRawDemY(ax, az),
          by: sampleRawDemY(bx, bz),
          cls, halfW, kappa, _qs: 0
        };
        state.roadSegs.push(seg);
        const pad = halfW + 16;
        hashInsertBox(
          state.roadHash,
          Math.min(ax, bx) - pad, Math.min(az, bz) - pad,
          Math.max(ax, bx) + pad, Math.max(az, bz) + pad,
          seg
        );

        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        const d0 = Math.hypot(mx, mz) - (cls === 'h' ? 80 : (cls === 'm' ? 45 : 0));
        if (d0 < bestScore) {
          bestScore = d0;
          bestSpawn = { x: mx, z: mz, yaw: Math.atan2(-dx, -dz) };
        }
      }
    }
    state.spawn = bestSpawn || { x: 0, z: 0, yaw: 0 };

    // 2) Populate O(1) building collision spatial hash
    state.buildingHash = createSpatialHash();
    for (let i = 0; i < state.buildings.length; i++) {
      const b = state.buildings[i];
      b._qs = 0;
      const rad = Math.hypot(b.w || 6, b.d || 6) * 0.52;
      hashInsertBox(state.buildingHash, b.x - rad, b.z - rad, b.x + rad, b.z + rad, b);
    }

    // 3) Deterministic tree scatter inside real forest/park polygons (strictly off-road!)
    state.trees = [];
    state.treeHash = createSpatialHash();
    for (let i = 0; i < state.areas.length && state.trees.length < 150; i++) {
      const a = state.areas[i];
      if (a.k !== 'f' && a.k !== 'g') continue;
      const count = a.k === 'f' ? 14 : 5;
      for (let t = 0; t < count && state.trees.length < 150; t++) {
        const rx = hash2(i * 17.3 + t, t * 5.9 + a.x * 0.01) - 0.5;
        const rz = hash2(t * 11.7 + a.z * 0.01, i * 13.1 + t) - 0.5;
        const tx = a.x + rx * a.w * 0.86;
        const tz = a.z + rz * a.d * 0.86;
        if (sampleRoadSurface(tx, tz).onRoad) continue;
        const tr = {
          x: tx, z: tz,
          s: 0.85 + hash2(tx * 0.13, tz * 0.09) * 0.95,
          r: hash2(tz * 0.07, tx * 0.11) * 6.28,
          _qs: 0
        };
        state.trees.push(tr);
        hashInsertBox(state.treeHash, tx - 3, tz - 3, tx + 3, tz + 3, tr);
      }
    }

    // 4) Run 6-Signal Universal Biome Classifier & build procedural textures
    state.biome = classifyBiome(data, state.buildings, state.areas, state.roadSegs);
    ensureFacadeTextures(gl);

    // 5) Build merged WebGL 1.0 meshes with SDF road carving, splines, hubs, guardrails, facades, roofs & biome trees
    state.terrainMesh = buildTerrainMesh(gl);
    const roadPack = buildRoadAndGuardrailMeshes(gl);
    state.pavedRoadMesh = roadPack.paved;
    state.dirtRoadMesh = roadPack.dirt;
    state.guardrailMesh = roadPack.rail;
    state.junctionMesh = buildJunctionMesh(gl);
    const areaPack = buildAreaMeshes(gl);
    state.waterMesh = areaPack.water;
    state.parkMesh = areaPack.park;
    const bldPack = buildBuildingMeshes(gl);
    state.bldHomeMesh = bldPack.home;
    state.bldTerraMesh = bldPack.terra;
    state.bldCommMesh = bldPack.comm;
    state.bldIndMesh = bldPack.ind;
    state.bldRoofMesh = bldPack.roof;
    state.bldPitchMesh = bldPack.pitch;
    const treePack = buildTreeMeshes(gl);
    state.treeTrunkMesh = treePack.trunks;
    state.treeFoliageMesh = treePack.foliage;

    // 6) Compute daytime solar direction from real latitude & clock hour (always bright daytime >= 28 deg!)
    state.sunDir = computeDaySunDir(state.lat);

    // 7) Build connected road traffic graph & spawn live Indian AI vehicles on paved roads
    buildTrafficGraph();

    state.active = true;
    return {
      spawn: state.spawn,
      roads: state.roads.length,
      buildings: state.buildings.length,
      pois: state.pois.length,
      biome: state.biome.label,
      traffic: state.traffic.length
    };
  }

  // =========================================================================
  // Phase 3: True Solar Direction Math (daytime-clamped >= 28 deg elevation)
  // =========================================================================
  function computeDaySunDir(latDeg) {
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 0);
    const dayOfYear = Math.floor((now - start) / 86400000);
    const decl = 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81)) * Math.PI / 180;
    const lat = clamp(Number(latDeg) || 22, -65, 65) * Math.PI / 180;
    // Use local hour, wrapped gently into bright daytime window (08:30..16:30)
    const rawHr = now.getHours() + now.getMinutes() / 60;
    const dayHr = clamp(rawHr >= 7 && rawHr <= 17.5 ? rawHr : 10.5, 8.5, 16.5);
    const hAng = (dayHr - 12.0) * 15.0 * Math.PI / 180;
    const sinEl = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hAng);
    const elev = Math.max(0.49, Math.asin(clamp(sinEl, -1, 1))); // >= ~28 deg always bright!
    const cosEl = Math.cos(elev);
    const az = Math.atan2(-Math.sin(hAng), Math.cos(lat) * Math.sin(decl) - Math.sin(lat) * Math.cos(decl) * Math.cos(hAng));
    const sx = Math.sin(az) * cosEl;
    const sy = Math.sin(elev);
    const sz = -Math.cos(az) * cosEl;
    const l = Math.hypot(sx, sy, sz) || 1;
    return [sx / l, sy / l, sz / l];
  }

  // Exact inverse WGS84 ENU conversion for seamless map edge streaming
  function localToLatLon(x, z) {
    const WGS84_A = 6378137.0;
    const WGS84_E2 = 0.00669437999014;
    const phi0 = state.lat * Math.PI / 180.0;
    const s = Math.sin(phi0), c = Math.max(0.15, Math.cos(phi0));
    const denom = 1.0 - WGS84_E2 * s * s;
    const rN = WGS84_A / Math.sqrt(denom);
    const rM = WGS84_A * (1.0 - WGS84_E2) / Math.pow(denom, 1.5);
    const radToDeg = 180.0 / Math.PI;
    return {
      lat: state.lat - (z / rM) * radToDeg,
      lon: state.lon + (x / (rN * c)) * radToDeg
    };
  }

  // =========================================================================
  // Phase 3: Live Real-Road Graph AI Traffic (Left-hand lane + kappa braking)
  // =========================================================================
  const TRAFFIC_COLORS = [
    [0.90, 0.90, 0.88], // White sedan
    [0.78, 0.22, 0.18], // Crimson car
    [0.24, 0.44, 0.68], // Blue hatch
    [0.82, 0.62, 0.16], // Mustard/taxi
    [0.54, 0.56, 0.58], // Silver
    [0.22, 0.52, 0.34]  // Forest green
  ];

  function buildTrafficGraph() {
    state.roadGraph = [];
    state.endpointMap = new Map();
    state.traffic = [];
    const snap = 7.0;
    function regEnd(x, z, edgeIdx, atEnd) {
      const k = Math.round(x / snap) + ',' + Math.round(z / snap);
      let list = state.endpointMap.get(k);
      if (!list) { list = []; state.endpointMap.set(k, list); }
      list.push({ edgeIdx, atEnd });
    }
    for (let i = 0; i < state.roads.length; i++) {
      const r = state.roads[i];
      if (r.cls === 'd' || r.pts.length < 2) continue;
      let totalLen = 0;
      const segLens = [];
      const segKappas = [];
      for (let j = 0; j < r.pts.length - 1; j++) {
        const l = Math.hypot(r.pts[j + 1][0] - r.pts[j][0], r.pts[j + 1][1] - r.pts[j][1]);
        segLens.push(l);
        totalLen += l;
        let k = 0;
        if (j > 0) {
          const p0 = r.pts[j - 1], p1 = r.pts[j], p2 = r.pts[j + 1];
          const l1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
          const l3 = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]);
          const den = l1 * l * l3;
          if (den > 0.3) k = (2 * Math.abs((p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]))) / den;
        }
        segKappas.push(k);
      }
      if (totalLen < 22) continue;
      const edgeIdx = state.roadGraph.length;
      state.roadGraph.push({ pts: r.pts, segLens, segKappas, w: r.w, cls: r.cls, totalLen });
      regEnd(r.pts[0][0], r.pts[0][1], edgeIdx, false);
      regEnd(r.pts[r.pts.length - 1][0], r.pts[r.pts.length - 1][1], edgeIdx, true);
    }
    if (!state.roadGraph.length) return;

    // Spawn up to 12 diverse Indian AI vehicles on connected paved roads
    const count = Math.min(12, Math.max(4, Math.floor(state.roadGraph.length * 0.45)));
    const types = ['sedan', 'auto', 'sedan', 'truck', 'sedan', 'bus'];
    for (let i = 0; i < count; i++) {
      const edgeIdx = Math.floor(hash2(i * 19.1, state.lat * 3.7) * state.roadGraph.length) % state.roadGraph.length;
      const edge = state.roadGraph[edgeIdx];
      const segIdx = Math.floor(hash2(i * 7.3, state.lon * 2.1) * (edge.pts.length - 1));
      const dir = (i % 2 === 0) ? 1 : -1;
      const type = (edge.cls === 'r' && (types[i % types.length] === 'bus' || types[i % types.length] === 'truck'))
        ? 'auto'
        : types[i % types.length];
      const cruise = type === 'bus' ? 9.5 : (type === 'truck' ? 8.8 : (type === 'auto' ? 7.6 : (edge.cls === 'h' ? 14.5 : 11.2)));
      const v = {
        edgeIdx, segIdx, t: 0.35 + (i % 5) * 0.1, dir,
        speed: cruise * 0.7, cruise,
        type,
        col: TRAFFIC_COLORS[i % TRAFFIC_COLORS.length],
        x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0
      };
      placeTrafficVehicle(v);
      state.traffic.push(v);
    }
  }

  function placeTrafficVehicle(v) {
    const edge = state.roadGraph[v.edgeIdx];
    if (!edge) return;
    const j = clamp(v.segIdx, 0, edge.pts.length - 2);
    const a = edge.pts[j], b = edge.pts[j + 1];
    const cx = a[0] + (b[0] - a[0]) * v.t;
    const cz = a[1] + (b[1] - a[1]) * v.t;
    const dx = (b[0] - a[0]) * v.dir, dz = (b[1] - a[1]) * v.dir;
    const len = Math.hypot(dx, dz) || 1;
    // Left-hand Indian traffic lane offset perpendicular to travel direction
    const leftX = dz / len, leftZ = -dx / len;
    const laneOff = clamp(edge.w * 0.24, 1.3, 2.5);
    v.x = cx + leftX * laneOff;
    v.z = cz + leftZ * laneOff;
    v.y = getGroundY(v.x, v.z);
    v.yaw = Math.atan2(-dx, -dz);
    const sl = getGroundSlope(v.x, v.z, v.yaw);
    v.pitch = sl.pitch;
    v.roll = sl.roll;
  }

  function updateTraffic(dt, playerX, playerZ) {
    if (!state.active || !state.traffic.length) return;
    const snap = 7.0;
    for (let i = 0; i < state.traffic.length; i++) {
      const v = state.traffic[i];
      const edge = state.roadGraph[v.edgeIdx];
      if (!edge) continue;
      const segIdx = clamp(v.segIdx, 0, edge.segLens.length - 1);
      const segLen = Math.max(0.5, edge.segLens[segIdx]);
      const kappa = Math.max(0.002, edge.segKappas[segIdx] || 0);
      // Curvature-physics safe cornering speed: v = sqrt(mu * g / kappa)
      const curveMax = Math.sqrt((4.6 * 1.0) / kappa);
      let targetSpeed = Math.min(v.cruise, curveMax);
      // Gentle proximity slow-down if right behind the player
      const dpx = playerX - v.x, dpz = playerZ - v.z;
      const dp2 = dpx * dpx + dpz * dpz;
      if (dp2 < 144) {
        const fwdX = -Math.sin(v.yaw), fwdZ = -Math.cos(v.yaw);
        if (dpx * fwdX + dpz * fwdZ > 2.0) targetSpeed = 0.0;
      }
      v.speed += (targetSpeed - v.speed) * Math.min(1, dt * 3.0);
      v.t += ((v.speed * dt) / segLen) * v.dir;

      if (v.t > 1.0 || v.t < 0.0) {
        if (v.dir > 0) {
          v.segIdx++;
          v.t = 0.02;
          if (v.segIdx >= edge.pts.length - 1) {
            const endPt = edge.pts[edge.pts.length - 1];
            const k = Math.round(endPt[0] / snap) + ',' + Math.round(endPt[1] / snap);
            const links = (state.endpointMap.get(k) || []).filter((l) => l.edgeIdx !== v.edgeIdx);
            if (links.length > 0) {
              const pick = links[(i + Math.floor(v.x + v.z) + 100) % links.length];
              v.edgeIdx = pick.edgeIdx;
              const nextEdge = state.roadGraph[pick.edgeIdx];
              if (pick.atEnd) { v.segIdx = nextEdge.pts.length - 2; v.t = 0.98; v.dir = -1; }
              else { v.segIdx = 0; v.t = 0.02; v.dir = 1; }
            } else {
              v.segIdx = edge.pts.length - 2; v.t = 0.98; v.dir = -1;
            }
          }
        } else {
          v.segIdx--;
          v.t = 0.98;
          if (v.segIdx < 0) {
            const endPt = edge.pts[0];
            const k = Math.round(endPt[0] / snap) + ',' + Math.round(endPt[1] / snap);
            const links = (state.endpointMap.get(k) || []).filter((l) => l.edgeIdx !== v.edgeIdx);
            if (links.length > 0) {
              const pick = links[(i + Math.floor(Math.abs(v.x - v.z))) % links.length];
              v.edgeIdx = pick.edgeIdx;
              const nextEdge = state.roadGraph[pick.edgeIdx];
              if (pick.atEnd) { v.segIdx = nextEdge.pts.length - 2; v.t = 0.98; v.dir = -1; }
              else { v.segIdx = 0; v.t = 0.02; v.dir = 1; }
            } else {
              v.segIdx = 0; v.t = 0.02; v.dir = 1;
            }
          }
        }
      }
      placeTrafficVehicle(v);
    }
  }

  function getTrafficBlips(px, pz, maxDist) {
    const out = [];
    for (let i = 0; i < state.traffic.length; i++) {
      const v = state.traffic[i];
      const dx = v.x - px, dz = v.z - pz;
      if (Math.abs(dx) < maxDist && Math.abs(dz) < maxDist) {
        out.push([Math.round(dx), Math.round(dz), (v.type === 'bus' || v.type === 'truck') ? 'T' : 'c']);
      }
    }
    return out;
  }

  // Exact 2D polygon collision resolution against real building footprints (L/U/T shapes!)
  function pointInPolyXZ(x, z, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], zi = poly[i][1];
      const xj = poly[j][0], zj = poly[j][1];
      const intersect = ((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-6) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function resolveBuildingCollision(x, z, pad) {
    const blds = hashQueryRadius(state.buildingHash, x, z, 36, scratchQuery);
    for (let bi = 0; bi < blds.length; bi++) {
      const poly = blds[bi]._poly;
      if (!poly || poly.length < 3) continue;
      let bestD2 = 1e12, bestCx = 0, bestCz = 0, bestNx = 0, bestNz = 1;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const vx = b[0] - a[0], vz = b[1] - a[1];
        const l2 = vx * vx + vz * vz;
        if (l2 < 1e-5) continue;
        const t = clamp(((x - a[0]) * vx + (z - a[1]) * vz) / l2, 0, 1);
        const cx = a[0] + vx * t, cz = a[1] + vz * t;
        const dx = x - cx, dz = z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestCx = cx; bestCz = cz;
          const len = Math.sqrt(l2);
          // Outward edge normal for normalized +Y-up XZ CCW polygon
          bestNx = -vz / len; bestNz = vx / len;
        }
      }
      const inside = pointInPolyXZ(x, z, poly);
      if (inside || bestD2 < pad * pad) {
        const dist = Math.sqrt(bestD2);
        let nx = bestNx, nz = bestNz;
        if (!inside && dist > 1e-4) {
          nx = (x - bestCx) / dist;
          nz = (z - bestCz) / dist;
        }
        const push = inside ? (dist + pad + 0.14) : (pad - dist + 0.12);
        return { hit: true, nx, nz, push };
      }
    }
    return null;
  }

  global.RealMapWorld = {
    state,
    load,
    clear,
    getGroundY,
    getGroundSlope,
    sampleRoadSurface,
    queryNearbyBuildings,
    queryNearbyTrees,
    resolveBuildingCollision,
    updateTraffic,
    getTrafficBlips,
    localToLatLon,
    getRadarSegments
  };
})(window);
