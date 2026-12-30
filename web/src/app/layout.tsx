import type { Metadata } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans, Space_Grotesk } from 'next/font/google';
import { AuthProvider } from '@/components/auth/AuthProvider';
import { DukaSyncShellProvider } from '@/components/layout/DukaSyncShellProvider';
import { ThemeProvider } from '@/components/layout/ThemeProvider';
import './globals.css';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['700'],
  variable: '--font-space-grotesk',
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex-sans',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '600'],
  variable: '--font-ibm-plex-mono',
});

export const metadata: Metadata = {
  title: 'DukaSync — Multi-Tenant Offline-First Retail POS & KRA eTIMS Platform',
  description:
    'Neo-Brutalist Industrial Multi-Tenant POS, IndexedDB & SQLite offline outbox synchronization, multi-terminal stock conflict resolution, M-Pesa Daraja 3.0, and KRA eTIMS OSCU receipts.',
};

const ZERO_FLASH_THEME_SCRIPT = `
(function() {
  try {
    var mode = localStorage.getItem('dukasync-theme-mode') || 'system';
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = mode === 'dark' || (mode === 'system' && prefersDark);
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${spaceGrotesk.variable} ${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: ZERO_FLASH_THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-canvas text-text-primary antialiased">
        <ThemeProvider>
          <AuthProvider>
            <DukaSyncShellProvider>{children}</DukaSyncShellProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
