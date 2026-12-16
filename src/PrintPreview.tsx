import { memo, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Eye, Pause, Play, Repeat2, RotateCcw } from 'lucide-react'
import { visibleView, type PrintFrame, type Profile } from './model'
import { alignmentGuides, artworkRect, geometry, type ArtSettings, type SheetTest } from './pdf'
import { Modal, Segments } from './ui'
import './printPreview.css'

export interface PreviewProps {
  count:number
  frameAt:(index:number)=>PrintFrame | Promise<PrintFrame>
  profile:Profile
  layout:ArtSettings
  sheet?:SheetTest[]
  onReverse?:(reverse:boolean)=>void
  disabled?:boolean
  onOpenChange?:(open:boolean)=>void
}

export const PlacedTest=memo(function PlacedTest({test,layout,index=0}:{test:SheetTest;layout:ArtSettings;index?:number}) {
  const g=geometry({...layout,paperCell:test.cell},test.profile,test.frames.length)
  const guides=alignmentGuides(g,test.profile,test.guides)
  const frame=test.frames[index],r=artworkRect(frame,g,guides)
  return <div className="placed-test" style={{left:g.pageX/210*100+'%',top:g.pageY/297*100+'%',width:g.w/210*100+'%',height:g.h/297*100+'%'}}>
    <img alt={'Test in cell '+test.cell} src={frame.url} style={{left:r.x/g.cols*100+'%',top:r.y/g.rows*100+'%',width:r.width/g.cols*100+'%',height:r.height/g.rows*100+'%'}}/>
    {guides.rails.map((rail,i)=><span key={i} className={'rail-preview '+test.profile.axis} style={{left:rail.x/g.w*100+'%',top:rail.y/g.h*100+'%',width:rail.w/g.w*100+'%',height:rail.h/g.h*100+'%'}}/>)}
  </div>
})

function orderLabel(count:number,reversed=false) {
  return (visibleView(0,count,reversed)+1)+' → '+(visibleView(1,count,reversed)+1)
}

export function PrintPreview(props:PreviewProps) {
  const [open,setOpen]=useState(false)
  const {count,layout,onReverse}=props
  function toggle(next:boolean){setOpen(next);props.onOpenChange?.(next)}
  return <>
    <button className="btn lens-trigger" disabled={props.disabled||count<2} onClick={()=>toggle(true)}>
      <Eye size={16}/>{onReverse?'3D print preview':'Try 3D demo'}
      {onReverse&&count>=2&&<span>{orderLabel(count,layout.reverseStripes)}</span>}
    </button>
    {open&&<Modal title="3D print preview" close={()=>toggle(false)}>
      <LensViewer {...props} close={()=>toggle(false)}/>
    </Modal>}
  </>
}

