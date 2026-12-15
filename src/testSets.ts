import portraitGif from '../output/portrait-orbit.gif?url'
import portraitZip from '../output/portrait-orbit.zip?url'
import copperGif from '../output/copper-orbit.gif?url'
import copperZip from '../output/copper-orbit.zip?url'
import camelliaGif from '../output/camellia.gif?url'
import camelliaZip from '../output/camellia.zip?url'
import { depthSamples, type DepthSample } from './depthSamples'
import { depthField, depthView, saffron as defaults } from './depth'
import { viewAngle } from './layerScene'
import { encodeViews, jobFrames, texture } from './layerOutput'
import silverGif from '../output/silver-orbit.gif?url'
import silverZip from '../output/silver-orbit.zip?url'

const images = import.meta.glob<string>(['../output/bw-test-sets/*/*.png','../output/color-test-sets/*/*.{png,jpg}'], {
  eager: true, import: 'default', query: '?inline'
})

const titles:Record<string,string> = {
  'dial':'Dial', 'portrait-blink':'Portrait blink', 'portrait-shock':'Portrait shock', 'cat-360':'Cat rotation',
  'portrait-pan':'Portrait pan', 'armillary-stereo':'Armillary sphere (stereo)',
  'blue-morpho':'Blue morpho', 'barn-owl':'Barn owl', 'spectrum-step':'Spectrum step', 'mono-step':'Mono step',
  'alpine-light':'Alpine light','poppy-bloom':'Poppy bloom','hummingbird':'Hummingbird','portrait-orbit':'Portrait orbit',
  'copper-orbit':'Copper orbit 8.1°','camellia':'Camellia 8.1°','saffron':'Saffron 8.1°',
  'silver-orbit':'Silver orbit 20°',
  'color-flip':'Cyan / red flip','rgb-step':'RGB step','color-orbit':'Color orbit'
}
type SetInfo={title:string;group:string;cover:string;count:number;downloads?:{gif:string;zip:string}}
type ImageSet=SetInfo & ({images:{name:string;url:string}[]} | {sample:DepthSample})
export const testSets:Record<string,ImageSet> = {}
const artwork=new Set(['alpine-light','poppy-bloom','hummingbird','blue-morpho','portrait-orbit','copper-orbit','camellia','saffron','silver-orbit'])
for (const [path,url] of Object.entries(images).sort(([a],[b])=>a.localeCompare(b))) {
  const parts=path.split('/')
  const folder=parts[parts.length-2],name=parts[parts.length-1]
  const subject=folder.slice(3),title=titles[subject]??subject
  const group=parts[parts.length-3]==='bw-test-sets'?'Black and white':artwork.has(subject)?'Color artwork':'Color tests'
  const set=testSets[folder]??={title,group,cover:url,count:0,images:[]}
  if('images' in set)set.count=set.images.push({name,url})
}
testSets['10-portrait-orbit'].downloads={gif:portraitGif,zip:portraitZip}
testSets['10-copper-orbit'].downloads={gif:copperGif,zip:copperZip}
testSets['10-camellia'].downloads={gif:camelliaGif,zip:camelliaZip}
testSets['10-silver-orbit'].downloads={gif:silverGif,zip:silverZip}
for(const sample of depthSamples){
  const id=defaults.count+'-'+sample.name.toLowerCase()
  const downloads={zip:sample.zip,gif:sample.gif}
  if(testSets[id])testSets[id].downloads=downloads
  else testSets[id]={title:sample.name+' '+defaults.sweep+'°',group:'Color artwork',cover:sample.photo,count:defaults.count,sample,downloads}
}

// Keep the portable app small by rendering new depth sets only when selected.
export async function renderSample(sample:DepthSample){
  const [photo,map]=await Promise.all([texture(sample.photo),texture(sample.map)])
  const field=depthField(map,photo.width,photo.height)
  const {count,sweep}=defaults
  const files=await encodeViews(count,i=>depthView(photo,field,defaults,viewAngle(i,count,sweep)),()=>{},'jpeg')
  return jobFrames(files)
}
export const setGroups=['Color artwork','Color tests','Black and white'].map(title=>({
  title,sets:Object.entries(testSets).filter(([,set])=>set.group===title)
}))
