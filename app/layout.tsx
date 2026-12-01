import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google'
import './globals.css'

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-space-grotesk',
})

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jetbrains-mono',
})

export const metadata: Metadata = {
  title: {
    default: 'Orion — Multi-Agent Orchestration Console',
    template: '%s | Orion',
  },
  description:
    'Orion plans objectives across specialized LLM agents, streams execution in real time, and turns model output into a validated project workspace you can preview and export.',
  keywords: [
    'multi-agent',
    'LLM orchestration',
    'code generation',
    'OpenRouter',
    'artifact engine',
    'SSE',
  ],
  authors: [{ name: 'Orion' }],
  openGraph: {
    type: 'website',
    title: 'Orion — Multi-Agent Orchestration Console',
    description:
      'Plan, execute, and export projects with specialized agents, each on the right model for the job.',
    siteName: 'Orion',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Orion — Multi-Agent Orchestration Console',
    description:
      'Plan, execute, and export projects with specialized agents, each on the right model for the job.',
  },
  robots: {
    index: true,
    follow: true,
  },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#0a0c12',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="antialiased font-sans bg-background text-foreground">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
