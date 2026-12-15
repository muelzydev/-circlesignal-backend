import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })

export const metadata: Metadata = {
  title: 'CircleSignal | Better together',
  description: 'A more meaningful place for your communities to connect and support each other.',
}

export const viewport: Viewport = { themeColor: '#f7f8fa', colorScheme: 'light' }

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className="bg-background"><body className={`${inter.variable} font-sans antialiased`}>{children}</body></html>
}
