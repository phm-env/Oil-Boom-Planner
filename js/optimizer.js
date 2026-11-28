/* Oil Boom Planner – pemilihan kombinasi segmen boom (bounded knapsack / DP) */
(function (global) {
  'use strict';

  /**
   * @param {Array<{eff:number, qty:number}>} types  panjang efektif per segmen & stok
   * @param {number} req  panjang yang dibutuhkan (m)
   * @param {'excess'|'pieces'} objective
   * @returns {{feasible:boolean, counts:number[]}}
   */
  function optimize(types, req, objective) {
    const K = types.length;
    const counts = new Array(K).fill(0);
    if (!K) return { feasible: req <= 0, counts };
    // presisi adaptif agar tetap cepat untuk area yang sangat besar
    const U = req <= 400 ? 100 : req <= 4000 ? 10 : 1;
    const e = types.map(t => Math.max(0, Math.floor((t.eff || 0) * U + 1e-6)));
    const q = types.map((t, i) => (e[i] > 0 ? Math.max(0, Math.min(30000, Math.floor(t.qty || 0))) : 0));
    const R = Math.max(0, Math.ceil(req * U - 1e-6));
    if (R === 0) return { feasible: true, counts };

    let avail = 0, maxE = 0;
    for (let i = 0; i < K; i++) { avail += e[i] * q[i]; if (q[i] > 0) maxE = Math.max(maxE, e[i]); }
    if (avail < R) return { feasible: false, counts: q.slice() };

    // jumlah >= R + maxE tidak mungkin optimal (satu segmen bisa dilepas)
    const S = Math.min(avail, R + maxE - 1);
    const INF = 1 << 30;
    let dp = new Int32Array(S + 1).fill(INF);
    dp[0] = 0;
    const choice = [];
    for (let k = 0; k < K; k++) {
      const nd = new Int32Array(S + 1).fill(INF);
      const ch = new Int16Array(S + 1);
      const ek = e[k];
      const qk = ek > 0 ? Math.min(q[k], Math.floor(S / ek)) : 0;
      for (let s = 0; s <= S; s++) {
        const base = dp[s];
        if (base >= INF) continue;
        for (let c = 0, ns = s; c <= qk && ns <= S; c++, ns += ek) {
          const v = base + c;
          if (v < nd[ns]) { nd[ns] = v; ch[ns] = c; }
          if (ek === 0) break;
        }
      }
      choice.push(ch);
      dp = nd;
    }

    let best = -1;
    if (objective === 'pieces') {
      let bp = INF;
      for (let s = R; s <= S; s++) if (dp[s] < bp) { bp = dp[s]; best = s; }
    } else {
      for (let s = R; s <= S; s++) if (dp[s] < INF) { best = s; break; }
    }
    if (best < 0) return { feasible: false, counts: q.slice() };
    let s = best;
    for (let k = K - 1; k >= 0; k--) {
      const c = choice[k][s];
      counts[k] = c;
      s -= c * e[k];
    }
    return { feasible: true, counts };
  }

  global.OBOpt = { optimize };
})(window);
