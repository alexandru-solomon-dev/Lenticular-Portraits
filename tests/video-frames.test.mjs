import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const hooks=registerHooks({resolve(specifier,context,next){
  return next(specifier==='./model'?'./model.ts':specifier,context)
}})
const {planFrames,timecode,sequenceFiles,maxPartFrames}=await import('../src/videoFrames.ts')
hooks.deregister()

const cut={start:1,end:3,count:5,sampling:'even',fps:30,stride:1}

test('even sampling includes the range marks and avoids seeking past the last frame',()=>{
  assert.deepEqual(planFrames(cut,4),[1,1.5,2,2.5,3])
  const times=planFrames(cut,3)
  assert.equal(times.length,5)
  assert.ok(times[4]<3&&times[4]>=2.999)
  assert.equal(timecode(59.9998),'01:00.000')
})

test('frame steps follow source fps and exclude the next cut',()=>{
  const step={...cut,sampling:'step',fps:25,stride:5}
  const frames=planFrames(step,4)
  assert.equal(frames.length,10)
  assert.equal(frames[1],1.2)
  assert.equal(frames.at(-1),2.8)
  assert.deepEqual(planFrames({...step,start:3,end:3.01},4),[3])
})

test('invalid ranges and oversized parts cannot start extraction',()=>{
  for(const patch of [{start:-1},{end:5},{start:3},{start:3.1},{sampling:'step',fps:240},{count:maxPartFrames+1}]){
    assert.deepEqual(planFrames({...cut,...patch},4),[])
  }
})

test('ZIP and interlacer filenames track the final edited order',()=>{
  const files=sequenceFiles([{file:'later'},{file:'earlier'},{file:'other clip'}])
  assert.deepEqual(files,{'0001.jpg':'later','0002.jpg':'earlier','0003.jpg':'other clip'})
})
