"use client";

import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
      {children}
      <Toaster
        position="bottom-right"
        richColors
        closeButton
        toastOptions={{
          style: {
            background: "oklch(0.21 0.03 253 / 96%)",
            border: "1px solid oklch(1 0 0 / 12%)",
            color: "oklch(0.95 0.01 240)",
          },
        }}
      />
    </ThemeProvider>
  );
}
