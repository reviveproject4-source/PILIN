import type { Metadata } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import DataMirror from '@/components/system/DataMirror';

export const metadata: Metadata = {
  title: 'PILIN — Sistem Operasional & Manajemen Cabang Terintegrasi',
  description: 'Sistem Operasional & Manajemen Cabang Terintegrasi PILIN',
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
