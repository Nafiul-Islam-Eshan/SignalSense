import type { Metadata } from "next";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { ToastProvider } from "@/components/ToastProvider";

export const metadata: Metadata = {
  title: "SignalSense AI — Mobile Network Troubleshooting Platform",
  description:
    "Understand Your Network. Diagnose the Problem. Get Smarter Solutions. Browser-level network measurements, community reports, and evidence-grounded Gemini AI diagnostics.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        <ToastProvider>
          <AppShell>{children}</AppShell>
        </ToastProvider>
      </body>
    </html>
  );
}
