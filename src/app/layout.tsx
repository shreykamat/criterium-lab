import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Criterium Lab",
  description: "Gradient, power, FTP and pacing analytics for your Strava rides.",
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
      </body>
    </html>
  );
}
