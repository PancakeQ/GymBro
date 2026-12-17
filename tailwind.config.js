/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,html}"
  ],
  theme: {
    extend: {
      colors: {
        canvas: "var(--gb-canvas)",
        surface: "var(--gb-surface)",
        elevated: "var(--gb-elevated)",
        "border-subtle": "var(--gb-border)",
        "border-strong": "var(--gb-border-strong)",
        ink: "var(--gb-ink)",
        muted: "var(--gb-muted)",
        accent: "var(--gb-accent)",
        "accent-ink": "var(--gb-accent-ink)",
        highlight: "var(--gb-highlight)",
        "highlight-ink": "var(--gb-highlight-ink)",
        done: "var(--gb-done)",
        "done-ink": "var(--gb-done-ink)",
        warn: "var(--gb-warn)",
        "warn-ink": "var(--gb-warn-ink)",
        danger: "var(--gb-danger)",
        "danger-ink": "var(--gb-danger-ink)"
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
