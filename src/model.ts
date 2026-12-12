export type LensAxis = 'vertical' | 'horizontal'
export interface Profile {
  id: string
  name: string
  nominal: number
  measured: number | null
  ppi: number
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
    between(p.ppi, 150, 1440) && Number.isInteger(p.ppi) && ['vertical','horizontal'].includes(p.axis) && typeof p.notes === 'string'
}
export function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)
}
export const pitch = (p: Profile) => p.measured ?? p.nominal
export const mmToPx = (mm: number, ppi: number) => Math.round(mm * ppi / 25.4)
export const pxToMm = (px: number, ppi: number) => px * 25.4 / ppi
export function viewIndex(pixel: number, lpi: number, ppi: number, views: number) {
  const cycles = (pixel + 0.5) * lpi / ppi
  return Math.min(views - 1, Math.floor((cycles - Math.floor(cycles)) * views))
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
export function imageRect(f: Frame, w: number, h: number, fit:'cover'|'contain'='cover') {
  const fitScale = fit==='contain' ? Math.min : Math.max
  const scale = fitScale(w / f.image.naturalWidth, h / f.image.naturalHeight) * f.zoom
  const width = f.image.naturalWidth * scale, height = f.image.naturalHeight * scale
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

