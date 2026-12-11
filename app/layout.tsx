import { TooltipProvider } from '@/components/ui/tooltip';
import type { Metadata } from 'next';
import { ReactNode } from 'react';
import './globals.css';
import { cookies } from 'next/headers';
import { Toaster } from '@/components/ui/sonner';

export const metadata: Metadata = {
  metadataBase: new URL('https://molina.digital'),
  title: 'Jose Molina | Product engineer',
  description:
    "Hey, I'm Molina, get to know me and my work a bit more by checking out my site.",
  keywords:
    'frontend, engineering, software, development, react, next, tailwindcss',
  authors: [
    {
      name: 'Jose Molina - https://molina.digital',
    },
  ],
  openGraph: {
    title: 'Jose Molina - Product engineer',
    description:
      "Hey there I'm Molina, get to know me and my work a bit more by checking out my site.",
    url: 'https://molina.digital/',
    siteName: 'Jose Molina',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Jose Molina - Product engineer',
    description:
      "Hey there I'm Molina, get to know me and my work a bit more by checking out my site.",
    site: '@molina.digital',
    creator: '@mlndev',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const storedTheme = (await cookies()).get('molina-digital-theme')?.value;
  const isDark = storedTheme === 'dark' || (!storedTheme && false); // Default to light during SSR

  return (
    <html
      lang="en"
      className={isDark ? 'dark' : ''}
      style={isDark ? { colorScheme: 'dark' } : {}}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                var cookiePrefix = 'molina-digital-theme=';
                var row = document.cookie.split('; ').find(function(part) {
                  return part.startsWith(cookiePrefix);
                });
                var storedTheme = row ? row.slice(cookiePrefix.length) : undefined;
                var isDark = storedTheme === 'dark' || (!storedTheme && window.matchMedia('(prefers-color-scheme: dark)').matches);
                document.documentElement.classList.toggle('dark', isDark);
                document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
              })();
            `,
          }}
        />
      </head>
      <body className="antialiased">
        <Toaster position="top-center" />
        {/* After one tooltip shows, the next opens at once if reached within
            skipDelayDuration: moving along a toolbar reads as one hover */}
        <TooltipProvider delayDuration={500} skipDelayDuration={500}>
          {children}
        </TooltipProvider>
      </body>
    </html>
  );
}
