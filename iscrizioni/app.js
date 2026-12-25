/* Orta Lake Challenge — pagina d'iscrizione.
   Legge la configurazione dal Foglio (web app Apps Script) o, se manca l'indirizzo, da CONFIG_DEMO (modalità di prova).
   Tutto ciò che si salva è indipendente dalla lingua: sesso M/F, codici categoria FIC, sigle nazione CIO. */
(function () {
  "use strict";
  // In produzione: incollare qui l'indirizzo della web app (oppure lasciarlo in config.js come window.OLC_API)
  var API = window.OLC_API || "";
  var CFG = null, LANG = "it", EDIT = null, CREATED = null, ORG = null;
  // invitati: iscrizione fatta a mano dall'organizzazione o da Stefano (?invito=1); per loro la quota si può offrire
  function invitoMode() { return !!(ORG && (ORG.invito || (EDIT && EDIT.invitato))); }
  var S = { ref: { cognome: "", nome: "", email: "", telefono: "", club: club0() }, entries: [], decl: {}, ricevute: [] };
  var uid = 0;
  var BOZZA = null, BASE = "", BOZZA_T = null, BOZZA_OFF = false;

  // ---------- utilità ----------
  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) {
      var v = attrs[k];
      if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else if (k === "html") e.innerHTML = v;
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : v);
    }
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function T(k, vars) {
    var parts = k.split("."), v = I18N[LANG], fb = I18N.it;
    parts.forEach(function (p) { v = v && v[p]; fb = fb && fb[p]; });
    var s = (v === undefined ? fb : v); if (s === undefined) s = k;
    for (var x in (vars || {})) s = s.split("{" + x + "}").join(vars[x]);
    return s;
  }
  function norm(s) {
    return String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ")
      .split(/\s+/).filter(Boolean).sort().join(" ");
  }
  function club0() { return { tipo: "ITA", codice: "", nome: "", nazione: "" }; }
  function ath0(useRef) { return { cognome: "", nome: "", sesso: "", nascita: "", solo_anno: false, anno: "", tessera: "", stessa_soc: useRef !== false, club: club0(), senior: false, noleggio: false,
    nol_peso: "", nol_altezza: "", nol_esperienza: "", nol_scarpe: "", nol_misura: "", nol_pref: "" }; }
  // valori salvati in italiano (li legge Stefano), etichette nella lingua scelta
  var NOL_ESP = [["meno di 2 anni", "rent_exp_1"], ["da 2 a 5 anni", "rent_exp_2"], ["più di 5 anni", "rent_exp_3"]];
  var NOL_SCARPE = [["scarpe della barca", "rent_sh_boat"], ["scarpe proprie da fissare", "rent_sh_own"]];
  function quotaNol() { return euro(Number(CFG.noleggio_quota) || 30); }
  function fmtDate(iso) { if (!iso) return ""; var d = iso.slice(0, 10).split("-"); return d[2] + "/" + d[1] + "/" + d[0]; }
  // Termine per chiedere il singolo a noleggio: dal Foglio, altrimenti 15 giorni prima della chiusura (come nel Bando).
  function dataNoleggio() {
    if (CFG.noleggio_entro) return String(CFG.noleggio_entro).slice(0, 10);
    var d = new Date(String(CFG.chiusura).slice(0, 10) + "T12:00:00"); d.setDate(d.getDate() - 15);
    return d.toISOString().slice(0, 10);
  }
  function euro(n) { return n.toLocaleString(LANG === "en" ? "en-GB" : LANG, { minimumFractionDigits: 0 }) + " €"; }

  // ---------- regole ----------
  function birthYear(a) { var y = a.solo_anno ? parseInt(a.anno, 10) : parseInt(String(a.nascita).slice(0, 4), 10); return isNaN(y) ? null : y; }
  function catFromYear(y) {
    if (!y) return null; var eta = CFG.anno_categorie - y;
    for (var i = 0; i < CFG.fasce.length; i++) { var f = CFG.fasce[i]; if (eta >= f[1] && eta <= f[2]) return f[0]; }
    return null;
  }
  function isMasterCat(c) { return /^M[A-M]$/.test(c || ""); }
  function catLabel(c) { if (!c) return "—"; if (isMasterCat(c)) return T("master", { x: c.charAt(1) }); return T("cat." + c); }
  function cat1x(a) { var c = catFromYear(birthYear(a)); if (isMasterCat(c) && a.senior) return "S2"; return c; }
  function isMinor(a) {
    var y = birthYear(a); if (!y) return false;
    if (!a.solo_anno && a.nascita) { var d = new Date(a.nascita), g = new Date(CFG.data_gara); var e = g.getFullYear() - d.getFullYear(); if (g < new Date(g.getFullYear(), d.getMonth(), d.getDate())) e--; return e < 18; }
    return (new Date(CFG.data_gara).getFullYear() - y) < 18;
  }
  function rowers(e) { return e.athletes.filter(function (a, i) { return i < e.athletes.length - 1; }); }
  function crewSex(e) {
    var r = rowers(e), m = 0, f = 0; r.forEach(function (a) { if (a.sesso === "M") m++; if (a.sesso === "F") f++; });
    if (e.type === "pr3") return "O";
    if (m + f < r.length) return "";
    if (f === 0) return "M"; if (m === 0) return "F";
    if (e.categoria === "VT" && f >= 4) return "O";
    return "M";
  }
  function nuovoGid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  // quota ridotta o piena per ogni barca, secondo la data in cui la barca e' stata aggiunta
  function earlyBoat(e) { var d = e.aggiunta ? new Date(e.aggiunta) : new Date(); return d <= new Date(CFG.data_limite_ridotta + "T23:59:59"); }
  function athKey(a) { return norm(a.cognome + " " + a.nome) + "|" + (birthYear(a) || ""); }
  function fees() {
    var q = CFG.quote, lines = [], tot = 0, inEight = {};
    S.entries.forEach(function (e) { if (e.type === "8") e.athletes.forEach(function (a) { if (a.cognome) inEight[athKey(a)] = true; }); });
    var flags = S.entries.map(earlyBoat), misto = flags.indexOf(true) >= 0 && flags.indexOf(false) >= 0;
    S.entries.forEach(function (e, n) {
      var i = flags[n] ? 0 : 1, label, amount, notes = [];
      if (e.type === "1x") {
        var a = e.athletes[0], c = cat1x(a), mas = isMasterCat(c);
        amount = q[mas ? "1x_master" : "1x_nonmaster"][i];
        label = T("race_1x") + " · " + (a.cognome || "?") + " " + (a.nome || "") + " (" + catLabel(c) + ")";
        if (a.cognome && inEight[athKey(a)]) { amount -= CFG.sconto_doppia; notes.push(T("discount")); }
      } else if (e.type === "1000") {
        var b = e.athletes[0]; amount = q.giovanili[i];
        label = T("race_1000") + " · " + (b.cognome || "?") + " " + (b.nome || "") + " (" + catLabel(catFromYear(birthYear(b))) + ")";
      } else if (e.type === "8") {
        var key = "8_" + (e.categoria === "VT" ? "master" : "nonmaster") + (e.barca === "org" ? "_org" : "");
        amount = q[key][i]; label = T("race_8") + " · " + (e.nome || "?") + " (" + catLabel(e.categoria) + ", " + T(e.barca === "org" ? "boat_org" : "boat_own") + ")";
      } else {
        var nAth = CFG.pr3_quota_conta_timoniere ? e.athletes.length : e.athletes.length - 1;
        amount = q.pr3[i] * nAth; label = T("race_pr3") + " · " + (e.nome || "?"); notes.push(T("per_athlete", { n: nAth, p: q.pr3[i] }));
      }
      if (misto) notes.push(T(flags[n] ? "early" : "late"));
      tot += amount; lines.push({ label: label, amount: amount, note: notes.join(" · ") });
    });
    return { lines: lines, total: tot, early: flags.length ? flags[0] : true, misto: misto };
  }

  // ---------- validazione ----------
  var ERR = {};
  function chkAth(a, path, race) {
    if (!a.cognome.trim()) ERR[path + ".cognome"] = T("err_req");
    if (!a.nome.trim()) ERR[path + ".nome"] = T("err_req");
    if (!a.sesso) ERR[path + ".sesso"] = T("err_req");
    var y = birthYear(a), now = new Date().getFullYear();
    if (a.solo_anno) { if (!y || y < 1920 || y > now - 8) ERR[path + ".anno"] = T("err_year"); }
    else if (!a.nascita || !y || y < 1920 || y > now - 8) ERR[path + ".nascita"] = T("err_date");
    var cl = a.stessa_soc ? S.ref.club : a.club;
    if (!a.stessa_soc) {
      if (cl.tipo === "ITA" && !cl.nome.trim()) ERR[path + ".club"] = T("err_req");
      if (cl.tipo === "EST" && (!cl.nome.trim() || !cl.nazione)) ERR[path + ".club"] = T("err_req");
    }
    if (cl.tipo === "ITA" && !/^\d{6}$/.test(a.tessera.trim())) ERR[path + ".tessera"] = T("err_lic");
    if (y && race === "1x") { var c = catFromYear(y); if (!c || CFG.cat_1000.indexOf(c) >= 0) ERR[path + ".nascita"] = ERR[path + ".anno"] = T("err_age_1x"); }
    if (race === "1x" && a.noleggio) {
      var pe = Number(a.nol_peso), al = Number(a.nol_altezza);
      if (!String(a.nol_peso).trim()) ERR[path + ".nol_peso"] = T("err_req"); else if (!(pe >= 30 && pe <= 160)) ERR[path + ".nol_peso"] = T("err_rent_num");
      if (!String(a.nol_altezza).trim()) ERR[path + ".nol_altezza"] = T("err_req"); else if (!(al >= 120 && al <= 230)) ERR[path + ".nol_altezza"] = T("err_rent_num");
      if (!a.nol_esperienza) ERR[path + ".nol_esperienza"] = T("err_req");
      if (!a.nol_scarpe) ERR[path + ".nol_scarpe"] = T("err_req");
      if (a.nol_scarpe === "scarpe della barca" && !String(a.nol_misura).trim()) ERR[path + ".nol_misura"] = T("err_req");
    }
    if (y && race === "1000") { var c2 = catFromYear(y); if (CFG.cat_1000.indexOf(c2) < 0) ERR[path + ".nascita"] = ERR[path + ".anno"] = T("err_age_1000"); }
  }
  function validate() {
    ERR = {}; var r = S.ref;
    var libero = invitoMode();   // per gli invitati mail e telefono del contatto sono facoltativi
    ["cognome", "nome"].concat(libero ? [] : ["telefono"]).forEach(function (k) { if (!r[k].trim()) ERR["ref." + k] = T("err_req"); });
    if (!(libero && !r.email.trim()) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email.trim())) ERR["ref.email"] = T("err_email");
    if (r.club.tipo === "ITA" && !r.club.nome.trim()) ERR["ref.club"] = T("err_req");
    if (r.club.tipo === "EST" && (!r.club.nome.trim() || !r.club.nazione)) ERR["ref.club"] = T("err_req");
    if (!S.entries.length) ERR["entries"] = T("err_none");
    var seen = {};
    S.entries.forEach(function (e) {
      if (e.type === "8" || e.type === "pr3") {
        if (!e.nome.trim()) ERR[e.id + ".nome"] = T("err_req");
        if (e.type === "8" && !e.categoria) ERR[e.id + ".categoria"] = T("err_req");
        if (e.type === "8" && !e.barca) ERR[e.id + ".barca"] = T("err_req");
        if (e.type === "8" && e.categoria === "UN" && !e.univ) ERR[e.id + ".univ"] = T("err_decl");
      }
      e.athletes.forEach(function (a, i) {
        chkAth(a, e.id + "." + i, e.type);
        if ((e.type === "1x" || e.type === "1000") && a.cognome) {
          var k = e.type + athKey(a); if (seen[k]) ERR[e.id + "." + i + ".cognome"] = T("err_dup"); seen[k] = 1;
        }
      });
    });
    activeDecl().forEach(function (d) { if (d.tipo !== "avviso" && d.obbligatoria && !S.decl[d.id]) ERR["decl." + d.id] = T("err_decl"); });
    return Object.keys(ERR).length === 0;
  }
  function activeDecl() {
    var own = S.entries.some(function (e) { return (e.type === "8" && e.barca === "own") || ((e.type === "1x" || e.type === "1000") && !e.athletes[0].noleggio) || e.type === "pr3"; });
    var minors = S.entries.some(function (e) { return e.athletes.some(isMinor); });
    return CFG.dichiarazioni.filter(function (d) {
      return d.attiva && (d.condizione === "sempre" || (d.condizione === "barca_propria" && own) || (d.condizione === "minorenni" && minors));
    });
  }


  // ---------- ricerca con suggerimenti (non usa <datalist>, che non funziona su tutti i telefoni) ----------
  function sq(x) { return String(x || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim(); }
  function autoInput(values, value, placeholder, onInput, onPick) {
    var box = el("div", { class: "auto" }), list = el("div", { class: "sugg" }), cur = -1, shown = [];
    var inp = el("input", { type: "text", value: value || "", placeholder: placeholder, autocomplete: "off", autocapitalize: "characters", spellcheck: "false" });
    function close() { list.innerHTML = ""; list.style.display = "none"; cur = -1; }
    function pick(v) { inp.value = v; close(); onPick(v); }
    function open() {
      var q = sq(inp.value); list.innerHTML = ""; cur = -1;
      if (!q) { close(); return; }
      var parole = q.split(" ");
      shown = values.filter(function (v) { var s = sq(v); return parole.every(function (w) { return s.indexOf(w) >= 0; }); })
        .sort(function (a, b) { return (sq(a).indexOf(q) === 0 ? 0 : 1) - (sq(b).indexOf(q) === 0 ? 0 : 1) || (a < b ? -1 : 1); }).slice(0, 8);
      if (!shown.length) { close(); return; }
      shown.forEach(function (v, i) {
        list.appendChild(el("div", { class: "opt", text: v, onmousedown: function (e) { e.preventDefault(); pick(v); } }));
      });
      list.style.display = "block";
    }
    function mark() { [].forEach.call(list.children, function (c, i) { c.classList.toggle("on", i === cur); }); }
    inp.addEventListener("input", function () { onInput(this.value); open(); });
    inp.addEventListener("focus", open);
    inp.addEventListener("blur", function () { setTimeout(close, 150); });
    inp.addEventListener("keydown", function (e) {
      if (list.style.display !== "block") return;
      if (e.key === "ArrowDown") { cur = Math.min(cur + 1, shown.length - 1); mark(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { cur = Math.max(cur - 1, 0); mark(); e.preventDefault(); }
      else if (e.key === "Enter" && cur >= 0) { pick(shown[cur]); e.preventDefault(); }
      else if (e.key === "Escape") close();
    });
    box.appendChild(inp); box.appendChild(list); close();
    return box;
  }


  // ---------- ricerca tesserati FIC (atleti di societa' italiane) ----------
  var ficCache = {};
  function cercaFic(q, cb) {
    var k = sq(q); if (ficCache[k]) return cb(ficCache[k]);
    if (!API) {  // modalita' di prova: storico OLC, senza date di nascita
      var parole = k.split(" ");
      var r = (CFG.fic_demo || []).filter(function (x) { var s = sq(x[1]); return parole.every(function (w) { return s.split(" ").some(function (y) { return y.indexOf(w) === 0; }); }); })
        .slice(0, 30).map(function (x) { return { tessera: x[0], nome: x[1], nascita: "" }; });
      ficCache[k] = r; return cb(r);
    }
    fetch(API + "?azione=fic&q=" + encodeURIComponent(q)).then(function (r) { return r.json(); })
      .then(function (res) { ficCache[k] = res.ok ? res.risultati : []; cb(ficCache[k]); })
      .catch(function () { cb([]); });
  }
  function ficSearch(a, path) {
    var box = el("div", { class: "auto fic" }), list = el("div", { class: "sugg" }), info = el("small", { text: T("fic_hint") }), timer = null, ultimo = "";
    var inp = el("input", { type: "text", placeholder: T("fic_search") + "…", autocomplete: "off", spellcheck: "false" });
    function close() { list.innerHTML = ""; list.style.display = "none"; }
    function scegli(x, q) {
      var parole = x.nome.split(" "), nq = Math.max(1, Math.min(sq(q).split(" ").length, parole.length - 1));
      a.cognome = parole.slice(0, nq).join(" "); a.nome = parole.slice(nq).join(" ");
      a.tessera = x.tessera; if (x.nascita) { a.nascita = x.nascita; a.solo_anno = false; }
      [path + ".cognome", path + ".nome", path + ".tessera", path + ".nascita", path + ".anno"].forEach(clearErr);
      renderEntries();
    }
    inp.addEventListener("input", function () {
      var q = this.value.trim(); clearTimeout(timer); close();
      if (q.length < 3) { info.textContent = T("fic_hint"); return; }
      info.textContent = T("fic_wait");
      timer = setTimeout(function () {
        ultimo = q;
        cercaFic(q, function (r) {
          if (q !== ultimo) return;
          list.innerHTML = "";
          if (!r.length) { info.textContent = T("fic_none"); return; }
          info.textContent = T("fic_hint");
          r.forEach(function (x) {
            var anno = x.nascita ? x.nascita.slice(0, 4) : "";
            list.appendChild(el("div", { class: "opt", onmousedown: function (e) { e.preventDefault(); scegli(x, q); } },
              [el("b", { text: x.nome }), el("span", { class: "meta", text: (anno ? " · " + anno : "") + " · " + x.tessera })]));
          });
          list.style.display = "block";
        });
      }, API ? 350 : 100);
    });
    inp.addEventListener("blur", function () { setTimeout(close, 150); });
    box.appendChild(inp); box.appendChild(list); close();
    return el("div", { class: "ficbox" }, [el("span", { class: "lab", text: T("fic_search") }), box, info]);
  }

  // ---------- campi ----------
  function field(label, input, path, hint) {
    var w = el("label", { class: "f" + (ERR[path] ? " bad" : ""), "data-path": path }, [el("span", { class: "lab", text: label }), input]);
    if (hint) w.appendChild(el("small", { text: hint }));
    w.appendChild(el("em", { class: "msg", text: ERR[path] || "" }));
    return w;
  }
  function txt(obj, key, path, label, type, hint, onch) {
    var i = el("input", { type: type || "text", value: obj[key] || "", autocomplete: "off",
      oninput: function () { obj[key] = this.value; clearErr(path); if (onch) onch(); refresh(); } });
    return field(label, i, path, hint);
  }
  function clearErr(path) { if (ERR[path]) { delete ERR[path]; var w = document.querySelector('[data-path="' + path + '"]'); if (w) { w.classList.remove("bad"); var m = w.querySelector(".msg"); if (m) m.textContent = ""; } } }

  function clubWidget(c, path) {
    var box = el("div", { class: "club" });
    function draw() {
      box.innerHTML = "";
      var seg = el("div", { class: "seg" }, ["ITA", "EST"].map(function (tp) {
        return el("button", { type: "button", class: c.tipo === tp ? "on" : "", text: T(tp === "ITA" ? "club_it" : "club_foreign"),
          onclick: function () { c.tipo = tp; c.codice = ""; c.nome = ""; c.nazione = tp === "ITA" ? "ITA" : ""; draw(); renderEntries(); } });
      }));
      box.appendChild(seg);
      if (c.tipo === "ITA") {
        var note = el("small", { text: c.codice ? "FIC " + c.codice : "" });
        function setIta(v) {
          c.nome = String(v).toUpperCase(); c.nazione = "ITA";
          var hit = CFG.societa_ita.filter(function (s) { return sq(s[1]) === sq(c.nome); })[0];
          c.codice = hit ? hit[0] : ""; if (hit) c.nome = hit[1];
          clearErr(path); note.textContent = c.nome && !c.codice ? T("club_not_found") : (c.codice ? "FIC " + c.codice : ""); refresh();
        }
        var inp = autoInput(CFG.societa_ita.map(function (s) { return s[1]; }), c.nome, T("club_search"), setIta,
          function (v) { setIta(v); if (path === "ref.club") renderEntries(); });
        inp.querySelector("input").addEventListener("change", function () { if (path === "ref.club") renderEntries(); });
        box.appendChild(field(T("club"), inp, path)); box.appendChild(note);
      } else {
        var sel = el("select", { onchange: function () { c.nazione = this.value; clearErr(path); draw(); refresh(); } },
          [el("option", { value: "", text: "—" })].concat(nazioniOrdinate().map(function (n) {
            if (!n) return el("option", { disabled: true, text: "──────────" });
            return el("option", { value: n[0], selected: c.nazione === n[0], text: n[2 + LINGUE_IDX()] + " " + n[1] });
          })));
        var inp2 = autoInput(CFG.club_esteri.filter(function (k) { return k[1] === c.nazione; }).map(function (k) { return k[0]; }), c.nome, T("club_search"),
          function (v) { c.nome = String(v).toUpperCase(); clearErr(path); refresh(); },
          function (v) { c.nome = String(v).toUpperCase(); clearErr(path); refresh(); });
        box.appendChild(el("div", { class: "row2" }, [field(T("club_country"), sel, path + ".naz"), field(T("club_name"), inp2, path)]));
        box.appendChild(el("small", { text: T("club_not_found") }));
      }
    }
    draw(); return box;
  }
  // prima le nazioni piu' frequenti all'OLC, poi tutte le altre in ordine alfabetico nella lingua scelta
  function nazioniOrdinate() {
    var fr = CFG.nazioni_frequenti || [], i = 2 + LINGUE_IDX();
    var altre = CFG.nazioni.filter(function (n) { return n[0] !== "ITA" && fr.indexOf(n[0]) < 0; })
      .sort(function (a, b) { return String(a[i]).localeCompare(String(b[i]), LANG); });
    var prime = fr.map(function (c) { return CFG.nazioni.filter(function (n) { return n[0] === c; })[0]; }).filter(Boolean);
    return prime.length ? prime.concat([null], altre) : altre;
  }
  function LINGUE_IDX() { return ["it", "en", "de", "fr", "nl", "cs", "es"].indexOf(LANG); }

  function athleteBlock(a, path, race, title) {
    var b = el("div", { class: "ath" });
    if (title) b.appendChild(el("div", { class: "ath-t", text: title }));
    var clEff = a.stessa_soc ? S.ref.club : a.club;
    if (clEff.tipo === "ITA") b.appendChild(ficSearch(a, path));
    b.appendChild(el("div", { class: "row2" }, [txt(a, "cognome", path + ".cognome", T("surname")), txt(a, "nome", path + ".nome", T("name"))]));
    var sx = el("div", { class: "seg" }, ["M", "F"].map(function (s) {
      return el("button", { type: "button", class: a.sesso === s ? "on" : "", text: T("sex_" + s), onclick: function () { a.sesso = s; clearErr(path + ".sesso"); renderEntries(); } });
    }));
    var birth = a.solo_anno
      ? txt(a, "anno", path + ".anno", T("year"), "number")
      : txt(a, "nascita", path + ".nascita", T("birth"), "date");
    // a data completata ridisegna la barca: compare la casella "gareggia Senior" per i Master
    birth.querySelector("input").addEventListener("change", function () { if (race === "1x") renderEntries(); });
    var only = el("label", { class: "chk" }, [el("input", { type: "checkbox", checked: a.solo_anno, onchange: function () { a.solo_anno = this.checked; renderEntries(); } }), T("only_year")]);
    b.appendChild(el("div", { class: "row2" }, [field(T("sex"), sx, path + ".sesso"), el("div", {}, [birth, only])]));
    // società
    var same = el("label", { class: "chk" }, [el("input", { type: "checkbox", checked: a.stessa_soc, onchange: function () { a.stessa_soc = this.checked; renderEntries(); } }), T("same_club") + (S.ref.club.nome ? " (" + S.ref.club.nome + ")" : "")]);
    b.appendChild(same);
    if (!a.stessa_soc) b.appendChild(clubWidget(a.club, path + ".club"));
    var cl = a.stessa_soc ? S.ref.club : a.club;
    b.appendChild(txt(a, "tessera", path + ".tessera", cl.tipo === "ITA" ? T("licence") : T("licence_foreign"), "text", cl.tipo === "ITA" ? T("licence_hint") : ""));
    if (race === "1x" || race === "1000") {
      var y = birthYear(a), c = race === "1x" ? cat1x(a) : catFromYear(y);
      b.appendChild(el("div", { class: "cat", "data-cat": path }, [T("category") + ": ", el("b", { text: catLabel(c) }), " (" + T("cat_auto") + ")"]));
      if (race === "1x" && isMasterCat(catFromYear(y))) {
        b.appendChild(el("label", { class: "chk" }, [el("input", { type: "checkbox", checked: a.senior, onchange: function () { a.senior = this.checked; renderEntries(); } }), T("as_senior")]));
        b.appendChild(el("small", { text: T("as_senior_hint") }));
      }
      if (race === "1x") {
        b.appendChild(el("hr", { class: "sep" }));
        var mailNol = CFG.email_noleggio || "stebasa@gmail.com", aperto = !!ORG || new Date().toISOString().slice(0, 10) <= dataNoleggio();
        if (aperto || a.noleggio) {
          b.appendChild(el("label", { class: "chk" }, [el("input", { type: "checkbox", checked: a.noleggio, onchange: function () { a.noleggio = this.checked; renderEntries(); } }), T("rent_req", { q: quotaNol() })]));
          if (a.noleggio) {
            var scelta = function (key, opz, lab) {
              var s2 = el("select", { onchange: function () { a[key] = this.value; clearErr(path + "." + key); if (key === "nol_scarpe") renderEntries(); else refresh(); } },
                [el("option", { value: "", text: "—" })].concat(opz.map(function (o) { return el("option", { value: o[0], selected: a[key] === o[0], text: T(o[1]) }); })));
              return field(lab, s2, path + "." + key);
            };
            b.appendChild(el("div", { class: "rentbox" }, [
              el("p", { class: "rentnote", text: T("rent_warn", { q: quotaNol() }) }),
              el("div", { class: "row2" }, [txt(a, "nol_peso", path + ".nol_peso", T("rent_weight"), "number"), txt(a, "nol_altezza", path + ".nol_altezza", T("rent_height"), "number")]),
              el("div", { class: "row2" }, [scelta("nol_esperienza", NOL_ESP, T("rent_exp")), scelta("nol_scarpe", NOL_SCARPE, T("rent_shoes"))]),
              el("div", { class: "row2" }, [txt(a, "nol_misura", path + ".nol_misura", T("rent_size")), txt(a, "nol_pref", path + ".nol_pref", T("rent_pref"))])]));
          } else b.appendChild(el("small", { text: T("rent_until", { d: fmtDate(dataNoleggio()) }) }));
        } else {
          var parti = T("rent_late", { e: "\u0000", d: fmtDate(dataNoleggio()) }).split("\u0000");
          b.appendChild(el("p", { class: "rentnote" }, [parti[0], el("a", { href: "mailto:" + mailNol, text: mailNol }), parti[1] || ""]));
        }
      }
    }
    return b;
  }

  function entryCard(e, idx) {
    var card = el("section", { class: "card entry" });
    var head = el("div", { class: "entry-h" }, [el("h3", { text: (idx + 1) + ". " + T("race_" + e.type) }),
      el("button", { type: "button", class: "lnk", text: T("remove"), onclick: function () { S.entries.splice(idx, 1); renderEntries(); } })]);
    card.appendChild(head);
    if (e.type === "1x" || e.type === "1000") { card.appendChild(athleteBlock(e.athletes[0], e.id + ".0", e.type)); return card; }
    card.appendChild(txt(e, "nome", e.id + ".nome", T("crew_name")));
    if (e.type === "8") {
      var cs = el("select", { onchange: function () { e.categoria = this.value; clearErr(e.id + ".categoria"); renderEntries(); } },
        [el("option", { value: "", text: "—" })].concat(CFG.cat_8.map(function (c) { return el("option", { value: c, selected: e.categoria === c, text: T("cat." + c) }); })));
      var bt = el("div", { class: "seg" }, ["own", "org"].map(function (k) {
        return el("button", { type: "button", class: e.barca === k ? "on" : "", text: T("boat_" + k), onclick: function () { e.barca = k; clearErr(e.id + ".barca"); renderEntries(); } });
      }));
      card.appendChild(el("div", { class: "row2" }, [field(T("crew_cat"), cs, e.id + ".categoria"), field(T("boat"), bt, e.id + ".barca")]));
      if (e.categoria === "UN") card.appendChild(field("", el("label", { class: "chk" }, [el("input", { type: "checkbox", checked: e.univ, onchange: function () { e.univ = this.checked; clearErr(e.id + ".univ"); } }), T("univ_decl")]), e.id + ".univ"));
      var sx = crewSex(e);
      card.appendChild(el("div", { class: "cat" }, [T("crew_sex") + ": ", el("b", { text: sx ? T("crew_" + sx) : "—" }),
        (sx === "M" && rowers(e).some(function (a) { return a.sesso === "F"; })) ? " · " + T("crew_mixed") : ""]));
    } else {
      card.appendChild(el("div", { class: "cat", text: T("pr3_single") }));
    }
    var n = e.athletes.length - 1;
    e.athletes.forEach(function (a, i) {
      var title = i === n ? T("cox") : (i === 0 ? T("seat_bow") : (i === n - 1 ? T("seat_stroke", { n: i + 1 }) : T("seat", { n: i + 1 })));
      card.appendChild(athleteBlock(a, e.id + "." + i, e.type, title));
    });
    card.appendChild(el("button", { type: "button", class: "lnk", text: T("copy_club"), onclick: function () {
      var src = e.athletes[0]; e.athletes.forEach(function (a) { a.stessa_soc = src.stessa_soc; a.club = JSON.parse(JSON.stringify(src.club)); }); renderEntries();
    } }));
    return card;
  }

  function addEntry(type) {
    var e = { id: "e" + (++uid), gid: nuovoGid(), aggiunta: null, type: type, nome: "", categoria: "", barca: "", univ: false, athletes: [] };
    var n = type === "8" ? 9 : (type === "pr3" ? 5 : 1);
    for (var i = 0; i < n; i++) e.athletes.push(ath0(true));
    S.entries.push(e); renderEntries();
    var cards = document.querySelectorAll(".entry"); if (cards.length) cards[cards.length - 1].scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---------- disegno ----------
  function renderEntries() {
    var box = $("#entries"); box.innerHTML = "";
    if (ERR.entries) box.appendChild(el("p", { class: "msg big", text: ERR.entries }));
    S.entries.forEach(function (e, i) { box.appendChild(entryCard(e, i)); });
    refresh();
  }
  function refresh() {
    // categorie mostrate
    S.entries.forEach(function (e) {
      if (e.type === "1x" || e.type === "1000") {
        var a = e.athletes[0], c = e.type === "1x" ? cat1x(a) : catFromYear(birthYear(a));
        var d = document.querySelector('[data-cat="' + e.id + '.0"] b'); if (d) d.textContent = catLabel(c);
      }
    });
    var f = fees(), sum = $("#summary"); sum.innerHTML = "";
    if (S.offerta && invitoMode() && f.lines.length) { f.lines.push({ label: "Offerta dal Comitato organizzatore", amount: -f.total }); f.total = 0; }
    if (!f.lines.length) { sum.appendChild(el("p", { class: "muted", text: T("entries_hint") })); }
    else {
      var tb = el("table", { class: "sum" });
      f.lines.forEach(function (l) { tb.appendChild(el("tr", {}, [el("td", {}, [l.label, l.note ? el("small", { text: " · " + l.note }) : null]), el("td", { class: "r", text: euro(l.amount) })])); });
      tb.appendChild(el("tr", { class: "tot" }, [el("td", { text: T("total") + (f.misto ? "" : " (" + T(f.early ? "early" : "late") + ")") }), el("td", { class: "r", text: euro(f.total) })]));
      if (EDIT && EDIT.versato) {
        tb.appendChild(el("tr", {}, [el("td", { text: T("paid") }), el("td", { class: "r", text: "− " + euro(EDIT.versato) })]));
        tb.appendChild(el("tr", { class: "tot" }, [el("td", { text: T("to_pay") }), el("td", { class: "r", text: euro(Math.max(0, f.total - EDIT.versato)) })]));
      }
      sum.appendChild(tb);
    }
    var p = CFG.pagamento, code = EDIT ? EDIT.codice : "OLC" + String(CFG.edizione).slice(2) + "-…";
    $("#pay").innerHTML = "";
    var causale = code + " " + (S.ref.cognome || "");
    var box = [el("b", { text: T("pay_title") }),
      el("div", { class: "paysub", text: T("pay_bank") }),
      el("div", { text: T("beneficiary") + ": " + p.beneficiario }), el("div", { class: "mono", text: "IBAN " + p.iban }), el("div", { class: "mono", text: "SWIFT " + p.swift }),
      el("div", { text: T("reason") + ": " + causale })];
    if (p.satispay) box.push(el("div", { class: "paysub", text: T("pay_satispay") }),
      el("a", { class: "satispay", href: p.satispay, target: "_blank", rel: "noopener", text: T("satispay_btn") }),
      el("small", { text: T("satispay_note", { c: causale }) }));
    box.push(el("small", { class: "paynote", text: T("pay_note") }));
    if (!(S.offerta && invitoMode())) $("#pay").appendChild(el("div", { class: "paybox" }, box));
    renderDecl();
    salvaBozza();
  }
  function renderDecl() {
    var box = $("#decl"); box.innerHTML = "";
    activeDecl().forEach(function (d) {
      var txtd = T("decl." + d.id);
      if (d.tipo === "avviso") { box.appendChild(el("p", { class: "notice", text: txtd })); return; }
      var kids = [el("input", { type: "checkbox", checked: !!S.decl[d.id], onchange: function () { S.decl[d.id] = this.checked; clearErr("decl." + d.id); salvaBozza(); } }),
        el("span", { text: txtd + (d.obbligatoria ? " *" : "") })];
      box.appendChild(field("", el("label", { class: "chk decl" }, kids), "decl." + d.id));
      if (d.tipo === "informativa") box.appendChild(el("details", { class: "notice" }, [el("summary", { text: T("privacy_show") }),
        el("p", { text: T("privacy_text", { t: CFG.pagamento.beneficiario, e: CFG.email_contatto || CFG.bando_url }) + " " + T("privacy_archive") }),
        el("a", { href: (CFG.privacy_url || "privacy.html") + "?lang=" + (LANG === "it" ? "it" : "en"), target: "_blank", rel: "noopener", text: T("privacy_full") + " →" })]));
    });
  }
  function renderAll() {
    document.documentElement.lang = LANG;
    $("#t-title").textContent = String(CFG.edizione); $("#t-sub").textContent = T("title"); document.title = CFG.titolo + " – " + T("title");
    $("#langs").innerHTML = "";
    LINGUE.forEach(function (l) { $("#langs").appendChild(el("button", { type: "button", class: l[0] === LANG ? "on" : "", title: l[1], text: l[2] + " " + l[0].toUpperCase(), onclick: function () { setLang(l[0]); } })); });
    var ban = $("#banners"); ban.innerHTML = "";
    if (!API) ban.appendChild(el("div", { class: "banner warn", text: T("demo") }));
    if (CFG.segnaposto) ban.appendChild(el("div", { class: "banner warn", text: "Date e quote provvisorie (Bando 2026) – da aggiornare per il 2027." }));
    ban.appendChild(el("div", { class: "banner", text: T("closes", { d: fmtDate(CFG.chiusura), r: fmtDate(CFG.data_limite_ridotta) }) }));
    if (EDIT) ban.appendChild(el("div", { class: "banner ok", text: T("edit_mode", { c: EDIT.codice }) }));
    if (BOZZA) ban.appendChild(el("div", { class: "banner warn bozza" }, [el("span", { text: T(EDIT ? "draft_found_edit" : "draft_found", { d: dataOra(BOZZA.salvata) }) + " " }),
      el("button", { type: "button", class: "lnk", text: T("draft_resume"), onclick: riprendiBozza }), " · ",
      el("button", { type: "button", class: "lnk", text: T("draft_discard"), onclick: scartaBozza })]));
    if (invitoMode()) ban.appendChild(el("div", { class: "banner warn" }, [
      el("b", { text: EDIT ? "Iscrizione di un atleta invitato" + (EDIT.invitato && EDIT.invitato.da ? " (iscritto da " + EDIT.invitato.da + "). " : ". ") : "Nuova iscrizione di un atleta invitato (da " + ORG.nome + "). " }),
      "Nessuna mail all'atleta né al contatto; si può salvare anche a iscrizioni chiuse. Mail e telefono del contatto sono facoltativi.",
      el("label", { class: "chk" }, [el("input", { type: "checkbox", checked: !!S.offerta, onchange: function () { S.offerta = this.checked; refresh(); } }),
        "Quota offerta dal Comitato organizzatore (0 €, compresa l'eventuale barca a noleggio)"])]));
    else if (ORG && EDIT) ban.appendChild(el("div", { class: "banner warn" }, [
      el("b", { text: "Modalità organizzatore. " }), "Le modifiche vengono registrate come fatte dall'organizzazione e si possono salvare anche dopo la chiusura delle iscrizioni.",
      el("label", { class: "chk" }, [el("input", { type: "checkbox", checked: ORG.mail, onchange: function () { ORG.mail = this.checked; } }), "Invia la mail di conferma al referente"])]));
    $("#intro").textContent = T("intro"); $("#official").textContent = T("official_note");
    $("#docs").textContent = T("docs"); $("#docs").href = CFG.bando_url;
    $("#h-ref").textContent = T("sec_ref"); $("#ref-hint").textContent = T("ref_hint");
    var r = $("#ref"); r.innerHTML = "";
    r.appendChild(el("div", { class: "row2" }, [txt(S.ref, "cognome", "ref.cognome", T("surname")), txt(S.ref, "nome", "ref.nome", T("name"))]));
    r.appendChild(el("div", { class: "row2" }, [txt(S.ref, "email", "ref.email", T("email"), "email"), txt(S.ref, "telefono", "ref.telefono", T("phone"), "tel")]));
    r.appendChild(el("div", { class: "lab", text: T("ref_club") })); r.appendChild(clubWidget(S.ref.club, "ref.club"));
    $("#h-entries").textContent = T("sec_entries");
    var add = $("#add"); add.innerHTML = "";
    // in ordine di uso: singoli e otto in grande, giovanili e PR3ii più piccoli
    [["1x", "add_1x", "big"], ["8", "add_8", "big"], ["1000", "add_1000", "small"], ["pr3", "add_pr3", "small"]].forEach(function (b) { add.appendChild(el("button", { type: "button", class: "add " + b[2], text: T(b[1]).replace(/(\d) m\b/g, "$1\u00a0m").replace(/^\+ /, "+\u00a0"), onclick: function () { addEntry(b[0]); } })); });
    $("#h-sum").textContent = T("sec_sum"); $("#h-decl").textContent = T("sec_decl");
    $("#l-receipt").textContent = T("receipt"); $("#s-receipt").textContent = T("receipt_later"); renderReceipts();
    $("#submit").textContent = EDIT ? T("save") : T("submit");
    $("#draft-note").textContent = ORG ? "" : T("draft_note");
    renderEntries();
  }
  function setLang(l) { LANG = l; try { localStorage.setItem("olc_lang", l); } catch (e) {} renderAll(); }

  // ---------- bozza salvata sul dispositivo ----------
  // Finché il referente non invia, il modulo si salva nel browser (solo su quel dispositivo) e si può riprendere.
  function chiaveBozza() { return "olc_bozza_" + CFG.edizione + "_" + (EDIT ? EDIT.token : "nuova"); }
  function statoBozza() {
    return JSON.stringify({ ref: S.ref, decl: S.decl, entries: S.entries.map(function (e) { var c = {}; for (var k in e) if (k !== "id") c[k] = e[k]; return c; }) });
  }
  function scriviBozza() {
    BOZZA_T = null;
    if (BOZZA_OFF || BOZZA || ORG || !CFG) return;
    try {
      var st = statoBozza();
      if (st === BASE) localStorage.removeItem(chiaveBozza());
      else localStorage.setItem(chiaveBozza(), JSON.stringify({ salvata: new Date().toISOString(), stato: JSON.parse(st) }));
    } catch (e) {}
  }
  function salvaBozza() { clearTimeout(BOZZA_T); BOZZA_T = setTimeout(scriviBozza, 400); }
  function leggiBozza(modificata) {
    var b = null; try { b = JSON.parse(localStorage.getItem(chiaveBozza()) || "null"); } catch (e) {}
    if (!b || !b.stato) return null;
    // se l'iscrizione è stata salvata dopo la bozza (anche dall'organizzazione) la bozza non serve più
    if (modificata && new Date(b.salvata) <= new Date(modificata)) { try { localStorage.removeItem(chiaveBozza()); } catch (e) {} return null; }
    if (JSON.stringify(b.stato) === BASE) return null;
    return b;
  }
  function riprendiBozza() {
    var st = BOZZA.stato; BOZZA = null;
    S.ref = st.ref; S.decl = st.decl || {};
    S.entries = (st.entries || []).map(function (e) { e.id = "e" + (++uid); return e; });
    renderAll(); salvaBozza();
  }
  function scartaBozza() { BOZZA = null; try { localStorage.removeItem(chiaveBozza()); } catch (e) {} renderAll(); }
  function cancellaBozza() { clearTimeout(BOZZA_T); BOZZA = null; try { localStorage.removeItem(chiaveBozza()); } catch (e) {} BASE = statoBozza(); }
  function dataOra(iso) {
    var d = new Date(iso), loc = LANG === "en" ? "en-GB" : LANG;
    try { return d.toLocaleDateString(loc, { day: "2-digit", month: "2-digit", year: "numeric" }) + " " + d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" }); }
    catch (e) { return fmtDate(iso); }
  }

  // ---------- invio ----------
  function payload() {
    function cleanAth(a) {
      var cl = a.stessa_soc ? S.ref.club : a.club;
      return { cognome: a.cognome.trim(), nome: a.nome.trim(), sesso: a.sesso, nascita: a.solo_anno ? "" : a.nascita, anno: birthYear(a),
        societa: cl.nome.trim(), cod_societa: cl.tipo === "ITA" ? cl.codice : "", nazione: cl.tipo === "ITA" ? "ITA" : cl.nazione,
        tessera: a.tessera.trim(), senior: !!a.senior, noleggio: !!a.noleggio, minorenne: isMinor(a),
        nol_peso: a.noleggio ? Number(a.nol_peso) || "" : "", nol_altezza: a.noleggio ? Number(a.nol_altezza) || "" : "", nol_esperienza: a.noleggio ? a.nol_esperienza : "",
        nol_scarpe: a.noleggio ? a.nol_scarpe : "", nol_misura: a.noleggio ? String(a.nol_misura || "").trim().slice(0, 10) : "", nol_pref: a.noleggio ? String(a.nol_pref || "").trim().slice(0, 200) : "" };
    }
    return {
      lingua: LANG, token: EDIT ? EDIT.token : "", offerta: invitoMode() && !!S.offerta,
      referente: { cognome: S.ref.cognome.trim(), nome: S.ref.nome.trim(), email: S.ref.email.trim(), telefono: S.ref.telefono.trim(),
        societa: S.ref.club.nome, cod_societa: S.ref.club.codice, nazione: S.ref.club.tipo === "ITA" ? "ITA" : S.ref.club.nazione },
      gare: S.entries.map(function (e) {
        var g = { gid: e.gid, aggiunta: e.aggiunta, tipo: e.type, atleti: e.athletes.map(cleanAth) };
        if (e.type === "1x") g.categoria = cat1x(e.athletes[0]);
        if (e.type === "1000") g.categoria = catFromYear(birthYear(e.athletes[0]));
        if (e.type === "8" || e.type === "pr3") { g.nome = e.nome.trim(); g.categoria = e.type === "pr3" ? "PR3" : e.categoria; g.barca = e.type === "8" ? e.barca : ""; g.sesso = crewSex(e); g.universitari = !!e.univ;
          g.atleti.forEach(function (a, i) { a.posto = i === g.atleti.length - 1 ? "cox" : String(i + 1); }); }
        return g;
      }),
      dichiarazioni: S.decl, quota_calcolata: fees().total, ricevute: S.ricevute
    };
  }
  function submit() {
    var ok = validate();
    renderAll();
    var msg = $("#result"); msg.innerHTML = "";
    if (!ok) { msg.appendChild(el("p", { class: "msg big", text: T("err_form") })); var first = document.querySelector(".bad"); if (first) first.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    var data = payload(), btn = $("#submit");
    if (!API) {
      msg.appendChild(el("div", { class: "banner ok" }, [el("b", { text: T("ok_title") }), el("p", { text: T("ok_text", { c: "OLC27-DEMO", e: data.referente.email }) })]));
      var copy = JSON.parse(JSON.stringify(data)); copy.ricevute.forEach(function (x) { x.dati = "(" + x.dati.length + " caratteri)"; });
      msg.appendChild(el("details", {}, [el("summary", { text: "Dati che verrebbero salvati nel Foglio" }), el("pre", { text: JSON.stringify(copy, null, 1) })]));
      return;
    }
    btn.disabled = true; btn.textContent = T("sending");
    var corpo = { azione: EDIT ? "modifica" : "nuova", dati: data };
    if (ORG && EDIT) { corpo.chiave = ORG.key; corpo.nomail = !ORG.mail; corpo.nome = ORG.nome || ""; }
    else if (ORG && ORG.invito) { corpo.chiave = ORG.key; corpo.invito = true; corpo.nome = ORG.nome || ""; }
    fetch(API, { method: "POST", body: JSON.stringify(corpo) })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        btn.disabled = false; btn.textContent = EDIT ? T("save") : T("submit");
        if (!res.ok) { msg.appendChild(el("p", { class: "msg big", text: res.errore || T("err_net") })); return; }
        cancellaBozza();
        if (EDIT) {
          EDIT.ricevute = res.ricevute || EDIT.ricevute; S.ricevute = []; $("#receipt").value = ""; renderReceipts();
          msg.appendChild(el("div", { class: "banner ok", text: T("ok_edit") })); return;
        }
        BOZZA_OFF = true;
        if (ORG && ORG.invito) {
          document.querySelector("main").innerHTML = "";
          document.querySelector("main").appendChild(el("section", { class: "card" }, [el("h2", { text: "Invitato iscritto" }),
            el("p", { text: "Codice iscrizione " + res.codice + (S.offerta ? ", quota offerta dal Comitato." : ", quota da versare " + euro(res.quota) + ".") + " Nessuna mail inviata." }),
            el("p", {}, [el("button", { type: "button", text: "Iscrivi un altro invitato", onclick: function () { location.href = location.pathname + "?invito=1&lang=it"; } }), " ",
              el("button", { type: "button", class: "lnk", text: "Correggi questa iscrizione", onclick: function () { location.href = location.pathname + "?invito=1&lang=it&t=" + encodeURIComponent(res.token); } })])]));
          window.scrollTo(0, 0); return;
        }
        document.querySelector("main").innerHTML = "";
        document.querySelector("main").appendChild(el("section", { class: "card" }, [el("h2", { text: T("ok_title") }), el("p", { text: T("ok_text", { c: res.codice, e: data.referente.email }) })]));
        window.scrollTo(0, 0);
      })
      .catch(function () { btn.disabled = false; btn.textContent = EDIT ? T("save") : T("submit"); msg.appendChild(el("p", { class: "msg big", text: T("err_net") })); });
  }
  function onReceipt(ev) {
    var files = [].slice.call(ev.target.files); S.ricevute = [];
    if (files.some(function (f) { return f.size > 5 * 1024 * 1024; })) { ev.target.value = ""; alertBox(T("receipt")); return; }
    files.forEach(function (f) {
      var rd = new FileReader();
      rd.onload = function () { S.ricevute.push({ nome: f.name, tipo: f.type, dati: String(rd.result).split(",")[1] }); };
      rd.readAsDataURL(f);
    });
  }
  function renderReceipts() {
    var box = $("#receipts-done"); box.innerHTML = "";
    if (!EDIT || !EDIT.ricevute || !EDIT.ricevute.length) return;
    box.appendChild(el("span", { class: "lab", text: T("receipts_done") }));
    box.appendChild(el("ul", {}, EDIT.ricevute.map(function (x) { return el("li", { text: x.nome + " · " + fmtDate(x.data) }); })));
  }
  function alertBox(t) { var m = $("#result"); m.innerHTML = ""; m.appendChild(el("p", { class: "msg big", text: t })); }

  // ---------- modifica da link personale ----------
  function loadEdit(token) {
    return fetch(API + "?azione=leggi&t=" + encodeURIComponent(token)).then(function (r) { return r.json(); }).then(function (res) {
      if (!res.ok) return;
      EDIT = { token: token, codice: res.codice, versato: res.versato || 0, ricevute: res.ricevute || [], modificata: res.modificata || "" }; CREATED = res.creata;
      var d = res.dati; LANG = d.lingua || LANG;
      if (d.invitato) { EDIT.invitato = d.invitato; S.offerta = !!d.offerta; }
      S.ref = { cognome: d.referente.cognome, nome: d.referente.nome, email: d.referente.email, telefono: d.referente.telefono,
        club: { tipo: d.referente.nazione === "ITA" ? "ITA" : "EST", codice: d.referente.cod_societa, nome: d.referente.societa, nazione: d.referente.nazione } };
      S.decl = d.dichiarazioni || {};
      S.entries = d.gare.map(function (g) {
        return { id: "e" + (++uid), gid: g.gid || nuovoGid(), aggiunta: g.aggiunta || res.creata, type: g.tipo, nome: g.nome || "", categoria: g.tipo === "8" ? g.categoria : "", barca: g.barca || "", univ: !!g.universitari,
          athletes: g.atleti.map(function (a) {
            var same = a.societa === S.ref.club.nome;
            return { cognome: a.cognome, nome: a.nome, sesso: a.sesso, nascita: a.nascita || "", solo_anno: !a.nascita, anno: a.nascita ? "" : String(a.anno || ""),
              tessera: a.tessera || "", stessa_soc: same, club: { tipo: a.nazione === "ITA" ? "ITA" : "EST", codice: a.cod_societa, nome: a.societa, nazione: a.nazione },
              senior: !!a.senior, noleggio: !!a.noleggio, nol_peso: a.nol_peso || "", nol_altezza: a.nol_altezza || "", nol_esperienza: a.nol_esperienza || "",
              nol_scarpe: a.nol_scarpe || "", nol_misura: a.nol_misura || "", nol_pref: a.nol_pref || "" };
          }) };
      });
    });
  }

  // ---------- avvio ----------
  function tok0(q) { return !!q.get("t"); }
  function start() {
    var saved = null; try { saved = localStorage.getItem("olc_lang"); } catch (e) {}
    var nav = (navigator.language || "it").slice(0, 2).toLowerCase();
    LANG = saved || (I18N[nav] ? nav : "en");
    var q = new URLSearchParams(location.search); if (q.get("lang") && I18N[q.get("lang")]) LANG = q.get("lang");
    if (q.get("org") === "1") { var k = null; try { k = localStorage.getItem("olc_org"); } catch (e) {} if (k) ORG = { key: k, mail: false, nome: "organizzatore" }; }
    if (q.get("invito") === "1") {
      // la password è quella già salvata in questo browser dal portale degli organizzatori o dalla pagina di Stefano
      var ki = null, nm = "";
      try {
        ki = localStorage.getItem("olc_org");
        if (ki) nm = JSON.parse(localStorage.getItem("olc_nol_nome_org") || "null") || "Patrizio";
        else { ki = JSON.parse(localStorage.getItem("olc_nol") || "null"); nm = JSON.parse(localStorage.getItem("olc_nol_nome") || "null") || "Stefano"; }
      } catch (e) {}
      if (!q.get("lang")) LANG = "it";
      if (!ki) { setTimeout(function () { var m = document.querySelector("main"); m.innerHTML = ""; m.appendChild(el("section", { class: "card" }, [el("h2", { text: "Iscrizione degli invitati" }), el("p", { text: "Apri questa pagina dal portale degli organizzatori o dalla pagina di Stefano, dopo essere entrato con la password." })])); }, 0); return; }
      ORG = { key: ki, mail: false, invito: !tok0(q), nome: nm };
    }
    // La configurazione (date, quote, elenchi di società e nazioni) si salva su questo dispositivo: alla visita successiva
    // la pagina si apre subito con quella e intanto chiede quella aggiornata; se è cambiata, ridisegna (i dati scritti restano).
    var CK = "olc_cfg", tok = q.get("t"), salvata = null;
    try { var x = JSON.parse(localStorage.getItem(CK) || "null"); if (x && API && x.api === API && Date.now() - x.t < 7 * 864e5 && x.d && x.d.quote) salvata = x.d; } catch (e) {}
    var freshP = API ? fetch(API + "?azione=config").then(function (r) { return r.json(); }).then(function (c) {
      if (!c || !c.quote) throw new Error("config");
      try { localStorage.setItem(CK, JSON.stringify({ t: Date.now(), api: API, d: c })); } catch (e) {}
      return c;
    }) : Promise.resolve(window.CONFIG_DEMO);
    var editP = (tok && API) ? loadEdit(tok) : Promise.resolve(null);   // in parallelo con la configurazione
    Promise.all([salvata ? Promise.resolve(salvata) : freshP, editP]).then(function (x) {
      CFG = x[0];
    }).then(function () {
      var closed = new Date() > new Date(CFG.chiusura);
      BASE = statoBozza();
      if (!ORG && !closed) BOZZA = leggiBozza(EDIT ? EDIT.modificata : "");
      renderAll();
      var nuova = function () { if (salvata) freshP.then(function (c) { if (JSON.stringify(c) !== JSON.stringify(CFG)) aggiornaConfig(c); }).catch(function () {}); };
      if (closed && !(ORG && (EDIT || ORG.invito))) { document.querySelector("main").innerHTML = ""; document.querySelector("main").appendChild(el("section", { class: "card" }, [el("h2", { text: T("closed") })])); nuova(); return; }
      $("#receipt").addEventListener("change", onReceipt);
      $("#submit").addEventListener("click", submit);
      window.addEventListener("pagehide", function () { if (BOZZA_T) { clearTimeout(BOZZA_T); scriviBozza(); } });
      nuova();
    }).catch(function () { document.body.appendChild(el("p", { class: "msg big", text: T("err_net") })); });
  }
  /** Arrivata una configurazione diversa da quella salvata: ridisegna la pagina rimettendo il cursore dov'era.
      Se cambia l'apertura/chiusura delle iscrizioni ricarica la pagina (la configurazione nuova è già salvata). */
  function aggiornaConfig(c) {
    var ora = new Date(), primaChiusa = ora > new Date(CFG.chiusura), dopoChiusa = ora > new Date(c.chiusura);
    if (primaChiusa !== dopoChiusa || !$("#submit")) { location.reload(); return; }
    var sel = "main input, main select, main textarea", a = document.activeElement, i = Array.prototype.indexOf.call(document.querySelectorAll(sel), a), pos = null;
    try { if (a && a.selectionStart != null) pos = [a.selectionStart, a.selectionEnd]; } catch (e) {}
    CFG = c;
    renderAll();
    if (i >= 0) { var b = document.querySelectorAll(sel)[i]; if (b) { b.focus(); try { if (pos) b.setSelectionRange(pos[0], pos[1]); } catch (e) {} } }
  }
  document.addEventListener("DOMContentLoaded", start);
})();
