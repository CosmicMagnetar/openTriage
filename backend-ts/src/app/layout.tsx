import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpenTriage API",
  description: "API for the OpenTriage contributor and maintainer workspaces.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
