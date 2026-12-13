const images = import.meta.glob<string>(['../output/bw-test-sets/*/*.png','../output/color-test-sets/*/*.png'], {
  eager: true, import: 'default', query: '?inline'
})

const titles:Record<string,string> = {
  'dial':'Dial', 'portrait-blink':'Portrait blink', 'portrait-shock':'Portrait shock', 'cat-360':'Cat rotation',
  'portrait-pan':'Portrait pan', 'armillary-stereo':'Armillary sphere (stereo)',
  'blue-morpho':'Blue morpho', 'barn-owl':'Barn owl', 'spectrum-step':'Spectrum step', 'mono-step':'Mono step',
  'alpine-light':'Alpine light','poppy-bloom':'Poppy bloom','hummingbird':'Hummingbird',
  'color-flip':'Cyan / red flip','rgb-step':'RGB step','color-orbit':'Color orbit'
}
export const testSets:Record<string,{title:string; group:string; images:{name:string;url:string}[]}> = {}
const artwork=new Set(['alpine-light','poppy-bloom','hummingbird','blue-morpho'])
for (const [path,url] of Object.entries(images).sort(([a],[b])=>a.localeCompare(b))) {
  const parts=path.split('/')
  const folder=parts[parts.length-2],name=parts[parts.length-1]
  const subject=folder.slice(3),title=titles[subject]??subject
  const group=parts[parts.length-3]==='bw-test-sets'?'Black and white':artwork.has(subject)?'Color artwork':'Color tests'
  const set=testSets[folder]??={title,group,images:[]}
  set.images.push({name,url})
}
export const setGroups=['Color artwork','Color tests','Black and white'].map(title=>({
  title,sets:Object.entries(testSets).filter(([,set])=>set.group===title)
}))
