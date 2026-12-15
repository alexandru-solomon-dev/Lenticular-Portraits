import type { PrintFrame, Profile } from './model'
import { alignmentGuides, geometry, interlaceBands, type ArtSettings } from './pdf'

// Encode scanlines in bands, avoiding a page-sized canvas and its fixed
// 96 PPI metadata. PNG pHYs records pixels per metre independently by axis.
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  let n=i
  for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1
  return n
})

function chunk(name:string,bytes:Uint8Array){
  const block=new Uint8Array(12+bytes.length)
  const header=new DataView(block.buffer)
  header.setUint32(0,bytes.length)
  block.set(new TextEncoder().encode(name),4)
  block.set(bytes,8)
  let crc=0xffffffff
  for(let i=4;i<block.length-4;i++)crc=crcTable[(crc^block[i])&255]^(crc>>>8)
  header.setUint32(block.length-4,crc^0xffffffff)
  return block
}

export async function interlacedPng(frames:PrintFrame[],profile:Profile,settings:ArtSettings,progress:(value:number)=>void){
  const g=geometry(settings,profile,frames.length)
  if(!g.plan.valid)throw Error('Increase PPI or reduce the number of views.')
  const header=new Uint8Array(13),size=new DataView(header.buffer)
  size.setUint32(0,g.cutW)
  size.setUint32(4,g.cutH)
  header.set([8,2],8)
  const physical=new Uint8Array(9),density=new DataView(physical.buffer)
  density.setUint32(0,Math.round(g.plan.ppiX/.0254))
  density.setUint32(4,Math.round(g.plan.ppiY/.0254))
  physical[8]=1
  const blocks:BlobPart[]=[new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('pHYs',physical)]
  const compressor=new CompressionStream('deflate')
  const writer=compressor.writable.getWriter()
  const reading=compressor.readable.pipeTo(new WritableStream({write(data){blocks.push(chunk('IDAT',data))}}))
  const stride=3*g.cutW
  for(const {result,height,end} of interlaceBands(frames,profile,g,alignmentGuides(g,profile,'off'))){
    const filtered=new Uint8Array(height*(stride+1))
    for(let row=0;row<height;row++){
      const index=row*stride,offset=row*(stride+1)
      filtered[offset]=1 // PNG Sub filter
      for(let x=0;x<stride;x++)filtered[offset+1+x]=result[index+x]-(x<3?0:result[index+x-3])
    }
    await writer.write(filtered)
    progress(Math.round(100*end/g.cutH))
    await new Promise(resolve=>setTimeout(resolve,0))
  }
  await writer.close()
  await reading
  blocks.push(chunk('IEND',new Uint8Array()))
  return new Blob(blocks,{type:'image/png'})
}
