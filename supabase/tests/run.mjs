import fs from 'node:fs'
import { migratedDatabase } from '../../scripts/test-db.mjs'
const db = await migratedDatabase()
// A fresh database per run, with only the Supabase services used by these migrations stubbed.
try {
  for (const dir of ['supabase/tests']) {
    for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.sql')).sort()) {
      const path = dir + '/' + file
      try {
        await db.exec(fs.readFileSync(path, 'utf8'))
        console.log('Passed', path)
      } catch (error) {
        console.error(path, error.message, error.where, error.detail)
        process.exitCode = 1
        throw new Error('Database checks failed')
      }
    }
  }
} finally {
  await db.close()
}
