import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Aynı ağdaki cihazlardan (ör. telefon) erişim için tüm ağ arayüzlerinde dinle.
  server: { host: true },
});
