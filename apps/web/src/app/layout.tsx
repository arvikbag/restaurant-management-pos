import { ClerkProvider } from '@clerk/nextjs';
import type { Metadata, Viewport } from 'next';
import { ClerkTokenBridge } from '@/components/ClerkTokenBridge';
import './globals.css';

export const metadata: Metadata = {
  title: 'Bistro POS — Restaurant Management',
  description: 'Lightweight POS for Manager, Cashier, Waiter & Kitchen',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#020617',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const hasValidClerkKey = Boolean(clerkKey && clerkKey.startsWith('pk_') && !clerkKey.includes('your_clerk'));

  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        {hasValidClerkKey ? (
          <ClerkProvider publishableKey={clerkKey}>
            <ClerkTokenBridge>{children}</ClerkTokenBridge>
          </ClerkProvider>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
