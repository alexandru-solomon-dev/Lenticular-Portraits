export type LensAxis = 'vertical' | 'horizontal'
export interface Profile {
  id: string
  name: string
  nominal: number
  measured: number | null
  ppi: number
  ppiY?: number
  stripeMode?: 'native' | 'equal'
  axis: LensAxis
  notes: string
}
export const initial: Profile = { id: 'default', name: 'Standard 50', nominal: 50, measured: null, ppi: 720, axis: 'vertical', notes: '' }
export function between(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
}
export function validProfile(v: unknown): v is Profile {
  if (!v || typeof v !== 'object') return false
  const p = v as Profile
  return typeof p.id === 'string' && typeof p.name === 'string' && !!p.name.trim() &&
    between(p.nominal, 10, 200) && (p.measured === null || between(p.measured, 9, 201)) &&
    between(p.ppi, 150, 1440) && Number.isInteger(p.ppi) &&
    (p.ppiY === undefined || (between(p.ppiY, 150, 1440) && Number.isInteger(p.ppiY))) &&
    (p.stripeMode === undefined || p.stripeMode === 'native' || p.stripeMode === 'equal') &&
    ['vertical','horizontal'].includes(p.axis) && typeof p.notes === 'string'
}
export function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)
}
export const pitch = (p: Profile) => p.measured ?? p.nominal
export const printerPpi = (p: Profile) => p.axis === 'vertical' ? p.ppi : p.ppiY ?? p.ppi
export const fmt = (n: number) => String(Number(n.toFixed(5)))
export const lpiLabel = (n: number) => n.toFixed(3).replace(/(\.\d\d)0$/, '$1')

// Only the axis across the ridges carries the interlace. Leave the other
// axis at the printer input resolution, even for a pitch-matched PDF.
export function printPlan(p: Profile, views: number) {
  const native = printerPpi(p)
  const perPixel = pitch(p) * views
  const ratio = views >= 2 ? native / perPixel : 0
  const whole = Math.floor(ratio + 1e-10)
  const valid = whole >= 1
  const exact = valid && Math.abs(ratio - whole) < 1e-10
  const adjusted = valid && !exact && p.stripeMode === 'equal'
  const across = adjusted ? whole * perPixel : native
  const ppiX = p.axis === 'vertical' ? across : p.ppi
  const ppiY = p.axis === 'horizontal' ? across : p.ppiY ?? p.ppi
  const pixels = adjusted || exact ? whole : ratio
  return {valid, exact, adjusted, native, across, ppiX, ppiY, pixels, whole,
    ratio, lower: whole * perPixel}
}

// Only divisors of the native pixels per lens can give uniform stripes
// without resampling. Suggest the nearest counts on either side.
export function compatibleViews(p:Profile, views:number) {
  const nearby:number[]=[]
  const max=Math.floor(printerPpi(p)/pitch(p)+1e-10)
  for(let n=2;n<=max;n++) {
    if(!printPlan(p,n).exact)continue
    if(n<views)nearby[0]=n
    if(n>views){nearby.push(n);break}
  }
  return nearby
}

export const mmToPx = (mm: number, ppi: number) => Math.round(mm * ppi / 25.4)
export const pxToMm = (px: number, ppi: number) => px * 25.4 / ppi
// Compute each boundary from the origin. On half-pixel ties always pick
// the next stripe, even when the measured LPI has a decimal fraction.
export function stripeIndex(pixel: number, lpi: number, ppi: number, views: number) {
  const stripe = (pixel + 0.5) * lpi * views / ppi
  return Math.floor(stripe + 4 * Number.EPSILON * stripe)
}
export function viewIndex(pixel: number, lpi: number, ppi: number, views: number) {
  return stripeIndex(pixel, lpi, ppi, views) % views
}
// A slot is a physical stripe within one lens, counted from the left or top.
// Keep the original print order unless the user reverses this artwork.
export function sourceForSlot(slot:number, views:number, reverseStripes=false) {
  return reverseStripes ? views-1-slot : slot
}
// In one centred viewing zone, movement to the right (or down) exposes
// stripes from the opposite edge of the lens. Position spans 0 to 1.
export function visibleView(position:number, views:number, reverseStripes=false) {
  const step=Math.min(views-1,Math.max(0,Math.floor(position*views)))
  return sourceForSlot(views-1-step,views,reverseStripes)
}
export function bands(center: number, fine: boolean) {
  return Array.from({ length: 11 }, (_, k) => Number((center + (k - 5) * (fine ? 0.01 : 0.1)).toFixed(3)))
}
export interface Frame {
  id: string
  name: string
  image: HTMLImageElement
  url: string
  zoom: number
  x: number
  y: number
}
export type PrintFrame=Pick<Frame,'zoom'|'x'|'y'> & {image:HTMLImageElement|HTMLCanvasElement}
export function imageRect(f: PrintFrame, w: number, h: number, fit:'cover'|'contain'='cover') {
  const fitScale = fit==='contain' ? Math.min : Math.max
  const iw='naturalWidth' in f.image?f.image.naturalWidth:f.image.width
  const ih='naturalHeight' in f.image?f.image.naturalHeight:f.image.height
  const scale = fitScale(w / iw, h / ih) * f.zoom
  const width = iw * scale, height = ih * scale
  return { x: (w-width)*(f.x+1)/2, y: (h-height)*(f.y+1)/2, width, height }
}
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

