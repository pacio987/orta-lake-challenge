/* Master della Federazione (FIC) dell'Orta Lake Challenge: stesse regole di genera_master_fic.py, risultati compresi.
   Usato dal portale di controllo (nel browser) e dalle prove (in Node). */
(function (root) {
  var REGATA = { "1x": "ISC", "1000": "MDV-G", "8": "OL8C", "pr3": "PR3" };
  var BARCA = { "1x": "1X", "1000": "1P", "8": "8+", "pr3": "4X+" };
  var ORD = { "ISC": 0, "MDV-G": 1, "OL8C": 2, "PR3": 3 };
  var COLONNE = ["Regata", "Barca", "Categoria", "Sesso (M/F/O)", "Cod Gara", "Societa", "Cod Societa", "Nazione",
    "Cod Equipaggio", "N Vogatore (9=tim)", "Risultato", "Tempo (mmssdd)", "Atleta", "Num tessera"];

  function norm(s) {
    return String(s == null ? "" : s).normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, " ")
      .toUpperCase().split(/\s+/).filter(String).sort().join(" ");
  }
  function pad6(t) {
    t = String(t == null ? "" : t).trim(); if (/\.0$/.test(t)) t = t.slice(0, -2);
    return /^\d+$/.test(t) ? ("000000" + t).slice(-6) : t;
  }

  /** Tempo in ms → intero mmssdd (minuti, secondi, centesimi), come nel master FIC */
  function mmssdd(ms) { ms = Math.round(Number(ms)); var m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, c = Math.floor((ms % 1000) / 10); return m * 10000 + s * 100 + c; }
  /** atleti: righe della scheda Atleti; codgara: [[regata, barca, categoria, sesso, cod]]; ecodici: {norm(nome): "E00123"}; emax: ultimo E usato;
      risultati (facoltativo): { gara: [{p, tempo_ms, stato}] } in ordine di arrivo (a parità di tempo vale quest'ordine) */
  function costruisci(atleti, codgara, ecodici, emax, risultati) {
    var avvisi = [], cg = {}, righe = [], usati = emax || 0;
    (codgara || []).forEach(function (r) { cg[r.slice(0, 4).join("|")] = Number(r[4]); });
    atleti.filter(function (r) { return r.stato !== "annullata"; }).forEach(function (r) {
      var g = String(r.gara).replace(/\.0$/, "");
      if (String(r.pettorale == null ? "" : r.pettorale).trim() === "") { avvisi.push("senza pettorale: " + r.cognome + " " + r.nome + " (" + g + ")"); return; }
      var sesso = g === "pr3" ? "O" : (g === "8" ? r.sesso_equipaggio : r.sesso);
      var cat = g === "pr3" ? "PR3" : r.categoria;
      var key = [REGATA[g], BARCA[g], cat, sesso].join("|");
      if (!(key in cg)) avvisi.push("Cod Gara mancante per " + key + ": " + r.cognome + " " + r.nome);
      var naz = r.nazione || "ITA", estera = naz !== "ITA";
      var soc = String(r.societa || "").replace(/\s*\([A-Z]{3}\)\s*$/, "").trim().toUpperCase();
      var nome = (String(r.cognome || "") + " " + String(r.nome || "")).trim().toUpperCase();
      var tess = pad6(r.tessera);
      if (estera && !/^E\d{5}$/.test(tess)) {
        tess = (ecodici || {})[norm(nome)] || "";
        if (!/^E\d{5}$/.test(tess)) { usati += 1; tess = "E" + ("00000" + usati).slice(-5); avvisi.push("nuovo codice " + tess + " a " + nome + " (" + soc + ", " + naz + ")"); }
      }
      if (!estera && !/^\d{6}$/.test(tess)) avvisi.push("TESSERA ITALIANA MANCANTE: " + nome + " (" + soc + ")");
      if (!estera && !String(r.cod_societa || "").trim()) avvisi.push("CODICE SOCIETA ITALIANA MANCANTE: " + soc + " (" + nome + ")");
      var posto = String(r.posto == null ? "" : r.posto).trim();
      var nvog = /^(cox|tim\.?|9)$/i.test(posto) ? 9 : (posto ? parseInt(posto, 10) : 1);
      righe.push({ gara: g, Regata: REGATA[g], Barca: BARCA[g], Categoria: cat, "Sesso (M/F/O)": sesso, "Cod Gara": key in cg ? cg[key] : null,
        Societa: soc, "Cod Societa": estera ? "EZZZZZ" : pad6(r.cod_societa), Nazione: naz, "Cod Equipaggio": parseInt(r.pettorale, 10),
        "N Vogatore (9=tim)": nvog, Risultato: "", "Tempo (mmssdd)": null, Atleta: nome, "Num tessera": tess });
    });
    // un solo nome per codice di societa' italiana (il piu' frequente)
    var per = {};
    righe.forEach(function (r) { if (r["Cod Societa"] !== "EZZZZZ") (per[r["Cod Societa"]] = per[r["Cod Societa"]] || []).push(r); });
    Object.keys(per).forEach(function (c) {
      var cnt = {}; per[c].forEach(function (r) { cnt[r.Societa] = (cnt[r.Societa] || 0) + 1; });
      var nomi = Object.keys(cnt); if (nomi.length < 2) return;
      var max = Math.max.apply(null, nomi.map(function (n) { return cnt[n]; }));
      var scelto = nomi.filter(function (n) { return cnt[n] === max; }).sort()[0];
      per[c].forEach(function (r) { r.Societa = scelto; });
      avvisi.push("codice " + c + ": nomi diversi unificati in " + scelto);
    });
    righe.sort(function (a, b) { return ORD[a.Regata] - ORD[b.Regata] || a["Cod Equipaggio"] - b["Cod Equipaggio"] || a["N Vogatore (9=tim)"] - b["N Vogatore (9=tim)"]; });
    // controlli sugli equipaggi e sui pettorali
    var eq = {};
    righe.forEach(function (r) { if (r.gara === "8" || r.gara === "pr3") (eq[r.gara + "|" + r["Cod Equipaggio"]] = eq[r.gara + "|" + r["Cod Equipaggio"]] || []).push(r["N Vogatore (9=tim)"]); });
    Object.keys(eq).forEach(function (k) {
      var g = k.split("|")[0], atteso = g === "8" ? "1,2,3,4,5,6,7,8,9" : "1,2,3,4,9", vis = eq[k].slice().sort(function (a, b) { return a - b; }).join(",");
      if (vis !== atteso) avvisi.push("equipaggio " + k.replace("|", " pett. ") + ": posti " + vis);
    });
    var sing = {};
    righe.forEach(function (r) { if (r.gara === "1x" || r.gara === "1000") (sing[r.gara + "|" + r["Cod Equipaggio"]] = sing[r.gara + "|" + r["Cod Equipaggio"]] || []).push(r.Atleta); });
    Object.keys(sing).forEach(function (k) { if (sing[k].length > 1) sing[k].forEach(function (n) { avvisi.push("pettorale doppio " + k.replace("|", " ") + ": " + n); }); });
    if (risultati) {
      var pos = {}, tempo = {};
      Object.keys(risultati).forEach(function (g) {
        var info = {}; righe.forEach(function (r) { if (r.gara === g && !info[r["Cod Equipaggio"]]) info[r["Cod Equipaggio"]] = r.Categoria + "|" + r["Sesso (M/F/O)"]; });
        var lista = risultati[g] || [], arr = [];
        lista.forEach(function (x, i) {
          var p = parseInt(x.p, 10), st = String(x.stato || "").toUpperCase();
          if (st) pos[g + "|" + p] = st;
          else if (x.tempo_ms != null && x.tempo_ms !== "") arr.push({ p: p, tt: mmssdd(x.tempo_ms), oo: i });
        });
        var gruppi = {};
        arr.forEach(function (x) { var k = g === "1000" ? (info[x.p] || "") : "tutti"; (gruppi[k] = gruppi[k] || []).push(x); });
        Object.keys(gruppi).forEach(function (k) {
          gruppi[k].sort(function (a, b) { return a.tt - b.tt || a.oo - b.oo; }).forEach(function (x, i) {
            pos[g + "|" + x.p] = ("00" + (i + 1)).slice(-3); tempo[g + "|" + x.p] = x.tt;
          });
        });
      });
      var dns = {};
      righe.forEach(function (r) {
        var k = r.gara + "|" + r["Cod Equipaggio"];
        if (!(k in pos)) { r.Risultato = "DNS"; if (!dns[k]) { dns[k] = 1; avvisi.push("senza risultato, segnato DNS: pett. " + r["Cod Equipaggio"] + " (" + r.gara + ") " + r.Atleta); } }
        else { r.Risultato = pos[k]; r["Tempo (mmssdd)"] = k in tempo ? tempo[k] : null; }
      });
    }
    return { colonne: COLONNE, righe: righe.map(function (r) { return COLONNE.map(function (c) { return r[c] === "" ? null : r[c]; }); }), avvisi: avvisi };
  }
  function nomeFoglio(inizio, fine) {   // es. OLC_271008-10
    var a = String(inizio).slice(0, 10).split("-"), b = String(fine).slice(0, 10).split("-");
    return "OLC_" + a[0].slice(2) + a[1] + a[2] + "-" + b[2];
  }
  var API = { costruisci: costruisci, nomeFoglio: nomeFoglio, norm: norm, pad6: pad6, mmssdd: mmssdd, COLONNE: COLONNE };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.OLCMaster = API;
})(this);
