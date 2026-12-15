import type { Texture } from './layerScene'

export interface DepthSettings {
  sweep:number
  count:number
  strength:number
  focus:number
  invert:boolean
}
export const saffron:DepthSettings={sweep:8.1,count:10,strength:100,focus:150,invert:false}

// Convert the map to one distance per source pixel. Both inputs use
// normalized coordinates so a lower resolution map stays registered.
export function depthField(map:Texture,width:number,height:number){
  const field=new Uint8Array(width*height)
  const gray=new Uint8Array(map.width*map.height)
  for(let i=0;i<gray.length;i++){
    const p=i*4
    gray[i]=Math.round((.299*map.data[p]+.587*map.data[p+1]+.114*map.data[p+2])*map.data[p+3]/255)
  }
  for(let y=0;y<height;y++){
    const v=y*(map.height-1)/(height-1)
    const j=Math.min(map.height-2,Math.floor(v)),fy=v-j
    for(let x=0;x<width;x++){
      const u=x*(map.width-1)/(width-1)
      const i=Math.min(map.width-2,Math.floor(u)),fx=u-i
      const p=j*map.width+i,q=p+map.width
      field[y*width+x]=Math.round((gray[p]*(1-fx)+gray[p+1]*fx)*(1-fy)+(gray[q]*(1-fx)+gray[q+1]*fx)*fy)
    }
  }
  return field
}

// Rectified views keep the epipolar lines horizontal. Assume the full
// grayscale range spans 30% of the image width in scene depth at 100%.
export function depthView(source:Texture,field:Uint8Array,settings:DepthSettings,angle:number):Texture {
  const {width,height,data}=source
  if(field.length!==width*height)throw Error('The map must cover the entire image.')
  const baseline=Math.tan(angle*Math.PI/180)*width*.30*settings.strength/100/255
  const sign=settings.invert?-1:1
  const output=new Uint8ClampedArray(data.length)
  const zBuffer=new Float32Array(width)
  const coords=new Float32Array(width)
  for(let y=0;y<height;y++){
    const offset=y*width
    zBuffer.fill(-Infinity)
    let lastX=0,lastZ=0
    // Project the visible surface. Do not join the two sides of a
    // silhouette into a stretched strip. The closer sample wins overlaps.
    for(let x=0;x<width;x++){
      const z=sign*(field[offset+x]-settings.focus)
      const target=x-z*baseline
      if(x===0||Math.abs(lastZ-z)>30){
        const k=Math.round(target)
        if(k>=0&&k<width&&z>zBuffer[k]){coords[k]=x;zBuffer[k]=z}
      }else if(target>lastX){
        const end=Math.min(width-1,Math.floor(target))
        for(let k=Math.max(0,Math.ceil(lastX));k<=end;k++){
          const t=(k-lastX)/(target-lastX),depth=lastZ+t*(z-lastZ)
          if(depth>zBuffer[k]){coords[k]=x-1+t;zBuffer[k]=depth}
        }
      }
      lastX=target
      lastZ=z
    }
    // Newly exposed regions have no source samples. Extend the more
    // distant edge, keeping foreground contours out of the background.
    for(let x=0;x<width;){
      if(zBuffer[x]!==-Infinity){x++;continue}
      const start=x
      while(x<width&&zBuffer[x]===-Infinity)x++
      const left=start>0&&(x===width||zBuffer[start-1]<zBuffer[x])
      const edge=left?start-1:x
      // Move just inside the background to avoid repeating the partially
      // covered pixels on an antialiased boundary across the entire gap.
      let sample=edge
      if(x-start>1&&start>0&&x<width){
        for(let i=1;i<=3;i++){
          const next=edge+(left?-i:i)
          if(next<0||next>=width||Math.abs(zBuffer[next]-zBuffer[edge])>15)break
          sample=next
        }
      }
      coords.fill(sample===width?0:coords[sample],start,x)
    }
    for(let x=0;x<width;x++){
      const u=coords[x],i=Math.min(width-2,Math.floor(u)),t=u-i
      const src=4*(offset+i),dst=4*(offset+x)
      for(let c=0;c<4;c++)output[dst+c]=data[src+c]*(1-t)+data[src+c+4]*t
    }
  }
  return {data:output,width,height}
}
