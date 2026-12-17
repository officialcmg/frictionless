/**
 * Everything that moves or responds on the home page, in plain DOM code so the page itself stays server-rendered.
 * Choosing a step and dragging the comparison always work. Movement is skipped when someone prefers reduced motion.
 */
export function startHome(root: HTMLElement) {
  const stop = new AbortController();
  const { signal } = stop;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const all = (selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));

  // The example attempt: what they expected, where they pinned, how they explained it.
  let touched = false;
  let turn = 0;
  for (const demo of all(".insight")) {
    const show = (step: number) => {
      demo.dataset.step = String(step);
      for (const button of demo.querySelectorAll<HTMLElement>("[data-go]")) button.setAttribute("aria-pressed", String(button.dataset.go === String(step)));
      for (const panel of demo.querySelectorAll<HTMLElement>("[data-panel]")) panel.classList.toggle("on", panel.dataset.panel === String(step));
    };
    demo.dataset.live = "";
    show(0);
    for (const button of demo.querySelectorAll<HTMLElement>("[data-go]")) button.addEventListener("click", () => { touched = true; show(Number(button.dataset.go)); }, { signal });
    if (!calm) {
      const play = new IntersectionObserver(([entry]) => {
        if (!entry?.isIntersecting) return;
        play.disconnect();
        turn = window.setInterval(() => {
          const next = Number(demo.dataset.step) + 1;
          if (touched || next > 2) return clearInterval(turn);
          show(next);
        }, 2200);
      }, { threshold: 0.6 });
      play.observe(demo);
      signal.addEventListener("abort", () => play.disconnect());
    }
  }

  // Before and after: the slider uncovers the changed screen. It sweeps across once to show that it moves.
  for (const compare of all(".compare")) {
    const range = compare.querySelector<HTMLInputElement>("input");
    if (!range) continue;
    let dragged = false;
    const set = (value: number) => { range.value = String(value); compare.style.setProperty("--x", `${value}%`); };
    range.addEventListener("input", () => { dragged = true; compare.style.setProperty("--x", `${range.value}%`); }, { signal });
    if (calm) continue;
    const rest = Number(range.value);
    const sweep = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      sweep.disconnect();
      const began = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - began) / 1400);
        if (dragged || signal.aborted) return;
        set(Math.round(92 - (92 - rest) * (1 - (1 - t) ** 3)));
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, { threshold: 0.6 });
    sweep.observe(compare);
    signal.addEventListener("abort", () => sweep.disconnect());
  }

  if (calm) return () => { clearInterval(turn); stop.abort(); };

  // Scenes below the window wait, then play once when scrolled to.
  const scenes = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const scene = entry.target as HTMLElement;
      delete scene.dataset.wait;
      scene.dataset.seen = "";
      scenes.unobserve(scene);
    }
  }, { threshold: 0.18 });
  for (const scene of all("[data-scene]")) {
    if (scene.getBoundingClientRect().top > innerHeight * 0.85) scene.dataset.wait = "";
    scenes.observe(scene);
  }

  // Five people set off down the page as it scrolls. Three stop at the same screen.
  const tracks = all("[data-progress]");
  let frame = 0;
  const measure = () => {
    frame = 0;
    for (const track of tracks) {
      const box = track.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (innerHeight * 0.72 - box.top) / (box.height * 0.82)));
      track.style.setProperty("--p", p.toFixed(4));
      track.toggleAttribute("data-stuck", p >= 0.52);
      track.toggleAttribute("data-done", p >= 0.98);
    }
  };
  for (const track of tracks) track.dataset.live = "";
  measure();
  addEventListener("scroll", () => { frame ||= requestAnimationFrame(measure); }, { passive: true, signal });
  addEventListener("resize", () => { frame ||= requestAnimationFrame(measure); }, { signal });

  // The hero and the example cards lean towards the pointer.
  for (const element of all(".s1, .tilt")) {
    let move = 0;
    element.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      cancelAnimationFrame(move);
      move = requestAnimationFrame(() => {
        const box = element.getBoundingClientRect();
        element.style.setProperty("--mx", (((event.clientX - box.left) / box.width) * 2 - 1).toFixed(3));
        element.style.setProperty("--my", (((event.clientY - box.top) / box.height) * 2 - 1).toFixed(3));
      });
    }, { signal });
    element.addEventListener("pointerleave", () => {
      cancelAnimationFrame(move);
      element.style.setProperty("--mx", "0");
      element.style.setProperty("--my", "0");
    }, { signal });
  }

  return () => { clearInterval(turn); cancelAnimationFrame(frame); scenes.disconnect(); stop.abort(); };
}
