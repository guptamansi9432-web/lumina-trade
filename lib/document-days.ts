// The list is already sorted newest first, with id as a stable tie-breaker.
export function documentDays<T>(rows: T[], timestamp: (row: T) => string, timeZone: string) {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone, dateStyle: 'full' })
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const day = format.format(new Date(timestamp(row)))
    const group = groups.get(day)
    if (group) group.push(row)
    else groups.set(day, [row])
  }
  return [...groups.entries()]
}
