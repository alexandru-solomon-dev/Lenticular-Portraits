import { useEffect, useRef, useState } from 'react'
import portrait from './portrait.jpg?inline'

// Two samples per illustrated millimetre. At page scale the bare interlace
// is represented by its average colour to avoid introducing monitor moiré.
const pageWidth = 420
const pageHeight = 594
const width = 380
const height = 554
type Views = { first: Uint8ClampedArray; second: Uint8ClampedArray }
let cachedViews: Promise<Views> | undefined

function loadViews() {
  if (!cachedViews) {
    const image = new Image()
    image.src = portrait
    cachedViews = image.decode().then(() => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      const scale = Math.max(width / image.width, height / image.height)
      const drawWidth = image.width * scale
      const left = (width - drawWidth) / 2
      ctx.drawImage(image, left, 0, drawWidth, height)
      const first = ctx.getImageData(0, 0, width, height).data
      ctx.drawImage(image, left + 17, 0, drawWidth, height)
      const second = ctx.getImageData(0, 0, width, height).data
      for (let i = 0; i < second.length; i += 4) {
        const luma = second[i] * 0.3 + second[i+1] * 0.59 + second[i+2] * 0.11
        second[i] = 10 + luma * 0.57
        second[i+1] = 33 + luma * 0.81
        second[i+2] = 58 + luma * 0.76
      }
      return { first, second }
    })
  }
  return cachedViews
}

const limit = (value: number) => Math.max(0, Math.min(1, value))
const switchView = (phase: number) => limit(0.5 - 1.8 * Math.cos(phase * 2 * Math.PI))

type Props = {
  id: string
  fault: boolean
  tilt: number
  lens: boolean
  target: boolean
  description: string
}

export function FullPage({id, fault, tilt, lens, target, description}: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [views, setViews] = useState<Views>()
  useEffect(() => { void loadViews().then(setViews) }, [])
  useEffect(() => {
    if (!views) return
    const ctx = ref.current!.getContext('2d')!
    const pixels = ctx.createImageData(pageWidth, pageHeight)
    pixels.data.fill(255)
    const phase = tilt / 100
    const base = switchView(phase)
    for (let y = -8; y < height + 8; y++) {
      const rail = y < -2 || y >= height + 2
      if (!rail && (y < 0 || y >= height)) continue
      const v = y / height - 0.5
      for (let x = 0; x < width; x++) {
        const u = x / width - 0.5
        let mix = lens ? base : 0.5
        let ripple = 1
        let pale = 0
        if (fault && lens) {
          switch (id) {
            case 'a4-wide-bands': mix = switchView(phase + u * 2.6); break
            case 'a4-diagonal': mix = switchView(phase + u * 1.65 + v * 1.42); break
            case 'a4-curved': mix = switchView(phase + u * 1.8 + v * v * 4.6); break
            case 'a4-moire':
              ripple = 1 - 0.28 * (0.5 + 0.5 * Math.cos(2 * Math.PI * (18*u + 9*v + 7*v*v + phase)))
              break
            case 'a4-local-patch': {
              const radius = ((u+0.02)/0.25)**2 + ((v+0.23)/0.14)**2
              mix += (0.5-base) * limit((1.1-radius)*3)
              break
            }
          }
        }
        if (fault && id === 'a4-print-lines' && (y+64)%32 < 2) pale = 0.5
        const dest = ((y+20)*pageWidth + x+20)*4
        const src = (y*width+x)*4
        for (let channel = 0; channel < 3; channel++) {
          const a = rail ? 29 : target ? 55 : views.first[src+channel]
          const b = rail ? 225 : target ? 214 : views.second[src+channel]
          const ink = (a + (b-a)*mix)*ripple
          pixels.data[dest+channel] = ink + (255-ink)*pale
        }
      }
    }
    ctx.putImageData(pixels,0,0)
  }, [views,id,fault,tilt,lens,target])
  return <div className="full-page-stage"><canvas ref={ref} width={pageWidth} height={pageHeight}
    role="img" aria-label={description} className="a4-sample"/></div>
}
