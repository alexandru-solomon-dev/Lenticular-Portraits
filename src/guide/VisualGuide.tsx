import { useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert } from 'lucide-react'
import { Diagram } from './Diagram'
import { FullPage } from './FullPage'
import { CalibrationReading, readingPage, type ReadingSetup } from './CalibrationReading'
import { PitchPatterns, patternPage } from './PitchPatterns'
import { examples, groups } from './examples'
import './guide.css'

export function VisualGuide({id,preview,...setup}:{id:string;preview:ReactNode} & ReadingSetup) {
  const reading=id===readingPage
  const patterns=id===patternPage
  const lesson=examples.find(item=>item.id===id) ?? examples[0]
  const [position,setPosition]=useState(lesson.id==='view-order'?2:0)
  const [lens,setLens]=useState(true)
  const [target,setTarget]=useState(false)
  const fullPage=lesson.group==='Full A4 prints'
  const tilt=lesson.group==='Lens alignment'||fullPage
  const sequence=lesson.id==='view-order'
  const current=examples.indexOf(lesson)
  return <>
    <div className="title-row"><div><h1>Visual guide</h1><p>Match what you see on paper to an example, then try the check below it.</p></div>{preview}</div>
    <div className="lesson-layout">
      <aside className="card lesson-index" aria-label="Visual guide topics">
        <section><h2>Calibration sheet</h2><a href={'#guide/'+patternPage} aria-current={patterns?'page':undefined}>Pitch-test patterns</a><a href={'#guide/'+readingPage} aria-current={reading?'page':undefined}>Find the working LPI</a></section>
        {groups.map(group=><section key={group}>
          <h2>{group}</h2>
          {examples.filter(item=>item.group===group).map(item=><a key={item.id} href={'#guide/'+item.id}
            aria-current={!patterns&&!reading&&lesson.id===item.id?'page':undefined}>{item.title}</a>)}
        </section>)}
      </aside>
      {patterns?<PitchPatterns centre={setup.centre}/>:reading?<CalibrationReading {...setup}/>:<article className="card lesson-content" aria-labelledby="lesson-heading">
        <header><h2 id="lesson-heading">{lesson.title}</h2><p>{lesson.instruction}</p></header>
        {fullPage&&<div className="page-controls">
          <label className="field">Inspect<select aria-label="Inspect" value={lens?'mounted':'bare'} onChange={e=>setLens(e.target.value==='mounted')}>
            <option value="mounted">Through the lens</option><option value="bare">Bare print · lens lifted</option>
          </select></label>
          <label className="field">Test image<select aria-label="Test image" value={target?'tones':'portrait'} onChange={e=>setTarget(e.target.value==='tones')}>
            <option value="portrait">Two-view portrait</option><option value="tones">Plain light and dark tones</option>
          </select></label>
        </div>}
        {fullPage&&<label className="guide-slider"><span>Simulated tilt</span>
          <input type="range" min={0} max={100} value={position} disabled={!lens} onChange={e=>setPosition(e.currentTarget.valueAsNumber)}/>
          <output>{lens?position+'%':'Lens lifted'}</output>
        </label>}
        <div className={'lesson-pair'+(fullPage?' a4-pair':'')}>{[false,true].map(fault=>{
          let caption=fault?lesson.fault:lesson.expected
          if(fullPage&&!lens) caption=fault&&lesson.id==='a4-print-lines'
            ? 'The pale rows remain in the same places on the uncovered paper.'
            : fault?'The pattern clears when the lens is lifted. At this page scale the fine interlace blends into an average of both views.'
            :'At this page scale the fine interlace blends into an average of both views.'
          else if(fullPage&&target&&lesson.id==='a4-local-patch'&&fault) caption='The oval turns grey at the centre of a view while the surrounding field is distinctly light or dark.'
          return <figure key={String(fault)}>
          <div className={'sample-label '+(fault?'fault':'expected')}>{fault?<CircleAlert/>:<CheckCircle2/>}{fault?'Fault example':'Expected result'}</div>
          {fullPage?<FullPage id={lesson.id} fault={fault} tilt={position} lens={lens} target={target} description={caption}/>:
            <Diagram id={lesson.id} fault={fault} position={position} description={caption}/>}
          <figcaption>{caption}</figcaption>
        </figure>})}</div>
        {!fullPage&&(tilt||sequence)&&<label className="guide-slider"><span>{tilt?'Simulated tilt':'Sequence position'}</span>
          <input type="range" min={0} max={sequence?4:100} step={1} value={position}
            aria-valuetext={sequence?`Position ${position+1} of 5`:`${position}% of simulated tilt`}
            onChange={e=>setPosition(e.currentTarget.valueAsNumber)}/>
          <output>{sequence?`${position+1} / 5`:`${position}%`}</output>
        </label>}
        <p className="guide-caption">{fullPage?
          <>Simulated A4 print with vertical ridges. The colour and blue-toned views make transitions easier to see. Portrait by NASA, via <a href="https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.astronaut" target="_blank" rel="noreferrer">scikit-image</a>.</>:lesson.id==='ghosting'?
          <>Simulated image overlap. Portrait of Eileen Collins by NASA, via <a href="https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.astronaut" target="_blank" rel="noreferrer">scikit-image</a>.</>:
          'Illustrative examples. Measure the printed sheet for actual dimensions.'}</p>
        <div className="lesson-diagnosis"><section><h3>Possible cause</h3><p>{lesson.cause}</p></section>
        <section><h3>What to check</h3><p>{lesson.check}</p></section></div>
        {lesson.source&&<a className="lesson-source" href={lesson.source[1]} target="_blank" rel="noreferrer">{lesson.source[0]}</a>}
        {lesson.id==='pitch-drift'&&<p className="guide-related"><a className="guide-shortcut" href="#guide/a4-wide-bands">See pitch drift across a full A4 portrait</a></p>}
        <div className="lesson-paging">
          {current>0&&<a href={'#guide/'+examples[current-1].id}><ArrowLeft/>{examples[current-1].title}</a>}
          {current<examples.length-1&&<a className="next" href={'#guide/'+examples[current+1].id}>{examples[current+1].title}<ArrowRight/></a>}
        </div>
      </article>}
    </div>
  </>
}

