export type Point={x:number;y:number}

// Match a textured patch around the chosen feature in the middle view.
// Normalised correlation tolerates brightness changes. Reject flat patches,
// unrelated images and edits that move too far to track reliably.
export function trackPoint(frames:Uint8ClampedArray[],width:number,height:number,point:Point){
  const middle=Math.floor(frames.length/2)
  const scale=Math.min(width,height)
  const step=Math.max(1,Math.round(scale/200))
  const r=6*step
  const x=Math.round(point.x*(width-1)),y=Math.round(point.y*(height-1))
  if(x<r||y<r||x+r>=width||y+r>=height)return
  const origin=4*(y*width+x)
  const offsets:number[]=[],values:number[]=[]
  const luma=(pixels:Uint8ClampedArray,i:number)=>(pixels[i]*3+pixels[i+1]*6+pixels[i+2])/10
  for(let dy=-r;dy<=r;dy+=step)for(let dx=-r;dx<=r;dx+=step){
    const index=origin+4*(dy*width+dx)
    offsets.push(index)
    values.push(luma(frames[middle],index))
  }
  const n=values.length
  const mean=values.reduce((a,b)=>a+b)/n
  const patch=values.map(value=>value-mean)
  const variance=patch.reduce((sum,v)=>sum+v*v,0)
  if(variance<n*9)return
  const shifts=frames.map((frame,i)=>{
    if(i===middle)return {x:0,y:0}
    function score(dx:number,dy:number){
      if(x+dx<r||x+dx+r>=width||y+dy<r||y+dy+r>=height)return -1
      const shift=4*(dy*width+dx)
      let sum=0,squares=0,dot=0
      for(let j=0;j<n;j++){
        const v=luma(frame,offsets[j]+shift)
        sum+=v
        squares+=v*v
        dot+=patch[j]*v
      }
      const energy=squares-sum*sum/n
      if(energy<n*4)return -1
      return dot/Math.sqrt(energy*variance)-.7*(dx*dx+dy*dy)/(scale*scale)
    }
    let best=score(0,0),bx=0,by=0
    function search(rx:number,ry:number,stride:number){
      const cx=bx,cy=by
      for(let dy=-ry;dy<=ry;dy+=stride)for(let dx=-rx;dx<=rx;dx+=stride){
        const quality=score(cx+dx,cy+dy)
        if(quality>best){best=quality;bx=cx+dx;by=cy+dy}
      }
    }
    search(18*step,10*step,step)
    if(step>1)search(step,step,1)
    if(best<.76)return
    function refine(a:number,b:number){
      const curvature=2*best-a-b
      return curvature>1e-6&&a>0&&b>0?(b-a)/(2*curvature):0
    }
    return {x:bx+refine(score(bx-1,by),score(bx+1,by)),y:by+refine(score(bx,by-1),score(bx,by+1))}
  })
  if(shifts.some(s=>!s))return
  return shifts as Point[]
}
