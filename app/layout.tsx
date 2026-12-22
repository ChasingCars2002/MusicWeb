import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
export const metadata = {
  title: "CrateDigger · Music discovery",
  description: "Explore connected artists, dig through tracks and build your own crate.",
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
