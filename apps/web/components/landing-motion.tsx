"use client";

import { useEffect } from "react";

/** Home page movement: scenes play when scrolled to, and the hero and example cards follow the pointer. Does nothing when someone prefers reduced motion. */
export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".landing");
    if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const stop = new AbortController();
    const { signal } = stop;

    const scenes = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const scene = entry.target as HTMLElement;
        delete scene.dataset.wait;
        scene.dataset.seen = "";
        scenes.unobserve(scene);
      }
    }, { threshold: 0.2 });
    for (const scene of root.querySelectorAll<HTMLElement>("[data-scene]")) {
      // Only hide what is still below the window, so nothing on screen ever blinks.
      if (scene.getBoundingClientRect().top > innerHeight * 0.8) scene.dataset.wait = "";
      scenes.observe(scene);
    }

    const follow = (element: HTMLElement) => {
      let frame = 0;
      element.addEventListener("pointermove", (event) => {
        if (event.pointerType !== "mouse") return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const box = element.getBoundingClientRect();
          element.style.setProperty("--mx", (((event.clientX - box.left) / box.width) * 2 - 1).toFixed(3));
          element.style.setProperty("--my", (((event.clientY - box.top) / box.height) * 2 - 1).toFixed(3));
        });
      }, { signal });
      element.addEventListener("pointerleave", () => {
        cancelAnimationFrame(frame);
        element.style.setProperty("--mx", "0");
        element.style.setProperty("--my", "0");
      }, { signal });
    };
    root.querySelectorAll<HTMLElement>(".hero, .tilt").forEach(follow);

    return () => { stop.abort(); scenes.disconnect(); };
  }, []);
  return null;
}
