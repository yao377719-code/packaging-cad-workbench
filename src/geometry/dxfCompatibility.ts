type Tag = [code:number,value:string | number]
type Record = Tag[]

const tagValue=(record:Record,code:number)=>record.find(([key])=>key===code)?.[1]
const type=(record:Record)=>tagValue(record,0)
const handleCode=(record:Record)=>type(record)==='DIMSTYLE' ? 105 : 5
const handle=(record:Record)=>String(tagValue(record,handleCode(record)))
const serialize=(records:Record[])=>records.flat(2).join('\n')+'\n'
const objectClasses:Record[]=[
  ['ACDBDICTIONARYWDFLT','AcDbDictionaryWithDefault',1],
  ['ACDBPLACEHOLDER','AcDbPlaceHolder',1],
  ['LAYOUT','AcDbLayout',2],
].map(([name,className,count])=>[[0,'CLASS'],[1,name],[2,className],[3,'ObjectDBX Classes'],
  [90,0],[91,count],[280,0],[281,0]])

function parse(raw:string) {
  const values=raw.split(/\r?\n/)
  const sections=new Map<string,Record[]>()
  let records:Record[]=[]
  for (let i=0;i+1<values.length;i+=2) {
    const code=Number(values[i]),value=values[i+1]
    if (code===0 && value==='SECTION') {
      records=[]
      sections.set(values[i+3],records)
      i+=2
    } else if (code===0 && value==='EOF') break
    else if (code===0 && value==='ENDSEC') continue
    else if (code===0 || !records.length) records.push([[code,value]])
    else records.at(-1)!.push([code,value])
  }
  return sections
}

function section(name:string,records:Record[]):Record[] {
  return [[[0,'SECTION'],[2,name]],...records,[[0,'ENDSEC']]]
}

function dictionary(id:string,owner:string,entries:Record=[]):Record {
  return [[0,'DICTIONARY'],[5,id],[330,owner],[100,'AcDbDictionary'],[281,1],...entries]
}

function layout(id:string,owner:string,block:string,name:string,tab:number):Record {
  return [[0,'LAYOUT'],[5,id],[330,owner],[100,'AcDbPlotSettings'],[1,''],[4,'A3'],[6,''],
    [40,7.5],[41,20],[42,7.5],[43,20],[44,420],[45,297],[46,0],[47,0],[48,0],[49,0],
    [140,0],[141,0],[142,1],[143,1],[70,tab===0?1024:0],[72,1],[73,0],[74,5],[7,''],
    [75,16],[76,0],[77,2],[78,300],[147,1],[148,0],[149,0],
    [100,'AcDbLayout'],[1,name],[70,1],[71,tab],[10,0],[20,0],[11,420],[21,297],
    [12,0],[22,0],[32,0],[14,1e20],[24,1e20],[34,1e20],[15,-1e20],[25,-1e20],[35,-1e20],
    [146,0],[13,0],[23,0],[33,0],[16,1],[26,0],[36,0],[17,0],[27,1],[37,0],[76,1],[330,block]]
}

function setOwner(record:Record,owner:string) {
  record.find(([code])=>code===330)![1]=owner
  const layer=record.findIndex(([code])=>code===8)
  const common=record.findIndex(([code,value])=>code===100 && value==='AcDbEntity')
  // The layer belongs to AcDbEntity, ahead of the type-specific subclass.
  const layerTag:Tag=layer<0 ? [8,'0'] : record.splice(layer,1)[0]
  record.splice(common+1,0,layerTag)
}

