import { useEffect, useMemo, useRef, useState } from 'react'
import { Aperture, Download, FileImage, FileText, Focus, Images, Pause, Play, Printer, RotateCcw, ScanLine, Upload } from 'lucide-react'
import { initial, pitch, fmt, saveFile, type PrintFrame, type Profile } from './model'
import { depthField, depthView, saffron, type DepthSettings } from './depth'
import { viewAngle, type Texture } from './layerScene'
import { archive, encodeViews, paint, texture } from './layerOutput'
import { artworkPdf, geometry, alignmentGuides, interlaceBands, type ArtSettings } from './pdf'
import { interlacedPng } from './interlacePng'
import { Modal, NumberField, Segments } from './ui'
import { LensViewer, PrintPreview } from './PrintPreview'
import { depthSamples, type DepthSample } from './depthSamples'
import './depth.css'

type Input={name:string;url:string;image:Texture}
type Pair={photo:Input;map:Input}
type Preview='paper'|'orbit'|'photo'|'map'
type Output='png'|'pdf'|'zip'|'proof'
const fullPage:ArtSettings={mode:'full',width:210,height:297,stripAt:50,guides:'off',gridX:1,gridY:1,paperCell:1}

async function read(url:string,name:string):Promise<Input>{
  return {url,name,image:await texture(url)}
}
function thumbnail(source:Texture):Texture{
  const scale=Math.min(1,660/Math.max(source.width,source.height))
  if(scale===1)return source
  const src=document.createElement('canvas'),out=document.createElement('canvas')
  src.width=source.width;src.height=source.height
  paint(src,source)
  out.width=Math.max(2,Math.round(source.width*scale))
  out.height=Math.max(2,Math.round(source.height*scale))
  const ctx=out.getContext('2d')!
  ctx.drawImage(src,0,0,out.width,out.height)
  return ctx.getImageData(0,0,out.width,out.height)
}
function proofImage(frames:PrintFrame[],profile:Profile,layout:ArtSettings){
  const g=geometry(layout,profile,frames.length)
  const cutW=Math.min(144,g.cols),cutH=Math.min(108,g.rows)
  const crop={...g,cutW,cutH,left:Math.floor((g.cols-cutW)/2),top:Math.floor((g.rows-cutH)/2)}
  const canvas=document.createElement('canvas')
  canvas.width=cutW;canvas.height=cutH
  const ctx=canvas.getContext('2d')!
  for(const {result,height,end} of interlaceBands(frames,profile,crop,alignmentGuides(g,profile,'off'))){
    const rgba=ctx.createImageData(cutW,height)
    for(let i=0;i<cutW*height;i++){
      rgba.data[4*i]=result[3*i]
      rgba.data[4*i+1]=result[3*i+1]
      rgba.data[4*i+2]=result[3*i+2]
      rgba.data[4*i+3]=255
    }
    ctx.putImageData(rgba,0,end-height)
  }
  return canvas.toDataURL()
}

