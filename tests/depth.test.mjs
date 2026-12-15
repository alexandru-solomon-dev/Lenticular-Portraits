import {test} from 'node:test'
import assert from 'node:assert/strict'
import {depthField,depthView,saffron} from '../src/depth.ts'

function row(values){
  return {width:values.length,height:2,data:new Uint8ClampedArray([...values,...values].flatMap(v=>[v,v,v,255]))}
}

test('lower resolution depth maps align at both edges and interpolate',()=>{
  assert.deepEqual([...depthField(row([0,255]),3,2)],[0,128,255,0,128,255])
})

test('a centered camera, zero relief and the print plane reproduce the source',()=>{
  const image=row(Array.from({length:200},(_,i)=>i))
  const field=depthField(image,image.width,image.height)
  assert.deepEqual(depthView(image,field,saffron,0),image)
  assert.deepEqual(depthView(image,field,{...saffron,strength:0},4.05),image)
  assert.deepEqual(depthView(image,field.fill(saffron.focus),saffron,-4.05),image)
})

test('closer surfaces occlude the background, and inverted depth reverses motion',()=>{
  const image=row(Array.from({length:200},(_,i)=>i>=90&&i<110?255:0))
  const field=depthField(image,image.width,image.height)
  const render=(angle,invert=false)=>depthView(image,field,{...saffron,focus:128,invert},angle).data
  const left=render(-4),right=render(4)
  assert.equal(left[88*4],0)
  assert.equal(right[88*4],255)
  assert.equal(right[110*4],0)
  const gradient=row(Array.from({length:200},(_,i)=>i))
  const flat=field.fill(210)
  const normal=depthView(gradient,flat,saffron,4)
  const reversed=depthView(gradient,flat,{...saffron,invert:true},4)
  assert.ok(normal.data[400]>100)
  assert.ok(reversed.data[400]<100)
  for(let i=3;i<right.length;i+=4)assert.equal(right[i],255)
})
