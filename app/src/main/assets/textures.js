// Highway Dhaba 3D — Procedural HTML5 Canvas Texture Generators (100% offline, zero PNG downloads)

(function (global) {
  'use strict';

  function isPow2(v) {
    return (v & (v - 1)) === 0;
  }

  function uploadTex(gl, canvas, repeat) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    const pot = isPow2(canvas.width) && isPow2(canvas.height);
    const wrap = repeat && pot ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (pot) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    return tex;
  }

  // Deterministic pseudo-random for crisp consistent asphalt grain
  function seeded(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function createAsphaltAndRoughness(gl) {
    const size = 512;
    const diff = document.createElement('canvas');
    diff.width = size; diff.height = size;
    const ctx = diff.getContext('2d');

    const rough = document.createElement('canvas');
    rough.width = size; rough.height = size;
    const rctx = rough.getContext('2d');

    const rnd = seeded(4049);

    // Base dark wet tarmac
    ctx.fillStyle = '#1b2129';
    ctx.fillRect(0, 0, size, size);

    // Default roughness base (dark = matte tarmac, bright red = mirror-slick rain puddle)
    rctx.fillStyle = '#181818';
    rctx.fillRect(0, 0, size, size);

    // Subtle aggregate stone grain
    for (let i = 0; i < 14000; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const v = Math.floor(20 + rnd() * 28);
      ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Worn tire tracks on left & right lanes
    const drawTrack = (cx) => {
      const g = ctx.createLinearGradient(cx - 28, 0, cx + 28, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, 'rgba(10,12,16,0.48)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 28, 0, 56, size);

      const rg = rctx.createLinearGradient(cx - 24, 0, cx + 24, 0);
      rg.addColorStop(0, 'rgba(120,0,0,0)');
      rg.addColorStop(0.5, 'rgba(170,0,0,0.45)');
      rg.addColorStop(1, 'rgba(120,0,0,0)');
      rctx.fillStyle = rg;
      rctx.fillRect(cx - 24, 0, 48, size);
    };
    drawTrack(110); drawTrack(178);
    drawTrack(334); drawTrack(402);

    // Organic rain puddles (mirror slick zones in roughness map!)
    const puddles = [
      { x: 132, y: 120, rx: 46, ry: 88 },
      { x: 378, y: 270, rx: 52, ry: 96 },
      { x: 185, y: 390, rx: 40, ry: 74 },
      { x: 318, y: 80, rx: 34, ry: 60 },
      { x: 256, y: 310, rx: 30, ry: 68 }
    ];
    puddles.forEach((p) => {
      // Slightly darken puddle albedo
      const pg = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, Math.max(p.rx, p.ry));
      pg.addColorStop(0, 'rgba(5,9,15,0.65)');
      pg.addColorStop(0.75, 'rgba(7,12,20,0.35)');
      pg.addColorStop(1, 'rgba(7,12,20,0)');
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1, p.ry / p.rx);
      ctx.beginPath();
      ctx.arc(0, 0, p.rx, 0, Math.PI * 2);
      ctx.fillStyle = pg;
      ctx.fill();
      ctx.restore();

      // Mirror-slick puddle mask
      const rdg = rctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.rx);
      rdg.addColorStop(0, 'rgba(255,255,255,0.98)');
      rdg.addColorStop(0.65, 'rgba(220,220,220,0.82)');
      rdg.addColorStop(1, 'rgba(0,0,0,0)');
      rctx.save();
      rctx.translate(p.x, p.y);
      rctx.scale(1, p.ry / p.rx);
      rctx.beginPath();
      rctx.arc(0, 0, p.rx, 0, Math.PI * 2);
      rctx.fillStyle = rdg;
      rctx.fill();
      rctx.restore();
    });

    // Edge dirt shoulders & crisp Indian NH white edge stripes
    ctx.fillStyle = '#2d251e';
    ctx.fillRect(0, 0, 26, size);
    ctx.fillRect(size - 26, 0, 26, size);

    ctx.fillStyle = '#e5e9ed';
    ctx.fillRect(30, 0, 10, size);
    ctx.fillRect(size - 40, 0, 10, size);

    // Subtle red-white rumble edge markers
    for (let y = 0; y < size; y += 64) {
      ctx.fillStyle = (y / 64) % 2 === 0 ? '#d99a32' : '#cfd6de';
      ctx.fillRect(14, y, 10, 32);
      ctx.fillRect(size - 24, y, 10, 32);
    }

    // Center dashed golden-amber Indian highway line
    ctx.fillStyle = '#f2b838';
    for (let y = 24; y < size; y += 128) {
      ctx.fillRect(size / 2 - 5, y, 10, 68);
    }

    return {
      diff: uploadTex(gl, diff, true),
      rough: uploadTex(gl, rough, true)
    };
  }

  function createTruckRearArt(gl) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.scale(1, 512 / 384);

    // Deep ornate crimson-marigold panel
    const bg = ctx.createLinearGradient(0, 0, 0, 384);
    bg.addColorStop(0, '#a8221e');
    bg.addColorStop(0.55, '#c93822');
    bg.addColorStop(1, '#7a1916');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 384);

    // Decorative gold border & diamond motifs
    ctx.strokeStyle = '#ffbe3d';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 484, 356);
    ctx.strokeStyle = '#25c79e';
    ctx.lineWidth = 4;
    ctx.strokeRect(26, 26, 460, 332);

    // Tricolor Indian highway accent band
    ctx.fillStyle = '#ff8c1a'; ctx.fillRect(36, 44, 440, 14);
    ctx.fillStyle = '#f4f6f8'; ctx.fillRect(36, 58, 440, 14);
    ctx.fillStyle = '#189e4e'; ctx.fillRect(36, 72, 440, 14);

    // Top banner: ALL INDIA PERMIT
    ctx.fillStyle = '#ffd15c';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ALL INDIA PERMIT', 256, 128);

    // Lotus emblem accent
    ctx.fillStyle = '#ff9d2e';
    ctx.beginPath(); ctx.arc(256, 178, 28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff0b3';
    ctx.beginPath(); ctx.arc(256, 178, 12, 0, Math.PI * 2); ctx.fill();

    // Classic bold tailgate slogans
    ctx.fillStyle = '#ffe169';
    ctx.font = '900 44px sans-serif';
    ctx.fillText('HORN  OK  PLEASE', 256, 250);

    // Yellow reflective hazard strip bottom
    ctx.fillStyle = '#ffcf24';
    ctx.fillRect(42, 290, 428, 26);
    ctx.fillStyle = '#1a1a1a';
    for (let x = 42; x < 470; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, 316); ctx.lineTo(x + 18, 290); ctx.lineTo(x + 34, 290); ctx.lineTo(x + 16, 316);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#25e0b0';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('SHARMA GOODS • NH-44', 256, 344);
    ctx.restore();

    return uploadTex(gl, c, false);
  }

  function createTarpaulinTex(gl) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, '#1e4652');
    g.addColorStop(0.5, '#2b6370');
    g.addColorStop(1, '#183842');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // Painted canvas folds + rope straps
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 6;
    for (let x = 16; x < 256; x += 38) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
    }
    ctx.fillStyle = '#e09326';
    ctx.fillRect(0, 212, 256, 18);
    ctx.fillStyle = '#c93822';
    ctx.fillRect(0, 230, 256, 16);
    return uploadTex(gl, c, false);
  }

  function createDhabaSign(gl, title, subtitle) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.scale(1, 256 / 192);

    ctx.fillStyle = '#1b0f08';
    ctx.fillRect(0, 0, 512, 192);

    // Warm neon glow border
    ctx.strokeStyle = '#ff9d2e';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 492, 172);
    ctx.strokeStyle = '#ffe291';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, 472, 152);

    // Title
    ctx.textAlign = 'center';
    ctx.shadowColor = '#ff8811';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffd066';
    ctx.font = '900 44px sans-serif';
    ctx.fillText(title, 256, 92);

    // Subtitle
    ctx.shadowColor = '#2ce3a8';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#75ffcf';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(subtitle, 256, 144);
    ctx.restore();

    return uploadTex(gl, c, false);
  }

  function createBarricadeTex(gl) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f2f4f7';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#ff5b1f';
    for (let x = -64; x < 320; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 64); ctx.lineTo(x + 32, 0); ctx.lineTo(x + 62, 0); ctx.lineTo(x + 30, 64);
      ctx.closePath();
      ctx.fill();
    }
    return uploadTex(gl, c, false);
  }

  function createSoftRadialTex(gl, innerRgba, midRgba) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, innerRgba);
    g.addColorStop(0.45, midRgba);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return uploadTex(gl, c, false);
  }

  function createCliffTex(gl) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    const rnd = seeded(991);
    ctx.fillStyle = '#20262e';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 650; i++) {
      const y = rnd() * 256;
      const x = rnd() * 256;
      const w = 14 + rnd() * 38;
      const h = 4 + rnd() * 14;
      const v = Math.floor(24 + rnd() * 32);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      ctx.fillRect(x, y, w, h);
    }
    // Subtle pine moss patches
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(32,54,44,${0.18 + rnd() * 0.25})`;
      ctx.fillRect(rnd() * 256, rnd() * 256, 22 + rnd() * 28, 10 + rnd() * 16);
    }
    return uploadTex(gl, c, true);
  }

  function createAll(gl) {
    const road = createAsphaltAndRoughness(gl);
    const dhabaNames = [
      ['SHARMA DHABA', 'FUEL • CHAI • REPAIR'],
      ['GURPREET DHABA', '24x7 OPEN • FREE PARATHA'],
      ['PUNJABI TADKA', 'HIGHWAY REST STOP'],
      ['HIMALAYA DHABA', 'TEA • DIESEL • PARKING'],
      ['RAJU DHABA', 'NH-44 NIGHT SPECIAL']
    ];
    return {
      roadDiff: road.diff,
      roadRough: road.rough,
      truckRear: createTruckRearArt(gl),
      tarp: createTarpaulinTex(gl),
      barricade: createBarricadeTex(gl),
      cliff: createCliffTex(gl),
      shadow: createSoftRadialTex(gl, 'rgba(0,0,0,0.82)', 'rgba(0,0,0,0.34)'),
      amberGlow: createSoftRadialTex(gl, 'rgba(255,212,130,0.95)', 'rgba(255,140,32,0.42)'),
      whiteGlow: createSoftRadialTex(gl, 'rgba(255,252,240,0.96)', 'rgba(180,220,255,0.38)'),
      redGlow: createSoftRadialTex(gl, 'rgba(255,110,90,0.95)', 'rgba(230,30,20,0.38)'),
      greenGlow: createSoftRadialTex(gl, 'rgba(80,255,190,0.85)', 'rgba(20,200,130,0.32)'),
      spray: createSoftRadialTex(gl, 'rgba(200,225,245,0.52)', 'rgba(140,175,210,0.2)'),
      dhabaSigns: dhabaNames.map(([t, s]) => createDhabaSign(gl, t, s))
    };
  }

  global.DhabaTextures = { createAll };
})(window);
