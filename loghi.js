/* Fascia dei loghi in fondo alle pagine pubbliche: società organizzatrice, FIC, sponsor.
   Si aggiunge da sola prima del <footer> (o in fondo alla pagina); i testi seguono la lingua della pagina. */
(function(){
  const base = (document.currentScript && document.currentScript.src || "").replace(/loghi\.js(\?.*)?$/, "");
  const LOGHI = {
    org: [{ nome: "Canottieri Lago d'Orta", img: "cldo.png", url: "https://canottierilagodorta.it/" }],
    fic: [{ nome: "Federazione Italiana Canottaggio", img: "fic.png", url: "https://www.canottaggio.org/" }],
    sponsor: [{ nome: "Di-Bi Abbigliamento Sportivo", img: "dibi.png", url: "https://dibi-online.com/", largo: true },
              { nome: "Filippi Boats", img: "filippi.png", url: "https://www.filippiboats.com/", largo: true }]
  };
  const TESTI = {
    it: { org: "Organizzato da", fic: "In collaborazione con", sponsor: "Sponsor" },
    en: { org: "Organised by", fic: "In collaboration with", sponsor: "Sponsors" },
    de: { org: "Veranstalter", fic: "In Zusammenarbeit mit", sponsor: "Sponsoren" },
    fr: { org: "Organisé par", fic: "En collaboration avec", sponsor: "Sponsors" },
    nl: { org: "Georganiseerd door", fic: "In samenwerking met", sponsor: "Sponsors" },
    cs: { org: "Pořadatel", fic: "Ve spolupráci s", sponsor: "Sponzoři" },
    es: { org: "Organizado por", fic: "En colaboración con", sponsor: "Patrocinadores" }
  };
  function lingua(){ const l = (document.documentElement.lang || "it").slice(0, 2).toLowerCase(); return TESTI[l] ? l : "it"; }
  function crea(){
    if (document.querySelector(".fascia-loghi")) return;
    const box = document.createElement("div");
    box.className = "fascia-loghi";
    box.setAttribute("aria-label", "Organizzazione e sponsor");
    box.innerHTML = Object.keys(LOGHI).map(g =>
      `<div class="gruppo-loghi"><p class="etichetta-loghi" data-gruppo="${g}"></p><div class="riga-loghi">` +
      LOGHI[g].map(l => `<a href="${l.url}" target="_blank" rel="noopener" title="${l.nome}"><img src="${base}loghi/${l.img}" alt="${l.nome}"${l.largo ? ' class="largo"' : ""} loading="lazy"></a>`).join("") +
      `</div></div>`).join("");
    const footer = document.querySelector("body > footer");
    if (footer) footer.parentNode.insertBefore(box, footer); else document.body.appendChild(box);
    testi();
  }
  function testi(){
    const T = TESTI[lingua()];
    document.querySelectorAll(".etichetta-loghi").forEach(p => { p.textContent = T[p.dataset.gruppo]; });
  }
  const css = document.createElement("style");
  css.textContent = `
.fascia-loghi{display:flex;flex-wrap:wrap;justify-content:center;align-items:flex-start;gap:1.2rem 3rem;
  background:#fff;border-top:1px solid #DDE4E2;margin:2.5rem 0 0;padding:1.4rem 1rem 1.2rem}
.gruppo-loghi{display:flex;flex-direction:column;align-items:center;gap:.55rem}
.etichetta-loghi{margin:0;font-size:.72rem;letter-spacing:.08em;text-transform:uppercase;color:#5B6E72;font-family:inherit}
.riga-loghi{display:flex;align-items:center;gap:1.6rem}
.riga-loghi a{display:block;line-height:0;opacity:.95;transition:opacity .15s}
.riga-loghi a:hover{opacity:1}
.riga-loghi img{height:56px;width:auto;display:block}
.riga-loghi img.largo{height:44px}
.fascia-loghi + footer{padding-top:1.6rem}
@media (max-width:600px){
  .fascia-loghi{flex-direction:column;align-items:center;gap:1.1rem}
  .riga-loghi img{height:38px}
  .riga-loghi img.largo{height:31px}
}
@media print{ .fascia-loghi{display:none} }`;
  document.head.appendChild(css);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", crea); else crea();
  new MutationObserver(testi).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
})();
