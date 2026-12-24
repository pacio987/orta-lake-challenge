/* Orta Lake Challenge – portale: scheda Pagamenti.
   Si caricano i movimenti scaricati dall'home banking (Excel o CSV) e l'esportazione di Satispay Business.
   Il portale cerca il codice dell'iscrizione (OLC27-0012) nella causale o nel messaggio, propone gli abbinamenti
   e, solo quando l'organizzatore preme «Registra», somma gli importi a quanto già ricevuto.
   Ogni movimento ha un'impronta (data, importo, descrizione): ricaricando lo stesso file non conta due volte. */
(function () {
  "use strict";
  var H = null, MOV = [], FILE = [], INVIA = true;

  function D() { return H.D(); }
  function el() { return H.el.apply(null, arguments); }
  function euro(n) { return (Math.round(Number(n || 0) * 100) / 100).toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + " €"; }
  function residuo(i) { return Math.max(0, Math.round(((i.quota || 0) - (i.versato || 0)) * 100) / 100); }
  function sq(s) { return String(s == null ? "" : s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim(); }

  // ---------- lettura dei file ----------
  function leggiFile(f) {
    var nome = f.name.toLowerCase();
    if (/\.(xlsx|xls|ods)$/.test(nome)) {
      return H.caricaXLSX().then(function (XLSX) {
        return f.arrayBuffer().then(function (buf) {
          var wb = XLSX.read(buf, { type: "array", cellDates: true });
          var ws = wb.Sheets[wb.SheetNames[0]];
          return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" });
        });
      });
    }
    return f.arrayBuffer().then(function (buf) {
      var t = new TextDecoder("utf-8").decode(buf);
      if (t.indexOf("\uFFFD") >= 0) t = new TextDecoder("windows-1252").decode(buf);   // file salvati da Excel in Windows
      return csvRighe(t.replace(/^\uFEFF/, ""));
    });
  }
  function csvRighe(t) {
    var prime = t.split(/\r?\n/).slice(0, 30).join("\n"), sep = ";", best = -1;
    [";", ",", "\t", "|"].forEach(function (s) { var n = prime.split(s).length; if (n > best) { best = n; sep = s; } });
    var righe = [], r = [], c = "", q = false;
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; continue; }
      if (ch === '"') q = true;
      else if (ch === sep) { r.push(c); c = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; r.push(c); righe.push(r); r = []; c = ""; }
      else c += ch;
    }
    if (c !== "" || r.length) { r.push(c); righe.push(r); }
    return righe;
  }

  // ---------- riconoscimento delle colonne ----------
  function trovaColonne(righe) {
    for (var i = 0; i < Math.min(righe.length, 40); i++) {
      var h = righe[i].map(function (x) { return sq(x).toLowerCase(); });
      var c = { data: -1, imp: -1, ent: -1, usc: -1, neg: -1, idt: -1, descr: [] }, pd = 9;
      h.forEach(function (x, j) {
        if (/^(data|date|datum)\b/.test(x)) { var p = /contab|operaz|esecuz|pagament|transaz/.test(x) ? 0 : /valuta/.test(x) ? 2 : 1; if (p < pd) { pd = p; c.data = j; } }
        else if (/^(importo|amount|ammontare|totale|valore)\b/.test(x) && c.imp < 0) c.imp = j;
        else if (/accredit|entrat|avere|incass/.test(x) && c.ent < 0) c.ent = j;
        else if (/addebit|uscit|^dare\b/.test(x) && c.usc < 0) c.usc = j;
        else if (/^(negozio|shop|store|punto vendita)\b/.test(x) && c.neg < 0) c.neg = j;
        else if (/^(id transazione|transaction id|id pagamento|payment id)$/.test(x) && c.idt < 0) c.idt = j;
        else if (/descriz|causale|dettagl|messagg|message|ordinante|nome|note|remittance|reference|riferimento/.test(x) && !/categor|codice/.test(x)) c.descr.push(j);
      });
      if (c.data >= 0 && (c.imp >= 0 || c.ent >= 0)) { c.riga = i; c.intest = righe[i]; return c; }
    }
    return null;
  }
  function numero(v) {
    if (typeof v === "number") return v;
    var s = String(v == null ? "" : v).replace(/[€\s]|EUR/gi, "");
    if (!s) return 0;
    var neg = /^-|-$|^\(.*\)$/.test(s); s = s.replace(/[()+-]/g, "");
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");        // 1.234,50
    else s = s.replace(/,/g, "");                                                // 1,234.50
    var n = Number(s); return isNaN(n) ? 0 : (neg ? -n : n);
  }
  function dataIso(v) {
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + "-" + ("0" + (v.getMonth() + 1)).slice(-2) + "-" + ("0" + v.getDate()).slice(-2);
    if (typeof v === "number" && v > 20000 && v < 80000) { var d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 10); }
    var s = String(v || "").trim(), m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (m) return (m[3].length === 2 ? "20" + m[3] : m[3]) + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0];
    return "";
  }
  function impronta(s) {   // FNV-1a a 32 bit, due volte con semi diversi
    function f(seme) { var h = seme >>> 0; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return ("0000000" + h.toString(16)).slice(-8); }
    return f(2166136261) + f(5381);
  }
  function movimenti(righe, nomeFile) {
    var c = trovaColonne(righe);
    if (!c) return { errore: "Non riconosco le colonne di «" + nomeFile + "»: servono almeno una colonna con la data e una con l'importo. Mandalo a Claude per adattare la lettura." };
    var testoTutto = sq(nomeFile + " " + c.intest.join(" ")), fonte = /SATISPAY/.test(testoTutto) || (c.neg >= 0 && c.idt >= 0) ? "satispay" : "banca";
    var usati = [c.data, c.imp, c.ent, c.usc, c.neg, c.idt];
    var out = [], visti = {}, uscite = 0;
    righe.slice(c.riga + 1).forEach(function (r) {
      if (!r || !r.join("").trim()) return;
      var data = dataIso(r[c.data]); if (!data) return;
      var imp = c.imp >= 0 && String(r[c.imp]).trim() !== "" ? numero(r[c.imp]) : numero(r[c.ent]) - (c.usc >= 0 ? Math.abs(numero(r[c.usc])) : 0);
      if (c.imp < 0 && c.ent >= 0 && !numero(r[c.ent])) imp = -Math.abs(numero(r[c.usc]));
      if (!(imp > 0)) { uscite++; return; }
      // descrizione: le colonne di causale/descrizione/messaggio se ci sono, altrimenti tutti i testi che restano
      var colonne = c.descr.length ? c.descr : fonte === "satispay" ? [] : r.map(function (x, j) { return j; }).filter(function (j) { return usati.indexOf(j) < 0; });
      var descr = colonne.map(function (j) { return r[j]; }).filter(function (x) { var v = String(x == null ? "" : x).trim();
          return v !== "" && !(x instanceof Date) && !/^\d{1,4}[\/.\-]\d{1,2}[\/.\-]\d{1,4}( \d{1,2}:\d{2}(:\d{2})?)?$/.test(v) && !/^(EUR|€)$/i.test(v) && !/^(approvato|accepted|completato|completed|eseguito)$/i.test(v); })
        .map(function (x) { return String(x).trim(); }).join(" · ");
      var neg = c.neg >= 0 ? String(r[c.neg] || "").trim() : "";
      if (fonte === "satispay") {
        var ora = r[c.data] instanceof Date ? " ore " + ("0" + r[c.data].getHours()).slice(-2) + ":" + ("0" + r[c.data].getMinutes()).slice(-2) : "";
        descr = "Satispay" + (neg ? " · " + neg : "") + ora + (descr ? " · " + descr : "");
      }
      var idt = c.idt >= 0 ? String(r[c.idt] || "").trim() : "";
      var base = fonte + "|" + data + "|" + imp.toFixed(2) + "|" + sq(descr), k = (visti[base] = (visti[base] || 0) + 1);
      out.push({ id: idt ? fonte + "-" + idt : impronta(base) + (k > 1 ? "-" + k : ""), data: data, importo: Math.round(imp * 100) / 100, descrizione: descr, fonte: fonte, negozio: neg });
    });
    return { movimenti: out, uscite: uscite, fonte: fonte };
  }

  // ---------- abbinamento alle iscrizioni ----------
  function abbina(lista) {
    var dd = D(), ed = String(dd.impostazioni.edizione).slice(2), gia = {}, perCod = {};
    (dd.movimenti || []).forEach(function (m) { gia[m.id] = m; perCod[m.codice] = (perCod[m.codice] || 0) + 1; });
    var isc = {}; dd.iscrizioni.forEach(function (i) { isc[i.codice] = i; });
    var resti = {}; dd.iscrizioni.forEach(function (i) { resti[i.codice] = residuo(i); });
    var re = new RegExp("OLC\\s*" + ed + "\\s*[-–_/. ]?\\s*0*(\\d{1,4})(?!\\d)", "g");
    // quanto resta da pagare tenendo conto dei movimenti già abbinati in questo stesso caricamento
    var rimasto = {}; Object.keys(resti).forEach(function (k) { rimasto[k] = resti[k]; });
    lista.forEach(function (m) {
      m.note = []; m.codice = ""; m.scelto = false; m.tipo = "";
      if (gia[m.id]) { m.tipo = "gia"; m.codice = gia[m.id].codice; return; }
      var t = sq(m.descrizione), trovati = {}, x;
      re.lastIndex = 0;
      while ((x = re.exec(t))) { var cod = "OLC" + ed + "-" + ("000" + x[1]).slice(-4); if (isc[cod]) trovati[cod] = 1; }
      var cc = Object.keys(trovati);
      if (cc.length === 1) { m.codice = cc[0]; m.tipo = "codice"; rimasto[m.codice] -= m.importo; }
      else if (cc.length > 1) { m.tipo = "piu"; m.note.push("contiene più codici (" + cc.join(", ") + "): scegli a quale registrarlo, il resto va inserito a mano"); m.codice = cc[0]; }
    });
    // poi chi ha il cognome del referente nella causale, infine il nome della società e, per Satispay, l'importo
    lista.slice().sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; }).forEach(function (m) { if (!m.tipo) senzaCodice(m, 1); });
    lista.slice().sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; }).forEach(function (m) { if (!m.tipo) senzaCodice(m, 2); });
    lista.forEach(function (m) { if (m.tipo !== "gia") controlla(m, isc, resti, perCod); });

    function senzaCodice(m, fase) {
      var tt = " " + sq(m.descrizione) + " ";
      var aperte = dd.iscrizioni.filter(function (i) { return i.stato !== "annullata" && rimasto[i.codice] > 0.009; });
      var cand = aperte.filter(function (i) {
        var cg = sq(i.ref_cognome), so = sq(i.societa);
        if (fase === 1) return cg.length >= 3 && tt.indexOf(" " + cg + " ") >= 0;
        return so.length >= 6 && tt.indexOf(" " + so + " ") >= 0;
      });
      var esatti = cand.filter(function (i) { return Math.abs(rimasto[i.codice] - m.importo) < 0.01; });
      var pick = esatti.length === 1 ? esatti[0] : (cand.length === 1 ? cand[0] : null);
      if (pick) {
        m.codice = pick.codice; m.tipo = "probabile"; rimasto[m.codice] -= m.importo;
        m.note.push("nessun codice nella causale: abbinato per " + (fase === 1 ? "cognome del referente" : "nome della società") + (esatti.length === 1 ? " e importo" : "") + ", controlla");
        return;
      }
      if (fase === 1) { if (cand.length > 1) m.note.push("cognome di più iscrizioni: " + cand.map(function (i) { return i.codice; }).join(", ")); return; }
      if (m.fonte === "satispay") {
        // l'esportazione di Satispay non riporta il messaggio: si propone chi deve proprio quell'importo ed era già iscritto
        var perImp = aperte.filter(function (i) { return Math.abs(rimasto[i.codice] - m.importo) < 0.01 && String(i.creata).slice(0, 10) <= m.data; });
        var conRic = perImp.filter(function (i) { return i.ricevute && i.ricevute.length; });
        var sc = conRic.length === 1 ? conRic[0] : (perImp.length === 1 ? perImp[0] : null);
        if (sc) { m.codice = sc.codice; m.tipo = "probabile"; rimasto[m.codice] -= m.importo; m.note.push("Satispay non riporta il messaggio: è l'unica iscrizione " + (conRic.length === 1 ? "con una ricevuta caricata " : "") + "che deve proprio questo importo, controlla"); return; }
        if (perImp.length) m.note.push("devono questo importo: " + perImp.slice(0, 6).map(function (i) { return i.codice + " " + i.ref_cognome + (i.ricevute && i.ricevute.length ? " (ricevuta)" : ""); }).join(", ") + (perImp.length > 6 ? "…" : ""));
      } else if (cand.length > 1) m.note.push("società di più iscrizioni: " + cand.map(function (i) { return i.codice; }).join(", "));
      m.tipo = "nessuno";
    }
  }
  function controlla(m, isc, resti, perCod) {
    m.note = m.note.filter(function (n) { return !/^(già pagata|annullata|importo|forse|c'è già)/.test(n); });
    var i = isc[m.codice]; if (!i) { m.scelto = false; return; }
    var r = resti[m.codice];
    if (i.stato === "annullata") m.note.push("annullata");
    if (r <= 0) m.note.push("già pagata per intero: controlla prima di registrare");
    else if (Math.abs(r - m.importo) >= 0.01) m.note.push("importo diverso da quanto manca (" + euro(r) + ")");
    if (i.versato > 0 && !perCod[m.codice] && Math.abs(i.versato - m.importo) < 0.01) m.note.push("forse già registrato a mano: risultano ricevuti " + euro(i.versato));
    if (uguali()[m.codice + "|" + m.data + "|" + m.importo.toFixed(2)]) m.note.push("c'è già un movimento registrato con la stessa data e lo stesso importo: forse è lo stesso");
    m.scelto = m.tipo === "codice" && i.stato !== "annullata" && r > 0 && !m.note.some(function (n) { return /^(forse|c'è già)/.test(n); });
  }

  var NEG = {};
  function riabbina() { abbina(MOV.filter(function (m) { return !m.negozio || NEG[m.negozio]; })); }
  function negoziScelti(nomi) {
    var salvati = null; try { salvati = JSON.parse(localStorage.getItem("olc_satispay_negozi") || "null"); } catch (e) {}
    nomi.forEach(function (n) {
      if (NEG.hasOwnProperty(n)) return;
      NEG[n] = salvati && salvati.hasOwnProperty(n) ? !!salvati[n] : (/orta|olc|lake|challenge|regat|canottaggio/i.test(n) || nomi.length === 1);
    });
    return NEG;
  }
  function uguali() { var o = {}; (D().movimenti || []).forEach(function (x) { o[x.codice + "|" + x.data + "|" + Number(x.importo).toFixed(2)] = 1; }); return o; }

  // ---------- vista ----------
  function vista(box) {
    box.innerHTML = "";
    var dd = D(), c = el("div", { class: "card" }, [el("h2", { text: "Pagamenti dalla banca e da Satispay" }),
      el("p", { class: "lab", text: "Carica i movimenti scaricati dall'home banking (Excel o CSV) e l'esportazione dei pagamenti di Satispay Business. " +
        "Il portale cerca il codice dell'iscrizione nella causale e propone gli abbinamenti: non registra nulla finché non premi «Registra». " +
        "Puoi caricare anche estratti che si sovrappongono: i movimenti già registrati vengono riconosciuti e non contano due volte." })]);
    var inp = el("input", { type: "file", accept: ".csv,.txt,.xlsx,.xls,.ods", multiple: "multiple" });
    var esito = el("div");
    inp.addEventListener("change", function () {
      var files = [].slice.call(inp.files); if (!files.length) return;
      esito.innerHTML = ""; esito.appendChild(el("p", { class: "lab", text: "Lettura dei file…" }));
      Promise.all(files.map(function (f) { return leggiFile(f).then(function (r) { return { nome: f.name, r: movimenti(r, f.name) }; }, function (e) { return { nome: f.name, r: { errore: "«" + f.name + "»: " + e.message } }; }); }))
        .then(function (ris) {
          MOV = []; FILE = [];
          ris.forEach(function (x) {
            if (x.r.errore) { FILE.push({ nome: x.nome, errore: x.r.errore }); return; }
            FILE.push({ nome: x.nome, n: x.r.movimenti.length, uscite: x.r.uscite, fonte: x.r.fonte });
            MOV = MOV.concat(x.r.movimenti);
          });
          var ids = {}; MOV = MOV.filter(function (m) { if (ids[m.id]) return false; ids[m.id] = 1; return true; });   // stesso movimento in due file
          MOV.sort(function (a, b) { return a.data < b.data ? -1 : a.data > b.data ? 1 : 0; });
          negoziScelti(MOV.filter(function (m) { return m.negozio; }).map(function (m) { return m.negozio; })); riabbina(); tabella(esito);
        });
    });
    c.appendChild(el("label", { class: "f" }, [el("span", { class: "lab", text: "File dei movimenti" }), inp]));
    c.appendChild(esito);
    box.appendChild(c);
    if (MOV.length) tabella(esito);

    var reg = (dd.movimenti || []).slice().sort(function (a, b) { return String(b.registrato).localeCompare(String(a.registrato)); });
    var c2 = el("div", { class: "card" }, [el("h2", { text: "Movimenti già registrati (" + reg.length + ")" })]);
    if (!reg.length) c2.appendChild(el("p", { class: "vuoto", text: "Ancora nessuno." }));
    else {
      var tot = reg.reduce(function (s, m) { return s + m.importo; }, 0);
      c2.appendChild(el("p", { class: "lab", text: "Totale " + euro(tot) + ". Per correggere un abbinamento sbagliato, cambia l'importo ricevuto nella scheda dell'iscrizione." }));
      var t = el("table", { class: "mov" }, [el("tr", {}, ["Data", "Importo", "Iscrizione", "Fonte", "Descrizione"].map(function (x) { return el("th", { text: x }); }))]);
      reg.slice(0, 300).forEach(function (m) { t.appendChild(el("tr", {}, [el("td", { text: gma(m.data) }), el("td", { class: "r", text: euro(m.importo) }), el("td", { text: m.codice }), el("td", { text: m.fonte }), el("td", { class: "descr", text: m.descrizione, title: m.descrizione })])); });
      c2.appendChild(el("div", { class: "scorri" }, [t]));
    }
    box.appendChild(c2);
  }
  function gma(iso) { return String(iso || "").slice(0, 10).split("-").reverse().join("/"); }
  function tabella(box) {
    box.innerHTML = "";
    var dd = D(), isc = {}, resti = {}, perCod = {};
    dd.iscrizioni.forEach(function (i) { isc[i.codice] = i; resti[i.codice] = residuo(i); });
    (dd.movimenti || []).forEach(function (m) { perCod[m.codice] = (perCod[m.codice] || 0) + 1; });
    FILE.forEach(function (f) {
      box.appendChild(f.errore ? el("div", { class: "msg err", text: f.errore })
        : el("p", { class: "lab", text: "«" + f.nome + "» (" + (f.fonte === "satispay" ? "Satispay" : "banca") + "): " + f.n + (f.n === 1 ? " entrata" : " entrate") + (f.uscite ? ", " + f.uscite + (f.uscite === 1 ? " uscita o riga senza importo ignorata" : " uscite o righe senza importo ignorate") : "") }));
    });
    // l'esportazione di Satispay comprende tutti i negozi (anche quelli delle traversate): si tengono solo quelli scelti
    var negozi = {}; MOV.forEach(function (m) { if (m.negozio) negozi[m.negozio] = (negozi[m.negozio] || 0) + 1; });
    var nomiNeg = Object.keys(negozi).sort();
    if (nomiNeg.length) {
      var selNeg = negoziScelti(nomiNeg);
      var riga = el("div", { class: "filtri" }, [el("span", { class: "lab", text: "Negozi Satispay da considerare: " })]);
      nomiNeg.forEach(function (n) {
        riga.appendChild(el("label", { class: "chip" + (selNeg[n] ? " on" : "") }, [el("input", { type: "checkbox", checked: !!selNeg[n], onchange: function () {
          selNeg[n] = this.checked; try { localStorage.setItem("olc_satispay_negozi", JSON.stringify(selNeg)); } catch (e) {} riabbina(); tabella(box); } }), " " + n + " (" + negozi[n] + ")"]));
      });
      box.appendChild(riga);
      if (!nomiNeg.some(function (n) { return selNeg[n]; })) box.appendChild(el("p", { class: "msg att", text: "Scegli il negozio Satispay dell'Orta Lake Challenge: gli altri pagamenti non vengono mostrati." }));
    }
    var fuori = MOV.filter(function (m) { return m.negozio && !NEG[m.negozio]; }).length;
    if (fuori) box.appendChild(el("p", { class: "lab", text: fuori + " pagamenti Satispay di altri negozi non vengono mostrati." }));
    var nuovi = MOV.filter(function (m) { return m.tipo !== "gia" && !(m.negozio && !NEG[m.negozio]); }), gia = MOV.filter(function (m) { return m.tipo === "gia"; }).length;
    if (gia) box.appendChild(el("p", { class: "lab", text: gia + " movimenti di questi file sono già registrati e non vengono mostrati." }));
    if (!nuovi.length) { box.appendChild(el("p", { class: "vuoto", text: "Nessun movimento nuovo da registrare." })); return; }
    var opzioni = dd.iscrizioni.filter(function (i) { return i.stato !== "annullata"; }).sort(function (a, b) { return a.codice < b.codice ? -1 : 1; });
    var t = el("table", { class: "mov" }, [el("tr", {}, ["", "Data", "Importo", "Descrizione", "Iscrizione", ""].map(function (x) { return el("th", { text: x }); }))]);
    var gruppi = [["codice", "Con il codice nella causale"], ["piu", "Con più codici"], ["probabile", "Abbinati per cognome: da controllare"], ["nessuno", "Da abbinare a mano (o da lasciare: per esempio pagamenti che non riguardano l'OLC)"]];
    gruppi.forEach(function (g) {
      var mm = nuovi.filter(function (m) { return m.tipo === g[0]; }); if (!mm.length) return;
      t.appendChild(el("tr", { class: "gruppo" }, [el("td", { colspan: "6", text: g[1] + " (" + mm.length + ")" })]));
      mm.forEach(function (m) {
        var chk = el("input", { type: "checkbox", checked: m.scelto, disabled: !m.codice });
        var nota = el("div", { class: "nota" });
        function note() { nota.innerHTML = ""; m.note.forEach(function (n) { nota.appendChild(el("div", { text: "⚠ " + n })); }); }
        var sel = el("select", { onchange: function () {
          m.codice = this.value; if (m.tipo === "nessuno" && m.codice) m.tipo = "manuale";
          controlla(m, isc, resti, perCod); if (m.codice && m.tipo === "manuale") m.scelto = true;
          chk.disabled = !m.codice; chk.checked = m.scelto; note(); totale();
        } }, [el("option", { value: "", text: "— non registrare —" })].concat(opzioni.map(function (i) {
          return el("option", { value: i.codice, selected: i.codice === m.codice, text: i.codice + " · " + i.ref_cognome + " " + i.ref_nome + " · " + (residuo(i) > 0 ? "mancano " + euro(residuo(i)) : "pagata") });
        })));
        chk.addEventListener("change", function () { m.scelto = this.checked; totale(); });
        note();
        t.appendChild(el("tr", { class: m.tipo }, [el("td", {}, [chk]), el("td", { text: gma(m.data) }), el("td", { class: "r", text: euro(m.importo) }),
          el("td", { class: "descr", text: m.descrizione, title: m.descrizione }), el("td", {}, [sel, nota]), el("td")]));
      });
    });
    box.appendChild(el("div", { class: "scorri" }, [t]));
    var inv = el("input", { type: "checkbox", checked: INVIA, onchange: function () { INVIA = this.checked; } });
    var btn = el("button", { onclick: registra });
    var area = el("div");
    box.appendChild(el("div", { class: "azioni" }, [btn, el("label", {}, [inv, " manda la mail «Iscrizione confermata» a chi completa il pagamento"])]));
    box.appendChild(area);
    function scelti() { return nuovi.filter(function (m) { return m.scelto && m.codice; }); }
    function totale() { var s = scelti(); btn.textContent = "Registra " + s.length + (s.length === 1 ? " pagamento" : " pagamenti") + " (" + euro(s.reduce(function (a, m) { return a + m.importo; }, 0)) + ")"; btn.disabled = !s.length; }
    function registra() {
      var s = scelti(); if (!s.length) return;
      var avvisi = s.filter(function (m) { return m.note.length; }).length;
      if (!confirm("Registrare " + s.length + " pagamenti" + (avvisi ? " (" + avvisi + " con un avviso)" : "") + "?" + (INVIA ? "\nA chi completa il pagamento parte la mail di conferma." : ""))) return;
      btn.disabled = true; btn.textContent = "Registrazione…";
      H.op("movimenti", { invia: INVIA, movimenti: s.map(function (m) { return { id: m.id, data: m.data, importo: m.importo, descrizione: m.descrizione, fonte: m.fonte, codice: m.codice }; }) })
        .then(function (r) {
          var conf = r.esiti.filter(function (x) { return x.inviata; }).length, sald = r.esiti.filter(function (x) { return x.saldata; }).length;
          MOV = MOV.filter(function (m) { return !s.some(function (x) { return x.id === m.id; }); });
          return H.ricarica().then(function () {
            H.msg(document.querySelector("#v-pagamenti .card"), "Registrati " + r.registrati + " pagamenti su " + r.esiti.length + " iscrizioni: " + sald + " ora pagate per intero" + (INVIA ? ", " + conf + " mail di conferma inviate" : "") + "." + (r.saltati.length ? " " + r.saltati.length + " non registrati (già presenti o non validi)." : ""));
          });
        })
        .catch(function (e) { btn.disabled = false; totale(); H.msg(area, e.message, "err"); });
    }
    totale();
  }

  window.OLCPagamenti = { init: function (h) { H = h; }, vista: vista,
    _prova: { csvRighe: csvRighe, movimenti: movimenti, numero: numero, dataIso: dataIso, abbina: abbina } };
})();
