import type { Metadata } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "TurnBench RTC — Voice Transport & Barge-In Telemetry Bench",
  description:
    "LiveKit SFU token gate with automatic browser-local pc1 <-> pc2 WebRTC loopback, AudioWorklet barge-in latency probe, bounded drop-oldest queue lab, and go_away room rotation simulator.",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <a href="#main-workbench" className="skip-link">
          Skip to TurnBench RTC workbench
        </a>
        {children}
      </body>
    </html>
  );
}
