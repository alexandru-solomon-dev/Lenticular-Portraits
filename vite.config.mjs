import { defineConfig } from 'vite'

// The app runs from a single HTML file. Keep optional downloads beside it
// so relative URLs still resolve after the entry script is inlined.
export default defineConfig({
  base: './',
  plugins: [{
    name: 'portable-html',
    enforce: 'post',
    // GitHub Pages serves the repository root as static HTML. Only Vite
    // can load the TSX entry, both in development and during a build.
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace(/<script id="static-entry">.*?<\/script>/,
          '<script type="module" src="/src/main.tsx"></script>')
      }
    },
    generateBundle(_, bundle) {
      const html = bundle['index.html']
      if (!html || html.type !== 'asset') return
      let source = String(html.source)
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'chunk' && file.isEntry) {
          source = source.replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/, () =>
            '<script type="module">' + file.code.replace(/<\/script/gi, '<\\/script') + '</script>')
          delete bundle[name]
        }
        if (file.type === 'asset' && name.endsWith('.css')) {
          source = source.replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + file.source + '</style>')
          delete bundle[name]
        }
      }
      html.source = source
    }
  }],
  build: { assetsDir: '', modulePreload: false, chunkSizeWarningLimit: 1300 }
})

