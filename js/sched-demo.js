// Live branch & bound demo: search tree + study calendar, driven by js/sched-core.js.
(function () {
  'use strict';
  const root = document.getElementById('sched-demo');
  if (!root || !window.SchedCore) return;
  const { search, planDays, DROP } = SchedCore;

  const H = 28, STEP_MS = 420;
  const lang = () => document.documentElement.dataset.lang === 'en' ? 'en' : 'sr';
  const t = (sr, en) => lang() === 'en' ? en : sr;

  const NAMES = [
    { sr: 'Matematička analiza', en: 'Calculus', short: 'MA' },
    { sr: 'Algoritmi', en: 'Algorithms', short: 'ALG' },
    { sr: 'Baze podataka', en: 'Databases', short: 'BP' },
    { sr: 'Računarske mreže', en: 'Computer networks', short: 'RM' }
  ];
  const COLORS = ['#ea580c', '#0d9488', '#7c3aed', '#db2777'];
  const DEFAULT = [
    { espb: 8, need: 7, dates: [13, 24] },
    { espb: 6, need: 7, dates: [10, 20] },
    { espb: 6, need: 7, dates: [7, 17] },
    { espb: 4, need: 4, dates: [13, 21] }
  ];
  let subjects = DEFAULT.map(s => ({ ...s }));

  const el = sel => root.querySelector(sel);
  const svg = el('.tree');
  const cal = el('.cal');
  const info = el('.info');
  const stats = el('.stats-line');
  const legend = el('.subjects');
  const btnPlay = el('.play'), btnStep = el('.step'), btnNew = el('.new');

  let gen, nodes, timer = null, last = null, counts, done;

  // ---------- tree ----------
  const LEAF_W = 12, LEVEL_H = 46, LEFT = 118, TOP = 16;
  const WIDTH = LEFT + 81 * LEAF_W + 8, HEIGHT = TOP + 4 * LEVEL_H + 18;
  svg.setAttribute('viewBox', `0 0 ${WIDTH} ${HEIGHT}`);
  const pos = path => {
    let idx = 0;
    path.forEach(o => { idx = idx * 3 + o; });
    const span = Math.pow(3, 4 - path.length);
    return { x: LEFT + (idx + 0.5) * span * LEAF_W, y: TOP + path.length * LEVEL_H };
  };

  function drawTree() {
    let edges = '', dots = '';
    const bestKey = last && last.best && done ? last.best.path : null;
    for (const [key, nd] of nodes) {
      const p = pos(nd.path);
      if (nd.path.length) {
        const q = pos(nd.path.slice(0, -1));
        const onBest = bestKey && bestKey.startsWith(key);
        edges += `<line x1="${q.x}" y1="${q.y}" x2="${p.x}" y2="${p.y}" class="e ${onBest ? 'eb' : ''} ${nd.state === 'prune' ? 'ep' : ''}"/>`;
      }
      const cur = last && last.path && last.path.join('') === key ? ' cur' : '';
      const r = nd.state === 'best' ? 5.5 : 4;
      dots += `<circle cx="${p.x}" cy="${p.y}" r="${r}" class="n ${nd.state}${cur}"/>`;
      if (nd.state === 'prune') dots += `<text x="${p.x}" y="${p.y + 15}" class="x">✕</text>`;
    }
    let labels = '';
    for (let l = 0; l < 4; l++) {
      labels += `<text x="4" y="${TOP + (l + 1) * LEVEL_H + 4}" class="lvl" fill="${COLORS[l]}">${NAMES[l][lang()]}</text>`;
    }
    svg.innerHTML = labels + edges + dots;
  }

  // ---------- calendar ----------
  const DOW = { sr: ['pon', 'uto', 'sre', 'čet', 'pet', 'sub', 'ned'], en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] };
  function drawCalendar(choice) {
    const st = planDays(subjects, choice || [], H);
    let html = DOW[lang()].map(d => `<div class="dow">${d}</div>`).join('');
    for (let d = 0; d < H; d++) {
      const exam = st.exams[d];
      const study = st.plan[d];
      if (exam !== undefined) {
        html += `<div class="day exam" style="--c:${COLORS[exam]}"><span>${d + 1}</span><b>${t('Ispit', 'Exam')} ${NAMES[exam].short}</b></div>`;
      } else if (study !== null) {
        html += `<div class="day study" style="--c:${COLORS[study]}"><span>${d + 1}</span><b>${NAMES[study].short}</b></div>`;
      } else {
        html += `<div class="day"><span>${d + 1}</span></div>`;
      }
    }
    cal.innerHTML = html;
  }

  function drawLegend() {
    legend.innerHTML = subjects.map((s, i) => `
      <li style="--c:${COLORS[i]}"><b>${NAMES[i][lang()]}</b>
        <span>${s.espb} ${t('ESPB', 'ECTS')} · ${s.need} ${t('dana učenja', 'study days')} · ${lang() === 'en' ? `exams on day ${s.dates[0] + 1} or ${s.dates[1] + 1}` : `rokovi: ${s.dates[0] + 1}. ili ${s.dates[1] + 1}. dan`}</span></li>`).join('');
  }

  // ---------- text ----------
  function describeChoice(choice) {
    if (!choice.length) return t('Početak: još ništa nije izabrano.', 'Start: nothing chosen yet.');
    return choice.map((d, i) => `${NAMES[i].short} → ${d === DROP ? t('izbačen', 'dropped') : (d + 1) + '.'}`).join(', ');
  }
  function describe(e) {
    if (!e) return t('Pritisni „Pokreni“.', 'Press “Run”.');
    if (e.type === 'end') {
      if (!e.best) return t('Nijedan raspored nije moguć.', 'No schedule is possible.');
      const dropped = e.best.choice.map((d, i) => d === DROP ? NAMES[i][lang()] : null).filter(Boolean);
      const passed = e.best.choice.length - dropped.length;
      return `<b>${t('Najbolji raspored', 'Best schedule')}:</b> ${t('polažeš', 'you take')} ${passed} ${t('od', 'of')} 4` +
        (dropped.length ? ` · ${t('izbačen', 'dropped')}: ${dropped.join(', ')} (−${e.best.dropped} ${t('ESPB', 'ECTS')})` : '') +
        `. ${t('Pretraga je obišla', 'The search visited')} ${counts.visited} ${t('od 121 čvora; ostalo je odsečeno.', 'of 121 nodes; the rest was pruned.')}`;
    }
    const c = describeChoice(e.choice);
    switch (e.type) {
      case 'enter': return `${c}`;
      case 'best': return `${c}<br><b class="ok">✓ ${t('Novo najbolje rešenje', 'New best solution')}</b> (−${e.best.dropped} ${t('ESPB', 'ECTS')})`;
      case 'prune':
        if (e.reason === 'clash') return `${c}<br><b class="bad">✕ ${t('Odsečeno: dva ispita istog dana', 'Pruned: two exams on the same day')}</b>`;
        if (e.reason === 'time') {
          const s = Object.keys(e.state.missing)[0];
          return `${c}<br><b class="bad">✕ ${t('Odsečeno: za', 'Pruned:')} ${NAMES[s].short} ${t('fali', 'is short')} ${e.state.missing[s]} ${t('dana učenja', 'study days')}</b>`;
        }
        return `${c}<br><b class="bad">✕ ${t('Odsečeno: ova grana ne može biti bolja od već nađenog rešenja', 'Pruned: this branch cannot beat the best solution found so far')}</b>`;
    }
  }

  function render() {
    drawTree();
    const choice = done && last && last.best ? last.best.choice : last && last.choice ? last.choice : [];
    drawCalendar(choice);
    info.innerHTML = describe(last);
    stats.innerHTML = `${t('Čvorova obiđeno', 'Nodes visited')}: <b>${counts.visited}</b> / 121 · ${t('odsečeno', 'pruned')}: <b>${counts.pruned}</b> · ${t('rešenja', 'solutions')}: <b>${counts.best}</b>`;
    btnPlay.textContent = timer ? t('Pauza', 'Pause') : done ? t('Ponovo', 'Again') : t('Pokreni', 'Run');
  }

  // ---------- control ----------
  function reset() {
    stop();
    gen = search(subjects, H);
    nodes = new Map();
    counts = { visited: 0, pruned: 0, best: 0 };
    last = null; done = false;
    drawLegend();
    render();
  }

  function step() {
    if (done) return false;
    const { value: e } = gen.next();
    if (!e) { done = true; return false; }
    if (e.type === 'end') {
      // remember where the best leaf is so its path can be highlighted
      const bestNode = [...nodes.values()].filter(n => n.state === 'best').pop();
      last = { ...e, best: e.best && bestNode ? { ...e.best, path: bestNode.path.join('') } : e.best };
      done = true; stop(); render();
      return false;
    }
    const key = e.path.join('');
    if (e.type === 'best') {
      for (const nd of nodes.values()) if (nd.state === 'best') nd.state = 'leaf';
      counts.best++;
    }
    if (e.type === 'prune') counts.pruned++;
    counts.visited++;
    nodes.set(key, { path: e.path, state: e.type === 'enter' ? 'ok' : e.type });
    last = e;
    render();
    return true;
  }

  function play() {
    if (done) reset();
    if (timer) return;
    timer = setInterval(() => { if (!step()) stop(); }, STEP_MS);
    render();
  }
  function stop() { clearInterval(timer); timer = null; if (btnPlay) render(); }

  btnPlay.addEventListener('click', () => { timer ? stop() : play(); });
  btnStep.addEventListener('click', () => { stop(); if (done) reset(); step(); });
  btnNew.addEventListener('click', () => {
    const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
    subjects = [8, 6, 6, 4].map(espb => {
      const d1 = rnd(5, 14);
      return { espb, need: rnd(3, 7), dates: [d1, Math.min(H - 1, d1 + rnd(7, 12))] };
    });
    reset(); play();
  });
  document.addEventListener('langchange', () => { drawLegend(); render(); });

  // avoid render() before init
  gen = null; nodes = new Map(); counts = { visited: 0, pruned: 0, best: 0 };
  reset();

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduced && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => {
      if (es.some(x => x.isIntersecting)) { io.disconnect(); play(); }
    }, { threshold: 0.35 });
    io.observe(root);
  }
})();
