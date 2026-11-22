/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
        display: ["Trebuchet MS", "Verdana", "system-ui", "sans-serif"],
        // Chiffres des tuiles et bandeaux (demande de David du 22/11/2026 : « jamais une police qui ressemble à du Arial »)
        chiffres: ["Montserrat Variable", "Montserrat", "system-ui", "sans-serif"],
      },
      colors: {
        ls: {
          orange: {
            DEFAULT: "#E97A28",
            50: "#FEF4EC", 100: "#FDE5D2", 200: "#FBC9A5",
            300: "#F4A66B", 400: "#EE8E47", 500: "#E97A28",
            600: "#C45F18", 700: "#964713", 800: "#6E340E", 900: "#3E1D08",
          },
          blue: {
            DEFAULT: "#2E78D0",
            50: "#EBF2FB", 100: "#D2E1F5", 200: "#A5C3EC",
            300: "#79A4E1", 400: "#4D87D6", 500: "#2E78D0",
            600: "#1E4D8B", 700: "#173A6A", 800: "#0F2849", 900: "#081628",
          },
        },
      },
    },
  },
  plugins: [],
};
