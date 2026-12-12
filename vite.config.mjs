import { defineConfig } from 'vite'

// A single HTML build can be opened from disk or served by any static host.
export default defineConfig({
  base: './',
  plugins: [{
    name: 'portable-html',
    enforce: 'post',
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
  build: { modulePreload: false, chunkSizeWarningLimit: 1300 }
})

