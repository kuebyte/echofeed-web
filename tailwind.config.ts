import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

// EchoFeed V2 现代极简社交风设计系统 Tailwind 主题映射
const config: Config = {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"PingFang SC"',
          '"Noto Sans SC"',
          '"Inter"',
          "-apple-system",
          "BlinkMacSystemFont",
          '"Helvetica Neue"',
          "sans-serif",
        ],
        mono: [
          '"Inter"',
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        // 社交信息流中性文字与极细线语义色
        ink: {
          DEFAULT: "#0F1419",
          secondary: "#536471",
          meta: "#8B98A5",
        },
        hairline: "#EFF1F3",
        surface: {
          DEFAULT: "#FFFFFF",
          soft: "#F7F8FA",
          subtle: "#FAFAFA",
        },
        // 情绪与语义扩展色
        coral: {
          DEFAULT: "#F43F5E",
          soft: "#FFF1F2",
        },
        amber: {
          brand: "#F59E0B",
          soft: "#FFFBEB",
        },
        emerald: {
          brand: "#10B981",
          soft: "#ECFDF5",
        },
      },
      borderRadius: {
        card: "var(--radius)",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 4px)",
        sm: "calc(var(--radius) - 6px)",
      },
      boxShadow: {
        card: "0 1px 2px 0 rgba(15, 20, 25, 0.04)",
        "card-hover": "0 6px 20px -6px rgba(15, 20, 25, 0.08)",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
