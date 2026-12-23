const token = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    // The whole palette. Values live in src/tailwind.css, one set per theme.
    colors: {
      transparent: "transparent",
      current: "currentColor",
      paper: token("paper"),
      surface: token("surface"),
      subtle: token("subtle"),
      sunken: token("sunken"),
      line: token("line"),
      "line-strong": token("line-strong"),
      ink: token("ink"),
      "ink-soft": token("ink-soft"),
      muted: token("muted"),
      primary: token("primary"),
      "primary-hover": token("primary-hover"),
      "primary-soft": token("primary-soft"),
      "on-accent": token("on-accent"),
      success: token("success"),
      "success-soft": token("success-soft"),
      warning: token("warning"),
      "warning-soft": token("warning-soft"),
      danger: token("danger"),
      "danger-soft": token("danger-soft"),
      info: token("info"),
      "info-soft": token("info-soft"),
      border: token("line"),
      scrim: "rgb(10 14 18 / <alpha-value>)",
    },
    extend: {
      fontFamily: {
        sans: ['"Instrument Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        display: ['"Space Grotesk"', '"Instrument Sans"', "sans-serif"],
        mono: [
          '"JetBrains Mono"',
          "ui-monospace",
          "SFMono-Regular",
          "monospace",
        ],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        panel: "0 1px 2px rgba(10, 14, 18, 0.05)",
        lift: "0 18px 40px -24px rgba(10, 14, 18, 0.35)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-up": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-up": "fade-up 0.35s ease-out both",
      },
    },
  },
  plugins: [],
};
