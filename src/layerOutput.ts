import { zipSync } from 'fflate'
import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import { renderView, viewAngle, type Layer, type Texture } from './layerScene'
import { makeId, type Frame, type PrintFrame } from './model'

export async function decodeImage(url:string) {
  const img=new Image()
  img.src=url
  await img.decode()
  return img
}

export async function texture(url:string,map=false,thumbnail?:HTMLCanvasElement):Promise<Texture>{
  const img=await decodeImage(url)
  if(thumbnail&&!map){
    thumbnail.width=80
    thumbnail.height=80
    thumbnail.getContext('2d')!.drawImage(img,0,0,80,80)
  }
  const canvas=document.createElement('canvas')
  const ratio=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight))
  canvas.width=map?161:Math.max(2,Math.round(img.naturalWidth*ratio))
  canvas.height=map?241:Math.max(2,Math.round(img.naturalHeight*ratio))
  const ctx=canvas.getContext('2d')!
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(img,0,0,canvas.width,canvas.height)
  return ctx.getImageData(0,0,canvas.width,canvas.height)
}

export function paint(canvas:HTMLCanvasElement,picture:Texture){
  const ctx=canvas.getContext('2d')!
  const image=ctx.createImageData(picture.width,picture.height)
  image.data.set(picture.data)
  ctx.putImageData(image,0,0)
}

// Inline and expanded previews share the same small renders for one scene.
export function cachedPreview(render:(index:number)=>Texture){
  const cache=new Map<number,PrintFrame>()
  return (index:number)=>{
    const saved=cache.get(index)
    if(saved)return saved
    const view=render(index)
    const image=document.createElement('canvas')
    image.width=view.width
    image.height=view.height
    paint(image,view)
    const frame={image,x:0,y:0,zoom:1}
    cache.set(index,frame)
    return frame
  }
}

type Progress=(progress:number)=>void

export async function renderSet(layers:Layer[],sweep:number,count:number,progress:Progress){
  return encodeViews(count,i=>renderView(layers,viewAngle(i,count,sweep)),progress,'jpeg')
}

export async function encodeViews(count:number,render:(i:number)=>Texture,progress:Progress,format:'png'|'jpeg'){
  const canvas=document.createElement('canvas')
  const files:Record<string,Blob>={}
  for(let i=0;i<count;i++){
    const view=render(i)
    if(!i){canvas.width=view.width;canvas.height=view.height}
    paint(canvas,view)
    const name=String(i+1).padStart(2,'0')+(format==='png'?'.png':'.jpg')
    files[name]=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
      data=>data?resolve(data):reject(Error('Could not encode '+name)), 'image/'+format,.96))
    progress((i+1)/count)
  }
  return files
}

export async function jobFrames(files:Record<string,Blob>){
  const frames:Frame[]=[]
  const urls:string[]=[]
  try{
    for(const [name,file] of Object.entries(files)){
      const url=URL.createObjectURL(file)
      urls.push(url)
      frames.push({id:makeId(),name,image:await decodeImage(url),url,zoom:1,x:0,y:0})
    }
    return frames
  }catch(e){urls.forEach(url=>URL.revokeObjectURL(url));throw e}
}

export async function archive(files:Record<string,Blob>){
  const bytes:Record<string,Uint8Array>={}
  for(const [name,file] of Object.entries(files))bytes[name]=new Uint8Array(await file.arrayBuffer())
  return new Blob([new Uint8Array(zipSync(bytes,{level:0}))],{type:'application/zip'})
}

// A shared palette keeps skin tones consistent as the camera moves.
export async function animation(layers:Layer[],sweep:number,progress:Progress){
  const gif=GIFEncoder()
  const palette=quantize(renderView(layers,0,480).data,256)
  const frames:Uint8Array[]=[]
  for(let i=0;i<=33;i++){
    const angle=-Math.cos(Math.PI*i/33)*sweep/2
    frames.push(applyPalette(renderView(layers,angle,480).data,palette))
    progress((i+1)/44)
    await new Promise(resolve=>setTimeout(resolve,0))
  }
  const loop=[...frames,...frames.slice(1,-1).reverse()]
  for(const [i,pixels] of loop.entries()){
    gif.writeFrame(pixels,480,720,{palette:i===0?palette:undefined,delay:50,repeat:0})
    if(i%8===0){
      progress(.78+.22*i/loop.length)
      await new Promise(resolve=>setTimeout(resolve,0))
    }
  }
  gif.finish()
  return new Blob([new Uint8Array(gif.bytes())],{type:'image/gif'})
}
