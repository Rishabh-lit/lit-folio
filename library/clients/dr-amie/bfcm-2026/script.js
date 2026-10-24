// Dr. Amie BFCM 2026: category tabs, purchase options (display only for now), "as seen in" logo loop,
// review slider, FAQ accordion and the sale countdown.
// While the page is edited in Lit Folio (html[data-ps-mode="edit"]) nothing moves, filters or navigates.
(() => {
  const root = document.documentElement;
  const editing = () => root.dataset.psMode === "edit";
  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const onModeChange = (fn) => new MutationObserver(fn).observe(root, { attributes: true, attributeFilter: ["data-ps-mode"] });

  // ---- sticky tab bar: a compact copy of the tabs, shown while browsing the products ------------
  const catsNav = document.querySelector(".cats");
  const products = document.querySelector(".products");
  let sticky = null;
  if (catsNav && products) {
    sticky = document.createElement("div");
    sticky.className = "cats-sticky";
    const row = catsNav.querySelector(".cats__row").cloneNode(true);
    row.removeAttribute("data-edit-list");
    row.querySelectorAll(".cat__popular").forEach((n) => n.remove());
    row.querySelectorAll("[data-edit],[data-edit-img],[data-edit-link]").forEach((el) => {
      el.removeAttribute("data-edit"); el.removeAttribute("data-edit-img"); el.removeAttribute("data-edit-link");
    });
    row.querySelectorAll("img").forEach((img) => (img.alt = ""));
    sticky.appendChild(row);
    document.body.appendChild(sticky);
    const place = () => {
      const show = !editing() && catsNav.getBoundingClientRect().bottom < 0 && products.getBoundingClientRect().bottom > sticky.offsetHeight + 80;
      sticky.classList.toggle("is-shown", show);
    };
    window.addEventListener("scroll", () => requestAnimationFrame(place), { passive: true });
    window.addEventListener("resize", place);
    place();
  }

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
    if (!reduceMotion()) {
      Array.from(grid.querySelectorAll(".card:not([hidden])")).forEach((card, i) => {
        card.classList.remove("rv", "is-in", "is-entering");
        void card.offsetWidth;
        card.style.setProperty("--card-delay", `${i * 70}ms`);
        card.classList.add("is-entering");
        card.addEventListener("animationend", () => card.classList.remove("is-entering"), { once: true });
      });
    }
    // Keep the chosen tab in view in its own row (phones scroll the row sideways).
    tabs.filter((x) => x.dataset.cat === activeCat).forEach((x) => {
      const row = x.closest(".cats__row");
      row.scrollTo({ left: x.parentElement.offsetLeft - (row.clientWidth - x.parentElement.offsetWidth) / 2, behavior: "smooth" });
    });
    // From the sticky bar, jump back to the top of the grid (just past the main tabs, so the bar stays).
    if (sticky && sticky.contains(t)) {
      window.scrollTo({ top: products.getBoundingClientRect().top + window.scrollY + 2, behavior: "smooth" });
    }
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
    // Each digit group flips in when its value changes.
    const set = (el, v) => {
      if (el.textContent === v) return;
      el.textContent = v;
      el.classList.remove("tick");
      void el.offsetWidth;
      el.classList.add("tick");
    };
    const tick = () => {
      const left = Math.max(0, Math.floor((deadline - Date.now()) / 1000));
      if (left === 0) { timer.hidden = true; clearInterval(id); return; }
      set(parts.d, String(Math.floor(left / 86400)));
      set(parts.h, pad(Math.floor(left / 3600) % 24));
      set(parts.m, pad(Math.floor(left / 60) % 60));
      set(parts.s, pad(left % 60));
    };
    const id = setInterval(tick, 1000);
    tick();
  }

  // ---- scroll reveal: sections fade up as they come into view (never while editing) -------------
  const REVEAL = [".products__title", ".products .card", ".basics .h2", ".basics .sub", ".grid--basics .card",
    ".founder__photo", ".founder__content", ".reviews .h2", ".reviews .sub", ".reviews__viewport", ".reviews .slider-nav",
    ".faq .h2", ".faq__item", ".cta__panel", ".cta__mobile"];
  if ("IntersectionObserver" in window && !reduceMotion() && !editing()) {
    const els = document.querySelectorAll(REVEAL.join(","));
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target;
      io.unobserve(el);
      el.classList.add("is-in");
      // Once in place, drop the reveal classes so hover effects run without the stagger delay.
      setTimeout(() => { el.classList.remove("rv", "is-in"); el.style.removeProperty("--rv-delay"); }, 1600);
    }), { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    els.forEach((el) => {
      const siblings = Array.from(el.parentElement.children).filter((c) => c.matches(REVEAL.join(",")));
      const i = siblings.indexOf(el);
      el.style.setProperty("--rv-delay", `${(el.matches(".card, .faq__item") ? i % 3 : i) * 90}ms`);
      el.classList.add("rv");
      io.observe(el);
    });
    root.classList.add("has-reveal");
    onModeChange(() => { if (editing()) els.forEach((el) => { el.classList.remove("rv", "is-in"); io.unobserve(el); }); });
  }

  // ---- back to top -----------------------------------------------------------------------------
  const toTop = document.querySelector(".to-top");
  if (toTop) {
    const showTop = () => toTop.classList.toggle("is-shown", window.scrollY > 600);
    window.addEventListener("scroll", () => requestAnimationFrame(showTop), { passive: true });
    toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    showTop();
  }

  // ---- view cart: preview count and total until the real store cart is connected ----------------
  // Add to Basket adds the selected option's price; the pill appears with the first item.
  const cartPill = document.querySelector(".view-cart");
  const cartCount = document.querySelector("[data-cart-count]");
  const cartTotal = document.querySelector("[data-cart-total]");
  let items = 0, total = 0;
  document.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add-to-basket]");
    if (!add || editing() || !cartPill) return;
    e.preventDefault();
    const price = add.closest(".card")?.querySelector(".opt.is-on .price b")?.textContent || "";
    items += 1;
    total += parseFloat(price.replace(/[^0-9.]/g, "")) || 0;
    cartCount.textContent = items;
    cartTotal.textContent = `$${total.toFixed(2)}`;
    cartPill.classList.add("is-shown");
    cartCount.classList.remove("bump"); void cartCount.offsetWidth; cartCount.classList.add("bump");
  });

  // ---- placeholder links: don't jump to the top while links are still "#" -------------------------
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href="#"]');
    if (a && !editing()) e.preventDefault();
  });
})();
