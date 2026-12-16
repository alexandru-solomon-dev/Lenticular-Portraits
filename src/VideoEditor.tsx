import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, Camera, ChevronLeft, ChevronRight, Download, Film, ListVideo, Pause, Play, Plus, Repeat2, Scissors, Trash2, Upload } from 'lucide-react'
import { makeId, pitch, printerPpi, saveFile, type Frame, type Profile } from './model'
import { archive, jobFrames } from './layerOutput'
import { Modal, NumberField, Segments } from './ui'
import { LensViewer, PrintPreview } from './PrintPreview'
import type { ArtSettings } from './pdf'
import { captureFrames, maxPartFrames, planFrames, sequenceFiles, timecode, type Selection, type VideoStill } from './videoFrames'
import './video.css'

interface Props {
  active:boolean
  blocked:boolean
  hasJob:boolean
  profile:Profile
  settings:ArtSettings
  send:(frames:Frame[],reverseStripes:boolean)=>void
  error:(message:string)=>void
}
type Part={id:string;frames:VideoStill[]}
type Mode='source'|'sequence'|'paper'
const initialCut:Selection={start:0,end:0,count:10,sampling:'even',fps:30,stride:1}

function move<T>(items:T[],index:number,delta:number){
  const next=items.slice()
  next.splice(index+delta,0,...next.splice(index,1))
  return next
}

