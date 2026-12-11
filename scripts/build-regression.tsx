import { mkdirSync, writeFileSync } from 'node:fs'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DielineThumbnail } from '../src/components/Preview'
import { designLiners, fitMaterial } from '../src/design'
import { manufacturingChecks } from '../src/geometry/auditManufacturing'
import { partnerCases } from '../tests/partnerCases'

function RegressionTable() {
  const rows=partnerCases.map(example=>{
    const {size,circular=false}=example
    const fit=fitMaterial([100,80,150],size,'E')
    return {example,plans:designLiners('auto',fit,{size,circular})}
  })
  return <>
    <header>
      <a href="../">返回包装 CAD 工作台</a>
      <h1>内衬自动选款回归表</h1>
      <p>外盒 100 × 80 × 150 mm · E 坑 · 内衬 97 × 77 × 147 mm</p>
      <p>勾选和备注保存在当前浏览器。实际装配效果以打样为准。</p>
    </header>
    <ol className="cases">
      {rows.map(({example:{size,circular=false,expected,mount,alternative},plans:[plan,backup]},index)=>{
        const passed=plan.label===expected && !plan.audit.errors.length &&
          (!mount || plan.drawing.perforation?.mount===mount) && (!alternative || backup?.label===alternative)
        const id='case-'+(index+1)
        return <li key={id} data-case={id}>
          <div className="drawing"><DielineThumbnail {...plan.drawing}/></div>
          <div className="result">
            <h2>{index+1}. {circular?`圆瓶 Ø${size[0]} × ${size[2]}`:`方瓶 ${size.join(' × ')}`} mm</h2>
            <p>推荐 <strong>{plan.label}</strong>{plan.drawing.perforation && ` · 贴 ${plan.drawing.perforation.mount} 面`}</p>
            <p>标准 {expected??'待确认'}{mount && ` · 贴 ${mount} 面`}{alternative && `（备选 ${alternative}）`} {expected && (passed?'✓':'✗')}</p>
            {!!plan.drawing.rectangularStops?.length && <p>矩形扣位 {plan.drawing.rectangularStops.map(stop=>stop.size.join(' × ')).join('、')} mm · 位置待打样</p>}
            {plan.drawing.perforation?.pressDepth!==undefined && <p>抬高片无孔 · 下压片开瓶身孔 · 下压 {plan.drawing.perforation.pressDepth} mm</p>}
            {!!plan.audit.errors.length && <p role="alert">尺寸校验未通过</p>}
          </div>
          <div className="review">
            <label>审核<select name="review" defaultValue=""><option value="">请选择</option><option value="pass">✓</option><option value="fail">✗</option></select></label>
            <label>备注<textarea name="note" rows={2} maxLength={500} placeholder="填写试样反馈" /></label>
          </div>
        </li>
      })}
    </ol>
    <section>
      <h2>自动检查矩阵</h2>
      <div className="matrix"><table>
        <thead><tr><th scope="col">检查项</th>{rows.map((_,index)=><th scope="col" key={index}>{index+1}</th>)}</tr></thead>
        <tbody>{(Object.keys(manufacturingChecks) as (keyof typeof manufacturingChecks)[]).map(check=>
          <tr key={check}><th scope="row">{manufacturingChecks[check]}</th>{rows.map(({plans},index)=>{
            const status=check==='position' ? plans.find(plan=>plan.audit.manufacturing.position!=='na')?.audit.manufacturing.position :
              plans[0].audit.manufacturing[check]
            return <td key={index}>{status==='pass'?'通过':status==='fail'?'不通过':'—'}</td>
          })}</tr>
        )}</tbody>
      </table></div>
      <p>— 表示该图纸没有对应结构。</p>
    </section>
  </>
}

const css=`
  *{box-sizing:border-box}body{margin:0;background:#f5f8f7;color:#182b25;font:16px/1.55 system-ui,sans-serif}
  main{max-width:1120px;margin:auto;padding:24px 16px 40px}a{color:#146653}h1{font-size:clamp(1.6rem,4vw,2.25rem);margin:.6rem 0}
  h2{font-size:1rem;margin:0}p{margin:.3rem 0}.cases{margin:20px 0 0;padding:0;list-style:none;display:grid;gap:12px}
  li{display:grid;grid-template-columns:160px minmax(0,1fr) minmax(180px,250px);gap:16px;border:1px solid #ccd9d4;border-radius:12px;padding:12px;background:#fff}
  .drawing{background:#172625;display:grid;place-items:center;border-radius:8px;padding:8px;min-width:0}.option-thumbnail{width:100%;height:120px}
  .option-thumbnail :is(line,polyline,path,circle){fill:none;stroke-width:1.25;vector-effect:non-scaling-stroke}
  .cut{stroke:#fff}.fold{stroke:#6ce6a0}.reverse{stroke:#ffd963}.review{display:grid;gap:8px}.review label{display:grid;gap:4px}
  select,textarea{width:100%;max-width:100%;font:inherit;border:1px solid #81958b;border-radius:6px;padding:5px 8px;background:#fff;color:inherit}
  textarea{resize:vertical}select:focus,textarea:focus{outline:2px solid #146653;outline-offset:2px}
  .matrix{overflow:auto}.matrix table{border-collapse:collapse;background:#fff;min-width:580px}
  .matrix th,.matrix td{border:1px solid #ccd9d4;padding:5px 8px;text-align:center;white-space:nowrap}.matrix th:first-child{text-align:left}
  section{margin-top:24px}
  @media(max-width:680px){li{grid-template-columns:108px minmax(0,1fr);gap:10px}.review{grid-column:1/-1;grid-template-columns:94px minmax(0,1fr)}.option-thumbnail{height:100px}}
  @media(max-width:350px){li{grid-template-columns:1fr}}
`

const reviewScript=`
  for (const row of document.querySelectorAll('[data-case]')) {
    for (const control of row.querySelectorAll('select,textarea')) {
      const key='cad-regression-v1:'+row.dataset.case+':'+control.name
      try { control.value=localStorage.getItem(key)??'' } catch {}
      control.addEventListener('input',()=>{
        try { localStorage.setItem(key,control.value) } catch {}
      })
    }
  }
`

mkdirSync('dist/regression',{recursive:true})
writeFileSync('dist/regression/index.html','<!doctype html>'+renderToStaticMarkup(
  <html lang="zh-CN">
    <head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
      <title>内衬自动选款回归表</title><style>{css}</style>
    </head>
    <body><main><RegressionTable/></main><script dangerouslySetInnerHTML={{__html:reviewScript}}/></body>
  </html>,
))
