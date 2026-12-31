// Highway Dhaba 3D — Custom Procedural PBR GLSL Shaders (WebGL 1.0 compatible)
// Implements: Clear Coat, Sunlit Asphalt Roughness, ACES Filmic Tone Mapping,
// Atmospheric Daylight Haze, Procedural Sunny/Golden/Rain Sky Dome, Soft Cones & Particles.

(function (global) {
  'use strict';

  const ACES_GLSL = `
    vec3 acesFilm(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }
    vec3 colorGrade(vec3 col, float exposure, vec3 shadowTint, vec3 hiTint) {
      col = max(col, vec3(0.0)) * exposure;
      col = acesFilm(col);
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col * shadowTint, col * hiTint, smoothstep(0.12, 0.78, luma));
      // Mild contrast S-curve + true linear->sRGB output
      col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
      return clamp(col, 0.0, 1.0);
    }
  `;

  // 1) PBR / Clear-Coat / Textured Surface Shader (handles trucks, terrain, road, dhabas, props)
  const PBR_VERT = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute vec2 aUv;

    uniform mat4 uModel;
    uniform mat4 uViewProj;
    uniform mat3 uNormalMat;

    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec2 vUv;

    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNormal = normalize(uNormalMat * aNormal);
      vUv = aUv;
      gl_Position = uViewProj * wp;
    }
  `;

  const PBR_FRAG = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
    #else
      precision mediump float;
    #endif

    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec2 vUv;

    uniform sampler2D uTex;
    uniform sampler2D uRoughTex;
    uniform float uUseTex;
    uniform float uUseRoughTex;
    uniform vec3 uBaseColor;
    uniform vec3 uEmissive;
    uniform float uRoughness;
    uniform float uMetalness;
    uniform float uClearCoat;
    uniform float uWetness;
    uniform float uAlpha;
    uniform float uUvScaleX;
    uniform float uUvScaleY;

    uniform vec3 uCamPos;
    uniform vec3 uMoonDir;
    uniform vec3 uMoonColor;
    uniform vec3 uAmbientColor;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uExposure;
    uniform vec3 uShadowTint;
    uniform vec3 uHiTint;
    uniform float uTime;

    // 4 dynamic point lights: [0,1] player/dhaba amber lights, [2,3] oncoming headlights
    uniform vec3 uLightPos[4];
    uniform vec3 uLightCol[4];
    uniform float uLightRange[4];

    // Forward headlight cone glow projected onto road & objects
    uniform vec3 uHeadOrigin;
    uniform vec3 uHeadDir;
    uniform float uHeadPower;
    uniform vec3 uHeadColor;
    uniform float uLightning;

    ${ACES_GLSL}

    void main() {
      vec2 uv = vec2(vUv.x * uUvScaleX, vUv.y * uUvScaleY);
      // Convert sRGB base colors & canvas textures into linear light space (kills double-gamma washout!)
      vec3 albedo = pow(max(uBaseColor, vec3(0.0)), vec3(2.2));
      if (uUseTex > 0.5) {
        vec3 t = texture2D(uTex, uv).rgb;
        albedo *= pow(max(t, vec3(0.0)), vec3(2.2));
      }

      float rough = uRoughness;
      float puddleMask = 0.0;
      if (uUseRoughTex > 0.5) {
        vec3 rt = texture2D(uRoughTex, uv).rgb;
        rough = mix(0.84, 0.42, rt.r * uWetness);
        puddleMask = rt.r * uWetness * 0.55;
      }

      vec3 N = normalize(vNormal);
      // Lightweight WebGL 1.0 safe procedural surface bump detail (wet tarmac micro-grain & rocky cliff strata)
      if (uUseRoughTex > 0.5) {
        float g1 = sin(vWorldPos.x * 13.0 + sin(vWorldPos.z * 9.0) * 1.4);
        float g2 = cos(vWorldPos.z * 17.0 - vWorldPos.x * 6.0);
        float amp = (1.0 - puddleMask) * 0.065;
        N = normalize(N + vec3(g1 * amp, 0.0, g2 * amp));
      } else if (uUseTex > 0.5 && uRoughness > 0.85) {
        float strata = sin(vWorldPos.y * 2.4 + sin(vWorldPos.z * 0.35) * 1.8);
        float grit = cos(vWorldPos.z * 1.9 + vWorldPos.y * 3.1);
        N = normalize(N + vec3(grit * 0.08, strata * 0.14, grit * 0.06));
      }
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uMoonDir);
      vec3 H = normalize(L + V);
      float ndv = max(dot(N, V), 0.0);

      // Natural daylight hemisphere ambient fill (sky blue above, warm sunlit ground bounce below)
      float hemi = N.y * 0.5 + 0.5;
      vec3 flashAmb = vec3(0.28, 0.34, 0.44) * uLightning;
      vec3 col = albedo * mix(uAmbientColor * 0.56 + flashAmb * 0.14, uAmbientColor * 1.12 + flashAmb, hemi);

      // Directional sunlight diffuse + soft controlled specular highlight
      float ndl = max(dot(N, L), 0.0);
      vec3 diff = albedo * (1.0 - uMetalness * 0.58) * ndl;
      float shininess = mix(110.0, 10.0, rough * rough);
      float ndh = max(dot(N, H), 0.0001);
      vec3 f0 = mix(vec3(0.03), albedo, uMetalness);
      float fres = pow(max(1.0 - ndv, 0.0001), 4.0);
      vec3 specColor = mix(f0, vec3(1.0), fres * (1.0 - rough * 0.84));
      vec3 spec = specColor * pow(ndh, shininess) * mix(0.42, 0.04, rough);

      // Restrained satin clear-coat highlight (no plastic/mirror glare)
      if (uClearCoat > 0.01) {
        float ccSpec = pow(ndh, 96.0) * (0.18 + 0.36 * fres) * uClearCoat;
        vec3 R = reflect(-V, N);
        vec3 envRefl = mix(uFogColor * 0.38, uMoonColor * 0.32, clamp(R.y * 0.8 + 0.2, 0.0, 1.0));
        col += envRefl * (0.012 + 0.06 * fres) * uClearCoat;
        spec += vec3(1.0, 0.99, 0.95) * ccSpec;
      }

      col += (diff + spec) * uMoonColor;

      // Subtle damp asphalt sheen (low mirror intensity so road stays readable)
      if (puddleMask > 0.04) {
        vec3 R = reflect(-V, N);
        vec3 skyRefl = mix(uFogColor * 0.82, uMoonColor * 0.72, clamp(R.y * 1.4 + 0.1, 0.0, 1.0));
        float pFres = 0.16 + 0.84 * pow(max(1.0 - ndv, 0.0001), 3.0);
        float rip = sin(vWorldPos.x * 18.0 + uTime * 9.5) * sin(vWorldPos.z * 18.0 - uTime * 8.0);
        col = mix(col, skyRefl * (0.68 + 0.10 * rip), puddleMask * pFres * 0.18);
      }

      // Dynamic point lights (warm amber Dhabas, sodium streetlamps, oncoming bright headlights)
      for (int i = 0; i < 4; i++) {
        vec3 lp = uLightPos[i] - vWorldPos;
        float dist = length(lp);
        float rng = uLightRange[i];
        if (dist < rng && rng > 0.1) {
          vec3 ldir = lp / max(dist, 0.001);
          float att = clamp(1.0 - dist / rng, 0.0, 1.0);
          att = att * att * (1.25 - 0.25 * att);
          float lndl = max(dot(N, ldir), 0.0);
          vec3 lh = normalize(ldir + V);
          float lShin = mix(84.0, 8.0, rough * rough);
          float lSpec = pow(max(dot(N, lh), 0.0001), lShin) * (0.42 + puddleMask * 1.05 + uClearCoat * 0.55);
          col += (albedo * lndl * 1.35 + mix(vec3(1.0), uLightCol[i], 0.45) * lSpec * 0.42) * uLightCol[i] * att;
        }
      }

      // Player dramatic dual-beam projected headlight pool carving through midnight darkness
      vec3 toFrag = vWorldPos - uHeadOrigin;
      float fDist = length(toFrag);
      if (fDist > 0.5 && fDist < 125.0 && uHeadPower > 0.01) {
        vec3 fDir = toFrag / fDist;
        float spot = dot(fDir, normalize(uHeadDir));
        float cone = smoothstep(0.72, 0.94, spot);
        float core = smoothstep(0.90, 0.985, spot);
        float distAtt = clamp(1.0 - fDist / 125.0, 0.0, 1.0);
        distAtt *= distAtt;
        float beamNdl = max(dot(N, -fDir), 0.0);
        vec3 bH = normalize(-fDir + V);
        float bSpec = pow(max(dot(N, bH), 0.0001), mix(64.0, 10.0, rough)) * (0.16 + puddleMask * 0.72);
        vec3 beamCol = uHeadColor;
        float boost = (1.0 + core * 0.9) * uHeadPower;
        col += (albedo * beamNdl * 2.3 + beamCol * bSpec) * beamCol * cone * distAtt * boost;
      }

      // Emissive lights stay vivid and glowing in ACES filmic space
      col += uEmissive;

      // Exponential volumetric fog melting peaks cleanly into dark midnight horizon
      float viewDist = length(vWorldPos - uCamPos);
      float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * viewDist * viewDist);
      fogFactor = clamp(fogFactor, 0.0, 1.0);
      col = mix(col, uFogColor, fogFactor);

      col = colorGrade(col, uExposure, uShadowTint, uHiTint);
      gl_FragColor = vec4(col, uAlpha);
    }
  `;

  // 2) Procedural HDRI Night / Dusk Sky Dome Shader (Crisp Pinpoint Stars + Layered Clouds + Moon)
  const SKY_VERT = `
    attribute vec3 aPos;
    uniform mat4 uViewProjNoTrans;
    varying vec3 vDir;
    void main() {
      vDir = aPos;
      vec4 p = uViewProjNoTrans * vec4(aPos, 1.0);
      gl_Position = p.xyww;
    }
  `;

  const SKY_FRAG = `
    precision mediump float;
    varying vec3 vDir;
    uniform vec3 uZenithColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uMoonDir;
    uniform vec3 uMoonColor;
    uniform float uStarVis;
    uniform float uTime;
    uniform float uExposure;
    uniform float uLightning;

    ${ACES_GLSL}

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }
    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 3; i++) {
        v += a * noise(p);
        p *= 2.07;
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 d = normalize(vDir);
      float elev = clamp(d.y, 0.0001, 1.0);
      vec3 sky = mix(uHorizonColor, uZenithColor, pow(elev, 0.52));

      // Warm horizon atmospheric glow near sun azimuth
      float md = max(dot(d, normalize(uMoonDir)), 0.0001);
      float sunScatter = pow(md, 6.0) * (1.0 - elev * 0.65) * 0.22;
      sky += uMoonColor * sunScatter;

      // Soft sunlit cumulus clouds drifting across the daytime sky
      if (d.y > 0.015) {
        vec2 cuv = d.xz / (d.y + 0.22) * 1.45 + vec2(uTime * 0.010, uTime * 0.004);
        float c = fbm(cuv);
        float c2 = fbm(cuv * 2.15 - vec2(uTime * 0.006, 0.0));
        float cloud = c * 0.72 + c2 * 0.28;
        float cMask = smoothstep(0.47, 0.80, cloud) * smoothstep(0.015, 0.20, d.y);
        float sunLit = smoothstep(0.42, 0.82, cloud);
        float rim = smoothstep(0.46, 0.78, cloud) * pow(md, 3.5);
        vec3 shadeBase = mix(uHorizonColor * 0.82, uZenithColor * 0.85, 0.35);
        vec3 brightTop = mix(vec3(0.92, 0.95, 0.98), uMoonColor * 1.05, 0.28);
        vec3 cloudCol = mix(shadeBase, brightTop, sunLit) + uMoonColor * rim * 0.28;
        cloudCol += vec3(0.28, 0.32, 0.42) * uLightning * smoothstep(0.38, 0.85, cloud);
        sky = mix(sky, cloudCol, cMask * 0.74);
      }

      // Crisp daytime Sun disc + soft golden atmospheric halo
      float halo = pow(md, 20.0) * 0.16 + pow(md, 140.0) * 0.42;
      float disc = smoothstep(0.9978, 0.9988, md);
      sky += uMoonColor * (halo + disc * 1.85);

      sky = colorGrade(sky, uExposure, vec3(0.98, 0.99, 1.02), vec3(1.02, 1.00, 0.97));
      gl_FragColor = vec4(sky, 1.0);
    }
  `;

  // 3) Additive / Transparent Shader (Volumetric Light Cones, Puddle Reflections, Glow Halos, Contact Shadows)
  const ADD_VERT = `
    attribute vec3 aPos;
    attribute vec2 aUv;
    uniform mat4 uModel;
    uniform mat4 uViewProj;
    varying vec2 vUv;
    void main() {
      vUv = aUv;
      gl_Position = uViewProj * uModel * vec4(aPos, 1.0);
    }
  `;

  const ADD_FRAG = `
    precision mediump float;
    varying vec2 vUv;
    uniform sampler2D uTex;
    uniform float uUseTex;
    uniform vec3 uColor;
    uniform float uAlpha;
    uniform float uFadePow;

    void main() {
      float a = uAlpha;
      vec3 c = uColor;
      if (uUseTex > 0.5) {
        vec4 t = texture2D(uTex, vUv);
        c *= t.rgb;
        a *= t.a;
      } else {
        // Soft volumetric beam falloff along V (0 = bright origin, 1 = faded tip)
        float edgeX = 1.0 - abs(vUv.x * 2.0 - 1.0);
        edgeX = smoothstep(0.0, 1.0, edgeX);
        float along = pow(max(clamp(1.0 - vUv.y, 0.0, 1.0), 0.0001), uFadePow);
        a *= edgeX * along;
      }
      gl_FragColor = vec4(c, a);
    }
  `;

  // 4) Rain Streaks & Mist Particle Line/Quad Shader
  const LINE_VERT = `
    attribute vec3 aPos;
    attribute float aAlpha;
    uniform mat4 uViewProj;
    varying float vAlpha;
    void main() {
      vAlpha = aAlpha;
      gl_Position = uViewProj * vec4(aPos, 1.0);
    }
  `;

  const LINE_FRAG = `
    precision mediump float;
    varying float vAlpha;
    uniform vec3 uColor;
    uniform float uGlobalAlpha;
    void main() {
      gl_FragColor = vec4(uColor, vAlpha * uGlobalAlpha);
    }
  `;

  // Bulletproof fallback PBR fragment shader for strict/older mobile GPU compilers
  const PBR_SAFE_FRAG = `
    precision mediump float;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying vec2 vUv;
    uniform sampler2D uTex;
    uniform float uUseTex;
    uniform vec3 uBaseColor;
    uniform vec3 uEmissive;
    uniform float uAlpha;
    uniform float uUvScaleX;
    uniform float uUvScaleY;
    uniform vec3 uCamPos;
    uniform vec3 uMoonDir;
    uniform vec3 uMoonColor;
    uniform vec3 uAmbientColor;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uExposure;
    void main() {
      vec2 uv = vec2(vUv.x * uUvScaleX, vUv.y * uUvScaleY);
      vec3 albedo = uBaseColor;
      if (uUseTex > 0.5) albedo *= texture2D(uTex, uv).rgb;
      vec3 N = normalize(vNormal);
      vec3 L = normalize(uMoonDir);
      float ndl = max(dot(N, L), 0.0);
      vec3 col = albedo * (uAmbientColor * 1.15 + uMoonColor * ndl * 0.95) + uEmissive;
      float d = length(vWorldPos - uCamPos);
      float fogF = clamp(1.0 - exp(-uFogDensity * uFogDensity * d * d), 0.0, 1.0);
      col = mix(col, uFogColor, fogF) * uExposure;
      col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), uAlpha);
    }
  `;

  const SKY_SAFE_FRAG = `
    precision mediump float;
    varying vec3 vDir;
    uniform vec3 uZenithColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uMoonDir;
    uniform vec3 uMoonColor;
    void main() {
      vec3 d = normalize(vDir);
      float elev = clamp(d.y, 0.0, 1.0);
      vec3 sky = mix(uHorizonColor, uZenithColor, sqrt(elev));
      float md = max(dot(d, normalize(uMoonDir)), 0.0);
      sky += uMoonColor * smoothstep(0.996, 0.999, md) * 1.3;
      gl_FragColor = vec4(clamp(sky, 0.0, 1.0), 1.0);
    }
  `;

  function compileShader(gl, type, src, label, errors) {
    const sh = gl.createShader(type);
    if (!sh) {
      const msg = label + ': createShader returned null';
      console.error(msg);
      if (errors) errors.push(msg);
      return null;
    }
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'unknown compile error';
      console.error('Shader compile error [' + label + ']:', log);
      if (errors) errors.push(label + ': ' + log);
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc, label, errors) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, label + '.vs', errors);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, label + '.fs', errors);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'unknown link error';
      console.error('Program link error [' + label + ']:', log);
      if (errors) errors.push(label + ' link: ' + log);
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  global.DhabaShaders = {
    createAll(gl) {
      const errors = [];
      let pbr = createProgram(gl, PBR_VERT, PBR_FRAG, 'pbr', errors);
      let usedFallbackPbr = false;
      if (!pbr) {
        pbr = createProgram(gl, PBR_VERT, PBR_SAFE_FRAG, 'pbr_safe', errors);
        usedFallbackPbr = !!pbr;
      }
      let sky = createProgram(gl, SKY_VERT, SKY_FRAG, 'sky', errors);
      if (!sky) {
        sky = createProgram(gl, SKY_VERT, SKY_SAFE_FRAG, 'sky_safe', errors);
      }
      const add = createProgram(gl, ADD_VERT, ADD_FRAG, 'add', errors);
      const line = createProgram(gl, LINE_VERT, LINE_FRAG, 'line', errors);
      return { pbr, sky, add, line, errors, usedFallbackPbr };
    }
  };
})(window);
