import { POS_PATH } from '@/lib/navigation'
import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Apna Mart — Inventory & Trade',
    short_name: 'Apna Mart',
    description: 'Inventory, sales, purchases, and profit tracking',
    // Keep the previous implicit app ID when changing the launch page.
    id: '/dashboard',
    scope: '/',
    start_url: POS_PATH,
    display: 'standalone',
    background_color: '#020617',
    theme_color: '#4c0bb0',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  }
}
