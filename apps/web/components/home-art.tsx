/**
 * Drawings for the home page voyage. Every picture is drawn here as SVG in the house palette:
 * ink outlines, flat fills, one hard shadow. Nothing is traced or borrowed.
 */
const ink = "#25253a", sun = "#f2c96d", coral = "#ff8d78", mint = "#91cdb5", violet = "#7968e8", paper = "#fffdf8";
const line = { stroke: ink, strokeWidth: 3, strokeLinejoin: "round", strokeLinecap: "round" } as const;

/** Where the task begins: a small booth with a striped awning. */
export function Booth() {
  return (
    <svg viewBox="0 0 240 230" aria-hidden="true">
      <ellipse cx="120" cy="214" rx="104" ry="13" fill="#25253a26" />
      <rect x="52" y="96" width="136" height="116" rx="8" fill={paper} {...line} />
      <rect x="52" y="168" width="136" height="44" fill="#fbe9bd" {...line} />
      <rect x="70" y="112" width="62" height="46" rx="5" fill="#efecff" {...line} />
      <path d="m88 124 22 10-9 3 6 9-5 3-6-9-6 7z" fill={ink} />
      <rect x="146" y="118" width="28" height="94" rx="4" fill={mint} {...line} />
      <circle cx="153" cy="166" r="2.6" fill={ink} />
      <path d="M38 96 56 52h128l18 44z" fill={sun} {...line} />
      <path d="M70 52 60 96m30-44-4 44m26-44v44m26-44 4 44m22-44 10 44" {...line} fill="none" />
      <path d="M38 96q10 16 20.5 0 10 16 20.5 0 10 16 20.5 0 10 16 20.5 0 10 16 20.5 0 10 16 20.5 0 10 16 20.5 0 10 16 20.5 0" fill={paper} {...line} />
      <path d="M188 52V14" {...line} />
      <path d="M188 14h34l-9 10 9 10h-34z" fill={coral} {...line} />
      <rect x="20" y="182" width="24" height="30" rx="5" fill={coral} {...line} />
      <path d="M26 182c0-14 12-14 12 0" fill="none" {...line} />
    </svg>
  );
}

/** Where three people stop: a vault with its door shut. */
export function Vault() {
  return (
    <svg viewBox="0 0 270 240" aria-hidden="true">
      <ellipse cx="135" cy="224" rx="122" ry="13" fill="#25253a26" />
      <path d="M22 222h226v-16H22z" fill={paper} {...line} />
      <path d="M34 206h202v-14H34z" fill="#ffe0d8" {...line} />
      <rect x="46" y="88" width="178" height="104" fill={paper} {...line} />
      {[56, 92, 164, 200].map((x) => <rect key={x} x={x} y="88" width="16" height="104" rx="3" fill="#ffe0d8" {...line} />)}
      <path d="M30 88 135 26l105 62z" fill={coral} {...line} />
      <circle cx="135" cy="64" r="11" fill={sun} {...line} />
      <circle cx="135" cy="142" r="36" fill={sun} {...line} />
      <circle cx="135" cy="142" r="24" fill={paper} {...line} />
      <path d="M135 118v48m-24-24h48m-41-17 34 34m0-34-34 34" {...line} fill="none" />
      <circle cx="135" cy="142" r="7" fill={ink} />
      <rect x="196" y="150" width="34" height="30" rx="6" fill={ink} />
      <path d="M203 150v-9c0-14 20-14 20 0v9" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      <circle cx="213" cy="165" r="4" fill={sun} />
    </svg>
  );
}

/** Where the two who continued arrive: an open gate with bunting. */
export function Gate() {
  return (
    <svg viewBox="0 0 250 230" aria-hidden="true">
      <ellipse cx="125" cy="214" rx="112" ry="13" fill="#25253a26" />
      <path d="M96 212c0-70 58-70 58 0z" fill="#dff1e8" {...line} />
      <path d="M30 212V96h46v116zm144 0V96h46v116z" fill={paper} {...line} />
      <path d="M22 96 53 60l31 36zm144 0 31-36 31 36z" fill={mint} {...line} />
      <path d="M76 124c30-34 68-34 98 0v26c-30-30-68-30-98 0z" fill={mint} {...line} />
      <rect x="42" y="124" width="22" height="30" rx="11" fill="#efecff" {...line} />
      <rect x="186" y="124" width="22" height="30" rx="11" fill="#efecff" {...line} />
      <path d="M53 60V30m144 30V30" {...line} />
      <path d="M53 30q72 34 144 0" fill="none" {...line} />
      {[[74, 40, coral], [98, 47, sun], [125, 50, violet], [152, 47, sun], [176, 40, coral]].map(([x, y, fill]) => <path key={x} d={`M${Number(x) - 9} ${y}h18l-9 17z`} fill={String(fill)} {...line} />)}
      <path d="m112 196 13-18 13 18" fill="none" {...line} />
    </svg>
  );
}

