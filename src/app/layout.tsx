import type { Metadata } from 'next';
import { PwaRegistrar } from '@/components/PwaRegistrar';
import { ThemeProvider } from '@/components/ThemeProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'tripsplit — Collaborative Group Trip Planner & Smart Settlement',
  description:
    'Plan multi-stop trips together, track shared expenses with late-joiner & early-leaver rules, and settle debts with minimal transactions.',
};

const themeInitScript = `
  try {
    var t = localStorage.getItem('tripsplit_theme');
    var dark = t === 'dark' || (!t && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) {}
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
      <body className="min-h-screen bg-[#FAF9F6] font-sans text-slate-900 antialiased transition-colors selection:bg-rose-100 selection:text-[#1A2340] dark:bg-slate-950 dark:text-slate-100 dark:selection:bg-rose-900/40 dark:selection:text-white">
        <ThemeProvider>
          {children}
          <PwaRegistrar />
        </ThemeProvider>
      </body>
    </html>
  );
}
