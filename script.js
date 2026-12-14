/* Archivio delle edizioni: i dati di ogni anno stanno in archivio/<anno>/ e archivio/edizioni.json li elenca.
   ?anno=2026 nell'indirizzo sceglie l'edizione; senza, si apre la più recente. */
const OLCArchivio = (function(){
  const richiesto = Number(new URLSearchParams(location.search).get("anno")) || null;
  let pronto = null;
  function edizioni(){
    if(!pronto) pronto = fetch("archivio/edizioni.json", {cache:"no-cache"}).then(r => r.ok ? r.json() : []).catch(() => [])
      .then(lista => { lista.sort((a,b) => b.anno - a.anno); const ed = lista.find(x => x.anno === richiesto) || lista[0] || null; intesta(ed, lista); return {ed, lista}; });
    return pronto;
  }
  function conAnno(href, anno){ const u = new URL(href, location.href); u.searchParams.set("anno", anno); return u.pathname.split("/").pop() + u.search + u.hash; }
  function intesta(ed, lista){
    if(!ed) return;
    const eb = document.querySelector("header .eyebrow");
    if(eb && ed.date){
      let t = eb.textContent.replace(/\s*·?\s*Lago d'Orta\s*·.*$/, "").replace(/\s*·\s*Edizione \d{4}.*$/, "").trim();
      eb.textContent = (t ? t + " · " : "") + "Lago d'Orta · " + ed.date;
    }
    document.querySelectorAll('a[href$=".html"], a[href*=".html#"]').forEach(a => {
      const h = a.getAttribute("href"); if(/^https?:|live\.html/.test(h)) return; a.setAttribute("href", conAnno(h, ed.anno));
    });
    if(lista.length > 1){
      const nav = document.createElement("nav"); nav.className = "anni"; nav.setAttribute("aria-label", "Edizione");
      nav.innerHTML = "<span>Edizione</span>" + lista.map(x => `<a href="${conAnno(location.pathname.split("/").pop() || "index.html", x.anno)}"${x.anno===ed.anno ? ' aria-current="page"' : ""}>${x.anno}</a>`).join("");
      const m = document.querySelector("main"); if(m) m.insertBefore(nav, m.firstChild);
    }
    document.title = document.title.replace(/ — Orta Lake Challenge( \d{4})?$/, " — Orta Lake Challenge " + ed.anno);
  }
  /** Legge un file dell'edizione scelta (dati.json, startlist.json, risultati.json, trofei.json); se manca, oggetto vuoto */
  function carica(nome){
    return edizioni().then(({ed}) => ed ? fetch("archivio/" + ed.anno + "/" + nome, {cache:"no-cache"}).then(r => r.ok ? r.json() : {}) : {});
  }
  document.addEventListener("DOMContentLoaded", edizioni);
  return { carica, edizioni };
})();

/* PR3ii (dal 2027): sezione in più nelle pagine dei 1000 m, con gli equipaggi come negli otto */
function sezionePR3(dati, tipo){
  if(!dati || !dati.length) return;
  const main = document.querySelector("main");
  const titoli = { iscritti: "PR3ii (4x+)", startlist: "PR3ii (4x+) — start list", arrivi: "PR3ii (4x+) — classifica" };
  const testa = tipo === "arrivi" ? '<th></th><th>Posto</th><th>Atleta</th><th></th><th>Società</th>' : '<th></th><th>Posto</th><th>Atleta</th><th>Anno</th><th></th><th>Società</th>';
  main.insertAdjacentHTML("beforeend", `<section><div class="sezione-titolo"><h2>${titoli[tipo]}</h2><span class="conteggio" id="conteggio-pr3"></span></div>
    <input class="filtro" id="filtro-pr3" type="text" placeholder="Cerca per equipaggio, nome o società…">
    <table id="tabella-pr3"><thead><tr>${testa}</tr></thead><tbody></tbody></table><p class="vuoto" style="display:none"></p></section>`);
  const opt = { tabellaId: "#tabella-pr3", filtroId: "filtro-pr3", conteggioId: "conteggio-pr3" };
  if(tipo === "arrivi") inizializzaClassificaEquipaggi(dati, opt);
  else if(tipo === "startlist") inizializzaStartListEquipaggi(dati, opt);
  else inizializzaTabellaEquipaggi(dati, opt);
}

function normalizza(s){ return (s||"").toString().toLowerCase(); }

function chiave(r, k){
  if(k==="categoria") return [r.categoria_rank, r.genere_rank, normalizza(r.atleta)];
  if(k==="genere") return [r.genere_rank, r.categoria_rank, normalizza(r.atleta)];
  if(k==="pettorale") return [r.pettorale ?? 9999, normalizza(r.atleta)];
  if(k==="orario") return [r.orario || "", r.pettorale ?? 9999];
  return normalizza(r[k]);
}
function confronta(a, b){
  if(Array.isArray(a)){
    for(let i=0;i<a.length;i++){ if(a[i]<b[i]) return -1; if(a[i]>b[i]) return 1; }
    return 0;
  }
  return a<b ? -1 : a>b ? 1 : 0;
}

/* Tabella "semplice": una riga per persona, ordinabile cliccando le intestazioni.
   Usata dalla pagina 1x e dalla pagina delle categorie giovanili. */
function inizializzaTabellaSemplice(dati, opt){
  dati = dati || [];
  const corpo = document.querySelector(opt.tabellaId + " tbody");
  const conteggio = document.getElementById(opt.conteggioId);
  const filtro = document.getElementById(opt.filtroId);
  const vuoto = document.querySelector(opt.tabellaId).nextElementSibling;
  let ordineChiave = "categoria", ordineAsc = true;

  function disegna(){
    const q = normalizza(filtro.value);
    let righe = dati.filter(r => normalizza(r.atleta+" "+r.societa+" "+r.categoria+" "+r.genere).includes(q));
    righe.sort((a,b)=>confronta(chiave(a,ordineChiave), chiave(b,ordineChiave)));
    if(!ordineAsc) righe.reverse();
    corpo.innerHTML = righe.map(r =>
      `<tr><td>${r.atleta}</td><td>${r.categoria}</td><td>${r.genere||""}</td><td>${r.anno_nascita||""}</td><td>${r.bandiera||""}</td><td>${r.societa}</td></tr>`
    ).join("");
    conteggio.textContent = dati.length===0 ? (opt.messaggioSeVuoto || "nessun iscritto per ora") :
      righe.length + " iscritti" + (righe.length!==dati.length ? " (su "+dati.length+")" : "");
    vuoto.textContent = dati.length===0 ? (opt.messaggioSeVuoto || "Nessun iscritto per ora.") : "Nessun risultato per questa ricerca.";
    vuoto.style.display = righe.length ? "none" : "block";
  }
  filtro.addEventListener("input", disegna);
  document.querySelectorAll(opt.tabellaId + ' thead th').forEach(th=>{
    th.addEventListener("click", ()=>{
      const c = th.dataset.key;
      if(!c) return;
      ordineAsc = (c===ordineChiave) ? !ordineAsc : true;
      ordineChiave = c;
      disegna();
    });
  });
  disegna();
}

/* Tabella raggruppata per equipaggio (8+): il filtro tiene l'equipaggio intero
   se un membro qualsiasi combacia con la ricerca. */
function inizializzaTabellaEquipaggi(dati, opt){
  dati = dati || [];
  const corpo = document.querySelector(opt.tabellaId + " tbody");
  const conteggio = document.getElementById(opt.conteggioId);
  const filtro = document.getElementById(opt.filtroId);
  const vuoto = document.querySelector(opt.tabellaId).nextElementSibling;

  function disegna(){
    const q = normalizza(filtro.value);
    const equipaggi = {};
    dati.forEach(r=>{ (equipaggi[r.equipaggio] ||= []).push(r); });
    const nomi = Object.keys(equipaggi).sort((a,b)=>{
      const ra = equipaggi[a][0], rb = equipaggi[b][0];
      const ka = [ra.categoria_rank, ra.genere_rank, a.toLowerCase()];
      const kb = [rb.categoria_rank, rb.genere_rank, b.toLowerCase()];
      for(let i=0;i<ka.length;i++){ if(ka[i]<kb[i]) return -1; if(ka[i]>kb[i]) return 1; }
      return 0;
    });
    let html = "";
    let nCrew = 0, nAtleti = 0;
    nomi.forEach(nome=>{
      const membri = equipaggi[nome];
      const combacia = q==="" || normalizza(nome+" "+membri.map(m=>m.atleta+" "+m.societa).join(" ")).includes(q);
      if(!combacia) return;
      nCrew++;
      html += `<tr class="equipaggio-riga"><td colspan="6">${nome} <span style="font-weight:400;color:var(--testo-tenue)">— ${membri[0].categoria}${membri[0].genere_equipaggio ? " · "+membri[0].genere_equipaggio : ""}${membri[0].barca ? " · "+membri[0].barca : ""}</span></td></tr>`;
      membri.forEach(m=>{
        nAtleti++;
        html += `<tr><td></td><td class="posto">${m.posto}</td><td>${m.atleta}</td><td>${m.anno_nascita||""}</td><td>${m.bandiera||""}</td><td>${m.societa}</td></tr>`;
      });
    });
    corpo.innerHTML = html;
    conteggio.textContent = nCrew + " equipaggi, " + nAtleti + " posti barca";
    vuoto.style.display = nAtleti ? "none" : "block";
  }
  filtro.addEventListener("input", disegna);
  disegna();
}

/* Classifica "semplice" (1x, categorie giovanili): una riga per atleta, con
   posizione assoluta e di categoria, ordinabile su qualunque colonna. */
function inizializzaClassificaSemplice(dati, opt){
  dati = dati || [];
  const corpo = document.querySelector(opt.tabellaId + " tbody");
  const conteggio = document.getElementById(opt.conteggioId);
  const filtro = document.getElementById(opt.filtroId);
  const vuoto = document.querySelector(opt.tabellaId).nextElementSibling;
  let ordineChiave = "pos_assoluta", ordineAsc = true;

  function chiaveClassifica(r, k){
    if(k==="pos_assoluta") return [r.pos_assoluta ?? 9999, normalizza(r.atleta)];
    if(k==="pos_categoria") return [r.categoria_rank, r.pos_categoria ?? 9999, normalizza(r.atleta)];
    return chiave(r, k);
  }

  function disegna(){
    const q = normalizza(filtro.value);
    let righe = dati.filter(r => normalizza(r.atleta+" "+r.societa+" "+r.categoria+" "+r.genere).includes(q));
    righe.sort((a,b)=>confronta(chiaveClassifica(a,ordineChiave), chiaveClassifica(b,ordineChiave)));
    if(!ordineAsc) righe.reverse();
    corpo.innerHTML = righe.map(r =>
      `<tr><td>${r.pettorale ?? ""}</td><td>${r.pos_assoluta ?? ""}</td><td>${r.pos_categoria ?? ""}</td><td>${r.atleta}</td><td>${r.categoria}</td><td>${r.genere||""}</td><td>${r.bandiera||""}</td><td>${r.societa}</td><td>${r.tempo||""}</td></tr>`
    ).join("");
    conteggio.textContent = dati.length===0 ? (opt.messaggioSeVuoto || "risultati non ancora disponibili") :
      righe.length + " atleti" + (righe.length!==dati.length ? " (su "+dati.length+")" : "");
    vuoto.textContent = dati.length===0 ? (opt.messaggioSeVuoto || "Risultati non ancora disponibili.") : "Nessun risultato per questa ricerca.";
    vuoto.style.display = righe.length ? "none" : "block";
  }
  filtro.addEventListener("input", disegna);
  document.querySelectorAll(opt.tabellaId + ' thead th').forEach(th=>{
    th.addEventListener("click", ()=>{
      const c = th.dataset.key;
      if(!c) return;
      ordineAsc = (c===ordineChiave) ? !ordineAsc : true;
      ordineChiave = c;
      disegna();
    });
  });
  disegna();
}

/* Classifica per equipaggi (8+): come inizializzaTabellaEquipaggi, ma con
   posizione assoluta/di categoria e tempo mostrati sull'intestazione di ogni
   equipaggio, e la lista ordinata per piazzamento invece che per categoria. */
function inizializzaClassificaEquipaggi(dati, opt){
  dati = dati || [];
  const corpo = document.querySelector(opt.tabellaId + " tbody");
  const conteggio = document.getElementById(opt.conteggioId);
  const filtro = document.getElementById(opt.filtroId);
  const vuoto = document.querySelector(opt.tabellaId).nextElementSibling;

  function disegna(){
    const q = normalizza(filtro.value);
    const equipaggi = {};
    dati.forEach(r=>{ (equipaggi[r.equipaggio] ||= []).push(r); });
    const nomi = Object.keys(equipaggi).sort((a,b)=>{
      const ra = equipaggi[a][0], rb = equipaggi[b][0];
      const pa = ra.pos_assoluta ?? 9999, pb = rb.pos_assoluta ?? 9999;
      return pa - pb || a.localeCompare(b,"it");
    });
    let html = "";
    let nCrew = 0, nAtleti = 0;
    nomi.forEach(nome=>{
      const membri = equipaggi[nome];
      const combacia = q==="" || normalizza(nome+" "+membri.map(m=>m.atleta+" "+m.societa).join(" ")).includes(q);
      if(!combacia) return;
      nCrew++;
      const r0 = membri[0];
      html += `<tr class="equipaggio-riga"><td colspan="5">${r0.pos_assoluta ?? "–"}° ass. / ${r0.pos_categoria ?? "–"}° cat. — ${r0.pettorale ? "pett. "+r0.pettorale+" — " : ""}${nome} <span style="font-weight:400;color:var(--testo-tenue)">— ${r0.categoria}${r0.genere_equipaggio ? " · "+r0.genere_equipaggio : ""} · ${r0.tempo||""}</span></td></tr>`;
      membri.forEach(m=>{
        nAtleti++;
        html += `<tr><td></td><td class="posto">${m.posto}</td><td>${m.atleta}</td><td>${m.bandiera||""}</td><td>${m.societa}</td></tr>`;
      });
    });
    corpo.innerHTML = html;
    conteggio.textContent = nCrew===0 ? (opt.messaggioSeVuoto || "risultati non ancora disponibili") : nCrew + " equipaggi, " + nAtleti + " posti barca";
    vuoto.textContent = opt.messaggioSeVuoto || "Risultati non ancora disponibili.";
    vuoto.style.display = nAtleti ? "none" : "block";
  }
  filtro.addEventListener("input", disegna);
  disegna();
}


/* Start list "semplice" (1x, categorie giovanili): come la tabella iscritti,
   con la colonna pettorale in più e ordinata per pettorale di default. */
function inizializzaStartListSemplice(dati, opt){
  dati = dati || [];
  const corpo = document.querySelector(opt.tabellaId + " tbody");
  const conteggio = document.getElementById(opt.conteggioId);
  const filtro = document.getElementById(opt.filtroId);
  const vuoto = document.querySelector(opt.tabellaId).nextElementSibling;
  const chiaveIniziale = opt.ordineIniziale || "pettorale";
  let ordineChiave = chiaveIniziale, ordineAsc = true;
  const SEP = ' style="border-top:4px solid var(--ottone)"';

  function disegna(){
    const q = normalizza(filtro.value);
    let righe = dati.filter(r => normalizza(r.atleta+" "+r.societa+" "+r.categoria+" "+r.genere).includes(q));
    righe.sort((a,b)=>confronta(chiave(a,ordineChiave), chiave(b,ordineChiave)));
    if(!ordineAsc) righe.reverse();
    // riga più spessa tra i gruppi (solo nell'ordinamento di default)
    const separa = (r, prec) => {
      if(!prec || ordineChiave!==chiaveIniziale || !ordineAsc) return false;
      if(opt.separatore==="ogni25") return r.pettorale!=null && (r.pettorale-1)%25===0;
      if(opt.separatore==="orario") return (r.orario||"") !== (prec.orario||"");
      return false;
    };
    corpo.innerHTML = righe.map((r,i) =>
      `<tr${separa(r, righe[i-1]) ? SEP : ""}><td>${r.pettorale ?? ""}</td>${opt.conOra ? `<td>${r.orario||""}</td>` : ""}<td>${r.atleta}</td><td>${r.categoria}</td><td>${r.genere||""}</td><td>${r.anno_nascita||""}</td><td>${r.bandiera||""}</td><td>${r.societa}</td></tr>`
    ).join("");
    conteggio.textContent = dati.length===0 ? (opt.messaggioSeVuoto || "start list non ancora disponibile") :
      righe.length + " iscritti" + (righe.length!==dati.length ? " (su "+dati.length+")" : "");
    vuoto.textContent = dati.length===0 ? (opt.messaggioSeVuoto || "Start list non ancora disponibile.") : "Nessun risultato per questa ricerca.";
    vuoto.style.display = righe.length ? "none" : "block";
  }
  filtro.addEventListener("input", disegna);
  document.querySelectorAll(opt.tabellaId + ' thead th').forEach(th=>{
    th.addEventListener("click", ()=>{
      const c = th.dataset.key;
      if(!c) return;
      ordineAsc = (c===ordineChiave) ? !ordineAsc : true;
      ordineChiave = c;
      disegna();
    });
  });
  disegna();
}

/* Start list per equipaggi (8+): come la tabella iscritti raggruppata, ma
   ordinata per pettorale e con il pettorale mostrato sull'intestazione. */
function inizializzaStartListEquipaggi(dati, opt){
  dati = dati || [];
  const corpo = document.querySelector(opt.tabellaId + " tbody");
  const conteggio = document.getElementById(opt.conteggioId);
  const filtro = document.getElementById(opt.filtroId);
  const vuoto = document.querySelector(opt.tabellaId).nextElementSibling;

  function disegna(){
    const q = normalizza(filtro.value);
    const equipaggi = {};
    dati.forEach(r=>{ (equipaggi[r.equipaggio] ||= []).push(r); });
    const nomi = Object.keys(equipaggi).sort((a,b)=>{
      const ra = equipaggi[a][0], rb = equipaggi[b][0];
      const pa = ra.pettorale ?? 9999, pb = rb.pettorale ?? 9999;
      return (ra.orario||"").localeCompare(rb.orario||"") || pa - pb || a.localeCompare(b,"it");
    });
    let html = "";
    let nCrew = 0, nAtleti = 0, orarioPrec = null;
    nomi.forEach(nome=>{
      const membri = equipaggi[nome];
      const combacia = q==="" || normalizza(nome+" "+membri.map(m=>m.atleta+" "+m.societa).join(" ")).includes(q);
      if(!combacia) return;
      nCrew++;
      const r0 = membri[0];
      const nuovoBlocco = orarioPrec !== null && (r0.orario||"") !== orarioPrec;
      orarioPrec = r0.orario || "";
      html += `<tr class="equipaggio-riga"><td colspan="6"${nuovoBlocco ? ' style="border-top:4px solid var(--ottone)"' : ""}>${r0.pettorale ? "Pett. "+r0.pettorale+" — " : ""}${r0.orario ? "ore "+r0.orario+" — " : ""}${nome} <span style="font-weight:400;color:var(--testo-tenue)">— ${r0.categoria}${r0.genere_equipaggio ? " · "+r0.genere_equipaggio : ""}</span></td></tr>`;
      membri.forEach(m=>{
        nAtleti++;
        html += `<tr><td></td><td class="posto">${m.posto}</td><td>${m.atleta}</td><td>${m.anno_nascita||""}</td><td>${m.bandiera||""}</td><td>${m.societa}</td></tr>`;
      });
    });
    corpo.innerHTML = html;
    conteggio.textContent = nCrew===0 ? (opt.messaggioSeVuoto || "start list non ancora disponibile") : nCrew + " equipaggi, " + nAtleti + " posti barca";
    vuoto.textContent = opt.messaggioSeVuoto || "Start list non ancora disponibile.";
    vuoto.style.display = nAtleti ? "none" : "block";
  }
  filtro.addEventListener("input", disegna);
  disegna();
}
