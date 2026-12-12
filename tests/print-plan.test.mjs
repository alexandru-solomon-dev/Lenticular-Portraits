import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compatibleViews, initial, printPlan, validProfile, viewIndex } from '../src/model.ts'

test('existing profiles keep native raster and distribute fractional stripes without drift', () => {
  assert.ok(validProfile(initial))
  const plan=printPlan(initial,4)
  assert.equal(plan.pixels,3.6)
  assert.equal(plan.across,720)
  assert.equal(plan.exact,false)
  for(let i=0;i<8500;i++) {
    // 3.6 pixels per stripe is 18/5. Use integer arithmetic as a reference.
    assert.equal(viewIndex(i,50,plan.across,4),Math.floor((2*i+1)*5/36)%4)
  }
  assert.deepEqual(compatibleViews(initial,4),[])
  assert.deepEqual(compatibleViews({...initial,measured:40},4),[3,6])
})

test('whole stripes preserve measured pitch across either ridge direction', () => {
  for(const measured of [40,40.125,49.93,50,60]) {
    for(const axis of ['vertical','horizontal']) {
      const p={...initial,axis,measured,ppiY:600,stripeMode:'equal'}
      const plan=printPlan(p,4)
      const native=axis==='vertical'?720:600
      const pixels=Math.floor(native/(4*measured))
      assert.equal(plan.across,measured*4*pixels)
      assert.equal(axis==='vertical'?plan.ppiY:plan.ppiX,axis==='vertical'?600:720)
      for(let i=0;i<8500;i++) {
        assert.equal(viewIndex(i,measured,plan.across,4),Math.floor(i/pixels)%4)
      }
    }
  }
})

test('check printer capacity on the sampling axis before export', () => {
  const p={...initial,ppiY:150,stripeMode:'equal'}
  assert.equal(printPlan(p,4).valid,true)
  assert.equal(printPlan({...p,axis:'horizontal'},4).valid,false)
  assert.equal(printPlan({...p,axis:'horizontal'},3).exact,true)
  assert.equal(printPlan(p,1).valid,false)
  assert.equal(printPlan(p,0).valid,false)
  assert.equal(validProfile({...p,ppiY:0}),false)
  assert.equal(validProfile({...p,stripeMode:'other'}),false)
})
