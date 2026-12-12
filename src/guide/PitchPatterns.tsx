import { useEffect, useRef, useState } from 'react'
import { bands } from '../model'
import reference from './pitch-reference.png?inline'

export const patternPage = 'calibration-patterns'

type Pattern = {
  title: string
  values: number[]
  optical: number
  candidates: number[]
  appearance: string
  decision: string
}

// A numbered strip is a candidate pitch. Its difference from the simulated
// lens pitch controls how many light/dark cycles appear across the strip.
function PatternChart({pattern, tilt}: {pattern: Pattern; tilt: number}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.fillStyle = '#efede7'
    ctx.fillRect(0, 0, 400, 250)
    ctx.fillStyle = '#8b8982'
    ctx.fillRect(51, 10, 1, 230)
    ctx.fillRect(388, 10, 1, 230)
    ctx.font = '12px "Segoe UI", sans-serif'
    ctx.textAlign = 'right'
    const width = 328
    pattern.values.forEach((lpi,i) => {
      const y = 15 + i * 20.4
      const candidate = pattern.candidates.includes(lpi)
      ctx.fillStyle = candidate ? '#513381' : '#242328'
      ctx.fillText(lpi.toFixed(2), 46, y + 12)
      if (candidate) {
        ctx.fillStyle = '#75519f'
        ctx.fillRect(4, y, 3, 16)
      }
      for (let x = 0; x < width; x++) {
        const phase = tilt / 100 + (x / width - 0.5) * 146 / 25.4 * (lpi - pattern.optical)
        const light = Math.max(0, Math.min(1, 0.5 - 1.25 * Math.cos(phase * 2 * Math.PI)))
        const value = Math.round(44 + 185 * light)
        ctx.fillStyle = `rgb(${value},${value},${value})`
        ctx.fillRect(55 + x, y, 1, 16)
      }
    })
  }, [pattern, tilt])
  return <canvas className="pitch-chart" ref={ref} width={800} height={500} role="img" aria-label={pattern.appearance}/>
}

export function PitchPatterns({centre}:{centre:number}) {
  const [tilt,setTilt] = useState(19)
  const coarse = bands(centre,false)
  const fine = bands(coarse[7],true)
  const tied = (coarse[5]+coarse[6])/2
  const cases: Pattern[] = [
    {
      title: 'Waves in every row', values: coarse, optical: coarse[10]+0.24, candidates: [],
      appearance: 'Every row has moving patches. Here the patches grow wider toward the highest label, but even that row breaks into light and dark sections.',
      decision: `Repeat the coarse sweep. Check the rulers and ridge alignment first. If the trend repeats, centre the next coarse sweep at ${coarse[10].toFixed(2)} LPI to look beyond this edge.`
    },
    {
      title: 'Two quiet neighbours', values: coarse, optical: tied, candidates: [coarse[5],coarse[6]],
      appearance: `The ${coarse[5].toFixed(2)} and ${coarse[6].toFixed(2)} rows have the broadest, quietest patches. During the transition, one end still leads the other.`,
      decision: `Refine between them. Centre a 0.01 LPI sweep at ${tied.toFixed(2)}. The midpoint is a test setting, not a measured pitch.`
    },
    {
      title: 'One clean coarse row', values: coarse, optical: coarse[7], candidates: [coarse[7]],
      appearance: `Follow ${coarse[7].toFixed(2)}. The left end, centre and right end change shade together. Rows above and below show a travelling light or dark patch.`,
      decision: `Run the fine sweep around ${coarse[7].toFixed(2)} LPI. The coarse result locates the useful range.`
    },
    {
      title: 'Repeatable fine match', values: fine, optical: fine[7], candidates: [fine[7]],
      appearance: `Fine rows are much closer in appearance. Around the grey transition, ${fine[7].toFixed(2)} changes uniformly across its full length on both the forward and return tilt.`,
      decision: `Save this label as the working LPI if your physical strip repeats that result. Confirm with a full-width proof at the intended distance. If two fine rows still tie, proof both.`
    }
  ]
  return <article className="card lesson-content pattern-atlas">
    <header><h2>Pitch-test patterns</h2><p>Each numbered strip is a different LPI. Lay the smooth side of the lens on the paper, align a ridge with the straight guide, then tilt the pair at the intended viewing distance.</p></header>
    <section className="pattern-reference">
      <figure><img src={reference} alt="Reference pitch test from 39.5 to 40.5 LPI. The outer strips have repeated light and dark patches. Near 40.0 and 40.1 the tone is much more even."/><figcaption>Your 39.5–40.5 LPI reference</figcaption></figure>
      <div><h3>Where to look in this photo</h3><p>Start at <strong>39.5</strong>. Several dark blocks fit across the strip. Follow the rows down: the blocks get wider until <strong>40.0 and 40.1</strong> look nearly even. Farther down, the blocks return.</p>
      <p>On paper, watch those two middle rows as you tilt through grey. A travelling bright patch means one part switches early. The better row changes shade together from end to end. A still photo suggests the range; it takes movement to choose between these neighbours.</p></div>
    </section>
    <h3>Compare the numbered strips</h3>
    <p className="pattern-intro">These horizontal-row examples use a coarse sweep centred on {centre.toFixed(2)} LPI. Purple marks identify the rows discussed below. For a sheet printed in columns, read each strip from top to bottom.</p>
    <label className="guide-slider"><span>Tilt all four charts</span><input aria-label="Tilt all four charts" type="range" min="0" max="100" value={tilt} onChange={e=>setTilt(e.target.valueAsNumber)}/><output>{tilt}%</output></label>
    <div className="pattern-cases">{cases.map(pattern=><section key={pattern.title}><h3>{pattern.title}</h3><PatternChart pattern={pattern} tilt={tilt}/>
      <p>{pattern.appearance}</p><p><strong>Next step</strong> {pattern.decision}</p></section>)}</div>
    <div className="pattern-summary"><h3>When is calibration done?</h3><p>The scale checks pass, the same fine row switches evenly on repeated tilts, and the full-width proof changes cleanly at both edges and the centre. Save the label from that physical test with its paper, print settings and viewing distance.</p></div>
    <a className="guide-shortcut" href="#guide/read-calibration-sheet">See these bands on the whole A4 calibration sheet</a>
  </article>
}
