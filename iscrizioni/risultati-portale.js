/* Orta Lake Challenge – scheda Risultati e Trofei del portale di controllo.
   Si aggancia a gestione.js tramite window.OLCPortale (op, el, D, ...). */
(function () {
  "use strict";
  var P = null;                       // funzioni del portale
  var GARA = "8", R = null, MOD = {}, AUTO = null, IMP = null, CFG = null;
  var GARE = { "8": "Otto 6000 m", "1x": "Singoli 6000 m", "1000": "Giovanili 1000 m", "pr3": "PR3ii 1000 m" };
  var ORDINE = ["8", "1x", "1000", "pr3"];
  var STATI = ["", "DNS", "DNF", "DSQ"];

  // ---------- tempi ----------
  function fmt(ms, cent) {
    if (ms == null || ms === "" || isNaN(ms)) return "";
    ms = Math.max(0, Math.round(ms));
    var h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, d = ms % 1000;
    var fr = cent || d % 100 ? String(Math.floor(d / 10)).padStart(2, "0") : String(Math.floor(d / 100));
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0") + "." + fr;
  }
  /** "24:31.4", "24:31,45", "24.31.45", "24'31\"45", "1:02:03.5", "24:31" → ms (null se non è un tempo) */
  function leggiTempo(t) {
    t = String(t || "").trim().replace(/[\u2019']/g, ":").replace(/"/g, ".").replace(/,/g, ".");
    if (!t) return null;
    var fr = 0, m = t.match(/^(.*?)(?:\.(\d{1,3}))?$/), base = m[1];
    if (base.indexOf(":") < 0) {            // 24.31.45 → minuti.secondi.frazione
      var q = t.split("."); if (q.length !== 3) return null; base = q[0] + ":" + q[1]; m = [0, 0, q[2]];
    }
    if (m[2]) fr = Number((m[2] + "00").slice(0, 3));
    var p = base.split(":");
    if (p.length < 2 || p.length > 3 || p.some(function (x) { return !/^\d{1,3}$/.test(x); })) return null;
    var h = p.length === 3 ? Number(p[0]) : 0, mi = Number(p[p.length - 2]), s = Number(p[p.length - 1]);
    if (s > 59 || (p.length === 3 && mi > 59)) return null;
    return ((h * 60 + mi) * 60 + s) * 1000 + fr;
  }
  function ora(ms) { return ms ? new Date(ms).toLocaleTimeString("it-IT", { hour12: false }) : ""; }
  function catSesso(x) { return P.catLabel(x.categoria) + (x.sesso === "M" ? " maschile" : x.sesso === "F" ? " femminile" : x.sesso === "O" && x.gara === "8" ? " misto" : ""); }

  // ---------- dati ----------
  function carica() {
    return P.op("risultati").then(function (r) { R = r; return r; });
  }
  function config() {
    if (CFG) return Promise.resolve(CFG);
    return fetch(P.API + "?azione=config").then(function (r) { return r.json(); }).then(function (c) { CFG = c.config || c; return CFG; }).catch(function () { CFG = {}; return CFG; });
  }
  function bandiera(naz) {
    var n = (CFG && CFG.nazioni) || []; for (var i = 0; i < n.length; i++) if (n[i][0] === naz) return n[i][1];
    return "";
  }

  // ---------- vista ----------
  function vista(box) {
    box.innerHTML = "";
    var f = P.el("div", { class: "filtri" });
    ORDINE.concat(["trofei"]).forEach(function (g) {
      f.appendChild(P.el("button", { class: "chip" + (GARA === g ? " on" : ""), text: g === "trofei" ? "Trofei e premiazione" : GARE[g], onclick: function () {
        if (Object.keys(MOD).length && !confirm("Ci sono modifiche non salvate. Cambiare gara e perderle?")) return;
        MOD = {}; IMP = null; GARA = g; vista(box);
      } }));
    });
    box.appendChild(f);
    var corpo = P.el("div", { id: "ris-corpo" }, [P.el("p", { class: "lab", text: "Carico i risultati…" })]);
    box.appendChild(corpo);
    carica().then(function () { disegna(corpo); }).catch(function (e) { corpo.innerHTML = ""; corpo.appendChild(P.el("div", { class: "msg err", text: e.message })); });
    fermaAuto();
    if (GARA === "8") AUTO = setInterval(function () {
      if (P.vista() !== "risultati" || GARA !== "8" || Object.keys(MOD).length || document.hidden) return;
      var att = document.activeElement; if (att && att.closest && att.closest("#ris-corpo") && /INPUT|SELECT|TEXTAREA/.test(att.tagName)) return;
      carica().then(function () { if (P.vista() === "risultati" && GARA === "8" && !Object.keys(MOD).length) disegna($c()); }).catch(function () {});
    }, 10000);
  }
  function $c() { return document.getElementById("ris-corpo"); }
  function avvisoInAlto(testo) { var c = $c(), m = P.el("div", { class: "msg ok", text: testo }); c.insertBefore(m, c.firstChild); setTimeout(function () { m.remove(); }, 6000); }
  function fermaAuto() { if (AUTO) { clearInterval(AUTO); AUTO = null; } }

  function disegna(corpo) {
    corpo.innerHTML = "";
    if (GARA === "trofei") { vTrofei(corpo); return; }
    var lista = (R.risultati[GARA] || []);
    corpo.appendChild(cardSito());
    if (GARA === "8") { corpo.appendChild(cardCrono(lista)); corpo.appendChild(cardTabella(lista)); }
    else if (lista.some(function (x) { return x.fonte === "FICr"; })) {
      corpo.appendChild(P.el("div", { class: "msg att" }, ["Classifica importata dalla FICr: è questa che conta, la trascrizione live è messa da parte. ",
        P.el("button", { class: "sec mini", text: "Elimina l'importazione e torna alla trascrizione live", onclick: function () {
          if (!confirm("Eliminare i risultati importati dalla FICr per " + GARE[GARA] + "? Tornerà a valere la trascrizione live.")) return;
          P.op("salva_risultati", { gara: GARA, sostituisci: true, righe: [] }).then(function () { return carica(); }).then(function () { disegna($c()); });
        } })]));
      corpo.appendChild(cardImporta(lista)); corpo.appendChild(cardTabella(lista));
    } else {
      var live = P.el("div", { class: "card" }, [P.el("h2", { text: "Trascrizione live – " + GARE[GARA] }),
        P.el("p", { class: "lab", text: "Si copiano i dati ufficiali man mano che arrivano: ordine d'arrivo e numeri dai giudici, tempi dalla FICr. Ogni modifica si salva da sola ed è subito nella classifica live (se è visibile sul sito)." })]);
      var dentro = P.el("div"); live.appendChild(dentro); corpo.appendChild(live);
      OLCArriviLive.apri(dentro, GARA, lista, function () { carica().catch(function () {}); }).catch(function (e) { dentro.innerHTML = ""; dentro.appendChild(P.el("div", { class: "msg err", text: e.message })); });
      corpo.appendChild(cardImporta(lista));
    }
    corpo.appendChild(cardEsporta());
  }

  // ---------- pubblicazione ----------
  function cardSito() {
    var on = R.pubblici.indexOf(GARA) >= 0, def = R.definitivi.indexOf(GARA) >= 0, area = P.el("div");
    var c1 = P.el("input", { type: "checkbox" }), c2 = P.el("input", { type: "checkbox" });
    c1.checked = on; c2.checked = def;
    function salva() {
      var pub = R.pubblici.filter(function (g) { return g !== GARA; }), dd = R.definitivi.filter(function (g) { return g !== GARA; });
      if (c1.checked) pub.push(GARA); if (c2.checked) dd.push(GARA);
      c1.disabled = c2.disabled = true;
      P.op("pubblica", { pubblici: pub, definitivi: dd }).then(function () {
        R.pubblici = pub; R.definitivi = dd; c1.disabled = c2.disabled = false;
        P.msg(area, c1.checked ? "Risultati " + (c2.checked ? "definitivi" : "provvisori") + " visibili sul sito." : "Risultati nascosti dal sito.");
      }).catch(function (e) { c1.disabled = c2.disabled = false; P.msg(area, e.message, "err"); });
    }
    c1.addEventListener("change", salva); c2.addEventListener("change", salva);
    return P.el("div", { class: "card" }, [P.el("h2", { text: "Sul sito – " + GARE[GARA] }),
      P.el("div", { class: "azioni" }, [P.el("label", {}, [c1, " visibili nella pagina dei risultati live"]), P.el("label", {}, [c2, " risultati definitivi (altrimenti «provvisori»)"])]),
      P.el("p", { class: "lab", text: "La pagina pubblica si aggiorna da sola ogni 20 secondi." }), area]);
  }

  // ---------- otto: cronometro ----------
  function cardCrono(lista) {
    var part = lista.filter(function (x) { return x.start; }).length, acqua = lista.filter(function (x) { return x.start && !x.arrivo && !x.stato; }).length,
      arr = lista.filter(function (x) { return x.arrivo; }).length, senza = lista.filter(function (x) { return x.arrivo && !x.start; });
    var u = (D().impostazioni.pagina_url || "index.html").replace(/[^\/]*(\?.*)?$/, "") + "cronometro.html";
    var c = P.el("div", { class: "card" }, [P.el("h2", { text: "Cronometro degli Otto" }),
      P.el("div", { class: "numeri" }, [num("Con pettorale", lista.length), num("Partiti", part), num("In acqua", acqua), num("Arrivati", arr)]),
      P.el("p", { class: "lab", text: "I tempi arrivano dai telefoni del cronometro (partenza e arrivo). Questa pagina si aggiorna da sola ogni 10 secondi, finché non state modificando qualcosa." }),
      P.el("div", { class: "azioni" }, [P.el("a", { class: "btn sec", href: u, target: "_blank", rel: "noopener", text: "Apri il cronometro" })])]);
    var lib = R.arrivi_liberi || [];
    if (lib.length) c.appendChild(P.el("div", { class: "msg att", text: "Arrivi registrati senza pettorale: " + lib.map(function (x) { return ora(x.t); }).join(", ") + ". Assegnate il numero dal cronometro («Arrivi da assegnare»)." }));
    if ((R.arrivi_doppi || []).length) c.appendChild(P.el("div", { class: "msg err", text: "Pettorali con più arrivi (vale il primo): " + R.arrivi_doppi.join(", ") + ". Correggete dal cronometro con «Cambia n°»." }));
    if (senza.length) c.appendChild(P.el("div", { class: "msg att", text: "Arrivati senza partenza registrata: " + senza.map(function (x) { return x.p; }).join(", ") + ". Scrivete il tempo a mano o controllate il cronometro di riserva." }));
    return c;
  }
  function num(l, v) { return P.el("div", {}, [P.el("div", { class: "lab", text: l }), P.el("div", { class: "num", text: String(v) })]); }
  function D() { return P.D(); }

  // ---------- tabella dei risultati ----------
  function cardTabella(lista) {
    var otto = GARA === "8", card = P.el("div", { class: "card" }), area = P.el("div");
    card.appendChild(P.el("h2", { text: "Classifica " + GARE[GARA] }));
    card.appendChild(P.el("p", { class: "lab", text: otto
      ? "Il tempo è quello del cronometro, troncato ai decimi. Potete aggiungere secondi di penalità, segnare DNS, DNF o DSQ, o scrivere un tempo a mano (sostituisce quello del cronometro)."
      : "I tempi si importano dalla FICr qui sopra; qui potete correggere un tempo, segnare DNS, DNF o DSQ o aggiungere penalità." }));
    var tab = P.el("table", { class: "ris" }), tb = P.el("tbody");
    tab.appendChild(P.el("thead", {}, [P.el("tr", {}, [P.el("th", { text: "Pos." }), P.el("th", { text: "Pett." }), P.el("th", { text: otto || GARA === "pr3" ? "Equipaggio" : "Atleta" }),
      otto ? P.el("th", { class: "nasc-mob", text: "Start / arrivo" }) : null, otto ? P.el("th", { text: "Crono" }) : null,
      P.el("th", { text: otto ? "Tempo a mano" : "Tempo" }), P.el("th", { text: "Pen. (s)" }), P.el("th", { text: "Stato" }), P.el("th", { text: "Finale" }), P.el("th", { class: "nasc-mob", text: GARA === "1000" ? "Pos. cat." : "Cat." })])]));
    tab.appendChild(tb);
    var wrap = P.el("div", { class: "scorri" }, [tab]);
    card.appendChild(wrap);
    var salva = P.el("button", { text: "Salva le modifiche" });
    salva.addEventListener("click", function () {
      var righe = Object.keys(MOD).map(function (p) {
        var x = trova(lista, p), m = MOD[p];
        var man = m.hasOwnProperty("tempo") ? m.tempo : x.manuale_ms, st = m.hasOwnProperty("stato") ? m.stato : x.stato, pen = m.hasOwnProperty("pen") ? m.pen : x.penalita_s;
        return { pettorale: Number(p), tempo_ms: man == null ? "" : man, stato: st || "", penalita_s: pen || "", fonte: m.hasOwnProperty("tempo") ? "portale" : (x.fonte || "portale"), note: x.note || "" };
      });
      if (!righe.length) { P.msg(area, "Nessuna modifica da salvare.", "att"); return; }
      var errati = Object.keys(MOD).filter(function (p) { return MOD[p].errore; });
      if (errati.length) { P.msg(area, "Tempo non valido per il pettorale " + errati.join(", ") + ": scrivetelo come 23:45.6.", "err"); return; }
      salva.disabled = true;
      P.op("salva_risultati", { gara: GARA, righe: righe }).then(function () { MOD = {}; return carica(); })
        .then(function () { disegna($c()); avvisoInAlto("Risultati salvati."); })
        .catch(function (e) { salva.disabled = false; P.msg(area, e.message, "err"); });
    });
    card.appendChild(P.el("div", { class: "azioni" }, [salva, P.el("button", { class: "sec", text: "Annulla le modifiche", onclick: function () { MOD = {}; disegna($c()); } })]));
    card.appendChild(area);

    if (!lista.length) tb.appendChild(P.el("tr", {}, [P.el("td", { colspan: "10", class: "vuoto", text: "Nessuna barca con pettorale in questa gara." })]));
    lista.forEach(function (x) {
      var m = MOD[x.p] || {};
      var tIn = P.el("input", { type: "text", inputmode: "decimal", placeholder: otto ? "" : "mm:ss.d", style: "width:90px", value: m.hasOwnProperty("tempo") ? (m.testo != null ? m.testo : fmt(m.tempo, !otto)) : fmt(x.manuale_ms, !otto) });
      tIn.addEventListener("change", function () {
        var v = this.value.trim(), ms = v ? leggiTempo(v) : null;
        MOD[x.p] = MOD[x.p] || {}; MOD[x.p].tempo = ms; MOD[x.p].testo = v; MOD[x.p].errore = !!v && ms == null;
        this.classList.toggle("errore", MOD[x.p].errore); aggiornaBottone();
      });
      var pIn = P.el("input", { type: "number", min: "0", step: "1", style: "width:64px", value: m.hasOwnProperty("pen") ? (m.pen || "") : (x.penalita_s || "") });
      pIn.addEventListener("change", function () { MOD[x.p] = MOD[x.p] || {}; MOD[x.p].pen = Number(this.value) || 0; aggiornaBottone(); });
      var sSel = P.el("select", {}, STATI.map(function (s) { return P.el("option", { value: s, text: s || "—", selected: (m.hasOwnProperty("stato") ? m.stato : x.stato) === s }); }));
      sSel.addEventListener("change", function () { MOD[x.p] = MOD[x.p] || {}; MOD[x.p].stato = this.value; aggiornaBottone(); });
      var fin = x.stato ? P.el("b", { text: x.stato }) : x.tempo_ms != null ? P.el("b", { text: fmt(x.tempo_ms, !otto) }) : P.el("span", { class: "lab", text: otto && x.start && !x.arrivo ? "in acqua" : "—" });
      tb.appendChild(P.el("tr", { class: MOD[x.p] ? "mod" : "" }, [
        P.el("td", { text: x.pos_assoluta ? String(x.pos_assoluta) : "" }),
        P.el("td", {}, [P.el("b", { text: String(x.p) })]),
        P.el("td", {}, [P.el("b", { text: x.nome }), P.el("div", { class: "lab", text: (otto || GARA === "pr3" ? x.societa + " · " : x.societa + " · ") + catSesso(x) })]),
        otto ? P.el("td", { class: "nasc-mob lab", text: (x.start ? ora(x.start) : "—") + " / " + (x.arrivo ? ora(x.arrivo) : "—") }) : null,
        otto ? P.el("td", { text: x.crono_ms != null ? fmt(x.crono_ms) : (x.arrivo && !x.start ? "manca lo start" : "") }) : null,
        P.el("td", {}, [tIn]), P.el("td", {}, [pIn]), P.el("td", {}, [sSel]), P.el("td", {}, [fin]),
        P.el("td", { class: "nasc-mob", text: GARA === "1000" ? (x.pos_categoria ? x.pos_categoria + "° " + catSesso(x) : catSesso(x)) : P.catLabel(x.categoria) })]));
    });
    function aggiornaBottone() { var n = Object.keys(MOD).length; salva.textContent = "Salva le modifiche" + (n ? " (" + n + ")" : ""); }
    aggiornaBottone();
    return card;
  }
  function trova(lista, p) { for (var i = 0; i < lista.length; i++) if (String(lista[i].p) === String(p)) return lista[i]; return {}; }

  // ---------- importazione FICr ----------
  function cardImporta(lista) {
    var card = P.el("div", { class: "card" });
    card.appendChild(P.el("h2", { text: "Importa i risultati della FICr" }));
    card.appendChild(P.el("p", { class: "lab", text: "Quando avete il file ufficiale della FICr. L'importazione sostituisce la trascrizione live, che resta comunque salvata." }));
    card.appendChild(P.el("p", { class: "lab", text: "Copiate la classifica dal file della FICr (Excel, PDF o pagina web) e incollatela qui, una riga per barca, nell'ordine d'arrivo. Servono il pettorale e il tempo; chi non è arrivato può avere DNS, DNF o DSQ (vanno bene anche RIT, NP, SQ)." }));
    var ta = P.el("textarea", { rows: "8", style: "width:100%;font-family:ui-monospace,Consolas,monospace;font-size:.85rem", placeholder: "1\t101\tROSSI MARIO\tCANOTTIERI LAGO D'ORTA\t24:31.45\n2\t117\t…" });
    if (IMP && IMP.testo) ta.value = IMP.testo;
    var prev = P.el("div");
    card.appendChild(ta);
    card.appendChild(P.el("div", { class: "azioni" }, [P.el("button", { class: "sec", text: "Leggi", onclick: function () { IMP = analizza(ta.value, lista, null); anteprima(prev, lista); } })]));
    card.appendChild(prev);
    if (IMP) anteprima(prev, lista);
    return card;
  }
  var RE_T = /^\+?(?:\d{1,2}:)?\d{1,3}[:.'\u2019]\d{2}(?:[.,"]\d{1,3})?$/, RE_S = /^(DNS|DNF|DSQ|DQ|SQ|RIT|RIT\.|NP|N\.P\.|NC|ABS|SQUAL\.?)$/i;
  function statoFICr(s) { s = s.toUpperCase().replace(/\./g, ""); return /^(DNS|NP|ABS)$/.test(s) ? "DNS" : /^(DNF|RIT|NC)$/.test(s) ? "DNF" : "DSQ"; }
  function analizza(testo, lista, colonna) {
    var noti = {}; lista.forEach(function (x) { noti[x.p] = x; });
    var righe = String(testo || "").split(/\r?\n/).map(function (l) {
      var tok = l.indexOf("\t") >= 0 ? l.split("\t") : l.split(/\s+/);
      tok = tok.map(function (t) { return t.trim(); }).filter(String);
      var interi = [], tempi = [], stato = "";
      tok.forEach(function (t) {
        if (/^\d{1,4}$/.test(t)) interi.push(Number(t));
        else if (RE_T.test(t) && t.charAt(0) !== "+") tempi.push(t);
        else if (RE_S.test(t)) stato = statoFICr(t);
      });
      return { testo: l, interi: interi, tempi: tempi, stato: stato };
    }).filter(function (r) { return r.interi.length && (r.tempi.length || r.stato); });
    // in quale posizione, tra i numeri interi della riga, c'è il pettorale?
    var maxK = 0; righe.forEach(function (r) { maxK = Math.max(maxK, r.interi.length); });
    var punti = [];
    for (var k = 0; k < maxK; k++) {
      var visti = {}, buoni = 0, seq = 0;
      righe.forEach(function (r, i) { var v = r.interi[k]; if (v == null) return; if (noti[v] && !visti[v]) buoni++; visti[v] = 1; if (v === i + 1) seq++; });
      punti.push({ k: k, buoni: buoni, seq: seq });
    }
    punti.sort(function (a, b) { return b.buoni - a.buoni || a.seq - b.seq || a.k - b.k; });
    var col = colonna != null ? colonna : (punti.length ? punti[0].k : 0);
    var usati = {}, out = [], ignoti = [], doppi = [];
    righe.forEach(function (r) {
      var p = r.interi[col];
      if (p == null || !noti[p]) {   // riga diversa dalle altre (per esempio senza posizione): vale l'unico numero che è un pettorale
        var c = r.interi.filter(function (v) { return noti[v]; });
        if (c.length === 1) p = c[0];
      }
      if (p == null) return;
      if (!noti[p]) { ignoti.push(p); return; }
      if (usati[p]) { doppi.push(p); return; }
      usati[p] = 1;
      var ms = r.stato ? null : leggiTempo(r.tempi[IMP_T === "ultimo" ? r.tempi.length - 1 : 0]);
      out.push({ p: p, nome: noti[p].nome, tempo_ms: ms, stato: r.stato || (ms == null ? "?" : ""), testo: r.testo });
    });
    var mancanti = lista.filter(function (x) { return !usati[x.p]; });
    return { testo: testo, righe: out, ignoti: ignoti, doppi: doppi, mancanti: mancanti, colonna: col, colonne: maxK, lette: righe.length };
  }
  var IMP_T = "primo";
  function anteprima(box, lista) {
    box.innerHTML = "";
    if (!IMP.lette) { box.appendChild(P.el("div", { class: "msg err", text: "Non trovo righe con un numero e un tempo. Controllate di aver incollato la classifica." })); return; }
    var selCol = P.el("select", {}, Array.apply(null, { length: IMP.colonne }).map(function (_, k) { return P.el("option", { value: k, text: (k + 1) + "° numero della riga", selected: k === IMP.colonna }); }));
    selCol.addEventListener("change", function () { IMP = analizza(IMP.testo, lista, Number(this.value)); anteprima(box, lista); });
    var selT = P.el("select", {}, [P.el("option", { value: "primo", text: "il primo tempo della riga", selected: IMP_T === "primo" }), P.el("option", { value: "ultimo", text: "l'ultimo tempo della riga", selected: IMP_T === "ultimo" })]);
    selT.addEventListener("change", function () { IMP_T = this.value; IMP = analizza(IMP.testo, lista, IMP.colonna); anteprima(box, lista); });
    box.appendChild(P.el("div", { class: "azioni" }, [P.el("span", { class: "lab", text: "Il pettorale è il" }), selCol, P.el("span", { class: "lab", text: "· tempo:" }), selT]));
    var bad = IMP.righe.filter(function (r) { return r.stato === "?"; });
    if (IMP.ignoti.length) box.appendChild(P.el("div", { class: "msg att", text: "Pettorali non iscritti a questa gara (saltati): " + IMP.ignoti.join(", ") }));
    if (IMP.doppi.length) box.appendChild(P.el("div", { class: "msg att", text: "Pettorali ripetuti (tenuta la prima riga): " + IMP.doppi.join(", ") }));
    if (bad.length) box.appendChild(P.el("div", { class: "msg err", text: "Tempo non leggibile per: " + bad.map(function (r) { return r.p; }).join(", ") }));
    if (IMP.mancanti.length) box.appendChild(P.el("div", { class: "msg att", text: "Iscritti senza risultato (nel master FIC risulteranno DNS): " + IMP.mancanti.map(function (x) { return x.p + " " + x.nome; }).join(", ") }));
    var tab = P.el("table", {}, [P.el("thead", {}, [P.el("tr", {}, [P.el("th", { text: "#" }), P.el("th", { text: "Pett." }), P.el("th", { text: "Nel nostro elenco" }), P.el("th", { text: "Tempo" }), P.el("th", { class: "nasc-mob", text: "Riga incollata" })])])]);
    var tb = P.el("tbody");
    IMP.righe.forEach(function (r, i) {
      tb.appendChild(P.el("tr", {}, [P.el("td", { text: String(i + 1) }), P.el("td", {}, [P.el("b", { text: String(r.p) })]), P.el("td", { text: r.nome }),
        P.el("td", { text: r.stato ? (r.stato === "?" ? "??" : r.stato) : fmt(r.tempo_ms, true) }), P.el("td", { class: "nasc-mob lab", text: r.testo.slice(0, 90) })]));
    });
    tab.appendChild(tb); box.appendChild(P.el("div", { class: "scorri" }, [tab]));
    var area = P.el("div");
    var b = P.el("button", { text: "Importa " + IMP.righe.length + " risultati (sostituiscono quelli di questa gara)" });
    b.disabled = !IMP.righe.length || bad.length > 0;
    b.addEventListener("click", function () {
      if (!confirm("Importare " + IMP.righe.length + " risultati in " + GARE[GARA] + "? I risultati già presenti per questa gara verranno sostituiti.")) return;
      b.disabled = true;
      P.op("salva_risultati", { gara: GARA, sostituisci: true, righe: IMP.righe.map(function (r) { return { pettorale: r.p, tempo_ms: r.tempo_ms == null ? "" : r.tempo_ms, stato: r.stato, fonte: "FICr" }; }) })
        .then(function () { IMP = null; MOD = {}; return carica(); }).then(function () { disegna($c()); avvisoInAlto("Risultati importati."); })
        .catch(function (e) { b.disabled = false; P.msg(area, e.message, "err"); });
    });
    box.appendChild(P.el("div", { class: "azioni" }, [b, P.el("button", { class: "sec", text: "Annulla", onclick: function () { IMP = null; box.innerHTML = ""; } })]));
    box.appendChild(area);
  }

  // ---------- esportazioni ----------
  function cardEsporta() {
    return P.el("div", { class: "card" }, [P.el("h2", { text: "Esporta" }),
      P.el("p", { class: "lab", text: "Il master FIC con i risultati è nella scheda Esportazioni. Qui: le classifiche da stampare, il CSV e i file per le pagine d'archivio del sito (risultati.json, come per il 2026)." }),
      P.el("div", { class: "azioni" }, [P.el("button", { class: "sec", text: "Stampa questa classifica", onclick: function () { stampa(GARA); } }),
        P.el("button", { class: "sec", text: "Risultati di tutte le gare (CSV)", onclick: csvRisultati }),
        P.el("button", { class: "sec", text: "risultati.json per il sito", onclick: function () { config().then(function () { P.scarica("risultati.json", JSON.stringify(perSito(), null, 1), "application/json"); }); } })])]);
  }
  var FIRMA = "A cura di Patrizio Andreoli - Canottieri Lago d'Orta";
  function stampa(g) {
    var lista = R.risultati[g] || [], otto = g === "8";
    var h = "<h1>" + P.esc(D().impostazioni.titolo) + " – " + P.esc(GARE[g]) + "</h1><p class='p'>Classifica " + (R.definitivi.indexOf(g) >= 0 ? "definitiva" : "provvisoria") + " al " + new Date().toLocaleString("it-IT") + "</p>" +
      "<table><tr><th>Pos.</th>" + (g === "1000" ? "<th>Pos. cat.</th>" : "") + "<th>Pett.</th><th>" + (otto || g === "pr3" ? "Equipaggio" : "Atleta") + "</th><th>Società</th><th>Categoria</th><th class='r'>Tempo</th></tr>";
    lista.forEach(function (x) {
      if (x.libero) { h += "<tr><td>" + x.pos_assoluta + "</td>" + (g === "1000" ? "<td></td>" : "") + "<td></td><td colspan='3'><i>" + P.esc(x.nome) + "</i></td><td class='r'>" + (x.tempo_ms != null ? fmt(x.tempo_ms, true) : "") + "</td></tr>"; return; }
      h += "<tr><td>" + (x.pos_assoluta || "") + "</td>" + (g === "1000" ? "<td>" + (x.pos_categoria || "") + "</td>" : "") + "<td>" + x.p + "</td><td><b>" + P.esc(x.nome) + "</b>" +
        (otto || g === "pr3" ? "<div class='p'>" + P.esc((x.atleti || []).join(", ")) + "</div>" : "") + "</td><td>" + P.esc(x.societa) + "</td><td>" + P.esc(catSesso(x)) + "</td><td class='r'>" +
        (x.stato || (x.tempo_ms != null ? fmt(x.tempo_ms, !otto) + (x.penalita_s ? " <span class='p'>(+" + x.penalita_s + " s)</span>" : "") : "")) + "</td></tr>";
    });
    P.pagina("Classifica " + GARE[g], h + "</table>", FIRMA);
  }
  function csvRisultati() {
    var r = [["gara", "pos_assoluta", "pos_categoria", "pettorale", "nome", "atleti", "societa", "categoria", "sesso", "tempo", "tempo_ms", "penalita_s", "stato", "fonte"]];
    ORDINE.forEach(function (g) { (R.risultati[g] || []).forEach(function (x) { r.push([g, x.pos_assoluta || "", x.pos_categoria || "", x.p, x.nome, (x.atleti || []).join(", "), x.societa, P.catLabel(x.categoria), x.sesso, x.tempo_ms != null ? fmt(x.tempo_ms, g !== "8") : "", x.tempo_ms == null ? "" : x.tempo_ms, x.penalita_s || "", x.stato, x.fonte || (g === "8" ? "cronometro" : "")]); }); });
    P.scarica("risultati_" + D().impostazioni.edizione + ".csv", P.csv(r));
  }
  /** Stesso formato del risultati.json del sito 2026: solo gli arrivati, una riga per vogatore negli otto */
  function titolo(s) { return String(s || "").toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, function (m, a, b) { return a + b.toUpperCase(); }); }
  function perSito() {
    var at = D().atleti.filter(function (a) { return a.stato !== "annullata"; }), o = { arrivi_1x: [], arrivi_8p: [], arrivi_1000: [], arrivi_pr3: [] };
    var RANK = { S2: 1, JN: 2, GR: 3, CD: 1, AC: 2, B2: 3, B1: 4 };
    function rank(c) { return /^M[A-M]$/.test(c) ? 4 + "ABCDEFGHIJKLM".indexOf(c.charAt(1)) : (RANK[c] || 99); }
    function soc(a) { return a.societa + (a.nazione && a.nazione !== "ITA" ? " (" + a.nazione + ")" : ""); }
    [["1x", "arrivi_1x"], ["1000", "arrivi_1000"]].forEach(function (z) {
      (R.risultati[z[0]] || []).filter(function (x) { return x.tempo_ms != null && !x.libero; }).forEach(function (x) {
        var a = at.filter(function (q) { return q.gara === z[0] && Number(q.pettorale) === x.p; })[0] || {};
        o[z[1]].push({ pettorale: x.p, atleta: titolo(a.cognome) + " " + titolo(a.nome), societa: soc(a), bandiera: bandiera(a.nazione || "ITA"), categoria: P.catLabel(x.categoria),
          genere: x.sesso, categoria_rank: rank(x.categoria), tempo: fmt(Math.floor(x.tempo_ms / 100) * 100), pos_assoluta: x.pos_assoluta, pos_categoria: x.pos_categoria });
      });
    });
    var POSTI = { cox: 9 };
    [["8", "arrivi_8p"], ["pr3", "arrivi_pr3"]].forEach(function (z) {
      (R.risultati[z[0]] || []).filter(function (x) { return x.tempo_ms != null && !x.libero; }).forEach(function (x) {
        at.filter(function (q) { return q.gara === z[0] && Number(q.pettorale) === x.p; })
          .sort(function (a, b) { return (POSTI[a.posto] || Number(a.posto)) - (POSTI[b.posto] || Number(b.posto)); })
          .forEach(function (a) {
            o[z[1]].push({ equipaggio: x.nome, pettorale: x.p, posto: a.posto === "cox" ? "tim." : String(a.posto), atleta: titolo(a.cognome) + " " + titolo(a.nome), societa: soc(a), bandiera: bandiera(a.nazione || "ITA"),
              categoria: P.catLabel(x.categoria), genere_equipaggio: z[0] === "8" ? (x.sesso === "O" ? "Mix" : x.sesso) : "", pos_assoluta: x.pos_assoluta, pos_categoria: x.pos_categoria, tempo: fmt(x.tempo_ms, z[0] !== "8") });
          });
      });
    });
    return o;
  }

  // ---------- trofei ----------
  var ORD = ["Primo", "Secondo", "Terzo"], ORD_F = ["Prima", "Seconda", "Terza"];
  function trofei() {
    var anno = Number(D().impostazioni.edizione), T = { anno: anno, aggiornato: new Date().toLocaleString("it-IT"), otto: [], singoli: [] };
    var eq = (R.risultati["8"] || []).filter(function (x) { return x.pos_assoluta && !x.libero; });
    function e8(x) { return { equipaggio: x.nome, societa: x.societa, tempo: fmt(x.tempo_ms), categoria: P.catLabel(x.categoria) }; }
    if (eq.length) {
      T.otto.push({ trofeo: "Trofeo DI-BI", criterio: "Primo equipaggio assoluto", vincitori: [e8(eq[0])] });
      T.otto.push({ trofeo: "Trofeo FRANCO FORNARA", criterio: "Primo equipaggio della categoria Master", vincitori: eq.filter(function (x) { return x.categoria === "VT"; }).slice(0, 1).map(e8) });
    }
    var s = (R.risultati["1x"] || []).filter(function (x) { return x.pos_assoluta && !x.libero; });
    function at(x, posto) { var v = { nome: x.nome, societa: x.societa, tempo: fmt(Math.floor(x.tempo_ms / 100) * 100), categoria: P.catLabel(x.categoria), pos_assoluta: x.pos_assoluta }; if (posto) v.posto = posto; return v; }
    if (s.length) {
      var M = s.filter(function (x) { return x.sesso === "M"; }), F = s.filter(function (x) { return x.sesso === "F"; });
      T.singoli.push({ trofeo: "Trofeo Perenne “Don Angelo Villa”", criterio: "Primo assoluto maschile e prima assoluta femminile", vincitori: M.slice(0, 1).concat(F.slice(0, 1)).map(function (x) { return at(x); }) });
      T.singoli.push({ trofeo: "Trofei commemorativi – assoluti maschili", criterio: "Primi tre assoluti", vincitori: M.slice(0, 3).map(function (x, i) { return at(x, ORD[i]); }) });
      T.singoli.push({ trofeo: "Trofei commemorativi – assolute femminili", criterio: "Prime tre assolute", vincitori: F.slice(0, 3).map(function (x, i) { return at(x, ORD_F[i]); }) });
      var pari = anno % 2 === 0, g = pari ? "F" : "M";
      T.singoli.push({ trofeo: "Trofeo MASSIMO FORNI", criterio: pari ? "Prima assoluta Master Femminile" : "Primo assoluto Master Maschile",
        vincitori: s.filter(function (x) { return x.sesso === g && /^M[A-M]$/.test(x.categoria); }).slice(0, 1).map(function (x) { return at(x); }) });
      [["JN", "Under 19"], ["GR", "Under 17"]].forEach(function (c) {
        [["M", "maschile", ORD], ["F", "femminile", ORD_F]].forEach(function (z) {
          T.singoli.push({ trofeo: "Trofei " + c[1] + " " + z[1], criterio: "Primi tre della categoria",
            vincitori: s.filter(function (x) { return x.categoria === c[0] && x.sesso === z[0]; }).slice(0, 3).map(function (x, i) { return at(x, z[2][i]); }) });
        });
      });
    }
    // Trofeo Adami: società con più partecipanti contando tutte le gare (otto con timoniere, singoli, giovanili, PR3ii);
    // chi è iscritto a due gare conta due volte. A parità di presenze vale il numero di atleti diversi.
    var cont = {}, pers = {};
    D().atleti.forEach(function (a) {
      if (a.stato === "annullata") return;
      var k = a.societa + (a.nazione && a.nazione !== "ITA" ? " (" + a.nazione + ")" : "");
      cont[k] = (cont[k] || 0) + 1;
      (pers[k] = pers[k] || {})[(a.cognome + "|" + a.nome + "|" + (a.nascita || a.anno)).toLowerCase()] = 1;
    });
    var ks = Object.keys(cont);
    if (ks.length) {
      var np = function (k) { return Object.keys(pers[k]).length; };
      var cl = ks.sort(function (a, b) { return cont[b] - cont[a] || np(b) - np(a) || a.localeCompare(b); });
      var v = function (k) { return { societa: k, iscritti: cont[k], atleti: np(k) }; };
      T.singoli.push({ trofeo: "Trofeo GIORGIO ADAMI", criterio: "Società con il maggior numero di partecipanti, contando tutte le gare",
        vincitori: cl.filter(function (k) { return cont[k] === cont[cl[0]] && np(k) === np(cl[0]); }).map(v),
        classifica: cl.slice(0, 5).map(v) });
    }
    return T;
  }
  function riga(v) {
    if (v.equipaggio) return "<b>" + P.esc(v.equipaggio) + "</b> – " + P.esc(v.societa) + " <span class='t'>" + v.tempo + "</span>";
    if (v.iscritti != null) return "<b>" + P.esc(v.societa) + "</b> – " + v.iscritti + " partecipanti" + (v.atleti != null && v.atleti !== v.iscritti ? " (" + v.atleti + " atleti)" : "");
    return (v.posto ? v.posto + ": " : "") + "<b>" + P.esc(v.nome) + "</b> – " + P.esc(v.societa) + " <span class='t'>" + v.tempo + "</span>";
  }
  function htmlTrofei(T) {
    function blocco(titolo, quando, lista) {
      var h = "<h2>" + titolo + "</h2><p class='q'>" + quando + "</p>";
      if (!lista.length) return h + "<p class='p'><i>Classifica non ancora disponibile.</i></p>";
      lista.forEach(function (t) {
        var vv = t.vincitori.map(function (v) { return "<li>" + riga(v) + "</li>"; }).join("") || "<li><i>nessun avente diritto</i></li>";
        var extra = t.classifica && t.classifica.length > t.vincitori.length ? "<p class='n'>Seguono: " + t.classifica.slice(t.vincitori.length).map(function (c) { return P.esc(c.societa) + " (" + c.iscritti + ")"; }).join(", ") + "</p>" : "";
        h += "<div class='tr'><h3>" + P.esc(t.trofeo) + "</h3><p class='c'>" + P.esc(t.criterio) + "</p><ul>" + vv + "</ul>" + extra + "</div>";
      });
      return h;
    }
    return "<style>.q{margin:0 0 8px;color:#555}.tr{break-inside:avoid;margin:10px 0}h3{font-size:12pt;margin:0}.c{margin:0;color:#555;font-style:italic}ul{margin:4px 0;padding-left:20px}.t{color:#555;font-variant-numeric:tabular-nums}.n{margin:2px 0 0;color:#555;font-size:10pt}</style>" +
      "<h1>" + P.esc(D().impostazioni.titolo) + " – Vincitori dei trofei</h1><p class='p'>Elenco per la premiazione, dalle classifiche del " + T.aggiornato + ".</p>" +
      blocco("Orta Lake Eights Challenge (8+)", "Premiazione del sabato", T.otto) + blocco("Italian Sculling Challenge (1x)", "Premiazione della domenica", T.singoli);
  }
  function vTrofei(corpo) {
    var T = trofei();
    var nonDef = ["8", "1x"].filter(function (g) { return R.definitivi.indexOf(g) < 0; });
    var c = P.el("div", { class: "card" }, [P.el("h2", { text: "Trofei e premiazione" }),
      P.el("p", { class: "lab", text: "Calcolati dalle classifiche attuali. I Master che gareggiano Senior non concorrono ai trofei Master; il Trofeo Adami conta i partecipanti di tutte le gare (chi fa due gare conta due volte)." })]);
    if (nonDef.length) c.appendChild(P.el("div", { class: "msg att", text: "Classifiche non ancora segnate come definitive: " + nonDef.map(function (g) { return GARE[g]; }).join(", ") + ". I nomi possono ancora cambiare." }));
    var box = P.el("div", { class: "trofei" }); box.innerHTML = htmlTrofei(T).replace(/<h1>.*?<\/p>/, "");
    c.appendChild(box);
    c.appendChild(P.el("div", { class: "azioni" }, [P.el("button", { text: "Stampa per la premiazione", onclick: function () { P.pagina("Premiazione trofei " + T.anno, htmlTrofei(T), FIRMA); } }),
      P.el("button", { class: "sec", text: "trofei.json per il sito", onclick: function () { P.scarica("trofei.json", JSON.stringify(T, null, 1), "application/json"); } })]));
    corpo.appendChild(c);
  }

  window.OLCRisultati = {
    init: function (portale) { P = portale; if (window.OLCArriviLive) OLCArriviLive.init({ op: portale.op, el: portale.el, fmt: fmt, leggiTempo: leggiTempo, catSesso: catSesso }); },
    vista: vista, ferma: fermaAuto,
    perArchivio: function (k) { return carica().then(function () { return config(); }).then(function () { return k === "trofei" ? trofei() : perSito(); }); },
    nonDefinitive: function () { return ["8", "1x", "1000", "pr3"].filter(function (g) { return (R.risultati[g] || []).length && R.definitivi.indexOf(g) < 0; }).map(function (g) { return GARE[g]; }); },
    perMaster: function () {   // risultati nel formato di OLCMaster.costruisci, in ordine di classifica
      return carica().then(function () {
        var o = {}, c = 0;
        ORDINE.forEach(function (g) { (R.risultati[g] || []).forEach(function (x) { if (!x.libero && (x.tempo_ms != null || x.stato)) { c++; (o[g] = o[g] || []).push({ p: x.p, tempo_ms: x.tempo_ms, stato: x.stato }); } }); });
        return c ? o : null;
      });
    },
    _prova: { leggiTempo: leggiTempo, fmt: fmt, analizza: function (t, l, c) { return analizza(t, l, c); }, trofei: function (r, d) { R = r; var dd = P; P = { D: function () { return d; }, catLabel: dd ? dd.catLabel : function (c) { return c; } }; try { return trofei(); } finally { P = dd; } } }
  };
})();
