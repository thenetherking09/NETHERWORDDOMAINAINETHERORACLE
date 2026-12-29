import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NetherOracle",
  description: "A private creative intelligence workspace for stories, worlds and ideas.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
