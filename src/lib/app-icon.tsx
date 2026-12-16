// Draws the home-screen icons in code (no image files needed).
import { ImageResponse } from "next/og";

// The same colors as the app (tailwind.config.ts).
const PLUM = "#7A2E63";
const FOREST = "#2C6E53";
const CARD = "#FFFFFF";
const INK = "#16263B";
const LINE = "#B4CCDA";

// Recipe Box: cards standing up out of a box with a heart on the front (chosen by Tsega, Dec 16, 2026).
// The heart is the one people tap for favorites.
const RECIPE_BOX = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100">
<path d="M29 50V28a3.5 3.5 0 0 1 3.5-3.5H47a3.5 3.5 0 0 1 3.5 3.5v2H68a4 4 0 0 1 4 4v16z" fill="#F6D67E"/>
<path d="M24 50V40.5a4 4 0 0 1 4-4h44a4 4 0 0 1 4 4V50z" fill="#EBCFE3"/>
<path d="M19 46h62v25a7 7 0 0 1-7 7H26a7 7 0 0 1-7-7z" fill="${CARD}"/>
<path transform="translate(50 62) scale(1.12)" d="M0 9C-3 6.2-10 1.6-10-3.6A5.4 5.4 0 0 1 0-6 5.4 5.4 0 0 1 10-3.6C10 1.6 3 6.2 0 9Z" fill="${PLUM}"/>
</svg>`;

export type IconVariant = "box" | "list";

export function renderAppIcon(variant: IconVariant, size: number) {
  const u = size / 100; // 1u = 1% of the icon

  const card =
    variant === "box" ? (
      // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
      <img src={`data:image/svg+xml;base64,${Buffer.from(RECIPE_BOX).toString("base64")}`} width={size} height={size} />
    ) : (
      // Groceries: a portrait list card with checkboxes, the first one ticked
      <div
        style={{
          width: 52 * u,
          height: 62 * u,
          background: CARD,
          borderRadius: 4 * u,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: `0 ${8 * u}px`,
        }}
      >
        {[55, 70, 45].map((width, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", marginTop: i === 0 ? 0 : 6 * u }}>
            <div
              style={{
                width: 7 * u,
                height: 7 * u,
                borderRadius: 1.5 * u,
                border: `${1.2 * u}px solid ${FOREST}`,
                background: i === 0 ? FOREST : CARD,
                marginRight: 4 * u,
                flexShrink: 0,
              }}
            />
            <div style={{ height: 2.6 * u, width: `${width}%`, background: i === 0 ? LINE : INK, borderRadius: 2 * u }} />
          </div>
        ))}
      </div>
    );

  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          background: variant === "box" ? PLUM : FOREST,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {card}
      </div>
    ),
    { width: size, height: size }
  );
}
