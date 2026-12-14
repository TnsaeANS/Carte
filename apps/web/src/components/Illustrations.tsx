// Flat item drawings for the homepage's floating cards. Plain SVG shapes in the Carte palette, no image files.
const INK = "#1F2B18";
const FERN = "#4F772D";
const LIME = "#A9E34B";
const SKY = "#D6ECFF";
const BLUE = "#5E7FA8";
const MINT = "#F3FFE1";
const RED = "#C62828";

const svg = { viewBox: "0 0 100 100", width: "100%", height: "100%", "aria-hidden": true, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export function BooksArt() {
  return (
    <svg {...svg}>
      <rect x="18" y="62" width="64" height="12" rx="3" fill={BLUE} stroke={INK} strokeWidth="3" />
      <rect x="26" y="62" width="50" height="4" fill={MINT} />
      <rect x="24" y="48" width="58" height="12" rx="3" fill={LIME} stroke={INK} strokeWidth="3" />
      <rect x="28" y="48" width="48" height="4" fill={MINT} />
      <rect x="16" y="34" width="60" height="12" rx="3" fill={FERN} stroke={INK} strokeWidth="3" />
      <rect x="22" y="34" width="48" height="4" fill={MINT} />
      <path d="M60 34v14l4-4 4 4V34" fill={RED} stroke={INK} strokeWidth="2" />
    </svg>
  );
}

export function BikeArt() {
  return (
    <svg {...svg} fill="none">
      <circle cx="27" cy="62" r="16" stroke={INK} strokeWidth="5" />
      <circle cx="73" cy="62" r="16" stroke={INK} strokeWidth="5" />
      <path d="M27 62 45 40h23L73 62M45 40l17 22H27M62 62l6-22" stroke={BLUE} strokeWidth="5" />
      <path d="M41 32h12M45 40l-2-8M68 40l-3-10h9" stroke={INK} strokeWidth="5" />
    </svg>
  );
}

export function PlantArt() {
  return (
    <svg {...svg}>
      <ellipse cx="40" cy="38" rx="10" ry="22" transform="rotate(-25 40 38)" fill={FERN} stroke={INK} strokeWidth="3" />
      <ellipse cx="60" cy="36" rx="10" ry="22" transform="rotate(25 60 36)" fill={LIME} stroke={INK} strokeWidth="3" />
      <ellipse cx="50" cy="30" rx="9" ry="22" fill={FERN} stroke={INK} strokeWidth="3" />
      <path d="M30 58h40l-6 28H36z" fill={BLUE} stroke={INK} strokeWidth="3" />
      <rect x="27" y="54" width="46" height="9" rx="3" fill={SKY} stroke={INK} strokeWidth="3" />
    </svg>
  );
}

export function GuitarArt() {
  return (
    <svg {...svg}>
      <g transform="rotate(-38 50 50)">
        <rect x="46" y="6" width="8" height="46" rx="2" fill={FERN} stroke={INK} strokeWidth="3" />
        <rect x="43" y="2" width="14" height="10" rx="3" fill={INK} />
        <circle cx="50" cy="60" r="15" fill={LIME} stroke={INK} strokeWidth="3" />
        <circle cx="50" cy="78" r="18" fill={LIME} stroke={INK} strokeWidth="3" />
        <path d="M37 62h26" stroke={LIME} strokeWidth="6" />
        <circle cx="50" cy="66" r="5" fill={INK} />
        <rect x="43" y="82" width="14" height="4" rx="2" fill={INK} />
      </g>
    </svg>
  );
}

export function CameraArt() {
  return (
    <svg {...svg}>
      <rect x="40" y="24" width="20" height="10" rx="3" fill={FERN} stroke={INK} strokeWidth="3" />
      <rect x="16" y="32" width="68" height="44" rx="8" fill={MINT} stroke={INK} strokeWidth="3" />
      <rect x="16" y="44" width="68" height="20" fill={FERN} />
      <rect x="16" y="32" width="68" height="44" rx="8" fill="none" stroke={INK} strokeWidth="3" />
      <circle cx="50" cy="54" r="15" fill={SKY} stroke={INK} strokeWidth="3" />
      <circle cx="50" cy="54" r="7" fill={BLUE} stroke={INK} strokeWidth="3" />
      <circle cx="74" cy="40" r="3" fill={RED} />
    </svg>
  );
}
