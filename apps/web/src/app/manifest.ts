import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'GMT Business Suite', short_name: 'GMT Suite', start_url: '/dashboard', display: 'standalone',
    background_color: '#f8fafc', theme_color: '#4f46e5',
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
  };
}
