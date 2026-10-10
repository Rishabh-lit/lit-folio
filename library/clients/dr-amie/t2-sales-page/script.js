// Testimonial carousel: one dot per story, synced with native scroll/swipe.
document.querySelectorAll('[data-carousel]').forEach((carousel) => {
  const track = carousel.querySelector('.carousel__track');
  const dotsEl = carousel.querySelector('.carousel__dots');
  const slides = Array.from(track.children);

  const dots = slides.map((slide, i) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.setAttribute('role', 'tab');
    dot.setAttribute('aria-label', `Show testimonial ${i + 1}`);
    dot.addEventListener('click', () => {
      track.scrollTo({ left: slide.offsetLeft - track.offsetLeft - parseFloat(getComputedStyle(track).paddingLeft), behavior: 'smooth' });
    });
    dotsEl.appendChild(dot);
    return dot;
  });

  const update = () => {
    const maxScroll = track.scrollWidth - track.clientWidth;
    let active = 0;
    if (maxScroll > 0 && track.scrollLeft >= maxScroll - 2) {
      active = slides.length - 1;
    } else {
      let best = Infinity;
      slides.forEach((slide, i) => {
        const d = Math.abs(slide.offsetLeft - track.offsetLeft - track.scrollLeft);
        if (d < best) { best = d; active = i; }
      });
    }
    dots.forEach((dot, i) => dot.setAttribute('aria-selected', String(i === active)));
  };

  track.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
  window.addEventListener('resize', update);
  update();
});

// Marquee: fill one group wider than the screen, then duplicate it so the -50% loop is seamless.
document.querySelectorAll('.marquee__track').forEach((track) => {
  const group = track.querySelector('.marquee__group');
  const items = Array.from(group.children);
  const copy = (el) => {
    const c = el.cloneNode(true);
    c.setAttribute('aria-hidden', 'true');
    c.removeAttribute('data-edit-list');
    c.querySelectorAll('[data-edit]').forEach((n) => n.removeAttribute('data-edit'));
    return c;
  };
  while (group.scrollWidth < window.innerWidth * 1.2 && group.children.length < items.length * 6) {
    items.forEach((item) => group.appendChild(copy(item)));
  }
  track.appendChild(copy(group));
});
