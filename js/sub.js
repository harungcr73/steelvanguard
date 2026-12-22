/* Alt sayfalar: dil seçimi */
(() => {
  let lang;
  try { lang = JSON.parse(localStorage.getItem("sv-lang")); } catch {}
  if (lang !== "tr" && lang !== "en") lang = (navigator.language || "tr").toLowerCase().startsWith("tr") ? "tr" : "en";
  const apply = () => {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-en]").forEach(el => {
      if (el.dataset.tr === undefined) el.dataset.tr = el.textContent;
      el.textContent = lang === "tr" ? el.dataset.tr : el.dataset.en;
    });
    document.querySelectorAll("[data-lang-block]").forEach(el => (el.hidden = el.dataset.langBlock !== lang));
    document.querySelectorAll("[data-lang-toggle]").forEach(b => (b.innerHTML = lang === "tr" ? "<b>TR</b> / EN" : "TR / <b>EN</b>"));
  };
  document.querySelectorAll("[data-lang-toggle]").forEach(b => b.addEventListener("click", () => {
    lang = lang === "tr" ? "en" : "tr";
    try { localStorage.setItem("sv-lang", JSON.stringify(lang)); } catch {}
    apply();
  }));
  apply();
})();
