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

  // The voyage: while its stage is pinned, scrolling sails the boat along the course, island to island.
  // Each stretch of scroll is either sailing or waiting at a dock, so every card gets time to be read.
  const voyages = all("[data-voyage]").flatMap((voyage) => {
    const path = voyage.querySelector<SVGPathElement>(".lane-go");
    if (!path) return [];
    const length = path.getTotalLength();
    const dock = (x: number, y: number) => {
      let best = 0, near = Infinity;
      for (let i = 0; i <= 600; i++) {
        const point = path.getPointAtLength((i / 600) * length);
        const far = (point.x - x) ** 2 + (point.y - y) ** 2;
        if (far < near) { near = far; best = i / 600; }
      }
      return best;
    };
    const [a, b, c, d] = [dock(560, 720), dock(1300, 1130), dock(2090, 850), dock(2850, 1280)] as [number, number, number, number];
    const legs: [number, number][] = [[0, 0], [0.1, 0.03], [0.22, a], [0.32, a], [0.44, b], [0.68, b], [0.79, c], [0.88, c], [0.96, d], [1, d]];
    voyage.dataset.live = "";
    return [{ voyage, path, length, legs }];
  });
  const sail = () => {
    for (const { voyage, path, length, legs } of voyages) {
      const box = voyage.getBoundingClientRect();
      const s = Math.min(1, Math.max(0, -box.top / Math.max(1, box.height - innerHeight)));
      let along = 1;
      for (let i = 1; i < legs.length; i++) {
        const [from, start] = legs[i - 1]!, [to, end] = legs[i]!;
        if (s > to) continue;
        const t = (s - from) / (to - from);
        along = start + (end - start) * (t * t * (3 - 2 * t));
        break;
      }
      const here = path.getPointAtLength(along * length), next = path.getPointAtLength(Math.min(length, along * length + 6));
      voyage.style.setProperty("--bx", here.x.toFixed(1));
      voyage.style.setProperty("--by", here.y.toFixed(1));
      voyage.style.setProperty("--ba", (Math.atan2(next.y - here.y, next.x - here.x) * 180 / Math.PI).toFixed(1));
      voyage.style.setProperty("--go", (1 - along).toFixed(4));
      voyage.style.setProperty("--s", s.toFixed(4));
      voyage.dataset.stop = String(s < 0.12 ? 0 : s >= 0.2 && s < 0.36 ? 1 : s >= 0.42 && s < 0.55 ? 2 : s >= 0.55 && s < 0.71 ? 3 : s >= 0.77 && s < 0.91 ? 4 : s >= 0.94 ? 5 : -1);
      voyage.toggleAttribute("data-stuck", s >= 0.55);
      voyage.toggleAttribute("data-night", s >= 0.9);
    }
  };
  let frame = 0;
  const measure = () => { frame = 0; sail(); };
  measure();
  addEventListener("scroll", () => { frame ||= requestAnimationFrame(measure); }, { passive: true, signal });
  addEventListener("resize", () => { frame ||= requestAnimationFrame(measure); }, { signal });
  // The chart: jump straight to a stop.
  for (const { voyage } of voyages) {
    for (const button of voyage.querySelectorAll<HTMLElement>("[data-jump]")) {
      button.addEventListener("click", () => {
        const box = voyage.getBoundingClientRect();
        scrollTo({ top: scrollY + box.top + Number(button.dataset.jump) * (box.height - innerHeight), behavior: "smooth" });
      }, { signal });
    }
  }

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
