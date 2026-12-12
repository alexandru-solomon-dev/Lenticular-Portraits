const images = import.meta.glob<string>('../output/bw-test-sets/*/*.png', {
  eager: true, import: 'default', query: '?inline'
})

const titles:Record<string,string> = {
  'dial':'Dial', 'portrait-blink':'Portrait blink', 'portrait-shock':'Portrait shock', 'cat-360':'Cat rotation'
}
export const testSets:Record<string,{title:string; images:{name:string;url:string}[]}> = {}
for (const [path,url] of Object.entries(images).sort(([a],[b])=>a.localeCompare(b))) {
  const parts=path.split('/')
  const folder=parts[parts.length-2],name=parts[parts.length-1]
  const title=titles[folder.slice(3)]??folder.slice(3)
  const set=testSets[folder]??={title,images:[]}
  set.images.push({name,url})
}
