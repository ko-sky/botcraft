import type { Metadata } from "next";

import { MODUBOT_APP_NAME, MODUBOT_MVP_NAME } from "@modubot/shared";

import "./globals.css";

export const metadata: Metadata = {
  title: `${MODUBOT_APP_NAME} — ${MODUBOT_MVP_NAME}`,
  description: "ModuBot 2D Mission Lab — AI Run and Train product workspace",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