export function VideoEditor({active,blocked,hasJob,profile,settings,send,error}:Props){
  const [videos,setVideos]=useState<File[]>([])
  const [source,setSource]=useState(0)
  const file=videos[source]
  const [info,setInfo]=useState({duration:0,width:0,height:0})
  const {duration}=info
  const [invalid,setInvalid]=useState(false)
  const [cut,setCut]=useState(initialCut)
  const [now,setNow]=useState(0)
  const [parts,setParts]=useState<Part[]>([])
  const frames=useMemo(()=>parts.flatMap(p=>p.frames),[parts])
  const [current,select]=useState(0)
  const index=Math.min(current,Math.max(0,frames.length-1))
  const still=frames[index]
  const [mode,setMode]=useState<Mode>('source')
  const [playing,play]=useState(false),[rate,setRate]=useState(6)
  const [reverseStripes,setReverse]=useState(false)
  const [expanded,setExpanded]=useState(false)
  const [task,setTask]=useState(''),[dialog,ask]=useState<''|'send'|'clear'>('')
  const input=useRef<HTMLInputElement>(null),video=useRef<HTMLVideoElement>(null)
  const controller=useRef<AbortController|null>(null)
  const [rangePlaying,setRangePlaying]=useState(false)
  const busy=!!task||blocked
  const times=planFrames(cut,duration)
  const show=!still||(mode==='paper'&&frames.length<2)?'source':mode
  const capacity=Math.floor(printerPpi(profile)/pitch(profile)+1e-10)
  const layout=useMemo<ArtSettings>(()=>({...settings,mode:'full',reverseStripes}),[settings,reverseStripes])
  const frameAt=useMemo(()=> (i:number)=>({image:frames[i].image,x:0,y:0,zoom:1}),[frames])
  const preview={count:frames.length,profile,layout,frameAt,onReverse:setReverse}

  function pause(){
    play(false)
    setRangePlaying(false)
    video.current?.pause()
  }
  function switchMode(next:Mode){pause();setMode(next)}
  function patch(changes:Partial<Selection>){setCut(old=>({...old,...changes}))}
  function seek(t:number){
    if(!duration||!video.current)return
    switchMode('source')
    video.current.currentTime=Math.max(0,Math.min(t,duration))
    setNow(video.current.currentTime)
  }
  function open(files:FileList|null){
    if(!files?.length||busy)return
    const added=Array.from(files).filter(f=>f.type.startsWith('video/')||/\.(mov|mp4|m4v|webm|ogv|mkv|avi)$/i.test(f.name))
    if(!added.length){error('Choose a video file.');return}
    switchMode('source')
    setVideos([...videos,...added])
    setSource(videos.length)
  }
  function removeVideo(){
    switchMode('source')
    setVideos(videos.filter((_,i)=>i!==source))
    setSource(Math.max(0,source-1))
  }
  useEffect(()=>{
    const el=video.current!
    setNow(0);setInvalid(false);setInfo({duration:0,width:0,height:0})
    patch({start:0,end:0})
    if(!file)return
    const url=URL.createObjectURL(file)
    let ready=false
    function metadata(event:Event){
      if(ready)return
      if(!el.videoWidth){if(event.type==='loadedmetadata')failed();return}
      if(el.duration===Infinity){el.currentTime=1e10;return}
      if(!Number.isFinite(el.duration)||el.duration<=0)return
      ready=true
      el.currentTime=0
      setInfo({duration:el.duration,width:el.videoWidth,height:el.videoHeight})
      patch({end:el.duration})
    }
    function failed(){setInvalid(true);setInfo({duration:0,width:0,height:0})}
    el.addEventListener('loadedmetadata',metadata)
    el.addEventListener('durationchange',metadata)
    el.addEventListener('error',failed)
    el.src=url
    return ()=>{
      el.removeEventListener('loadedmetadata',metadata)
      el.removeEventListener('durationchange',metadata)
      el.removeEventListener('error',failed)
      el.removeAttribute('src');el.load()
      URL.revokeObjectURL(url)
    }
  },[file])
  useEffect(()=>{if(!active){pause();ask('');setExpanded(false)}},[active])
  useEffect(()=>()=>controller.current?.abort(),[])
  useEffect(()=>{
    if(!active||!playing||show!=='sequence')return
    const timer=setInterval(()=>select(i=>(i+1)%frames.length),1000/rate)
    return ()=>clearInterval(timer)
  },[playing,show,active,rate,frames.length])
  useEffect(()=>{
    if(!rangePlaying)return
    const el=video.current!
    let id:number
    function tick(){
      if(el.currentTime>=cut.end||el.ended){
        el.pause()
        el.currentTime=cut.end
        setRangePlaying(false)
      }else if(el.paused)setRangePlaying(false)
      else id=requestAnimationFrame(tick)
    }
    id=requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(id)
  },[rangePlaying,cut.end])
  function previewRange(){
    if(rangePlaying){pause();return}
    seek(cut.start)
    setRangePlaying(true)
    video.current!.play().catch(()=>{setRangePlaying(false);error('Could not play this selection.')})
  }
  async function add(single=false){
    if(!file||!duration||!video.current||busy)return
    const positions=single?[Math.min(video.current.currentTime,Math.max(0,duration-.001))]:times
    if(!positions.length)return
    pause()
    const job=controller.current=new AbortController()
    const progress=(n:number)=>setTask('Extracting '+n+' / '+positions.length)
    progress(0)
    try{
      const batch=await captureFrames(video.current.src,file.name,positions,job.signal,progress)
      setParts(old=>[...old,{id:makeId(),frames:batch}])
      select(frames.length)
      setMode(single?'source':'sequence')
    }catch(e){if(!job.signal.aborted)error((e as Error).message)}
    finally{controller.current=null;setTask('')}
  }
  function edit(next:Part[]){
    pause()
    const list=next.filter(part=>part.frames.length)
    const all=list.flatMap(part=>part.frames)
    const selected=all.indexOf(still)
    select(selected<0?Math.max(0,Math.min(index,all.length-1)):selected)
    setParts(list)
    if(!all.length){setMode('source');setReverse(false)}
    else setMode('sequence')
  }
  function replace(part:Part,next:VideoStill[]){
    edit(parts.map(p=>p===part?{...part,frames:next}:p))
  }
  async function output(kind:'zip'|'send'){
    if(busy||!frames.length)return
    pause()
    setTask(kind==='zip'?'Packing frames…':'Opening views…')
    const files=sequenceFiles(frames)
    try{
      if(kind==='zip')saveFile(await archive(files),'video-sequence-'+frames.length+'-frames.zip')
      else send(await jobFrames(files),reverseStripes)
    }catch{error('Could not prepare the sequence. Try fewer frames.')}
    finally{setTask('')}
  }
  let offset=0
  return <div className="video-editor layer-editor">
    <div className="title-row"><div><h1>Video frames</h1><p>Cut a range or pick individual moments to build a sequence.</p></div>
      <div className="layer-actions">
        {active&&<PrintPreview {...preview} disabled={busy||frames.length<2} onOpenChange={open=>{pause();setExpanded(open)}}/>}
        <button className="btn" disabled={busy||!still} onClick={()=>void output('zip')}><Download size={15}/>Frames ZIP</button>
        <button className="primary export" disabled={busy||frames.length<2} onClick={()=>hasJob?ask('send'):void output('send')}>Send to Interlacer<ArrowRight size={16}/></button>
      </div>
    </div>
    <input type="file" ref={input} hidden multiple accept="video/*,.mov,.m4v,.mkv" onChange={e=>{open(e.target.files);e.target.value=''}}/>
    <div className="video-grid">
      <section className="card video-monitor">
        <div className="card-head"><Film/><h2>Preview</h2><span className="tag">{show==='source'?duration?timecode(now):'Local video':(index+1)+' / '+frames.length}</span></div>
        {still&&<Segments<Mode> label="Video preview" value={show} onChange={switchMode}
          items={frames.length>=2?[['source','Source'],['sequence','Sequence'],['paper','Paper tilt']]:[['source','Source'],['sequence','Sequence']]}/>}
        <div className="video-stage grid-bg" hidden={show!=='source'} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();open(e.dataTransfer.files)}}>
          <video ref={video} hidden={!file||invalid} controls muted playsInline preload="auto" aria-label="Source video"
            onTimeUpdate={e=>setNow(e.currentTarget.currentTime)}/>
          {(!file||invalid)&&<button className="drop" disabled={busy} onClick={()=>input.current?.click()}>
            <Upload size={27}/><strong>{invalid?'Choose another video':'Choose videos or drop them here'}</strong>
            <small>{invalid?'This browser could not decode the file. Try MP4 or WebM.':'MP4, WebM and other formats supported by your browser'}</small>
          </button>}
        </div>
        {show==='source'&&duration>0&&<>
          <div className="video-cut">
            <div className="video-limits"><span>In {timecode(cut.start)}</span><span>Out {timecode(cut.end)}</span></div>
            <div className="video-marks">
              <div className="video-band" style={{left:cut.start/duration*100+'%',width:Math.max(0,cut.end-cut.start)/duration*100+'%'}}/>
              {times.map((t,i)=><i key={i} style={{left:t/duration*100+'%'}}/>)}
              <b style={{left:Math.min(1,now/duration)*100+'%'}}/>
              {(['start','end'] as const).map(mark=><input key={mark} type="range" min={0} max={duration} step="any"
                aria-label={mark==='start'?'Range start':'Range end'} aria-valuetext={timecode(cut[mark])} value={cut[mark]} disabled={busy}
                onChange={event=>{
                  const value=+event.target.value
                  const time=mark==='start'?Math.min(cut.end,value):Math.max(cut.start,value)
                  patch({[mark]:time})
                  seek(time)
                }}/>)}
            </div>
          </div>
          <div className="video-transport">
          <button className="icon" aria-label="Step backward" onClick={()=>seek(now-1/cut.fps)}><ChevronLeft/></button>
          <input type="range" min={0} max={duration} step="any" aria-label="Video position" value={Math.min(duration,now)} onChange={e=>seek(+e.target.value)}/>
          <button className="icon" aria-label="Step forward" onClick={()=>seek(now+1/cut.fps)}><ChevronRight/></button>
          <button className="btn" disabled={busy} onClick={()=>void add(true)}><Camera size={15}/>Add frame</button>
        </div></>}
        {show==='sequence'&&still&&<>
          <div className="video-stage grid-bg"><img src={still.thumbnail} alt={'Frame '+(index+1)+' at '+timecode(still.time)}/></div>
          <div className="video-transport">
            <button className="icon" aria-label={playing?'Pause sequence':'Play sequence'} disabled={frames.length<2} onClick={()=>play(!playing)}>{playing?<Pause/>:<Play/>}</button>
            <input aria-label="Sequence position" type="range" min={0} max={frames.length-1} value={index} onChange={e=>{play(false);select(+e.target.value)}}/>
            <select aria-label="Playback speed" value={rate} onChange={e=>setRate(+e.target.value)}>{[1,2,4,6,8,12,24,30].map(n=><option key={n} value={n}>{n} fps</option>)}</select>
          </div>
        </>}
        {show==='paper'&&active&&<LensViewer {...preview} disabled={busy||expanded}/>}
      </section>
      <aside className="stack">
        <section className="card">
          <div className="card-head"><Upload/><h2>Source videos</h2><span className="count">{videos.length}</span></div>
          <div className="card-body">
            {file&&<><div className="video-file"><select aria-label="Source file" disabled={busy} value={source} onChange={e=>{switchMode('source');setSource(+e.target.value)}}>
              {videos.map((v,i)=><option key={i} value={i}>{v.name}</option>)}</select>
              <button className="icon" aria-label="Remove source video" title="Remove video and keep extracted frames" disabled={busy} onClick={removeVideo}><Trash2/></button></div>
              <p className="hint">{invalid?'Unsupported video':duration?info.width+' × '+info.height+' px · '+timecode(duration):'Opening video…'}</p></>}
            <button className="btn" disabled={busy} onClick={()=>input.current?.click()}><Plus size={16}/>Add videos</button>
            <p className="hint">Files stay on this device. You can combine parts from different videos.</p>
          </div>
        </section>
        <section className="card">
          <div className="card-head"><Scissors/><h2>Extract a part</h2><span className="tag">{times.length} frames</span></div>
          <fieldset className="card-body" disabled={busy||!duration||invalid}>
            <div className="pair">
              <NumberField label="Start" unit="s" step={.001} min={0} max={duration} value={cut.start} onChange={start=>{patch({start});seek(start)}}/>
              <NumberField label="End" unit="s" step={.001} min={0} max={duration} value={cut.end} onChange={end=>{patch({end});seek(end)}}/>
              <button className="btn" onClick={()=>patch({start:video.current!.currentTime})}>Set start here</button>
              <button className="btn" onClick={()=>patch({end:video.current!.currentTime})}>Set end here</button>
            </div>
            <div className="layer-links"><button disabled={cut.start>=cut.end} onClick={previewRange}>{rangePlaying?<><Pause size={14}/>Pause range</>:<><Play size={14}/>Play range</>}</button>
              <button onClick={()=>patch({start:0,end:duration})}>Whole video</button></div>
            <Segments label="Frame sampling" value={cut.sampling} onChange={sampling=>patch({sampling})} items={[['even','Even spacing'],['step','Frame steps']]}/>
            <div className="pair">
              {cut.sampling==='even'?<NumberField label="Frames" min={2} max={maxPartFrames} value={cut.count} onChange={count=>patch({count})}/>:
                <NumberField label="Every N frames" min={1} max={10000} value={cut.stride} onChange={stride=>patch({stride})}/>}
              <NumberField label="Source FPS" min={1} max={240} step={.001} value={cut.fps} onChange={fps=>patch({fps})}/>
            </div>
            <p className="hint">{duration&&!times.length?(cut.end<=cut.start?'End must be after start.':'Use a shorter range or larger step for up to '+maxPartFrames+' frames per part.'):
              cut.sampling==='even'?'Includes both marks. FPS only affects the step buttons.':'Enter the video’s frame rate. Sampling starts at the first mark and stops before the end.'}</p>
            <button className="primary" disabled={!times.length} onClick={()=>void add()}><Plus size={16}/>Add part{times.length?' · '+times.length+' frames':''}</button>
          </fieldset>
          {task&&<div className="video-progress" role="status">{task}{controller.current&&<button className="btn" onClick={()=>controller.current?.abort()}>Cancel</button>}</div>}
        </section>
      </aside>
    </div>
    <section className="card video-sequence">
      <div className="card-head"><ListVideo/><h2>Frame sequence</h2><span className="tag">{frames.length} frames</span>
        {still&&<button disabled={busy} onClick={()=>ask('clear')}>Clear all</button>}</div>
      {!still?<p className="hint card-body">Add a range or capture a single frame. Parts play from top to bottom.</p>:<>
        <div className="video-info"><p className="hint">{frames.length>capacity?'This print profile supports up to '+capacity+' views. Reduce the sequence for printing or download the full ZIP.':
          'ZIP and Interlacer use this order. Select a thumbnail to review a frame.'}</p>
          <button className="btn" disabled={busy} onClick={()=>saveFile(still.file,'frame-'+(index+1)+'.jpg')}><Download size={14}/>Frame {index+1}</button>
        </div>
        {parts.map((part,k)=>{
          const first=offset,list=part.frames,at=index-first
          offset+=list.length
          return <div className="video-part" key={part.id}>
            <div className="video-part-head"><strong>Part {k+1}</strong><span title={list[0].source}>{list[0].source}</span>
              <button className="icon" aria-label={'Move part '+(k+1)+' earlier'} disabled={busy||k===0} onClick={()=>edit(move(parts,k,-1))}><ArrowUp/></button>
              <button className="icon" aria-label={'Move part '+(k+1)+' later'} disabled={busy||k===parts.length-1} onClick={()=>edit(move(parts,k,1))}><ArrowDown/></button>
              <button className="icon" aria-label={'Reverse part '+(k+1)} title="Reverse part" disabled={busy||list.length<2} onClick={()=>replace(part,[...list].reverse())}><Repeat2/></button>
              <button className="icon" aria-label={'Remove part '+(k+1)} disabled={busy} onClick={()=>replace(part,[])}><Trash2/></button>
            </div>
            <div className="video-strip">{list.map((frame,i)=>
              <button key={frame.id} aria-label={'Review frame '+(first+i+1)} aria-pressed={i===at} onClick={()=>{switchMode('sequence');select(first+i)}}>
                <img src={frame.thumbnail} alt=""/><b>{first+i+1}</b><small>{timecode(frame.time)}</small>
              </button>)}</div>
            {list[at]&&<div className="video-tools">
              <button disabled={busy||at===0} onClick={()=>replace(part,move(list,at,-1))}><ChevronLeft/>Earlier</button>
              <button disabled={busy||at===list.length-1} onClick={()=>replace(part,move(list,at,1))}>Later<ChevronRight/></button>
              <button disabled={busy} onClick={()=>replace(part,list.filter(f=>f!==still))}><Trash2/>Remove frame</button>
            </div>}
          </div>
        })}
      </>}
    </section>
    {dialog&&<Modal title={dialog==='send'?'Replace artwork views?':'Clear frame sequence?'} close={()=>ask('')}>
      <p className="modal-copy">{dialog==='send'?'This replaces the standalone artwork. Grid tests are preserved.':'All parts will be removed. Source videos stay available.'}</p>
      <div className="modal-actions"><button className="btn" onClick={()=>ask('')}>Cancel</button>
        <button className="primary" onClick={()=>{ask('');if(dialog==='send')void output('send');else edit([])}}>{dialog==='send'?'Replace views':'Clear sequence'}</button>
      </div>
    </Modal>}
  </div>
}
