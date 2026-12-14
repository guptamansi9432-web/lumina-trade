import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

// Run the same dependency-free module that the browser uses on supported Node releases.
const { outputText } = ts.transpileModule(readFileSync('lib/invoice.ts','utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
})
const { invoiceTotals, invoiceSubtotal } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'))
const rows = [{qty:'0.5',price:'200'}, {qty:'2',price:'50'}]
const input = { rows, discount:'20', taxEnabled:true, taxRate:5, availableAdvance:40,
  useAdvance:'80', addAdvance:'25', customer:true, status:'partial', partial:'100' }
assert.deepEqual(invoiceTotals(input), {subtotal:200,disc:20,tax:9,total:189,maxUseAdvance:40,
  advUsed:40,advAdded:25,netPayable:149,paid:100,outstanding:49})
assert.equal(invoiceTotals({...input,initial:{subtotal:200,discount:20,tax:6}}).tax,6)
assert.equal(invoiceTotals({...input,charges:'12',status:'paid'}).outstanding,0)
assert.equal(invoiceTotals({...input,customer:false,availableAdvance:0}).advAdded,0)
assert.equal(invoiceSubtotal([{qty:'0.125',price:'0.04'}]),0.01)
assert.equal(invoiceTotals({...input,taxOverride:0}).total,180)
console.log('Passed invoice totals, advance limits, historical tax and fractional quantities')
