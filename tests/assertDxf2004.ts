import assert from 'node:assert/strict'

type Tag = [number,string]
type Record = Tag[]
const get=(record:Record,code:number)=>record.find(([key])=>key===code)?.[1]
const kind=(record:Record)=>get(record,0)
const has=(record:Record,code:number,value:string)=>record.some(([key,text])=>key===code && text===value)

export function assertDxf2004(data:string) {
  const tokens=data.trimEnd().split(/\r?\n/)
  assert.equal(tokens.length%2,0)
  const sections=new Map<string,Record[]>()
  let records:Record[]=[]
  for (let i=0;i<tokens.length;i+=2) {
    const code=Number(tokens[i]),value=tokens[i+1]
    if (code===0 && value==='SECTION') {
      assert.equal(tokens[i+2],'2')
      records=[]
      sections.set(tokens[i+3],records)
      i+=2
    } else if (code===0 && (value==='ENDSEC' || value==='EOF')) continue
    else if (code===0 || !records.length) records.push([[code,value]])
    else records.at(-1)!.push([code,value])
  }
  const header=sections.get('HEADER')![0]
  const headerValue=(variable:string)=>header[header.findIndex(([,value])=>value===variable)+1][1]
  assert.equal(headerValue('$ACADVER'),'AC1018')
  assert.equal(headerValue('$INSUNITS'),'4')
  const seed=Number.parseInt(headerValue('$HANDSEED'),16)
  const tables=sections.get('TABLES')!,blocks=sections.get('BLOCKS')!,entities=sections.get('ENTITIES')!,objects=sections.get('OBJECTS')!
  const byHandle=new Map<string,Record>()
  let previous=0
  for (const record of [...tables,...blocks,...entities,...objects]) {
    const id=get(record,kind(record)==='DIMSTYLE'?105:5)
    if (id===undefined) continue
    const num=Number.parseInt(id,16)
    assert.match(id,/^[0-9A-F]+$/)
    assert.ok(num>previous && num<seed && !byHandle.has(id),id)
    byHandle.set(id,record)
    previous=num
  }
  for (const record of byHandle.values()) for (const [code,value] of record) {
    if (code>=330 && code<=369 || code>=390 && code<=399) assert.ok(value==='0'||byHandle.has(value),value)
  }
  const required=['VPORT','LTYPE','LAYER','STYLE','VIEW','UCS','APPID','DIMSTYLE','BLOCK_RECORD']
  const names=tables.filter(record=>kind(record)==='TABLE').map(record=>get(record,2))
  assert.deepEqual(new Set(names),new Set(required))
  const owner=get(tables.find(record=>kind(record)==='TABLE'&&get(record,2)==='BLOCK_RECORD')!,5)
  const space=(name:string)=>tables.find(record=>kind(record)==='BLOCK_RECORD'&&get(record,2)===name)!
  const model=get(space('*Model_Space'),5)
  for (const name of ['*Model_Space','*Paper_Space']) {
    const entry=space(name)
    assert.equal(get(entry,330),owner)
    const id=get(entry,5),layout=byHandle.get(get(entry,340)!)!
    assert.equal(kind(layout),'LAYOUT')
    assert.ok(has(layout,330,id!))
    const index=blocks.findIndex(record=>kind(record)==='BLOCK'&&get(record,2)===name)
    for (const [record,subclass] of [[blocks[index],'AcDbBlockBegin'],[blocks[index+1],'AcDbBlockEnd']] as const) {
      assert.equal(get(record,330),id)
      assert.ok(has(record,100,'AcDbEntity')&&has(record,100,subclass)&&has(record,8,'0'))
    }
  }
  const subclasses={LINE:'AcDbLine',ARC:'AcDbArc',CIRCLE:'AcDbCircle',TEXT:'AcDbText'} as const
  for (const entity of entities) {
    assert.equal(get(entity,330),model)
    assert.equal(byHandle.get(get(entity,5)!),entity)
    assert.ok(has(entity,100,'AcDbEntity')&&has(entity,100,subclasses[kind(entity) as keyof typeof subclasses]))
    assert.ok(entity.findIndex(([code])=>code===8)>entity.findIndex(([,value])=>value==='AcDbEntity'))
  }
  const root=objects[0]
  assert.equal(kind(root),'DICTIONARY')
  assert.equal(get(root,330),'0')
  for (const name of ['ACAD_GROUP','ACAD_LAYOUT']) {
    const pointer=root[root.findIndex(([code,value])=>code===3&&value===name)+1][1]
    const child=byHandle.get(pointer)!
    assert.equal(kind(child),'DICTIONARY')
    assert.equal(get(child,330),get(root,5))
  }
}
