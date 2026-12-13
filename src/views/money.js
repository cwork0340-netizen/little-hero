export function money(n) {
  return `${Math.round(n || 0).toLocaleString('zh-TW')} 元`
}
