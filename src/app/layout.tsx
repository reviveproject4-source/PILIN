import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import DataMirror from '@/components/system/DataMirror';

export const metadata: Metadata = {
  title: 'PILIN — Sistem Operasional & Manajemen Cabang Terintegrasi',
  description: 'Sistem Operasional & Manajemen Cabang Terintegrasi PILIN',
  applicationName: 'PILIN',
  appleWebApp: { capable: true, title: 'PILIN', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: '#10284a',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body className="antialiased">
        <ThemeProvider>
          {children}
          <DataMirror />
        </ThemeProvider>
      </body>
    </html>
  );
}
