"use client";

import Link from "next/link";
import type { KeyboardEvent, MouseEvent } from "react";
import type { Pin } from "@frictionless/contracts";

const at = (pin: Pin) => ({ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` });

/** A study's screenshot, with the places people pinned. */
export function Capture({ imageId, pins = [] }: { imageId: string; pins?: { pin: Pin; label: number; name?: string; href?: string }[] }) {
  return (
    <div className="stage">
      <span className="badge">Reference screen</span>
      <div className="capture">
        {/* Private images need the session cookie, so they skip the public image optimizer. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/images/${imageId}`} alt="The screen this study asks about" />
        {pins.map(({ pin, label, name, href }) => href
          ? <Link key={label} className="pin" style={at(pin)} href={href} aria-label={name ?? `Participant ${label}`}>{label}</Link>
          : <span key={label} className="pin" style={at(pin)} aria-hidden="true">{label}</span>)}
      </div>
    </div>
  );
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Choose a spot by click, touch or arrow keys. Positions are relative to the image, so they hold at any size. */
export function PinPicker({ imageId, pin, onChange }: { imageId: string; pin: Pin | null; onChange: (pin: Pin | null) => void }) {
  const click = (event: MouseEvent<HTMLButtonElement>) => {
    // Enter and Space also click, but without a position.
    if (event.detail === 0) return onChange(pin ?? { x: 0.5, y: 0.5 });
    const box = event.currentTarget.getBoundingClientRect();
    onChange({ x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) });
  };
  const key = (event: KeyboardEvent) => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (move) {
      event.preventDefault();
      const size = event.shiftKey ? 0.1 : 0.02;
      const from = pin ?? { x: 0.5, y: 0.5 };
      onChange({ x: clamp(from.x + move[0]! * size), y: clamp(from.y + move[1]! * size) });
    } else if (event.key === "Delete" || event.key === "Backspace") onChange(null);
  };
  return (
    <div className="stack tight">
      <div className="stage">
        <span className="badge">Reference screen</span>
        <div className="capture">
          <button type="button" className="pinpad" onClick={click} onKeyDown={key} aria-describedby="pin-help"
            aria-label={pin ? `Pin placed ${Math.round(pin.x * 100)}% across and ${Math.round(pin.y * 100)}% down the screen` : "Place a pin on the screen"}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/images/${imageId}`} alt="" draggable={false} />
          </button>
          {pin && <span className="pin" style={at(pin)} aria-hidden="true">1</span>}
        </div>
      </div>
      <small id="pin-help" className="pinHelp">Tap the part that influenced you. With a keyboard, use the arrow keys.{pin && <> <button type="button" className="link" onClick={() => onChange(null)}>Remove pin</button></>}</small>
    </div>
  );
}
