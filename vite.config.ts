import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

type DevRequest = { url?: string }

/** Serve Elytraflight's Skill Tree for /profile/:username and /skilltree/profile. */
function skilltreeProfiles(): Plugin {
  return {
    name: 'skilltree-profiles',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const request = req as DevRequest
        const url = request.url ?? ''
        const path = url.split('?')[0] ?? ''
        const query = url.includes('?') ? url.slice(url.indexOf('?')) : ''
        if (
          path === '/profile' ||
          path.startsWith('/profile/') ||
          path === '/skilltree/profile' ||
          path.startsWith('/skilltree/profile/')
        ) {
          request.url = `/skilltree/index.html${query}`
        }
        next()
      })
    },
  }
}

/** Serve the opt-in Bliss Garden preview for /skilltree/garden and /skilltree/garden/. */
function skilltreeGarden(): Plugin {
  return {
    name: 'skilltree-garden',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const request = req as DevRequest
        const url = request.url ?? ''
        const path = url.split('?')[0] ?? ''
        const query = url.includes('?') ? url.slice(url.indexOf('?')) : ''
        if (path === '/skilltree/garden' || path === '/skilltree/garden/') {
          request.url = `/skilltree/garden/index.html${query}`
        }
        next()
      })
    },
  }
}

/** Serve public/CS180ProjN/index.html for /CS180ProjN and /CS180ProjN/ in dev. */
function cs180StaticPages(): Plugin {
  return {
    name: 'cs180-static-pages',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const request = req as DevRequest
        const url = request.url ?? ''
        const path = url.split('?')[0] ?? ''
        const match = path.match(/^\/CS180Proj(\d+[A-Za-z]?)\/?$/i)
        if (match) {
          const query = url.includes('?') ? url.slice(url.indexOf('?')) : ''
          request.url = `/CS180Proj${match[1]}/index.html${query}`
        }
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [skilltreeProfiles(), skilltreeGarden(), cs180StaticPages(), react()],
  build: {
    outDir: 'build',
  },
})
