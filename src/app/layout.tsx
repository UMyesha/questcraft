import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import { paletteCssVariables } from "@/game/palette";
import "./globals.css";

export const metadata: Metadata = {
  title: "QuestCraft",
  description: "A top-down pixel-art RPG where a real-world goal becomes an explorable campaign.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" style={paletteCssVariables() as CSSProperties}>
      <body className="min-h-dvh bg-ui-ground text-ui-text-inverse">{children}</body>
    </html>
  );
}
