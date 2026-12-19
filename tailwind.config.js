/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,html}"
  ],
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--gb-canvas-rgb) / <alpha-value>)",
        surface: "rgb(var(--gb-surface-rgb) / <alpha-value>)",
        elevated: "rgb(var(--gb-elevated-rgb) / <alpha-value>)",
        "border-subtle": "var(--gb-border)",
        "border-strong": "var(--gb-border-strong)",
        ink: "rgb(var(--gb-ink-rgb) / <alpha-value>)",
        muted: "rgb(var(--gb-muted-rgb) / <alpha-value>)",
        accent: "rgb(var(--gb-accent-rgb) / <alpha-value>)",
        "accent-ink": "rgb(var(--gb-accent-ink-rgb) / <alpha-value>)",
        highlight: "rgb(var(--gb-highlight-rgb) / <alpha-value>)",
        "highlight-ink": "rgb(var(--gb-highlight-ink-rgb) / <alpha-value>)",
        done: "rgb(var(--gb-done-rgb) / <alpha-value>)",
        "done-ink": "rgb(var(--gb-done-ink-rgb) / <alpha-value>)",
        warn: "rgb(var(--gb-warn-rgb) / <alpha-value>)",
        "warn-ink": "rgb(var(--gb-warn-ink-rgb) / <alpha-value>)",
        danger: "rgb(var(--gb-danger-rgb) / <alpha-value>)",
        "danger-ink": "rgb(var(--gb-danger-ink-rgb) / <alpha-value>)"
      },
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          '"PingFang TC"',
          '"Noto Sans TC"',
          '"Microsoft JhengHei"',
          "sans-serif"
        ]
      },
      boxShadow: {
        card: "var(--gb-shadow-card)",
        sheet: "var(--gb-shadow-sheet)",
        float: "var(--gb-shadow-float)"
      }
    }
  },
  plugins: []
};
