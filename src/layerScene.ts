// Coordinates are in a 960 × 1440 print frame. A neutral depth of 0
// keeps a layer on the print plane as the camera travels left to right.
export type Texture = {width:number; height:number; data:Uint8ClampedArray}
export type Layer = {
  id:string; name:string; url:string; image:Texture
  x:number; y:number; size:number; depth:number; visible:boolean; mirror:boolean
  map?:Texture; relief:number
}
export const frameWidth=960
export const frameHeight=1440
export const defaultSweep=8.1
export const viewAngle=(i:number,count:number,sweep:number)=>sweep*(i/(count-1)-0.5)

export function layer(id:string,name:string,url:string,image:Texture):Layer {
  return {id,name,url,image,x:0,y:0,size:100,depth:0,visible:true,mirror:false,relief:100}
}
export function camellia(sources:Record<string,{url:string;image:Texture}>):Layer[] {
  const part=(key:string,name:string)=>layer(key,name,sources[key].url,sources[key].image)
  return [
    {...part('garden','Sunlit garden'),size:114,depth:-100},
    {...part('branch','Camellia branch'),size:63,x:-49,y:12,depth:-73},
    {...part('branch','Right blossoms'),id:'right',size:57,x:55,y:35,depth:-58,mirror:true},
    {...part('woman','Portrait'),map:sources.face.image,size:104,y:6.5,depth:0},
    {...part('bloom','Peach bloom'),size:53,x:-42,y:38,depth:67}
  ]
}

type Vertex={x:number;y:number;u:number;v:number}

// Project a grid of 3D points sampled from each depth map. Use the same
// camera and texture coordinates for preview, print and the sample set.
export function renderView(layers:Layer[],angle:number,width=frameWidth):Texture {
  const height=width*1.5, scale=width/frameWidth
  const pixels=new Uint8ClampedArray(width*height*4).fill(255)
  const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180),distance=3900
  for(const item of layers) {
    if(!item.visible)continue
    const {image,map}=item
    const w=frameWidth*item.size/100,h=w*image.height/image.width
    const cols=map?160:10,rows=map?240:15
    const points:Vertex[]=[]
    for(let row=0;row<=rows;row++)for(let col=0;col<=cols;col++){
      const tx=col/cols,ty=row/rows,u=item.mirror?1-tx:tx
      const shade=map?map.data[4*(Math.round(ty*(map.height-1))*map.width+Math.round(u*(map.width-1)))]:128
      const z=item.depth*2.4+(shade-128)*1.5*item.relief/100
      const x=((tx-.5)*w+item.x*frameWidth/100)*(distance-z)/distance
      const y=((ty-.5)*h+item.y*frameHeight/100)*(distance-z)/distance
      const zoom=distance/(distance-z*c-x*s)
      points.push({x:(frameWidth/2+(x*c-z*s)*zoom)*scale-.5,y:(frameHeight/2+y*zoom)*scale-.5,
        u:u*(image.width-1),v:ty*(image.height-1)})
    }
    const stride=image.width*4,src=image.data
    function triangle(a:Vertex,b:Vertex,d:Vertex){
      const bx=b.x-a.x,by=b.y-a.y,dx=d.x-a.x,dy=d.y-a.y
      const det=bx*dy-by*dx
      if(det<=0)return
      const minX=Math.max(0,Math.ceil(Math.min(a.x,b.x,d.x))), maxX=Math.min(width-1,Math.floor(Math.max(a.x,b.x,d.x)))
      const minY=Math.max(0,Math.ceil(Math.min(a.y,b.y,d.y))), maxY=Math.min(height-1,Math.floor(Math.max(a.y,b.y,d.y)))
      for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
        const l=((x-a.x)*dy-(y-a.y)*dx)/det,m=((y-a.y)*bx-(x-a.x)*by)/det
        if(l< -1e-8||m< -1e-8||l+m>1.00000001)continue
        const u=a.u+(b.u-a.u)*l+(d.u-a.u)*m,v=a.v+(b.v-a.v)*l+(d.v-a.v)*m
        const i=Math.min(image.width-2,Math.floor(u)),j=Math.min(image.height-2,Math.floor(v))
        const px=u-i,py=v-j,p=4*(j*image.width+i),q=4*(y*width+x)
        const wa=(1-px)*(1-py),wb=px*(1-py),wc=(1-px)*py,wd=px*py
        const alpha=(wa*src[p+3]+wb*src[p+7]+wc*src[p+stride+3]+wd*src[p+stride+7])/255
        if(!alpha)continue
        for(let k=0;k<3;k++){
          const t=p+k
          const color=wa*src[t]+wb*src[t+4]+wc*src[t+stride]+wd*src[t+stride+4]
          pixels[q+k]=alpha*color+(1-alpha)*pixels[q+k]
        }
      }
    }
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const k=j*(cols+1)+i
      triangle(points[k],points[k+1],points[k+cols+1])
      triangle(points[k+1],points[k+cols+2],points[k+cols+1])
    }
  }
  return {width,height,data:pixels}
}
