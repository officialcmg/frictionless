"use client";

import { useEffect } from "react";
import { startHome } from "./home-script.ts";

export function HomeMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".home");
    return root ? startHome(root) : undefined;
  }, []);
  return null;
}
