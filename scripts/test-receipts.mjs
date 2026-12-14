import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const { outputText } = ts.transpileModule(readFileSync('lib/receipt.ts','utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
})
const { parseReceipt } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'))

const supermarket = parseReceipt(`D MART
Avenue Supermarts Ltd
Bill No: AB/125 Date: 14/12/26
Item Description Qty MRP Rate Amount
8901234567890 RICE 2 625.00 600.00 1,200.00
Fresh Apples
0.500 kg 150.00 120.00 60.00
Total Qty 2.5
Grand Total Rs. 1,260.00
UPI 1260.00
CGST 30.00
SGST 30.00
You saved 65.00`)
assert.equal(supermarket.supplier,'DMart')
assert.equal(supermarket.reference,'AB/125')
assert.equal(supermarket.date,'2026-12-14')
assert.equal(supermarket.method,'upi')
assert.equal(supermarket.total,1260)
assert.equal(supermarket.tax,0)
assert.equal(supermarket.discount,0)
assert.deepEqual(supermarket.items, [
  {name:'RICE',code:'8901234567890',qty:2,price:600,uncertain:false},
  {name:'Fresh Apples',code:undefined,qty:0.5,price:120,uncertain:false},
])

const wholesale = parseReceipt(`Grocery Depot
Invoice #123 2026-12-01
Product MRP Qty Rate Amt
Soap 60 4 50 200
Subtotal 200
Discount 20
CGST 4.50
SGST 4.50
Delivery Charges 10
Net Amount 199`)
assert.equal(wholesale.date,'2026-12-01')
assert.equal(wholesale.supplier,'Grocery Depot')
assert.equal(wholesale.items[0].qty,4)
assert.equal(wholesale.tax,9)
assert.equal(wholesale.charges,10)
assert.equal(wholesale.discount,20)
assert.equal(wholesale.total,199)
assert.equal(wholesale.method,undefined)

const unclear = parseReceipt('Date 31/02/2025\nItem Qty Amount\nCookies 2 80\nTea 120.00\nTotal 200')
assert.equal(unclear.date,undefined)
assert.equal(unclear.items.length,2)
assert.equal(unclear.items[0].price,40)
assert.ok(unclear.items.every(row => row.uncertain))
assert.equal(parseReceipt('Invoice No 12345\nGSTIN 1234\nTotal 900').items.length,0)
const wrapped = parseReceipt('Bill Date 14-Dec-26\nDescription Qty Rate Amount\n8901234567890\nGreen Tea\n2pcs 30 60\nBill Amount 60')
assert.equal(wrapped.date,'2026-12-14')
assert.equal(wrapped.total,60)
assert.deepEqual(wrapped.items,[{name:'Green Tea',code:'8901234567890',qty:2,price:30,uncertain:false}])
assert.equal(parseReceipt('Payment Mode UPI\nItem Qty Rate Amount\nRice 2 50 100').items.length,1)
console.log('Passed bill dates, references, quantities, GST, charges and uncertain lines')