/** Where you hear why: a lighthouse, lit once the boat arrives. */
export function Lighthouse() {
  return (
    <svg viewBox="0 0 300 340" aria-hidden="true">
      <defs><clipPath id="lamp-face"><circle cx="150" cy="78" r="30" /></clipPath></defs>
      <g className="beam"><path d="M150 78 0 20v116z" fill="#f2c96d80" /><path d="M150 78 300 20v116z" fill="#f2c96d80" /></g>
      <ellipse cx="150" cy="324" rx="96" ry="13" fill="#25253a40" />
      <path d="M108 320 122 124h56l14 196z" fill={paper} {...line} />
      <path d="M119.500 168h61l3.200 44h-67.400zM114.600 240h70.800l3.200 44h-77.200z" fill={coral} {...line} />
      <rect x="138" y="284" width="24" height="36" rx="12" fill={ink} />
      <path d="M104 124h92v-14h-92z" fill={ink} />
      <rect x="112" y="40" width="76" height="70" rx="6" fill={sun} {...line} />
      <image href="/home/maya.webp" x="120" y="48" width="60" height="60" clipPath="url(#lamp-face)" preserveAspectRatio="xMidYMid slice" />
      <circle cx="150" cy="78" r="30" fill="none" {...line} />
      <path d="M104 40 150 8l46 32z" fill={violet} {...line} />
      <circle cx="150" cy="8" r="6" fill={sun} {...line} />
    </svg>
  );
}

/** The boat that carries five people out and two of them on. */
export function Boat() {
  return (
    <svg viewBox="0 0 240 130" aria-hidden="true">
      <path d="M6 112q14-10 28 0t28 0 28 0 28 0 28 0 28 0 28 0 28 0" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".85" />
      <path d="M14 62h212l-26 46H44z" fill={paper} {...line} />
      <path d="M24 80h192l-9 16H33z" fill={coral} {...line} />
      <circle cx="74" cy="72" r="5" fill="#efecff" {...line} />
      <circle cx="120" cy="72" r="5" fill="#efecff" {...line} />
      <circle cx="166" cy="72" r="5" fill="#efecff" {...line} />
      <path d="M206 62V10" {...line} />
      <path d="M206 10h-34l9 11-9 11h34z" fill={sun} {...line} />
    </svg>
  );
}

export const Palm = () => (
  <svg viewBox="0 0 80 110" aria-hidden="true">
    <path d="M38 106c-2-26 0-46 4-62" fill="none" stroke={ink} strokeWidth="6" strokeLinecap="round" />
    <path d="M42 44C20 22 6 30 4 44c14-8 26-6 38 0zm0 0c22-22 36-14 38 0-14-8-26-6-38 0zm0 0C36 14 50 4 62 8 50 16 44 28 42 44zm0 0C30 14 16 10 8 18c14 4 26 12 34 26z" fill={mint} {...line} />
  </svg>
);
export const Pine = () => (
  <svg viewBox="0 0 70 110" aria-hidden="true">
    <path d="M35 106V78" stroke={ink} strokeWidth="6" strokeLinecap="round" />
    <path d="M35 6 12 44h14L8 78h54L44 44h14z" fill="#bfe3d3" {...line} />
  </svg>
);
export const Buoy = () => (
  <svg viewBox="0 0 50 80" aria-hidden="true">
    <ellipse cx="25" cy="70" rx="22" ry="7" fill="#ffffffb3" />
    <path d="M10 66 18 30h14l8 36z" fill={coral} {...line} />
    <path d="M13.800 50h22.400" stroke={paper} strokeWidth="7" />
    <path d="M25 30V12" {...line} />
    <circle cx="25" cy="9" r="6" fill={sun} {...line} />
  </svg>
);
