// Dr. Amie BFCM 2026: category tabs, purchase options (display only for now), "as seen in" logo loop,
// review slider, FAQ accordion and the sale countdown.
// While the page is edited in Lit Folio (html[data-ps-mode="edit"]) nothing moves, filters or navigates.
(() => {
  const root = document.documentElement;
  const editing = () => root.dataset.psMode === "edit";
  const onModeChange = (fn) => new MutationObserver(fn).observe(root, { attributes: true, attributeFilter: ["data-ps-mode"] });

  // ---- category tabs filter the product grid (all cards stay visible while editing) ---------------
  const tabs = Array.from(document.querySelectorAll(".cat"));
  const grid = document.querySelector(".products .grid");
  const title = document.querySelector("[data-products-title]");
  const empty = document.querySelector(".grid__empty");
  let activeCat = tabs.find((t) => t.classList.contains("is-on"))?.dataset.cat || "best";
  const applyFilter = () => {
    if (!grid) return;
    let shown = 0;
    grid.querySelectorAll(".card").forEach((card) => {
      const match = editing() || (card.dataset.cats || "").split(/\s+/).includes(activeCat);
      card.hidden = !match;
      if (match) shown++;
    });
    if (empty) empty.hidden = shown > 0;
    tabs.forEach((t) => {
      const on = t.dataset.cat === activeCat;
      t.classList.toggle("is-on", on);
      t.setAttribute("aria-pressed", String(on));
      if (on && title) title.textContent = t.querySelector(".cat__label")?.textContent.trim() || "";
    });
  };
  tabs.forEach((t) => t.addEventListener("click", () => {
    if (editing()) return;
    activeCat = t.dataset.cat;
    applyFilter();
    t.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }));
  applyFilter();
  onModeChange(applyFilter);

  // ---- purchase options: subscribe / one-time and delivery interval -----------------------------
  // Display only until the product links arrive; then "Add to Basket" reads the chosen option.
  document.addEventListener("click", (e) => {
    if (editing()) return;
    const day = e.target.closest(".days__opt");
    if (day) {
      day.parentElement.querySelectorAll(".days__opt").forEach((d) => d.classList.toggle("is-on", d === day));
    }
    const opt = e.target.closest(".opt");
    if (opt) selectOpt(opt);
  });
  document.addEventListener("keydown", (e) => {
    const opt = e.target.closest?.(".opt");
    if (opt && (e.key === " " || e.key === "Enter") && e.target === opt && !editing()) { e.preventDefault(); selectOpt(opt); }
  });
  function selectOpt(opt) {
    opt.closest(".buy").querySelectorAll(".opt").forEach((o) => {
      o.classList.toggle("is-on", o === opt);
      o.setAttribute("aria-checked", String(o === opt));
    });
  }

  // ---- "as seen in" logos: a second copy makes the scroll loop seamlessly ------------------------
  const seen = document.querySelector(".seen__track");
  const fillSeen = () => {
    if (!seen) return;
    seen.querySelectorAll("[data-clone]").forEach((n) => n.remove());
    if (editing()) return;
    Array.from(seen.children).forEach((el) => {
      const copy = el.cloneNode(true);
      copy.dataset.clone = "";
      copy.removeAttribute("data-edit-img");
      copy.alt = "";
      copy.setAttribute("aria-hidden", "true");
      seen.appendChild(copy);
    });
  };
  fillSeen();
  onModeChange(fillSeen);

  // ---- review slider: arrows, dots, swipe (native) and mouse drag ------------------------------
  const rail = document.querySelector(".reviews__track");
  const nav = document.querySelector(".reviews .slider-nav");
  if (rail && nav) {
    const dots = nav.querySelector(".slider-nav__dots");
    const [prev, next] = nav.querySelectorAll(".slider-nav__btn");
    const items = () => Array.from(rail.children);
    const step = () => { const [a, b] = items(); return a && b ? b.offsetLeft - a.offsetLeft : rail.clientWidth; };
    const max = () => rail.scrollWidth - rail.clientWidth;
    const index = () => (rail.scrollLeft >= max() - 2 ? items().length - 1 : Math.round(rail.scrollLeft / step()));
    const sync = () => {
      const i = index();
      dots.querySelectorAll("button").forEach((d, n) => d.setAttribute("aria-current", String(n === i)));
      prev.disabled = rail.scrollLeft <= 2;
      next.disabled = rail.scrollLeft >= max() - 2;
      rail.parentElement.classList.toggle("is-end", next.disabled);
    };
    const build = () => {
      dots.innerHTML = "";
      items().forEach((_, i) => {
        const d = document.createElement("button");
        d.type = "button";
        d.setAttribute("aria-label", `Go to review ${i + 1}`);
        d.addEventListener("click", () => { if (!editing()) rail.scrollTo({ left: Math.min(i * step(), max()) }); });
        dots.appendChild(d);
      });
      sync();
    };
    [prev, next].forEach((b) => b.addEventListener("click", () => { if (!editing()) rail.scrollBy({ left: Number(b.dataset.dir) * step() }); }));
    rail.addEventListener("scroll", () => requestAnimationFrame(sync), { passive: true });
    let startX = 0, startLeft = 0, dragging = false, moved = false;
    rail.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || editing() || max() <= 0) return;
      dragging = true; moved = false; startX = e.clientX; startLeft = rail.scrollLeft;
    });
    window.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 4) { moved = true; rail.classList.add("is-dragging"); }
      rail.scrollLeft = startLeft - dx;
    });
    window.addEventListener("pointerup", () => {
      if (!dragging) return;
      dragging = false;
      rail.classList.remove("is-dragging");
      if (moved) rail.scrollTo({ left: Math.min(index() * step(), max()) });
    });
    rail.addEventListener("click", (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
    window.addEventListener("resize", build);
    new MutationObserver(build).observe(rail, { childList: true });
    build();
  }

  // ---- long reviews scroll inside the card; fade the bottom edge while there's more to read ------
  const texts = document.querySelectorAll(".testi__text");
  const markMore = (el) => el.classList.toggle("has-more", el.scrollTop + el.clientHeight < el.scrollHeight - 2);
  texts.forEach((el) => el.addEventListener("scroll", () => markMore(el), { passive: true }));
  const markAll = () => texts.forEach(markMore);
  window.addEventListener("resize", markAll);
  window.addEventListener("load", markAll);
  markAll();

  // ---- FAQ: one answer open at a time ------------------------------------------------------------
  document.querySelectorAll(".faq__q").forEach((q) => q.addEventListener("click", () => {
    if (editing()) return;
    const item = q.closest(".faq__item");
    const open = !item.classList.contains("is-open");
    item.parentElement.querySelectorAll(".faq__item").forEach((other) => {
      const on = open && other === item;
      other.classList.toggle("is-open", on);
      other.querySelector(".faq__q").setAttribute("aria-expanded", String(on));
    });
  }));

  // ---- countdown to the end of the sale (Nov 8, 2026, 11:59 PM ET); hidden once it ends ---------
  const timer = document.querySelector("[data-timer]");
  const deadlineText = document.querySelector(".timer__deadline")?.textContent.trim();
  const deadline = Date.parse(deadlineText || "2026-11-08T23:59:00-05:00");
  if (timer && !Number.isNaN(deadline)) {
    const parts = Object.fromEntries(Array.from(timer.querySelectorAll("[data-t]")).map((b) => [b.dataset.t, b]));
    const pad = (n) => String(n).padStart(2, "0");
    const tick = () => {
      const left = Math.max(0, Math.floor((deadline - Date.now()) / 1000));
      if (left === 0) { timer.hidden = true; clearInterval(id); return; }
      parts.d.textContent = Math.floor(left / 86400);
      parts.h.textContent = pad(Math.floor(left / 3600) % 24);
      parts.m.textContent = pad(Math.floor(left / 60) % 60);
      parts.s.textContent = pad(left % 60);
    };
    const id = setInterval(tick, 1000);
    tick();
  }

  // ---- placeholder links: don't jump to the top while links are still "#" -------------------------
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href="#"]');
    if (a && !editing()) e.preventDefault();
  });
})();
