export const POS_PATH = '/sales/new'

export function isActiveRoute(path: string, href: string) {
  if (path === POS_PATH) return href === POS_PATH
  return path === href || path.startsWith(href + '/')
}
