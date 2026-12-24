export default {
  base: './',
  build: {
    rollupOptions: {
      output: {
        manualChunks: { pdf: ['pdf-lib'], ocr: ['tesseract.js'] }
      }
    }
  }
}
