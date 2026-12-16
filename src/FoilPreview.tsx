import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Columns3, Crosshair, Rows3, Sun } from 'lucide-react'
import { defaultFoil, type Foil } from './foil'
import { alignFoil, drawFoil, prepareFoil, type Detail, type FoilSource } from './foilRender'
import type { Point } from './focus'
import { Segments } from './ui'
import { lpiLabel, type LensAxis } from './model'

// Keep the virtual observer consistent across editors and expanded previews.
type Anchor={source:object;point:Point}
const FoilContext=createContext({foil:defaultFoil,edit:(_patch:Partial<Foil>)=>{},
  anchor:undefined as Anchor|undefined,setAnchor:(_anchor?:Anchor)=>{}})
export const useFoil=()=>useContext(FoilContext)
export function FoilProvider({children}:{children:ReactNode}){
  const [foil,set]=useState(defaultFoil)
  const [anchor,setAnchor]=useState<Anchor>()
  return <FoilContext.Provider value={{foil,edit:patch=>set(old=>({...old,...patch})),anchor,setAnchor}}>
    {children}
  </FoilContext.Provider>
}

export function FoilControls({axis,lpi,reset,disabled,picking,pick,point,matched}:{
  axis:LensAxis;lpi:number;reset:()=>void;disabled?:boolean;picking:boolean;pick:()=>void;point?:Point;matched?:boolean
}){
  const {foil,edit,setAnchor}=useFoil()
  const vertical=axis==='vertical'
  function slider(key:'distance'|'spacing'|'cone'|'spread'|'light'|'intensity',label:string,min:number,max:number,unit:string){
    return <label className="foil-slider">
      <span>{label}<b>{foil[key]}{unit}</b></span>
      <input type="range" min={min} max={max} aria-label={label} value={foil[key]}
        aria-valuetext={foil[key]+unit} onChange={event=>edit({[key]:+event.target.value})}/>
    </label>
  }
  return <fieldset className="foil-controls" disabled={disabled}>
    <label className="lens-reverse">{vertical?<Columns3 size={16}/>:<Rows3 size={16}/>}Simulate foil
      <span>{lpiLabel(lpi)} LPI</span>
      <input type="checkbox" aria-label="Simulate foil" checked={foil.enabled}
        onChange={event=>{edit({enabled:event.target.checked});reset()}}/>
    </label>
    {foil.enabled&&<>
      <Segments label="Eye preview" value={foil.eye} onChange={eye=>edit({eye})}
        items={[[ 'left','Left eye' ],['both','Both eyes'],['right','Right eye']]}/>
      {slider('distance','Viewing distance',20,300,' cm')}
      <div className="foil-focus">
        <button type="button" className="btn" aria-pressed={picking} onClick={pick}>
          <Crosshair size={15}/>{picking?'Cancel selection':point?'Move focus point':'Set focus point'}
        </button>
        {point&&<button type="button" className="btn" onClick={()=>setAnchor()}>Clear</button>}
      </div>
      {picking?<p>Choose an eye, nose or another distinct feature on the middle view.</p>:
       point?<p role="status">{matched===false?'No reliable match across all views. Try a more distinct detail.':
       matched?'Views aligned for this preview only. Clear to compare with the print.':'Matching views…'}</p>:null}
      <details>
        <summary><Sun size={15}/>Lighting</summary>
        {slider('light','Light direction',-85,85,'°')}
        {slider('intensity','Light intensity',0,100,'%')}
        <p>Move the light {vertical?'left or right':'up or down'} across the ridges. At 0° it shines from the viewer’s direction.</p>
      </details>
      <details>
        <summary>Eye spacing &amp; lens settings</summary>
        {slider('spacing','Eye spacing',0,80,' mm')}
        {slider('cone','Foil viewing angle',15,75,'°')}
        {slider('spread','View transition width',0,100,'%')}
        <p>Use your foil’s full viewing angle. Wider transitions mix more of the next view near stripe boundaries.</p>
        <button className="btn" type="button" onClick={()=>edit({...defaultFoil,enabled:true})}>Reset optics</button>
      </details>
      <p>{vertical?'The combined view overlays both eyes to reveal ghosting.':'Horizontal ridges show the same view to both eyes at equal height.'} This is an estimate. Check a printed proof.</p>
    </>}
  </fieldset>
}

export function FoilCanvas({layout,profile,count,frameAt,sheet,position,detail,point,choose,onMatch}:FoilSource & {
  position:number;detail?:Detail;point?:Point;choose?:(point:Point)=>void;onMatch:(ok?:boolean)=>void
}){
  const {foil}=useFoil()
  const ref=useRef<HTMLCanvasElement>(null)
  const [data,setData]=useState<Awaited<ReturnType<typeof prepareFoil>>>()
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    const {signal}=controller
    setData(undefined)
    setFailed(false)
    prepareFoil({layout,profile,count,frameAt,sheet},signal)
      .then(result=>{if(!signal.aborted)setData(result)})
      .catch(()=>{if(!signal.aborted)setFailed(true)})
    return ()=>controller.abort()
  },[layout,profile,count,frameAt,sheet])
  const cell=layout.paperCell
  const part=data?.rasters.find(p=>p.cell===cell)
  const aligned=useMemo(()=>data&&point?alignFoil(data,cell,point):undefined,[data,cell,point])
  useEffect(()=>onMatch(point&&data?!!aligned:undefined),[aligned,point,data,onMatch])
  useEffect(()=>{
    const canvas=ref.current
    if(!canvas||!data||!part)return
    if(choose){
      canvas.width=part.w
      canvas.height=part.h
      const ctx=canvas.getContext('2d')!
      const pixels=ctx.createImageData(part.w,part.h)
      pixels.data.set(part.frames[Math.floor(part.frames.length/2)])
      ctx.putImageData(pixels,0,0)
    }else drawFoil(canvas,aligned??data,foil,position,profile.axis,cell,detail)
  },[data,part,position,foil,profile.axis,cell,detail,aligned,choose])
  return <>
    <canvas className={'foil-image'+(choose?' foil-picker':'')} ref={ref}
      onClick={event=>{
        if(!choose||!data)return
        const r=event.currentTarget.getBoundingClientRect()
        choose({x:(event.clientX-r.left)/r.width,y:(event.clientY-r.top)/r.height})
      }}
      aria-label={choose?'Choose focus point':detail?'Magnified lenticular ridges':'Lenticular foil simulation'}/>
    {data&&part&&point&&aligned&&!detail&&<span className="foil-marker" style={{
      left:(choose?point.x:(part.x+part.g.printW*point.x)/data.width)*100+'%',
      top:(choose?point.y:(part.y+part.g.printH*point.y)/data.height)*100+'%'
    }}/>}
    {!data&&<span className="foil-loading" role={failed?'alert':'status'}>{failed?'Unable to simulate foil':'Preparing views…'}</span>}
  </>
}
