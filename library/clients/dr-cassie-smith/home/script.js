// Dr. Cassie Smith home page: mobile menu, auto-scrolling partner logos, review carousel.
// While the page is edited in Lit Folio (html[data-ps-mode="edit"]) nothing moves or navigates.
(() => {
  const editing = () => document.documentElement.dataset.psMode === "edit";

  // ---- mobile menu -------------------------------------------------------------------------------
  const header = document.querySelector(".header");
  const toggle = header?.querySelector(".header__toggle");
  toggle?.addEventListener("click", () => {
    const open = header.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  });
  header?.querySelectorAll(".nav a").forEach((a) => a.addEventListener("click", () => {
    header.classList.remove("is-open");
    toggle?.setAttribute("aria-expanded", "false");
  }));

  // ---- partner logos: duplicate the row once so the scroll loops seamlessly ----------------------
  const track = document.querySelector(".partners__track");
  const fillTrack = () => {
    if (!track) return;
    track.querySelectorAll("[data-clone]").forEach((n) => n.remove());
    if (editing()) return;
    Array.from(track.children).forEach((li) => {
      const copy = li.cloneNode(true);
      copy.dataset.clone = "";
      copy.setAttribute("aria-hidden", "true");
      // Copies are decoration only: never editable.
      copy.querySelectorAll("[data-edit],[data-edit-img],[data-edit-link]").forEach((el) => {
        el.removeAttribute("data-edit"); el.removeAttribute("data-edit-img"); el.removeAttribute("data-edit-link");
      });
      copy.querySelectorAll("img").forEach((img) => (img.alt = ""));
      track.appendChild(copy);
    });
  };
  fillTrack();
  new MutationObserver(fillTrack).observe(document.documentElement, { attributes: true, attributeFilter: ["data-ps-mode"] });

  // ---- reviews carousel: arrows + dots, swipe/scroll natively ------------------------------------
  const rail = document.querySelector(".reviews__track");
  const dotsBox = document.querySelector(".reviews__dots");
  const arrows = document.querySelectorAll(".reviews__arrow");
  if (rail && dotsBox) {
    const cards = () => Array.from(rail.children);
    const step = () => {
      const [a, b] = cards();
      return a && b ? b.offsetLeft - a.offsetLeft : rail.clientWidth;
    };
    // One dot per review; the last few dots all land on the end of the rail.
    const pages = () => cards().length;
    const maxScroll = () => rail.scrollWidth - rail.clientWidth;
    const current = () => (rail.scrollLeft >= maxScroll() - 2 ? cards().length - 1 : Math.round(rail.scrollLeft / step()));
    const renderDots = () => {
      dotsBox.innerHTML = "";
      for (let i = 0; i < pages(); i++) {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.setAttribute("aria-label", `Go to review ${i + 1}`);
        dot.addEventListener("click", () => rail.scrollTo({ left: Math.min(i * step(), maxScroll()) }));
        dotsBox.appendChild(dot);
      }
      update();
    };
    const update = () => {
      const i = current();
      dotsBox.querySelectorAll("button").forEach((d, n) => d.setAttribute("aria-current", String(n === i)));
      arrows.forEach((btn) => {
        const dir = Number(btn.dataset.dir);
        btn.disabled = dir < 0 ? rail.scrollLeft <= 2 : rail.scrollLeft >= rail.scrollWidth - rail.clientWidth - 2;
      });
    };
    arrows.forEach((btn) => btn.addEventListener("click", () => {
      if (editing()) return;
      rail.scrollBy({ left: Number(btn.dataset.dir) * step() });
    }));
    rail.addEventListener("scroll", () => requestAnimationFrame(update), { passive: true });
    window.addEventListener("resize", renderDots);
    new MutationObserver(renderDots).observe(rail, { childList: true });
    renderDots();
  }

  // ---- placeholder links: don't jump to the top while links are still "#" -------------------------
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href="#"]');
    if (a && !editing()) e.preventDefault();
  });
})();
