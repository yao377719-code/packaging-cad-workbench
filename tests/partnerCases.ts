import type { Size } from '../src/styles/plain'

interface PartnerCase {
  size:Size
  circular?:boolean
  expected?:string
  alternative?:string
  stopTrial?:boolean
  mount?:'D'
}
export const partnerCases:PartnerCase[]=[
  {size:[95,75,137],expected:'2 个半圆＋下压条'},
  {size:[60,60,134],expected:'挖孔＋下压条',mount:'D'},
  {size:[88,72,140],expected:'大扣位＋下压条'},
  {size:[80,72,140],expected:'下压条',alternative:'大扣位＋下压条'},
  {size:[46,56,34],expected:'挖孔＋抬高'},
  {size:[90,70,147],expected:'大扣位'},
  {size:[95,50,137],expected:'下压条',alternative:'大扣位＋下压条',stopTrial:true},
  {size:[60,60,137],circular:true,expected:'挖孔＋下压条',alternative:'三面折＋下压条'},
  {size:[70,70,137],circular:true,expected:'大扣位＋下压条'},
  {size:[30,30,100],circular:true,expected:'挖孔＋抬高'},
]
