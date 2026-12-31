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
      if (repeat) {
        const aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
        if (aniso) {
          const maxA = Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1);
          gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, maxA);
        }
      }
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

    // Base sunlit Indian highway tarmac (clean medium charcoal bitumen)
    ctx.fillStyle = '#3c424a';
    ctx.fillRect(0, 0, size, size);

    // Default roughness base (dark = matte tarmac, bright = slight damp patch)
    rctx.fillStyle = '#141414';
    rctx.fillRect(0, 0, size, size);

    // Fine aggregate tarmac stone grain + micro-cracks
    for (let i = 0; i < 18000; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const v = Math.floor(46 + rnd() * 34);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      ctx.fillRect(x, y, 2, 2);
    }
    // Subtle dark tar seams
    ctx.strokeStyle = 'rgba(26,28,32,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      let cx = 60 + rnd() * (size - 120), cy = rnd() * size;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      for (let s = 0; s < 6; s++) { cx += (rnd() - 0.5) * 30; cy += 18 + rnd() * 24; ctx.lineTo(cx, cy); }
      ctx.stroke();
    }

    // Subtle worn tire tracks on left & right lanes
    const drawTrack = (cx) => {
      const g = ctx.createLinearGradient(cx - 28, 0, cx + 28, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, 'rgba(24,26,30,0.42)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 28, 0, 56, size);

      const rg = rctx.createLinearGradient(cx - 24, 0, cx + 24, 0);
      rg.addColorStop(0, 'rgba(90,0,0,0)');
      rg.addColorStop(0.5, 'rgba(145,0,0,0.48)');
      rg.addColorStop(1, 'rgba(90,0,0,0)');
      rctx.fillStyle = rg;
      rctx.fillRect(cx - 24, 0, 48, size);
    };
    drawTrack(110); drawTrack(178);
    drawTrack(334); drawTrack(402);

    // Subtle damp patches (only active when Day Rain wetness > 0)
    const puddles = [
      { x: 132, y: 120, rx: 50, ry: 94 },
      { x: 378, y: 270, rx: 56, ry: 102 },
      { x: 185, y: 390, rx: 44, ry: 80 },
      { x: 318, y: 80, rx: 38, ry: 68 },
      { x: 256, y: 310, rx: 34, ry: 76 }
    ];
    puddles.forEach((p) => {
      const pg = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, Math.max(p.rx, p.ry));
      pg.addColorStop(0, 'rgba(24,28,34,0.34)');
      pg.addColorStop(0.75, 'rgba(30,34,40,0.18)');
      pg.addColorStop(1, 'rgba(30,34,40,0)');
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1, p.ry / p.rx);
      ctx.beginPath(); ctx.arc(0, 0, p.rx, 0, Math.PI * 2);
      ctx.fillStyle = pg; ctx.fill();
      ctx.restore();

      const rdg = rctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.rx);
      rdg.addColorStop(0, 'rgba(200,200,200,0.85)');
      rdg.addColorStop(0.7, 'rgba(170,170,170,0.65)');
      rdg.addColorStop(1, 'rgba(0,0,0,0)');
      rctx.save();
      rctx.translate(p.x, p.y);
      rctx.scale(1, p.ry / p.rx);
      rctx.beginPath(); rctx.arc(0, 0, p.rx, 0, Math.PI * 2);
      rctx.fillStyle = rdg; rctx.fill();
      rctx.restore();
    });

    // Edge sunlit sandy gravel shoulders & crisp Indian NH white edge stripes
    ctx.fillStyle = '#7e6950';
    ctx.fillRect(0, 0, 26, size);
    ctx.fillRect(size - 26, 0, 26, size);

    ctx.fillStyle = '#f0f3f6';
    ctx.fillRect(30, 0, 9, size);
    ctx.fillRect(size - 39, 0, 9, size);

    // Rumble edge markers (amber & off-white)
    for (let y = 0; y < size; y += 64) {
      ctx.fillStyle = (y / 64) % 2 === 0 ? '#e39a24' : '#bcc5d0';
      ctx.fillRect(14, y, 10, 32);
      ctx.fillRect(size - 24, y, 10, 32);
    }

    // Center dashed golden-amber Indian highway line
    ctx.fillStyle = '#ffbe2e';
    for (let y = 24; y < size; y += 128) {
      ctx.fillRect(size / 2 - 5, y, 10, 72);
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

    // Deep ornate crimson-marigold panel with vertical metal slats & subtle highway grime
    const bg = ctx.createLinearGradient(0, 0, 0, 384);
    bg.addColorStop(0, '#8e1b17');
    bg.addColorStop(0.5, '#b62d1b');
    bg.addColorStop(1, '#58110e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 384);

    // Subtle vertical tailgate metal planks & latch bars
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let x = 86; x < 512; x += 86) ctx.fillRect(x, 12, 4, 360);
    ctx.fillStyle = '#2d241e';
    ctx.fillRect(128, 22, 10, 340);
    ctx.fillRect(374, 22, 10, 340);
    ctx.fillStyle = '#9aa3ad';
    for (let y = 52; y < 340; y += 72) {
      ctx.fillRect(126, y, 14, 12);
      ctx.fillRect(372, y, 14, 12);
    }

    // Decorative gold border & emerald trim
    ctx.strokeStyle = '#ffbe3d';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 484, 356);
    ctx.strokeStyle = '#1cc294';
    ctx.lineWidth = 4;
    ctx.strokeRect(26, 26, 460, 332);

    // Tricolor Indian highway accent band
    ctx.fillStyle = '#ff8814'; ctx.fillRect(36, 42, 440, 12);
    ctx.fillStyle = '#f0f3f6'; ctx.fillRect(36, 54, 440, 12);
    ctx.fillStyle = '#149448'; ctx.fillRect(36, 66, 440, 12);

    // Top banner: ALL INDIA PERMIT
    ctx.fillStyle = '#ffd059';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ALL INDIA PERMIT', 256, 120);

    // Ornate marigold emblem
    ctx.fillStyle = '#ff9924';
    ctx.beginPath(); ctx.arc(256, 168, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe999';
    ctx.beginPath(); ctx.arc(256, 168, 11, 0, Math.PI * 2); ctx.fill();

    // Classic bold tailgate slogans with dark drop shadow
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#ffdf5e';
    ctx.font = '900 44px sans-serif';
    ctx.fillText('HORN  OK  PLEASE', 256, 240);
    ctx.shadowBlur = 0;

    // Yellow-black reflective hazard chevron strip
    ctx.fillStyle = '#ffca22';
    ctx.fillRect(42, 278, 428, 28);
    ctx.fillStyle = '#161616';
    for (let x = 42; x < 470; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, 306); ctx.lineTo(x + 18, 278); ctx.lineTo(x + 34, 278); ctx.lineTo(x + 16, 306);
      ctx.closePath(); ctx.fill();
    }

    ctx.fillStyle = '#2de6b5';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('SHARMA GOODS • NH-44', 256, 338);

    // Bottom road-spray grime gradient for realism
    const gr = ctx.createLinearGradient(0, 260, 0, 384);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(10,8,6,0.46)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 260, 512, 124);
    ctx.restore();

    return uploadTex(gl, c, false);
  }

  function createTarpaulinTex(gl) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, '#13303a');
    g.addColorStop(0.5, '#204e5a');
    g.addColorStop(1, '#102830');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // Woven canvas ribs + soft folds
    for (let x = 16; x < 512; x += 48) {
      const fg = ctx.createLinearGradient(x - 14, 0, x + 14, 0);
      fg.addColorStop(0, 'rgba(0,0,0,0)');
      fg.addColorStop(0.5, 'rgba(0,0,0,0.42)');
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(x - 14, 0, 28, 512);
    }
    // Criss-cross nylon tie-down ropes
    ctx.strokeStyle = 'rgba(220,175,92,0.58)';
    ctx.lineWidth = 5;
    for (let y = 64; y < 440; y += 96) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
    }
    ctx.fillStyle = '#d9881c';
    ctx.fillRect(0, 424, 512, 34);
    ctx.fillStyle = '#a82b18';
    ctx.fillRect(0, 458, 512, 32);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(0, 490, 512, 22);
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
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    const rnd = seeded(991);
    ctx.fillStyle = '#181f27';
    ctx.fillRect(0, 0, size, size);

    // Layered sedimentary rock bands
    for (let y = 0; y < size; y += 6) {
      const band = Math.floor(18 + rnd() * 24 + Math.sin(y * 0.05) * 6);
      ctx.fillStyle = `rgb(${band},${band + 3},${band + 8})`;
      ctx.fillRect(0, y, size, 6 + Math.floor(rnd() * 8));
    }
    // Diagonal fractured granite faces & shadows
    for (let i = 0; i < 1100; i++) {
      const x = rnd() * size, y = rnd() * size;
      const w = 14 + rnd() * 52, h = 4 + rnd() * 18;
      const dark = rnd() < 0.48;
      const v = dark ? Math.floor(8 + rnd() * 16) : Math.floor(32 + rnd() * 34);
      ctx.fillStyle = `rgba(${v},${v + 3},${v + 8},${0.35 + rnd() * 0.45})`;
      ctx.fillRect(x, y, w, h);
    }
    // Fine rocky micro-grain
    for (let i = 0; i < 4500; i++) {
      const v = Math.floor(14 + rnd() * 44);
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.45)`;
      ctx.fillRect(rnd() * size, rnd() * size, 2, 2);
    }
    // Dark Himalayan pine moss & wet lichen streaks
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = `rgba(18,38,28,${0.25 + rnd() * 0.35})`;
      ctx.fillRect(rnd() * size, rnd() * size, 18 + rnd() * 48, 8 + rnd() * 24);
    }
    return uploadTex(gl, c, true);
  }

  function createPlainTex(gl) {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    const rnd = seeded(7723);

    // Vibrant sunlit Indian rural plains (lush olive grass, golden fields & warm loam soil)
    ctx.fillStyle = '#5a7a3e';
    ctx.fillRect(0, 0, size, size);

    // Subtle organic meadow / sunlit harvest field patches
    for (let i = 0; i < 42; i++) {
      const px = rnd() * size, py = rnd() * size;
      const rx = 38 + rnd() * 90, ry = 32 + rnd() * 82;
      const kind = rnd();
      const col = kind < 0.45
        ? `rgba(74,114,48,${0.38 + rnd() * 0.25})`
        : kind < 0.8
          ? `rgba(148,128,74,${0.30 + rnd() * 0.22})`
          : `rgba(116,96,64,${0.32 + rnd() * 0.22})`;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fine dirt/pebble/grass blades grain
    for (let i = 0; i < 9500; i++) {
      const x = rnd() * size, y = rnd() * size;
      const v = rnd();
      if (v < 0.55) {
        const g = Math.floor(82 + rnd() * 44);
        ctx.fillStyle = `rgb(${g - 14},${g + 16},${g - 32})`;
      } else {
        const d = Math.floor(110 + rnd() * 38);
        ctx.fillStyle = `rgb(${d + 18},${d + 2},${d - 28})`;
      }
      ctx.fillRect(x, y, 2, 2);
    }
    // Subtle sunlit soil variation patches
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = 'rgba(138,118,78,0.18)';
      ctx.beginPath();
      ctx.ellipse(rnd() * size, rnd() * size, 18 + rnd() * 44, 12 + rnd() * 28, rnd() * 3.14, 0, Math.PI * 2);
      ctx.fill();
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
      ['RAJU DHABA', 'NH-44 HIGHWAY SPECIAL']
    ];
    return {
      roadDiff: road.diff,
      roadRough: road.rough,
      truckRear: createTruckRearArt(gl),
      tarp: createTarpaulinTex(gl),
      barricade: createBarricadeTex(gl),
      cliff: createCliffTex(gl),
      plain: createPlainTex(gl),
      petrolSign: createDhabaSign(gl, 'PETROL PUMP', '24x7 DIESEL • AIR • WATER'),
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
