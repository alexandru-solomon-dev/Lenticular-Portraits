import { useRef, useState, useEffect, useMemo, type Dispatch, type SetStateAction } from 'react'
import { Images, ImagePlus, ChevronUp, ChevronDown, Trash2, Scan, Layers3, Crop, Plus, Play, Download } from 'lucide-react'
import { makeId, printPlan, saveFile, type Frame, type Profile } from './model'
import { PrintSetup } from './PrintSetup'
import { alignmentGuides, artworkRect, geometry, gridIndexPdf, type ArtSettings, type Output, type GuideMode, type SheetTest } from './pdf'
import { renderSample, setGroups, testSets } from './testSets'
import { Modal, NumberField, Segments } from './ui'
import { LensViewer, PlacedTest, type PreviewProps } from './PrintPreview'

function SetPreview({id}:{id:string}) {
  const [open,setOpen]=useState(false)
  const {title,downloads,count}=testSets[id]
  if(!downloads)return null
  const name=id.slice(3)
  return <>
    <button className="btn" onClick={()=>setOpen(true)}><Play size={14}/>Preview GIF &amp; download</button>
    {open&&<Modal title={title} close={()=>setOpen(false)}>
      <img className="set-animation" src={downloads.gif} alt={title+' animated preview'}/>
      <div className="modal-actions set-downloads">
        <a className="btn" href={downloads.zip} download={name+'.zip'}><Download size={15}/>{count} views (ZIP)</a>
        <a className="btn" href={downloads.gif} download={name+'.gif'}><Download size={15}/>Download GIF</a>
      </div>
    </Modal>}
  </>
}

