import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        linen: {
          DEFAULT: "#EEEDE9",
          50: "#FCFCFA",
          100: "#F6F5F2",
          200: "#EEEDE9",
          300: "#E3E1DC",
          400: "#C9C6BF",
        },
        ink: {
          DEFAULT: "#1C1C1A",
          light: "#66645E",
        },
        brick: {
          DEFAULT: "#C8402A",
          dark: "#A63321",
          50: "#FBEBE6",
        },
        mustard: {
          DEFAULT: "#C9962B",
          dark: "#8A6A1A",
          50: "#FBF3DF",
        },
        forest: {
          DEFAULT: "#2F6B4F",
          dark: "#24543D",
          50: "#E6F1EB",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        body: ["var(--font-body)", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(31,30,27,0.04), 0 6px 20px rgba(31,30,27,0.05)",
        float: "0 8px 30px rgba(31,30,27,0.16)",
      },
      borderRadius: {
        card: "16px",
      },
    },
  },
  plugins: [],
};
export default config;
