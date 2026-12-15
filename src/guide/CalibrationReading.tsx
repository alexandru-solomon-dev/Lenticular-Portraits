import { useEffect, useMemo, useRef, useState } from 'react'
import { calibration, paintSheet, pitchPanel, type Patch } from '../calibration'
import { bands, type Profile } from '../model'

export const readingPage = 'read-calibration-sheet'
export type ReadingSetup = {profile:Profile; centre:number; fine:boolean; views:number}

export function CalibrationReading({profile,centre,fine,views}:ReadingSetup) {
  const [scenario,setScenario]=useState('match')
  const [tilt,setTilt]=useState(25)
  const [lens,setLens]=useState(true)
  const page=useRef<HTMLCanvasElement>(null)
  const closeup=useRef<HTMLCanvasElement>(null)
  const values=bands(centre,fine)
  const spacing=fine?0.01:0.1
  const optical=scenario==='edge'?values[10]+spacing*0.35:
    scenario==='tie'?(values[6]+values[7])/2:values[7]
  const candidates=scenario==='edge'?[values[10]]:scenario==='tie'?[values[6],values[7]]:[values[7]]
  const vertical=profile.axis==='vertical'
  const {base,patches}=useMemo(()=>{
    const marks=calibration(profile,centre,fine,views)
    const base=document.createElement('canvas')
    paintSheet(base,marks)
    const patches=marks.filter((m):m is Patch & {bandLpi:number}=>m.kind==='patch'&&m.bandLpi!==undefined)
    return {base,patches}
  },[profile,centre,fine,views])
  const labels=candidates.map(v=>v.toFixed(2)).join(' and ')
  useEffect(()=>{
    const c=page.current?.getContext('2d')
    const z=closeup.current?.getContext('2d')
    if(!c||!z)return
    const scale=base.width/210
    c.drawImage(base,0,0)
    c.save()
    c.scale(scale,scale)
    if(lens) for(const band of patches) {
      const length=vertical?band.w:band.h
      const pixels=Math.round(length*scale)
      for(let i=0;i<pixels;i++){
        // Phase error accumulates with distance across the ridges, in inches.
        const inches=((i+0.5)/pixels-0.5)*length/25.4
        const phase=tilt/100+(band.bandLpi-optical)*inches
        const light=Math.min(1,Math.max(0,0.5-1.65*Math.cos(phase*Math.PI*2)))
        const tone=Math.round(35+light*195)
        c.fillStyle=`rgb(${tone},${tone},${tone})`
        if(vertical)c.fillRect(band.x+i/scale,band.y,1/scale+0.02,band.h)
        else c.fillRect(band.x,band.y+i/scale,band.w,1/scale+0.02)
      }
      if(candidates.includes(band.bandLpi)) {
        c.strokeStyle='#7544c5'
        c.lineWidth=0.45
        c.strokeRect(band.x-0.7,band.y-0.7,band.w+1.4,band.h+1.4)
      }
    }
    c.restore()
    const {x,y,w,h}=pitchPanel
    z.drawImage(page.current!,x*scale,y*scale,w*scale,h*scale,0,0,z.canvas.width,z.canvas.height)
  },[base,patches,vertical,lens,tilt,optical,labels])
  return <article className="card lesson-content sheet-reading">
    <header><h2>Read your calibration sheet</h2>
    <p>Use the 11 numbered bands in <strong>02 · Optical pitch</strong> to choose the LPI. Each band tests a different pitch, so the rest of the page can show stripes while the best band switches evenly.</p></header>
    <p className="pattern-crosslink"><a className="guide-shortcut" href="#guide/calibration-patterns">Compare photographed and simulated pitch-test strips</a></p>
    <div className="reading-controls"><label className="field">Practice example<select value={scenario} onChange={e=>setScenario(e.target.value)}>
      <option value="match">One band matches</option><option value="tie">Two neighbours look equally good</option><option value="edge">The best band is at the end</option>
    </select></label><label className="field">Pitch panel<select value={lens?'on':'off'} onChange={e=>setLens(e.target.value==='on')}>
      <option value="on">Through the lens</option><option value="off">Bare paper</option>
    </select></label></div>
    <div className="reading-spread"><figure><figcaption>Whole A4 sheet</figcaption><canvas ref={page} width={base.width} height={base.height} role="img" aria-label={'Entire calibration sheet with 11 labelled pitch bands, using '+profile.axis+' ridges.'}/></figure>
    <div><figure><figcaption>Section 02 enlarged · {fine?'fine':'coarse'} sweep</figcaption><canvas ref={closeup} width={pitchPanel.w*base.width/210} height={pitchPanel.h*base.height/297} role="img" aria-label={lens?'Simulated pitch panel. Highlighted example candidate LPI: '+labels:'Uncovered pitch panel with fine black and white stripes.'}/></figure>
    <label className="guide-slider"><span>Simulated tilt</span><input aria-label="Simulated tilt" type="range" min={0} max={100} value={tilt} disabled={!lens} onChange={e=>setTilt(+e.target.value)}/><output>{tilt}%</output></label>
    <p className="reading-result">{!lens?'On bare paper all eleven bands contain stripes. Lay the smooth side of the sheet over this panel and align a ridge with a solid guide.':
      scenario==='match'?<>Follow the outlined <strong>{labels} LPI</strong> band as you slide slowly. Its ends and centre lighten together. On neighbouring bands a light or dark patch travels along the band.</>:
      scenario==='edge'?<>The <strong>{labels} LPI</strong> end band has the least travel. The match may be beyond this sweep. Centre another sweep here using the same spacing.</>:
      <>Compare <strong>{labels} LPI</strong> as they pass through grey. Both look nearly uniform. A single still angle gives too little information to choose between them.</>}</p>
    </div></div>
    <p className="guide-caption">Practice values and purple outlines are illustrative. Read the label from your physical test sheet to set your profile.</p>
    <div className="reading-steps">
      <section><h3>1. Check the bare print</h3><p>Measure both 100 mm rulers (01) and both 50.8 mm cross spacings (03). If they miss, correct scaling and reprint. Under a loupe, the Job stripes (04) should stay separate in the direction your job uses. This checks detail at your chosen view count.</p></section>
      <section><h3>2. Tilt through the transition</h3><p>Hold the lens flat, ridges toward you, and keep it registered to the print. At the intended viewing distance, tilt the pair {vertical?'left and right':'up and down'}. Compare {vertical?'left end, centre and right end of each row':'top, centre and bottom of each column'}. Watch through grey in both directions. Several bands can look dark at the same instant.</p></section>
      <section><h3>3. Refine the candidate</h3><p>Choose the band with the least change in tone along its length during the switch. After a coarse test, run a 0.01 LPI sweep around it. If two coarse bands tie, centre the fine sweep halfway between their labels. If all bands wave strongly, check rotation, scale and viewing distance first.</p></section>
      <section><h3>4. Confirm the working LPI</h3><p>Repeat the tilt. If the same fine band switches most evenly, record its label. If two fine bands remain indistinguishable, compare full-span proof strips at those two settings. Use the pitch that gives the cleanest switch at both edges and the centre.</p></section>
    </div>
    <a className="guide-shortcut" href="#calibration">Return to calibration</a>
    <a className="lesson-source" href="https://triaxes.com/docs/Pitch-test-en/Description.html" target="_blank" rel="noreferrer">Triaxes · How to read a pitch test</a>
  </article>
}

