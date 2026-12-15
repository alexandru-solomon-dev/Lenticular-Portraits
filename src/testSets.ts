import portraitGif from '../output/portrait-orbit.gif?url'
import portraitZip from '../output/portrait-orbit.zip?url'
import copperGif from '../output/copper-orbit.gif?url'
import copperZip from '../output/copper-orbit.zip?url'
import camelliaGif from '../output/camellia.gif?url'
import camelliaZip from '../output/camellia.zip?url'
import saffronGif from '../output/saffron.gif?url'
import saffronZip from '../output/saffron.zip?url'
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
export const testSets:Record<string,{title:string; group:string; images:{name:string;url:string}[]; downloads?:{gif:string;zip:string}}> = {}
const artwork=new Set(['alpine-light','poppy-bloom','hummingbird','blue-morpho','portrait-orbit','copper-orbit','camellia','saffron','silver-orbit'])
for (const [path,url] of Object.entries(images).sort(([a],[b])=>a.localeCompare(b))) {
  const parts=path.split('/')
  const folder=parts[parts.length-2],name=parts[parts.length-1]
  const subject=folder.slice(3),title=titles[subject]??subject
  const group=parts[parts.length-3]==='bw-test-sets'?'Black and white':artwork.has(subject)?'Color artwork':'Color tests'
  const set=testSets[folder]??={title,group,images:[]}
  set.images.push({name,url})
}
testSets['10-portrait-orbit'].downloads={gif:portraitGif,zip:portraitZip}
testSets['10-copper-orbit'].downloads={gif:copperGif,zip:copperZip}
testSets['10-camellia'].downloads={gif:camelliaGif,zip:camelliaZip}
testSets['10-saffron'].downloads={gif:saffronGif,zip:saffronZip}
testSets['10-silver-orbit'].downloads={gif:silverGif,zip:silverZip}
export const setGroups=['Color artwork','Color tests','Black and white'].map(title=>({
  title,sets:Object.entries(testSets).filter(([,set])=>set.group===title)
}))
