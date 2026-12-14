/* Orta Lake Challenge – archivio storico del sito (scheda Esportazioni del portale).
   Prepara iscritti, start list, classifiche e trofei nel formato delle pagine del sito (come il 2026)
   e li fa pubblicare dallo script in archivio/<anno>/ del repository. */
(function () {
  "use strict";
  var P = null, CFG = null;
  var VOCI = [
    { k: "iscritti", t: "Elenco iscritti", d: "Tutti gli iscritti di ogni gara, senza pettorali." },
    { k: "startlist", t: "Start list", d: "Iscritti con pettorale (e blocco orario degli otto). Da pubblicare quando i pettorali sono definitivi." },
    { k: "risultati", t: "Classifiche", d: "Arrivati di tutte le gare, con posizioni e tempi. Da pubblicare quando le classifiche sono definitive." },
    { k: "trofei", t: "Vincitori dei trofei", d: "Dalle classifiche attuali, come nella scheda Trofei e premiazione." }];
  var RANK = { S2: 1, JN: 2, GR: 3, UN: 4, VT: 5, CD: 1, AC: 2, B2: 3, B1: 4, PR3: 1 };
  function rank(c, gara) { if (gara === "8") return RANK[c] || 9; return /^M[A-M]$/.test(c) ? 4 + "ABCDEFGHIJKLM".indexOf(c.charAt(1)) : (RANK[c] || 99); }
  var GEN = { M: 1, F: 2, O: 3 };
  function titolo(s) { return String(s || "").toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, function (m, a, b) { return a + b.toUpperCase(); }); }
  function soc(a) { return a.societa + (a.nazione && a.nazione !== "ITA" ? " (" + a.nazione + ")" : ""); }
  function band(n) { var l = (CFG && CFG.nazioni) || []; for (var i = 0; i < l.length; i++) if (l[i][0] === (n || "ITA")) return l[i][1]; return ""; }
  function posto(p) { return p === "cox" ? "tim." : String(p); }
  function genEq(s) { return s === "O" ? "Mix" : s || ""; }
  function config() {
    if (CFG) return Promise.resolve(CFG);
    return fetch(P.API + "?azione=config").then(function (r) { return r.json(); }).then(function (c) { CFG = c.config || c; return CFG; });
  }

  /** Iscritti (e start list con i pettorali), stesso formato di dati.json e startlist.json del 2026 */
  function elenchi(conPettorali) {
    var at = P.D().atleti.filter(function (a) { return a.stato !== "annullata"; });
    if (conPettorali) at = at.filter(function (a) { return a.pettorale !== "" && a.pettorale != null; });
    var pre = conPettorali ? "startlist_" : "iscritti_", o = {};
    o[pre + "1x"] = []; o[pre + "8p"] = []; o[pre + "1000"] = []; o[pre + "pr3"] = [];
    at.forEach(function (a) {
      var base = { atleta: titolo(a.cognome) + " " + titolo(a.nome), societa: soc(a), anno_nascita: Number(a.anno) || "", bandiera: band(a.nazione) };
      if (conPettorali) base.pettorale = Number(a.pettorale);
      if (a.gara === "1x" || a.gara === "1000") {
        base.categoria = P.catLabel(a.categoria); base.genere = a.sesso; base.categoria_rank = rank(a.categoria, a.gara); base.genere_rank = GEN[a.sesso] || 9;
        if (conPettorali && a.gara === "1000") { base.gara = ""; base.orario = ""; }
        o[pre + a.gara].push(base);
      } else if (a.gara === "8" || a.gara === "pr3") {
        base.equipaggio = a.equipaggio; base.posto = posto(a.posto); base.categoria = P.catLabel(a.categoria);
        base.genere_equipaggio = a.gara === "8" ? genEq(a.sesso_equipaggio) : ""; base.barca = a.gara === "8" ? (a.barca === "org" ? "Barca dell'organizzazione" : "Barca propria") : "";
        base.categoria_rank = rank(a.categoria, a.gara); base.genere_rank = GEN[a.sesso_equipaggio] || 9;
        if (conPettorali && a.gara === "8") base.orario = a.blocco || "";
        o[pre + (a.gara === "8" ? "8p" : "pr3")].push(base);
      }
    });
    var POSTI = { "tim.": 9 };
    [pre + "8p", pre + "pr3"].forEach(function (k) {
      o[k].sort(function (a, b) { return (a.pettorale || 0) - (b.pettorale || 0) || a.equipaggio.localeCompare(b.equipaggio) || (POSTI[a.posto] || Number(a.posto)) - (POSTI[b.posto] || Number(b.posto)); });
    });
    return o;
  }

  function prepara(k) {
    return config().then(function () {
      if (k === "iscritti") return elenchi(false);
      if (k === "startlist") return elenchi(true);
      if (k === "risultati") return OLCRisultati.perArchivio("risultati");
      return OLCRisultati.perArchivio("trofei");
    });
  }
  function conta(k, c) {
    if (k === "trofei") return (c.otto || []).length + (c.singoli || []).length ? "trofei con i vincitori" : "nessun vincitore ancora";
    var n = {}; Object.keys(c).forEach(function (x) { if (Array.isArray(c[x])) n[x.split("_")[1]] = c[x].length; });
    return ["1x", "8p", "1000", "pr3"].filter(function (g) { return n[g]; }).map(function (g) { return n[g] + ({ "1x": " singoli", "8p": " posti negli otto", "1000": " giovanili", pr3: " posti PR3ii" })[g]; }).join(", ") || "vuoto";
  }

  function card() {
    var c = P.el("div", { class: "card" }, [P.el("h2", { text: "Archivio storico del sito" }),
      P.el("p", { class: "lab", text: "Copia sul sito, nell'archivio dell'edizione, iscritti, start list, classifiche e trofei. Restano visibili anche negli anni successivi, scegliendo l'anno in alto nelle pagine. Ogni pulsante sostituisce la versione già pubblicata di quel file." })]);
    var corpo = P.el("div", {}, [P.el("p", { class: "lab", text: "Controllo lo stato…" })]);
    c.appendChild(corpo);
    P.op("archivio_stato").then(function (st) {
      corpo.innerHTML = "";
      if (!st.chiave) corpo.appendChild(P.el("div", { class: "msg att", text: "Manca la chiave GitHub: impostala dal Foglio, menu OLC > Imposta la chiave GitHub per l'archivio. Senza, i file si possono solo scaricare." }));
      var base = "https://" + st.repo.split("/")[0] + ".github.io/" + st.repo.split("/")[1] + "/";
      VOCI.forEach(function (v) {
        var area = P.el("div");
        var quando = st.file[v.k] ? "pubblicato il " + st.file[v.k] : "non ancora pubblicato";
        var bP = P.el("button", { text: "Pubblica nell'archivio " + st.anno }), bS = P.el("button", { class: "sec", text: "Scarica il file" });
        bP.disabled = !st.chiave;
        bS.addEventListener("click", function () { prepara(v.k).then(function (x) { P.scarica(v.k + "_" + st.anno + ".json", JSON.stringify(x, null, 1), "application/json"); }); });
        bP.addEventListener("click", function () {
          bP.disabled = true; area.innerHTML = ""; area.appendChild(P.el("p", { class: "lab", text: "Preparo i dati…" }));
          prepara(v.k).then(function (x) {
            var avviso = "";
            if (v.k === "risultati" || v.k === "trofei") {
              var nd = OLCRisultati.nonDefinitive();
              if (nd.length) avviso = "\n\nAttenzione: non sono ancora segnate come definitive le classifiche di " + nd.join(", ") + ".";
            }
            if (!confirm("Pubblicare «" + v.t + "» nell'archivio " + st.anno + " del sito?\nContenuto: " + conta(v.k, x) + "." + avviso + (st.file[v.k] ? "\n\nSostituisce la versione pubblicata il " + st.file[v.k] + "." : ""))) { bP.disabled = false; area.innerHTML = ""; return; }
            area.innerHTML = ""; area.appendChild(P.el("p", { class: "lab", text: "Pubblico sul sito…" }));
            return P.op("archivio_pubblica", { file: v.k, contenuto: x }).then(function (r) {
              area.innerHTML = ""; bP.disabled = false;
              riga.querySelector(".quando").textContent = "pubblicato il " + r.quando;
              area.appendChild(P.el("div", { class: "msg ok" }, ["Pubblicato. Il sito si aggiorna entro un paio di minuti: ", P.el("a", { href: base + ({ iscritti: "iscritti.html", startlist: "startlist.html", risultati: "arrivi.html", trofei: "trofei.html" })[v.k] + "?anno=" + st.anno, target: "_blank", rel: "noopener", text: "apri la pagina" }), "."]));
            });
          }).catch(function (e) { bP.disabled = false; area.innerHTML = ""; area.appendChild(P.el("div", { class: "msg err", text: e.message })); });
        });
        var riga = P.el("div", { class: "arch-riga" }, [P.el("div", {}, [P.el("b", { text: v.t }), P.el("div", { class: "lab", text: v.d }), P.el("div", { class: "lab quando", text: quando })]),
          P.el("div", { class: "azioni" }, [bP, bS])]);
        corpo.appendChild(riga); corpo.appendChild(area);
      });
      corpo.appendChild(P.el("p", { class: "lab" }, ["Archivio pubblico: ", P.el("a", { href: base, target: "_blank", rel: "noopener", text: base })]));
    }).catch(function (e) { corpo.innerHTML = ""; corpo.appendChild(P.el("div", { class: "msg err", text: e.message })); });
    return c;
  }
  window.OLCArchivioPortale = { init: function (p) { P = p; }, card: card, _elenchi: elenchi, _cfg: function (c) { CFG = c; } };
})();
