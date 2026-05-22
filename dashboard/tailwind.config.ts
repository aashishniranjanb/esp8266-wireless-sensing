import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./hooks/**/*.{js,ts,jsx,tsx}",
    "./lib/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        void: "#030014",
        neon: {
          purple: "#A855F7",
          violet: "#8B5CF6",
          pink: "#C084FC",
          glow: "#E879F9",
        },
        surface: {
          DEFAULT: "rgba(20, 15, 50, 0.5)",
          light: "rgba(30, 25, 60, 0.4)",
          border: "rgba(139, 92, 246, 0.15)",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "monospace"],
      },
      animation: {
        "pulse-glow": "pulseGlow 2s ease-in-out infinite",
        "ring-expand": "ringExpand 3s ease-out infinite",
        "float": "float 6s ease-in-out infinite",
      },
      keyframes: {
        pulseGlow: {
          "0%, 100%": { opacity: "0.4", transform: "scale(1)" },
          "50%": { opacity: "1", transform: "scale(1.05)" },
        },
        ringExpand: {
          "0%": { opacity: "0.6", transform: "scale(0.8)" },
          "100%": { opacity: "0", transform: "scale(2)" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-10px)" },
        },
      },
      boxShadow: {
        neon: "0 0 15px rgba(124, 58, 237, 0.1)",
      },
    },
  },
  plugins: [],
};

export default config;