function serialize2004(parts:Map<string,Record[]>) {
  const header=parts.get('HEADER')![0]
  const tables=parts.get('TABLES')!,blocks=parts.get('BLOCKS')!,entities=parts.get('ENTITIES')!,objects=parts.get('OBJECTS')!
  const spaceNames=['*Model_Space','*Paper_Space']
  const layouts=['Model','Layout1']
  const layoutDictionary='layout-dictionary',plotStyles='plot-styles',normalStyle='normal-plot-style'
  const spaceRecords=spaceNames.map(name=>tables.find(record=>type(record)==='BLOCK_RECORD'&&tagValue(record,2)===name)!)
  const model=handle(spaceRecords[0])
  const root=handle(objects[0])
  for (const [index,record] of spaceRecords.entries()) {
    const name=spaceNames[index]
    const layoutId='layout-'+index
    // These block record flags are from newer DXF versions.
    const flag=record.findIndex(([code])=>code===70)
    record.splice(flag,3,[340,layoutId])
    const begin=blocks.findIndex(record=>type(record)==='BLOCK'&&tagValue(record,2)===name)
    setOwner(blocks[begin],handle(record))
    setOwner(blocks[begin+1],handle(record))
    objects.push(layout(layoutId,layoutDictionary,handle(record),layouts[index],index))
  }
  objects[0].push([3,'ACAD_LAYOUT'],[350,layoutDictionary],[3,'ACAD_PLOTSTYLENAME'],[350,plotStyles])
  objects.splice(2,0,dictionary(layoutDictionary,root,[[3,'Model'],[350,'layout-0'],[3,'Layout1'],[350,'layout-1']]),
    [[0,'ACDBDICTIONARYWDFLT'],[5,plotStyles],[330,root],[100,'AcDbDictionary'],[281,1],
      [3,'Normal'],[350,normalStyle],[100,'AcDbDictionaryWithDefault'],[340,normalStyle]],
    [[0,'ACDBPLACEHOLDER'],[5,normalStyle],[330,plotStyles]])
  for (const layer of tables.filter(record=>type(record)==='LAYER')) {
    layer.find(([code])=>code===390)![1]=normalStyle
  }
  const dimStyles=tables.findIndex(record=>type(record)==='TABLE'&&tagValue(record,2)==='DIMSTYLE')
  const textStyle=tables.find(record=>type(record)==='STYLE')!
  const dimTable=tables[dimStyles]
  dimTable.find(([code])=>code===70)![1]=1
  tables.splice(dimStyles+1,0,[[0,'DIMSTYLE'],[105,'standard-dimstyle'],[330,handle(dimTable)],
    [100,'AcDbSymbolTableRecord'],[100,'AcDbDimStyleTableRecord'],[2,'Standard'],[70,0],[340,handle(textStyle)]])
  for (const entity of entities) setOwner(entity,model)

  const definitions=[...tables,...blocks,...entities,...objects].filter(record=>tagValue(record,handleCode(record))!==undefined)
  const hex=(n:number)=>n.toString(16).toUpperCase()
  const handles=new Map(definitions.map((record,index)=>[handle(record),hex(index+1)]))
  if (handles.size!==definitions.length) throw new Error('DXF 实体句柄重复。')
  const reference=(value:string|number)=>{
    if (value==='0') return value
    const id=handles.get(String(value))
    if (!id) throw new Error('DXF 存在无效句柄引用。')
    return id
  }
  for (const record of definitions) {
    for (const tag of record) {
      const [code,value]=tag
      if (code===handleCode(record) || code>=330 && code<=369 || code>=390 && code<=399) tag[1]=reference(value)
    }
  }
  header.find(([code])=>code===5)![1]=hex(handles.size+1)
  header.push([9,'$DWGCODEPAGE'],[3,'ANSI_1252'])
  parts.set('CLASSES',objectClasses)
  return serialize([...parts].flatMap(([name,records])=>section(name,records)).concat([[[0,'EOF']]]))
}

function serializeR12(parts:Map<string,Record[]>) {
  const tables:Record[]=[]
  let keep=false
  const legacy=(record:Record)=>record.filter(([code])=>code<100 && code!==5)
  for (const record of parts.get('TABLES')!) {
    if (type(record)==='TABLE') keep=['LTYPE','LAYER','STYLE'].includes(String(tagValue(record,2)))
    if (keep) tables.push(legacy(record))
  }
  const entities=parts.get('ENTITIES')!.map(legacy)
  return serialize([
    ...section('HEADER',[[[9,'$ACADVER'],[1,'AC1009'],[9,'$LUNITS'],[70,2]]]),
    ...section('TABLES',tables),...section('BLOCKS',[]),...section('ENTITIES',entities),[[0,'EOF']],
  ])
}

export function serializeCompatibleDXF(raw:string,r12:boolean) {
  const parts=parse(raw)
  return r12 ? serializeR12(parts) : serialize2004(parts)
}
