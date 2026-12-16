import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, Camera, ChevronRight, Download, Eye, EyeOff, FlipHorizontal, ImagePlus, Layers3, Pause, Play, RotateCcw, SlidersHorizontal, Trash2 } from 'lucide-react'
import { makeId, saveFile, type Frame, type Profile } from './model'
import type { ArtSettings } from './pdf'
import { LensViewer, PrintPreview } from './PrintPreview'
import { Modal, NumberField, Segments } from './ui'
import { camellia, defaultSweep, layer, renderView, viewAngle, type Layer } from './layerScene'
import { animation, archive, cachedPreview, jobFrames, paint, renderSet, texture } from './layerOutput'
import './layers.css'

const assets=import.meta.glob<string>('./garden/*.{webp,png}',{eager:true,query:'?inline',import:'default'})
async function sample(){
  const sources=await Promise.all(Object.entries(assets).map(async ([path,url])=>{
    const name=path.split('/').pop()!.split('.')[0]
    return [name,{url,image:await texture(url,name==='face')}]
  }))
  return camellia(Object.fromEntries(sources))
}

function Slider({label,value,min,max,suffix='',change}:{label:string;value:number;min:number;max:number;suffix?:string;change:(n:number)=>void}){
  return <label className="field layer-slider"><span>{label}<b>{value}{suffix}</b></span>
    <input type="range" aria-label={label} min={min} max={max} step={suffix==='%' ? 0.5 : 1} value={value} onChange={e=>change(+e.target.value)}/>
  </label>
}

interface Props {
  active:boolean
  blocked:boolean
  hasJob:boolean
  profile:Profile
  settings:ArtSettings
  send:(frames:Frame[],reverseStripes:boolean)=>void
  error:(message:string)=>void
}

