import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'
import { createAccountApi } from './server/accountApi.mjs'

// https://vite.dev/config/
export default defineConfig({
  // The app is hosted at the site root on Netlify and locally through Vite.
  // Relative asset URLs caused dev-server modules to resolve beneath the
  // current route and made nested ERP pages fail to load.
  base: '/',
  plugins: [inspectAttr(), react(), {
    name: 'local-account-database',
    async configureServer(server) {
      const { mockUsers, userCredentials } = await server.ssrLoadModule('/src/data/mockData.ts');
      const { api } = createAccountApi({
        dbPath: path.resolve(__dirname, 'data/erp-accounts.sqlite'),
        seedUsers: mockUsers,
        seedCredentials: Object.values(userCredentials),
      });
      server.middlewares.use(api);
    },
  }],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
