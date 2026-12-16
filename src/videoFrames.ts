import { makeId } from './model'

export type Sampling='even'|'step'
export interface Selection {
  start:number
  end:number
  count:number
  sampling:Sampling
  fps:number
  stride:number
}

export function timecode(seconds:number){
  const ms=Math.round(seconds*1000)
  return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+
    '.'+String(ms%1000).padStart(3,'0')
}

export function planFrames({start,end,count,sampling,fps,stride}:Selection,duration:number){
  if(!(duration>0&&start>=0&&end>start&&end<=duration))return []
  // Stepped ranges are half open so adjacent cuts do not duplicate a frame.
  // Even sampling includes both marks, just inside EOF for the last image.
  const step=stride/fps
  const n=sampling==='even'?count:Math.ceil((end-start)/step-1e-8)
  if(!Number.isSafeInteger(n)||n<1||n>maxPartFrames)return []
  return Array.from({length:n},(_,i)=>sampling==='step'?start+i*step:
    Math.min(start+i*(end-start)/Math.max(1,n-1),duration-Math.min(.001,(duration-start)/2)))
}

export const maxPartFrames=120
export interface VideoStill {
  id:string
  file:Blob
  thumbnail:string
  image:HTMLImageElement
  time:number
  source:string
}

export function sequenceFiles(frames:VideoStill[]){
  return Object.fromEntries(frames.map(({file},i)=>[String(i+1).padStart(4,'0')+'.jpg',file]))
}

function waitForVideo(video:HTMLVideoElement,event:'loadeddata'|'seeked',signal:AbortSignal){
  signal.throwIfAborted()
  return new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(failed,15000)
    function finish(){
      clearTimeout(timer)
      video.removeEventListener(event,ready)
      video.removeEventListener('error',failed)
      signal.removeEventListener('abort',cancel)
    }
    function ready(){finish();resolve()}
    function failed(){finish();reject(Error('Could not decode this video position. Try another range or a different video format.'))}
    function cancel(){finish();reject(signal.reason)}
    video.addEventListener(event,ready)
    video.addEventListener('error',failed)
    signal.addEventListener('abort',cancel)
  })
}

// Use a separate decoder so extraction never moves the source playhead.
// Keep compressed originals for ZIP and print, and smaller images for playback.
export async function captureFrames(url:string,source:string,times:number[],signal:AbortSignal,progress:(n:number)=>void){
  const video=document.createElement('video')
  const full=document.createElement('canvas'),thumb=document.createElement('canvas')
  const frames:VideoStill[]=[]
  try{
    video.muted=true
    video.playsInline=true
    video.preload='auto'
    const loaded=waitForVideo(video,'loadeddata',signal)
    video.src=url
    await loaded
    full.width=video.videoWidth
    full.height=video.videoHeight
    const scale=Math.min(1,800/Math.max(full.width,full.height))
    thumb.width=Math.max(1,Math.round(full.width*scale))
    thumb.height=Math.max(1,Math.round(full.height*scale))
    const ctx=full.getContext('2d')!,small=thumb.getContext('2d')!
    small.imageSmoothingQuality='high'
    for(const time of times){
      signal.throwIfAborted()
      if(time!==video.currentTime){
        const seeked=waitForVideo(video,'seeked',signal)
        video.currentTime=time
        await seeked
      }
      ctx.drawImage(video,0,0)
      const file=await new Promise<Blob>((resolve,reject)=>full.toBlob(blob=>
        blob?resolve(blob):reject(Error('Could not encode the video frame.')),'image/jpeg',.96))
      small.drawImage(full,0,0,thumb.width,thumb.height)
      const image=new Image()
      image.src=thumb.toDataURL('image/jpeg',.92)
      await image.decode()
      frames.push({id:makeId(),source,time,file,image,thumbnail:image.src})
      progress(frames.length)
    }
    signal.throwIfAborted()
    return frames
  }finally{
    video.removeAttribute('src')
    video.load()
  }
}
