"use client";

import { Compass } from "lucide-react";
import Link from "next/link";
import { Notice, Shell } from "../components/ui.tsx";

export default function NotFound() {
  return (
    <Shell width="mini">
      <Notice label="Not found" title="This page doesn’t exist." text="The address may be mistyped, or the page may have moved." icon={Compass}>
        <Link className="btn primary" href="/">Go home</Link><Link className="btn" href="/explore">Explore tests</Link>
      </Notice>
    </Shell>
  );
}
