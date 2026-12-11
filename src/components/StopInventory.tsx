import type { StopInventory as Stop } from '../geometry/auditStops'
import type { Point } from '../geometry/types'

const point=([x,y]:Point)=>`(${Number(x.toFixed(3))}, ${Number(y.toFixed(3))})`

export function StopInventory({stops}:{stops:Stop[]}) {
  return <details className="stop-inventory">
    <summary>扣位线条清单（mm）</summary>
    {stops.map((stop,index)=><div className="stop-entities" key={index}>
      <table>
        <caption>扣位 {index+1} · 底距 {Number(stop.bottomClearance.toFixed(3))} mm · 高 {Number(stop.height.toFixed(3))} mm
          {stop.panelWidths && <>
            {' · 左片 '}{Number(stop.panelWidths.left.toFixed(3))} mm · 右片 {Number(stop.panelWidths.right.toFixed(3))} mm
            {stop.placementNote && ` · ${stop.placementNote}`}
          </>}
        </caption>
        <thead><tr><th>线条</th><th>起点</th><th>终点</th><th>长度</th><th>最大端点差</th></tr></thead>
        <tbody>{stop.lines.map(({kind,role,a,b,deviation},i)=><tr key={i}>
          <td>{kind} · {role}</td><td>{point(a)}</td><td>{point(b)}</td>
          <td>{Math.hypot(b[0]-a[0],b[1]-a[1]).toFixed(3)}</td><td>{deviation?.toFixed(3) ?? '—'}</td>
        </tr>)}</tbody>
      </table>
    </div>)}
  </details>
}
