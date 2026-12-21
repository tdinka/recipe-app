// Every drawn icon in the app, in one line style. Use these instead of emoji.
const PATHS = {
  today: ["M3 10.5 12 3l9 7.5", "M5 9.5V21h14V9.5", "M9.5 21v-6h5v6"],
  // The recipe box: cards standing up out of an open box.
  recipes: ["M3 9h18v11H3z", "M5 9V5.5h6V9", "M13 9V4h6v5"],
  plan: ["M4 5h16v16H4z", "M4 10h16", "M8 3v4", "M16 3v4"],
  list: ["M10 6h11", "M10 12h11", "M10 18h11", "M3 6l1.3 1.3L7 4.7", "M3 12l1.3 1.3L7 10.7", "M3 18l1.3 1.3L7 16.7"],
  settings: ["M3 7h10", "M19 7h2", "M16 4v6", "M3 17h2", "M11 17h10", "M8 14v6"],
  plus: ["M12 5v14", "M5 12h14"],
  idea: ["M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5", "M9 18h6", "M10 22h4"],
  pot: ["M4 11h16v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z", "M2 11h20", "M9 7c0-1.5 1.2-1.5 1.2-3", "M14 7c0-1.5 1.2-1.5 1.2-3"],
  heart: ["M12 20.5S3.5 15 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2c0 6-8.5 11.5-8.5 11.5z"],
  thumbsDown: ["M17 14V2", "M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88z"],
  camera: ["M3 7h4l2-3h6l2 3h4v13H3z", "M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"],
  image: ["M3 4h18v16H3z", "M8.5 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z", "M21 15.5l-5-5L6 20"],
  pencil: ["M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"],
  message: ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"],
  history: ["M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5", "M12 7v5l4 2"],
  jar: ["M7 3h10v3H7z", "M7 6a2 2 0 0 0-1 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8a2 2 0 0 0-1-2", "M6 11h12", "M6 17h12"],
  timer: ["M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "M12 9v4l2.5 2", "M9.5 2h5"],
  play: ["M7 4.5v15l12-7.5z"],
  // Instagram's camera outline, in the same line style as the rest.
  instagram: ["M7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5v-9A4.5 4.5 0 0 1 7.5 3z", "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M17.2 6.8h.01"],
  // TikTok's note, in the same line style.
  tiktok: ["M13.5 3v11.5a4 4 0 1 1-4-4", "M13.5 3c.3 3 2.3 5 5.5 5.2"],
  // Opens somewhere else.
  external: ["M14 4h6v6", "M20 4l-9 9", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],
  share: ["M12 15V3", "M8 7l4-4 4 4", "M6 11H5v10h14V11h-1"],
  check: ["M20 6 9 17l-5-5"],
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 20,
  filled = false,
  strokeWidth = 1.9,
  className = "",
}: {
  name: IconName;
  size?: number;
  filled?: boolean;
  strokeWidth?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