export function DepthMap({active,profile,message}:{active:boolean;profile:Profile;message:(s:string)=>void}){
  const [pair,setPair]=useState<Pair>()
  const [config,configure]=useState(saffron)
  const [print,setPrint]=useState<Profile>({...initial,ppi:600})
  const [layout,setLayout]=useState(fullPage)
  const [mode,setMode]=useState<Preview>('paper')
  const [expanded,setExpanded]=useState(false)
  const [pos,position]=useState(.5),[playing,play]=useState(false)
  const [task,setTask]=useState(''),[proof,setProof]=useState('')
  const canvas=useRef<HTMLCanvasElement>(null)
  const started=useRef(false)
  const inputURLs=useRef(new Set<string>())
  const busy=!!task
  const {count,sweep,focus,invert,strength}=config
  const angle=(pos-.5)*sweep
  const g=geometry(layout,print,count)
  const valid=!!pair&&g.plan.valid&&!busy
  const small=useMemo(()=>{
    if(!pair)return
    const photo=thumbnail(pair.photo.image)
    const field=depthField(pair.map.image,photo.width,photo.height)
    return {photo,field}
  },[pair])
  const mismatch=pair&&Math.abs(pair.photo.image.width/pair.photo.image.height/(pair.map.image.width/pair.map.image.height)-1)>.01
  const sample=depthSamples.find(item=>item.photo===pair?.photo.url && item.map===pair?.map.url)
  const partial=!sample&&depthSamples.find(item=>item.photo===pair?.photo.url || item.map===pair?.map.url)

  function patch(changes:Partial<DepthSettings>){configure(old=>({...old,...changes}))}
  function release(url:string){if(inputURLs.current.delete(url))URL.revokeObjectURL(url)}
  function show(next:Preview){play(false);setMode(next)}
  async function loadSample(item:DepthSample){
    setTask('Loading '+item.name+'…')
    play(false)
    try{
      const [photo,map]=await Promise.all([read(item.photo,item.name),read(item.map,item.name+' depth')])
      inputURLs.current.forEach(release)
      setPair({photo,map})
    }catch{message('Could not decode the sample images.')}
    finally{setTask('')}
  }
  async function replace(key:keyof Pair,file?:File){
    if(!file||!pair)return
    const url=URL.createObjectURL(file)
    inputURLs.current.add(url)
    setTask('Opening image…')
    show('paper')
    try{
      const next=await read(url,file.name)
      release(pair[key].url)
      setPair({...pair,[key]:next})
      position(.5)
    }catch{release(url);message('Could not open '+file.name+'. Choose a PNG, JPEG, WebP or AVIF image.')}
    finally{setTask('')}
  }
  useEffect(()=>{
    if(active&&!started.current){started.current=true;void loadSample(depthSamples[0])}
    if(!active)play(false)
  },[active])
  useEffect(()=>()=>inputURLs.current.forEach(release),[])
  useEffect(()=>{
    if(!playing||!active)return
    const start=performance.now()-Math.acos(1-2*pos)*1650/Math.PI
    const timer=setInterval(()=>position((1-Math.cos((performance.now()-start)*Math.PI/1650))/2),50)
    return ()=>clearInterval(timer)
  },[playing,active])
  useEffect(()=>{
    if(!active||!small||!canvas.current)return
    const {photo,field}=small
    const target=canvas.current
    if(target.width!==photo.width||target.height!==photo.height){
      target.width=photo.width;target.height=photo.height
    }
    if(mode==='map'){
      const data=new Uint8ClampedArray(field.length*4)
      for(let i=0;i<field.length;i++){
        data[i*4]=data[i*4+1]=data[i*4+2]=invert?255-field[i]:field[i]
        data[i*4+3]=255
      }
      paint(target,{width:photo.width,height:photo.height,data})
    }else paint(target,mode==='photo'?photo:depthView(photo,field,config,angle))
  },[active,small,mode,config,angle])

  const previewFrame=useMemo(()=>{
    // Generate each small view once per image pair and set of depth controls.
    const cache=new Map<number,PrintFrame>()
    return (i:number)=>{
      const cached=cache.get(i)
      if(cached)return cached
      const {photo,field}=small!
      const image=document.createElement('canvas')
      image.width=photo.width
      image.height=photo.height
      paint(image,depthView(photo,field,config,viewAngle(i,count,sweep)))
      const frame={image,x:0,y:0,zoom:1}
      cache.set(i,frame)
      return frame
    }
  },[small,config,count,sweep])
  const paperPreview={count,frameAt:previewFrame,profile:print,layout,
    onReverse:(reverseStripes:boolean)=>setLayout({...layout,reverseStripes})}

  async function generate(kind:Output){
    if(!pair||busy||(!valid&&kind!=='zip'))return
    const frames:(PrintFrame & {image:HTMLCanvasElement})[]=[]
    play(false)
    setTask('Preparing views…')
    try{
      const {image}=pair.photo
      const field=depthField(pair.map.image,image.width,image.height)
      const render=(i:number)=>depthView(image,field,config,viewAngle(i,count,sweep))
      if(kind==='zip'){
        const files=await encodeViews(count,render,fraction=>setTask('View '+Math.round(count*fraction)+' of '+count),'jpeg')
        const inputs:Record<string,Blob>={}
        for(const [key,input] of Object.entries(pair)){
          const blob=await (await fetch(input.url)).blob()
          const ext=blob.type.split('/')[1]?.replace('jpeg','jpg').replace(/[^a-z0-9]/gi,'')||'bin'
          inputs['inputs/'+key+'.'+ext]=blob
        }
        for(const [name,file] of Object.entries(files))inputs['views/'+name]=file
        inputs['settings.json']=new Blob([JSON.stringify({config,layout,print},null,2)])
        saveFile(await archive(inputs),'depth-map-'+count+'-views.zip')
        return
      }
      for(let i=0;i<count;i++){
        const surface=document.createElement('canvas')
        surface.width=image.width
        surface.height=image.height
        surface.getContext('2d',{willReadFrequently:true})
        paint(surface,render(i))
        frames.push({image:surface,x:0,y:0,zoom:1})
        setTask('View '+(i+1)+' of '+count)
        await new Promise(resolve=>setTimeout(resolve,0))
      }
      if(kind==='proof'){setProof(proofImage(frames,print,layout));return}
      const report=(n:number)=>setTask('Interlacing '+n+'%')
      const result=await (kind==='png'?interlacedPng:artworkPdf)(frames,print,layout,report)
      saveFile(result,'interlaced-'+pitch(print)+'lpi-'+print.ppi+'ppi-'+count+'-views.'+kind)
      message('Interlaced '+kind.toUpperCase()+' ready. Print at actual size with scaling disabled.')
    }catch(e){message((e as Error).message||'Could not finish the export. Try a smaller image or fewer views.')}
    finally{frames.forEach(f=>{f.image.width=f.image.height=1});setTask('')}
  }
  return <div className="layer-editor depth-workspace">
    <div className="title-row"><div><h1>Depth Map</h1><p>Turn one photograph and its grayscale depth map into an interlaced print.</p></div>
      <div className="layer-actions">
        <PrintPreview {...paperPreview} disabled={!small||busy} onOpenChange={open=>{play(false);setExpanded(open)}}/>
        <button className="btn" disabled={!pair||busy} onClick={()=>void generate('zip')}><Download size={15}/>Set ZIP</button>
        <button className="btn" disabled={!valid} onClick={()=>void generate('pdf')}><FileText size={16}/>A4 PDF</button>
        <button className="primary export" disabled={!valid} onClick={()=>void generate('png')}><FileImage size={17}/>Export interlaced PNG</button>
      </div>
    </div>
    <fieldset className="layer-grid" disabled={busy}>
      <div className="stack layer-list">
        <section className="card"><div className="card-head"><Images/><h2>Image pair</h2></div>
          <div className="card-body">
            <div className="depth-samples" role="group" aria-label="Sample portraits">
              {depthSamples.map(item=><button key={item.name} aria-pressed={sample===item}
                aria-label={'Load '+item.name} onClick={()=>void loadSample(item)}>
                <img src={item.photo} alt=""/>{item.name}
              </button>)}
            </div>
            {sample&&<div className="layer-links">
              <a href={sample.zip} download={sample.name.toLowerCase()+'.zip'}>Sample ZIP</a>
              <a href={sample.gif} download={sample.name.toLowerCase()+'.gif'}>Download GIF</a>
            </div>}
            {(['photo','map'] as const).map(key=><label key={key} className="depth-upload">
              {pair&&<img src={pair[key].url} alt=""/>}
              <span>{key==='photo'?'Source image':'Depth map'}<small>{pair?.[key].name}</small></span><Upload size={15}/>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/avif" disabled={!pair} aria-label={key==='photo'?'Source image':'Depth map'} onChange={e=>{void replace(key,e.target.files?.[0]);e.target.value=''}}/>
            </label>)}
            <p className="hint">Click either image to replace it. Match the crop in both files.</p>
            {mismatch&&<p role="alert" className="hint warning">Aspect ratios differ. The map will stretch to the source image.</p>}
            {partial&&<p className="hint warning">One input still uses {partial.name}. Choose the matching file before exporting.</p>}
          </div>
        </section>
        <section className="card"><div className="card-head"><Aperture/><h2>View generation</h2></div>
          <div className="card-body">
            <div className="pair">
              <NumberField label="Views" value={count} min={2} max={32} onChange={count=>patch({count})}/>
              <NumberField label="Sweep" unit="°" value={sweep} min={0} max={20} step={.1} onChange={sweep=>patch({sweep})}/>
            </div>
            <label className="field layer-slider"><span>Depth strength<b>{strength}%</b></span>
              <input type="range" min={0} max={200} aria-label="Depth strength" value={strength} onChange={e=>patch({strength:+e.target.value})}/></label>
            <label className="field layer-slider"><span>Print plane<b>{focus} / 255</b></span>
              <input aria-label="Print plane" type="range" min={0} max={255} value={focus} onChange={e=>patch({focus:+e.target.value})}/></label>
            <label className="depth-toggle"><input type="checkbox" checked={invert} onChange={e=>patch({invert:e.target.checked})}/>Invert depth</label>
            <p className="hint">{invert?'Dark':'Bright'} areas in the input map appear closer. The print plane stays still as you tilt.</p>
            <button className="btn" onClick={()=>{configure(saffron);show('paper');position(.5)}}><RotateCcw size={14}/>Reset depth controls</button>
          </div>
        </section>
      </div>
      <section className="card layer-stage"><div className="card-head"><h2>Preview</h2><span className="tag" role="status">{task||(mode==='paper'?'A4 · '+print.axis+' ridges':mode==='orbit'?angle.toFixed(2)+'°':mode==='map'?'Grayscale':'Original')}</span></div>
        <Segments<Preview> label="Depth preview" value={mode} onChange={show} items={[[ 'photo','Source' ],['map','Depth'],['orbit','Motion'],['paper','Paper tilt']]}/>
        {mode==='paper'?small&&active&&<LensViewer {...paperPreview} disabled={busy||expanded||!!proof}/>:<>
        <div className="layer-viewport grid-bg">
          <canvas ref={canvas} aria-label="Depth map preview" className={mode==='orbit'?'':'focus-picker'} onClick={e=>{
            if(!small||busy||mode==='orbit')return
            const rect=e.currentTarget.getBoundingClientRect()
            const x=Math.floor((e.clientX-rect.left)*small.photo.width/rect.width),y=Math.floor((e.clientY-rect.top)*small.photo.height/rect.height)
            patch({focus:small.field[y*small.photo.width+x]})
          }}/>
        </div>
        {mode==='orbit'?<>
          <div className="layer-player">
            <button className="btn" aria-label={playing?'Pause motion':'Play motion'} onClick={()=>play(!playing)}>{playing?<Pause/>:<Play/>}</button>
            <input aria-label="View position" type="range" min={0} max={1} step={.001} value={pos} onChange={e=>{play(false);position(+e.target.value)}}/>
            <button className="icon" aria-label="Center view" onClick={()=>{play(false);position(.5)}}><RotateCcw/></button>
          </div>
          <div className="view-steps">{Array.from({length:count},(_,i)=><button key={i} aria-label={'Depth view '+(i+1)} aria-pressed={Math.abs(pos-i/(count-1))<.0001} onClick={()=>{play(false);position(i/(count-1))}}>{i+1}</button>)}</div>
        </>:<p className="depth-advice hint"><Focus size={17}/> Click the image to set the print plane at that point.</p>}
        </>}
      </section>
      <section className="card layer-settings"><div className="card-head"><Printer/><h2>Interlaced output</h2></div>
        <div className="card-body">
          <div className="pair">
            <NumberField label="Lens pitch" min={9} max={201} step={.01} unit="LPI" value={pitch(print)} onChange={nominal=>setPrint({...print,nominal,measured:null})}/>
            <NumberField label="Resolution" min={150} max={1440} unit="PPI" value={print.ppi} onChange={ppi=>setPrint({...print,ppi,ppiY:undefined})}/>
          </div>
          <Segments label="Ridge direction" value={print.axis} onChange={axis=>setPrint({...print,axis})} items={[[ 'vertical','Vertical' ],['horizontal','Horizontal']]}/>
          <button className="btn" onClick={()=>setPrint({...profile,stripeMode:'native'})}>Use active pitch and resolution</button>
          <div className="mini-rule"/>
          <label className="field">Artwork size<select aria-label="Depth artwork size" value={layout.width===210?'full':'margin'} onChange={e=>setLayout({...layout,...(e.target.value==='full'?fullPage:{width:190,height:277})})}>
            <option value="full">A4 edge to edge</option><option value="margin">A4 with 10 mm margins</option>
          </select></label>
          <div className="depth-stats">
            <span>Artwork<b>{layout.width} × {layout.height} mm</b></span>
            <span>PNG raster<b>{g.cols} × {g.rows} px</b></span>
            <span>Resolution<b>{g.plan.ppiX} × {g.plan.ppiY} PPI</b></span>
            <span>Average stripe<b>{fmt(g.plan.pixels)} px</b></span>
          </div>
          {!g.plan.valid?<p role="alert" className="hint warning">Use at least {fmt(count*pitch(print))} PPI across the ridges or reduce the view count.</p>:
            <p className="hint">{print.axis==='vertical'?'Use vertical ridges for left-to-right depth.':'Horizontal ridges play the views as you tilt up and down.'} The print fills the selected area with a centered crop.</p>}
          <button className="btn" disabled={!valid} onClick={()=>void generate('proof')}><ScanLine size={16}/>Inspect stripes</button>
          <p className="hint">Print the PDF at 100%. The PNG contains only the artwork. Set ZIP includes both inputs, generated views and settings.</p>
        </div>
      </section>
    </fieldset>
    {proof&&<Modal title="Interlaced detail" close={()=>setProof('')}><img className="depth-proof" src={proof} alt="Center crop of the interlaced image"/><p className="hint">Center crop at the selected print pitch. This enlarged detail shows the stripe pattern.</p></Modal>}
  </div>
}
