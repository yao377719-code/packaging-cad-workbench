import { Component, lazy, Suspense, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { axes } from './fit'
import { fitMaterial, materials, designLiners, type Fit, type Material } from './design'
import { linerRules } from './config/linerRules'
import { outerCarton } from './styles/outerCarton'
import { actualSemicircleDiameters, defaultSemicircleDiameter } from './styles/halfRound'
import { styles, visibleStyles, type StyleId } from './styles/catalog'
import type { Size } from './styles/plain'
import { generateDielineDXF } from './geometry/dxfExport'
import { DielineThumbnail, Preview } from './components/Preview'
import { StopInventory } from './components/StopInventory'
import { automaticStopInnerWidths, type StopInnerWidths } from './styles/stopReference'
import { openingEdgeClearance } from './styles/flushOpening'
import './workbench.css'

const Fold3D = lazy(() => import('./components/Fold3D'))
declare const __CAD_BUILD_TIME__: string
const buildTime=new Intl.DateTimeFormat('zh-CN',{
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',
  hourCycle:'h23',timeZone:'Asia/Shanghai',
}).format(new Date(__CAD_BUILD_TIME__))
const emptyTextures = new Map()
type Fields = [string, string, string]
const defaultOuterDeduction:Fields = ['0','0','0']
const examples: Record<string, { outer: Fields; bottle: Fields; circular?: boolean; material?: Material }> = {
  auto: { outer: ['100','80','150'], bottle: ['95','75','137'], material: 'auto' },
  shelf: { outer: ['74', '62', '144'], bottle: ['50', '35', '116'] },
  shelfRound: { outer: ['70', '70', '128'], bottle: ['46', '46', '110'], circular: true, material: 'F' },
  plain: { outer: ['60', '36', '125'], bottle: ['53', '29', '118'] },
  half: { outer: ['70', '70', '140'], bottle: ['62', '62', '132'] },
  outer: { outer: ['68', '46', '128'], bottle: ['58', '32', '121'] },
}

class FoldBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <div className="empty">当前浏览器无法显示 3D，请切回 2D 展开。</div> : this.props.children
  }
}

function Dimensions({ name, values, onChange, circle = false, min = 0.01 }:
  { name: string; values: Fields; onChange: (values: Fields) => void; circle?: boolean; min?:number }) {
  return <div className={circle ? 'inputs two' : 'inputs'}>
    {axes.map((axis, index) => {
      if (circle && index === 1) return null
      const label = circle && index === 0 ? '直径' : axis
      return <label key={axis}>{label}<input aria-label={name + label} type="number" min={min} max="5000" step="any"
        value={values[index]} onChange={event => {
          const next: Fields = [...values]
          next[index] = event.target.value
          onChange(next)
        }} /></label>
    })}
  </div>
}

const numbers = (values: Fields): Size => values.map(value => value.trim() === '' ? NaN : Number(value)) as Size

const formatSize = (values: number[]) => values.map(value => Number(value.toFixed(3))).join(' × ')

