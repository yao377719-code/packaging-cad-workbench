import Drawing from 'dxf-writer'
import type { DielineLayout } from './types'
import type { Arc } from '../styles/plain'
import { serializeCompatibleDXF } from './dxfCompatibility'

export const drawingWarning = '测试图纸，禁止直接投产'

/** Adapted from PackBox Studio. This layout already uses CAD's Y-up coordinates. */
export function generateDielineDXF(layout: DielineLayout, arcs: Arc[], version:'AC1018'|'AC1009'='AC1018'): string {
  // dxf-writer accepts string header values, but its declaration only lists numbers.
  const drawing = new Drawing() as Drawing & {header(variable:'ACADVER',values:[1,string][]):Drawing}
  drawing.header('ACADVER', [[1, 'AC1018']])
  drawing.setUnits('Millimeters')
  drawing.addLayer('CUT', Drawing.ACI.WHITE, 'CONTINUOUS')
  drawing.addLayer('FOLD', Drawing.ACI.GREEN, 'CONTINUOUS')
  drawing.addLayer('NOTICE', Drawing.ACI.YELLOW, 'CONTINUOUS')
  drawing.setActiveLayer('CUT')
  for (const path of layout.cutOutline) {
    for (let i = 1; i < path.length; i++) drawing.drawLine(...path[i - 1], ...path[i])
  }
  for (const { center, radius, start, end } of arcs) {
    if (end - start === 360) drawing.drawCircle(...center, radius)
    else drawing.drawArc(...center, radius, start % 360, end % 360)
  }
  drawing.setActiveLayer('FOLD')
  for (const { a, b } of layout.foldLines) drawing.drawLine(...a, ...b)
  if (layout.reverseFolds?.length) {
    drawing.addLayer('REVERSE', Drawing.ACI.YELLOW, 'CONTINUOUS')
    drawing.setActiveLayer('REVERSE')
    for (const { a, b } of layout.reverseFolds) drawing.drawLine(...a, ...b)
  }
  drawing.setActiveLayer('NOTICE')
  const label = [...drawingWarning].map(char => {
    const hex = char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')
    return '\\U+' + hex
  }).join('')
  drawing.drawText(5, layout.bounds.height + 14, 4, 0, label)
  drawing.drawText(5, layout.bounds.height + 6, 3, 0, 'TEST DRAWING - DO NOT USE FOR PRODUCTION')
  return serializeCompatibleDXF(drawing.toDxfString(),version==='AC1009')
}
