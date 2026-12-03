// Simplified version of the Exam Scheduler search, for the live demo.
// Every subject either takes its earlier exam date, its later date, or is dropped.
// Branch & bound: minimise (dropped ECTS, sum of exam days = "pass as early as possible").
// Feasibility = can every exam get its study days before the exam (exam days are rest days).
// For unit-length tasks with deadlines, earliest-deadline-first answers that exactly,
// the same thing the real app checks with bipartite matching.
(function (global) {
  'use strict';
  const DROP = -1;

  // Plan study days for the chosen exams. Returns { plan[day] = subject|null, exams{day: subject}, missing{subject: days} }
  function planDays(subjects, choice, horizon) {
    const exams = {};
    let clash = null;
    choice.forEach((day, s) => {
      if (day === DROP || day === undefined) return;
      if (exams[day] !== undefined) clash = [exams[day], s];
      else exams[day] = s;
    });
    const left = choice.map((day, s) => (day === DROP || day === undefined) ? 0 : subjects[s].need);
    const plan = Array(horizon).fill(null);
    for (let d = 0; d < horizon; d++) {
      if (exams[d] !== undefined) continue;
      let pick = -1;
      choice.forEach((day, s) => {
        if (day === DROP || day === undefined || left[s] === 0 || day <= d) return;
        if (pick === -1 || day < choice[pick]) pick = s;
      });
      if (pick >= 0) { plan[d] = pick; left[pick]--; }
    }
    const missing = {};
    left.forEach((l, s) => { if (l > 0) missing[s] = l; });
    return { plan, exams, missing, clash };
  }

  // Generator of search events, in the order a depth-first branch & bound visits them.
  function* search(subjects, horizon) {
    const N = subjects.length;
    let best = null; // { dropped, days, choice }
    const choice = [];

    function* visit(level, dropped, days, path) {
      const state = planDays(subjects, choice, horizon);
      if (state.clash) { yield { type: 'prune', path, reason: 'clash', clash: state.clash, choice: choice.slice(), state }; return; }
      if (Object.keys(state.missing).length) { yield { type: 'prune', path, reason: 'time', choice: choice.slice(), state }; return; }
      if (best && (dropped > best.dropped || (dropped === best.dropped && days >= best.days))) {
        yield { type: 'prune', path, reason: 'bound', choice: choice.slice(), state, best: { ...best } }; return;
      }
      if (level === N) {
        best = { dropped, days, choice: choice.slice() };
        yield { type: 'best', path, choice: choice.slice(), state, best: { ...best } };
        return;
      }
      yield { type: 'enter', path, choice: choice.slice(), state };
      const s = subjects[level];
      const options = [s.dates[0], s.dates[1], DROP];
      for (let o = 0; o < 3; o++) {
        choice[level] = options[o];
        const drop = options[o] === DROP;
        yield* visit(level + 1, dropped + (drop ? s.espb : 0), days + (drop ? 0 : options[o]), path.concat(o));
      }
      choice.length = level;
    }

    yield* visit(0, 0, 0, []);
    yield { type: 'end', best };
  }

  global.SchedCore = { search, planDays, DROP };
})(typeof window !== 'undefined' ? window : globalThis);
