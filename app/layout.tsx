import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PaperFlow AI 文献工作台",
  description: "上传论文 PDF，自动生成结构化解读、中文摘要和可直接使用的口播稿。",
  other: {
    "codex-preview": "development",
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
