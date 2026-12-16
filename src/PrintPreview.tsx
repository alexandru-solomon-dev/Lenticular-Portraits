import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Eye, Pause, Play, Repeat2 } from 'lucide-react'
import { visibleView, type PrintFrame, type Profile } from './model'
import { alignmentGuides, artworkRect, geometry, type ArtSettings } from './pdf'
import { Modal } from './ui'
import './printPreview.css'

interface PreviewProps {
  count:number
  frameAt:(index:number)=>PrintFrame | Promise<PrintFrame>
  profile:Profile
  layout:ArtSettings
  onReverse?:(reverse:boolean)=>void
  disabled?:boolean
  onOpen?:()=>void
}

function orderLabel(count:number,reversed=false) {
  return (visibleView(0,count,reversed)+1)+' → '+(visibleView(1,count,reversed)+1)
}

export function PrintPreview(props:PreviewProps) {
  const [open,setOpen]=useState(false)
  const {count,layout,onReverse}=props
  return <>
    <button className="btn lens-trigger" disabled={props.disabled||count<2} onClick={()=>{props.onOpen?.();setOpen(true)}}>
      <Eye size={16}/>{onReverse?'3D print preview':'Try 3D demo'}
      {onReverse&&count>=2&&<span>{orderLabel(count,layout.reverseStripes)}</span>}
    </button>
    {open&&<LensViewer {...props} close={()=>setOpen(false)}/>}
  </>
}

function LensViewer({count,frameAt,profile,layout,onReverse,close}:PreviewProps & {close:()=>void}) {
  const [position,setPosition]=useState(.5)
  const [playing,setPlaying]=useState(false)
  const [demoReverse,setDemoReverse]=useState(false)
  const [failed,setFailed]=useState(false)
  const canvas=useRef<HTMLCanvasElement>(null)
  const vertical=profile.axis==='vertical'
  const reversed=onReverse?!!layout.reverseStripes:demoReverse
  const index=visibleView(position,count,reversed)
  const g=useMemo(()=>geometry(layout,profile,count),[layout,profile,count])
  const guides=useMemo(()=>alignmentGuides(g,profile,layout.guides),[g,profile,layout.guides])
  const scope=!onReverse?'Camellia demo':g.grid?'Cell '+layout.paperCell:layout.mode==='strip'?'Proof strip':'Artwork'
  const [start,end]=vertical?['Left','Right']:['Above','Below']
  const travel=vertical?'left to right':'top to bottom'

  useEffect(()=>{
    if(!playing)return
    let id:number
    const duration=Math.max(2100,count*100)
    const startTime=performance.now()-position*duration
    function tick(now:number){
      const phase=((now-startTime)/duration)%2
      setPosition(1-Math.abs(1-phase))
      id=requestAnimationFrame(tick)
    }
    id=requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(id)
  },[playing,count])

  // Use the print crop and the discrete exported views, including alignment
  // edits. Only redraw when crossing into a different stripe.
  useEffect(()=>{
    let cancelled=false
    async function draw(){
      const frame=await frameAt(index)
      const target=canvas.current
      if(cancelled||!target)return
      const scale=1100/Math.max(g.printW,g.printH)
      target.width=Math.max(1,Math.round(g.printW*scale))
      target.height=Math.max(1,Math.round(g.printH*scale))
      const ctx=target.getContext('2d')!
      ctx.scale(target.width/g.cutW,target.height/g.cutH)
      ctx.fillStyle='white'
      ctx.fillRect(0,0,g.cutW,g.cutH)
      const r=artworkRect(frame,g,guides)
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(frame.image,r.x-g.left,r.y-g.top,r.width,r.height)
      if(guides.inside){
        ctx.fillStyle='#48474c'
        for(const rail of guides.rails)ctx.fillRect(rail.x/g.printW*g.cutW,rail.y/g.printH*g.cutH,
          rail.w/g.printW*g.cutW,rail.h/g.printH*g.cutH)
      }
    }
    draw().catch(()=>{if(!cancelled){setFailed(true);setPlaying(false)}})
    return ()=>{cancelled=true}
  },[frameAt,index,g,guides])

  function move(e:PointerEvent<HTMLDivElement>){
    if(!canvas.current)return
    const area=e.currentTarget.getBoundingClientRect()
    // Measure the flat print so perspective and padding don't move the endpoints.
    const fraction=vertical
      ? 0.5+(e.clientX-area.left-area.width/2)/canvas.current.offsetWidth
      : 0.5+(e.clientY-area.top-area.height/2)/canvas.current.offsetHeight
    setPlaying(false)
    setPosition(Math.max(0,Math.min(1,fraction)))
  }
  const tilt=(.5-position)*24
  return <Modal title="3D print preview" close={close}>
    <div className="lens-preview">
      <div className="lens-stage grid-bg" data-axis={profile.axis}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);move(e)}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(e)}}>
        {failed?<p role="alert">Could not load the preview.</p>:
          <canvas ref={canvas} aria-label={'Simulated print, view '+(index+1)}
            style={{transform:vertical?'rotateY('+tilt+'deg)':'rotateX('+(-tilt)+'deg)'}}/>}
      </div>
      <div className="lens-controls">
        <div className="lens-meta"><strong>{scope}</strong><span>View {index+1} of {count}</span></div>
        <p>Drag {vertical?'left or right':'up or down'} across the print to move your viewpoint.</p>
        <div className="lens-player">
          <button className="btn" aria-label={playing?'Pause preview':'Play preview'} disabled={failed}
            onClick={()=>setPlaying(!playing)}>{playing?<Pause size={16}/>:<Play size={16}/>}</button>
          <div>
            <input type="range" aria-label="Viewer position" min={0} max={1} step="any" value={position}
              aria-valuetext={'View '+(index+1)+' of '+count}
              onChange={e=>{setPlaying(false);setPosition(+e.target.value)}}
              onKeyDown={e=>{
                const steps:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:vertical?1:-1,ArrowDown:vertical?-1:1}
                const delta=steps[e.key]
                if(!delta)return
                e.preventDefault()
                setPlaying(false)
                const step=Math.min(count-1,Math.floor(position*count))
                setPosition(Math.max(0,Math.min(1,(step+delta)/(count-1))))
              }}/>
            <div className="lens-ticks"><span>{start}</span><span>{end}</span></div>
          </div>
        </div>
        <div className="mini-rule"/>
        <div className="lens-meta"><strong>Moving {travel}</strong>
          <b>{orderLabel(count,reversed)}</b></div>
        <label className="lens-reverse"><Repeat2 size={17}/>Reverse print direction
          <input type="checkbox" checked={reversed} onChange={e=>(onReverse??setDemoReverse)(e.target.checked)}/>
        </label>
        <p>{!onReverse?'Demo only. Load your views to set the export direction.':
          'Applies to '+(g.grid?'cell '+layout.paperCell+' only':'this export')+'. Source views stay in their original order.'}</p>
        <p className="lens-advice">{vertical?'For natural depth, nearby objects should move left against the background as you move right.':'Horizontal ridges change views vertically. Use vertical ridges for left-to-right depth.'} Check alignment and ghosting on a printed proof.</p>
        <button className="primary" onClick={close}>Done</button>
      </div>
    </div>
  </Modal>
}
