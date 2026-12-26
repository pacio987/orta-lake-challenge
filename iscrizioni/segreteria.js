// Segreteria dei volontari: accredito, pacchi gara, cauzioni dei pettorali, incassi al campo, premiazione, magazzino.
// Ogni azione ha un id e va in una coda salvata sul dispositivo: se la linea cade resta lì e parte appena torna.
(function () {
  "use strict";
  var API = window.OLC_API;
  var GARE = { "8": "Otto 6000 m", "1x": "Singoli 6000 m", "1000": "Giovanili 1000 m", "pr3": "PR3ii 1000 m" };
  var ORDINE_GARE = ["8", "1x", "1000", "pr3"];
  var CAT = { S2: "Senior", JN: "Under 19", GR: "Under 17", UN: "Universitari", VT: "Master", CD: "Cadetti", AC: "Allievi C", B2: "Allievi B2", B1: "Allievi B1", PR3: "PR3ii" };
  var ORD_CAT = ["S2", "JN", "GR", "UN", "VT", "MA", "MB", "MC", "MD", "ME", "MF", "MG", "MH", "MI", "ML", "MM", "CD", "AC", "B2", "B1", "PR3"];
  var SX = { M: "maschile", F: "femminile", O: "MIX" };
  var PER = { "8": 9, "pr3": 5, "1x": 1, "1000": 1 };
  var K_PW = "olc_seg", K_NOME = "olc_seg_nome", K_DATI = "olc_seg_dati", K_CODA = "olc_seg_coda";
  // INCORPORA: una sola scheda dentro la pagina del Presidente. ESTERNA: entrati con la password del portale o di Stefano
  // già salvata in questo browser (nessuna password da scrivere; uscendo dal portale si esce anche da qui)
  var INCORPORA = new URLSearchParams(location.search).get("incorpora") || "", ESTERNA = false, K_NO_EST = "olc_seg_no_esterna";
  function chiaveEsterna() {
    try {
      var o = localStorage.getItem("olc_org"); if (o) return { k: o, nome: JSON.parse(localStorage.getItem("olc_nol_nome_org") || "null") || "Patrizio" };
      var n = JSON.parse(localStorage.getItem("olc_nol") || "null"); if (n) return { k: n, nome: JSON.parse(localStorage.getItem("olc_nol_nome") || "null") || "Stefano" };
    } catch (e) {}
    return null;
  }
  var KEY = null, NOME = "", D = null, CODA = [], VISTA = null, GIORNO = null, CERCA = "", GARA_P = "8", inVolo = false, ULTIMO_OK = null, LINEA = true, ERRORI = [];

  // ---------- utilità ----------
  function $(s) { return document.querySelector(s); }
  function el(tag, at, figli) {
    var e = document.createElement(tag);
    if ((tag === "input" || tag === "select") && !(at && at.type === "search")) e.addEventListener("input", function () { e.dataset.toccato = "1"; });
    Object.keys(at || {}).forEach(function (k) {
      var v = at[k];
      if (k === "text") e.textContent = v;
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else if (k === "class") e.className = v;
      else if (v === true) e.setAttribute(k, "");
      else if (v !== false && v != null) e.setAttribute(k, v);
    });
    (figli || []).forEach(function (f) { if (f != null && f !== false) e.appendChild(typeof f === "string" || typeof f === "number" ? document.createTextNode(String(f)) : f); });
    return e;
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function euro(n) { return (Math.round(Number(n || 0) * 100) / 100).toLocaleString("it-IT") + " €"; }
  function ora(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }); }
  function catLabel(c) { return /^M[A-M]$/.test(c) ? "Master " + c.charAt(1) : (CAT[c] || c || ""); }
  function uid() { return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8); }
  function leggi(k, d) { try { var x = JSON.parse(localStorage.getItem(k) || "null"); return x == null ? d : x; } catch (e) { return d; } }
  function scrivi(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function post(corpo) { return fetch(API, { method: "POST", body: JSON.stringify(corpo) }).then(function (r) { return r.json(); }); }

  // ---------- dati derivati ----------
  function iscr() { var m = {}; (D.iscrizioni || []).forEach(function (i) { m[i.codice] = i; }); return m; }
  function residuo(i) { return Math.max(0, Math.round(((i.quota || 0) - (i.versato || 0)) * 100) / 100); }
  function barche() {
    var m = {}, l = [];
    (D.atleti || []).forEach(function (a) {
      var b = m[a.barca_id];
      if (!b) { b = m[a.barca_id] = { id: a.barca_id, codice: a.codice, gara: a.gara, equipaggio: a.equipaggio, categoria: a.categoria, pettorale: a.pettorale,
        sesso: a.gara === "8" ? a.sesso_equipaggio : a.gara === "pr3" ? "" : a.sesso, atleti: [] }; l.push(b); }
      b.atleti.push(a);
    });
    return l;
  }
  function giornoDi(g) { return g === "8" ? "sabato" : "domenica"; }
  /** I pacchi: uno per giorno e per società (quella dell'iscrizione). Il gadget Di-Bi è uno per atleta, nel primo giorno in cui gareggia. */
  function pacchi() {
    var I = iscr(), m = {}, l = [], visti = {};
    var bb = barche().sort(function (a, b) { return (a.gara === "8" ? 0 : 1) - (b.gara === "8" ? 0 : 1) || (a.pettorale || 9999) - (b.pettorale || 9999); });
    bb.forEach(function (b) {
      var i = I[b.codice] || { societa: "?", nazione: "" }, soc = i.societa + (i.nazione ? " (" + i.nazione + ")" : ""), g = giornoDi(b.gara), k = g + "|" + soc;
      var p = m[k];
      if (!p) { p = m[k] = { chiave: k, giorno: g, societa: i.societa, nazione: i.nazione, etichetta: soc, barche: [], codici: {}, gadget: 0, persone: [] }; l.push(p); }
      p.barche.push(b); p.codici[b.codice] = 1;
      b.atleti.forEach(function (a) {
        var c = (a.cognome + "|" + a.nome + "|" + a.anno).toLowerCase();
        if (!visti[c]) { visti[c] = 1; p.gadget++; p.persone.push(a); }
      });
    });
    l.forEach(function (p) { p.dovuto = p.barche.length * (D.impostazioni.cauzione || 10); p.iscrizioni = Object.keys(p.codici).map(function (c) { return I[c]; }).filter(Boolean); });
    return l.sort(function (a, b) { return a.giorno.localeCompare(b.giorno) * -1 || a.etichetta.localeCompare(b.etichetta, "it"); });
  }
  function nomeBarca(b) {
    if (b.gara === "8" || b.gara === "pr3") return (b.equipaggio ? "«" + b.equipaggio + "» " : "") + GARE[b.gara] + ", " + catLabel(b.categoria) + (SX[b.sesso] ? " " + SX[b.sesso] : "");
    var a = b.atleti[0] || {};
    return a.cognome + " " + a.nome + " – " + GARE[b.gara] + ", " + catLabel(b.categoria) + (SX[b.sesso] ? " " + SX[b.sesso] : "");
  }
  function pettLista(p) { return p.barche.map(function (b) { return b.pettorale === "" || b.pettorale == null ? "?" : b.pettorale; }).join(", "); }

  // ---------- premi ----------
  function gareDi(r) { var g = String(r.gara || "tutte").toLowerCase(); return g === "tutte" || !g ? ORDINE_GARE.slice() : g.split(/[,\s]+/).filter(function (x) { return GARE[x]; }); }
  function posizioni(r) { var o = {}; String(r.posizioni || "1-3").split(/[,\s]+/).forEach(function (t) { var m = t.match(/^(\d+)(?:-(\d+))?$/); if (m) for (var i = +m[1]; i <= +(m[2] || m[1]); i++) o[i] = 1; }); return o; }
  function categoriaOk(r, c) {
    var f = String(r.categorie || "").trim(); if (!f) return true;
    return f.split(/[,\s]+/).some(function (t) { return t.toLowerCase() === "master" ? (/^M[A-M]$/.test(c) || c === "VT") : t.toUpperCase() === c; });
  }
  /** Blocchi della premiazione (una gara): per ogni gruppo i premiati in ordine, con i premi di tutte le righe della scheda Premi. */
  function blocchi(g, lista, stima) {
    var B = {}, ordine = [];
    (D.premi || []).forEach(function (r) {
      if (gareDi(r).indexOf(g) < 0) return;
      var pos = posizioni(r), tipo = r.classifica === "generale" || r.classifica === "assoluta" ? r.classifica : "categoria";
      var sel = lista.filter(function (x) { return categoriaOk(r, x.categoria) && (!r.sesso || x.sesso === r.sesso); });
      var gruppi = {};
      sel.forEach(function (x) {
        var k = tipo === "generale" ? "" : tipo === "assoluta" ? x.sesso : x.categoria + "|" + x.sesso;
        (gruppi[k] = gruppi[k] || []).push(x);
      });
      Object.keys(gruppi).forEach(function (k) {
        var mx = Math.max.apply(null, gruppi[k].map(function (x) { return (x.atleti || []).length; }).concat([0])) || PER[g];
        var bk = tipo + "|" + k + "|" + (tipo !== "categoria" ? String(r.categorie || "") + "|" + (r.sesso || "") : "");
        var b = B[bk];
        if (!b) {
          var x0 = gruppi[k][0], filtro = String(r.categorie || "").trim();
          var tit = tipo === "categoria" ? catLabel(x0.categoria) + (SX[x0.sesso] ? " " + SX[x0.sesso] : "") :
            (tipo === "generale" ? "Classifica generale" : "Assoluta " + (SX[x0.sesso] || "")) + (filtro ? " – " + filtro.split(/[,\s]+/).map(function (t) { return /^master$/i.test(t) || t === "VT" ? "Master" : catLabel(t.toUpperCase()); }).join(", ") : "");
          b = B[bk] = { chiave: bk, tipo: tipo, titolo: tit, n: 0, ord: tipo === "generale" ? -2 : tipo === "assoluta" ? -1 : ORD_CAT.indexOf(x0.categoria) * 3 + "MFO".indexOf(x0.sesso || "M"), righe: {} };
          ordine.push(b);
        }
        b.n = Math.max(b.n, gruppi[k].length);
        gruppi[k].forEach(function (x, i) {
          var n = i + 1; if (!pos[n]) return;
          var q = r.per === "barca" ? 1 : (stima ? mx : (x.atleti || []).length || 1);
          var w = b.righe[n] = b.righe[n] || { pos: n, x: x, premi: [] };
          w.premi.push({ premio: r.premio, q: q });
        });
      });
    });
    return ordine.sort(function (a, b) { return a.ord - b.ord; }).map(function (b) {
      b.righe = Object.keys(b.righe).map(Number).sort(function (a, c) { return a - c; }).map(function (n) { return b.righe[n]; });
      return b;
    }).filter(function (b) { return b.righe.length; });
  }
  function chiavePremiato(g, b, w) { return g + "|" + b.chiave + "|" + w.pos + "|" + w.x.p; }
  function chiavePreparato(g, b, w) { return "prep|" + g + "|" + b.chiave + "|" + w.pos; }   // vale prima e dopo le classifiche
  function listaIscritti(g) { return barche().filter(function (b) { return b.gara === g; }).map(function (b) { return { p: b.pettorale, categoria: b.categoria, sesso: b.sesso, atleti: b.atleti }; }); }
  /** Quanti premi servono: dai risultati se ci sono, altrimenti una stima dagli iscritti (otto 9, PR3ii 5). */
  function fabbisogno() {
    var tot = {}, cons = {}, bb = barche();
    ORDINE_GARE.forEach(function (g) {
      var ris = (D.risultati || {})[g] || [], stima = !ris.length;
      var lista = stima ? listaIscritti(g) : ris;
      blocchi(g, lista, stima).forEach(function (b) {
        b.righe.forEach(function (w) {
          var fatto = !stima && D.premiati[chiavePremiato(g, b, w)] && D.premiati[chiavePremiato(g, b, w)].premiato;
          w.premi.forEach(function (p) { tot[p.premio] = (tot[p.premio] || 0) + p.q; if (fatto) cons[p.premio] = (cons[p.premio] || 0) + p.q; });
        });
      });
    });
    return { tot: tot, cons: cons };
  }

  // ---------- coda delle azioni ----------
  function applica(a) {
    var adesso = new Date().toISOString();
    if (a.tipo === "pronto" || a.tipo === "consegnato" || a.tipo === "nota_pacco") {
      var p = D.pacchi[a.chiave] = D.pacchi[a.chiave] || { chiave: a.chiave };
      if (a.tipo === "nota_pacco") p.note = a.valore; else { p[a.tipo] = !!a.valore; p[a.tipo + "_da"] = a.valore ? NOME : ""; p[a.tipo + "_quando"] = a.valore ? adesso : ""; }
    } else if (a.tipo === "cauzione") {
      var c = D.cauzioni[a.chiave] = D.cauzioni[a.chiave] || { chiave: a.chiave };
      c.giorno = a.giorno; c.societa = a.societa; c.dovuto = a.dovuto; c.pettorali = a.pettorali;
      c.lasciati = a.annulla ? "" : a.lasciati; c.incassata_da = a.annulla ? "" : NOME; c.incassata_quando = a.annulla ? "" : adesso;
    } else if (a.tipo === "restituita") {
      var k = D.cauzioni[a.chiave] = D.cauzioni[a.chiave] || { chiave: a.chiave };
      k.restituita = !!a.valore; k.restituita_da = a.valore ? NOME : ""; k.restituita_quando = a.valore ? adesso : "";
    } else if (a.tipo === "premiato") {
      D.premiati[a.chiave] = { chiave: a.chiave, premiato: !!a.valore, da: a.valore ? NOME : "", quando: a.valore ? adesso : "" };
    } else if (a.tipo === "disponibili") {
      (D.premi || []).forEach(function (r) { if (r.premio === a.premio) r.disponibili = a.valore === "" ? "" : Number(a.valore); });
    } else if (a.tipo === "incasso") {
      (D.iscrizioni || []).forEach(function (i) { if (i.codice === a.codice) i.versato = Math.round(((i.versato || 0) + Number(a.importo)) * 100) / 100; });
    }
  }
  function azione(a) {
    a.id = uid(); a.nome = NOME; CODA.push(a); scrivi(K_CODA, CODA);
    applica(a); salvaDati(); disegna(); invia();
  }
  function salvaDati() { scrivi(K_DATI, { t: Date.now(), api: API, d: D }); }
  function invia(soloDati) {
    if (inVolo || !KEY) return Promise.resolve();
    var lotto = CODA.slice(0, 100);
    if (!lotto.length && !soloDati) return Promise.resolve();
    inVolo = true;
    var corpo = lotto.length ? { azione: "segreteria", op: "azioni", chiave: KEY, nome: NOME, azioni: lotto } : { azione: "segreteria", op: "dati", chiave: KEY };
    return post(corpo).then(function (r) {
      if (!r.ok) throw new Error(r.errore || "Errore");
      var via = {}; (r.fatte || []).forEach(function (id) { via[id] = 1; });
      (r.errori || []).forEach(function (e) { via[e.id] = 1; var a = lotto.filter(function (x) { return x.id === e.id; })[0]; ERRORI.push((a ? descrivi(a) + ": " : "") + e.errore); });
      CODA = CODA.filter(function (a) { return !via[a.id]; }); scrivi(K_CODA, CODA);
      delete r.fatte; delete r.errori; D = r;
      CODA.forEach(applica); salvaDati();
      LINEA = true; ULTIMO_OK = new Date();
    }).catch(function (e) {
      if (/Password non valida/.test(String(e.message))) { esci(true); alert("La password della Segreteria è cambiata: rientra con quella nuova."); return; }
      LINEA = false;
    }).then(function () { inVolo = false; disegna(); if (CODA.length && LINEA) setTimeout(invia, 300); });
  }
  function descrivi(a) {
    return ({ pronto: "Pacco pronto", consegnato: "Consegna", cauzione: "Cauzione", restituita: "Restituzione cauzione", incasso: "Incasso", premiato: "Premiazione", disponibili: "Magazzino", nota_pacco: "Nota" })[a.tipo] || a.tipo;
  }
  function statoLinea() {
    var l = $("#linea"); l.hidden = false;
    if (!LINEA || CODA.length) {
      l.className = "no";
      l.textContent = (LINEA ? "Invio in corso" : "Senza linea") + (CODA.length ? ": " + CODA.length + " " + (CODA.length === 1 ? "operazione salvata" : "operazioni salvate") + " su questo telefono, partono appena torna la connessione" : ": i dati mostrati sono gli ultimi ricevuti");
    } else { l.className = "ok"; l.textContent = "In linea · aggiornato alle " + (ULTIMO_OK ? ULTIMO_OK.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : "–"); }
  }

  // ---------- viste ----------
  function mostra(v) {
    VISTA = v;
    document.querySelectorAll("#tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.t === v); });
    document.querySelectorAll("main > section[id^='v-']").forEach(function (s) { s.hidden = s.id !== "v-" + v; });
    disegna();
  }
  function disegna() {
    if (!D) return;
    statoLinea();
    $("#sub").textContent = (D.impostazioni.titolo || "Orta Lake Challenge");
    var box = $("#v-" + VISTA); if (!box) return;
    var att = document.activeElement, idAtt = att && att.id, pos = null, valori = {};
    try { if (att && att.selectionStart != null) pos = att.selectionStart; } catch (e) {}
    box.querySelectorAll("input[id], select[id]").forEach(function (x) { if (x.dataset.toccato) valori[x.id] = x.value; });   // quello che si sta scrivendo resta
    box.innerHTML = "";
    if (ERRORI.length) box.appendChild(el("div", { class: "msg err" }, ["Non registrato: " + ERRORI.join(" · ") + " ", el("button", { class: "sec", text: "ok", onclick: function () { ERRORI = []; disegna(); } })]));
    ({ accredito: vAccredito, pacchi: vPacchi, cauzioni: vCauzioni, premiazione: vPremiazione, magazzino: vMagazzino })[VISTA](box);
    Object.keys(valori).forEach(function (id) { var x = document.getElementById(id); if (x) { x.value = valori[id]; x.dataset.toccato = "1"; } });
    if (idAtt) { var n = document.getElementById(idAtt); if (n) { n.focus(); try { if (pos != null) n.setSelectionRange(pos, pos); } catch (e) {} } }
  }
  function sceltaGiorno(box) {
    var c = el("div", { class: "chips" });
    ["sabato", "domenica"].forEach(function (g) { c.appendChild(el("button", { class: "chip" + (GIORNO === g ? " on" : ""), text: g === "sabato" ? "Sabato · Otto" : "Domenica · singoli, giovanili, PR3ii", onclick: function () { GIORNO = g; disegna(); } })); });
    box.appendChild(c);
  }
  function filtra(p) {
    var q = CERCA.trim().toLowerCase(); if (!q) return true;
    var t = [p.etichetta, pettLista(p)].concat(p.iscrizioni.map(function (i) { return i.codice + " " + i.ref; })).concat(p.barche.map(function (b) { return (b.equipaggio || "") + " " + b.atleti.map(function (a) { return a.cognome + " " + a.nome; }).join(" "); })).join(" ").toLowerCase();
    return q.split(/\s+/).every(function (w) { return /^\d+$/.test(w) ? (" " + pettLista(p).replace(/,/g, " ") + " ").indexOf(" " + w + " ") >= 0 || t.indexOf(w) >= 0 : t.indexOf(w) >= 0; });
  }

  function vAccredito(box) {
    sceltaGiorno(box);
    var s = el("input", { type: "search", id: "cerca", placeholder: "Società, referente, atleta o numero di pettorale", value: CERCA, oninput: function () { CERCA = this.value; disegna(); } });
    box.appendChild(el("div", { class: "card" }, [s]));
    var lista = pacchi().filter(function (p) { return p.giorno === GIORNO; }), vis = lista.filter(filtra);
    var cons = lista.filter(function (p) { return (D.pacchi[p.chiave] || {}).consegnato; }).length;
    box.appendChild(el("p", { class: "lab", text: "Consegnati " + cons + " pacchi su " + lista.length + (CERCA ? " · trovati " + vis.length : "") }));
    if (!CERCA && vis.length > 12) { box.appendChild(el("p", { class: "lab", text: "Scrivi nella ricerca per trovare la società." })); vis = vis.filter(function (p) { return !(D.pacchi[p.chiave] || {}).consegnato; }).slice(0, 12); }
    vis.forEach(function (p) { box.appendChild(schedaAccredito(p)); });
  }
  function schedaAccredito(p) {
    var st = D.pacchi[p.chiave] || {}, ca = D.cauzioni[p.chiave] || {}, cauzOk = ca.lasciati !== "" && ca.lasciati != null;
    var c = el("div", { class: "card pacco" }, [el("h2", {}, [p.etichetta, st.consegnato ? el("span", { class: "badge ok", text: "consegnato" + (st.consegnato_da ? " da " + st.consegnato_da + " " + ora(st.consegnato_quando) : "") }) : st.pronto ? el("span", { class: "badge", text: "pacco pronto" }) : el("span", { class: "badge att", text: "pacco da preparare" })])]);
    c.appendChild(el("div", { class: "box" }, [el("b", { text: "Nel pacco: " }), "pettorali " + pettLista(p) + " (" + p.barche.length + ") · gadget Di-Bi " + p.gadget,
      el("details", {}, [el("summary", { text: "barche e atleti" }), el("ul", { class: "atl" }, p.barche.map(function (b) { return el("li", {}, [el("span", { class: "pett", text: (b.pettorale === "" ? "?" : b.pettorale) + " " }), nomeBarca(b)]); }))])]));
    if (p.barche.some(function (b) { return b.pettorale === "" || b.pettorale == null; })) c.appendChild(el("div", { class: "box att", text: "Attenzione: qualche barca non ha ancora il pettorale. Chiedi all'organizzatore." }));
    // singoli a noleggio: chi ha la barca dell'organizzazione e quale
    p.barche.forEach(function (b) {
      var a = b.atleti[0] || {};
      if (b.gara !== "1x" || !a.nol) return;
      var ok = a.nol !== "in attesa" && a.nol !== "non disponibile";
      c.appendChild(el("div", { class: "box" + (ok ? "" : " att") }, [el("b", { text: "Singolo a noleggio: " }), a.cognome + " " + a.nome + " → ",
        ok ? el("b", { text: a.nol }) : a.nol === "non disponibile" ? "nessuna barca (non disponibile)" : "barca non ancora assegnata: chiedi a Stefano"]));
    });
    // pagamenti
    p.iscrizioni.forEach(function (i) {
      var r = residuo(i), riga = el("div", { class: "box" + (r > 0 ? " att" : "") }, [el("b", { text: i.codice }), " · " + i.ref + " · ", r > 0 ? el("span", { class: "badge no", text: "mancano " + euro(r) }) : el("span", { class: "badge ok", text: "quota pagata" })]);
      if (r > 0) {
        var imp = el("input", { type: "number", min: "0", step: "0.5", value: String(r), style: "width:110px", id: "imp-" + i.codice });
        var modo = el("select", { id: "modo-" + i.codice }, [el("option", { value: "contanti", text: "contanti" }), el("option", { value: "bonifico", text: "bonifico istantaneo" })]);
        riga.appendChild(el("div", { class: "riga", style: "margin-top:6px" }, ["€", imp, modo, el("button", { text: "Registra incasso", onclick: function () {
          var v = Math.round(Number(imp.value) * 100) / 100;
          if (!(v > 0)) { alert("Scrivi l'importo ricevuto."); return; }
          if (modo.value === "bonifico" && !confirm("Hai visto il bonifico istantaneo arrivato (o la ricevuta del bonifico istantaneo)?")) return;
          if (confirm("Registrare " + euro(v) + " in " + (modo.value === "bonifico" ? "bonifico istantaneo" : "contanti") + " per " + i.codice + " (" + i.ref + ")?")) azione({ tipo: "incasso", codice: i.codice, importo: v, modo: modo.value });
        } })]));
      }
      c.appendChild(riga);
    });
    // cauzione
    var cz = el("div", { class: "box" + (cauzOk ? "" : " att") }, [el("b", { text: "Cauzione pettorali: " }), euro(p.dovuto) + " (" + p.barche.length + " × " + euro(D.impostazioni.cauzione) + "), solo contanti"]);
    if (cauzOk) {
      cz.appendChild(el("div", {}, ["Lasciati " + euro(ca.lasciati) + " in busta" + (ca.incassata_da ? " · " + ca.incassata_da + " " + ora(ca.incassata_quando) : "") + (ca.restituita ? " · busta restituita" : ""), " ",
        el("button", { class: "sec", text: "correggi", onclick: function () { if (confirm("Annullare la cauzione registrata?")) azione({ tipo: "cauzione", chiave: p.chiave, giorno: p.giorno, societa: p.etichetta, pettorali: pettLista(p), dovuto: p.dovuto, annulla: true }); } })]));
    } else {
      var las = el("input", { type: "number", min: "0", step: "5", value: String(p.dovuto), style: "width:110px", id: "caz-" + p.chiave.replace(/[^\w]/g, "_") });
      cz.appendChild(el("div", { class: "riga", style: "margin-top:6px" }, ["lasciati €", las, el("button", { text: "Cauzione in busta", onclick: function () {
        var v = Number(las.value) || 0;
        if (v < p.dovuto && !confirm("Sono meno di " + euro(p.dovuto) + ". Registrare lo stesso?")) return;
        azione({ tipo: "cauzione", chiave: p.chiave, giorno: p.giorno, societa: p.etichetta, pettorali: pettLista(p), dovuto: p.dovuto, lasciati: v });
      } })]));
      cz.appendChild(el("div", { class: "lab", text: "Sulla busta scrivi: " + p.etichetta + " – " + p.giorno + " – " + euro(p.dovuto) + ". Se lasciano una banconota più grande va bene: scrivi la cifra lasciata." }));
    }
    c.appendChild(cz);
    // consegna
    var az = el("div", { class: "riga" });
    if (st.consegnato) az.appendChild(el("button", { class: "rosso", text: "Annulla consegna", onclick: function () { if (confirm("Il pacco non è stato consegnato?")) azione({ tipo: "consegnato", chiave: p.chiave, giorno: p.giorno, societa: p.etichetta, valore: false }); } }));
    else az.appendChild(el("button", { text: "Pacco consegnato", onclick: function () {
      var manca = [];
      if (!cauzOk) manca.push("la cauzione non è registrata");
      var nonPag = p.iscrizioni.filter(function (i) { return residuo(i) > 0; });
      if (nonPag.length) manca.push("la quota non è saldata (" + nonPag.map(function (i) { return i.codice + ": mancano " + euro(residuo(i)); }).join(", ") + ")");
      if (manca.length && !confirm("Attenzione: " + manca.join(" e ") + ".\nConsegnare lo stesso?")) return;
      azione({ tipo: "consegnato", chiave: p.chiave, giorno: p.giorno, societa: p.etichetta, valore: true });
    } }));
    c.appendChild(az);
    return c;
  }

  function vPacchi(box) {
    sceltaGiorno(box);
    var lista = pacchi().filter(function (p) { return p.giorno === GIORNO; });
    var pronti = lista.filter(function (p) { return (D.pacchi[p.chiave] || {}).pronto; }).length, gad = 0, pett = 0;
    lista.forEach(function (p) { gad += p.gadget; pett += p.barche.length; });
    box.appendChild(el("div", { class: "grid" }, [
      el("div", { class: "card" }, [el("div", { class: "lab", text: "Pacchi pronti" }), el("div", { class: "num", text: pronti + " / " + lista.length })]),
      el("div", { class: "card" }, [el("div", { class: "lab", text: "Pettorali e numeri barca" }), el("div", { class: "num", text: pett })]),
      el("div", { class: "card" }, [el("div", { class: "lab", text: "Gadget Di-Bi" }), el("div", { class: "num", text: gad })])]));
    box.appendChild(el("div", { class: "card" }, [el("div", { class: "lab", text: "In ogni pacco: " + D.impostazioni.pacco + "." }), el("div", { class: "riga", style: "margin-top:8px" }, [
      el("button", { class: "sec", text: "Stampa le etichette dei pacchi", onclick: function () { stampaPacchi(lista); } })])]));
    lista.forEach(function (p) {
      var st = D.pacchi[p.chiave] || {};
      box.appendChild(el("div", { class: "card pacco" }, [el("h2", {}, [p.etichetta, st.pronto ? el("span", { class: "badge ok", text: "pronto" + (st.pronto_da ? " (" + st.pronto_da + ")" : "") }) : null, st.consegnato ? el("span", { class: "badge ok", text: "consegnato" }) : null]),
        el("div", {}, ["Pettorali " + pettLista(p) + " · gadget " + p.gadget]),
        el("details", {}, [el("summary", { text: "barche e atleti" }), el("ul", { class: "atl" }, p.barche.map(function (b) { return el("li", {}, [el("span", { class: "pett", text: (b.pettorale === "" ? "?" : b.pettorale) + " " }), nomeBarca(b)]); }))]),
        el("div", { class: "riga", style: "margin-top:8px" }, [st.pronto ? el("button", { class: "fatto", text: "✓ Pronto (togli)", onclick: function () { azione({ tipo: "pronto", chiave: p.chiave, giorno: p.giorno, societa: p.etichetta, valore: false }); } })
          : el("button", { text: "Pacco pronto", onclick: function () { azione({ tipo: "pronto", chiave: p.chiave, giorno: p.giorno, societa: p.etichetta, valore: true }); } })])]));
    });
  }
  function stampaPacchi(lista) {
    var w = window.open("", "_blank"); if (!w) { alert("Il browser ha bloccato la finestra: consenti i popup."); return; }
    var h = "<!DOCTYPE html><html lang='it'><head><meta charset='utf-8'><title>Pacchi gara</title><style>body{font:11pt Arial,sans-serif;margin:10mm}.e{border:1px solid #333;border-radius:6px;padding:8px 10px;margin:0 0 8px;break-inside:avoid}h2{margin:0 0 4px;font-size:14pt}ul{margin:4px 0 0;padding-left:18px;font-size:9.5pt}button{margin-bottom:10px}@media print{button{display:none}}</style></head><body><button onclick='print()'>Stampa / salva PDF</button>";
    lista.forEach(function (p) {
      h += "<div class='e'><h2>" + esc(p.etichetta) + " – " + esc(p.giorno) + "</h2><div>Pettorali: <b>" + esc(pettLista(p)) + "</b> · gadget Di-Bi: <b>" + p.gadget + "</b> · cauzione: " + esc(euro(p.dovuto)) + "</div><ul>" +
        p.barche.map(function (b) { return "<li>" + esc((b.pettorale === "" ? "?" : b.pettorale) + " " + nomeBarca(b)) + (b.atleti.length > 1 ? ": " + esc(b.atleti.map(function (a) { return a.cognome + " " + a.nome; }).join(", ")) : "") + "</li>"; }).join("") + "</ul></div>";
    });
    w.document.write(h + "</body></html>"); w.document.close();
  }

  function vCauzioni(box) {
    sceltaGiorno(box);
    var lista = pacchi().filter(function (p) { return p.giorno === GIORNO; });
    var inc = 0, ret = 0, aperte = [], senza = [];
    lista.forEach(function (p) {
      var c = D.cauzioni[p.chiave] || {}, ok = c.lasciati !== "" && c.lasciati != null;
      if (ok) { inc += Number(c.lasciati) || 0; if (c.restituita) ret += Number(c.lasciati) || 0; else aperte.push(p); }
      else if ((D.pacchi[p.chiave] || {}).consegnato) senza.push(p);
    });
    box.appendChild(el("div", { class: "grid" }, [
      el("div", { class: "card" }, [el("div", { class: "lab", text: "In busta" }), el("div", { class: "num", text: euro(inc) })]),
      el("div", { class: "card" }, [el("div", { class: "lab", text: "Buste restituite" }), el("div", { class: "num", text: euro(ret) })]),
      el("div", { class: "card" }, [el("div", { class: "lab", text: "Buste da restituire" }), el("div", { class: "num", text: aperte.length })])]));
    box.appendChild(el("p", { class: "lab", text: "La cauzione si incassa nell'Accredito, alla consegna del pacco. Qui si restituiscono le buste." }));
    if (senza.length) box.appendChild(el("div", { class: "card" }, [el("h2", { text: "Pacchi consegnati senza cauzione" }), el("ul", {}, senza.map(function (p) { return el("li", { text: p.etichetta + " (pettorali " + pettLista(p) + ")" }); }))]));
    box.appendChild(el("p", { class: "lab", text: "Quando una società riporta tutti i pettorali e i numeri delle barche, restituisci la sua busta intera e premi «Busta restituita»." }));
    var s = el("input", { type: "search", id: "cerca-c", placeholder: "Cerca società o pettorale", value: CERCA, oninput: function () { CERCA = this.value; disegna(); } });
    box.appendChild(el("div", { class: "card" }, [s]));
    aperte.concat(lista.filter(function (p) { var c = D.cauzioni[p.chiave] || {}; return c.restituita; })).filter(filtra).forEach(function (p) {
      var c = D.cauzioni[p.chiave];
      box.appendChild(el("div", { class: "card" }, [el("h2", {}, [p.etichetta, c.restituita ? el("span", { class: "badge ok", text: "restituita" + (c.restituita_da ? " da " + c.restituita_da + " " + ora(c.restituita_quando) : "") }) : el("span", { class: "badge att", text: "da restituire" })]),
        el("div", {}, ["Pettorali " + pettLista(p) + " · in busta " + euro(c.lasciati)]),
        el("div", { class: "riga", style: "margin-top:8px" }, [c.restituita ? el("button", { class: "rosso", text: "Annulla restituzione", onclick: function () { azione({ tipo: "restituita", chiave: p.chiave, valore: false }); } })
          : el("button", { text: "Busta restituita", onclick: function () { if (confirm("Tutti i pettorali (" + pettLista(p) + ") sono tornati? Restituire la busta di " + p.etichetta + "?")) azione({ tipo: "restituita", chiave: p.chiave, valore: true }); } })])]));
    });
  }

  function vPremiazione(box) {
    var c = el("div", { class: "chips" });
    ORDINE_GARE.forEach(function (g) { c.appendChild(el("button", { class: "chip" + (GARA_P === g ? " on" : ""), text: GARE[g], onclick: function () { GARA_P = g; disegna(); } })); });
    box.appendChild(c);
    var ris = (D.risultati || {})[GARA_P] || [], stima = !ris.length, def = (D.definitivi || []).indexOf(GARA_P) >= 0;
    var B = blocchi(GARA_P, stima ? listaIscritti(GARA_P) : ris, stima), tot = 0, prep = 0;
    B.forEach(function (b) { b.righe.forEach(function (w) { tot++; if ((D.premiati[chiavePreparato(GARA_P, b, w)] || {}).premiato) prep++; }); });
    box.appendChild(el("div", { class: "card" }, [
      el("p", { style: "margin:0 0 6px", class: def || stima ? "" : "msg err", text: stima ? "Classifiche non ancora disponibili: ecco i premi da preparare per ogni podio, in base agli iscritti. I nomi compariranno con i risultati." :
        def ? "Classifiche definitive: si può premiare." : "Risultati non ancora definitivi: preparate pure, ma per premiare aspettate il via dell'organizzatore." }),
      el("div", { class: "riga" }, [el("span", { class: "badge" + (prep === tot && tot ? " ok" : ""), text: "preparati " + prep + " podi su " + tot }), el("span", { class: "spazio" }),
        el("button", { class: "sec", text: "Stampa l'elenco da preparare", onclick: stampaPremi })])]));
    B.forEach(function (b) {
      var t = el("table", { class: "podio" });
      b.righe.forEach(function (w) {
        var kp = chiavePreparato(GARA_P, b, w), sp = D.premiati[kp] || {}, x = w.x, celle = [];
        var premi = el("div", { class: "premi", text: w.premi.map(function (p) { return p.premio + (p.q > 1 ? " × " + p.q : ""); }).join(" · ") });
        var bPrep = sp.premiato ? el("button", { class: "fatto", text: "✓ preparato", title: sp.da ? "da " + sp.da : "", onclick: function () { azione({ tipo: "premiato", chiave: kp, valore: false }); } })
          : el("button", { class: "sec", text: "Preparato", onclick: function () { azione({ tipo: "premiato", chiave: kp, valore: true }); } });
        if (stima) celle = [el("td", {}, [el("div", { class: "lab", text: "da assegnare" }), premi]), el("td", {}, [bPrep])];
        else {
          var k = chiavePremiato(GARA_P, b, w), st = D.premiati[k] || {};
          var chi = x.nome + ((GARA_P === "8" || GARA_P === "pr3") && x.atleti ? " – " + x.atleti.join(", ") : "");
          celle = [el("td", {}, [el("div", {}, [el("b", { text: chi })]), el("div", { class: "lab", text: x.societa + " · pettorale " + x.p }), premi,
              sp.premiato ? el("div", { class: "lab", text: "✓ preparato" }) : null]),
            el("td", {}, [st.premiato ? el("button", { class: "fatto", text: "✓ premiato", title: st.da ? "da " + st.da : "", onclick: function () { azione({ tipo: "premiato", chiave: k, valore: false }); } })
              : el("button", { class: def ? "" : "sec", text: "Premiato", onclick: function () { if (def || confirm("I risultati non sono ancora definitivi. Segnare lo stesso come premiato?")) azione({ tipo: "premiato", chiave: k, valore: true }); } }),
              sp.premiato ? null : el("div", { style: "margin-top:4px" }, [bPrep])])];
        }
        t.appendChild(el("tr", {}, [el("td", { text: w.pos + "°" })].concat(celle)));
      });
      box.appendChild(el("div", { class: "card" }, [el("h2", {}, [b.titolo, " ", el("span", { class: "badge", text: b.n + (GARA_P === "8" || GARA_P === "pr3" ? (b.n === 1 ? " equipaggio" : " equipaggi") : (b.n === 1 ? " iscritto" : " iscritti")) })]), t]));
    });
  }
  function stampaPremi() {
    var w = window.open("", "_blank"); if (!w) { alert("Il browser ha bloccato la finestra: consenti i popup."); return; }
    var h = "<!DOCTYPE html><html lang='it'><head><meta charset='utf-8'><title>Premi da preparare</title><style>body{font:10.5pt Arial,sans-serif;margin:10mm}h1{font-size:15pt;margin:0 0 4px}h2{font-size:12.5pt;margin:14px 0 4px;border-bottom:2px solid #1f8a5e;color:#1f8a5e}h3{font-size:11pt;margin:8px 0 2px}table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #ccc;padding:3px 5px;vertical-align:top}td.c{width:22px}button{margin-bottom:10px}@media print{button{display:none}}.b{break-inside:avoid}</style></head><body><button onclick='print()'>Stampa / salva PDF</button><h1>" +
      esc(D.impostazioni.titolo) + " – premi da preparare</h1><p>Per ogni podio: cosa mettere da parte. ☐ si spunta quando è pronto.</p>";
    ORDINE_GARE.forEach(function (g) {
      var ris = (D.risultati || {})[g] || [], stima = !ris.length, B = blocchi(g, stima ? listaIscritti(g) : ris, stima);
      if (!B.length) return;
      h += "<h2>" + esc(GARE[g]) + (stima ? " (dagli iscritti)" : "") + "</h2>";
      B.forEach(function (b) {
        h += "<div class='b'><h3>" + esc(b.titolo) + "</h3><table>" + b.righe.map(function (r) {
          var fatto = (D.premiati[chiavePreparato(g, b, r)] || {}).premiato;
          return "<tr><td class='c'>" + (fatto ? "☑" : "☐") + "</td><td>" + r.pos + "°</td><td>" + esc(r.premi.map(function (p) { return p.premio + (p.q > 1 ? " × " + p.q : ""); }).join(" · ")) + "</td>" +
            (stima ? "" : "<td>" + esc(r.x.nome) + "</td>") + "</tr>";
        }).join("") + "</table></div>";
      });
    });
    w.document.write(h + "</body></html>"); w.document.close();
  }

  function vMagazzino(box) {
    var F = fabbisogno(), bb = barche(), persone = {};
    bb.forEach(function (b) { b.atleti.forEach(function (a) { persone[(a.cognome + "|" + a.nome + "|" + a.anno).toLowerCase()] = 1; }); });
    var stime = ORDINE_GARE.filter(function (g) { return !((D.risultati || {})[g] || []).length; }).map(function (g) { return GARE[g]; });
    box.appendChild(el("div", { class: "card" }, [el("h2", { text: "Pacchi gara" }), el("div", {}, ["Gadget Di-Bi: ", el("b", { text: Object.keys(persone).length }), " (uno per atleta) · pettorali e numeri barca: ", el("b", { text: bb.length })])]));
    var t = el("table", {}, [el("tr", {}, [el("th", { text: "Premio" }), el("th", { class: "n", text: "Servono" }), el("th", { class: "n", text: "Ci sono" }), el("th", { class: "n", text: "Mancano" }), el("th", { class: "n", text: "Consegnati" })])]);
    // raggruppati per premiazione: Otto, Singoli 6000 m, Giovani (1000 m) e PR3ii; dentro ogni gruppo prima le medaglie (I, II, III), poi gli altri premi
    var GRUPPI = [["8", "Otto"], ["1x", "Singoli 6000 m"], ["giov", "Giovani (1000 m) e PR3ii"], ["altri", "Altri premi"]];
    function gruppo(r) {
      var g = String(r.gara || "").toLowerCase().split(/[,\s]+/).filter(Boolean);
      if (g.length && g.every(function (x) { return x === "8"; })) return "8";
      if (g.length && g.every(function (x) { return x === "1x"; })) return "1x";
      if (g.length && g.every(function (x) { return x === "1000" || x === "pr3"; })) return "giov";
      return "altri";
    }
    function grado(r) { var m = String(r.premio).match(/medaglia\s+(I{1,3})\b/i); return m ? m[1].length : 9; }
    var ordinati = (D.premi || []).map(function (r, i) { return { r: r, g: gruppo(r), i: i }; }).sort(function (a, b) {
      return GRUPPI.map(function (x) { return x[0]; }).indexOf(a.g) - GRUPPI.map(function (x) { return x[0]; }).indexOf(b.g) || grado(a.r) - grado(b.r) || a.i - b.i;
    });
    var gPrima = null;
    ordinati.forEach(function (o) {
      var r = o.r;
      if (o.g !== gPrima) { gPrima = o.g; t.appendChild(el("tr", { class: "sez" }, [el("td", { colspan: "5" }, [el("b", { text: GRUPPI.filter(function (x) { return x[0] === o.g; })[0][1] })])])); }
      var serve = F.tot[r.premio] || 0, disp = r.disponibili === "" || r.disponibili == null ? "" : Number(r.disponibili), manca = disp === "" ? "" : Math.max(0, serve - disp);
      var inp = el("input", { type: "number", min: "0", value: disp === "" ? "" : String(disp), style: "width:80px", id: "disp-" + r.premio.replace(/\W/g, ""), onchange: function () { azione({ tipo: "disponibili", premio: r.premio, valore: this.value === "" ? "" : Number(this.value) }); } });
      t.appendChild(el("tr", {}, [el("td", {}, [r.premio, r.note ? el("div", { class: "lab", text: r.note }) : null]), el("td", { class: "n", text: serve }), el("td", { class: "n" }, [inp]),
        el("td", { class: "n" }, [manca === "" ? "" : manca > 0 ? el("span", { class: "badge no", text: manca }) : el("span", { class: "badge ok", text: "0" })]), el("td", { class: "n", text: F.cons[r.premio] || 0 })]));
    });
    box.appendChild(el("div", { class: "card" }, [el("h2", { text: "Premi" }),
      stime.length ? el("p", { class: "lab", text: "Senza risultati (" + stime.join(", ") + ") il numero è una stima dagli iscritti: tutti i podi completi, 9 per ogni otto e 5 per ogni PR3ii. Con i risultati diventa esatto." }) : null,
      el("div", { style: "overflow-x:auto" }, [t]),
      el("p", { class: "lab", text: "L'elenco dei premi lo tiene l'organizzatore nella scheda Premi del Foglio. In «Ci sono» scrivete quanti ne avete in magazzino." })]));
  }

  // ---------- accesso ----------
  function apri() {
    $("#login").hidden = true; $("#tabs").hidden = false; $("#esci").hidden = false; $("#chi").hidden = false; $("#chi").textContent = NOME;
    // nei giorni prima si preparano i pacchi; il sabato e la domenica della gara si apre sull'accredito
    var oggi = new Date().toISOString().slice(0, 10), gara = D && (D.impostazioni.data_gara === oggi || D.impostazioni.data_fine === oggi);
    if (!GIORNO) GIORNO = D && D.impostazioni.data_fine === oggi ? "domenica" : "sabato";
    mostra(VISTA || (gara ? "accredito" : "pacchi"));
  }
  function entra(pw, nome, esterna) {
    KEY = pw; NOME = nome; ESTERNA = !!esterna;
    var salvati = leggi(K_DATI, null);
    if (salvati && salvati.api === API && salvati.d) { D = salvati.d; CODA.forEach(applica); apri(); }
    return post({ azione: "segreteria", op: "dati", chiave: pw }).then(function (r) {
      if (!r.ok) throw new Error(r.errore || "Errore");
      D = r; CODA.forEach(applica); salvaDati(); LINEA = true; ULTIMO_OK = new Date();
      if (!ESTERNA) { scrivi(K_PW, pw); scrivi(K_NOME, nome); }
      apri(); invia();
    }).catch(function (e) {
      if (/Password|tentativi/.test(String(e.message))) {
        KEY = null; if (!ESTERNA) scrivi(K_PW, null); D = null; $("#tabs").hidden = true; $("#esci").hidden = true; $("#chi").hidden = true; $("#linea").hidden = true;
        document.querySelectorAll("main > section[id^='v-']").forEach(function (s) { s.hidden = true; s.innerHTML = ""; });
        $("#login").hidden = false; $("#login-msg").innerHTML = ""; $("#login-msg").appendChild(el("div", { class: "msg err", text: String(e.message).replace(/^Error:\s*/, "") }));
      } else if (D) { LINEA = false; disegna(); }
      else { $("#login").hidden = false; $("#login-msg").innerHTML = ""; $("#login-msg").appendChild(el("div", { class: "msg err", text: "Nessuna connessione e nessun dato salvato su questo telefono: riprova quando c'è linea." })); }
    });
  }
  function esci(forzato) {
    if (!forzato && CODA.length && !confirm("Ci sono " + CODA.length + " operazioni non ancora inviate. Uscendo restano su questo telefono e partono al prossimo accesso. Uscire?")) return;
    if (ESTERNA) { try { sessionStorage.setItem(K_NO_EST, "1"); } catch (e) {} } else scrivi(K_PW, null);
    location.reload();
  }
  document.addEventListener("DOMContentLoaded", function () {
    if (!API) { $("#login-msg").appendChild(el("div", { class: "msg err", text: "Manca l'indirizzo dello script (config.js)." })); return; }
    CODA = leggi(K_CODA, []) || [];
    $("#nome").value = leggi(K_NOME, "") || "";
    document.querySelectorAll("#tabs button").forEach(function (b) { b.addEventListener("click", function () { CERCA = ""; mostra(b.dataset.t); }); });
    $("#entra").addEventListener("click", function () {
      var n = $("#nome").value.trim(), p = $("#pw").value;
      if (!n) { alert("Scrivi il tuo nome."); return; }
      if (p) entra(p, n);
    });
    $("#pw").addEventListener("keydown", function (e) { if (e.key === "Enter") $("#entra").click(); });
    $("#esci").addEventListener("click", function () { esci(false); });
    $("#chi").addEventListener("click", function () { var n = prompt("Il tuo nome:", NOME); if (n && n.trim()) { NOME = n.trim(); scrivi(K_NOME, NOME); $("#chi").textContent = NOME; } });
    window.addEventListener("online", function () { invia(true); });
    setInterval(function () { if (KEY && document.visibilityState === "visible") invia(true); }, 30000);
    if (INCORPORA === "tutte") document.body.classList.add("incorporata-schede");   // dentro il portale: tutte le schede, senza intestazione
    else if (INCORPORA) { document.body.classList.add("incorporata"); VISTA = INCORPORA; }
    var k = leggi(K_PW, null), n = leggi(K_NOME, ""), est = chiaveEsterna(), no = null;
    try { no = sessionStorage.getItem(K_NO_EST); } catch (e) {}
    if (k && n) { $("#login").hidden = true; entra(k, n); }
    else if (est && (!no || INCORPORA)) { $("#login").hidden = true; entra(est.k, n || est.nome, true); }
  });
  window.OLCSegreteria = { _prova: { pacchi: function () { return pacchi(); }, blocchi: blocchi, fabbisogno: function () { return fabbisogno(); }, setD: function (d) { D = d; } } };
})();
