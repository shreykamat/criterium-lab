import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ServiceWorker } from "@/components/pwa";

export const metadata: Metadata = {
  title: "Criterium Lab",
  description: "Gradient, power, FTP, pacing and route predictions for your Strava rides.",
  applicationName: "Criterium Lab",
  appleWebApp: { capable: true, title: "Crit Lab", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0a0e13",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  // Lets the app draw under the notch / home indicator; CSS pads with safe-area insets.
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <footer>
          <div className="container">
            <span>Criterium Lab · modelled power is an estimate, not a power meter</span>
            <span className="powered">Powered by Strava</span>
          </div>
        </footer>
        <ServiceWorker />
      </body>
    </html>
  );
}
