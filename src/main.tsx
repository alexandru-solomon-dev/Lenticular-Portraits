import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BookOpen, Check, ChevronDown, ChevronRight, Columns3, Download, FileText, Focus, Grid2X2, Layers3, Maximize, Minus, Plus, Ruler, Rows3, ScanLine, SlidersHorizontal, Target, Upload, Printer, X } from 'lucide-react'
import { initial, makeId, validProfile, pitch, saveFile, bands, type Frame, type Profile } from './model'
import { calibration, paintSheet } from './calibration'
import { artworkPdf, calibrationPdf, testSheetPdf, type SheetTest, type ArtSettings } from './pdf'
import { Modal, NumberField, Segments } from './ui'
import { VisualGuide } from './guide/VisualGuide'
import { Interlacer } from './Interlacer'
import './style.css'

const key='lenticular-studio.profiles.v1'
function load() {
  try{
    const data=JSON.parse(localStorage.getItem(key)||'null')
    if(Array.isArray(data?.profiles)&&data.profiles.length&&data.profiles.every(validProfile))
      return {profiles:data.profiles as Profile[],active:String(data.active)}
  }catch{}
  return {profiles:[initial],active:initial.id}
}
const boot=load()
function App(){
  const [profiles,setProfiles]=useState(boot.profiles),[active,setActive]=useState(boot.active)
  const p=profiles.find(f=>f.id===active)??profiles[0]
  const [route,setRoute]=useState(()=>window.location.hash.slice(1))
  const tab=route.startsWith('guide/')?'guide':route==='interlacer'?'art':'cal'
  const guideId=route.slice('guide/'.length)
  useEffect(()=>{
    const navigate=()=>{
      setRoute(window.location.hash.slice(1))
      window.scrollTo(0,0)
    }
    window.addEventListener('hashchange',navigate)
    return ()=>window.removeEventListener('hashchange',navigate)
  },[])
  const [modal,open]=useState<''|'guide'|'profile'|'results'>('')
  const [fine,setFine]=useState(false),[center,setCenter]=useState(pitch(p)),[views,setViews]=useState(2)
  const [zoom,setZoom]=useState(1),[standaloneFrames,setStandaloneFrames]=useState<Frame[]>([])
  const [settings,setSettings]=useState<ArtSettings>({width:190,height:277,mode:'grid',stripAt:40,guides:'auto',gridX:3,gridY:3,paperCell:1})
  const [sheet,setSheet]=useState<SheetTest[]>([])
  const [loadingViews,setLoadingViews]=useState(false)
  const selectedTest=sheet.find(t=>t.cell===settings.paperCell)
  const frames=settings.mode==='grid'?selectedTest?.frames??[]:standaloneFrames
  const exportSheet=tab==='art' && settings.mode==='grid' && sheet.length>0
  const invalidTest=sheet.find(t=>t.frames.length<2||pitch(t.profile)*t.frames.length>t.profile.ppi)
  const liveUrls=useRef(new Set<string>())
  useEffect(()=>{
    const next=new Set([...standaloneFrames,...sheet.flatMap(test=>test.frames)].map(f=>f.url).filter(url=>url.startsWith('blob:')))
    for(const url of liveUrls.current) if(!next.has(url)) URL.revokeObjectURL(url)
    liveUrls.current=next
  },[standaloneFrames,sheet])
  const [progress,setProgress]=useState<number|null>(null),[message,say]=useState(''),[storageError,storageFailed]=useState(false)
  const [mx,setMx]=useState(''),[my,setMy]=useState(''),[rx,setRx]=useState(''),[ry,setRy]=useState(''),[winner,setWinner]=useState<number|null>(null)
  const [draft,setDraft]=useState(p.name)
  const file=useRef<HTMLInputElement>(null),paper=useRef<HTMLCanvasElement>(null)
  const busy=progress!==null,jobViews=frames.length>=2?frames.length:views
  const marks=useMemo(()=>calibration(p,center,fine,jobViews),[p,center,fine,jobViews])
  useEffect(()=>{if(tab==='cal'&&paper.current)paintSheet(paper.current,marks)},[tab,marks])
  useEffect(()=>{try{localStorage.setItem(key,JSON.stringify({profiles,active}));storageFailed(false)}catch{storageFailed(true)}},[profiles,active])
  useEffect(()=>{if(!message)return;const id=setTimeout(()=>say(''),7000);return()=>clearTimeout(id)},[message])
  const mod=(v:Partial<Profile>)=>setProfiles(all=>all.map(t=>t.id===p.id?{...t,...v}:t))
  function switchProfile(next:Profile){
    setActive(next.id);setCenter(pitch(next));setWinner(null);setFine(false);setDraft(next.name)
    setMx('');setMy('');setRx('');setRy('')
  }
  function updateSetting(v:Partial<Profile>){
    mod({...v,measured:null});setCenter(v.nominal??p.nominal);setFine(false)
    setMx('');setMy('');setRx('');setRy('')
  }
  function setTool(t:'cal'|'art'|'guide'){
    window.location.hash = t==='cal'?'calibration':t==='art'?'interlacer':'guide/calibration-patterns'
    setZoom(1)
  }
  async function download(){
    if(busy)return
    setProgress(0)
    try{
      await new Promise(r=>setTimeout(r,30))
      if(tab==='cal' && (center+(fine?0.05:0.5))*2>p.ppi) throw Error('Increase output PPI to sample both stripes of every pitch band.')
      const blob=tab==='cal'?await calibrationPdf(marks,setProgress):exportSheet?await testSheetPdf(sheet,settings,setProgress):await artworkPdf(frames,p,settings,setProgress)
      const output=settings.mode==='grid'
        ? `grid-${settings.gridX}x${settings.gridY}-cell-${settings.paperCell}` : settings.mode
      const filename=exportSheet?`lenticular-${settings.gridX}x${settings.gridY}-sheet-${sheet.length}-tests-A4`:
        `lenticular-${tab==='cal'?(fine?'fine':'coarse')+'-calibration':output}-${p.ppi}ppi-A4`
      saveFile(blob,filename+'.pdf')
      say('PDF ready. Print on A4 at Actual size (100%).')
    }catch(e){say((e as Error).message||'Export failed. Try a smaller proof.')}
    finally{setProgress(null)}
  }
  async function importProfile(f?:File){
    try{
      if(!f)return
      const item=JSON.parse(await f.text())
      if(!validProfile(item))throw Error('This file does not contain a valid Lenticular Studio profile.')
      const next={...item,id:makeId()};setProfiles(a=>[...a,next]);switchProfile(next);say('Profile imported.')
    }catch(e){say((e as Error).message)}finally{if(file.current)file.current.value=''}
  }
  const tests=bands(center,fine)
  const edgeWinner=winner===tests[0]||winner===tests[tests.length-1]
  function showResults(){setWinner(null);open('results')}
  return <><header className="topbar"><div className="top-inner"><div className="brand"><span className="brand-mark" aria-hidden="true"/><span>Lenticular <b>Studio</b></span></div>
    <nav aria-label="Workspace"><button disabled={busy} aria-current={tab==='cal'?'page':undefined} className={tab==='cal'?'chosen':''} onClick={()=>setTool('cal')}><Ruler/>Calibration</button><button disabled={busy} aria-current={tab==='art'?'page':undefined} className={tab==='art'?'chosen':''} onClick={()=>setTool('art')}><Layers3/>Interlacer</button><button disabled={busy} aria-current={tab==='guide'?'page':undefined} className={tab==='guide'?'chosen':''} onClick={()=>setTool('guide')}><BookOpen/>Visual guide</button></nav>
    <button className="profile-btn" onClick={()=>{setDraft(p.name);open('profile')}}><span className="profile-icon"><SlidersHorizontal size={15}/></span>{p.name}<ChevronDown size={14}/></button></div></header>
    <main>{tab==='guide'?<VisualGuide key={guideId} id={guideId} profile={p} centre={center} fine={fine} views={jobViews}/>:<><div className="title-row"><div><h1>{tab==='cal'?'Lens calibration':'Image interlacer'}</h1><p>{tab==='cal'?'Find the working pitch of your lens sheet with a measured print.':'Align your views and export an interlaced print at actual size.'}</p></div>
    <button className="primary export" disabled={busy||(tab==='art'&&(loadingViews||(exportSheet?!!invalidTest:frames.length<2||pitch(p)*frames.length>p.ppi)))} onClick={download}><Download size={17}/>{busy?`Generating ${progress}%`:tab==='cal'?'Export calibration PDF':exportSheet?`Export test sheet (${sheet.length})`:'Export print PDF'}</button></div>
    {tab==='cal'?<div className="work-grid"><aside className="stack">
    <section className="card"><div className="card-head"><SlidersHorizontal/><h2>Sheet setup</h2></div><div className="card-body">
    <div className="pair"><NumberField label="Nominal pitch" help="Lenses per inch on the sheet label. Start your first sweep here." value={p.nominal} min={10} max={200} step={0.01} unit="LPI" onChange={v=>{if(v!==p.nominal)updateSetting({nominal:v})}}/>
    <NumberField label="Output resolution" help="Image pixels per printed inch. Match the raster setting you will use for the portrait." value={p.ppi} min={150} max={1440} unit="PPI" onChange={v=>{if(v!==p.ppi)updateSetting({ppi:v})}}/></div>
    <div className="field">Lens direction<Segments label="Lens direction" value={p.axis} onChange={axis=>{if(axis!==p.axis)updateSetting({axis})}} items={[['vertical',<><Columns3/>Vertical</>],['horizontal',<><Rows3/>Horizontal</>]]}/><small>Match the ridges on the sheet. {p.axis==='vertical'?'Vertical ridges change views as you move left and right.':'Horizontal ridges change views as you move up and down.'}</small></div>
    <div className="mini-rule"/><div className="field">Pitch test<Segments label="Pitch test" value={fine?'fine':'coarse'} onChange={s=>setFine(s==='fine')} items={[['coarse','Coarse sweep'],['fine','Fine sweep']]}/></div>
    <NumberField label="Sweep centre" help={fine?"Enter the best coarse band. The fine sweep tests closer pitches around it.":"Enter the sheet’s nominal pitch. If an outer band wins, centre another sweep on it."} value={center} min={10} max={200} step={0.01} unit="LPI" onChange={setCenter}/>
    <div className="sweep-readout"><span className="sweep-bars"/><div><strong>{tests[0].toFixed(2)} – {tests[10].toFixed(2)} LPI</strong><small>11 bands · {fine?'0.01':'0.10'} LPI increments</small></div></div>
    <details><summary>Detail test settings<ChevronRight size={14}/></summary>{frames.length>=2?<small>Job patch uses all {frames.length} imported views.</small>:<NumberField label="Views in job patch" help="Match the number of images in your job. More views leave fewer pixels for each stripe." min={2} max={32} value={views} onChange={setViews}/>}</details>
    </div></section>
    <section className="card result-card"><div className="card-head"><Target/><h2>Calibration result</h2></div><div className="card-body"><div className="result-line"><span>Working pitch</span><strong>{p.measured===null?'Unmeasured':p.measured.toFixed(2)+' LPI'}</strong></div>
    <button className="btn full" onClick={showResults}><ScanLine size={16}/>Record measurements</button><a className="guide-shortcut" href="#guide/calibration-patterns">Compare pitch-test patterns before choosing</a></div></section>
    </aside><div className="stack"><section className="card preview"><div className="card-head"><FileText/><h2>Sheet preview</h2><span className="tag">A4 · Portrait</span></div>
    <div className="sheet-stage grid-bg" style={{justifyContent:zoom===1?'center':'start'}}><div className="paper-space" style={{height:Math.round(430*zoom),aspectRatio:'210 / 297'}}><canvas ref={paper} aria-label="Preview of A4 pitch calibration sheet"/></div></div>
    <div className="preview-foot"><span><Grid2X2 size={14}/>210 × 297 mm</span><div className="zoom"><button aria-label="Zoom out" disabled={zoom<=0.75} onClick={()=>setZoom(Math.max(0.75,zoom-0.25))}><Minus/></button><span>{Math.round(zoom*100)}%</span><button aria-label="Zoom in" disabled={zoom>=2} onClick={()=>setZoom(Math.min(2,zoom+0.25))}><Plus/></button><button aria-label="Reset preview zoom" onClick={()=>setZoom(1)}><Maximize/></button></div></div></section>
    <section className="card"><div className="card-head"><ScanLine/><h2>Align the lens sheet</h2></div>
    <ol className="mount-steps"><li>Print at 100% and check the rulers. Lay the smooth side of the sheet against the paper.</li>
    <li>Find the long solid lines {p.axis==='vertical'?'to the left and right of':'above and below'} the pitch bands. Rotate the sheet until one ridge follows either line along its entire length.</li>
    <li>At your intended viewing distance, tilt across the ridges. Pick the numbered band that switches from dark to light all at once. Use <b>Record measurements</b> to refine or save it.</li></ol><a className="guide-shortcut" href="#guide/read-calibration-sheet">See how to find the working LPI on this sheet</a></section>
    <div className="note"><Printer/><div><strong>Print at actual size</strong><p>Use A4 paper at 100% scale. Check both rulers before reading the pitch bands.</p></div><button onClick={()=>open('guide')} aria-label="Open print guide"><ChevronRight/></button></div></div></div>
    :null}</>}
    <div hidden={tab!=='art'}><Interlacer frames={frames} setStandaloneFrames={setStandaloneFrames} activeProfile={p} settings={settings} change={setSettings} sheet={sheet} setSheet={setSheet} loading={loadingViews} setLoading={setLoadingViews} error={say}/></div>
    <footer><span><i/>Local workspace</span><button onClick={()=>open('guide')}><BookOpen size={15}/>Print guide</button></footer>
    {storageError&&<div className="note">Browser storage is unavailable. Download your profile to keep it.</div>}</main>
    {message&&<div className="toast" role="status">{message}<button className="icon" aria-label="Dismiss message" onClick={()=>say('')}><X size={15}/></button></div>}
    {modal==='guide'&&<Modal title="Print guide" close={()=>open('')}><ol className="guide">
      <li><strong>Set up the file</strong><p>Use the same paper, orientation, quality and driver settings for calibration and artwork. The current raster is {p.ppi} pixels per inch. Printer ink-dot DPI is a separate specification.</p></li>
      <li><strong>Preserve physical size</strong><p>Open the PDF in a PDF reader. Select A4, portrait and Actual size (100%). Disable fit, shrink and borderless expansion. Edge-to-edge artwork requires a verified borderless workflow.</p></li>
      <li><strong>Measure the sheet</strong><p>Both page rulers should span 100 mm. The centres of the raster crosses should be 50.8 mm apart along each axis. Check the stripe patches with a loupe for even separation.</p></li>
      <li><strong>Choose the working pitch</strong><p>Lay the smooth side of the lens against the paper, ridges toward you. Align the ridges with the printed stripes and tilt at viewing distance. Follow one solid alignment line from end to end with a single ridge. Record the band that switches uniformly. Run a fine sweep around that result.</p></li>
      <li><strong>Proof the portrait</strong><p>Arrange source views in angle order. Export a strip through the eyes and check the switch across the lenses. For a look-around, supply a sequence captured or rendered from different angles.</p></li>
      <li><strong>Mount the sheet</strong><p>Cover both striped guides with the lens. Rotate slightly until corresponding points on both guides switch together when tilted. Slide across the ridges to centre the preferred view, check the middle and both edges, then secure the sheet. Trim any guides outside the finished area.</p></li>
    </ol><a className="guide-shortcut" href="#guide/read-calibration-sheet" onClick={()=>open('')}>Read the whole calibration sheet</a></Modal>}
    {modal==='profile'&&<Modal title="Print profiles" close={()=>open('')}><label className="field">Active profile<select value={p.id} onChange={e=>switchProfile(profiles.find(t=>t.id===e.target.value)!)}>{profiles.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></label>
    <label className="field">Profile name<input maxLength={60} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
    <label className="field">Paper and print settings<textarea placeholder="Paper stock, lens batch, viewing distance…" value={p.notes} onChange={e=>mod({notes:e.target.value})}/></label>
    <div className="modal-actions"><button className="btn" disabled={!draft.trim()} onClick={()=>{const next={...p,id:makeId(),name:draft.trim()+' copy'};setProfiles(a=>[...a,next]);switchProfile(next)}}><Plus size={15}/>Duplicate</button><button className="primary" disabled={!draft.trim()} onClick={()=>{mod({name:draft.trim()});open('');say('Profile saved.')}}><Check size={15}/>Save profile</button></div>
    <div className="mini-rule"/><div className="modal-actions"><button className="btn" onClick={()=>saveFile(new Blob([JSON.stringify({...p,name:draft.trim()||p.name},null,2)],{type:'application/json'}),'lenticular-profile.json')}><Download size={15}/>Export profile</button><button className="btn" onClick={()=>file.current?.click()}><Upload size={15}/>Import profile</button><input ref={file} type="file" accept=".json" hidden onChange={e=>void importProfile(e.target.files?.[0])}/></div>
    </Modal>}
    {modal==='results'&&<Modal title="Record measurements" close={()=>open('')}><p className="modal-copy">Measure on paper. These checks diagnose scaling before you save the lens pitch.</p>
    <div className="pair">{([['X ruler',mx,setMx],['Y ruler',my,setMy],['X raster marks',rx,setRx],['Y raster marks',ry,setRy]] as const).map(([l,v,set],i)=><label className="field" key={l}>{l}<span className="input-wrap"><input type="number" min="0.1" step="0.01" placeholder={i<2?'100':'50.8'} value={v} onChange={e=>set(e.target.value)}/><span>mm</span></span>{+v>0&&<small>{i<2?((+v/100-1)*100).toFixed(2)+'% size error':(p.ppi*50.8/+v).toFixed(1)+' effective PPI'}</small>}</label>)}</div>
    <label className="field">Most uniform band<select aria-label="Most uniform band" value={winner??''} onChange={e=>setWinner(+e.target.value)}><option value="" disabled>Choose the label from your print</option>{tests.map(n=><option key={n} value={n}>{n.toFixed(2)} LPI</option>)}</select></label>
    <p className="hint">{edgeWinner?'The best band is at the end. Repeat at the same spacing around it to test beyond the current range.':'Choose the band whose ends and centre switch together throughout a slow tilt. Refine the coarse winner before making a full-width proof.'}</p>
    <div className="modal-actions"><button className="btn" disabled={winner===null} onClick={()=>{if(winner===null)return;setCenter(winner);if(!edgeWinner)setFine(true);open('')}}><Focus size={15}/>{edgeWinner?'Re-centre sweep':'Refine sweep'}</button><button className="primary" disabled={winner===null} onClick={()=>{if(winner===null)return;mod({measured:winner});open('');say('Working pitch saved to '+p.name+'.')}}><Check size={15}/>Save pitch</button></div>
    </Modal>}</>
}
createRoot(document.getElementById('root')!).render(<App/>)

