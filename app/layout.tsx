import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "The Music Web",
  description:
    "An interactive graph of music discovery — seed an artist and wander an ever-growing web of connections.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400..900;1,400..900&family=Space+Grotesk:wght@300..700&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
