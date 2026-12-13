/* Orta Lake Challenge – trascrizione live degli arrivi (Singoli, Giovanili, PR3ii).
   Si copiano i dati ufficiali: tempi della FICr e ordine d'arrivo dei giudici, come arrivano, da tastiera.
   Usato dalla scheda Risultati del portale (risultati-portale.js). */
(function () {
  "use strict";
  var P = null, G = null, L = null, MOD = 0, ISCR = {}, STORIA = [], AREA = null, TIMER = null, SALVO = false, ULTIMA = -1, AGG = null;
  var STATI = /^(DNS|DNF|DSQ|RIT\.?|NP|SQ|NC)$/i;

  function statoStd(s) { s = s.toUpperCase().replace(/\./g, ""); return /^(DNS|NP)$/.test(s) ? "DNS" : /^(DNF|RIT|NC)$/.test(s) ? "DNF" : "DSQ"; }
  function chiaveLS() { return "olc_arrivi_" + G; }
  function salvaLocale(sporco) { try { localStorage.setItem(chiaveLS(), JSON.stringify({ versione: L.versione, righe: L.righe, stati: L.stati, sporco: !!sporco })); } catch (e) {} }
  function copia(x) { return JSON.parse(JSON.stringify(x)); }
  function fmt(ms) { return ms == null ? "" : P.fmt(ms, ms % 100 !== 0); }
  function nome(p) { var x = ISCR[p]; return x ? x.nome : ""; }
  function descr(p) { var x = ISCR[p]; return x ? (x.societa + " · " + P.catSesso(x)) : ""; }

  // ---------- caricamento e salvataggio ----------
  function apri(box, gara, lista, quandoSalva) {
    G = gara; AREA = box; AGG = quandoSalva; ISCR = {}; STORIA = []; ULTIMA = -1;
    lista.forEach(function (x) { if (!x.libero && x.p != null) ISCR[x.p] = x; });
    box.innerHTML = ""; box.appendChild(P.el("p", { class: "lab", text: "Carico la trascrizione…" }));
    return P.op("arrivi", { gara: gara }).then(function (r) {
      L = { versione: r.versione, righe: r.righe.map(function (x) { return { p: x.p, t: x.t, ignoto: !!x.ignoto }; }), stati: r.stati };
      var loc = null; try { loc = JSON.parse(localStorage.getItem(chiaveLS()) || "null"); } catch (e) {}
      if (loc && loc.sporco && loc.versione === r.versione) { L.righe = loc.righe; L.stati = loc.stati; programma(); }
      disegna();
    });
  }
  function programma() { MOD++; salvaLocale(true); stato("in salvataggio…", "att"); clearTimeout(TIMER); TIMER = setTimeout(salva, 400); }
  function salva() {
    if (SALVO) { TIMER = setTimeout(salva, 300); return; }
    SALVO = true;
    var invio = { gara: G, versione: L.versione, righe: L.righe, stati: L.stati }, mod = MOD;
    P.op("arrivi_salva", invio).then(function (r) {
      SALVO = false; L.versione = r.versione;
      if (mod === MOD) { salvaLocale(false); stato("salvato", "ok"); if (AGG) AGG(); }
    }).catch(function (e) {
      SALVO = false;
      if (/altro dispositivo/.test(e.message)) {
        stato("cambiata da un altro dispositivo: ricarico", "err");
        P.op("arrivi", { gara: G }).then(function (r) { STORIA.push(copia({ righe: L.righe, stati: L.stati })); L = { versione: r.versione, righe: r.righe, stati: r.stati }; salvaLocale(false); disegna(); avviso("Un altro dispositivo aveva cambiato la trascrizione: ora vedi quella salvata. Con «Annulla» torni alla tua.", "att"); });
      } else { stato("non salvato, riprovo…", "err"); TIMER = setTimeout(salva, 3000); }
    });
  }
  function stato(t, c) { var s = document.getElementById("al-stato"); if (s) { s.textContent = t; s.className = "badge " + (c || ""); } }
  function avviso(t, c) { var m = document.getElementById("al-msg"); if (m) { m.textContent = t; m.className = "msg " + (c || "ok"); } }
  function cambia(fn) { STORIA.push(copia({ righe: L.righe, stati: L.stati })); if (STORIA.length > 200) STORIA.shift(); var r = fn(); programma(); disegna(); return r; }
  function annulla() { if (!STORIA.length) return avviso("Niente da annullare.", "att"); var s = STORIA.pop(); L.righe = s.righe; L.stati = s.stati; ULTIMA = -1; programma(); disegna(); avviso("Ultima modifica annullata."); }

  // ---------- regole di inserimento ----------
  function primoSenzaNumero() { for (var i = 0; i < L.righe.length; i++) if (!L.righe[i].p && !L.righe[i].ignoto) return i; return -1; }
  function primoSenzaTempo() { for (var i = 0; i < L.righe.length; i++) if (L.righe[i].t == null) return i; return -1; }
  function dove(p, escluso) { for (var i = 0; i < L.righe.length; i++) if (i !== escluso && L.righe[i].p === p) return i; return -1; }
  function controllaNumero(p, i) {
    var w = [];
    if (!ISCR[p]) w.push(p + " non è iscritto a questa gara");
    var d = dove(p, i); if (d >= 0) w.push(p + " è anche al " + (d + 1) + "°");
    L.stati.forEach(function (s) { if (s.p === p) w.push(p + " è segnato " + s.stato); });
    return w;
  }
  /** Legge una riga digitata e restituisce i comandi, oppure un errore */
  function leggi(testo) {
    var cmd = [], err = null;
    String(testo || "").replace(/(\d[:.'’]\d{2}),(\d)/g, "$1.$2").split(/[,;]/).map(function (x) { return x.trim(); }).filter(String).forEach(function (it) {
      if (err) return;
      var pos = null, m = it.match(/^(\d{1,3})\s*=\s*(.*)$/);
      if (m) { pos = Number(m[1]); it = m[2].trim(); if (!pos) { err = "Posizione non valida."; return; } }
      if (/^\?+$/.test(it)) { for (var q = 0; q < it.length; q++) cmd.push({ ignoto: true, pos: pos != null ? pos + q : null }); return; }
      var tok = it.split(/\s+/).filter(String), p = null, t = null, st = null;
      for (var i = 0; i < tok.length; i++) {
        var x = tok[i];
        if (STATI.test(x)) { st = statoStd(x); continue; }
        if (/^\d{1,4}$/.test(x)) { if (p != null) { err = "«" + it + "»: due numeri. Per più arrivi separali con la virgola (57, 58)."; return; } p = Number(x); continue; }
        var ms = /[:.,'’]/.test(x) ? P.leggiTempo(x) : null;
        if (ms != null) { if (t != null) { err = "«" + it + "»: due tempi."; return; } t = ms; continue; }
        err = "Non capisco «" + x + "»."; return;
      }
      if (st) { if (p == null) { err = "Per " + st + " scrivi anche il numero (es. " + st + " 57)."; return; } cmd.push({ stato: st, p: p }); return; }
      if (p == null && t == null) { if (pos != null) cmd.push({ pos: pos, vuota: true }); return; }
      cmd.push({ p: p, t: t, pos: pos });
    });
    return { cmd: cmd, err: err };
  }
  function esegui(c, note) {
    var R = L.righe, i;
    if (c.stato) {
      L.stati = L.stati.filter(function (s) { return s.p !== c.p; }); L.stati.push({ p: c.p, stato: c.stato });
      var d = dove(c.p, -1); note.push(c.stato + " " + c.p + (nome(c.p) ? " · " + nome(c.p) : "") + (d >= 0 ? " (attenzione: è anche al " + (d + 1) + "°)" : "") + (ISCR[c.p] ? "" : " (non iscritto)"));
      return;
    }
    if (c.pos != null) { while (R.length < c.pos) R.push({ p: null, t: null, ignoto: false }); i = c.pos - 1; }
    else if (c.ignoto || c.p != null) i = primoSenzaNumero();
    else i = primoSenzaTempo();
    if (i < 0) { R.push({ p: null, t: null, ignoto: false }); i = R.length - 1; }
    var r = R[i], parti = [];
    if (c.ignoto) { r.p = null; r.ignoto = true; parti.push("da riconoscere"); }
    if (c.p != null) { r.p = c.p; r.ignoto = false; parti.push(c.p + (nome(c.p) ? " · " + nome(c.p) : "")); }
    if (c.t != null) { if (r.t != null && r.t !== c.t && c.p != null && c.pos == null) parti.push("tempo " + fmt(c.t) + " al posto di " + fmt(r.t)); else parti.push(fmt(c.t)); r.t = c.t; }
    var w = c.p != null ? controllaNumero(c.p, i) : [];
    note.push((i + 1) + "°: " + parti.join(" · ") + (w.length ? " — attenzione: " + w.join("; ") : ""));
    ULTIMA = i;
  }
  function invia(inp) {
    var v = inp.value; if (!v.trim()) return;
    var l = leggi(v);
    if (l.err) { avviso(l.err, "err"); return; }
    if (!l.cmd.length) return;
    var note = [];
    cambia(function () { l.cmd.forEach(function (c) { esegui(c, note); }); });
    avviso(note.join("  |  "), /attenzione|non iscritto/.test(note.join(" ")) ? "att" : "ok");
    inp.value = "";
    var r = document.querySelector("#al-tab tr[data-i='" + ULTIMA + "']"); if (r) r.scrollIntoView({ block: "nearest" });
  }

  // ---------- disegno ----------
  function disegna() {
    var box = AREA; box.innerHTML = "";
    var inp = P.el("input", { type: "text", id: "al-in", autocomplete: "off", spellcheck: "false", placeholder: "57   ·   24:31.4   ·   57 24:31.4   ·   ?   ·   14=57   ·   DNF 57", "aria-label": "Dato da inserire" });
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); invia(inp); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !inp.value) { e.preventDefault(); annulla(); }
    });
    var iN = primoSenzaNumero(), iT = primoSenzaTempo();
    var testa = P.el("div", { class: "al-testa" }, [
      P.el("div", { class: "al-riga" }, [inp, P.el("button", { text: "Invio", onclick: function () { invia(inp); inp.focus(); } }), P.el("button", { class: "sec", text: "Annulla", title: "Annulla l'ultima modifica (Ctrl+Z)", onclick: function () { annulla(); inp.focus(); } })]),
      P.el("div", { class: "al-info" }, [
        P.el("span", { text: "Prossimo numero → " + ((iN < 0 ? L.righe.length : iN) + 1) + "°" }),
        P.el("span", { text: "Prossimo tempo → " + ((iT < 0 ? L.righe.length : iT) + 1) + "°" }),
        P.el("span", { text: L.righe.length + " arrivi" + (L.stati.length ? " · " + L.stati.length + " non classificati" : "") }),
        P.el("span", { id: "al-stato", class: "badge ok", text: "salvato" })]),
      P.el("div", { id: "al-msg", class: "msg", style: "min-height:1.2em" })]);
    box.appendChild(testa);
    box.appendChild(P.el("details", { class: "al-aiuto" }, [P.el("summary", { text: "Come si scrive" }), P.el("ul", {}, [
      P.el("li", { text: "57 + Invio: il numero va alla prima posizione che non ha ancora un numero." }),
      P.el("li", { text: "24:31.4 (o 24.31.4) + Invio: il tempo va alla prima posizione che non ha ancora un tempo." }),
      P.el("li", { text: "57 24:31.4: numero e tempo insieme, nella prima posizione senza numero." }),
      P.el("li", { text: "? : arrivo da riconoscere (fotofinish): la posizione resta occupata e il numero successivo va oltre. ??? = tre arrivi." }),
      P.el("li", { text: "14=57, 14=24:31.4, 14=?: scrive proprio in quella posizione (anche per correggere)." }),
      P.el("li", { text: "57, 58, 59: più arrivi in una volta. DNF 57, DNS 57, DSQ 57: non classificati." }),
      P.el("li", { text: "In tabella si corregge direttamente; ▲▼ scambiano il numero con la riga sopra o sotto (i tempi restano alle posizioni). Ctrl+Z o «Annulla» tornano indietro di un passo." })])]));

    var tab = P.el("table", { id: "al-tab", class: "ris" }), tb = P.el("tbody");
    tab.appendChild(P.el("thead", {}, [P.el("tr", {}, [P.el("th", { text: "Pos." }), P.el("th", { text: "Pett." }), P.el("th", { text: "Atleta" }), P.el("th", { text: "Tempo" }), P.el("th", { text: "" })])]));
    tab.appendChild(tb);
    var cont = {}; L.righe.forEach(function (r) { if (r.p) cont[r.p] = (cont[r.p] || 0) + 1; });
    L.righe.forEach(function (r, i) {
      var cl = !r.p ? (r.ignoto ? "al-ign" : "al-vuoto") : (!ISCR[r.p] || cont[r.p] > 1 ? "al-err" : "");
      var pIn = P.el("input", { type: "text", inputmode: "numeric", value: r.p ? r.p : (r.ignoto ? "?" : ""), "aria-label": "Pettorale " + (i + 1) + "°" });
      pIn.addEventListener("change", function () {
        var v = this.value.trim();
        if (v && v !== "?" && !/^\d{1,4}$/.test(v)) { avviso("Pettorale non valido: «" + v + "».", "err"); this.value = r.p || (r.ignoto ? "?" : ""); return; }
        cambia(function () { r.p = /^\d+$/.test(v) ? Number(v) : null; r.ignoto = v === "?"; ULTIMA = i; });
        if (r.p) { var w = controllaNumero(r.p, i); avviso((i + 1) + "°: " + r.p + (nome(r.p) ? " · " + nome(r.p) : "") + (w.length ? " — attenzione: " + w.join("; ") : ""), w.length ? "att" : "ok"); }
      });
      var tIn = P.el("input", { type: "text", value: fmt(r.t), placeholder: "mm:ss.d", "aria-label": "Tempo " + (i + 1) + "°" });
      tIn.addEventListener("change", function () {
        var v = this.value.trim(), ms = v ? P.leggiTempo(v) : null;
        if (v && ms == null) { avviso("Tempo non valido: «" + v + "». Scrivilo come 24:31.4.", "err"); this.value = fmt(r.t); return; }
        cambia(function () { r.t = ms; ULTIMA = i; });
      });
      var chi = r.p ? (ISCR[r.p] ? [P.el("b", { text: nome(r.p) }), P.el("div", { class: "lab", text: descr(r.p) })] : [P.el("b", { text: "non iscritto a questa gara" })]) : [P.el("span", { class: "lab", text: r.ignoto ? "da riconoscere (fotofinish)" : "numero da scrivere" })];
      if (r.p && cont[r.p] > 1) chi.push(P.el("div", { class: "lab", text: "numero ripetuto" }));
      function scambia(j) { if (j < 0 || j >= L.righe.length) return; cambia(function () { var a = L.righe[i], b = L.righe[j], p = a.p, ig = a.ignoto; a.p = b.p; a.ignoto = b.ignoto; b.p = p; b.ignoto = ig; ULTIMA = j; }); }
      tb.appendChild(P.el("tr", { class: cl + (i === ULTIMA ? " al-ultima" : ""), "data-i": String(i) }, [
        P.el("td", { class: "al-pos", text: (i + 1) + "°" }), P.el("td", {}, [pIn]), P.el("td", {}, chi), P.el("td", {}, [tIn]),
        P.el("td", { class: "al-az" }, [
          P.el("button", { class: "sec mini", title: "Scambia il numero con la riga sopra", text: "▲", onclick: function () { scambia(i - 1); } }),
          P.el("button", { class: "sec mini", title: "Scambia il numero con la riga sotto", text: "▼", onclick: function () { scambia(i + 1); } }),
          P.el("button", { class: "sec mini", title: "Inserisci una riga vuota sopra (arrivo mancante)", text: "+", onclick: function () { cambia(function () { L.righe.splice(i, 0, { p: null, t: null, ignoto: false }); ULTIMA = i; }); } }),
          P.el("button", { class: "sec mini", title: "Elimina la riga (numero e tempo)", text: "✕", onclick: function () { if (confirm("Eliminare la riga " + (i + 1) + "° (" + (r.p || "senza numero") + (r.t != null ? ", " + fmt(r.t) : "") + ")? Le righe sotto salgono di una posizione.")) cambia(function () { L.righe.splice(i, 1); ULTIMA = -1; }); } })])]));
    });
    if (!L.righe.length) tb.appendChild(P.el("tr", {}, [P.el("td", { colspan: "5", class: "vuoto", text: "Ancora nessun arrivo. Scrivi nella casella qui sopra." })]));
    box.appendChild(P.el("div", { class: "scorri" }, [tab]));

    var nc = P.el("div", { class: "azioni" }, [P.el("b", { text: "Non classificati:" })]);
    if (!L.stati.length) nc.appendChild(P.el("span", { class: "lab", text: "nessuno (si aggiungono scrivendo per esempio DNF 57)" }));
    L.stati.forEach(function (s) {
      nc.appendChild(P.el("span", { class: "badge " + (ISCR[s.p] ? "att" : "no") }, [s.stato + " " + s.p + (nome(s.p) ? " · " + nome(s.p) : " (non iscritto)") + " ",
        P.el("button", { class: "sec mini", text: "✕", title: "Togli", onclick: function () { cambia(function () { L.stati = L.stati.filter(function (x) { return x !== s; }); }); } })]));
    });
    box.appendChild(nc);
    var mancano = Object.keys(ISCR).filter(function (p) { p = Number(p); return dove(p, -1) < 0 && !L.stati.some(function (s) { return s.p === p; }); });
    box.appendChild(P.el("p", { class: "lab", text: "Iscritti non ancora in elenco: " + mancano.length + (mancano.length && mancano.length <= 30 ? " (" + mancano.join(", ") + ")" : "") + "." }));
    box.appendChild(P.el("div", { class: "azioni" }, [P.el("button", { class: "rosso", text: "Svuota la trascrizione", onclick: function () {
      if (confirm("Cancellare tutta la trascrizione di questa gara (" + L.righe.length + " arrivi)? Si può tornare indietro con «Annulla» finché non si chiude la pagina.")) cambia(function () { L.righe = []; L.stati = []; });
    } })]));
    var f = document.getElementById("al-in"); if (f && !/INPUT|SELECT/.test((document.activeElement || {}).tagName || "") ) f.focus();
    if (f && document.activeElement === document.body) f.focus();
  }

  window.OLCArriviLive = { init: function (portale) { P = portale; }, apri: apri, _leggi: function (t) { return leggi(t); } };
})();