export function LensViewer({count,frameAt,profile,layout,sheet,onReverse,close,disabled}:PreviewProps & {close?:()=>void}) {
  const [position,setPosition]=useState(.18)
  const [playing,setPlaying]=useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [demoReverse,setDemoReverse]=useState(false)
  const [scopeMode,setScopeMode]=useState<'cell'|'sheet'>('cell')
  const [failed,setFailed]=useState(false)
  const canvas=useRef<HTMLCanvasElement>(null)
  const stage=useRef<HTMLDivElement>(null)
  const [size,setSize]=useState({width:320,height:400})
  const vertical=profile.axis==='vertical'
  const reversed=onReverse?!!layout.reverseStripes:demoReverse
  const index=visibleView(position,count,reversed)
  const g=useMemo(()=>geometry(layout,profile,count),[layout,profile,count])
  const guides=useMemo(()=>alignmentGuides(g,profile,layout.guides),[g,profile,layout.guides])
  const scope=!onReverse?'Camellia demo':g.grid?'Cell '+layout.paperCell:layout.mode==='strip'?'Proof strip':'Artwork'
  const [start,end]=vertical?['Left edge closer','Right edge closer']:['Top edge closer','Bottom edge closer']
  const travel=vertical?'left to right':'top to bottom'
  const wholeSheet=g.grid&&sheet&&scopeMode==='sheet'
  const full=layout.mode==='full'||wholeSheet
  const paperWidth=full?210:g.printW,paperHeight=full?297:g.printH
  const aspect=paperWidth/paperHeight
  const width=Math.min(size.width*.84,size.height*.8*aspect)

  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect
      setSize({width,height})
    })
    observer.observe(stage.current!)
    return ()=>observer.disconnect()
  },[])

  useEffect(()=>{
    if(!playing||disabled)return
    let id:number
    const duration=Math.max(2800,count*105)
    const startTime=performance.now()-Math.acos(1-2*position)*duration/Math.PI
    function tick(now:number){
      setPosition((1-Math.cos((now-startTime)*Math.PI/duration))/2)
      id=requestAnimationFrame(tick)
    }
    id=requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(id)
  },[playing,count,disabled])

  // Use the print crop and the discrete exported views, including alignment
  // edits. Only redraw when crossing into a different stripe.
  useEffect(()=>{
    let cancelled=false
    setFailed(false)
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
    if(!canvas.current||disabled)return
    const area=e.currentTarget.getBoundingClientRect()
    // Measure the flat print so perspective and padding don't move the endpoints.
    const paper=canvas.current.parentElement!
    const fraction=vertical
      ? 0.5+(e.clientX-area.left-area.width/2)/paper.offsetWidth
      : 0.5+(e.clientY-area.top-area.height/2)/paper.offsetHeight
    setPlaying(false)
    setPosition(Math.max(0,Math.min(1,fraction)))
  }
  // The display tilt illustrates one viewing zone. The lens's actual
  // viewing angle is independent of the camera sweep used to render views.
  const tilt=(.5-position)*64
  return <div className={close?'lens-preview':'lens-preview lens-inline'}>
      <div className="lens-stage" ref={stage} data-axis={profile.axis}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);move(e)}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(e)}}>
        <div className="lens-shadow" style={{transform:'translateX('+(vertical?tilt*.35:0)+'%) scaleX('+(1-Math.abs(tilt)/160)+')'}}/>
        <div className="lens-paper" style={{width,height:width/aspect,
          transform:vertical?'rotateY('+tilt+'deg)':'rotateX('+(-tilt)+'deg)'}}>
          {wholeSheet&&sheet.map(test=>test.cell===layout.paperCell?null:
            <PlacedTest key={test.cell} test={test} layout={layout}
              index={visibleView(test.profile.axis===profile.axis?position:.5,test.frames.length,test.reverseStripes)}/>)}
          <canvas ref={canvas} aria-label={'Simulated print, view '+(index+1)} style={{
            ...(wholeSheet?{left:g.pageX/210*100+'%',top:g.pageY/297*100+'%'}:{}),
            width:g.printW/paperWidth*100+'%',height:g.printH/paperHeight*100+'%'}}/>
          {full&&!guides.inside&&guides.rails.map((r,i)=><span key={i} className="lens-rail" style={{
            left:(g.pageX+r.x)/paperWidth*100+'%',top:(g.pageY+r.y)/paperHeight*100+'%',
            width:r.w/paperWidth*100+'%',height:r.h/paperHeight*100+'%'}}/>)}
          <div className="lens-gloss" style={{backgroundPosition:vertical?position*100+'% 50%':'50% '+position*100+'%'}}/>
        </div>
        {failed&&<p role="alert">Could not load the preview.</p>}
        {!close&&<span className="lens-readout">{(g.grid||!onReverse)&&scope+' · '}View {index+1} / {count}</span>}
      </div>
      <div className="lens-controls">
        {close&&<div className="lens-meta"><strong>{scope}</strong><span>View {index+1} of {count}</span></div>}
        {g.grid&&sheet&&<Segments label="Paper tilt area" value={scopeMode} onChange={setScopeMode}
          items={[['cell',scope],['sheet','Full sheet']]}/>}
        {close&&<p>Drag {vertical?'left or right':'up or down'} to tilt the paper. Each step shows one printed view.</p>}
        <div className="lens-player">
          <button className="btn" aria-label={playing?'Pause preview':'Play preview'} disabled={failed||disabled}
            onClick={()=>setPlaying(!playing)}>{playing?<Pause size={16}/>:<Play size={16}/>}</button>
          <div>
            <input type="range" aria-label="Paper tilt" min={0} max={1} step="any" value={position} disabled={disabled}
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
          <button className="icon" aria-label="Face paper forward" title="Face paper forward" disabled={disabled} onClick={()=>{setPlaying(false);setPosition(.5)}}><RotateCcw size={16}/></button>
        </div>
        {close&&<div className="mini-rule"/>}
        {close&&<div className="lens-meta"><strong>Moving {travel}</strong>
          <b>{orderLabel(count,reversed)}</b></div>}
        <label className="lens-reverse"><Repeat2 size={17}/>Reverse print direction
          {!close&&<span>{orderLabel(count,reversed)}</span>}
          <input type="checkbox" checked={reversed} disabled={disabled} onChange={e=>(onReverse??setDemoReverse)(e.target.checked)}/>
        </label>
        {close?<><p>{!onReverse?'Demo only. Load your views to set the export direction.':
          'Applies to '+(g.grid?'cell '+layout.paperCell+' only':'this export')+'. Source views stay in their original order.'}</p>
        <p className="lens-advice">{vertical?'For natural depth, nearby objects should move left against the background as you move right.':'Horizontal ridges change views vertically. Use vertical ridges for left-to-right depth.'} Check alignment and ghosting on a printed proof.</p>
        <button className="primary" onClick={close}>Done</button></>:
        <p>Drag the paper {vertical?'left or right':'up or down'} to tilt it. {!onReverse?'Add two or more views to preview your images.':g.grid?'Reversing affects only cell '+layout.paperCell+'.':'Reversing the views also changes the exported print.'}</p>}
      </div>
    </div>
}
