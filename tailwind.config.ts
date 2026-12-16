import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        // The recipe card look (Dec 2026): white cards on cool paper, pale blue ruled
        // lines, blue-black pen ink, and the plum line across the top of the card.
        // "linen" keeps its old name; it is now the paper and the ruled lines.
        linen: {
          DEFAULT: "#DFE8EC",
          50: "#EDF2F3", // the page
          100: "#F5F8F9",
          200: "#DFE8EC", // quiet buttons
          300: "#C7DAE5", // ruled lines
          400: "#8FA7B6", // checkbox and dashed outlines
        },
        ink: {
          DEFAULT: "#16263B",
          light: "#4F6074",
        },
        // The one main color. Its values are set once, in globals.css.
        brand: {
          DEFAULT: "rgb(var(--brand) / <alpha-value>)", // buttons, the household tab, the line under titles
          dark: "rgb(var(--brand-dark) / <alpha-value>)",
          ink: "rgb(var(--brand-ink) / <alpha-value>)", // links and icons on a light background
          50: "rgb(var(--brand-50) / <alpha-value>)",
        },
        "on-brand": "rgb(var(--on-brand) / <alpha-value>)", // text on top of the main color
        // Errors and deleting, whatever the main color is.
        danger: {
          DEFAULT: "#B3261E",
          50: "#FBE9E5",
        },
        mustard: {
          DEFAULT: "#DDAE3E",
          dark: "#76590F",
          50: "#FCF3D9",
        },
        forest: {
          DEFAULT: "#2C6E53",
          dark: "#22553F",
          50: "#E2F0E9",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        body: ["var(--font-body)", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(22,38,59,0.04), 0 6px 20px rgba(22,38,59,0.05)",
        float: "0 8px 30px rgba(22,38,59,0.16)",
      },
      // Cards and buttons have the small corners of a real index card.
      borderRadius: {
        md: "6px",
        lg: "8px",
        xl: "9px",
        "2xl": "10px",
        "3xl": "14px",
        card: "10px",
      },
    },
  },
  plugins: [],
};
export default config;