interface InterlacerProps {
  preview?:PreviewProps
  frames:Frame[]
  setStandaloneFrames:Dispatch<SetStateAction<Frame[]>>
  activeProfile:Profile
  updateProfile:(p:Profile)=>void
  compare?:()=>void
  settings:ArtSettings
  change:(s:ArtSettings)=>void
  sheet:SheetTest[]
  setSheet:Dispatch<SetStateAction<SheetTest[]>>
  loading:boolean
  setLoading:(value:boolean)=>void
  error:(s:string)=>void
}
export function Interlacer({preview,frames,setStandaloneFrames,activeProfile,updateProfile,compare,settings,change,sheet,setSheet,loading,setLoading,error}:InterlacerProps) {
  const [current,select]=useState(0), [opacity,blend]=useState(0),[drag,setDrag]=useState(false)
  const input=useRef<HTMLInputElement>(null),canvas=useRef<HTMLCanvasElement>(null)
  const [setId,chooseSet]=useState(Object.keys(testSets)[0])
  const opening=useRef(false)
  const grid=settings.mode==='grid'
  const [mode,setMode]=useState<'alignment'|'paper'>('paper')
  const showAlignment=grid||!preview||mode==='alignment'
  function selectView(i:number){select(i);if(!grid)setMode('alignment')}
  const selected=grid?sheet.find(t=>t.cell===settings.paperCell):undefined
  const p=selected?.profile??activeProfile
  const guideMode=selected?.guides??settings.guides
  const lastCell=sheet[sheet.length-1]?.cell??1
  const index=Math.min(current,Math.max(0,frames.length-1))
  const f=frames[index],g=useMemo(()=>geometry(settings,p,frames.length),[settings,p,frames.length])
  const guides = useMemo(()=>alignmentGuides(g,p,guideMode),[g,p,guideMode])
  const edges = p.axis==='vertical' ? 'top and bottom' : 'left and right'
  const proofHelp = {
    grid: 'Each numbered cell holds one complete test. Export the filled cells together on one A4 sheet.',
    strip: 'Prints an 18 mm slice at final scale. Move the strip through a feature such as the eyes to check alignment across the print.',
    full: 'Prints the artwork at the dimensions below. A margin gives the printer and mounting guides room at the edges.'
  }
  function writeCell(cell:number,edit:(test:SheetTest)=>SheetTest) {
    setSheet(old=>{
      const test=edit(old.find(t=>t.cell===cell)??{cell,frames:[],profile:activeProfile,guides:settings.guides})
      const others=old.filter(t=>t.cell!==cell)
      return test.frames.length ? [...others,test].sort((a,b)=>a.cell-b.cell) : others
    })
  }
  function editFrames(edit:(old:Frame[])=>Frame[],libraryId?:string,keepSet=false) {
    if(grid) writeCell(settings.paperCell,t=>({...t,frames:edit(t.frames),setId:keepSet?t.setId:libraryId}))
    else setStandaloneFrames(edit)
  }
  function patch(v:Partial<ArtSettings>) {
    const guides=v.guides
    if(guides && selected) {
      writeCell(selected.cell,t=>({...t,guides}))
      return
    }
    if(v.mode && v.mode!==settings.mode) {
      if(grid) {
        setStandaloneFrames(frames)
        v={...v,reverseStripes:selected?.reverseStripes}
      }
      else if(v.mode==='grid' && frames.length && !sheet.some(t=>t.cell===settings.paperCell)) {
        writeCell(settings.paperCell,t=>({...t,frames,reverseStripes:settings.reverseStripes}))
      }
    }
    if(v.paperCell!==undefined || v.mode) {select(0);blend(0)}
    change({...settings,...v})
  }
  const cells=Array.from({length:settings.gridX*settings.gridY},(_,i)=>i+1)
  function resizeGrid(gridX:number,gridY:number) {
    const count=gridX*gridY
    patch({gridX,gridY,paperCell:Math.min(settings.paperCell,count)})
  }
  async function downloadIndex() {
    try {
      saveFile(await gridIndexPdf(settings),`lenticular-index-${settings.gridX}x${settings.gridY}-${settings.width}x${settings.height}mm-A4.pdf`)
    } catch(e) { error((e as Error).message) }
  }
  function update(v:Partial<Frame>){
    if(!grid)setMode('alignment')
    editFrames(list=>list.map(t=>t.id===f.id?{...t,...v}:t),undefined,true)
  }
  useEffect(()=>{
    if(!canvas.current||!f)return
    const c=canvas.current,scale=Math.min(600/g.w,2600/g.h)
    c.width=Math.max(1,Math.round(g.w*scale));c.height=Math.max(1,Math.round(g.h*scale))
    const ctx=c.getContext('2d')!
    ctx.scale(c.width/g.cols,c.height/g.rows)
    function draw(frame:Frame){const r=artworkRect(frame,g,guides);ctx.drawImage(frame.image,r.x,r.y,r.width,r.height)}
    ctx.fillStyle='white';ctx.fillRect(0,0,g.cols,g.rows);draw(f)
    if(index>0 && opacity>0){ctx.globalAlpha=opacity/100;draw(frames[index-1]);ctx.globalAlpha=1}
  },[frames,f,index,g,guides,opacity,showAlignment])
  async function loadViews(files:FileList|null,library?:string) {
    if(opening.current || (!library&&!files?.length))return
    opening.current=true
    setLoading(true)
    const set=library?testSets[library]:undefined
    const sources=set?('images' in set?set.images:[]):Array.from(files!).map(file=>({name:file.name,url:URL.createObjectURL(file)}))
    try {
      const batch:Frame[]=set&&'sample' in set?await renderSample(set.sample):[]
      for(const {name,url} of sources){
        const image=new Image()
        image.src=url
        try{await image.decode()}catch{throw Error('Could not open '+name+'. Use a browser-readable image such as JPEG or PNG.')}
        batch.push({id:makeId(),name,url,image,zoom:1,x:0,y:0})
      }
      if(library){
        editFrames(()=>batch,library);select(0);blend(0);setMode('paper')
      } else {
        editFrames(old=>[...old,...batch])
        if(frames.length<2)setMode('paper')
      }
    }catch(e){if(!library)sources.forEach(f=>URL.revokeObjectURL(f.url));error((e as Error).message)}
    finally{opening.current=false;setLoading(false);if(input.current)input.current.value=''}
  }
  function move(delta:number) {
    const next=[...frames];[next[index],next[index+delta]]=[next[index+delta],next[index]]
    editFrames(()=>next,undefined,true);select(index+delta)
  }
  const invalid=sheet.filter(t=>!printPlan(t.profile,t.frames.length).valid)
  function editPrint(values:Partial<Profile>) {
    const next={...p,...values}
    if(p===activeProfile)updateProfile(next)
    if(selected)writeCell(selected.cell,t=>({...t,profile:next}))
  }
  return <><PrintSetup p={p} views={frames.length} edit={editPrint} compare={compare} cell={grid?settings.paperCell:undefined}
    reverseStripes={grid?selected?.reverseStripes:settings.reverseStripes}
    restore={selected&&p!==activeProfile?()=>writeCell(selected.cell,t=>({...t,profile:activeProfile})):undefined}/>
    <div className={grid?"work-grid grid-workspace":"work-grid"}><aside className="stack">
    <section className="card"><div className="card-head"><Images/><h2>{grid?'Source views · cell '+settings.paperCell:'Source views'}</h2><span className="count">{frames.length}</span></div>
    <div className="card-body"><input type="file" ref={input} accept="image/*" multiple hidden onChange={e=>void loadViews(e.target.files)}/>
    {!grid&&<div className="set-picker"><label className="field">Image sets<select aria-label="Image sets" value={setId} onChange={e=>chooseSet(e.target.value)}>{setGroups.map(group=><optgroup label={group.title} key={group.title}>{group.sets.map(([key,set])=><option value={key} key={key}>{set.title} · {set.count} views</option>)}</optgroup>)}</select></label>
      <button className="btn" disabled={loading} onClick={()=>void loadViews(null,setId)}>{frames.length?'Replace views with set':'Load set'}</button>
      <SetPreview id={setId}/></div>}
    <button className={'drop '+(drag?'drag':'')} disabled={loading} onClick={()=>input.current?.click()} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);void loadViews(e.dataTransfer.files)}}><ImagePlus size={24}/><strong>{loading?'Opening images…':'Add images'}</strong><small>Choose files or drop them here</small></button>
    <p className="hint">Arrange views by camera angle. Use 3D print preview to check how the lens shows them and reverse the print direction if needed.</p>
    {frames.length>0&&<><div className="frames">{frames.map((frame,i)=><button key={frame.id} className={i===index?'active':''} onClick={()=>selectView(i)}><img src={frame.url} alt=""/><span>{frame.name}</span><small>{i+1}</small></button>)}</div><div className="frame-tools"><button disabled={index===0} onClick={()=>move(-1)} aria-label="Move view earlier"><ChevronUp/></button><button disabled={index===frames.length-1} onClick={()=>move(1)} aria-label="Move view later"><ChevronDown/></button><button aria-label="Remove selected view" onClick={()=>{editFrames(list=>list.filter(t=>t.id!==f.id))}}><Trash2/></button></div></>}
    </div></section>
    <section className="card"><div className="card-head"><Crop/><h2>Print layout</h2></div><div className="card-body">
    <label className="field">Output<select aria-label="Output" value={settings.mode} onChange={e=>patch({mode:e.target.value as Output})}><option value="grid">Indexed A4 grid proof</option><option value="strip">Full-scale proof strip</option><option value="full">Finished artwork</option></select><small>{proofHelp[settings.mode]}</small></label>
    <label className="field">Artwork size<select aria-label="Artwork size" value={settings.width===210&&settings.height===297?'a4':settings.width===190&&settings.height===277?'margin':'custom'} onChange={e=>patch(e.target.value==='a4'?{width:210,height:297}:e.target.value==='margin'?{width:190,height:277}:{width:100,height:150})}><option value="margin">A4 with 10 mm margins</option><option value="a4">A4 edge to edge</option><option value="custom">Custom dimensions</option></select></label>
    <div className="pair"><NumberField label="Width" value={settings.width} min={20} max={210} step={0.01} unit="mm" onChange={width=>patch({width})}/><NumberField label="Height" value={settings.height} min={20} max={297} step={0.01} unit="mm" onChange={height=>patch({height})}/></div>
    {settings.mode==='strip'&&<label className="field">Strip position <input type="range" value={settings.stripAt} onChange={e=>patch({stripAt:+e.target.value})}/></label>}
    {settings.mode==='grid'&&<>
      <div className="pair"><NumberField label="Columns (X)" value={settings.gridX} min={Math.ceil(lastCell/settings.gridY)} max={12} onChange={n=>resizeGrid(n,settings.gridY)}/><NumberField label="Rows (Y)" value={settings.gridY} min={Math.ceil(lastCell/settings.gridX)} max={12} onChange={n=>resizeGrid(settings.gridX,n)}/></div>
      <label className="field">Paper cell<select aria-label="Paper cell" value={settings.paperCell} onChange={e=>patch({paperCell:+e.target.value})}>{cells.map(n=><option key={n}>{n}</option>)}</select></label>
      <button className="btn" onClick={()=>void downloadIndex()}>Export numbered index PDF</button>
      <p className="hint">For a pre-indexed sheet, match its grid and artwork size. Refeed it with the same face and leading edge and print at 100%.</p>
    </>}
    <label className="field">Lens alignment guides<select aria-label="Lens alignment guides" value={guideMode} onChange={e=>patch({guides:e.target.value as GuideMode})}>
      <option value="auto">Automatic placement</option><option value="inside">Inside artwork</option><option value="off">Off</option>
    </select><small>{guideMode==='off'?'Exports a clean print without mounting marks.':guides.inside?
      `Guides sit inside the ${edges} edges. Choose Off for a clean print at this size.`:
      `Guides print in the ${edges} margins. Choose Inside artwork if your lens only covers the picture.`}</small></label>
    <p className="hint">Printed area {g.printW.toFixed(2)} × {g.printH.toFixed(2)} mm on A4 · {g.cutW} × {g.cutH} px.</p>
    </div></section></aside>
    <div className="stack"><section className="card">
    <div className={grid&&preview?'sheet-and-tilt':''}>
    <div className="art-preview">
    <div className="card-head"><Layers3/><h2>{grid?'A4 test sheet':'Preview'}</h2><span className="tag">{grid?sheet.length+' filled':frames.length+' views'}</span></div>
    {!grid&&preview&&<Segments label="Artwork preview" value={mode} onChange={setMode} items={[['alignment','View alignment'],['paper','Paper tilt']]}/>}
    {showAlignment&&<>
    <div className="art-stage grid-bg">{f||grid?<div className="art-image" style={{aspectRatio:g.grid?'210 / 297':settings.width+'/'+settings.height}}>
    {g.grid&&sheet.filter(t=>t.cell!==settings.paperCell).map(t=><PlacedTest key={t.cell} test={t} layout={settings}/>)}
    {f&&<div className="art-content" style={g.grid?{left:g.pageX/210*100+'%',top:g.pageY/297*100+'%',width:g.w/210*100+'%',height:g.h/297*100+'%'}:undefined}><canvas ref={canvas}/>{settings.mode==='strip'&&<span className="crop-band" style={{left:g.left/g.cols*100+'%',top:g.top/g.rows*100+'%',width:g.cutW/g.cols*100+'%',height:g.cutH/g.rows*100+'%'}}/>}
    {guides.rails.map((rail,i)=><span key={i} aria-hidden="true" className={'rail-preview '+p.axis} style={{
      left:(g.left/g.cols+rail.x/g.w)*100+'%',top:(g.top/g.rows+rail.y/g.h)*100+'%',
      width:rail.w/g.w*100+'%',height:rail.h/g.h*100+'%'
    }}/>)}</div>}
    {g.grid&&<div className="image-grid" role="group" aria-label="Choose paper cell" style={{inset:`${(297-settings.height)/2/297*100}% ${(210-settings.width)/2/210*100}%`,gridTemplateColumns:`repeat(${settings.gridX},1fr)`,gridTemplateRows:`repeat(${settings.gridY},1fr)`}}>{cells.map(n=><button key={n} aria-label={'Paper cell '+n} disabled={loading} aria-pressed={settings.paperCell===n} onClick={()=>patch({paperCell:n})}><span>{n}</span></button>)}</div>}
    </div>:<div className="empty-art"><div className="empty-icon"><Scan/></div><h3>Add your first two views</h3><p>Use aligned portraits or a sequence of camera angles.</p><button className="btn" onClick={()=>input.current?.click()}><Plus size={15}/>Choose images</button></div>}</div>
    <div className="preview-foot"><span>{grid?'Cell '+settings.paperCell+' · ':''}{f?'View '+(index+1)+' of '+frames.length:'Empty'}</span>{frames.length>1&&<input aria-label="Scrub views" type="range" min="0" max={frames.length-1} value={index} onChange={e=>select(+e.target.value)}/>}</div>
    </>}
    </div>
    {preview&&(grid||mode==='paper')&&<div className="art-tilt">
      {grid&&<div className="card-head"><h2>Paper tilt</h2><span className="tag">{p.axis==='vertical'?'Vertical':'Horizontal'} ridges</span></div>}
      <LensViewer key={preview.onReverse?'artwork':'demo'} {...preview}/>
    </div>}
    </div>
    {grid&&<div className="cell-library"><div className="cell-library-head"><strong>Set for cell {settings.paperCell}</strong>
      {selected&&<button className="btn" disabled={loading} onClick={()=>{writeCell(selected.cell,t=>({...t,frames:[]}));select(0);blend(0)}}>Clear cell</button>}</div>
      <p className="hint">Click a cell, then choose its set.</p>
      {setGroups.map(group=><div className="set-group" key={group.title}><h3>{group.title}</h3><div className="cell-choices" role="group" aria-label={group.title}>{group.sets.map(([id,set])=>
        <button key={id} disabled={loading} aria-pressed={selected?.setId===id} aria-label={set.title+' · '+set.count+' views'} onClick={()=>void loadViews(null,id)}>
        <img src={set.cover} alt=""/><span>{set.title}<small>{set.count} views</small></span></button>)}</div>
        {selected?.setId&&testSets[selected.setId].group===group.title&&<SetPreview id={selected.setId}/>}</div>)}
      {invalid.length>0&&<p className="hint warning" role="status">Check cells {invalid.map(t=>t.cell).join(', ')}. Each needs at least two views and one output pixel per view.</p>}
    </div>}
    </section>
    {guides.rails.length>0&&<section className="card"><div className="card-head"><Scan/><h2>Mounting alignment</h2></div>
      <ol className="mount-steps"><li>Place the smooth side of the lens against the print. Cover both striped guides at the {edges} and line up the ridges with the fine stripes.</li>
      <li>Tilt gently. Compare the same point along both guides. Rotate the lens a little at a time until both points switch together.</li>
      <li>Slide the sheet across the ridges until the desired view is centred. Check the portrait across its full span before fixing the sheet in place.</li></ol><a className="guide-shortcut" href="#guide/mounting-skew">Compare mounting examples</a>
    </section>}
    {f&&<section className="card"><div className="card-head"><Scan/><h2>Align selected view</h2></div><div className="card-body range-grid">{([['Zoom','zoom',1,4,0.01],['Horizontal position','x',-1,1,0.01],['Vertical position','y',-1,1,0.01]] as const).map(([title,key,min,max,step])=><label className="field" key={key}>{title}<input type="range" min={min} max={max} step={step} value={f[key]} onChange={e=>update({[key]:+e.target.value})}/></label>)}<label className="field">Previous view overlay<input type="range" disabled={index===0} value={index===0?0:opacity} onChange={e=>{selectView(index);blend(+e.target.value)}}/><small>On view 2 or later, blend in the preceding view while positioning the subject. The overlay is for alignment only.</small></label></div></section>}
    </div></div></>
}

