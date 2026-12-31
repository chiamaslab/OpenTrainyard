import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";

function safeOrigin(host: string | null, protocol: string | null): URL {
  const forwardedHost = host?.split(",")[0]?.trim();
  const forwardedProtocol = protocol?.split(",")[0]?.trim();
  const localHost =
    forwardedHost?.startsWith("localhost") ||
    forwardedHost?.startsWith("127.0.0.1") ||
    forwardedHost?.startsWith("[::1]");

  try {
    return new URL(
      `${forwardedProtocol === "http" || localHost ? "http" : "https"}://${forwardedHost || "localhost:3000"}`,
    );
  } catch {
    return new URL("http://localhost:3000");
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const metadataBase = safeOrigin(
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"),
    requestHeaders.get("x-forwarded-proto"),
  );

  return {
    metadataBase,
    title: {
      default: "OpenTrainyard",
      template: "%s · OpenTrainyard",
    },
    description: "A fast, open railway-routing puzzle for modern browsers.",
    applicationName: "OpenTrainyard",
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      statusBarStyle: "black-translucent",
      title: "OpenTrainyard",
    },
    formatDetection: {
      telephone: false,
    },
    icons: {
      icon: [
        { url: "/favicon.png", type: "image/png", sizes: "64x64" },
        { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
        { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
      ],
      apple: [
        {
          url: "/apple-touch-icon.png",
          type: "image/png",
          sizes: "180x180",
        },
      ],
    },
    openGraph: {
      type: "website",
      siteName: "OpenTrainyard",
      title: "OpenTrainyard",
      description: "An open-source railway-routing puzzle for the web.",
      images: [
        {
          url: "/og-855d5c63.png",
          width: 1200,
          height: 630,
          alt: "OpenTrainyard rail route on a blueprint grid",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "OpenTrainyard",
      description: "An open-source railway-routing puzzle for the web.",
      images: ["/og-855d5c63.png"],
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "dark",
  themeColor: "#102421",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
