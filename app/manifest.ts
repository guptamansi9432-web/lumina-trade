import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Apna Mart — Inventory & Trade',
    short_name: 'Apna Mart',
    description: 'Inventory, sales, purchases, and profit tracking',
    start_url: '/dashboard',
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
