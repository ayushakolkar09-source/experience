// static/js/hero_bg.js
// Animated hero background with global transparency controls

(function () {
  const canvasId = 'heroCanvas';
  let canvas = document.getElementById(canvasId);
  if (!canvas) return;

  const ctx = canvas.getContext('2d');

  /* ============================================================
     🔥 GLOBAL TRANSPARENCY MULTIPLIERS
     ============================================================ */
  const BG_ALPHA = 0.75;          // background blob layers
  const WAVE_ALPHA = 0.25;        // central waveform (glow, stroke, nodes)
  const PARTICLE_ALPHA = 0.55;    // drifting particles
  const SHAPE_ALPHA = 0.70;       // floating shapes
  const SHADOW_ALPHA = 0.80;      // behind text glow

  const clamp = v => Math.max(0, Math.min(1, v));

  /* ============================================================ */

  let W = 0, H = 0, DPR = Math.max(1, window.devicePixelRatio || 1);
  let t = 0;
  let mouseY = 0.5;
  let particles = [];
  const particleCount = Math.min(80, Math.round(window.innerWidth / 18));
  const layers = [];

  function resize() {
    W = canvas.width = Math.floor(canvas.clientWidth * DPR);
    H = canvas.height = Math.floor(canvas.clientHeight * DPR);
    canvas.style.width = canvas.clientWidth + 'px';
    canvas.style.height = canvas.clientHeight + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function rand(a = 0, b = 1) { return a + Math.random() * (b - a); }
  function lerp(a, b, v) { return a + (b - a) * v; }

  function buildLayers() {
    layers.length = 0;
    const baseColors = [
      { h: 200, s: 30, l: 12, alpha: 0.28 },
      { h: 185, s: 35, l: 10, alpha: 0.22 },
      { h: 170, s: 40, l: 8,  alpha: 0.16 }
    ];
    for (let i = 0; i < baseColors.length; i++) {
      layers.push({
        hue: baseColors[i].h + rand(-10, 10),
        sat: baseColors[i].s,
        light: baseColors[i].l,
        alpha: baseColors[i].alpha * BG_ALPHA,
        speed: 0.12 + i * 0.05,
        amp: 18 + i * 10,
        verticalOffset: 0.42 + i * 0.09
      });
    }
  }

  function buildParticles() {
    particles = [];
    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: rand(0, W),
        y: rand(0, H),
        r: rand(0.6, 2.6),
        vx: rand(-0.06, 0.06),
        vy: rand(-0.03, 0.03),
        alpha: rand(0.06, 0.22) * PARTICLE_ALPHA,
        sway: rand(0.6, 1.6),
        life: rand(60, 360)
      });
    }
  }

  function waveform(x, amp, speed, phase) {
    const k = (t * speed + x * 0.02 + phase);
    return Math.sin(k) * amp * Math.sin(x / (W / 2) * Math.PI);
  }

  function drawBackgroundGradient() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `rgba(7,18,33,${0.9 * BG_ALPHA})`);
    g.addColorStop(0.4, `rgba(7,24,40,${0.9 * BG_ALPHA})`);
    g.addColorStop(1, `rgba(3,17,26,${0.9 * BG_ALPHA})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawLayer(layer, idx) {
    ctx.save();
    ctx.beginPath();
    const yBase = H * layer.verticalOffset;
    const step = Math.max(16, Math.round(W / 60));

    ctx.moveTo(0, H);
    ctx.lineTo(0, yBase);

    for (let x = 0; x <= W; x += step) {
      const nx = x / W;
      const y = yBase + waveform(x, layer.amp, layer.speed, idx * 1.3) *
                (1 - Math.abs(0.5 - nx) * 1.8);
      ctx.lineTo(x, y);
    }

    ctx.lineTo(W, H);
    ctx.closePath();

    const g = ctx.createLinearGradient(0, yBase - 220, 0, H);
    g.addColorStop(0, `hsla(${layer.hue},${layer.sat}%,${layer.light + 6}%,${layer.alpha})`);
    g.addColorStop(1, `hsla(${layer.hue - 10},${layer.sat + 6}%,${layer.light - 2}%,${0.02 * BG_ALPHA})`);

    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    for (let p of particles) {
      p.x += p.vx + Math.sin(t * 0.002 + p.sway) * 0.12;
      p.y += p.vy + Math.cos(t * 0.001 + p.sway) * 0.08;

      if (p.x < -20) p.x = W + 20;
      if (p.x > W + 20) p.x = -20;
      if (p.y < -20) p.y = H + 20;
      if (p.y > H + 20) p.y = -20;

      ctx.globalAlpha = p.alpha;
      ctx.beginPath();
      ctx.arc(p.x / DPR, p.y / DPR, p.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,1)';
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawCentralWave() {
    const midX = W / 2;
    const midY = H * 0.42;
    const waveWidth = Math.min(W * 0.84, 1200);
    const left = midX - waveWidth / 2;
    const right = midX + waveWidth / 2;
    const step = 6;

    ctx.save();

    // glow pass
    for (let glow = 24; glow > 6; glow -= 4) {
      ctx.beginPath();
      for (let x = left; x <= right; x += step) {
        const nx = (x - left) / waveWidth;
        const amp = lerp(12, 72, 1 - mouseY) *
                    (1 + 0.25 * Math.sin(t * 0.01 + nx * Math.PI * 3));
        const y = midY + waveform(x, amp, 0.4, 0.1 * nx);
        if (x === left) ctx.moveTo(x / DPR, y / DPR);
        else ctx.lineTo(x / DPR, y / DPR);
      }

      const baseAlpha = 0.02 + (0.01 * glow);
      const finalAlpha = clamp(baseAlpha * WAVE_ALPHA);

      ctx.lineWidth = glow / 6;
      ctx.strokeStyle = `rgba(100,230,190,${finalAlpha})`;
      ctx.stroke();
    }

    // main stroke
    ctx.beginPath();
    for (let x = left; x <= right; x += step) {
      const nx = (x - left) / waveWidth;
      const amp = lerp(14, 86, 1 - mouseY) *
                  (1 + 0.18 * Math.cos(t * 0.008 + nx * 4));
      const y = midY + waveform(x, amp, 0.1, 0.15 * nx);

      if (x === left) ctx.moveTo(x / DPR, y / DPR);
      else ctx.lineTo(x / DPR, y / DPR);
    }

    ctx.lineWidth = 2.6;
    ctx.strokeStyle = `rgba(94,234,212,${0.98 * WAVE_ALPHA})`;
    ctx.stroke();

    // nodes
    for (let x = left; x <= right; x += waveWidth / 16) {
      const nx = (x - left) / waveWidth;
      const amp = lerp(12, 86, 1 - mouseY);
      const y = midY + waveform(x, amp, 0.2, 0.15 * nx);

      ctx.beginPath();
      ctx.arc(x / DPR, y / DPR, 4 * (1 - Math.abs(0.5 - nx)), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(99,230,190,${0.95 * WAVE_ALPHA})`;
      ctx.fill();
    }

    ctx.restore();
  }

  function drawFloatingShapes() {
    ctx.save();
    const count = 5;
    for (let i = 0; i < count; i++) {
      const fx = (Math.sin((t * 0.004) + i * 1.4) * 0.5 + 0.5) * W;
      const fy = H * (0.18 + i * 0.08 + Math.sin(t * 0.003 + i) * 0.02);
      ctx.beginPath();
      ctx.ellipse(fx / DPR, fy / DPR, 18 - i * 2, 8, (t * 0.002 + i) % Math.PI, 0, Math.PI * 2);

      ctx.fillStyle = `rgba(90,200,180,${(0.03 + i * 0.02) * SHAPE_ALPHA})`;
      ctx.fill();
    }
    ctx.restore();
  }

  function drawUnderTextShadow() {
    const cx = W / 2 / DPR;
    const cy = H * 0.28 / DPR;
    const r = Math.min(W, H) * 0.28 / DPR;

    const g = ctx.createRadialGradient(cx, cy, r * 0.02, cx, cy, r);
    g.addColorStop(0, `rgba(99,230,190,${0.06 * SHADOW_ALPHA})`);
    g.addColorStop(1, 'rgba(2,6,12,0)');

    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W / DPR, H / DPR);
  }

  function loop() {
    t += 1;

    drawBackgroundGradient();

    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      l.amp = 14 + i * 8 + Math.sin(t * 0.007 + i) * 6;
      l.verticalOffset = 0.40 + i * 0.08 + Math.sin(t * 0.003 + i * 0.9) * 0.01;
      drawLayer(l, i);
    }

    drawFloatingShapes();
    drawCentralWave();
    drawParticles();
    drawUnderTextShadow();

    requestAnimationFrame(loop);
  }

  function onMove(e) {
    const y = (e.touches && e.touches[0]) ? e.touches[0].clientY : e.clientY;
    mouseY = Math.max(0, Math.min(1, y / (canvas.clientHeight || window.innerHeight)));
  }

  window.addEventListener('mousemove', onMove, { passive: true });
  window.addEventListener('touchmove', onMove, { passive: true });

  function init() {
    resize();
    buildLayers();
    buildParticles();
    setTimeout(() => requestAnimationFrame(loop), 120);
  }

  window.addEventListener('resize', () => {
    resize();
    buildParticles();
  });

  init();

})();
