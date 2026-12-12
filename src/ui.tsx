import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
export function NumberField({label,value,onChange,min,max,step=1,unit,help}:{help?:string;label:string;value:number;onChange:(n:number)=>void;min:number;max:number;step?:number;unit?:string}) {
  const [draft,set]=useState(String(value))
  useEffect(()=>set(String(value)),[value])
  return <label className="field">{label}<span className="input-wrap"><input type="number" aria-label={label} min={min} max={max} step={step} value={draft} onChange={e=>set(e.target.value)}
    onBlur={e=>{const n=e.target.valueAsNumber;if(Number.isFinite(n)){const valid=Math.min(max,Math.max(min,step>=1?Math.round(n):n));onChange(valid);set(String(valid))}else set(String(value))}}
    onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/>{unit&&<span>{unit}</span>}</span>{help&&<small>{help}</small>}</label>
}
export function Segments<T extends string>({label,value,onChange,items}:{label:string;value:T;onChange:(v:T)=>void;items:[T,ReactNode][]}) {
  return <div className="segments" role="group" aria-label={label}>{items.map(([k,v])=><button key={k} type="button" className={value===k?'selected':''} aria-pressed={value===k} onClick={()=>onChange(k)}>{v}</button>)}</div>
}
export function Modal({title,children,close}:{title:string;children:ReactNode;close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[])
  return <dialog ref={ref} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><div className="modal"><div className="dialog-head"><h2>{title}</h2><button className="icon" aria-label="Close dialog" onClick={close}><X size={18}/></button></div>{children}</div></dialog>
}

