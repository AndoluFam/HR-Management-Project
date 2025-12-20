/**
 * Why: Root layout for Next.js App Router. Wraps all pages with the tRPC provider
 * so React components can use tRPC hooks. This is where global providers, metadata,
 * and shared UI elements should live.
 */

import { TRPCProvider } from "@/lib/trpc/react";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SWE App",
  description: "Production-grade Next.js + tRPC + Prisma application",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <TRPCProvider>{children}</TRPCProvider>
      </body>
    </html>
  );
}

