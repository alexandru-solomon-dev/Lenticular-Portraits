import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { inflateSync } from 'node:zlib'
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { initial, visibleView, viewIndex } from '../src/model.ts'

// Resolve the same extensionless TypeScript imports as Vite in Node's test runner.
const hooks=registerHooks({resolve(specifier,context,next){
  return next(['./model','./pdf'].includes(specifier)?specifier+'.ts':specifier,context)
}})
const { artworkPdf, testSheetPdf, comparisonPdf, geometry }=await import('../src/pdf.ts')
const { interlacedPng }=await import('../src/interlacePng.ts')
hooks.deregister()

const layout={width:25.4,height:25.4,mode:'full',stripAt:35,guides:'off',gridX:2,gridY:1,paperCell:1}
const frames=[30,90,150,210].map(red=>({image:{width:1,height:1,red},x:0,y:0,zoom:1}))
const progress=()=>{}

// Each solid view has a unique red channel. Only the canvas drawing is
// stubbed so these tests read back the bytes written by both encoders.
function mockCanvas(t){
  const ctx={
    fillRect(){},
    drawImage(image){this.red=image.red},
    getImageData(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4).fill(this.red)}}
  }
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  t.after(()=>{delete globalThis.document})
}
async function pdfImages(blob){
  const doc=await PDFDocument.load(await blob.arrayBuffer())
  return doc.context.enumerateIndirectObjects().map(([,obj])=>obj)
    .filter(obj=>obj instanceof PDFRawStream && obj.dict.get(PDFName.of('Subtype'))===PDFName.of('Image'))
    .map(obj=>inflateSync(obj.contents))
}
async function pngImage(blob,w,h){
  const bytes=Buffer.from(await blob.arrayBuffer()),blocks=[]
  for(let i=8;i<bytes.length;){
    const length=bytes.readUInt32BE(i)
    if(bytes.toString('ascii',i+4,i+8)==='IDAT')blocks.push(bytes.subarray(i+8,i+8+length))
    i+=length+12
  }
  const filtered=inflateSync(Buffer.concat(blocks)),stride=w*3
  const rgb=Buffer.alloc(stride*h)
  for(let y=0;y<h;y++){
    const row=(stride+1)*y
    assert.equal(filtered[row],1)
    for(let i=0;i<stride;i++)rgb[y*stride+i]=filtered[row+1+i]+(i<3?0:rgb[y*stride+i-3])
  }
  return rgb
}

test('one viewing zone exposes the opposite edge first, including both endpoints',()=>{
  for(const count of [2,3,4,7,10,32]){
    for(let i=0;i<count;i++){
      const position=i/(count-1)
      assert.equal(visibleView(position,count),count-1-i)
      assert.equal(visibleView(position,count,true),i)
    }
  }
})

test('simulated view order matches actual PDF and PNG stripes on both axes',async t=>{
  mockCanvas(t)
  for(const axis of ['vertical','horizontal'])for(const reverseStripes of [false,true]){
    const profile={...initial,ppi:300,ppiY:320,nominal:48.2,axis}
    const settings={...layout,reverseStripes}
    const {cols,rows,plan}=geometry(settings,profile,frames.length)
    const [pdf]=await pdfImages(await artworkPdf(frames,profile,settings,progress))
    const png=await pngImage(await interlacedPng(frames,profile,settings,progress),cols,rows)
    assert.deepEqual(png,pdf)
    const vertical=axis==='vertical'
    for(let i=0;i<(vertical?cols:rows);i++){
      const slot=viewIndex(i,profile.nominal,plan.across,frames.length)
      const viewed=visibleView(1-(slot+.5)/frames.length,frames.length,reverseStripes)
      assert.equal(pdf[3*i*(vertical?1:cols)],frames[viewed].image.red)
    }
  }
})

test('grid cells keep independent directions and both comparison strips use the requested order',async t=>{
  mockCanvas(t)
  const profile={...initial,ppi:300}
  const first={cell:1,frames,profile,guides:'off'}
  const second={...first,cell:2,reverseStripes:true}
  const settings={...layout,reverseStripes:true}
  const grid=await pdfImages(await testSheetPdf([first,second],settings,progress))
  assert.deepEqual(grid.map(image=>image[0]),[30,210])
  const strips=await pdfImages(await comparisonPdf(frames,profile,settings,progress))
  assert.deepEqual(strips.map(image=>image[0]),[210,210])
})
