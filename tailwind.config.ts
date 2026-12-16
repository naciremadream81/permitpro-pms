import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "var(--canvas)",
        surface: "var(--surface)",
        "surface-inset": "var(--surface-inset)",
        ink: "var(--ink)",
        muted: "var(--muted)",
        border: "var(--border)",
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          foreground: "var(--accent-foreground)",
          muted: "var(--accent-muted)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
        warning: {
          DEFAULT: "var(--warning)",
          foreground: "var(--warning-foreground)",
        },
        review: {
          DEFAULT: "var(--review)",
          foreground: "var(--review-foreground)",
        },
        success: {
          DEFAULT: "var(--success)",
          foreground: "var(--success-foreground)",
        },
        status: {
          neutral: {
            DEFAULT: "var(--status-neutral)",
            foreground: "var(--status-neutral-foreground)",
          },
          info: {
            DEFAULT: "var(--status-info)",
            foreground: "var(--status-info-foreground)",
          },
          warning: {
            DEFAULT: "var(--status-warning)",
            foreground: "var(--status-warning-foreground)",
          },
          success: {
            DEFAULT: "var(--status-success)",
            foreground: "var(--status-success-foreground)",
          },
          danger: {
            DEFAULT: "var(--status-danger)",
            foreground: "var(--status-danger-foreground)",
          },
          review: {
            DEFAULT: "var(--status-review)",
            foreground: "var(--status-review-foreground)",
          },
        },
        band: {
          DEFAULT: "var(--band)",
          foreground: "var(--band-foreground)",
          dim: "var(--band-dim)",
        },
        court: {
          us: "var(--court-us)",
          county: "var(--court-county)",
          contractor: "var(--court-contractor)",
          field: "var(--court-field)",
          closed: "var(--court-closed)",
        },
        urgent: "var(--urgent)",
        // Industry ramps (design handoff _ds/industry)
        "ind-neutral": {
          100: "var(--ind-neutral-100)",
          200: "var(--ind-neutral-200)",
          300: "var(--ind-neutral-300)",
          400: "var(--ind-neutral-400)",
          500: "var(--ind-neutral-500)",
          600: "var(--ind-neutral-600)",
          700: "var(--ind-neutral-700)",
          800: "var(--ind-neutral-800)",
          900: "var(--ind-neutral-900)",
        },
        steel: {
          100: "var(--steel-100)",
          200: "var(--steel-200)",
          300: "var(--steel-300)",
          400: "var(--steel-400)",
          500: "var(--steel-500)",
          600: "var(--steel-600)",
          700: "var(--steel-700)",
          800: "var(--steel-800)",
          900: "var(--steel-900)",
        },
        background: "var(--background)",
        foreground: "var(--foreground)",
      },
      borderRadius: {
        DEFAULT: "var(--radius-md)",
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        full: "9999px",
      },
      fontFamily: {
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        heading: ["var(--font-heading)", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "monospace"],
      },
    },
  },
  plugins: [],
};
export default config;
