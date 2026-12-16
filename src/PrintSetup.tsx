import { useEffect, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { compatibleViews, fmt, pitch, printPlan, sourceForSlot, viewIndex, type Profile } from './model'
import { NumberField, Segments } from './ui'

type Edit = (values: Partial<Profile>) => void

export function PrintFields({p,edit,showHelp=false}:{p:Profile;edit:Edit;showHelp?:boolean}) {
  return <div className="pair">
    <NumberField label="Nominal pitch" unit="LPI" min={10} max={200} step={0.01} value={p.nominal}
      help={showHelp?'Lenses per inch on the sheet label. Start your first sweep here.':undefined}
      onChange={nominal=>{if(nominal!==p.nominal)edit({nominal,measured:null})}}/>
    <NumberField label={p.ppiY===undefined?'Output resolution':'Horizontal resolution'} unit="PPI"
      help={showHelp?'Image pixels per printed inch. Match the driver input for the portrait.':undefined}
      min={150} max={1440} value={p.ppi} onChange={ppi=>{if(ppi!==p.ppi)edit({ppi})}}/>
  </div>
}

export function VerticalResolution({p, edit}:{p:Profile; edit:Edit}) {
  return <div className="vertical-resolution">
    <label><input type="checkbox" checked={p.ppiY!==undefined}
      onChange={e=>edit({ppiY:e.target.checked?p.ppi:undefined})}/> Separate vertical resolution</label>
    {p.ppiY!==undefined&&<NumberField label="Vertical resolution" value={p.ppiY} unit="PPI"
      min={150} max={1440} onChange={ppiY=>{if(ppiY!==p.ppiY)edit({ppiY})}}/>}
  </div>
}

function MeasuredPitch({p,edit}:{p:Profile; edit:Edit}) {
  const [value,setValue]=useState(String(p.measured??''))
  useEffect(()=>setValue(String(p.measured??'')),[p])
  return <label className="field">Measured pitch
    <span className="input-wrap"><input type="number" aria-label="Measured pitch"
      min="9" max="201" step="any" placeholder="Optional" value={value}
      onChange={e=>setValue(e.target.value)}
      onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
      onBlur={e=>{
        if(!e.target.validity.valid) {setValue(String(p.measured??''));return}
        const measured=value===''?null:Number(value)
        if(measured!==p.measured)edit({measured})
      }}/><span>LPI</span></span>
  </label>
}

// Show actual complete runs from the same pixel-centre rule used by the PDF.
function StripeSample({p,views,reverseStripes}:{p:Profile;views:number;reverseStripes?:boolean}) {
  const {across,pixels}=printPlan(p,views)
  const count=Math.min(views*2,8)
  const widths=Array<number>(count).fill(0)
  let run=0,previous=0
  for(let i=0;i<Math.ceil(pixels*count);i++) {
    const view=viewIndex(i,pitch(p),across,views)
    if(view!==previous){run++;previous=view}
    if(run===count)break
    widths[run]++
  }
  return <div className="stripe-sample" aria-label="First stripe widths in PDF pixels">
    {widths.map((width,i)=><span key={i} style={{flex:width}} title={`View ${sourceForSlot(i%views,views,reverseStripes)+1} · ${width} px`}>{width}</span>)}
  </div>
}

export function PrintSetup({p,views,edit,cell,restore,compare,reverseStripes}:{p:Profile;views:number;edit:Edit;cell?:number;restore?:()=>void;compare?:()=>void;reverseStripes?:boolean}) {
  const plan=printPlan(p,views)
  const axis=p.axis==='vertical'?'X':'Y'
  const variable=plan.valid&&!plan.exact&&!plan.adjusted
  const alternatives=variable?compatibleViews(p,views):[]
  return <section className="card print-setup">
    <div className="card-head"><Printer/><h2>Print preparation{cell?' · cell '+cell:''}</h2>
      <span className="tag">{p.axis==='vertical'?'Vertical':'Horizontal'} ridges · {axis} across</span>
    </div>
    <div className="setup-body">
      <div className="setup-fields">
        <PrintFields p={p} edit={edit}/>
        <div className="pair pitch-options">
          <MeasuredPitch p={p} edit={edit}/>
          <VerticalResolution p={p} edit={edit}/>
        </div>
        <p className="hint">{p.measured===null?
          <>Using nominal <b>{p.nominal} LPI</b>. <a href="#calibration">Run a pitch test</a> or enter your measurement.</>:
          <>Using measured <b>{p.measured} LPI</b>. Changing nominal pitch clears this measurement.</>}
          {' '}Use the driver’s input PPI. Ink-dot DPI can be higher.</p>
      </div>
      <div className="stripe-plan">
        <Segments label="Stripe spacing" value={p.stripeMode??'native'} onChange={stripeMode=>edit({stripeMode})}
          items={[[ 'native','Printer raster' ],[ 'equal','Equal pixels per view' ]]}/>
        <div aria-live="polite">
          {views<2?<p className="hint">Add at least two views to check stripe widths. Equal pixels uses the highest whole number of pixels per view within the printer resolution.</p>:
            !plan.valid?<p className="hint warning">{views} views need at least {fmt(views*pitch(p))} PPI on {axis}. Use fewer views or a higher supported raster.</p>:
            <>
              <div className="stripe-stats"><strong className={variable?'warning':''}>{fmt(plan.pixels)} px per view{variable?' on average':''}</strong>
                <span>{fmt(plan.ppiX)} × {fmt(plan.ppiY)} PPI in PDF</span></div>
              <StripeSample p={p} views={views} reverseStripes={reverseStripes}/>
              <p className="hint">{plan.native} PPI ÷ {pitch(p)} LPI ÷ {views} views = {fmt(plan.ratio)} px. {variable?
                <>Stripes use {plan.whole} or {plan.whole+1} pixels to hold pitch. Choose equal pixels for {fmt(plan.lower)} PPI on {axis}.
                  {alternatives.length>0&&<> At {plan.native} PPI, {alternatives.join(' or ')} views fit evenly.</>}</>:
                plan.adjusted?<>Each PDF stripe uses {plan.whole} px at {fmt(plan.across)} PPI on {axis}. The driver may resample to {plan.native} PPI. Proof at 100% first.</>:
                <>Every stripe fits the printer raster exactly. Print at 100%.</>}</p>
            </>}
        </div>
        {plan.valid&&!plan.exact&&<button className="btn" onClick={compare} disabled={!compare}>
          <Download size={15}/>Compare both on A4 · two full-scale strips</button>}
      </div>
    </div>
    {cell&&<div className="setup-scope">{restore?<><span>Editing this cell only. It retains earlier settings.</span>
      <button className="btn" onClick={restore}>Apply current print profile to cell {cell}</button></>:
      <span>Edits update the active profile and this cell. Other filled cells keep their settings.</span>}</div>}
  </section>
}
