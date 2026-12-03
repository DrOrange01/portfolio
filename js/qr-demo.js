// Animated construction of a QR code (vCard), drawn with js/qr.js.
(function () {
  'use strict';
  const root = document.getElementById('qr-demo');
  if (!root || !window.QR) return;

  const VCARD = [
    'BEGIN:VCARD', 'VERSION:3.0', 'N:Smoljanović;Nikola', 'FN:Nikola Smoljanović',
    'TITLE:Junior Software Developer', 'EMAIL:20nikola01s@gmail.com',
    'URL:https://drorange01.github.io/portfolio/', 'END:VCARD'
  ].join('\n');
  const q = QR.build(VCARD);
  const n = q.size, QUIET = 4, CELLS = n + 2 * QUIET;

  const lang = () => document.documentElement.dataset.lang === 'en' ? 'en' : 'sr';
  const t = (sr, en) => lang() === 'en' ? en : sr;

  // fill the numbers into the step texts
  root.querySelectorAll('[data-fill="version"]').forEach(e => e.textContent = q.version);
  root.querySelectorAll('[data-fill="size"]').forEach(e => e.textContent = n + '×' + n);
  root.querySelectorAll('[data-fill="bytes"]').forEach(e => e.textContent = q.bytes);

  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const steps = Array.from(root.querySelectorAll('.qr-steps li'));
  const chipsBox = root.querySelector('.qr-masks');
  const hoverBox = root.querySelector('.qr-hover');
  const replay = root.querySelector('.qr-replay');

  // codeword index for every data module (for the hover label)
  const dataIndex = Array.from({ length: n }, () => Array(n).fill(-1));
  q.order.forEach((c, i) => { dataIndex[c.y][c.x] = i; });

  const COLORS = {
    dark: '#1c1917', light: '#ffffff', data: '#ea580c', dataLight: '#fde4d2',
    ecc: '#0d9488', eccLight: '#d3f1ee', reserved: '#a8a29e', head: '#facc15'
  };

  // phase durations in ms
  const PH = [
    { key: 'finder', d: 900 }, { key: 'timing', d: 700 }, { key: 'align', d: 800 },
    { key: 'format', d: 700 }, { key: 'data', d: 3600 }, { key: 'mask', d: 8 * 420 }, { key: 'done', d: 500 }
  ];
  const TOTAL = PH.reduce((s, p) => s + p.d, 0);

  let start = null, raf = null, finished = false;

  function phaseAt(ms) {
    let acc = 0;
    for (let i = 0; i < PH.length; i++) {
      if (ms < acc + PH[i].d) return { i, p: (ms - acc) / PH[i].d };
      acc += PH[i].d;
    }
    return { i: PH.length, p: 1 };
  }

  function size() {
    const css = canvas.clientWidth || 300;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.height = Math.round(css * dpr);
    return canvas.width / CELLS;
  }
  let S = size();

  function draw(ms) {
    const { i: ph, p } = phaseAt(ms);
    ctx.fillStyle = COLORS.light;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const dataShown = ph > 4 ? q.order.length : ph === 4 ? Math.floor(p * q.order.length) : 0;
    const maskIdx = ph === 5 ? Math.min(7, Math.floor(p * 8)) : -1;
    const done = ph >= 6;

    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const k = q.kind[y][x];
      let color = null;
      if (done) {
        color = q.matrix[y][x] ? COLORS.dark : null;
      } else if (k === 'finder') {
        const f = x < 9 && y < 9 ? 0 : x >= n - 9 ? 1 : 2;
        if (ph > 0 || p > f / 3) color = q.matrix[y][x] ? COLORS.dark : null;
      } else if (k === 'timing') {
        const pos = x === 6 ? y : x;
        if (ph > 1 || (ph === 1 && pos / n < p)) color = q.matrix[y][x] ? COLORS.dark : null;
      } else if (k === 'align') {
        if (ph > 2 || (ph === 2 && (x + y) / (2 * n) < p)) color = q.matrix[y][x] ? COLORS.dark : null;
      } else if (k === 'format' || k === 'version') {
        if (ph > 3 || (ph === 3 && p > 0.15)) color = COLORS.reserved;
      } else {
        const idx = dataIndex[y][x];
        if (idx < dataShown) {
          const ecc = q.order[idx].ecc;
          const dark = maskIdx >= 0 ? q.masks[maskIdx].matrix[y][x] : q.unmasked[y][x];
          color = dark ? (ecc ? COLORS.ecc : COLORS.data) : (ecc ? COLORS.eccLight : COLORS.dataLight);
        }
      }
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(Math.floor((x + QUIET) * S), Math.floor((y + QUIET) * S), Math.ceil(S), Math.ceil(S));
      }
    }
    // head of the zig-zag
    if (ph === 4 && dataShown > 0 && dataShown < q.order.length) {
      const h = q.order[dataShown - 1];
      ctx.strokeStyle = COLORS.head;
      ctx.lineWidth = Math.max(2, S / 3);
      ctx.strokeRect((h.x + QUIET - 1) * S, (h.y + QUIET - 1) * S, 3 * S, 3 * S);
    }

    steps.forEach((li, i) => {
      li.classList.toggle('active', i === Math.min(ph, 6));
      li.classList.toggle('done', i < ph);
    });
    renderChips(ph > 5 ? 8 : maskIdx >= 0 ? maskIdx + 1 : 0, ph > 5);
  }

  let chipsState = '';
  function renderChips(shown, final) {
    const key = shown + '|' + final;
    if (key === chipsState) return;
    chipsState = key;
    chipsBox.innerHTML = q.masks.map((m, i) => {
      const cls = i >= shown ? 'chip hidden' : (final && i === q.best) ? 'chip best' : (!final && i === shown - 1) ? 'chip cur' : 'chip';
      return `<span class="${cls}">#${i}<b>${m.penalty}</b></span>`;
    }).join('');
  }

  function frame(now) {
    if (start === null) start = now;
    const ms = now - start;
    draw(ms);
    if (ms < TOTAL) raf = requestAnimationFrame(frame);
    else finished = true;
  }

  function play() {
    cancelAnimationFrame(raf);
    finished = false;
    start = null;
    raf = requestAnimationFrame(frame);
  }

  function showFinal() { finished = true; draw(TOTAL + 1); }

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || !('IntersectionObserver' in window)) {
    showFinal();
  } else {
    draw(0);
    const io = new IntersectionObserver(es => {
      if (es.some(e => e.isIntersecting)) { io.disconnect(); play(); }
    }, { threshold: 0.4 });
    io.observe(canvas);
  }
  replay.addEventListener('click', play);
  window.addEventListener('resize', () => { S = size(); if (finished) showFinal(); });

  // hover: explain the module under the pointer
  function describe(x, y) {
    const k = q.kind[y][x];
    switch (k) {
      case 'finder': return t('Finder — po tri ugla kamera pronalazi kod', 'Finder — the camera locates the code by its three corners');
      case 'timing': return t('Timing — naizmenični moduli daju veličinu jednog modula', 'Timing — alternating modules give the module size');
      case 'align': return t('Alignment — ispravlja krivljenje kad se slika iskosa', 'Alignment — corrects distortion when shot at an angle');
      case 'format': return t(`Format — nivo ispravke M i maska #${q.best}`, `Format — error correction level M and mask #${q.best}`);
      case 'version': return t(`Verzija ${q.version}`, `Version ${q.version}`);
      default: {
        const o = q.order[dataIndex[y][x]];
        const byte = Math.floor(dataIndex[y][x] / 8);
        return o.ecc
          ? t(`Reed–Solomon ispravka grešaka · bajt ${byte}`, `Reed–Solomon error correction · byte ${byte}`)
          : t(`Podaci vizitkarte · bajt ${byte}`, `vCard data · byte ${byte}`);
      }
    }
  }
  const idle = () => t('Pređi mišem preko koda', 'Hover over the code');
  hoverBox.textContent = idle();
  canvas.addEventListener('mousemove', e => {
    const r = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * CELLS) - QUIET;
    const y = Math.floor((e.clientY - r.top) / r.height * CELLS) - QUIET;
    hoverBox.textContent = x >= 0 && y >= 0 && x < n && y < n ? describe(x, y) : idle();
  });
  canvas.addEventListener('mouseleave', () => { hoverBox.textContent = idle(); });
  document.addEventListener('langchange', () => { hoverBox.textContent = idle(); });
})();
