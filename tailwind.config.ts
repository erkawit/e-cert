import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        gdms: {
          navy900: "#08203f",
          navy800: "#0b2a5b",
          navy700: "#123a74",
          navy600: "#1a4a8f",
          navy100: "#e8eef7",
          navy50: "#f3f6fb",
          gold: "#b8963e",
          goldSoft: "#d8c38a",
          ink: "#1d2433",
          muted: "#5f6b7d",
          line: "#dbe2ec",
          bg: "#f5f7fa",
          danger: "#9b2c2c",
        },
      },
      fontFamily: {
        sans: ["Sarabun", "Tahoma", "sans-serif"],
        cert: ["THSarabun", "Sarabun", "Tahoma", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
