import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Hatchagotchi — Grow Your AI Pet',
  description: 'A real gene-driven AI pet evolution game. Train your creature, watch it grow.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#050816] text-slate-100 antialiased">
        <div className="stars" aria-hidden="true" />
        <div className="relative z-10">
          {children}
        </div>
      </body>
    </html>
  );
}
