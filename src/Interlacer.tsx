import { useRef, useState, useEffect, type Dispatch, type SetStateAction } from 'react'
import { Images, ImagePlus, ChevronUp, ChevronDown, Trash2, Scan, Layers3, Crop, Plus } from 'lucide-react'
import { imageRect, makeId, pitch, saveFile, type Frame, type Profile } from './model'
import { alignmentGuides, geometry, gridIndexPdf, type ArtSettings, type Output, type GuideMode } from './pdf'
import { testSets } from './testSets'
import { NumberField } from './ui'

export function Interlacer({frames,setFrames,p,settings,change,error}:{frames:Frame[];setFrames:Dispatch<SetStateAction<Frame[]>>;p:Profile;settings:ArtSettings;change:(s:ArtSettings)=>void;error:(s:string)=>void}) {
  const [current,select]=useState(0), [opacity,blend]=useState(0),[drag,setDrag]=useState(false),[loading,setLoading]=useState(false)
  const input=useRef<HTMLInputElement>(null),canvas=useRef<HTMLCanvasElement>(null)
  const [setId,chooseSet]=useState(Object.keys(testSets)[0])
  const opening=useRef(false)
  const index=Math.min(current,Math.max(0,frames.length-1))
  const f=frames[index],g=geometry(settings,p)
  const guides = alignmentGuides(g,p,settings.guides)
  const edges = p.axis==='vertical' ? 'top and bottom' : 'left and right'
  const proofHelp = {
    grid: 'Print one numbered part of the artwork at full scale. Refeed the sheet to use another cell.',
    strip: 'Prints an 18 mm slice at final scale. Move the strip through a feature such as the eyes to check alignment across the print.',
    full: 'Prints the artwork at the dimensions below. A margin gives the printer and mounting guides room at the edges.'
  }
  const patch=(v:Partial<ArtSettings>)=>change({...settings,...v})
  const cells=Array.from({length:settings.gridX*settings.gridY},(_,i)=>i+1)
  function resizeGrid(gridX:number,gridY:number) {
    const count=gridX*gridY
    patch({gridX,gridY,sourceCell:Math.min(settings.sourceCell,count),paperCell:settings.paperCell===null?null:Math.min(settings.paperCell,count)})
  }
  async function downloadIndex() {
    try {
      saveFile(await gridIndexPdf(settings,p),`lenticular-index-${settings.gridX}x${settings.gridY}-${settings.width}x${settings.height}mm-A4.pdf`)
    } catch(e) { error((e as Error).message) }
  }
  const update=(v:Partial<Frame>)=>setFrames(list=>list.map(t=>t.id===f.id?{...t,...v}:t))
  useEffect(()=>{
    if(!canvas.current||!f)return
    const c=canvas.current;c.width=600;c.height=Math.min(2600,Math.max(1,Math.round(c.width*settings.height/settings.width)))
    const ctx=c.getContext('2d')!
    function draw(frame:Frame){const r=imageRect(frame,c.width,c.height);ctx.drawImage(frame.image,r.x,r.y,r.width,r.height)}
    ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);draw(f)
    if(index>0 && opacity>0){ctx.globalAlpha=opacity/100;draw(frames[index-1]);ctx.globalAlpha=1}
  },[frames,f,index,settings.width,settings.height,opacity])
  async function loadViews(files:FileList|null,library=false) {
    if(opening.current || (!library&&!files?.length))return
    opening.current=true
    setLoading(true)
    const sources=library?testSets[setId].images:Array.from(files!).map(file=>({name:file.name,url:URL.createObjectURL(file)}))
    try {
      const batch:Frame[]=[]
      for(const {name,url} of sources){
        const image=new Image()
        image.src=url
        try{await image.decode()}catch{throw Error('Could not open '+name+'. Use a browser-readable image such as JPEG or PNG.')}
        batch.push({id:makeId(),name,url,image,zoom:1,x:0,y:0})
      }
      if(library){
        frames.filter(frame=>frame.url.startsWith('blob:')).forEach(frame=>URL.revokeObjectURL(frame.url))
        setFrames(batch);select(0);blend(0)
      } else {
        setFrames(old=>[...old,...batch])
      }
    }catch(e){if(!library)sources.forEach(f=>URL.revokeObjectURL(f.url));error((e as Error).message)}
    finally{opening.current=false;setLoading(false);if(input.current)input.current.value=''}
  }
  function move(delta:number) {
    const next=[...frames];[next[index],next[index+delta]]=[next[index+delta],next[index]]
    setFrames(next);select(index+delta)
  }
  const density=p.ppi/pitch(p)/Math.max(2,frames.length)
  return <div className="work-grid"><aside className="stack">
    <section className="card"><div className="card-head"><Images/><h2>Source views</h2><span className="count">{frames.length}</span></div>
    <div className="card-body"><input type="file" ref={input} accept="image/*" multiple hidden onChange={e=>void loadViews(e.target.files)}/>
    <div className="set-picker"><label className="field">Black-and-white test sets<select aria-label="Black-and-white test sets" value={setId} onChange={e=>chooseSet(e.target.value)}>{Object.entries(testSets).map(([key,set])=><option value={key} key={key}>{set.title} · {set.images.length} views</option>)}</select></label>
      <button className="btn" disabled={loading} onClick={()=>void loadViews(null,true)}>{frames.length?'Replace views with set':'Load set'}</button></div>
    <button className={'drop '+(drag?'drag':'')} disabled={loading} onClick={()=>input.current?.click()} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);void loadViews(e.dataTransfer.files)}}><ImagePlus size={24}/><strong>{loading?'Opening images…':'Add images'}</strong><small>Choose files or drop them here</small></button>
    <p className="hint">Arrange views in the order they should appear as you tilt. For a look-around, add consecutive camera angles from one side of the subject to the other.</p>
    {frames.length>0&&<><div className="frames">{frames.map((frame,i)=><button key={frame.id} className={i===index?'active':''} onClick={()=>select(i)}><img src={frame.url} alt=""/><span>{frame.name}</span><small>{i+1}</small></button>)}</div><div className="frame-tools"><button disabled={index===0} onClick={()=>move(-1)} aria-label="Move view earlier"><ChevronUp/></button><button disabled={index===frames.length-1} onClick={()=>move(1)} aria-label="Move view later"><ChevronDown/></button><button aria-label="Remove selected view" onClick={()=>{setFrames(frames.filter(t=>t.id!==f.id));URL.revokeObjectURL(f.url)}}><Trash2/></button></div></>}
    </div></section>
    <section className="card"><div className="card-head"><Crop/><h2>Print layout</h2></div><div className="card-body">
    <label className="field">Output<select aria-label="Output" value={settings.mode} onChange={e=>patch({mode:e.target.value as Output})}><option value="grid">Indexed A4 grid proof</option><option value="strip">Full-scale proof strip</option><option value="full">Finished artwork</option></select><small>{proofHelp[settings.mode]}</small></label>
    <label className="field">Artwork size<select aria-label="Artwork size" value={settings.width===210&&settings.height===297?'a4':settings.width===190&&settings.height===277?'margin':'custom'} onChange={e=>patch(e.target.value==='a4'?{width:210,height:297}:e.target.value==='margin'?{width:190,height:277}:{width:100,height:150})}><option value="margin">A4 with 10 mm margins</option><option value="a4">A4 edge to edge</option><option value="custom">Custom dimensions</option></select></label>
    <div className="pair"><NumberField label="Width" value={settings.width} min={20} max={210} unit="mm" onChange={width=>patch({width})}/><NumberField label="Height" value={settings.height} min={20} max={297} unit="mm" onChange={height=>patch({height})}/></div>
    {settings.mode==='strip'&&<label className="field">Strip position <input type="range" value={settings.stripAt} onChange={e=>patch({stripAt:+e.target.value})}/></label>}
    {settings.mode==='grid'&&<>
      <div className="pair"><NumberField label="Columns (X)" value={settings.gridX} min={1} max={12} onChange={n=>resizeGrid(n,settings.gridY)}/><NumberField label="Rows (Y)" value={settings.gridY} min={1} max={12} onChange={n=>resizeGrid(settings.gridX,n)}/></div>
      <div className="pair"><label className="field">Image cell<select aria-label="Image cell" value={settings.sourceCell} onChange={e=>patch({sourceCell:+e.target.value})}>{cells.map(n=><option key={n}>{n}</option>)}</select></label>
      <label className="field">Paper cell<select aria-label="Paper cell" value={settings.paperCell??'same'} onChange={e=>patch({paperCell:e.target.value==='same'?null:+e.target.value})}><option value="same">Match image cell</option>{cells.map(n=><option key={n}>{n}</option>)}</select></label></div>
      <button className="btn" onClick={()=>void downloadIndex()}>Export numbered index PDF</button>
      <p className="hint">Print the index once at 100%. Keep the same artwork size and grid. Refeed with the same face and leading edge, then export your proof to an unused paper cell.</p>
    </>}
    <label className="field">Lens alignment guides<select aria-label="Lens alignment guides" value={settings.guides} onChange={e=>patch({guides:e.target.value as GuideMode})}>
      <option value="auto">Automatic placement</option><option value="inside">Inside artwork</option><option value="off">Off</option>
    </select><small>{settings.guides==='off'?'Exports a clean print without mounting marks.':guides.inside?
      `Guides sit inside the ${edges} edges. Choose Off for a clean print at this size.`:
      `Guides print in the ${edges} margins. Choose Inside artwork if your lens only covers the picture.`}</small></label>
    <p className="hint">Printed area {g.printW.toFixed(1)} × {g.printH.toFixed(1)} mm on A4.</p>
    </div></section></aside>
    <div className="stack"><section className="card"><div className="card-head"><Layers3/><h2>View alignment</h2><span className="tag">{frames.length} views</span></div>
    <div className="art-stage grid-bg">{f?<div className="art-image" style={{aspectRatio:settings.width+'/'+settings.height}}><canvas ref={canvas}/>{settings.mode==='strip'&&<span className="crop-band" style={{left:g.left/g.cols*100+'%',top:g.top/g.rows*100+'%',width:g.cutW/g.cols*100+'%',height:g.cutH/g.rows*100+'%'}}/>}
    {settings.mode==='grid'&&<div className="image-grid" role="group" aria-label="Choose image cell" style={{gridTemplateColumns:`repeat(${settings.gridX},1fr)`,gridTemplateRows:`repeat(${settings.gridY},1fr)`}}>{cells.map(n=><button key={n} aria-label={'Image cell '+n} aria-pressed={settings.sourceCell===n} onClick={()=>patch({sourceCell:n})}><span>{n}</span></button>)}</div>}
    {guides.rails.map((rail,i)=><span key={i} aria-hidden="true" className={'rail-preview '+p.axis} style={{
      left:(g.left/g.cols+rail.x/g.w)*100+'%',top:(g.top/g.rows+rail.y/g.h)*100+'%',
      width:rail.w/g.w*100+'%',height:rail.h/g.h*100+'%'
    }}/>)}</div>:<div className="empty-art"><div className="empty-icon"><Scan/></div><h3>Add your first two views</h3><p>Use aligned portraits or a sequence of camera angles.</p><button className="btn" onClick={()=>input.current?.click()}><Plus size={15}/>Choose images</button></div>}</div>
    <div className="preview-foot"><span>{f?'View '+(index+1)+' of '+frames.length:'No source images'}</span>{frames.length>1&&<input aria-label="Scrub views" type="range" min="0" max={frames.length-1} value={index} onChange={e=>select(+e.target.value)}/>}</div></section>
    {guides.rails.length>0&&<section className="card"><div className="card-head"><Scan/><h2>Mounting alignment</h2></div>
      <ol className="mount-steps"><li>Place the smooth side of the lens against the print. Cover both striped guides at the {edges} and line up the ridges with the fine stripes.</li>
      <li>Tilt gently. Compare the same point along both guides. Rotate the lens a little at a time until both points switch together.</li>
      <li>Slide the sheet across the ridges until the desired view is centred. Check the portrait across its full span before fixing the sheet in place.</li></ol><a className="guide-shortcut" href="#guide/mounting-skew">Compare mounting examples</a>
    </section>}
    {f&&<section className="card"><div className="card-head"><Scan/><h2>Align selected view</h2></div><div className="card-body range-grid">{([['Zoom','zoom',1,4,0.01],['Horizontal position','x',-1,1,0.01],['Vertical position','y',-1,1,0.01]] as const).map(([title,key,min,max,step])=><label className="field" key={key}>{title}<input type="range" min={min} max={max} step={step} value={f[key]} onChange={e=>update({[key]:+e.target.value})}/></label>)}<label className="field">Previous view overlay<input type="range" disabled={index===0} value={index===0?0:opacity} onChange={e=>blend(+e.target.value)}/><small>On view 2 or later, blend in the preceding view while positioning the subject. The overlay is for alignment only.</small></label></div></section>}
    <div className="note"><Layers3/><div><strong>{density.toFixed(2)} pixels per view</strong><p>{density<1?'This sequence exceeds the raster resolution. Reduce views or increase output PPI.':`Render at ${p.ppi} PPI and print at 100%. Each added view makes its stripes narrower. Check the job patch under a loupe before printing the full image.`}</p></div></div>
    </div></div>
}

