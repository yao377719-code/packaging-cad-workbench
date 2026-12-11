/** @jsxRuntime automatic */
import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import type { Arc } from '../styles/plain'
import type { DielineLayout } from '../geometry/types'
import type { StopInventory } from '../geometry/auditStops'

const initial = { x: 0, y: 0, zoom: 1 }

export function Preview({ layout, arcs, stops=[] }: { layout: DielineLayout; arcs: Arc[]; stops?:StopInventory[] }) {
  const [view, setView] = useState(initial)
  const [cut, setCut] = useState(true)
  const [fold, setFold] = useState(true)
  const [reverse, setReverse] = useState(true)
  const svg = useRef<SVGSVGElement>(null)
  const cursor = useRef<{ x: number; y: number } | null>(null)
  const { width, height } = layout.bounds
  const padding = Math.max(width, height) * 0.1
  function zoom(factor: number) {
    setView(v => ({ ...v, zoom: Math.max(0.5, Math.min(v.zoom * factor, 12)) }))
  }
  function pan(event: PointerEvent<SVGSVGElement>) {
    if (!cursor.current || !svg.current) return
    const scale = svg.current.getScreenCTM()?.a
    if (!scale || !Number.isFinite(scale)) return
    const dx = (event.clientX - cursor.current.x) / scale
    const dy = (event.clientY - cursor.current.y) / scale
    cursor.current = { x: event.clientX, y: event.clientY }
    setView(v => ({ ...v, x: v.x + dx, y: v.y + dy }))
  }
  return <>
    <div className="canvas">
      <div className="canvas-tools">
        <button aria-label="缩小" onClick={() => zoom(1 / 1.25)}>−</button>
        <output aria-label="缩放比例">{Math.round(view.zoom * 100)}%</output>
        <button aria-label="放大" onClick={() => zoom(1.25)}>+</button>
        <button onClick={() => setView(initial)}>适合窗口</button>
      </div>
      <svg ref={svg} aria-label="刀模展开图" role="img"
        viewBox={`${-padding} ${-padding} ${width + padding * 2} ${height + padding * 2}`}
        onWheel={event => zoom(event.deltaY < 0 ? 1.1 : 1 / 1.1)}
        onPointerDown={event => {
          if (event.button !== 0) return
          cursor.current = { x: event.clientX, y: event.clientY }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={pan} onLostPointerCapture={() => { cursor.current = null }}>
        <g transform={`translate(${width / 2 + view.x} ${height / 2 + view.y}) scale(${view.zoom}) translate(${-width / 2} ${-height / 2})`}>
          <g transform={`translate(0 ${height}) scale(1 -1)`}>
            <DielineGeometry layout={layout} arcs={arcs} cut={cut} fold={fold} reverse={reverse} />
            {layout.panels.map(({ id, min, max }) => <text key={id}
              transform={`translate(${(min[0] + max[0]) / 2} ${(min[1] + max[1]) / 2}) scale(1 -1)`}
              y={id === 'C' || id === 'E' ? -height * 0.055 : 0}
              fontSize={Math.min(width, height) * 0.045}>{id}</text>)}
            {stops.map(({placement})=>placement && <StopDimensions key={placement.side} placement={placement} />)}
          </g>
        </g>
      </svg>
      <span className="canvas-caption">拖动平移 · 滚轮缩放</span>
    </div>
    <div className="layers">
      <label><input type="checkbox" checked={cut} onChange={e => setCut(e.target.checked)} /> <i className="cut-key" /> 裁切线</label>
      <label><input type="checkbox" checked={fold} onChange={e => setFold(e.target.checked)} /> <i className="fold-key" /> 压痕线</label>
      {!!layout.reverseFolds?.length && <label><input type="checkbox" checked={reverse} onChange={e => setReverse(e.target.checked)} /> <i className="reverse-key" /> 反折线</label>}
      <span>{(width - 10).toFixed(2)} × {(height - 10).toFixed(2)} mm</span>
    </div>
  </>
}

function StopDimensions({placement:p}:{placement:NonNullable<StopInventory['placement']>}) {
  const mm=(a:number,b:number)=>Number(Math.abs(a-b).toFixed(2))
  const faceY=p.top+18
  const seamY=p.top+7
  const bottomX=(p.outerFaceEdge+p.outerStopEdge)/2
  const horizontal=(label:string,a:number,b:number,y:number)=><g>
    <path d={`M ${a} ${p.top} V ${y+2} M ${a} ${y} H ${b} M ${b} ${y+2} V ${p.top}`} />
    <text transform={`translate(${(a+b)/2} ${y+3}) scale(1 -1)`}>{label} {mm(a,b)}</text>
  </g>
  return <g className="stop-dimensions" aria-label={p.side==='left' ? '左扣位尺寸（mm）' : '右扣位尺寸（mm）'}>
    {horizontal('面边',p.outerFaceEdge,p.outerStopEdge,faceY)}
    {horizontal('面边',p.innerStopEdge,p.innerFaceEdge,faceY)}
    {horizontal('压线',p.outerStopEdge,p.seam,seamY)}
    {horizontal('压线',p.seam,p.innerStopEdge,seamY)}
    <path d={`M ${p.outerStopEdge} ${p.bottom} H ${bottomX} V ${p.bodyBottom} H ${p.outerStopEdge}`} />
    <text transform={`translate(${bottomX} ${(p.bottom+p.bodyBottom)/2}) scale(1 -1)`}>底距 {mm(p.bottom,p.bodyBottom)}</text>
  </g>
}


function DielineGeometry({layout,arcs,cut=true,fold=true,reverse=true}:{
  layout:DielineLayout; arcs:Arc[]; cut?:boolean; fold?:boolean; reverse?:boolean
}) {
  return <>
    {cut && <g className="cut">
      {layout.cutOutline.map((path, i) => <polyline key={i} points={path.map(point => point.join(',')).join(' ')} />)}
      {arcs.map(({ center: [x, y], radius, start, end }, i) => {
        if (end - start === 360) return <circle key={i} cx={x} cy={y} r={radius} />
        const point = (degrees: number) => {
          const radians = degrees * Math.PI / 180
          return `${x + radius * Math.cos(radians)} ${y + radius * Math.sin(radians)}`
        }
        const large = (end - start + 360) % 360 > 180 ? 1 : 0
        return <path key={i} d={`M ${point(start)} A ${radius} ${radius} 0 ${large} 1 ${point(end)}`} />
      })}
    </g>}
    {fold && <g className="fold">{layout.foldLines.map(({ a, b }, i) =>
      <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />)}</g>}
    {reverse && <g className="reverse">{layout.reverseFolds?.map(({ a, b }, i) =>
      <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />)}</g>}
  </>
}

export function DielineThumbnail({layout,arcs}:{layout:DielineLayout;arcs:Arc[]}) {
  const {width,height}=layout.bounds
  return <svg className="option-thumbnail" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
    <g transform={`translate(0 ${height}) scale(1 -1)`}>
      <DielineGeometry layout={layout} arcs={arcs} />
    </g>
  </svg>
}
