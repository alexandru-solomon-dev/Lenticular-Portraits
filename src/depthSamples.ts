import saffronPhoto from '../output/depth-sets/saffron/portrait.jpg?inline'
import saffronMap from '../output/depth-sets/saffron/depth.png?inline'
import saffronZip from '../output/saffron.zip?url'
import saffronGif from '../output/saffron.gif?url'
import jadePhoto from '../output/depth-sets/jade/portrait.jpg?inline'
import jadeMap from '../output/depth-sets/jade/depth.png?inline'
import jadeZip from '../output/jade.zip?url'
import jadeGif from '../output/jade.gif?url'
import emberPhoto from '../output/depth-sets/ember/portrait.jpg?inline'
import emberMap from '../output/depth-sets/ember/depth.png?inline'
import emberZip from '../output/ember.zip?url'
import emberGif from '../output/ember.gif?url'
import irisPhoto from '../output/depth-sets/iris/portrait.jpg?inline'
import irisMap from '../output/depth-sets/iris/depth.png?inline'
import irisZip from '../output/iris.zip?url'
import irisGif from '../output/iris.gif?url'
import linenPhoto from '../output/depth-sets/linen/portrait.avif?inline'
import linenMap from '../output/depth-sets/linen/depth.png?inline'
import linenZip from '../output/linen.zip?url'
import linenGif from '../output/linen.gif?url'
import noirPhoto from '../output/depth-sets/noir/portrait.avif?inline'
import noirMap from '../output/depth-sets/noir/depth.png?inline'
import noirZip from '../output/noir.zip?url'
import noirGif from '../output/noir.gif?url'
import smilePhoto from '../output/depth-sets/smile/portrait.jpg?inline'
import smileMap from '../output/depth-sets/smile/depth.png?inline'
import smileZip from '../output/smile.zip?url'
import smileGif from '../output/smile.gif?url'

export const depthSamples = [
  {name:'Saffron',photo:saffronPhoto,map:saffronMap,zip:saffronZip,gif:saffronGif},
  {name:'Jade',photo:jadePhoto,map:jadeMap,zip:jadeZip,gif:jadeGif},
  {name:'Ember',photo:emberPhoto,map:emberMap,zip:emberZip,gif:emberGif},
  {name:'Iris',photo:irisPhoto,map:irisMap,zip:irisZip,gif:irisGif},
  {name:'Linen',photo:linenPhoto,map:linenMap,zip:linenZip,gif:linenGif},
  {name:'Noir',photo:noirPhoto,map:noirMap,zip:noirZip,gif:noirGif},
  {name:'Smile',photo:smilePhoto,map:smileMap,zip:smileZip,gif:smileGif}
]
export type DepthSample = typeof depthSamples[number]
