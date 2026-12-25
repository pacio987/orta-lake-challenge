// Noleggio dei singoli (pagina di Stefano): sul "tavolo" i cartellini gialli degli atleti che hanno chiesto un singolo
// e quelli azzurri delle barche. Si trascina una barca sopra un atleta (o si tocca la barca e poi l'atleta) e la coppia resta "spillata".
// Ogni abbinamento va subito nel Foglio: lì si aggiornano la quota (+30 €) e la mail di conferma.
(function () {
  "use strict";
  var API = window.OLC_API;
  var GARE = { "8": "Otto 6000 m", "1x": "Singoli 6000 m", "1000": "Giovanili 1000 m", "pr3": "PR3ii 1000 m" };
  var ORDINE_GARE = ["8", "1x", "1000", "pr3"];
  var CAT = { S2: "Senior", JN: "Under 19", GR: "Under 17", UN: "Universitari", VT: "Master", CD: "Cadetti", AC: "Allievi C", B2: "Allievi B2", B1: "Allievi B1", PR3: "PR3ii" };
  var K_PW = "olc_nol", K_NOME = "olc_nol_nome", K_DATI = "olc_nol_dati", K_NOME_ORG = "olc_nol_nome_org", K_NO_ORG = "olc_nol_no_portale";
  // MODO "org": aperta da chi è già entrato nel portale degli organizzatori sullo stesso browser (stessa password, nessuna richiesta)
  var MODO = "";
  var KEY = null, NOME = "", D = null, VISTA = "tavolo", SCELTO = null, OCCUPATO = false, AVVISO = null, CERCA = "", GARA_I = "";

  // ---------- utilità ----------
  function $(s) { return document.querySelector(s); }
  function el(tag, at, figli) {
    var e = document.createElement(tag);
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
  function leggi(k, d) { try { var x = JSON.parse(localStorage.getItem(k) || "null"); return x == null ? d : x; } catch (e) { return d; } }
  function scrivi(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function post(corpo) { return fetch(API, { method: "POST", body: JSON.stringify(corpo) }).then(function (r) { return r.json(); }); }
  function catLabel(c) { return /^M[A-M]$/.test(c) ? "Master " + c.charAt(1) : (CAT[c] || c || ""); }
  function data(iso) { if (!iso) return ""; var d = String(iso).slice(0, 10).split("-"); return d.length === 3 ? d[2] + "/" + d[1] + "/" + d[0] : ""; }
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
  function num(v) { if (v === "" || v == null) return null; var n = Number(String(v).replace(",", ".")); return isNaN(n) ? null : n; }

  // ---------- dati derivati ----------
  function barca(id) { return (D.barche || []).filter(function (b) { return b.id === String(id); })[0]; }
  function iscr(codice) { return (D.iscrizioni || []).filter(function (i) { return i.codice === codice; })[0] || {}; }
  function richieste(stato) { return (D.richieste || []).filter(function (r) { return stato === "attesa" ? !r.stato : r.stato === stato; }).sort(ordina); }
  function ordina(a, b) { return (a.cognome + " " + a.nome).localeCompare(b.cognome + " " + b.nome, "it"); }
  function occupate() { var o = {}; (D.richieste || []).forEach(function (r) { if (r.stato === "assegnata" && r.barca_id) o[r.barca_id] = r; }); return o; }
  function barcheLibere() { var o = occupate(); return (D.barche || []).filter(function (b) { return !o[b.id]; }).sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome), "it"); }); }
  // true = dentro la fascia, false = fuori, null = non si può dire
  function inFascia(r, b) {
    var p = num(r.peso), mn = num(b.peso_min), mx = num(b.peso_max);
    if (p === null || (mn === null && mx === null)) return null;
    return (mn === null || p >= mn) && (mx === null || p <= mx);
  }
  function fasciaTesto(b) {
    var mn = num(b.peso_min), mx = num(b.peso_max);
    if (mn !== null && mx !== null) return mn + "–" + mx + " kg";
    if (mn !== null) return "da " + mn + " kg"; if (mx !== null) return "fino a " + mx + " kg";
    return "";
  }

  // ---------- chiamate ----------
  function chiama(op, extra) {
    if (OCCUPATO) return Promise.resolve();
    OCCUPATO = true; AVVISO = { tipo: "att", testo: "Salvo nel Foglio…" }; disegna();
    var corpo = { azione: "noleggio", chiave: KEY, nome: NOME, op: op };
    Object.keys(extra || {}).forEach(function (k) { corpo[k] = extra[k]; });
    return post(corpo).then(function (r) {
      OCCUPATO = false;
      if (!r.ok) throw new Error(r.errore || "Errore");
      D = r; salva(); AVVISO = { tipo: "ok", testo: "Salvato." }; SCELTO = null; disegna();
      setTimeout(function () { if (AVVISO && AVVISO.tipo === "ok") { AVVISO = null; disegna(); } }, 2500);
    }).catch(function (e) {
      OCCUPATO = false;
      AVVISO = { tipo: "err", testo: /fetch|network|Failed/i.test(String(e.message)) ? "Nessuna connessione: non ho salvato. Riprova tra poco." : String(e.message).replace(/^Error:\s*/, "") };
      disegna();
    });
  }
  function salva() { scrivi(K_DATI, { api: API, d: D, modo: MODO }); }

  // ---------- abbinare ----------
  function abbina(chiave, barcaId) {
    var r = (D.richieste || []).filter(function (x) { return x.chiave === chiave; })[0], b = barca(barcaId);
    if (!r || !b) return;
    var f = inFascia(r, b);
    if (f === false && !confirm(r.cognome + " " + r.nome + " pesa " + r.peso + " kg, fuori dalla fascia di \"" + b.nome + "\" (" + fasciaTesto(b) + ").\nAbbinare lo stesso?")) { SCELTO = null; disegna(); return; }
    chiama("assegna", { richiesta: chiave, barca_id: barcaId });
  }
  function tocca(tipo, id) {
    if (OCCUPATO) return;
    if (SCELTO && SCELTO.tipo === tipo && SCELTO.id === id) SCELTO = null;
    else if (SCELTO && SCELTO.tipo !== tipo) { var k = tipo === "persona" ? id : SCELTO.id, b = tipo === "barca" ? id : SCELTO.id; SCELTO = null; abbina(k, b); return; }
    else SCELTO = { tipo: tipo, id: id };
    disegna();
  }
  function trascinabile(card, tipo, id) {
    card.setAttribute("draggable", "true");
    card.addEventListener("dragstart", function (e) { e.dataTransfer.setData("text/plain", tipo + "|" + id); e.dataTransfer.effectAllowed = "link"; SCELTO = { tipo: tipo, id: id }; evidenzia(); });
    card.addEventListener("dragend", function () { document.querySelectorAll(".sopra").forEach(function (x) { x.classList.remove("sopra"); }); });
    card.addEventListener("dragover", function (e) { if (SCELTO && SCELTO.tipo !== tipo) { e.preventDefault(); card.classList.add("sopra"); } });
    card.addEventListener("dragleave", function () { card.classList.remove("sopra"); });
    card.addEventListener("drop", function (e) {
      e.preventDefault(); card.classList.remove("sopra");
      var x = String(e.dataTransfer.getData("text/plain") || "").split("|");
      if (x.length < 2 || x[0] === tipo) return;
      SCELTO = null; abbina(tipo === "persona" ? id : x.slice(1).join("|"), tipo === "barca" ? id : x.slice(1).join("|"));
    });
    card.addEventListener("click", function (e) { if (e.target.closest("button, a")) return; tocca(tipo, id); });
  }
  // con una barca (o un atleta) in mano, gli altri cartellini si colorano: verde = peso nella fascia, giallo = fuori
  function evidenzia() {
    document.querySelectorAll(".tavolo .postit").forEach(function (c) {
      c.classList.remove("scelto", "adatto", "fuori");
      if (!SCELTO) return;
      if (c.dataset.tipo === SCELTO.tipo) { if (c.dataset.id === SCELTO.id) c.classList.add("scelto"); return; }
      var r = c.dataset.tipo === "persona" ? rich(c.dataset.id) : rich(SCELTO.id), b = c.dataset.tipo === "barca" ? barca(c.dataset.id) : barca(SCELTO.id);
      var f = r && b ? inFascia(r, b) : null;
      if (f === true) c.classList.add("adatto"); else if (f === false) c.classList.add("fuori");
    });
  }
  function richiestaDi(a) { return (D.richieste || []).filter(function (x) { return x.codice === a.codice && norm(x.cognome + " " + x.nome) === norm(a.cognome + " " + a.nome); })[0]; }
  function rich(k) { return (D.richieste || []).filter(function (x) { return x.chiave === k; })[0]; }

  // ---------- cartellini ----------
  function righePersona(r) {
    var i = iscr(r.codice), out = [];
    out.push(el("div", { class: "r" }, [catLabel(r.categoria) + " · " + (r.sesso === "F" ? "F" : "M") + " · " + (r.anno || "")]));
    out.push(el("div", { class: "r" }, [r.societa + (r.nazione && r.nazione !== "ITA" ? " (" + r.nazione + ")" : "")]));
    out.push(el("div", { class: "r" }, [el("b", { text: (r.peso ? r.peso + " kg" : "peso ?") }), " · " + (r.altezza ? r.altezza + " cm" : "altezza ?")]));
    if (r.esperienza) out.push(el("div", { class: "r", text: "Esperienza: " + r.esperienza }));
    if (r.scarpe) out.push(el("div", { class: "r", text: (/proprie/.test(r.scarpe) ? "Porta le sue scarpe" : "Scarpe della barca") + (r.misura ? ", n. " + r.misura : "") }));
    if (r.preferenze) out.push(el("div", { class: "r" }, [el("i", { text: "«" + r.preferenze + "»" })]));
    if (i.email) out.push(el("div", { class: "r lab" }, ["Ref. ", el("a", { href: "mailto:" + i.email + "?subject=" + encodeURIComponent("Orta Lake Challenge – singolo a noleggio (" + r.cognome + " " + r.nome + ")"), text: r.ref || i.email })]));
    return out;
  }
  function cartPersona(r, azioni) {
    return el("div", { class: "postit persona" + (r.stato === "non disponibile" ? " nd" : ""), "data-tipo": "persona", "data-id": r.chiave }, [
      r.pettorale !== "" && r.pettorale != null ? el("span", { class: "pett", text: "#" + r.pettorale }) : null,
      el("div", { class: "t", text: r.cognome + " " + r.nome }), r.invitato ? el("div", { class: "r lab", text: "invitato" }) : r.manuale ? el("div", { class: "r lab", text: "aggiunto a mano" }) : null,
      r.offerto ? el("div", { class: "r" }, [el("span", { class: "fascia ok", text: "barca offerta dal Comitato" })]) : null].concat(righePersona(r), [azioni ? el("div", { class: "az" }, azioni) : null]));
  }
  function cartBarca(b, r, azioni) {
    var f = r ? inFascia(r, b) : null, ft = fasciaTesto(b);
    return el("div", { class: "postit barca", "data-tipo": "barca", "data-id": b.id }, [
      el("div", { class: "t", text: b.nome }),
      b.costruttore ? el("div", { class: "r", text: b.costruttore }) : null,
      ft ? el("div", { class: "r" }, [el("span", { class: "fascia" + (f === true ? " ok" : f === false ? " no" : ""), text: ft })]) : el("div", { class: "r lab", text: "fascia di peso non indicata" }),
      b.presta ? el("div", { class: "r", text: "Presta: " + b.presta }) : null,
      b.regolazioni ? el("div", { class: "r", text: "Regolazioni: " + b.regolazioni }) : null,
      b.note ? el("div", { class: "r" }, [el("i", { text: b.note })]) : null,
      azioni ? el("div", { class: "az" }, azioni) : null]);
  }

  // ---------- vista: tavolo ----------
  function vistaTavolo(v) {
    var I = D.impostazioni || {}, att = richieste("attesa"), ass = richieste("assegnata"), nd = richieste("non disponibile"), lib = barcheLibere();
    var entro = I.noleggio_entro, chiuse = entro && new Date().toISOString().slice(0, 10) > entro;
    v.appendChild(el("div", { class: "grid" }, [
      tile("Richieste", (D.richieste || []).length), tile("Da abbinare", att.length), tile("Abbinati", ass.length), tile("Non disponibile", nd.length),
      tile("Barche", (D.barche || []).length), tile("Barche libere", lib.length)]));
    v.appendChild(el("p", { class: "aiuto" }, [
      entro ? (chiuse ? "Le richieste dal modulo si sono chiuse il " + data(entro) + ". " : "Gli atleti possono chiedere un singolo fino al " + data(entro) + ". ") : "",
      "Il noleggio costa " + (I.quota || 30) + " €: si aggiunge alla quota dell'iscrizione solo quando l'atleta ha una barca; la mail di conferma parte quando tutto è pagato. Un \"non disponibile\" toglie la richiesta dalla quota."]));
    (D.orfani || []).forEach(function (o) {
      var b = barca(o.barca_id);
      v.appendChild(el("div", { class: "msg att", text: "Attenzione: " + o.atleta + " (" + o.codice + ") non chiede più il singolo, ma aveva la barca " + (b ? "\"" + b.nome + "\"" : o.barca_id) + ". La barca è tornata libera." }));
    });
    if (AVVISO) v.appendChild(el("div", { class: "msg " + AVVISO.tipo, text: AVVISO.testo }));
    v.appendChild(el("div", { class: "riga noprint", style: "margin-bottom:10px" }, [
      el("button", { onclick: function () { dlgBarca(null); }, text: "+ Aggiungi barca" }),
      el("button", { onclick: dlgScegli, text: "+ Aggiungi atleta" }),
      el("button", { class: "sec", onclick: importa, text: "Importa elenco barche (Excel o CSV)" }),
      el("button", { class: "sec", onclick: stampa, text: "Stampa abbinamenti" }),
      el("span", { class: "spazio" }),
      el("button", { class: "sec", onclick: aggiorna, text: "Aggiorna" })]));

    v.appendChild(el("p", { class: "aiuto", text: SCELTO
      ? (SCELTO.tipo === "barca" ? "Barca in mano: tocca l'atleta a cui darla (verde = peso nella fascia, giallo = fuori). Tocca di nuovo la barca per lasciarla." : "Atleta scelto: tocca la barca da dargli (verde = peso nella fascia, giallo = fuori).")
      : "Trascina una barca sopra un atleta, oppure tocca la barca e poi l'atleta." }));
    var tav = el("div", { class: "tavolo" });
    var cp = el("div", { class: "mucchio" }), cb = el("div", { class: "mucchio" });
    att.forEach(function (r) {
      var c = cartPersona(r, pulsantiPersona(r, [el("button", { class: "mini", onclick: function () { dlgNonDisp(r); }, text: "Non disponibile" })]));
      trascinabile(c, "persona", r.chiave); cp.appendChild(c);
    });
    if (!att.length) cp.appendChild(el("div", { class: "vuoto", text: (D.richieste || []).length ? "Tutte le richieste hanno una risposta." : "Ancora nessuna richiesta dal modulo." }));
    lib.forEach(function (b) {
      var c = cartBarca(b, SCELTO && SCELTO.tipo === "persona" ? rich(SCELTO.id) : null, [el("button", { class: "mini", onclick: function () { dlgBarca(b); }, text: "Modifica" })]);
      trascinabile(c, "barca", b.id); cb.appendChild(c);
    });
    if (!lib.length) cb.appendChild(el("div", { class: "vuoto", text: (D.barche || []).length ? "Tutte le barche sono assegnate." : "Nessuna barca: aggiungile a mano o importa l'elenco quando arriva." }));
    tav.appendChild(el("div", { class: "colonna" }, [el("h3", { text: "Atleti da abbinare (" + att.length + ")" }), cp]));
    tav.appendChild(el("div", { class: "colonna" }, [el("h3", { text: "Barche libere (" + lib.length + ")" }), cb]));
    v.appendChild(tav);

    var cc = el("div", { class: "coppie" });
    ass.forEach(function (r) {
      var b = barca(r.barca_id) || { id: r.barca_id, nome: "(barca eliminata)" };
      var pp = cartPersona(r, pulsantiPersona(r, [])), bb = cartBarca(b, r, [
        el("button", { class: "mini", onclick: function () { if (confirm("Staccare \"" + b.nome + "\" da " + r.cognome + " " + r.nome + "?\nI " + ((D.impostazioni || {}).quota || 30) + " € escono dalla quota e la richiesta torna da abbinare.")) chiama("stacca", { richiesta: r.chiave }); }, text: "Stacca" }),
        el("button", { class: "mini", onclick: function () { dlgBarca(b); }, text: "Modifica barca" })]);
      bb.appendChild(el("span", { class: "spilla" }));
      cc.appendChild(el("div", { class: "coppia" }, [pp, bb]));
    });
    v.appendChild(el("div", { class: "card", style: "margin-top:12px" }, [el("h3", { text: "Abbinati (" + ass.length + ")" }),
      ass.length ? cc : el("div", { class: "vuoto", text: "Ancora nessun abbinamento." })]));
    if (nd.length) {
      var cn = el("div", { class: "mucchio" });
      nd.forEach(function (r) {
        var c = cartPersona(r, pulsantiPersona(r, [el("button", { class: "mini", onclick: function () { chiama("esito", { richiesta: r.chiave, valore: "" }); }, text: "Rimetti da abbinare" })]));
        if (r.nota) c.insertBefore(el("div", { class: "r" }, [el("b", { text: "Nota: " }), r.nota]), c.querySelector(".az"));
        cn.appendChild(c);
      });
      v.appendChild(el("div", { class: "card" }, [el("h3", { text: "Non disponibile (" + nd.length + ")" }), cn]));
    }
  }
  function pulsantiPersona(r, prima) {
    var l = prima.concat([el("button", { class: "mini", onclick: function () { dlgAtleta(r, null); }, text: "Dati" })]);
    if (!r.quota_offerta) l.push(el("button", { class: "mini", onclick: function () {
      var q = (D.impostazioni || {}).quota || 30;
      if (confirm(r.offerto ? "La barca di " + r.cognome + " " + r.nome + " torna a pagamento (" + q + " €)?" : "Offrire la barca a " + r.cognome + " " + r.nome + "? Il noleggio non costerà nulla (invece di " + q + " €).")) chiama("offri", { richiesta: r.chiave, valore: !r.offerto });
    }, text: r.offerto ? "A pagamento" : "Offri la barca" }));
    if (r.manuale && r.stato !== "assegnata") l.push(el("button", { class: "mini", onclick: function () {
      if (confirm("Togliere " + r.cognome + " " + r.nome + " dal noleggio?")) chiama("togli", { richiesta: r.chiave });
    }, text: "Togli" }));
    return l;
  }
  function tile(t, n) { return el("div", { class: "card", style: "margin:0" }, [el("div", { class: "lab", text: t }), el("div", { class: "num", text: n })]); }

  // ---------- finestre ----------
  function apriDlg(figli) { var d = $("#dlg"); d.innerHTML = ""; figli.forEach(function (f) { if (f) d.appendChild(f); }); if (!d.open) d.showModal(); return d; }
  function chiudiDlg() { $("#dlg").close(); }
  function dlgNonDisp(r) {
    var t = el("textarea", { rows: "3", placeholder: "Es. nessuna barca adatta al peso; proposta alternativa…" });
    apriDlg([el("h2", { text: "Nessun singolo per " + r.cognome + " " + r.nome }),
      el("p", { class: "aiuto", text: "La richiesta esce dalla quota e la conferma dell'iscrizione può partire senza il noleggio. La nota resta nel Foglio, solo per gli organizzatori." }),
      el("label", {}, ["Nota (facoltativa)", t]),
      el("div", { class: "riga" }, [el("button", { onclick: function () { chiudiDlg(); chiama("esito", { richiesta: r.chiave, valore: "non disponibile", nota: t.value.trim() }); }, text: "Segna non disponibile" }),
        el("button", { class: "sec", onclick: chiudiDlg, text: "Annulla" })])]);
  }
  // dati dell'atleta per il noleggio: r = richiesta esistente (correzione), a = atleta iscritto da aggiungere
  var ESP = ["meno di 2 anni", "da 2 a 5 anni", "più di 5 anni"], SCARPE = [["scarpe della barca", "scarpe della barca"], ["scarpe proprie da fissare", "porta le sue scarpe"]];
  function dlgAtleta(r, a) {
    var x = r || {}, chi = r || a, campi = {};
    function c(k, lab, tipo) { var i = el("input", { type: tipo || "text", inputmode: tipo === "number" ? "decimal" : null }); i.value = x[k] == null ? "" : x[k]; campi[k] = i; return el("label", {}, [lab, i]); }
    function sel(k, lab, opz) {
      var s2 = el("select", {}, [el("option", { value: "", text: "—" })].concat(opz.map(function (o) { var v = o.push ? o[0] : o; return el("option", { value: v, selected: x[k] === v, text: o.push ? o[1] : o }); })));
      campi[k] = s2; return el("label", {}, [lab, s2]);
    }
    apriDlg([el("h2", { text: (r ? "Dati di " : "Aggiungi al noleggio ") + chi.cognome + " " + chi.nome }),
      el("p", { class: "aiuto", text: r ? (r.manuale ? "Atleta aggiunto a mano." : "Dati arrivati dal modulo: correggili se l'atleta ti ha detto altro.")
        : (chi.societa || "") + " · " + catLabel(chi.categoria) + " · iscrizione " + chi.codice + ". I " + ((D.impostazioni || {}).quota || 30) + " € si aggiungono alla sua quota quando gli assegni la barca; finché la richiesta è aperta la conferma dell'iscrizione aspetta. L'atleta non riceve avvisi: diglielo tu." }),
      el("div", { class: "due" }, [c("peso", "Peso (kg)", "number"), c("altezza", "Altezza (cm)", "number")]),
      el("div", { class: "due" }, [sel("esperienza", "Esperienza in singolo", ESP), sel("scarpe", "Scarpe", SCARPE)]),
      el("div", { class: "due" }, [c("misura", "Misura delle scarpe (EU)"), c("preferenze", "Preferenze sul modello")]),
      el("div", { class: "riga" }, [
        el("button", { onclick: function () {
          var o = {}; Object.keys(campi).forEach(function (k) { o[k] = campi[k].value.trim(); });
          chiudiDlg();
          if (r) chiama("dati_atleta", { richiesta: r.chiave, atleta: o });
          else chiama("aggiungi", { codice: a.codice, cognome: a.cognome, nome: a.nome, atleta: o });
        }, text: r ? "Salva" : "Aggiungi al tavolo" }),
        el("button", { class: "sec", onclick: chiudiDlg, text: "Annulla" })])]);
  }
  // scelta di un atleta già iscritto al singolo 6000 m che non ha chiesto la barca
  function singoliSenza() {
    return (D.atleti || []).filter(function (a) { return a.gara === "1x" && !richiestaDi(a); })
      .sort(function (a, b) { return (a.cognome + " " + a.nome).localeCompare(b.cognome + " " + b.nome, "it"); });
  }
  function dlgScegli() {
    var tutti = singoliSenza(), q = el("input", { type: "search", placeholder: "Cognome, nome, società o pettorale" }), lista = el("div", { style: "max-height:50vh;overflow:auto;margin-top:8px" });
    function disegnaLista() {
      var t = norm(q.value), vis = tutti.filter(function (a) { return !t || norm([a.cognome, a.nome, a.societa, a.pettorale, a.nazione].join(" ")).indexOf(t) >= 0; });
      lista.innerHTML = "";
      if (!tutti.length) { lista.appendChild(el("div", { class: "vuoto", text: "Tutti gli iscritti al singolo 6000 m sono già sul tavolo." })); return; }
      vis.slice(0, 60).forEach(function (a) {
        lista.appendChild(el("div", { class: "riga", style: "border-bottom:1px solid #e6ece9;padding:6px 0" }, [
          el("div", { style: "flex:1" }, [el("b", { text: a.cognome + " " + a.nome }), (a.pettorale !== "" && a.pettorale != null ? " #" + a.pettorale : ""),
            el("div", { class: "lab", text: catLabel(a.categoria) + " · " + (a.sesso === "F" ? "F" : "M") + " · " + a.anno + " · " + a.societa + (a.nazione && a.nazione !== "ITA" ? " (" + a.nazione + ")" : "") + " · iscrizione " + a.codice + (iscr(a.codice).ref ? " di " + iscr(a.codice).ref : "") })]),
          el("button", { class: "mini", onclick: function () { dlgAtleta(null, a); }, text: "Scegli" })]));
      });
      if (!vis.length) lista.appendChild(el("div", { class: "vuoto", text: "Nessuno con questo nome tra gli iscritti al singolo 6000 m." }));
    }
    q.addEventListener("input", disegnaLista);
    apriDlg([el("h2", { text: "Aggiungi un atleta al noleggio" }),
      el("p", { class: "aiuto", text: "Solo tra gli iscritti al singolo 6000 m che non hanno chiesto la barca nel modulo (" + tutti.length + ")." }),
      q, lista, el("div", { class: "riga", style: "margin-top:10px" }, [el("button", { class: "sec", onclick: chiudiDlg, text: "Annulla" })])]);
    disegnaLista(); q.focus();
  }
  function dlgBarca(b) {
    var x = b || {}, campi = {};
    function c(k, lab, tipo) {
      var i = tipo === "area" ? el("textarea", { rows: "2" }) : el("input", { type: tipo || "text", inputmode: tipo === "number" ? "decimal" : null });
      i.value = x[k] == null ? "" : x[k]; campi[k] = i; return el("label", {}, [lab, i]);
    }
    var occ = b && occupate()[b.id];
    apriDlg([el("h2", { text: b ? "Modifica barca" : "Nuova barca" }),
      c("nome", "Nome o modello *"), c("costruttore", "Costruttore"),
      el("div", { class: "due" }, [c("peso_min", "Peso minimo (kg)", "number"), c("peso_max", "Peso massimo (kg)", "number")]),
      c("presta", "Chi la presta"), c("regolazioni", "Regolazioni", "area"), c("note", "Note", "area"),
      el("div", { class: "riga" }, [
        el("button", { onclick: function () {
          var o = { id: x.id || "" }; Object.keys(campi).forEach(function (k) { o[k] = campi[k].value.trim(); });
          if (!o.nome) { campi.nome.focus(); return; }
          chiudiDlg(); chiama("barca_salva", { barca: o });
        }, text: "Salva" }),
        el("button", { class: "sec", onclick: chiudiDlg, text: "Annulla" }),
        el("span", { class: "spazio" }),
        b ? el("button", { class: "rosso", disabled: !!occ, title: occ ? "Prima staccala da " + occ.cognome + " " + occ.nome : null, onclick: function () {
          if (confirm("Eliminare la barca \"" + b.nome + "\" dall'elenco?")) { chiudiDlg(); chiama("barca_elimina", { id: b.id }); }
        }, text: "Elimina" }) : null])]);
  }

  // ---------- importazione dell'elenco barche ----------
  var COLONNE = [
    ["nome", /^(nome|barca|modello|imbarcazione|boat|name)/],
    ["costruttore", /(costrutt|cantiere|marca|produtt|builder|make)/],
    ["peso_min", /(peso.*min|min.*peso|kg.*min|min.*kg|weight.*min)/],
    ["peso_max", /(peso.*max|max.*peso|kg.*max|max.*kg|weight.*max)/],
    ["peso", /(peso|fascia|kg|weight)/],
    ["presta", /(presta|propriet|societ|club|owner|di chi)/],
    ["regolazioni", /(regolaz|setting|rigging|attacchi)/],
    ["note", /(note|osserv|comment)/]];
  function caricaXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise(function (ok, ko) {
      var s = el("script", { src: "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js" });
      s.onload = ok; s.onerror = function () { ko(new Error("Non riesco a caricare il lettore dei file Excel: controlla la connessione.")); };
      document.head.appendChild(s);
    });
  }
  function importa() {
    var inp = el("input", { type: "file", accept: ".xlsx,.xls,.ods,.csv,.txt" });
    inp.addEventListener("change", function () {
      var f = inp.files[0]; if (!f) return;
      caricaXlsx().then(function () { return f.arrayBuffer(); }).then(function (buf) {
        var wb = XLSX.read(buf, { type: "array" }), ws = wb.Sheets[wb.SheetNames[0]];
        var righe = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false }).filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
        anteprima(leggiBarche(righe), f.name);
      }).catch(function (e) { AVVISO = { tipo: "err", testo: e.message }; disegna(); });
    });
    inp.click();
  }
  function leggiBarche(righe) {
    if (!righe.length) return { barche: [], mappa: {} };
    var testa = righe[0].map(function (h) { return norm(h); }), mappa = {}, usate = {};
    COLONNE.forEach(function (c) {
      for (var i = 0; i < testa.length; i++) if (!usate[i] && c[1].test(testa[i])) { mappa[c[0]] = i; usate[i] = 1; break; }
    });
    if (mappa.nome === undefined) { mappa.nome = 0; righe = [null].concat(righe); }   // senza intestazione: la prima colonna è il nome
    var esistenti = {}; (D.barche || []).forEach(function (b) { esistenti[norm(b.nome)] = b.id; });
    var out = righe.slice(1).map(function (r) {
      function v(k) { return mappa[k] === undefined ? "" : String(r[mappa[k]] == null ? "" : r[mappa[k]]).trim(); }
      var b = { nome: v("nome"), costruttore: v("costruttore"), peso_min: v("peso_min"), peso_max: v("peso_max"), presta: v("presta"), regolazioni: v("regolazioni"), note: v("note") };
      var p = v("peso").match(/(\d+(?:[.,]\d+)?)\s*(?:-|–|\/|a|÷)\s*(\d+(?:[.,]\d+)?)/);
      if (p && !b.peso_min && !b.peso_max) { b.peso_min = p[1].replace(",", "."); b.peso_max = p[2].replace(",", "."); }
      else if (v("peso") && !b.peso_min && !b.peso_max) b.note = (b.note ? b.note + " · " : "") + "peso: " + v("peso");
      ["peso_min", "peso_max"].forEach(function (k) { var m = String(b[k]).match(/\d+(?:[.,]\d+)?/); b[k] = m ? m[0].replace(",", ".") : ""; });
      b.id = esistenti[norm(b.nome)] || "";
      // barca già in elenco: le caselle vuote del file non cancellano quello che c'era
      var g = b.id ? barca(b.id) : null;
      if (g) Object.keys(b).forEach(function (k) { if (b[k] === "" && g[k] != null && g[k] !== "") b[k] = String(g[k]); });
      return b;
    }).filter(function (b) { return b.nome; });
    return { barche: out, mappa: mappa };
  }
  function anteprima(x, nome) {
    var nuove = x.barche.filter(function (b) { return !b.id; }).length, agg = x.barche.length - nuove;
    var nomiCol = { nome: "nome", costruttore: "costruttore", peso_min: "peso min", peso_max: "peso max", peso: "fascia di peso", presta: "chi la presta", regolazioni: "regolazioni", note: "note" };
    var trovate = Object.keys(x.mappa).map(function (k) { return nomiCol[k]; }).join(", ");
    var tb = el("tbody", {}, x.barche.slice(0, 40).map(function (b) {
      return el("tr", {}, [el("td", { text: b.nome }), el("td", { text: b.costruttore }), el("td", { text: fasciaTesto(b) }), el("td", { text: b.presta }), el("td", { text: b.id ? "aggiorna" : "nuova" })]);
    }));
    apriDlg([el("h2", { text: "Importa " + nome }),
      x.barche.length ? el("p", { class: "aiuto", text: x.barche.length + " barche (" + nuove + " nuove, " + agg + " già in elenco da aggiornare). Colonne riconosciute: " + (trovate || "nessuna") + "." })
        : el("div", { class: "msg err", text: "Nel file non trovo barche: serve almeno una colonna col nome o il modello." }),
      x.barche.length ? el("div", { class: "scroll" }, [el("table", {}, [el("thead", {}, [el("tr", {}, ["Nome", "Costruttore", "Fascia", "Presta", ""].map(function (h) { return el("th", { text: h }); }))]), tb])]) : null,
      x.barche.length > 40 ? el("p", { class: "lab", text: "…e altre " + (x.barche.length - 40) + "." }) : null,
      el("div", { class: "riga", style: "margin-top:10px" }, [
        x.barche.length ? el("button", { onclick: function () { chiudiDlg(); chiama("importa", { barche: x.barche }); }, text: "Importa" }) : null,
        el("button", { class: "sec", onclick: chiudiDlg, text: "Annulla" })])]);
  }

  // ---------- stampa ----------
  function stampa() {
    var s = $("#stampa"), I = D.impostazioni || {}; s.innerHTML = "";
    var ass = richieste("assegnata").sort(function (a, b) { return (Number(a.pettorale) || 9999) - (Number(b.pettorale) || 9999) || ordina(a, b); });
    s.appendChild(el("h1", { text: (I.titolo || "Orta Lake Challenge") + " – singoli a noleggio" }));
    s.appendChild(el("p", { text: "Aggiornato al " + new Date().toLocaleString("it-IT") }));
    s.appendChild(el("table", {}, [el("thead", {}, [el("tr", {}, ["Pett.", "Atleta", "Cat.", "Peso / alt.", "Scarpe", "Barca", "Fascia", "Presta", "Regolazioni / note"].map(function (h) { return el("th", { text: h }); }))]),
      el("tbody", {}, ass.map(function (r) {
        var b = barca(r.barca_id) || {};
        return el("tr", {}, [el("td", { text: r.pettorale }), el("td", { text: r.cognome + " " + r.nome + " – " + r.societa }), el("td", { text: catLabel(r.categoria) }),
          el("td", { text: (r.peso || "?") + " kg / " + (r.altezza || "?") + " cm" }), el("td", { text: (/proprie/.test(r.scarpe) ? "sue" : "barca") + (r.misura ? " n. " + r.misura : "") }),
          el("td", { text: (b.nome || "") + (b.costruttore ? " (" + b.costruttore + ")" : "") }), el("td", { text: fasciaTesto(b) }), el("td", { text: b.presta || "" }),
          el("td", { text: [b.regolazioni, b.note].filter(Boolean).join(" · ") })]);
      }))]));
    var att = richieste("attesa"), nd = richieste("non disponibile");
    if (att.length) s.appendChild(el("p", { text: "Ancora da abbinare: " + att.map(function (r) { return r.cognome + " " + r.nome; }).join(", ") + "." }));
    if (nd.length) s.appendChild(el("p", { text: "Non disponibile: " + nd.map(function (r) { return r.cognome + " " + r.nome; }).join(", ") + "." }));
    window.print();
  }

  // ---------- vista: iscritti ----------
  function vistaIscritti(v) {
    var tutti = (D.atleti || []).slice().sort(function (a, b) {
      return ORDINE_GARE.indexOf(a.gara) - ORDINE_GARE.indexOf(b.gara) || (Number(a.pettorale) || 9999) - (Number(b.pettorale) || 9999) || (a.cognome + a.nome).localeCompare(b.cognome + b.nome, "it");
    });
    var q = norm(CERCA), vis = tutti.filter(function (a) {
      if (GARA_I && a.gara !== GARA_I) return false;
      return !q || norm([a.cognome, a.nome, a.societa, a.equipaggio, a.pettorale, a.nazione].join(" ")).indexOf(q) >= 0;
    });
    var nIsc = (D.iscrizioni || []).length, per = {}; tutti.forEach(function (a) { per[a.gara] = (per[a.gara] || 0) + 1; });
    v.appendChild(el("div", { class: "grid" }, [tile("Iscrizioni", nIsc), tile("Atleti", tutti.length)].concat(ORDINE_GARE.filter(function (g) { return per[g]; }).map(function (g) { return tile(GARE[g], per[g]); }))));
    var cerca = el("input", { type: "search", placeholder: "Cerca per cognome, società, equipaggio o pettorale", value: CERCA });
    cerca.addEventListener("input", function () { CERCA = cerca.value; var p = cerca.selectionStart; disegna(); var n = document.querySelector("#v-iscritti input[type=search]"); if (n) { n.focus(); n.setSelectionRange(p, p); } });
    var sel = el("select", { onchange: function () { GARA_I = this.value; disegna(); } }, [el("option", { value: "", text: "Tutte le gare" })].concat(ORDINE_GARE.map(function (g) { return el("option", { value: g, selected: GARA_I === g, text: GARE[g] }); })));
    v.appendChild(el("div", { class: "card" }, [el("div", { class: "riga" }, [el("div", { style: "flex:1;min-width:220px" }, [cerca]), sel]),
      el("div", { class: "lab", style: "margin-top:6px", text: vis.length + " su " + tutti.length }),
      el("div", { class: "scroll" }, [el("table", {}, [
        el("thead", {}, [el("tr", {}, ["Pett.", "Atleta", "Anno", "Cat.", "Gara", "Società", ""].map(function (h) { return el("th", { text: h }); }))]),
        el("tbody", {}, vis.slice(0, 400).map(function (a) {
          var r = a.gara === "1x" ? richiestaDi(a) : null;
          var bd = r ? (r.stato === "assegnata" ? el("span", { class: "badge ok", text: "noleggio: " + ((barca(r.barca_id) || {}).nome || "sì") }) : r.stato === "non disponibile" ? el("span", { class: "badge no", text: "noleggio: no" }) : el("span", { class: "badge att", text: "chiede noleggio" }))
            : a.gara === "1x" ? el("button", { class: "mini sec", onclick: function () { dlgAtleta(null, a); }, text: "Aggiungi al noleggio" }) : null;
          var inv = iscr(a.codice).invitato;
          return el("tr", {}, [el("td", { class: "n", text: a.pettorale }), el("td", {}, [a.cognome + " " + a.nome + " (" + (a.sesso === "F" ? "F" : "M") + ")", inv ? " " : null, inv ? el("span", { class: "badge ok", text: "invitato" }) : null, a.gara !== "1x" && a.equipaggio ? el("div", { class: "lab", text: a.equipaggio + (a.posto ? " · " + (a.posto === "T" ? "timoniere" : "posto " + a.posto) : "") }) : null]),
            el("td", { text: a.anno }), el("td", { text: catLabel(a.categoria) }), el("td", { text: GARE[a.gara] || a.gara }), el("td", { text: a.societa + (a.nazione && a.nazione !== "ITA" ? " (" + a.nazione + ")" : "") }), el("td", {}, [bd])]);
        }))])]),
      vis.length > 400 ? el("p", { class: "lab", text: "Mostro i primi 400: affina la ricerca." }) : null]));
  }

  // ---------- vista: invitati ----------
  function apriModulo(token) { window.open("index.html?invito=1&lang=it" + (token ? "&t=" + encodeURIComponent(token) : ""), "_blank"); }
  function vistaInvitati(v) {
    var inv = (D.iscrizioni || []).filter(function (i) { return i.invitato; }).sort(function (a, b) { return String(b.creata || "").localeCompare(String(a.creata || "")); });
    v.appendChild(el("div", { class: "card" }, [
      el("p", { class: "aiuto", text: "I campioni invitati li iscrivete tu o l'organizzazione: il modulo è quello normale, ma non parte nessuna mail, si può usare anche a iscrizioni chiuse e la quota si può offrire (0 €, barca compresa). Se l'invitato vuole un singolo a noleggio, spunta la casella nel modulo oppure aggiungilo dal tavolo." }),
      el("div", { class: "riga" }, [el("button", { onclick: function () { apriModulo(""); }, text: "+ Iscrivi un invitato" }), el("span", { class: "spazio" }),
        el("button", { class: "sec", onclick: aggiorna, text: "Aggiorna" })]),
      el("p", { class: "lab", text: "Il modulo si apre in un'altra scheda: quando torni qui, l'elenco si aggiorna da solo." })]));
    if (!inv.length) { v.appendChild(el("div", { class: "card" }, [el("div", { class: "vuoto", text: "Ancora nessun invitato." })])); return; }
    inv.forEach(function (i) {
      var at = (D.atleti || []).filter(function (a) { return a.codice === i.codice; }), per = {};
      at.forEach(function (a) { var k = a.gara + "|" + (a.gara === "1x" || a.gara === "1000" ? a.cognome + a.nome : a.equipaggio); (per[k] = per[k] || []).push(a); });
      v.appendChild(el("div", { class: "card invit" }, [
        el("h3", {}, [el("span", { text: i.codice + " · " + i.ref }), i.offerta ? el("span", { class: "badge ok", text: "quota offerta" }) : el("span", { class: "badge " + (i.versato >= i.quota && i.quota > 0 ? "ok" : "att"), text: i.versato >= i.quota && i.quota > 0 ? "pagata" : "da versare " + Math.max(0, i.quota - i.versato) + " €" })]),
        el("div", { class: "lab", text: i.societa + (i.nazione && i.nazione !== "ITA" ? " (" + i.nazione + ")" : "") + " · iscritto da " + i.invitato + (i.invitato_il ? " il " + data(i.invitato_il) : "") }),
        el("ul", {}, Object.keys(per).map(function (k) {
          var l = per[k], a = l[0], r = a.gara === "1x" ? richiestaDi(a) : null;
          return el("li", {}, [(GARE[a.gara] || a.gara) + " – " + catLabel(a.categoria) + ": ", a.gara === "8" || a.gara === "pr3" ? (a.equipaggio ? "«" + a.equipaggio + "» " : "") + l.length + " atleti" : a.cognome + " " + a.nome,
            r ? " · " + (r.stato === "assegnata" ? "barca " + ((barca(r.barca_id) || {}).nome || "") : r.stato === "non disponibile" ? "nessuna barca" : "chiede un singolo") : ""]);
        })),
        el("div", { class: "riga", style: "margin-top:8px" }, [el("button", { class: "sec mini", onclick: function () { apriModulo(i.token); }, text: "Correggi nel modulo" })])]));
    });
  }

  // ---------- disegno e accesso ----------
  function disegna() {
    if (!D) return;
    $("#sub").textContent = ((D.impostazioni || {}).titolo || "Orta Lake Challenge");
    document.querySelectorAll("#tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.t === VISTA); });
    ["tavolo", "iscritti", "invitati"].forEach(function (t) { var s = $("#v-" + t); s.hidden = t !== VISTA; if (t === VISTA) { s.innerHTML = ""; ({ tavolo: vistaTavolo, iscritti: vistaIscritti, invitati: vistaInvitati })[t](s); } });
    if (VISTA === "tavolo") evidenzia();
  }
  function aggiorna() {
    return post({ azione: "noleggio", op: "dati", chiave: KEY, nome: NOME }).then(function (r) {
      if (!r.ok) throw new Error(r.errore || "Errore");
      D = r; salva(); if (AVVISO && AVVISO.tipo === "err") AVVISO = null; disegna();
    });
  }
  function apri() {
    $("#login").hidden = true; $("#tabs").hidden = false; $("#esci").hidden = false; $("#chi").hidden = false; $("#chi").textContent = NOME; disegna();
  }
  function entra(pw, nome, daPortale) {
    KEY = pw; NOME = nome; MODO = daPortale ? "org" : "";
    var salvati = leggi(K_DATI, null);
    if (salvati && salvati.api === API && salvati.d && (daPortale ? salvati.modo === "org" : salvati.modo !== "org" && leggi(K_PW, null) === pw)) { D = salvati.d; apri(); }
    return aggiorna().then(function () { if (!daPortale) { scrivi(K_PW, pw); scrivi(K_NOME, nome); } apri(); }).catch(function (e) {
      var m = String(e.message).replace(/^Error:\s*/, "");
      if (/Password|tentativi/i.test(m)) {
        KEY = null; D = null; MODO = ""; if (!daPortale) scrivi(K_PW, null); scrivi(K_DATI, null);
        $("#tabs").hidden = true; $("#esci").hidden = true; $("#chi").hidden = true; $("#v-tavolo").hidden = true; $("#v-iscritti").hidden = true; $("#v-invitati").hidden = true;
        $("#login").hidden = false; $("#login-msg").innerHTML = ""; $("#login-msg").appendChild(el("div", { class: "msg err", text: m }));
      } else if (D) { AVVISO = { tipo: "err", testo: "Nessuna connessione: vedi i dati dell'ultima apertura e non puoi salvare." }; disegna(); }
      else { $("#login").hidden = false; $("#login-msg").innerHTML = ""; $("#login-msg").appendChild(el("div", { class: "msg err", text: "Non riesco a collegarmi al Foglio: riprova tra poco." })); }
    });
  }
  document.addEventListener("DOMContentLoaded", function () {
    if (!API) { $("#login-msg").appendChild(el("div", { class: "msg err", text: "Manca l'indirizzo dello script (config.js)." })); return; }
    $("#nome").value = leggi(K_NOME, "") || "Stefano";
    document.querySelectorAll("#tabs button").forEach(function (b) { b.addEventListener("click", function () { VISTA = b.dataset.t; SCELTO = null; disegna(); }); });
    $("#entra").addEventListener("click", function () {
      var n = $("#nome").value.trim(), p = $("#pw").value;
      if (!n) { alert("Scrivi il tuo nome."); return; }
      if (p) entra(p, n);
    });
    $("#pw").addEventListener("keydown", function (e) { if (e.key === "Enter") $("#entra").click(); });
    $("#esci").addEventListener("click", function () {
      if (MODO === "org") { try { sessionStorage.setItem(K_NO_ORG, "1"); } catch (e) {} } else scrivi(K_PW, null);
      scrivi(K_DATI, null); location.reload();
    });
    $("#chi").addEventListener("click", function () { var n = prompt("Il tuo nome:", NOME); if (n && n.trim()) { NOME = n.trim(); scrivi(MODO === "org" ? K_NOME_ORG : K_NOME, NOME); $("#chi").textContent = NOME; } });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && SCELTO) { SCELTO = null; disegna(); } });
    document.addEventListener("visibilitychange", function () { if (KEY && document.visibilityState === "visible" && !OCCUPATO && !$("#dlg").open) aggiorna().catch(function () {}); });
    var k = leggi(K_PW, null), n = leggi(K_NOME, ""), org = null, no = null;
    try { org = localStorage.getItem("olc_org"); no = sessionStorage.getItem(K_NO_ORG); } catch (e) {}
    if (k && n) { $("#login").hidden = true; entra(k, n); }
    else if (org && !no) { $("#login").hidden = true; entra(org, leggi(K_NOME_ORG, "") || "Patrizio", true); }
  });
  window.OLCNoleggio = { _prova: { leggiBarche: function (r) { return leggiBarche(r); }, inFascia: inFascia, setD: function (d) { D = d; } } };
})();
