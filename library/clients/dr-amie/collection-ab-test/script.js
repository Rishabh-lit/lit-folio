// "Shop by goal": pills filter the product cards by their data-goals; "all" shows everything.
(() => {
  const row = document.querySelector(".goals__row");
  const cards = Array.from(document.querySelectorAll(".products > .card"));
  const empty = document.querySelector(".grid__empty");
  if (!row) return;

  const select = (goal) => {
    row.querySelectorAll(".pill").forEach((pill) => {
      const on = pill.dataset.goal === goal;
      pill.classList.toggle("is-active", on);
      pill.setAttribute("aria-pressed", String(on));
    });
    let shown = 0;
    cards.forEach((card) => {
      const match = goal === "all" || (card.dataset.goals || "").split(/\s+/).includes(goal);
      card.hidden = !match;
      if (match) shown += 1;
    });
    if (empty) empty.hidden = shown > 0;
  };

  row.addEventListener("click", (e) => {
    const pill = e.target.closest(".pill");
    // While the page is being edited in Page Studio, clicks are for editing, not filtering.
    if (!pill || pill.closest("[contenteditable]") || document.documentElement.dataset.psMode === "edit") return;
    select(pill.dataset.goal);
  });
  document.querySelector("[data-goal-reset]")?.addEventListener("click", () => select("all"));

  // Arrows scroll the pill row when it doesn't fit on screen.
  const arrows = document.querySelectorAll(".goals__arrow");
  const update = () => {
    const max = row.scrollWidth - row.clientWidth;
    arrows[0].disabled = row.scrollLeft <= 2;
    arrows[1].disabled = row.scrollLeft >= max - 2;
  };
  arrows.forEach((btn) => btn.addEventListener("click", () => {
    row.scrollBy({ left: Number(btn.dataset.scroll) * row.clientWidth * 0.7, behavior: "smooth" });
  }));
  row.addEventListener("scroll", () => requestAnimationFrame(update), { passive: true });
  window.addEventListener("resize", update);
  update();
})();
