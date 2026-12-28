/* Orta Lake Challenge – portale di controllo delle iscrizioni (solo organizzatori).
   Legge e modifica il Foglio tramite lo script (window.OLC_API), con la password del portale. */
(function () {
  "use strict";
  var API = window.OLC_API || "";
  // INCORPORA: la pagina dentro un'altra (pagina del Presidente) mostra una sola scheda, senza intestazione.
  // SOLA: Stefano, con la password del noleggio: vede le iscrizioni ma non le cambia
  var INCORPORA = new URLSearchParams(location.search).get("incorpora") || "", SOLA = false;
  var KEY = null, D = null, VISTA = INCORPORA || "cruscotto", APERTE = {}, FILTRO = { testo: "", tipo: "tutte", gara: "" }, GARA_P = "1x", PETT_MOD = {}, BLOC_MOD = {};

  var GARE = { "1x": "Singoli 6000 m", "8": "Otto 6000 m", "1000": "Giovanili 1000 m", "pr3": "PR3ii 1000 m" };
  var ORDINE_GARE = ["1x", "8", "1000", "pr3"];
  var CAT = { S2: "Senior", JN: "Under 19", GR: "Under 17", UN: "Universitari", VT: "Master", CD: "Cadetti", AC: "Allievi C", B2: "Allievi B2", B1: "Allievi B1", PR3: "PR3ii" };
  var SESSO8 = { M: "maschile", F: "femminile", O: "misto" };

  // ---------- utilità ----------
  function $(s) { return document.querySelector(s); }
  function el(tag, attrs, figli) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === "text") e.textContent = v;
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else if (k === "class") e.className = v;
      else if (v === true) e.setAttribute(k, "");
      else if (v !== false && v != null) e.setAttribute(k, v);
    });
    (figli || []).forEach(function (f) { if (f != null && f !== false) e.appendChild(typeof f === "string" || typeof f === "number" ? document.createTextNode(String(f)) : f); });
    return e;
  }
  function euro(n) { return (Math.round(Number(n || 0) * 100) / 100).toLocaleString("it-IT") + " €"; }
  function data(iso) { if (!iso) return ""; var d = new Date(iso); if (isNaN(d)) return String(iso).slice(0, 10); return d.toLocaleDateString("it-IT"); }
  function dataOra(iso) { var d = new Date(iso); if (isNaN(d)) return String(iso || ""); return d.toLocaleDateString("it-IT") + " " + d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }); }
  function catLabel(c) { return /^M[A-M]$/.test(c) ? "Master " + c.charAt(1) : (CAT[c] || c || ""); }
  function scarica(nome, testo, tipo) {
    var b = new Blob([testo], { type: tipo || "text/csv;charset=utf-8" }), a = el("a", { href: URL.createObjectURL(b), download: nome });
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function csv(righe) {
    return "﻿" + righe.map(function (r) { return r.map(function (v) { v = v == null ? "" : String(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(";"); }).join("\r\n");
  }
  function msg(dove, testo, tipo) { var m = el("div", { class: "msg " + (tipo || "ok"), text: testo }); dove.appendChild(m); setTimeout(function () { m.remove(); }, 6000); return m; }

  function post(corpo) {
    return fetch(API, { method: "POST", body: JSON.stringify(corpo) }).then(function (r) { return r.json(); });
  }
  function op(nome, extra) {
    var c = { azione: "admin", chiave: KEY, op: nome };
    Object.keys(extra || {}).forEach(function (k) { c[k] = extra[k]; });
    return post(c).then(function (r) { if (!r.ok) throw new Error(r.errore || "Errore"); return r; });
  }

  // ---------- dati derivati ----------
  function barche() {   // una voce per barca, dalle righe della scheda Atleti
    var m = {}, lista = [];
    D.atleti.forEach(function (a) {
      var b = m[a.barca_id];
      if (!b) { b = m[a.barca_id] = { id: a.barca_id, codice: a.codice, gara: a.gara, equipaggio: a.equipaggio, categoria: a.categoria, barca: a.barca, sesso: a.sesso_equipaggio, pettorale: a.pettorale, stato: a.stato, atleti: [] }; lista.push(b); }
      b.atleti.push(a);
    });
    return lista;
  }
  /** Medaglie per la premiazione, dagli iscritti (Bando, punto 11): I, II e III grado ai primi tre di ogni categoria,
      maschile e femminile; una per atleta nei singoli e nei 1000 m, 9 per otto (8 vogatori + cox), 5 per PR3ii (4 + cox).
      Negli otto i misti stanno nei maschili, tranne nei Master, dove la categoria MIX ha il suo podio. */
  var ORD_CAT = ["S2", "JN", "GR", "UN", "VT", "MA", "MB", "MC", "MD", "ME", "MF", "MG", "MH", "MI", "ML", "MM", "CD", "AC", "B2", "B1", "PR3"];
  function medaglie() {
    var gruppi = {}, PER = { "1x": 1, "1000": 1, "8": 9, "pr3": 5 };
    barche().forEach(function (b) {
      if (b.stato === "annullata" || !PER[b.gara]) return;
      var sx = b.gara === "pr3" ? "" : b.gara === "8" ? (b.sesso === "O" && b.categoria !== "VT" ? "M" : b.sesso) : (b.atleti[0] || {}).sesso;
      var k = b.gara + "|" + b.categoria + "|" + sx;
      (gruppi[k] = gruppi[k] || { gara: b.gara, categoria: b.categoria, sesso: sx, n: 0, per: PER[b.gara] }).n++;
    });
    var righe = Object.keys(gruppi).map(function (k) { var x = gruppi[k], p = Math.min(3, x.n); x.oro = p >= 1 ? x.per : 0; x.argento = p >= 2 ? x.per : 0; x.bronzo = p >= 3 ? x.per : 0; return x; })
      .sort(function (a, b) { return ORDINE_GARE.indexOf(a.gara) - ORDINE_GARE.indexOf(b.gara) || ORD_CAT.indexOf(a.categoria) - ORD_CAT.indexOf(b.categoria) || "MFO".indexOf(a.sesso) - "MFO".indexOf(b.sesso); });
    // tre premiazioni con medaglie diverse: Otto, Singoli 6000 m, Giovani (1000 m) e PR3ii
    var z = function () { return { oro: 0, argento: 0, bronzo: 0 }; }, tot = z(), otto = z(), singoli = z(), giovani = z();
    righe.forEach(function (x) { var t2 = x.gara === "8" ? otto : x.gara === "1x" ? singoli : giovani; ["oro", "argento", "bronzo"].forEach(function (k) { tot[k] += x[k]; t2[k] += x[k]; }); });
    return { righe: righe, tot: tot, otto: otto, singoli: singoli, giovani: giovani };
  }
  function stampaMedaglie() {
    var M = medaglie(), SX = { M: "maschile", F: "femminile", O: "MIX" }, html = "<h1>" + esc(D.impostazioni.titolo) + " – Medaglie per la premiazione</h1>" +
      "<p>Dagli iscritti al " + esc(dataOra(D.adesso)) + ". I, II e III grado ai primi tre di ogni categoria; una medaglia per atleta nei singoli e nei 1000 m, 9 per otto (8 vogatori + cox), 5 per PR3ii (4 + cox). " +
      "Negli otto i misti sono contati nei maschili, tranne nei Master (categoria MIX). Nei 1000 m e nel PR3ii a ogni medaglia si aggiunge un gadget.</p>" +
      "<table><tr><th>Gara</th><th>Categoria</th><th>Iscritti</th><th>I grado</th><th>II grado</th><th>III grado</th></tr>";
    M.righe.forEach(function (x) {
      html += "<tr><td>" + esc(GARE[x.gara]) + "</td><td>" + esc(catLabel(x.categoria) + (SX[x.sesso] ? " " + SX[x.sesso] : "")) + "</td><td>" + x.n + "</td><td>" + x.oro + "</td><td>" + x.argento + "</td><td>" + x.bronzo + "</td></tr>";
    });
    html += "<tr><th colspan='3'>Medaglie «Otto»</th><th>" + M.otto.oro + "</th><th>" + M.otto.argento + "</th><th>" + M.otto.bronzo + "</th></tr>" +
      "<tr><th colspan='3'>Medaglie «Singoli» (6000 m)</th><th>" + M.singoli.oro + "</th><th>" + M.singoli.argento + "</th><th>" + M.singoli.bronzo + "</th></tr>" +
      "<tr><th colspan='3'>Medaglie «Giovani e PR3ii» (1000 m)</th><th>" + M.giovani.oro + "</th><th>" + M.giovani.argento + "</th><th>" + M.giovani.bronzo + "</th></tr>" +
      "<tr><th colspan='3'>Totale</th><th>" + M.tot.oro + "</th><th>" + M.tot.argento + "</th><th>" + M.tot.bronzo + "</th></tr></table>" +
      "<p><b>In tutto " + (M.tot.oro + M.tot.argento + M.tot.bronzo) + " medaglie.</b> Il numero cambia finché arrivano iscrizioni o annullamenti: va rifatto dopo la chiusura.</p>";
    pagina("Medaglie", html);
  }
  function iscr(codice) { for (var i = 0; i < D.iscrizioni.length; i++) if (D.iscrizioni[i].codice === codice) return D.iscrizioni[i]; return null; }
  function residuo(i) { return Math.max(0, (i.quota || 0) - (i.versato || 0)); }
  function statoPag(i) {
    if (i.stato === "annullata") return ["annullata", ""];
    if (i.quota > 0 && i.versato >= i.quota) return ["pagata", "ok"];
    if (i.versato > 0) return ["pagata in parte", "att"];
    return ["da pagare", "no"];
  }
  /** Stesso atleta (cognome, nome, anno) in due barche della stessa gara, anche da iscrizioni diverse;
      «forse» quando cambia solo l'anno di nascita. Quelli segnati come «va bene» restano nascosti su questo dispositivo. */
  function nrm(s) { return String(s == null ? "" : s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]+/g, " ").trim(); }
  function okDoppi() { try { return JSON.parse(localStorage.getItem("olc_doppi_ok") || "{}"); } catch (e) { return {}; } }
  function doppioni() {
    var per = {}, ok = okDoppi(), out = [];
    D.atleti.forEach(function (a) {
      if (a.stato === "annullata" || !a.cognome) return;
      var k = a.gara + "|" + nrm(a.cognome + " " + a.nome);
      (per[k] = per[k] || []).push(a);
    });
    Object.keys(per).forEach(function (k) {
      var l = per[k], barcheDiverse = {};
      l.forEach(function (a) { barcheDiverse[a.barca_id] = 1; });
      if (Object.keys(barcheDiverse).length < 2) return;
      var anni = {}; l.forEach(function (a) { (anni[a.anno] = anni[a.anno] || []).push(a); });
      Object.keys(anni).forEach(function (y) {
        var g = anni[y], b = {}; g.forEach(function (a) { b[a.barca_id] = 1; });
        if (Object.keys(b).length > 1) out.push({ chiave: k + "|" + y, tipo: "stesso", gara: l[0].gara, nome: g[0].cognome + " " + g[0].nome + " (" + y + ")", righe: g });
      });
      if (Object.keys(anni).length > 1) out.push({ chiave: k + "|anni", tipo: "forse", gara: l[0].gara, nome: l[0].cognome + " " + l[0].nome + " (anni " + Object.keys(anni).sort().join(", ") + ")", righe: l });
    });
    return out.filter(function (x) { return !ok[x.chiave + "|" + x.righe.map(function (a) { return a.barca_id; }).sort().join(",")]; });
  }
  function codiciDoppi() { var c = {}; doppioni().forEach(function (x) { x.righe.forEach(function (a) { c[a.codice] = 1; }); }); return c; }
  function daVerificare(codice) { return D.atleti.filter(function (a) { return a.codice === codice && a.stato !== "annullata" && String(a.da_verificare || "").trim(); }); }
  function nomeBarca(b) {
    if (b.gara === "8" || b.gara === "pr3") return (b.equipaggio ? "«" + b.equipaggio + "» " : "") + b.atleti.filter(function (a) { return a.posto !== "cox"; }).map(function (a) { return a.cognome; }).slice(0, 3).join(", ") + (b.atleti.length > 3 ? "…" : "");
    var a = b.atleti[0]; return a.cognome + " " + a.nome;
  }
  function descrBarca(b) {
    var s = GARE[b.gara] + " – " + catLabel(b.categoria);
    if (b.gara === "8") s += (SESSO8[b.sesso] ? " " + SESSO8[b.sesso] : "") + (b.barca === "org" ? ", barca dell'organizzazione" : "");
    return s;
  }

  // ---------- ultima versione salvata su questo dispositivo: si mostra subito, poi si aggiorna ----------
  var CK = "olc_org_dati";
  function chiaveSalva(pw) { if (!SOLA) try { localStorage.setItem("olc_org", pw); } catch (e) {} }
  function chiaveTogli() { if (!SOLA) try { localStorage.removeItem("olc_org"); } catch (e) {} }
  function cacheLeggi() { try { var x = JSON.parse(localStorage.getItem(CK) || "null"); return x && x.api === API && Date.now() - x.t < 30 * 864e5 ? x.d : null; } catch (e) { return null; } }
  function cacheScrivi(d) { try { localStorage.setItem(CK, JSON.stringify({ t: Date.now(), api: API, d: d })); } catch (e) { try { localStorage.removeItem(CK); } catch (x) {} } }
  function cacheTogli() { try { localStorage.removeItem(CK); } catch (e) {} }
  function attesa(on) {
    document.body.classList.toggle("in-attesa", !!on);
    var b = $("#attesa");
    if (on && !b) document.body.appendChild(el("div", { id: "attesa", text: "Dati salvati su questo dispositivo: aggiornamento in corso…" }));
    if (!on && b) b.remove();
  }
  function apriPortale() {
    $("#login").hidden = true; $("#tabs").hidden = false; $("#esci").hidden = false; $("#aggiorna").hidden = false;
    if (!SOLA) { $("#vai-seg").hidden = false; $("#vai-pres").hidden = false; }
    $("#sub").textContent = D.impostazioni.titolo + " · dati aggiornati alle " + dataOra(D.adesso);
    mostra(VISTA);
  }

  // ---------- accesso ----------
  function entra(pw, auto) {
    KEY = pw;
    $("#login-msg").innerHTML = "";
    var c = auto ? cacheLeggi() : null;
    if (c) { try { D = c; apriPortale(); attesa(true); } catch (e) { D = null; attesa(false); } }
    return op("dati").then(function (r) {
      D = r; cacheScrivi(r); attesa(false);
      chiaveSalva(pw); SOLA = SOLA || !!r.sola_lettura;
      apriPortale();
    }).catch(function (e) {
      attesa(false);
      KEY = null; D = null; cacheTogli(); chiaveTogli();
      $("#tabs").hidden = true; $("#esci").hidden = true; $("#aggiorna").hidden = true;
      document.querySelectorAll("main > [id^='v-']").forEach(function (v) { v.hidden = true; v.innerHTML = ""; });
      $("#login").hidden = false;
      $("#login-msg").appendChild(el("div", { class: "msg err", text: e.message.replace(/^Error:\s*/, "") }));
    });
  }
  function esci() { try { localStorage.removeItem("olc_org"); } catch (e) {} cacheTogli(); location.reload(); }
  function ricarica() { return op("dati").then(function (r) { D = r; cacheScrivi(r); $("#sub").textContent = D.impostazioni.titolo + " · dati aggiornati alle " + dataOra(D.adesso); mostra(VISTA); }); }

  function mostra(v) {
    VISTA = v;
    document.querySelectorAll("#tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.t === v); });
    ["cruscotto", "iscrizioni", "pagamenti", "pettorali", "risultati", "esporta", "noleggio", "segreteria"].forEach(function (k) { $("#v-" + k).hidden = k !== v; });
    if (v !== "risultati" && window.OLCRisultati) OLCRisultati.ferma();
    if (v === "noleggio" || v === "segreteria") { dentro($("#v-" + v), v === "noleggio" ? "basa.html?incorpora=noleggio" : "segreteria.html?incorpora=tutte"); return; }
    ({ cruscotto: vCruscotto, iscrizioni: vIscrizioni, pagamenti: function () { OLCPagamenti.vista($("#v-pagamenti")); }, pettorali: vPettorali, risultati: function () { OLCRisultati.vista($("#v-risultati")); }, esporta: vEsporta })[v]();
  }

  // Noleggio singoli e Segreteria: le stesse pagine di Stefano e dei volontari, aperte qui dentro una volta sola,
  // con la password del portale già salvata (l'altezza segue il contenuto)
  function dentro(v, src) {
    if (v.querySelector("iframe")) return;
    var f = el("iframe", { class: "dentro", src: src, title: src });
    f.addEventListener("load", function () {
      try { var doc = f.contentDocument, alt = function () { f.style.height = Math.max(doc.documentElement.scrollHeight, window.innerHeight * 0.7) + "px"; }; alt(); new ResizeObserver(alt).observe(doc.body); } catch (e) {}
    });
    v.appendChild(f);
  }

  // ---------- cruscotto ----------
  function vCruscotto() {
    var box = $("#v-cruscotto"); box.innerHTML = "";
    var att = D.iscrizioni.filter(function (i) { return i.stato !== "annullata"; });
    var ann = D.iscrizioni.length - att.length;
    var bb = barche().filter(function (b) { return b.stato !== "annullata"; });
    var n = { "8": 0, "8_org": 0, "1x": 0, "1000": 0, "pr3": 0 };
    bb.forEach(function (b) { n[b.gara]++; if (b.gara === "8" && b.barca === "org") n["8_org"]++; });
    var atleti = {}; D.atleti.forEach(function (a) { if (a.stato !== "annullata") atleti[a.cognome + "|" + a.nome + "|" + a.anno] = 1; });
    var tot = 0, inc = 0; att.forEach(function (i) { tot += i.quota; inc += i.versato || 0; });
    var daPag = att.filter(function (i) { return residuo(i) > 0; }), conRic = daPag.filter(function (i) { return i.ricevute.length; });
    var ver = {}; D.atleti.forEach(function (a) { if (a.stato !== "annullata" && String(a.da_verificare || "").trim()) ver[a.codice] = 1; });

    var g = el("div", { class: "grid" });
    function scheda(titolo, valore, sotto, click) {
      var c = el("div", { class: "card", style: click ? "cursor:pointer" : "", onclick: click || null }, [el("div", { class: "lab", text: titolo }), el("div", { class: "num", text: valore })].concat(sotto || []));
      g.appendChild(c);
    }
    var nInv = att.filter(function (i) { return i.invitato; }).length;
    scheda("Iscrizioni attive", att.length, [el("div", { class: "lab", text: (ann ? ann + " annullate" : "nessuna annullata") + (nInv ? " · " + nInv + " di invitati" : "") })], function () { FILTRO.tipo = "tutte"; mostra("iscrizioni"); });
    scheda("Atleti iscritti", Object.keys(atleti).length, [el("div", { class: "lab", text: bb.length + " barche in tutto" })]);
    scheda("Incassato", euro(inc), [el("div", { class: "lab", text: "su " + euro(tot) + " di quote · mancano " + euro(Math.max(0, tot - inc)) })]);
    scheda("Da pagare", daPag.length, [el("div", { class: "lab", text: conRic.length + " con ricevuta da controllare" })], function () { FILTRO.tipo = "dapagare"; mostra("iscrizioni"); });
    scheda("Da verificare", Object.keys(ver).length, [el("div", { class: "lab", text: "società, club o tessere da controllare" })], function () { FILTRO.tipo = "verificare"; mostra("iscrizioni"); });
    var dop = doppioni();
    var nl = D.noleggio || { richieste: 0, elenco: [] };
    var med = medaglie();
    scheda("Medaglie", med.tot.oro + med.tot.argento + med.tot.bronzo, [el("div", { class: "lab", text: "Otto: " + med.otto.oro + " / " + med.otto.argento + " / " + med.otto.bronzo + " · Singoli: " + med.singoli.oro + " / " + med.singoli.argento + " / " + med.singoli.bronzo + " · Giovani e PR3ii: " + med.giovani.oro + " / " + med.giovani.argento + " / " + med.giovani.bronzo + " (I / II / III grado) · dettaglio per categoria" })], stampaMedaglie);
    scheda("Possibili doppioni", dop.length, [el("div", { class: "lab", text: "stesso atleta due volte nella stessa gara" })], dop.length ? function () { FILTRO.tipo = "doppioni"; mostra("iscrizioni"); } : null);
    box.appendChild(g);

    if (dop.length) {
      var cd = el("div", { class: "card" }, [el("h2", { text: "Possibili doppioni" }),
        el("p", { class: "lab", text: "Lo stesso atleta compare in due barche della stessa gara, anche in iscrizioni diverse. Se va bene così (per esempio un timoniere in due otto di blocchi diversi), premi «va bene»: non verrà più segnalato su questo dispositivo." })]);
      dop.forEach(function (x) {
        var firma = x.chiave + "|" + x.righe.map(function (a) { return a.barca_id; }).sort().join(",");
        cd.appendChild(el("div", { class: "barca" }, [el("b", { text: x.nome }), " · " + GARE[x.gara] + (x.tipo === "forse" ? " · forse la stessa persona, con anno di nascita diverso" : ""),
          el("ul", {}, x.righe.map(function (a) { var i = iscr(a.codice) || {}; return el("li", {}, [el("a", { href: "#", text: a.codice, onclick: function (e) { e.preventDefault(); FILTRO.testo = a.codice; FILTRO.tipo = "tutte"; APERTE[a.codice] = true; mostra("iscrizioni"); } }),
            " · referente " + (i.ref_cognome || "") + " " + (i.ref_nome || "") + (a.equipaggio ? " · «" + a.equipaggio + "»" : "") + (a.posto && a.posto !== "undefined" && a.gara !== "1x" && a.gara !== "1000" ? " · posto " + a.posto : "") + " · nato " + a.anno]); })),
          el("button", { class: "sec", text: "va bene", onclick: function () { var o = okDoppi(); o[firma] = 1; try { localStorage.setItem("olc_doppi_ok", JSON.stringify(o)); } catch (e) {} vCruscotto(); } })]));
      });
      box.appendChild(cd);
    }

    if (nl.elenco && nl.elenco.length) {
      var STN = { "assegnata": ["ok", "barca assegnata"], "non disponibile": ["no", "non disponibile"] };
      box.appendChild(el("div", { class: "card" }, [el("h2", { text: "Singoli a noleggio" }),
        el("p", { class: "lab", text: "Gli abbinamenti li fa Stefano sul tavolo del noleggio. Gli 80 € (+40 € con l'allenamento del venerdì) entrano nella quota solo con la barca assegnata; la conferma dell'iscrizione aspetta finché la richiesta è in attesa." }),
        el("table", {}, [el("thead", {}, [el("tr", {}, ["Iscrizione", "Atleta", "Chiede", "Stato", "Barca"].map(function (h) { return el("th", { text: h }); }))]),
          el("tbody", {}, nl.elenco.slice().sort(function (x, y) { return String(x.atleta).localeCompare(String(y.atleta), "it"); }).map(function (x) {
            var st = STN[x.stato] || ["att", "in attesa"];
            return el("tr", {}, [el("td", {}, [el("a", { href: "#", text: x.codice, onclick: function (e) { e.preventDefault(); FILTRO.testo = x.codice; FILTRO.tipo = "tutte"; mostra("iscrizioni"); } })]),
              el("td", { text: x.atleta + (x.invitato ? " (invitato)" : x.manuale ? " (aggiunto da Stefano)" : "") + (x.offerto ? " · barca offerta" : "") }), el("td", { text: [x.cat_barca === "pesi leggeri" ? "Pesi leggeri" : x.cat_barca === "assoluti" ? "Assoluti" : "", x.sesso_barca, x.venerdi ? "+ venerdì" : ""].filter(Boolean).join(" · ") }),
              el("td", {}, [el("span", { class: "badge " + st[0], text: st[1] })]), el("td", { text: x.barca || "" })]);
          }))])]));
    }
    var pr = D.promemoria || { date: [] };
    if (pr.date && pr.date.length) box.appendChild(el("div", { class: "card" }, [el("h2", { text: "Promemoria di pagamento automatico" }),
      el("p", {}, [pr.attivo ? "Attivo: parte " : "Non ancora attivo (menu OLC del Foglio > Attiva promemoria di pagamento e calendario). Partirà ",
        "mercoledì " + pr.date.map(data).join(" e ") + ", prima della chiusura, a chi non ha ancora pagato tutto e non ha caricato una ricevuta.",
        pr.segnaposto ? " Con segnaposto = SI (date provvisorie) non parte nessuna mail." : ""])]));

    var lim = D.impostazioni.limiti, c = el("div", { class: "card" }, [el("h2", { text: "Iscritti rispetto ai limiti del Bando" })]);
    [["1x", "Singoli 6000 m"], ["8", "Otto"], ["8_org", "di cui con barca dell'organizzazione"], ["1000", "Giovanili 1000 m"], ["pr3", "PR3ii"]].forEach(function (x) {
      var L = Number(lim[x[0]]) || 0, v = n[x[0]], pc = L ? Math.min(100, v / L * 100) : 0;
      c.appendChild(el("div", { style: "margin:8px 0" }, [el("div", {}, [el("b", { text: x[1] + ": " }), v + (L ? " su " + L : "")]),
        L ? el("div", { class: "bar" }, [el("i", { class: v > L ? "over" : "", style: "width:" + pc + "%" })]) : null]));
    });
    box.appendChild(c);

    var r = el("div", { class: "card" }, [el("h2", { text: "Ultime attività" })]), ul = el("ul", { class: "reg" });
    D.registro.slice(-12).reverse().forEach(function (x) { ul.appendChild(el("li", { text: dataOra(x.quando) + " · " + (x.codice ? x.codice + " · " : "") + x.azione + (x.dettaglio ? " (" + x.dettaglio + ")" : "") })); });
    if (!D.registro.length) ul.appendChild(el("li", { class: "vuoto", text: "Nessuna attività." }));
    r.appendChild(ul); box.appendChild(r);
  }

  // ---------- iscrizioni ----------
  function passaFiltro(i) {
    var t = FILTRO.tipo;
    if (t === "annullate" && i.stato !== "annullata") return false;
    if (t !== "annullate" && t !== "tutte" && i.stato === "annullata") return false;
    if (t === "dapagare" && residuo(i) <= 0) return false;
    if (t === "ricevute" && !(residuo(i) > 0 && i.ricevute.length)) return false;
    if (t === "pagate" && !(i.quota > 0 && i.versato >= i.quota)) return false;
    if (t === "verificare" && !daVerificare(i.codice).length) return false;
    if (t === "doppioni" && !codiciDoppi()[i.codice]) return false;
    if (t === "invitati" && !i.invitato) return false;
    if (FILTRO.gara && !i.gare.some(function (g) { return g.tipo === FILTRO.gara; })) return false;
    if (FILTRO.testo) {
      var q = FILTRO.testo.toLowerCase();
      var s = [i.codice, i.ref_cognome, i.ref_nome, i.email, i.societa, i.telefono].join(" ").toLowerCase();
      D.atleti.forEach(function (a) { if (a.codice === i.codice) s += " " + (a.cognome + " " + a.nome + " " + a.societa + " " + a.equipaggio).toLowerCase(); });
      if (s.indexOf(q) < 0) return false;
    }
    return true;
  }
  function vIscrizioni() {
    var box = $("#v-iscrizioni"); box.innerHTML = "";
    var f = el("div", { class: "filtri" });
    var cerca = el("input", { type: "search", placeholder: "Cerca codice, nome, società, e-mail…", value: FILTRO.testo });
    cerca.addEventListener("input", function () { FILTRO.testo = this.value; elenco(); });
    f.appendChild(cerca);
    var sel = el("select", { onchange: function () { FILTRO.gara = this.value; elenco(); } }, [el("option", { value: "", text: "Tutte le gare" })].concat(ORDINE_GARE.map(function (g) { return el("option", { value: g, text: GARE[g], selected: FILTRO.gara === g }); })));
    f.appendChild(sel);
    f.appendChild(el("button", { text: "+ Iscrivi un invitato", title: "Atleti invitati: nessuna mail, anche a iscrizioni chiuse, quota offerta se serve", onclick: function () {
      var u = (D.impostazioni.pagina_url || "index.html").replace(/\?.*$/, "");
      window.open(u + "?invito=1&lang=it", "_blank");
    } }));
    box.appendChild(f);
    var chips = el("div", { class: "filtri" });
    [["tutte", "Tutte"], ["dapagare", "Da pagare"], ["ricevute", "Ricevuta da controllare"], ["pagate", "Pagate"], ["verificare", "Da verificare"], ["doppioni", "Possibili doppioni"], ["invitati", "Invitati"], ["annullate", "Annullate"]].forEach(function (c) {
      chips.appendChild(el("button", { class: "chip" + (FILTRO.tipo === c[0] ? " on" : ""), text: c[1], onclick: function () { FILTRO.tipo = c[0]; vIscrizioni(); } }));
    });
    box.appendChild(chips);
    var lista = el("div", { id: "lista" }); box.appendChild(lista);
    elenco();
  }
  var DOPPI = {};
  function elenco() {
    var lista = $("#lista"); lista.innerHTML = ""; DOPPI = codiciDoppi();
    var v = D.iscrizioni.filter(passaFiltro).sort(function (a, b) { return String(b.creata).localeCompare(String(a.creata)); });
    lista.appendChild(el("p", { class: "lab", text: v.length + " iscrizioni" }));
    if (!v.length) lista.appendChild(el("p", { class: "vuoto", text: "Nessuna iscrizione con questi filtri." }));
    v.forEach(function (i) { lista.appendChild(schedaIscrizione(i)); });
  }
  function schedaIscrizione(i) {
    var sp = statoPag(i), ver = daVerificare(i.codice);
    var n = {}; i.gare.forEach(function (g) { n[g.tipo] = (n[g.tipo] || 0) + 1; });
    var gare = ORDINE_GARE.filter(function (g) { return n[g]; }).map(function (g) { return n[g] + " " + ({ "1x": "1x", "8": "8+", "1000": "1000 m", "pr3": "PR3ii" })[g]; }).join(" · ");
    var box = el("div", { class: "isc" + (APERTE[i.codice] ? " aperta" : "") });
    var riga = el("div", { class: "riga", onclick: function () { APERTE[i.codice] = !APERTE[i.codice]; box.classList.toggle("aperta"); if (APERTE[i.codice] && !box.querySelector(".dett").childNodes.length) dettaglio(i, box.querySelector(".dett")); } }, [
      el("span", { class: "cod", text: i.codice }),
      el("div", { class: "chi" }, [el("b", { text: i.ref_cognome + " " + i.ref_nome }), el("small", { text: i.societa + (i.nazione && i.nazione !== "ITA" ? " (" + i.nazione + ")" : "") + " · " + gare })]),
      i.invitato ? el("span", { class: "badge ok", text: "invitato" + (i.invitato !== "sì" ? " (" + i.invitato + ")" : "") }) : null,
      i.offerta && i.stato !== "annullata" ? el("span", { class: "badge ok", text: "quota offerta" })
        : el("span", { class: "badge " + sp[1], text: sp[0] === "pagata in parte" ? "pagati " + euro(i.versato) + " su " + euro(i.quota) : sp[0] + (sp[0] === "da pagare" ? " " + euro(i.quota) : "") }),
      i.ricevute.length && residuo(i) > 0 && i.stato !== "annullata" ? el("span", { class: "badge att", text: i.ricevute.length + " ricevut" + (i.ricevute.length > 1 ? "e" : "a") }) : null,
      ver.length ? el("span", { class: "badge att", text: "da verificare" }) : null,
      DOPPI[i.codice] ? el("span", { class: "badge no", text: "doppione?" }) : null
    ]);
    box.appendChild(riga);
    var dett = el("div", { class: "dett" }); box.appendChild(dett);
    if (APERTE[i.codice]) dettaglio(i, dett);
    return box;
  }
  function dettaglio(i, dett) {
    dett.innerHTML = "";
    dett.appendChild(el("h3", { text: "Referente" }));
    dett.appendChild(el("div", {}, [i.ref_cognome + " " + i.ref_nome + " · ", el("a", { href: "mailto:" + i.email, text: i.email }), " · ", el("a", { href: "tel:" + String(i.telefono).replace(/\s/g, ""), text: i.telefono })]));
    dett.appendChild(el("div", { class: "lab", text: i.societa + " · lingua " + i.lingua + " · iscritta il " + dataOra(i.creata) + (i.modificata && i.modificata !== i.creata ? " · modificata il " + dataOra(i.modificata) : "") }));

    dett.appendChild(el("h3", { text: "Barche" }));
    barche().filter(function (b) { return b.codice === i.codice; }).forEach(function (b) {
      var ul = el("ul"), socs = {};
      b.atleti.forEach(function (a) { socs[a.societa + (a.nazione !== "ITA" ? " (" + a.nazione + ")" : "")] = 1; });
      var unica = Object.keys(socs).length === 1 ? Object.keys(socs)[0] : null;
      b.atleti.forEach(function (a) {
        ul.appendChild(el("li", {}, [(b.gara === "8" || b.gara === "pr3" ? a.posto + " · " : "") + a.cognome + " " + a.nome + " (" + a.anno + ", " + a.sesso + ")" + (unica ? "" : " – " + a.societa + (a.nazione !== "ITA" ? " (" + a.nazione + ")" : "")) + (a.tessera ? " · tess. " + a.tessera : ""),
          a.senior === "SI" ? el("span", { class: "badge", text: "Master come Senior" }) : null,
          String(a.da_verificare || "").trim() ? el("span", { class: "verifica", text: " ⚠ " + a.da_verificare }) : null]));
      });
      dett.appendChild(el("div", { class: "barca" }, [el("b", { text: descrBarca(b) }), b.equipaggio ? " «" + b.equipaggio + "»" : "", " · pettorale " + (b.pettorale === "" || b.pettorale == null ? "da assegnare" : b.pettorale),
        unica ? el("div", { class: "lab", text: unica }) : null, ul]));
    });

    dett.appendChild(el("h3", { text: "Ricevute" }));
    if (i.ricevute.length) {
      var ur = el("ul");
      i.ricevute.forEach(function (r) { ur.appendChild(el("li", {}, [el("a", { href: r.url, target: "_blank", rel: "noopener", text: r.nome }), r.data ? " · " + data(r.data) : ""])); });
      dett.appendChild(ur);
    } else dett.appendChild(el("p", { class: "vuoto", text: "Nessuna ricevuta caricata." }));

    var mv = (D.movimenti || []).filter(function (m) { return m.codice === i.codice; });
    if (mv.length) {
      dett.appendChild(el("h3", { text: "Movimenti registrati" }));
      dett.appendChild(el("ul", {}, mv.map(function (m) { return el("li", { text: data(m.data) + " · " + euro(m.importo) + " · " + (m.fonte === "satispay" ? "Satispay" : "banca") + " · " + m.descrizione }); })));
    }
    if (SOLA) {
      dett.appendChild(el("h3", { text: "Pagamento" }));
      dett.appendChild(el("p", { text: i.offerta ? "Quota offerta dal Comitato." : "Quota " + euro(i.quota) + " · ricevuti " + euro(i.versato || 0) + (residuo(i) > 0 ? " · mancano " + euro(residuo(i)) : "") + (i.note ? " · note: " + i.note : "") }));
      if (i.invitato && i.token && i.stato !== "annullata") dett.appendChild(el("div", { class: "azioni" }, [el("button", { class: "sec", text: "Correggi nel modulo", onclick: function () {
        var u = (D.impostazioni.pagina_url || "index.html").replace(/\?.*$/, "");
        window.open(u + "?invito=1&lang=it&t=" + encodeURIComponent(i.token), "_blank");
      } })]));
      return;
    }
    dett.appendChild(el("h3", { text: "Pagamento" }));
    var imp = el("input", { type: "number", min: "0", step: "1", value: i.versato || "" });
    var note = el("textarea", {}); note.value = i.note || "";
    var invia = el("input", { type: "checkbox" });
    var area = el("div");
    function salva(importo) {
      var v = importo != null ? importo : Number(imp.value) || 0;
      return op("pagamento", { codice: i.codice, importo: v, note: note.value, invia: invia.checked }).then(function (r) {
        i.versato = r.versato; i.pagato = r.pagato; i.note = note.value;
        msg(area, "Pagamento salvato" + (r.conferma ? ": pagamento completo, mail «Iscrizione confermata» inviata a " + i.email + "." : r.inviata ? " e riepilogo inviato al referente." : "."));
        aggiornaRiga(i);
      }).catch(function (e) { msg(area, e.message, "err"); });
    }
    dett.appendChild(el("div", { class: "pag" }, [
      el("span", { class: "lab", text: "Quota" }), el("b", { text: euro(i.quota) }),
      el("span", { class: "lab", text: "Ricevuti (€)" }), imp,
      el("span", { class: "lab", text: "Note" }), note,
      el("span"), el("label", {}, [invia, " invia al referente il riepilogo aggiornato"]),
      el("span"), el("small", { class: "lab", text: "Quando il pagamento diventa completo, la mail «Iscrizione confermata» parte da sola." })]));
    dett.appendChild(el("div", { class: "azioni" }, [
      el("button", { text: "Salva pagamento", onclick: function () { salva(); } }),
      residuo(i) > 0 ? el("button", { class: "sec", text: "Segna tutto pagato (" + euro(i.quota) + ")", onclick: function () { imp.value = i.quota; salva(i.quota); } }) : null]));
    dett.appendChild(area);

    dett.appendChild(el("h3", { text: "Azioni" }));
    var area2 = el("div");
    dett.appendChild(el("div", { class: "azioni" }, [
      i.stato !== "annullata" ? el("button", { class: "sec", text: "Correggi nel modulo", onclick: function () {
        var u = (D.impostazioni.pagina_url || "index.html").replace(/\?.*$/, "");
        window.open(u + "?t=" + encodeURIComponent(i.token) + "&lang=it&org=1", "_blank");
      } }) : null,
      i.stato !== "annullata" && !i.invitato ? el("button", { class: "sec", text: "Invia riepilogo al referente", onclick: function () {
        if (!confirm("Inviare a " + i.email + " il riepilogo aggiornato dell'iscrizione " + i.codice + "?")) return;
        op("riepilogo", { codice: i.codice }).then(function () { msg(area2, "Riepilogo inviato a " + i.email + "."); }).catch(function (e) { msg(area2, e.message, "err"); });
      } }) : null,
      i.stato !== "annullata"
        ? el("button", { class: "rosso", text: "Annulla iscrizione", onclick: function () { if (confirm("Annullare l'iscrizione " + i.codice + "? Gli atleti non conteranno più negli elenchi.")) cambiaStato(i, "annullata"); } })
        : el("button", { class: "sec", text: "Riattiva iscrizione", onclick: function () { if (confirm("Riattivare l'iscrizione " + i.codice + "?")) cambiaStato(i, "attiva"); } })]));
    dett.appendChild(area2);

    var reg = D.registro.filter(function (x) { return x.codice === i.codice; });
    if (reg.length) {
      dett.appendChild(el("h3", { text: "Cronologia" }));
      var ul = el("ul", { class: "reg" });
      reg.forEach(function (x) { ul.appendChild(el("li", { text: dataOra(x.quando) + " · " + x.azione + " · " + (x.chi || "") + (x.dettaglio ? " · " + x.dettaglio : "") })); });
      dett.appendChild(ul);
    }
  }
  function aggiornaRiga(i) {
    var lista = $("#lista"); if (!lista) return;
    var vecchia = Array.prototype.find.call(lista.querySelectorAll(".isc"), function (x) { return x.querySelector(".cod").textContent === i.codice; });
    if (!vecchia) return;
    var nuova = schedaIscrizione(i); vecchia.replaceWith(nuova);
  }
  function cambiaStato(i, stato) {
    op("stato", { codice: i.codice, stato: stato }).then(function () { return ricarica(); }).catch(function (e) { alert(e.message); });
  }

  // ---------- pettorali ----------
  function vPettorali() {
    var box = $("#v-pettorali"); box.innerHTML = "";
    var f = el("div", { class: "filtri" });
    ORDINE_GARE.forEach(function (g) { f.appendChild(el("button", { class: "chip" + (GARA_P === g ? " on" : ""), text: GARE[g], onclick: function () { if ((Object.keys(PETT_MOD).length || Object.keys(BLOC_MOD).length) && !confirm("Ci sono pettorali non salvati. Cambiare gara e perderli?")) return; PETT_MOD = {}; BLOC_MOD = {}; GARA_P = g; vPettorali(); } })); });
    box.appendChild(f);
    var bb = barche().filter(function (b) { return b.gara === GARA_P && b.stato !== "annullata"; });
    bb.forEach(function (b) { b.blocco = b.atleti[0].blocco || ""; });
    var prec = D.precedenti || {};
    function precedente(b) { if (b.gara !== "1x") return null; var a = b.atleti[0]; return prec[OLCMaster.norm(a.cognome + " " + a.nome)] || null; }
    bb.sort(function (a, b) {
      if (GARA_P === "1x") { var pa = precedente(a), pb = precedente(b); if (pa && pb) return pa.pos - pb.pos; if (pa) return -1; if (pb) return 1; }
      var ca = catLabel(a.categoria), cb = catLabel(b.categoria);
      return ca.localeCompare(cb) || nomeBarca(a).localeCompare(nomeBarca(b));
    });
    var card = el("div", { class: "card" });
    card.appendChild(el("p", { class: "lab", text: bb.length + " barche. " + (GARA_P === "1x" ? "In alto chi ha corso nel " + (D.anno_precedente || "l'anno precedente") + ", in ordine di arrivo assoluto; poi gli altri per categoria. " : "") + "La numerazione la decidete voi: i pettorali si salvano solo con il pulsante." }));
    var da = el("input", { type: "number", min: "1", style: "width:90px", placeholder: "da n." });
    card.appendChild(el("div", { class: "azioni" }, [el("span", { class: "lab", text: "Numera le barche senza pettorale, nell'ordine dell'elenco, a partire da" }), da,
      el("button", { class: "sec", text: "Numera", onclick: function () {
        var n = parseInt(da.value, 10); if (!n) return;
        var usati = {}; tutti().forEach(function (x) { if (x !== "" && x != null) usati[x] = 1; });
        bb.forEach(function (b) { var v = valore(b); if (v === "" || v == null) { while (usati[n]) n++; PETT_MOD[b.id] = n; usati[n] = 1; n++; } });
        disegna();
      } })]));
    var tab = el("table"), corpo = el("tbody");
    tab.appendChild(el("thead", {}, [el("tr", {}, [el("th", { text: "Pett." }), GARA_P === "8" ? el("th", { text: "Blocco" }) : null, el("th", { text: GARA_P === "8" || GARA_P === "pr3" ? "Equipaggio" : "Atleta" }), el("th", { text: "Società" }), el("th", { text: "Categoria" }), GARA_P === "1x" ? el("th", { class: "nasc-mob", text: "Anno prec." }) : null])]));
    if (GARA_P === "8") card.appendChild(el("p", { class: "lab", text: "Blocco: l'orario di partenza previsto per l'equipaggio (per esempio 10:00), che il cronometro usa per raggrupparli. Facoltativo." }));
    tab.appendChild(corpo); card.appendChild(tab);
    var area = el("div");
    var salva = el("button", { text: "Salva pettorali", onclick: function () {
      var ids = {}; Object.keys(PETT_MOD).concat(Object.keys(BLOC_MOD)).forEach(function (id) { ids[id] = 1; });
      var lista = Object.keys(ids).map(function (id) { var o = { barca_id: id }; if (PETT_MOD.hasOwnProperty(id)) o.pettorale = PETT_MOD[id]; if (BLOC_MOD.hasOwnProperty(id)) o.blocco = BLOC_MOD[id]; return o; });
      if (!lista.length) { msg(area, "Nessuna modifica da salvare.", "att"); return; }
      salva.disabled = true;
      op("pettorali", { pettorali: lista }).then(function () {
        lista.forEach(function (p) { D.atleti.forEach(function (a) { if (a.barca_id === p.barca_id) { if (p.hasOwnProperty("pettorale")) a.pettorale = p.pettorale; if (p.hasOwnProperty("blocco")) a.blocco = p.blocco; } }); });
        PETT_MOD = {}; BLOC_MOD = {}; salva.disabled = false; msg(area, "Pettorali salvati (" + lista.length + " barche)."); disegna();
      }).catch(function (e) { salva.disabled = false; msg(area, e.message, "err"); });
    } });
    card.appendChild(el("div", { class: "azioni" }, [salva])); card.appendChild(area);
    box.appendChild(card);

    function valore(b) { return PETT_MOD.hasOwnProperty(b.id) ? PETT_MOD[b.id] : b.pettorale; }
    function tutti() { return barche().filter(function (b) { return b.stato !== "annullata"; }).map(function (b) { return valore(b); }); }
    function disegna() {
      corpo.innerHTML = "";
      var cont = {}; barche().filter(function (b) { return b.stato !== "annullata"; }).forEach(function (b) { var v = valore(b); if (v !== "" && v != null) cont[v] = (cont[v] || 0) + 1; });
      bb.forEach(function (b) {
        var v = valore(b), p = precedente(b);
        var inp = el("input", { type: "number", min: "1", value: v === "" || v == null ? "" : v });
        inp.addEventListener("change", function () { PETT_MOD[b.id] = this.value === "" ? "" : parseInt(this.value, 10); disegna(); });
        var soc = {}; b.atleti.forEach(function (a) { soc[a.societa] = 1; });
        var bl = null;
        if (GARA_P === "8") {
          bl = el("input", { type: "text", inputmode: "numeric", placeholder: "hh:mm", style: "width:70px", value: BLOC_MOD.hasOwnProperty(b.id) ? BLOC_MOD[b.id] : b.blocco });
          bl.addEventListener("change", function () { var x = this.value.trim().replace(".", ":"); if (x && !/^\d{1,2}:\d{2}$/.test(x)) { alert("Scrivi l'orario come 10:00"); this.value = b.blocco; return; } if (/^\d:/.test(x)) x = "0" + x; BLOC_MOD[b.id] = x; disegna(); });
        }
        corpo.appendChild(el("tr", { class: v !== "" && v != null && cont[v] > 1 ? "doppio" : "" }, [el("td", { class: "pett" }, [inp]), GARA_P === "8" ? el("td", {}, [bl]) : null,
          el("td", {}, [el("b", { text: nomeBarca(b) }), el("div", { class: "lab", text: b.codice })]),
          el("td", { text: Object.keys(soc).join(", ") }),
          el("td", { text: catLabel(b.categoria) + (b.gara === "8" && SESSO8[b.sesso] ? " " + SESSO8[b.sesso] : "") }),
          GARA_P === "1x" ? el("td", { class: "nasc-mob", text: p ? p.pos + "° (" + p.tempo + ")" : "" }) : null]));
      });
      var doppi = Object.keys(cont).filter(function (k) { return cont[k] > 1; });
      var nm = {}; Object.keys(PETT_MOD).concat(Object.keys(BLOC_MOD)).forEach(function (id) { nm[id] = 1; });
      salva.textContent = (GARA_P === "8" ? "Salva pettorali e blocchi" : "Salva pettorali") + (Object.keys(nm).length ? " (" + Object.keys(nm).length + " modificati)" : "");
      var vecchio = card.querySelector(".doppi"); if (vecchio) vecchio.remove();
      if (doppi.length) card.insertBefore(el("div", { class: "msg err doppi", text: "Pettorali usati più volte (anche in gare diverse): " + doppi.join(", ") }), tab);
    }
    disegna();
  }

  // ---------- esportazioni ----------
  function vEsporta() {
    var box = $("#v-esporta"); box.innerHTML = "";
    var imp = D.impostazioni;
    // archivio storico del sito: in fondo alla scheda
    if (window.OLCArchivioPortale) { var arch = OLCArchivioPortale.card(); Promise.resolve().then(function () { box.appendChild(arch); }); }
    // master FIC
    var c1 = el("div", { class: "card" }, [el("h2", { text: "Master per la Federazione (.xls)" }),
      el("p", { class: "lab", text: "Il file nel formato della FIC (foglio " + OLCMaster.nomeFoglio(imp.data_inizio, imp.data_fine) + "). Servono i pettorali. Prima della gara contiene solo gli iscritti; con i risultati compila anche posizione e tempo (chi non ha un risultato è segnato DNS)." })]);
    var av = el("div"), conRis = el("input", { type: "checkbox" });
    conRis.checked = true;
    c1.appendChild(el("label", { style: "display:block;margin:6px 0" }, [conRis, " con i risultati, se ci sono"]));
    c1.appendChild(el("button", { text: "Scarica il master FIC", onclick: function () {
      av.innerHTML = "";
      var ris = null;
      (conRis.checked ? OLCRisultati.perMaster() : Promise.resolve(null)).then(function (r) { ris = r; return caricaXLSX(); }).then(function (XLSX) {
        var m = OLCMaster.costruisci(D.atleti, D.codgara, D.ecodici, D.emax, ris);
        var ws = XLSX.utils.aoa_to_sheet([m.colonne].concat(m.righe)), wb = XLSX.utils.book_new();
        wb.Props = { Author: "Patrizio Andreoli" };
        XLSX.utils.book_append_sheet(wb, ws, OLCMaster.nomeFoglio(imp.data_inizio, imp.data_fine));
        var g = String(imp.data_gara).slice(0, 10).split("-");
        XLSX.writeFile(wb, "Regata_" + g[0].slice(2) + g[1] + g[2] + "_OrtaLakeChallenge.xls", { bookType: "xls" });
        av.appendChild(el("div", { class: "msg ok", text: "Scritte " + m.righe.length + " righe" + (ris ? ", con i risultati." : " (senza risultati).") }));
        if (m.avvisi.length) av.appendChild(el("div", { class: "msg att avvisi" }, [el("b", { text: "Da controllare (" + m.avvisi.length + "):" }), el("ul", {}, m.avvisi.map(function (a) { return el("li", { text: a }); }))]));
      }).catch(function (e) { av.appendChild(el("div", { class: "msg err", text: "Non riesco a creare il file: " + e.message })); });
    } }));
    c1.appendChild(av); box.appendChild(c1);

    // elenco per l'accredito
    var c2 = el("div", { class: "card" }, [el("h2", { text: "Elenco per l'accredito" }),
      el("p", { class: "lab", text: "Per società: iscrizioni, barche con pettorale, atleti, quota e quanto resta da pagare. Da stampare o salvare in PDF." })]);
    c2.appendChild(el("div", { class: "azioni" }, [el("button", { text: "Apri e stampa", onclick: stampaAccredito }), el("button", { class: "sec", text: "Scarica CSV", onclick: csvAccredito })]));
    box.appendChild(c2);

    // start list
    var c3 = el("div", { class: "card" }, [el("h2", { text: "Start list" }), el("p", { class: "lab", text: "Per gara, in ordine di pettorale." })]);
    var az = el("div", { class: "azioni" });
    ORDINE_GARE.forEach(function (g) { az.appendChild(el("button", { class: "sec", text: GARE[g], onclick: function () { stampaStart(g); } })); });
    az.appendChild(el("button", { text: "Tutte (CSV)", onclick: csvStart }));
    c3.appendChild(az); box.appendChild(c3);

    // dati completi
    var c4 = el("div", { class: "card" }, [el("h2", { text: "Dati completi" }), el("p", { class: "lab", text: "La scheda Atleti in CSV (per classifiche, risultati e archivio) e le iscrizioni con i pagamenti." })]);
    c4.appendChild(el("div", { class: "azioni" }, [el("button", { class: "sec", text: "Atleti (CSV)", onclick: csvAtleti }), el("button", { class: "sec", text: "Iscrizioni e pagamenti (CSV)", onclick: csvIscrizioni })]));
    box.appendChild(c4);
  }
  function caricaXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (ok, ko) {
      var s = el("script", { src: "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js" });
      s.onload = function () { ok(window.XLSX); }; s.onerror = function () { ko(new Error("libreria non raggiungibile")); };
      document.head.appendChild(s);
    });
  }
  /** firma (facoltativa): riga ripetuta in fondo a ogni foglio stampato */
  function pagina(titolo, html, firma) {
    if (firma) html = "<table class='foglio'><tfoot><tr><td>" + esc(firma) + "</td></tr></tfoot><tbody><tr><td>" + html + "</td></tr></tbody></table>";
    var w = window.open("", "_blank");
    if (!w) { alert("Il browser ha bloccato la nuova finestra: consenti i popup per questa pagina."); return; }
    w.document.write("<!DOCTYPE html><html lang='it'><head><meta charset='utf-8'><title>" + titolo + "</title><style>" +
      "body{font:11pt/1.35 Arial,sans-serif;margin:14mm;color:#111}h1{font-size:15pt;margin:0 0 4px}h2{font-size:12pt;margin:16px 0 4px;border-bottom:2px solid #1f8a5e;color:#1f8a5e}" +
      "table{border-collapse:collapse;width:100%;margin:4px 0 8px}td,th{border-bottom:1px solid #ccc;padding:3px 5px;text-align:left;vertical-align:top}th{font-size:9.5pt;color:#555}" +
      ".i{break-inside:avoid;margin:6px 0 10px}.r{text-align:right}.p{color:#555;font-size:9.5pt}.no{color:#c0392b;font-weight:bold}.ok{color:#178052}" +
      ".foglio table tr{break-inside:avoid}.foglio>tbody>tr>td{border:0;padding:0}.foglio>tfoot>tr>td{border:0;padding:10px 0 0;text-align:center;color:#555;font-size:9pt}" +
      "@media print{.np{display:none}}</style></head><body><p class='np'><button onclick='print()'>Stampa / salva PDF</button></p>" + html + "</body></html>");
    w.document.close();
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function iscrizioniAttive() { return D.iscrizioni.filter(function (i) { return i.stato !== "annullata"; }); }
  function stampaAccredito() {
    var per = {};
    iscrizioniAttive().forEach(function (i) { (per[i.societa] = per[i.societa] || []).push(i); });
    var html = "<h1>" + esc(D.impostazioni.titolo) + " – Accredito</h1><p class='p'>Aggiornato al " + dataOra(new Date().toISOString()) + "</p>";
    Object.keys(per).sort().forEach(function (s) {
      html += "<h2>" + esc(s) + "</h2>";
      per[s].forEach(function (i) {
        html += "<div class='i'><b>" + esc(i.codice) + "</b> – " + esc(i.ref_cognome + " " + i.ref_nome) + " · " + esc(i.telefono) +
          " · quota " + euro(i.quota) + " · versati " + euro(i.versato) + " · " + (residuo(i) > 0 ? "<span class='no'>restano " + euro(residuo(i)) + "</span>" : "<span class='ok'>pagata</span>") +
          "<table><tr><th>Pett.</th><th>Gara</th><th>Atleti</th></tr>";
        barche().filter(function (b) { return b.codice === i.codice; }).sort(function (a, b) { return (a.pettorale || 9999) - (b.pettorale || 9999); }).forEach(function (b) {
          html += "<tr><td>" + esc(b.pettorale) + "</td><td>" + esc(descrBarca(b)) + (b.equipaggio ? " «" + esc(b.equipaggio) + "»" : "") + "</td><td>" +
            b.atleti.map(function (a) { return (b.gara === "8" || b.gara === "pr3" ? esc(a.posto) + " " : "") + esc(a.cognome + " " + a.nome); }).join(", ") + "</td></tr>";
        });
        html += "</table></div>";
      });
    });
    pagina("Accredito", html);
  }
  function csvAccredito() {
    var r = [["societa", "codice", "referente", "telefono", "email", "quota", "versato", "residuo", "pettorale", "gara", "categoria", "equipaggio", "atleti"]];
    iscrizioniAttive().forEach(function (i) {
      barche().filter(function (b) { return b.codice === i.codice; }).forEach(function (b) {
        r.push([i.societa, i.codice, i.ref_cognome + " " + i.ref_nome, i.telefono, i.email, i.quota, i.versato, residuo(i), b.pettorale, GARE[b.gara], catLabel(b.categoria), b.equipaggio,
          b.atleti.map(function (a) { return a.cognome + " " + a.nome; }).join(", ")]);
      });
    });
    scarica("accredito_" + D.impostazioni.edizione + ".csv", csv(r));
  }
  function startBarche(g) {
    return barche().filter(function (b) { return b.stato !== "annullata" && (!g || b.gara === g); })
      .sort(function (a, b) { return ORDINE_GARE.indexOf(a.gara) - ORDINE_GARE.indexOf(b.gara) || (a.pettorale || 9999) - (b.pettorale || 9999); });
  }
  function stampaStart(g) {
    var html = "<h1>" + esc(D.impostazioni.titolo) + " – Start list</h1><h2>" + esc(GARE[g]) + "</h2><table><tr><th>Pett.</th><th>" + (g === "8" || g === "pr3" ? "Equipaggio" : "Atleta") + "</th><th>Società</th><th>Categoria</th></tr>";
    startBarche(g).forEach(function (b) {
      var soc = {}; b.atleti.forEach(function (a) { soc[a.societa + (a.nazione !== "ITA" ? " (" + a.nazione + ")" : "")] = 1; });
      var nome = b.gara === "8" || b.gara === "pr3" ? (b.equipaggio ? "«" + b.equipaggio + "» " : "") + b.atleti.map(function (a) { return a.posto + " " + a.cognome + " " + a.nome; }).join(", ") : b.atleti[0].cognome + " " + b.atleti[0].nome;
      html += "<tr><td>" + esc(b.pettorale) + "</td><td>" + esc(nome) + "</td><td>" + esc(Object.keys(soc).join(", ")) + "</td><td>" + esc(catLabel(b.categoria) + (b.gara === "8" && SESSO8[b.sesso] ? " " + SESSO8[b.sesso] : "")) + "</td></tr>";
    });
    pagina("Start list " + GARE[g], html + "</table>");
  }
  function csvStart() {
    var r = [["gara", "pettorale", "equipaggio", "posto", "cognome", "nome", "societa", "nazione", "categoria", "sesso"]];
    startBarche("").forEach(function (b) { b.atleti.forEach(function (a) { r.push([GARE[b.gara], b.pettorale, b.equipaggio, a.posto, a.cognome, a.nome, a.societa, a.nazione, catLabel(b.categoria), b.gara === "8" ? b.sesso : a.sesso]); }); });
    scarica("start_list_" + D.impostazioni.edizione + ".csv", csv(r));
  }
  function csvAtleti() {
    var k = ["codice", "barca_id", "gara", "equipaggio", "categoria", "barca", "sesso_equipaggio", "posto", "cognome", "nome", "sesso", "nascita", "anno", "societa", "cod_societa", "nazione", "tessera", "da_verificare", "senior", "minorenne", "pettorale", "stato"];
    scarica("atleti_" + D.impostazioni.edizione + ".csv", csv([k].concat(D.atleti.map(function (a) { return k.map(function (x) { return a[x]; }); }))));
  }
  function csvIscrizioni() {
    var k = ["codice", "stato", "creata", "ref_cognome", "ref_nome", "email", "telefono", "societa", "nazione", "quota", "versato", "note"];
    scarica("iscrizioni_" + D.impostazioni.edizione + ".csv", csv([k.concat(["residuo", "ricevute"])].concat(D.iscrizioni.map(function (i) { return k.map(function (x) { return i[x]; }).concat([residuo(i), i.ricevute.map(function (r) { return r.url; }).join(" ")]); }))));
  }

  // funzioni condivise con la scheda Risultati (risultati-portale.js)
  if (window.OLCRisultati) OLCRisultati.init({ API: API, op: op, el: el, msg: msg, scarica: scarica, csv: csv, pagina: pagina, esc: esc, catLabel: catLabel,
    D: function () { return D; }, vista: function () { return VISTA; } });
  if (window.OLCPagamenti) OLCPagamenti.init({ op: op, el: el, msg: msg, caricaXLSX: caricaXLSX, ricarica: function () { return ricarica(); }, D: function () { return D; } });
  if (window.OLCArchivioPortale) OLCArchivioPortale.init({ API: API, op: op, el: el, msg: msg, scarica: scarica, catLabel: catLabel, D: function () { return D; } });

  // ---------- avvio ----------
  document.addEventListener("DOMContentLoaded", function () {
    if (!API) { $("#login-msg").appendChild(el("div", { class: "msg err", text: "Manca l'indirizzo dello script (config.js)." })); return; }
    document.querySelectorAll("#tabs button").forEach(function (b) { b.addEventListener("click", function () { mostra(b.dataset.t); }); });
    $("#entra").addEventListener("click", function () { var p = $("#pw").value; if (p) entra(p); });
    $("#pw").addEventListener("keydown", function (e) { if (e.key === "Enter") $("#entra").click(); });
    $("#esci").addEventListener("click", esci);
    $("#aggiorna").addEventListener("click", function () { ricarica().catch(function (e) { alert(e.message); }); });
    window.addEventListener("beforeunload", function (e) { if (Object.keys(PETT_MOD).length || Object.keys(BLOC_MOD).length) { e.preventDefault(); e.returnValue = ""; } });
    if (INCORPORA) {
      document.body.classList.add("incorporata");
      // dentro la pagina del Presidente: la password del portale, se c'è, altrimenti quella di Stefano (sola lettura)
      var ko = null, kn = null; try { ko = localStorage.getItem("olc_org"); kn = JSON.parse(localStorage.getItem("olc_nol") || "null"); } catch (e) {}
      if (!ko && kn) { SOLA = true; CK = "olc_pres_dati"; }
      // tornando alla pagina (per esempio dopo aver iscritto un invitato in un'altra scheda) i dati si aggiornano
      document.addEventListener("visibilitychange", function () { if (KEY && D && document.visibilityState === "visible") ricarica().catch(function () {}); });
      if (ko || kn) { $("#login").hidden = true; entra(ko || kn, true); }
      else $("#login-msg").appendChild(el("div", { class: "msg err", text: "Entra prima nella tua pagina con la password." }));
      return;
    }
    var k = null; try { k = localStorage.getItem("olc_org"); } catch (e) {}
    if (k) { $("#login").hidden = true; entra(k, true); }
  });
})();
