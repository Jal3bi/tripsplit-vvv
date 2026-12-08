import type { Metadata } from 'next';
import { PwaRegistrar } from '@/components/PwaRegistrar';
import { ThemeProvider } from '@/components/ThemeProvider';
import './globals.css';

function resolveMetadataBase(): URL {
  const raw = (process.env.NEXT_PUBLIC_APP_URL ?? '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '');
  if (raw) {
    try {
      return new URL(raw);
    } catch {
      // fall through to default
    }
  }
  return new URL('https://tripsplit-vvv.vercel.app');
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: 'tripsplit — Collaborative Group Trip Planner & Smart Settlement',
  description:
    'Plan multi-stop trips together, track shared expenses with late-joiner, stop-skip & early-leaver rules, and settle debts with near-minimal transactions.',
  openGraph: {
    type: 'website',
    siteName: 'tripsplit',
    title: 'tripsplit — Plan multi-stop trips. Settle cleanly.',
    description:
      'Collaborative route planning, calendar-day fair splitting, quick-type expense logging, analytics, and UPI-ready payouts.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'tripsplit — Plan multi-stop trips. Settle cleanly.',
    description:
      'Collaborative multi-stop trip planner with time-aware splits and near-minimal peer-to-peer payouts.',
  },
};

const themeInitScript = `
  try {
    var t = localStorage.getItem('tripsplit_theme');
    var dark = t === 'dark' || (!t && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  } catch { /* ignore restricted storage during SSR/private browsing */ }
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="theme-color" content="#1A2340" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,600;0,9..144,700;1,9..144,600&family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-brand-paper font-sans text-slate-900 antialiased transition-colors selection:bg-rose-100 selection:text-brand-navy dark:bg-slate-950 dark:text-slate-100 dark:selection:bg-rose-900/40 dark:selection:text-white">
        <ThemeProvider>
          {children}
          <PwaRegistrar />
        </ThemeProvider>
      </body>
    </html>
  );
}
