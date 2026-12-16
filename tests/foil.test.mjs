import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const hooks=registerHooks({resolve(specifier,context,next){
  return next(['./model','./foil','./focus','./pdf'].includes(specifier)?specifier+'.ts':specifier,context)
}})
const {defaultFoil,eyeRays,stripeMix,foilLines}=await import('../src/foil.ts')
const {drawFoil}=await import('../src/foilRender.ts')
const {trackPoint}=await import('../src/focus.ts')
hooks.deregister()

test('focus matching recovers two-axis motion and rejects featureless images',()=>{
  const picture=(dx,dy)=>{
    const data=new Uint8ClampedArray(128*128*4)
    for(let i=0;i<128*128;i++){
      const x=i%128-dx,y=Math.floor(i/128)-dy
      data.fill((x*x+3*y*y+x*y)%211,4*i,4*i+4)
    }
    return data
  }
  const p={x:.5,y:.5}
  const frames=[picture(6,-2),picture(0,0),picture(-3,4)]
  const shifts=trackPoint(frames,128,128,p)
  assert.deepEqual(shifts.map(s=>[Math.round(s.x),Math.round(s.y)]),[[6,-2],[0,0],[-3,4]])
  frames[0].fill(0)
  assert.equal(trackPoint(frames,128,128,p),undefined)
})

test('lamp direction moves reflections across a ridge and zero power removes them',()=>{
  const area={axis:'vertical',lpi:50,count:2,reversed:false,offset:0}
  const lit=(light,intensity)=>foilLines(area,{...defaultFoil,light,intensity},.5,'vertical',0,.508,100).map(l=>l.light)
  const left=lit(-35,80),right=lit(35,80)
  assert.ok(left.indexOf(Math.max(...left))<50)
  assert.ok(right.indexOf(Math.max(...right))>50)
  assert.ok(lit(35,0).every(v=>v===0))
})

test('binocular separation and field variation fall with distance',()=>{
  const rays=distance=>eyeRays({...defaultFoil,distance},.5,'vertical','vertical')
  const near=rays(40),far=rays(80)
  const delta=r=>r.right(0)-r.left(0)
  assert.ok(delta(near)>0)
  assert.ok(Math.abs(delta(near)-2*delta(far))<1e-8)
  assert.ok(Math.abs(near.left(-50)-near.left(50))>Math.abs(far.left(-50)-far.left(50)))
  assert.equal(near.left(-32),.5)
  assert.equal(near.right(32),.5)
  const flat=eyeRays({...defaultFoil,spacing:0},.8,'vertical','vertical')
  assert.equal(flat.left(12),flat.right(12))
})

test('horizontal ridges have no binocular split for level eyes',()=>{
  const rays=eyeRays(defaultFoil,.75,'horizontal','horizontal')
  assert.equal(rays.left(40),rays.right(40))
  assert.ok(rays.left(0)>.5)
})

test('zone wrap, direction reversal and leakage respect stripe order',()=>{
  assert.deepEqual(stripeMix(0,4,false,40),{index:3,adjacent:0,mix:.5,local:0})
  assert.deepEqual(stripeMix(1.25,4,true,40),{index:1,adjacent:0,mix:.5,local:.25})
  assert.equal(stripeMix(-.125,4,false,40).index,0)
  assert.equal(stripeMix(.5,4,true,0).mix,0)
  const lines=foilLines({axis:'vertical',lpi:50,count:7,reversed:false,offset:-10},defaultFoil,.1,'vertical',0,20,800)
  for(const {taps} of lines)assert.ok(Math.abs(taps.reduce((s,t)=>s+t.weight,0)-1)<1e-8)
  const seams=lines.filter((line,i)=>i>0&&line.gain<.78&&lines[i-1].gain>=.78)
  assert.ok(Math.abs(seams.length-20*50/25.4)<2)
})

test('combined image overlays the actual left and right samples for both orientations',()=>{
  const frames=[new Uint8ClampedArray([255,0,0,255]),new Uint8ClampedArray([0,0,255,255])]
  let pixels
  const ctx={fillRect(){},createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:img=>{pixels=img.data}}
  const canvas={getContext:()=>ctx}
  for(const axis of ['vertical','horizontal']){
    const data={width:20,height:20,rasters:[{cell:1,profile:{axis,nominal:50,measured:null},w:1,h:1,x:0,y:0,
      frames,g:{printW:20,printH:20}}]}
    function render(eye){
      drawFoil(canvas,data,{...defaultFoil,eye,spread:0},.5,axis,1)
      return pixels
    }
    const left=render('left'),right=render('right'),both=render('both')
    let split=false
    for(let i=0;i<both.length;i+=256){
      if(left[i]!==right[i])split=true
      assert.ok(Math.abs(both[i]-(left[i]+right[i])/2)<=1)
    }
    assert.equal(split,axis==='vertical')
  }
})
