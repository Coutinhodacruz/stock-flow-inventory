import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { StockFlowProvider } from '@/components/providers/stockflow-provider'
import './globals.css'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })

export const metadata: Metadata = {
  title: 'StockFlow — Inventory, in good order',
  description: 'Explore StockFlow: set up a sample organization and manage products, orders, and suppliers in one calm inventory dashboard.',
  applicationName: 'StockFlow',
}

export const viewport: Viewport = {
  themeColor: '#f6f5ed',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="bg-background">
      <body className={`${geist.variable} ${geistMono.variable} font-sans antialiased`}>
        <StockFlowProvider>{children}</StockFlowProvider>
      </body>
    </html>
  )
}
