import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultSweep, layer, renderView, viewAngle } from '../src/layerScene.ts'

function solid(red,green,blue,alpha=255) {
  const data = new Uint8ClampedArray(4*6*4)
  for(let i=0;i<data.length;i+=4)data.set([red,green,blue,alpha],i)
  return {width:4,height:6,data}
}

test('the ten print views cover 8.1 degrees in even steps',()=>{
  const angles=Array.from({length:10},(_,i)=>viewAngle(i,10,defaultSweep))
  assert.equal(angles[0],-4.05)
  assert.equal(angles.at(-1),4.05)
  for(let i=1;i<angles.length;i++)assert.ok(Math.abs(angles[i]-angles[i-1]-.9)<1e-10)
})

test('layer order and visibility control occlusion',()=>{
  const back=layer('back','Back','',solid(0,0,255))
  const front=layer('front','Front','',solid(255,0,0))
  const firstPixel=items=>Array.from(renderView(items,0,80).data.slice(0,4))
  assert.deepEqual(firstPixel([back,front]),[255,0,0,255])
  assert.deepEqual(firstPixel([front,back]),[0,0,255,255])
  assert.deepEqual(firstPixel([back,{...front,visible:false}]),[0,0,255,255])
})

test('near and far layers move in opposite directions and map strength controls relief',()=>{
  const square={...layer('mark','Mark','',solid(0,0,0)),size:20}
  function leftEdge(props,angle){
    const {data}=renderView([{...square,...props}],angle,320)
    return data.slice(4*320*240,4*320*241).indexOf(0)/4
  }
  const travel=props=>leftEdge(props,4.05)-leftEdge(props,-4.05)
  assert.ok(travel({depth:90})<0)
  assert.ok(travel({depth:-90})>0)
  assert.equal(travel({depth:0}),0)
  const map=solid(255,255,255)
  assert.ok(travel({map})<0)
  assert.equal(travel({map,relief:0}),0)
})