export function LayerEditor({active,blocked,hasJob,profile,settings,send,error}:Props){
  const [layers,setLayers]=useState<Layer[]>([])
  const [id,select]=useState('woman')
  const [sweep,setSweep]=useState(defaultSweep),[count,setCount]=useState(10)
  const [position,setPosition]=useState(.5),[playing,play]=useState(false)
  const [mode,setMode]=useState<'paper'|'orbit'>('paper')
  const [expanded,setExpanded]=useState(false)
  const [reverseStripes,setReverse]=useState(false)
  const [task,setTask]=useState(''),[dialog,ask]=useState<''|'sample'|'clear'|'send'>('')
  const canvas=useRef<HTMLCanvasElement>(null),images=useRef<HTMLInputElement>(null),depthFile=useRef<HTMLInputElement>(null)
  const initialized=useRef(false)
  const index=layers.findIndex(l=>l.id===id),item=layers[index]
  const busy=!!task||blocked
  const visible=layers.some(l=>l.visible)
  const ready=visible&&!busy
  const angle=(position-.5)*sweep
  const previewFrame=useMemo(()=>cachedPreview(i=>
    renderView(layers,viewAngle(i,count,sweep),480)
  ),[layers,sweep,count])
  const layout=useMemo<ArtSettings>(()=>({...settings,mode:'full',reverseStripes}),[settings,reverseStripes])
  const paperPreview={count,frameAt:previewFrame,profile,layout,onReverse:setReverse}

  async function loadSample(){
    play(false)
    setTask('Loading portrait…')
    try{
      setLayers(await sample())
      select('woman')
      setSweep(defaultSweep)
      setCount(10)
      setPosition(.5)
    }catch{error('Could not open the Camellia layers. Try loading the sample again.')}
    finally{setTask('')}
  }
  useEffect(()=>{
    if(active&&!initialized.current){initialized.current=true;void loadSample()}
    if(!active){play(false);setExpanded(false)}
  },[active])
  useEffect(()=>{
    if(!playing||!active)return
    const start=performance.now()-Math.acos(1-2*position)*1650/Math.PI
    const timer=setInterval(()=>setPosition((1-Math.cos((performance.now()-start)*Math.PI/1650))/2),50)
    return ()=>clearInterval(timer)
  },[playing,active])
  useEffect(()=>{
    if(!active||!canvas.current)return
    const output=canvas.current
    const w=playing?320:480
    if(output.width!==w){output.width=w;output.height=w*1.5}
    paint(output,renderView(layers,angle,w))
  },[angle,layers,playing,active,mode])

  function update(patch:Partial<Layer>,key=id){
    setLayers(old=>old.map(l=>l.id===key?{...l,...patch}:l))
  }
  function move(delta:number){
    const next=[...layers]
    next.splice(index,1)
    next.splice(index+delta,0,item)
    setLayers(next)
  }
  function remove(){
    const next=layers.filter(l=>l.id!==id)
    setLayers(next)
    select(next[Math.max(0,index-1)]?.id??'')
  }
  async function upload(input:HTMLInputElement,map=false){
    const files=Array.from(input.files??[])
    input.value=''
    if(!files.length)return
    setTask('Opening images…')
    play(false)
    try{
      const added:Layer[]=[]
      for(const file of files){
        const url=URL.createObjectURL(file)
        try{
          const thumbnail=document.createElement('canvas')
          const pixels=await texture(url,map,thumbnail)
          if(map){update({map:pixels,relief:100});return}
          const part=layer(makeId(),file.name,thumbnail.toDataURL(),pixels)
          if(!layers.length&&!added.length)part.size=Math.ceil(108*Math.max(1,1.5*pixels.width/pixels.height))
          added.push(part)
        }finally{URL.revokeObjectURL(url)}
      }
      setLayers([...layers,...added])
      select(added[added.length-1].id)
    }catch{error('Could not load the image. Choose a PNG, JPEG or WebP file.')}
    finally{setTask('')}
  }
  async function output(kind:'gif'|'zip'|'send'){
    if(!ready)return
    play(false)
    const progress=(fraction:number)=>setTask('Rendering '+Math.round(100*fraction)+'%')
    progress(0)
    try{
      await new Promise(resolve=>setTimeout(resolve,30))
      if(kind==='gif')saveFile(await animation(layers,sweep,progress),'layered-portrait.gif')
      else{
        const files=await renderSet(layers,sweep,count,progress)
        if(kind==='zip')saveFile(await archive(files),'layered-portrait-'+count+'-views.zip')
        else send(await jobFrames(files),reverseStripes)
      }
    }catch{error('Could not render the scene. Try fewer views or smaller source images.')}
    finally{setTask('')}
  }
  function confirm(){
    ask('')
    if(dialog==='sample')void loadSample()
    if(dialog==='clear'){setLayers([]);select('');setPosition(.5);play(false)}
    if(dialog==='send')void output('send')
  }
  return <div className="layer-editor">
    <div className="title-row"><div><h1>3D Layer Editor</h1><p>Arrange your layers and preview the camera sweep before interlacing.</p></div>
      <div className="layer-actions">
        {active&&<PrintPreview {...paperPreview} disabled={!ready} onOpenChange={open=>{play(false);setExpanded(open)}}/>}
        <button className="btn" disabled={!ready} onClick={()=>void output('gif')}><Download size={15}/>GIF</button>
        <button className="btn" disabled={!ready} onClick={()=>void output('zip')}><Download size={15}/>Views ZIP</button>
        <button className="primary export" disabled={!ready} onClick={()=>hasJob?ask('send'):void output('send')}>Send to Interlacer<ArrowRight size={16}/></button>
      </div>
    </div>
    <fieldset className="layer-grid" disabled={busy}>
      <div className="stack layer-list">
        <section className="card">
          <div className="card-head"><Layers3/><h2>Layers</h2><span className="count">{layers.length}</span></div>
          <div className="card-body">
            <div className="layer-rows">{layers.slice().reverse().map(l=><div key={l.id} className={id===l.id?'selected':''}>
              <button onClick={()=>select(l.id)} aria-pressed={id===l.id}><img src={l.url} alt=""/><span>{l.name}<small>{l.depth===0?'Print plane':(l.depth>0?'Near +':'Far ')+l.depth}</small></span></button>
              <button className="icon" aria-label={(l.visible?'Hide ':'Show ')+l.name} onClick={()=>update({visible:!l.visible},l.id)}>{l.visible?<Eye/>:<EyeOff/>}</button>
            </div>)}</div>
            <input ref={images} hidden multiple type="file" accept="image/*" onChange={e=>void upload(e.target)}/>
            <button className="btn" onClick={()=>images.current?.click()}><ImagePlus size={16}/>Add images</button>
            <p className="hint">Top layers cover those below. Use transparent cutouts over a full background.</p>
            <div className="layer-links"><button onClick={()=>layers.length?ask('sample'):void loadSample()}><RotateCcw size={14}/>Load Camellia</button>
              <button disabled={!layers.length} onClick={()=>ask('clear')}>Clear all</button></div>
          </div>
        </section>
        <section className="card"><div className="card-head"><Camera/><h2>Camera</h2></div>
          <div className="card-body">
            <div className="pair">
              <NumberField label="Views" min={2} max={32} value={count} onChange={setCount}/>
              <NumberField label="Sweep" unit="°" min={0} max={20} step={.1} value={sweep} onChange={v=>setSweep(Math.round(v*10)/10)}/>
            </div>
            <p className="hint">{(sweep/(count-1)).toFixed(2)}° between views · 960 × 1440 px</p>
          </div>
        </section>
      </div>
      <section className="card layer-stage">
        <div className="card-head"><h2>Preview</h2><span className="tag" role="status">{task||(mode==='paper'?'A4 · '+profile.axis+' ridges':angle.toFixed(2)+'°')}</span></div>
        <Segments label="Layer preview" value={mode} onChange={next=>{play(false);setMode(next)}} items={[['orbit','Orbit'],['paper','Paper tilt']]}/>
        {!visible?<div className="layer-viewport grid-bg layer-empty"><p>{task||'Show a layer or add an image to start.'}</p></div>:
        mode==='paper'?active&&<LensViewer {...paperPreview} disabled={busy||expanded}/>:<>
        <div className="layer-viewport grid-bg">
          <canvas ref={canvas} width="480" height="720" aria-label="Layered camera view"/>
        </div>
        <div className="layer-player">
          <button className="btn" disabled={!ready} aria-label={playing?'Pause orbit':'Play orbit'} onClick={()=>play(!playing)}>{playing?<Pause/>:<Play/>}</button>
          <input aria-label="Camera position" type="range" min={0} max={1} step={.001} value={position} onChange={e=>{play(false);setPosition(+e.target.value)}}/>
          <button className="icon" aria-label="Center camera" onClick={()=>{play(false);setPosition(.5)}}><RotateCcw/></button>
        </div>
        <div className="view-steps">{Array.from({length:count},(_,i)=><button key={i} title={viewAngle(i,count,sweep).toFixed(2)+'°'} aria-label={'Preview view '+(i+1)} aria-pressed={Math.abs(position-i/(count-1))<.0001} onClick={()=>{play(false);setPosition(i/(count-1))}}>{i+1}</button>)}</div>
        </>}
      </section>
      <section className="card layer-settings"><div className="card-head"><SlidersHorizontal/><h2>Layer settings</h2></div>
        {item?<div className="card-body">
          <div className="layer-tools"><strong>{item.name}</strong>
            <button className="icon" aria-label="Bring forward" title="Bring forward" disabled={index===layers.length-1} onClick={()=>move(1)}><ArrowUp/></button>
            <button className="icon" aria-label="Send backward" title="Send backward" disabled={index===0} onClick={()=>move(-1)}><ArrowDown/></button>
            <button className="icon" aria-label="Mirror layer" title="Mirror layer" aria-pressed={item.mirror} onClick={()=>update({mirror:!item.mirror})}><FlipHorizontal/></button>
            <button className="icon" aria-label="Remove layer" title="Remove layer" onClick={remove}><Trash2/></button>
          </div>
          <Slider label="Depth" value={item.depth} min={-100} max={100} change={depth=>update({depth})}/>
          <div className="depth-scale"><span>Far</span><button onClick={()=>update({depth:0})}>Print plane</button><span>Near</span></div>
          <p className="hint">Move the slider toward Near to bring this layer in front of the print. Play the orbit to see the effect.</p>
          <div className="mini-rule"/>
          <Slider label="Width" value={item.size} min={5} max={Math.max(350,item.size)} suffix="%" change={size=>update({size})}/>
          <Slider label="Horizontal offset" value={item.x} min={-100} max={100} suffix="%" change={x=>update({x})}/>
          <Slider label="Vertical offset" value={item.y} min={-100} max={100} suffix="%" change={y=>update({y})}/>
          <div className="mini-rule"/>
          <input hidden ref={depthFile} type="file" accept="image/*" onChange={e=>void upload(e.target,true)}/>
          {item.map&&<Slider label="Depth map strength" value={item.relief} min={0} max={150} suffix="%" change={relief=>update({relief})}/>}
          <div className="layer-actions"><button className="btn" onClick={()=>depthFile.current?.click()}>{item.map?'Replace':'Add'} depth map</button>{item.map&&<button className="icon" aria-label="Remove depth map" onClick={()=>update({map:undefined})}><Trash2/></button>}</div>
          <details><summary>How depth maps work<ChevronRight size={14}/></summary><p className="hint">Use a grayscale image aligned with this layer. White comes forward, black recedes and mid-gray stays at the layer depth. Use smooth gradients for curved surfaces.</p></details>
        </div>:<p className="hint card-body">Select a layer to edit its position and depth.</p>}
      </section>
    </fieldset>
    {dialog&&<Modal title={dialog==='send'?'Replace artwork views?':dialog==='clear'?'Clear all layers?':'Load Camellia?'} close={()=>ask('')}>
      <p className="modal-copy">{dialog==='send'?'This replaces the current standalone artwork. Your grid tests are preserved.':'This replaces the layers in this editor. Download any views you want to keep first.'}</p>
      <div className="modal-actions"><button className="btn" onClick={()=>ask('')}>Cancel</button><button className="primary" onClick={confirm}>{dialog==='send'?'Replace views':dialog==='clear'?'Clear layers':'Load sample'}</button></div>
    </Modal>}
  </div>
}
