/* Firma in fondo alle pagine; nelle pagine dei risultati la stampa porta la firma dei risultati.
   <script src="firma.js" data-pagina="risultati|interna"> : "interna" = niente firma in stampa. */
(function(){
  const tipo = document.currentScript && document.currentScript.dataset.pagina || "";
  const IT = "© Canottieri Lago d'Orta · Sito e sistema gara a cura di Patrizio Andreoli";
  const EN = "© Canottieri Lago d'Orta · Website and race system by Patrizio Andreoli";
  const STAMPA = "A cura di Patrizio Andreoli - Canottieri Lago d'Orta";
  function testo(){ return (document.documentElement.lang || "it").slice(0, 2).toLowerCase() === "it" ? IT : EN; }
  function crea(){
    // dopo i loghi e dopo l'eventuale footer della pagina
    const p = document.createElement("p");
    p.className = "firma-olc" + (tipo ? " " + tipo : "");
    p.innerHTML = "<span class='a-schermo'></span><span class='in-stampa'></span>";
    p.lastChild.textContent = STAMPA;
    document.body.appendChild(p);
    const agg = () => { p.firstChild.textContent = testo(); };
    agg();
    new MutationObserver(agg).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  }
  const css = document.createElement("style");
  css.textContent = `
.firma-olc{margin:0;padding:.6rem 1.2rem 1.6rem;text-align:center;font-size:.8rem;line-height:1.4;color:#5B6E72}
.firma-olc .in-stampa{display:none}
footer + .firma-olc{margin-top:-1.4rem}
@media print{
  .firma-olc{break-inside:avoid}
  .firma-olc.risultati .a-schermo{display:none}
  .firma-olc.risultati .in-stampa{display:inline}
  .firma-olc.interna{display:none}
}`;
  document.head.appendChild(css);
  if (document.readyState === "complete") crea(); else window.addEventListener("load", crea);
})();
