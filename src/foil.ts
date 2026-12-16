import { visibleView, type LensAxis } from './model'

export interface Foil {
  enabled:boolean
  eye:'both'|'left'|'right'
  distance:number // cm from the eye midpoint to the centre of the paper
  spacing:number // mm between eye centres
  cone:number // total angular width of one viewing zone, in degrees
  spread:number // transition width as a percentage of one view
  light:number // direction of the lamp across the ridges in degrees
  intensity:number // percent direct light above ambient
}

export const defaultFoil:Foil={enabled:false,eye:'both',distance:60,spacing:64,cone:41,spread:35,
  light:-32,intensity:45}

// Thin cylindrical lens approximation. The effective focal length is
// pitch / (2 tan(cone/2)). Rotate the eye coordinates into the paper plane.
// Only the ray component perpendicular to the ridges changes the view.
export function eyeRays(foil:Foil,position:number,tiltAxis:LensAxis,axis:LensAxis){
  const radians=foil.cone*Math.PI/180
  const angle=(position-.5)*radians
  const c=Math.cos(angle),s=Math.sin(angle)
  const zone=2*Math.tan(radians/2)
  const distance=foil.distance*10
  function ray(eye:number){
    const across=tiltAxis==='vertical'?eye:0
    const origin=axis===tiltAxis?distance*s+across*c:axis==='vertical'?eye:0
    const depth=distance*c-across*s
    return (offsetMM:number)=>.5+(origin-offsetMM)/(depth*zone)
  }
  return {left:ray(-foil.spacing/2),right:ray(foil.spacing/2)}
}

// Neighbouring viewing zones repeat, including at the first/last stripe.
// Smooth the boundary to approximate optical leakage between adjacent views.
export function stripeMix(phase:number,count:number,reversed:boolean,spread:number){
  const local=phase-Math.floor(phase)
  const index=visibleView(local,count,reversed)
  const slot=local*count
  const fraction=slot-Math.floor(slot)
  const side=fraction<.5?-1:1
  const adjacent=(index+(reversed?side:-side)+count)%count
  const t=spread?Math.max(0,.5-Math.min(fraction,1-fraction)*100/spread):0
  return {index,adjacent,mix:t*t*(3-2*t),local}
}

export interface FoilArea {
  axis:LensAxis
  lpi:number
  count:number
  reversed:boolean
  offset:number // start relative to the centre of the paper in mm
}

// One scan line per output pixel across the cylinders. The two eyes sample
// different stripes of the same lenticule. The small residual variation
// across a curved face approximates edge aberration, not another full view.
export function foilLines(area:FoilArea,foil:Foil,position:number,tiltAxis:LensAxis,
  start:number,length:number,pixels:number){
  const {axis,lpi,count,reversed,offset}=area
  const pitch=25.4/lpi
  const rays=eyeRays(foil,position,tiltAxis,axis)
  const step=length/pixels
  const resolved=Math.min(1,Math.max(0,(pitch/step-1)/3))
  const power=foil.intensity/100
  const lamp=(foil.light+(axis===tiltAxis?(position-.5)*foil.cone:0))*Math.PI/180
  const exposure=.68+.78*power*Math.max(0,Math.cos(lamp))
  const halfCone=Math.tan(foil.cone*Math.PI/360)
  const lines=[]
  for(let i=0;i<pixels;i++){
    const u=start+(i+.5)*step
    const centre=(Math.floor(u/pitch)+.5)*pitch
    const normal=(u-centre)/pitch
    const aberration=.085*normal**3
    const left=rays.left(centre+offset)+aberration
    const right=rays.right(centre+offset)+aberration
    const taps:{index:number;mm:number;weight:number}[]=[]
    function sample(phase:number,weight:number){
      const {index,adjacent,mix,local}=stripeMix(phase,count,reversed,foil.spread)
      const mm=u+resolved*(centre+(.5-local)*pitch-u)
      taps.push({index,mm,weight:weight*(1-mix)})
      if(mix)taps.push({index:adjacent,mm,weight:weight*mix})
    }
    if(foil.eye!=='right')sample(left,foil.eye==='both' ? .5 : 1)
    if(foil.eye!=='left')sample(right,foil.eye==='both' ? .5 : 1)
    // Soften subpixel grooves at page scale. In the close-up the highlight
    // moves along each curved surface as the sheet tilts.
    const seam=Math.abs(normal)*2
    const viewer=Math.atan((left+right-1)*halfCone)
    const half=(lamp+viewer)/2
    const surface=Math.asin(normal*1.35)
    const gleam=Math.exp(-(((surface-half)/.085)**2))
    const glare=Math.exp(-((half/.17)**2))
    const light=power*(90*resolved*gleam+48*glare+6)
    const shading=.15*seam**2+.22*seam**12+.18*power*(1-Math.cos(lamp-surface))
    const gain=exposure*(1-light/255)*(1-resolved*shading)
    lines.push({taps,gain,light})
  }
  return lines
}