function App() {
  const [styleId, setStyle] = useState<StyleId | 'auto'>('auto')
  const [outer, setOuter] = useState<Fields>(examples.auto.outer)
  const [outerDeduction, setOuterDeduction] = useState<Fields>(defaultOuterDeduction)
  const [bottle, setBottle] = useState<Fields>(examples.auto.bottle)
  const [circular, setCircular] = useState(false)
  const [material, setMaterial] = useState<Material>('auto')
  const [mode, setMode] = useState<'2d' | '3d' | 'outer'>('2d')
  const [fold, setFold] = useState(0.85)
  const [exported, setExported] = useState('')
  const [planIndex, setPlanIndex] = useState(0)
  const [cap,setCap]=useState('')
  const [semicircleHeight,setSemicircleHeight]=useState('')
  const [stopInnerWidths,setStopInnerWidths]=useState({left:'',right:''})
  let error = ''
  let plans: ReturnType<typeof designLiners> = []
  let fit: Fit | undefined
  let computedInner:StopInnerWidths|undefined
  let materialLabel = ''
  if (mode !== 'outer') {
    try {
      const [length, width, height] = numbers(bottle)
      const bottleSize: Size = [length, circular ? length : width, height]
      fit = fitMaterial(numbers(outer), bottleSize, material)
      const capDiameter=styleId!=='dualReference' || cap.trim()==='' ? undefined : Number(cap)
      computedInner=automaticStopInnerWidths(fit.liner,{size:bottleSize,circular})
      const innerWidths:Partial<StopInnerWidths>={}
      for (const side of ['left','right'] as const) {
        if (stopInnerWidths[side].trim()!=='') innerWidths[side]=Number(stopInnerWidths[side])
      }
      if (capDiameter!==undefined && (!Number.isFinite(capDiameter) || capDiameter<0.5 || capDiameter>5000)) {
        throw new Error('瓶盖直径请输入 0.5–5000 mm，或留空。')
      }
      plans=designLiners(styleId,fit,{size:bottleSize,circular,capDiameter},{
        semicircleHeight:semicircleHeight.trim()==='' ? undefined : Math.max(0,Number(semicircleHeight)),
        stopInnerWidths:innerWidths,
      })
      if (styleId === 'auto') materialLabel = fit.material === 'F' ? 'F 坑' : fit.material === 'E-special' ? 'E 坑特殊' : 'E 坑'
    } catch (reason) {
      error = reason instanceof Error ? reason.message : '计算失败。'
    }
  }
  let outerDrawing: ReturnType<typeof outerCarton> | undefined
  let outerError = ''
  if (mode === 'outer') {
    try {
      const external = numbers(outer)
      const deduction = numbers(outerDeduction)
      if (external.some(n => !Number.isFinite(n) || n <= 0 || n > 5000) ||
          deduction.some(n => !Number.isFinite(n) || Math.abs(n) > 100)) {
        throw new Error('请检查外盒尺寸和面板扣减（−100 至 100 mm）。')
      }
      outerDrawing = outerCarton(external.map((value,index)=>value-deduction[index]) as Size)
    } catch (reason) {
      outerError = reason instanceof Error ? reason.message : '外盒计算失败。'
    }
  }
  const result = plans[planIndex] ?? plans[0]
  const drawing = result?.drawing
  const semicircles = actualSemicircleDiameters(drawing?.arcs ?? [])
  const exportDrawing = mode === 'outer' ? outerDrawing : drawing
  const description = mode === 'outer' ? '插舌 · 摇盖 · 糊口' : materialLabel
  function dirty() {
    setPlanIndex(0)
    setExported('')
  }
  function loadExample(key: string) {
    const sample = examples[key]
    if (!sample) return
    dirty()
    setOuter(sample.outer)
    setBottle(sample.bottle)
    setCircular(sample.circular ?? false)
    setMaterial(sample.material ?? 'E')
  }
  function download(plan = result, version:'AC1018'|'AC1009'='AC1018') {
    const selected = mode === 'outer' ? outerDrawing : plan?.drawing
    if (!selected) return
    const file = new Blob([generateDielineDXF(selected.layout, selected.arcs, version)], { type: 'application/dxf' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    const [bottleLength, bottleWidth, bottleHeight] = numbers(bottle)
    const bottleLabel = circular ? `D${bottleLength}x${bottleHeight}` : `${bottleLength}x${bottleWidth}x${bottleHeight}`
    link.download = mode === 'outer' ? '异端插舌外盒.dxf' : `${plan?.label}_内衬_${bottleLabel}${version==='AC1009'?'_R12':''}.dxf`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 15000)
    setExported(link.download)
  }
  return <>
    <header className="masthead">
      <div className="brand">
        <div className="brand-icon" aria-hidden="true">
          <svg viewBox="0 0 32 32" fill="none"><path d="m16 4 11 6v12l-11 6-11-6V10l11-6Zm0 12 11-6M16 16 5 10m11 6v12m-5.5-21 11 6" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/></svg>
        </div>
        <div><h1>包装结构 CAD 工作台</h1><p>外盒与内衬设计 · 刀模图导出</p></div>
      </div>
      <span className="trial">内部试用</span>
    </header>
    <main>
      <aside className="settings card">
        <div className="section">
          <div className="section-title"><h2>外盒尺寸（mm）</h2>{mode === 'outer' && <button className="text-button" onClick={() => {
            loadExample('outer')
            setOuterDeduction(defaultOuterDeduction)
          }}>载入外盒样例</button>}</div>
          <Dimensions name="外盒" values={outer} onChange={values => { dirty(); setOuter(values) }} />
        </div>
        {mode==='outer' && <div className="section">
          <div className="section-title"><h2>外盒面板扣减（mm）</h2></div>
          <Dimensions name="外盒面板扣减" values={outerDeduction} min={-100}
            onChange={values=>{dirty();setOuterDeduction(values)}} />
        </div>}
        <div className="section">
          <div className="section-title"><h2>瓶子尺寸</h2><span>mm</span></div>
          <div className="segmented bottle-type" aria-label="瓶子形状">
            <button aria-pressed={!circular} onClick={() => { dirty(); setCircular(false) }}>长 × 宽 × 高</button>
            <button aria-pressed={circular} onClick={() => { dirty(); setCircular(true) }}>直径 × 高</button>
          </div>
          <Dimensions name="瓶子" values={bottle} circle={circular} onChange={values => { dirty(); setBottle(values) }} />
          {mode!=='outer' && styleId==='dualReference' && <label className="full">瓶盖直径（mm，选填）
            <input type="number" min="0.5" max="5000" step="any" value={cap} placeholder="约为瓶径一半"
              onChange={event=>{dirty();setCap(event.target.value)}} />
            {!cap && <small>默认约为瓶径一半（待确认）。</small>}
          </label>}
        </div>
        <div className="section">
          <div className="section-title">
            <h2>款式与材料</h2>
            {mode !== 'outer' && examples[styleId] && <button className="text-button"
              onClick={() => loadExample(styleId === 'shelf' && circular ? 'shelfRound' : styleId)}>载入样例</button>}
          </div>
          <label className="full">内衬款式<select value={styleId} onChange={event => {
            dirty()
            setMode('2d')
            setStyle(event.target.value as StyleId | 'auto')
          }}><option value="auto">自动设计</option>{visibleStyles.map(id => <option key={id} value={id}>{styles[id].label}</option>)}</select></label>
          <label className="full">纸板坑型<select value={material} onChange={event => {
            dirty()
            setMaterial(event.target.value as Material)
          }}>{materials.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
          {mode!=='outer' && (styleId==='auto' || styleId==='adjacent') &&
          <details className="process-settings"><summary>工艺设置</summary>
          {styleId==='auto' && <label className="full">半圆压线离底高度（mm，选填）
            <input type="number" min="0" step="any" value={semicircleHeight} placeholder="默认面高一半"
              onChange={event=>{dirty();setSemicircleHeight(event.target.value)}} />
          </label>}
          <div className="inputs two">
            {(['left','right'] as const).map(side=><label key={side}>{side==='left'?'左扣':'右扣'}内侧（mm）
              <input type="number" min="0.5" max="5000" step="any" value={stopInnerWidths[side]}
                placeholder={computedInner ? formatSize([computedInner[side]]) : '自动'}
                onChange={event=>{setExported('');setStopInnerWidths({...stopInnerWidths,[side]:event.target.value})}} />
            </label>)}
          </div>
          <small>留空按间隙减 2 mm 计算，可分别覆盖。</small>
          </details>}
        </div>
      </aside>
      <div className="workarea">
        {styleId === 'auto' && plans.length > 1 && <section className="plan-list" aria-label="自动设计方案">
          {plans.map((plan,index) => <article key={plan.label} className="card plan-card">
            <button className="plan-select" aria-pressed={plan === result} onClick={() => {
              setPlanIndex(index)
              setMode('2d')
              setExported('')
            }}>
              <DielineThumbnail {...plan.drawing} />
              <strong>{plan.label}</strong>{index === 0 && <span>推荐</span>}
              <small className="plan-status">{plan.status==='已验证' && !plan.audit.errors.length ? '已验证' : '待确认'}</small>
            </button>
            <button className="plan-download" aria-label={`下载${plan.label} DXF`}
              onClick={() => download(plan)}>下载 DXF</button>
            {plan!==result && plan.warning && <small className="audit-error" role="status">{plan.warning}</small>}
            {!!plan.audit.errors.length && <small className="audit-error">刀线检查有提示</small>}
          </article>)}
        </section>}
        <section className="card preview-card">
          <div className="preview-head">
            <div><h2>{mode === 'outer' ? '异端插舌外盒' : result?.label ?? (styleId === 'auto' ? '自动设计' : styles[styleId].label)}</h2>{description && <p>{description}</p>}{styleId !== 'auto' && result && <p>{result.status==='已验证' && !result.audit.errors.length ? '已验证' : '待确认'}</p>}</div>
            <div className="segmented preview-mode" aria-label="预览方式">
              <button aria-pressed={mode === '2d'} onClick={() => { setExported(''); setMode('2d') }}>内衬 2D</button>
              {drawing?.root && <button aria-pressed={mode === '3d'} onClick={() => { setExported(''); setMode('3d') }}>3D 折叠</button>}
              <button aria-pressed={mode === 'outer'} onClick={() => { setExported(''); setMode('outer') }}>外盒 2D</button>
            </div>
          </div>
          {mode === 'outer' ? (outerDrawing ? <Preview key={`outer-${outerDrawing.layout.bounds.width}-${outerDrawing.layout.bounds.height}`} {...outerDrawing} /> :
            <div className="canvas empty" role="status"><strong>请检查外盒输入</strong><span>{outerError}</span></div>)
            : !drawing ? <div className="canvas empty" role="status"><strong>请检查尺寸</strong><span>{error}</span></div>
            : mode !== '3d' || !drawing.root ? <Preview key={`${result?.label}-${drawing.size.join('x')}`} layout={drawing.layout} arcs={drawing.arcs} stops={result?.audit.stops} />
            : <><div className="canvas">
              <FoldBoundary><Suspense fallback={<div className="empty">正在加载 3D 预览…</div>}>
                <Fold3D key={drawing.size.join('x')} root={drawing.root} foldAmount={fold} texturesById={emptyTextures} />
              </Suspense></FoldBoundary>
            </div><label className="layers fold-control">折叠程度<input type="range" min="0" max="1" step="0.01" value={fold} onChange={e => setFold(Number(e.target.value))} /><span>{Math.round(fold * 100)}%</span></label></>}
          {!!semicircles.length && <p className="measurements semicircle-readout">
            半圆实际直径 {semicircles.map(value=>`Ø${value}`).join('、')} mm
            {semicircles.some(value=>value<defaultSemicircleDiameter-0.001) && ' · 已按侧面净空缩小'}
          </p>}
          {!!result?.audit.stops.length && <>
            <p className="measurements">
              扣位展开 {result.audit.stops.map(stop=>formatSize(stop.footprint)).join('、')} mm
              {' · 扣位高 '}{formatSize([result.audit.stops[0].height])} mm（待确认）
              {' · 底距 '}{result.audit.stops.map(stop=>formatSize([stop.bottomClearance])).join('、')} mm
              {result.audit.manufacturing.symmetry==='pass' && ' · 单扣上下内侧对称'}
            </p>
            <StopInventory stops={result.audit.stops}/>
            {result.audit.positionDelta!==undefined && <p className={`measurements ${result.audit.manufacturing.position==='fail'?'audit-error':'audit-ok'}`}>
              左右扣位内侧差 {formatSize([result.audit.positionDelta])} mm · 上限 {linerRules.rectangularStop.doublePositionToleranceMm} mm
              {result.audit.manufacturing.position==='fail' ? ' · 超差，请打样确认' : ' · 通过'}
            </p>}
          </>}
          {drawing?.perforation && <p className="measurements">
            {drawing.perforation.mount} 面 · 折片 {formatSize(drawing.perforation.panelSize)} mm
            {result?.audit.manufacturing.seat==='pass' && result.audit.opening && (()=>{
              const clearance=openingEdgeClearance(drawing.perforation.panelSize[1],result.audit.opening[1])
              return clearance>0 ? ` · 孔居中，单边 ${formatSize([clearance])} mm（阈值待确认）` : ' · 孔边距折线 0 mm'
            })()}
            {drawing.perforation.supportHeight!==undefined && <> · 抬高 {formatSize([drawing.perforation.supportHeight])} mm</>}
            {drawing.perforation.pressDepth!==undefined && <> · 下压 {formatSize([drawing.perforation.pressDepth])} mm</>}
            {result?.audit.capOpening!==undefined && <> · 瓶盖孔
              <strong>{circular?'Ø':''}{formatSize([result.audit.capOpening])}{circular?'':' × '+formatSize([result.audit.capOpening])} mm</strong>
              {drawing.perforation.cap?.estimated && '（待确认）'}
            </>}
          </p>}
          {fit && result && <div className="measurements" aria-label="内衬尺寸校验">
            <span>内衬长宽高 <strong>{formatSize(fit.liner)} mm</strong></span>
            <span>长宽高总间隙 <strong>{formatSize(fit.gap)} mm</strong></span>
            {result.audit.downDepth!==undefined &&
              result.audit.manufacturing.pressure==='pass' &&
              <span>下压量 <strong>{formatSize([result.audit.downDepth])} mm</strong></span>}
            {result.audit.baseCount>0 && !drawing?.perforation && (drawing?.liftWings
              ? <span>抬高 <strong>{formatSize([drawing?.bottleBase ?? 0])} mm</strong></span>
              : <span>加底 <strong>{result.audit.baseCount} 片</strong></span>)}
            {result.audit.opening && <span>{circular ? '孔径' : '方孔长宽'} <strong>{circular ? `Ø${formatSize([result.audit.opening[0]])}` : formatSize(result.audit.opening)} mm</strong></span>}
            {result.warning && <span className="audit-error" role="status">{result.warning}</span>}
            {result.audit.errors.length
              ? <p className="audit-error" role="alert">自动检查提示。{result.audit.errors.join('、')}。</p>
              : <span className="audit-ok">尺寸校验通过 · 刀线检查通过 · 重线 {result.audit.duplicateCount}
                {result.audit.manufacturing.liftWingClosure==='pass' && ' · 抬高侧翼切线闭合'}</span>}
          </div>}
        </section>
        <section className="card export-card">
          <div><h2>{mode === 'outer' ? '导出单件外盒 DXF' : '导出单件内衬 DXF'}</h2>
            {exported && <p className="export-status" role="status">已提交下载 · {exported}</p>}</div>
          <div className="export-actions">
            <button className="primary" disabled={!exportDrawing} onClick={() => download()}>下载 DXF</button>
            {mode!=='outer' && <button className="text-button" disabled={!exportDrawing}
              onClick={()=>download(result,'AC1009')}>兼容低版本 DXF (R12)</button>}
          </div>
        </section>
        <footer className="build-footer">
          <span>{result?.nearest ? '已按最近结构生成，请打样确认' : '实际装配请打样确认。'}</span>
          <span>版本时间 <time dateTime={__CAD_BUILD_TIME__}>{buildTime}（北京时间）</time></span>
        </footer>
      </div>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
