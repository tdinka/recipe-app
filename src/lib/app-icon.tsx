// Draws the home-screen icons in code (no image files needed).
import { ImageResponse } from "next/og";

// The same colors as the app (tailwind.config.ts).
const PLUM = "#7A2E63";
const FOREST = "#2C6E53";
const CARD = "#FFFFFF";
const INK = "#16263B";
const LINE = "#B4CCDA";

export type IconVariant = "box" | "list";

export function renderAppIcon(variant: IconVariant, size: number) {
  const u = size / 100; // 1u = 1% of the icon

  const card =
    variant === "box" ? (
      // Recipe Box: an index card with a divider tab, a title, the colored line, and two ruled lines
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", marginTop: -4 * u }}>
        <div style={{ width: 24 * u, height: 9 * u, marginLeft: 6 * u, background: "#F6D67E", borderRadius: `${3 * u}px ${3 * u}px 0 0` }} />
        <div
          style={{
            width: 66 * u,
            height: 47 * u,
            background: CARD,
            borderRadius: 4 * u,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: `0 ${8 * u}px`,
          }}
        >
          <div style={{ height: 4.6 * u, width: "62%", background: INK, borderRadius: 2 * u, marginBottom: 4.5 * u }} />
          <div style={{ height: 2.2 * u, width: "100%", background: PLUM, marginBottom: 7.5 * u }} />
          <div style={{ height: 2 * u, width: "100%", background: LINE, marginBottom: 7 * u }} />
          <div style={{ height: 2 * u, width: "100%", background: LINE }} />
        </div>
      </div>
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
