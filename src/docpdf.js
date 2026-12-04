// Turn photos into one PDF (A4 pages, each picture fitted and centred), entirely on the phone
import { jsPDF } from 'jspdf'

function toJpeg(blob, max = 2000) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(blob)
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url); res({ data: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height })
    }
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not read that picture')) }
    img.src = url
  })
}

export async function imagesToPdf(blobs, name) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = 210, H = 297, M = 8
  for (let i = 0; i < blobs.length; i++) {
    const p = await toJpeg(blobs[i])
    const portrait = p.h >= p.w
    // Wide photos get a landscape page so they stay the right way round
    if (i > 0) doc.addPage('a4', portrait ? 'p' : 'l')
    else if (!portrait) { doc.deletePage(1); doc.addPage('a4', 'l') }
    const pw = portrait ? W : H, ph = portrait ? H : W
    const k = Math.min((pw - 2 * M) / p.w, (ph - 2 * M) / p.h), w = p.w * k, h = p.h * k
    doc.addImage(p.data, 'JPEG', (pw - w) / 2, (ph - h) / 2, w, h)
  }
  const out = doc.output('blob')
  return new File([out], (name || 'Document').replace(/\.[^.]+$/, '') + '.pdf', { type: 'application/pdf' })
}
