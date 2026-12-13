// 日期一律用 'YYYY-MM-DD' 字串，以裝置當地時間計算。
// 一週從星期一開始，星期日是發薪日。

export function toDateStr(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayStr() {
  return toDateStr(new Date())
}

export function parseDate(str) {
  const [y, m, d] = str.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(str, n) {
  const d = parseDate(str)
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

// 0 = 星期一 … 6 = 星期日
export function weekdayIndex(str) {
  return (parseDate(str).getDay() + 6) % 7
}

export function isWeekend(str) {
  return weekdayIndex(str) >= 5
}

export function weekStartOf(str) {
  return addDays(str, -weekdayIndex(str))
}

export function weekDates(weekStart) {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
}

export const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']

export function formatMonthDay(str) {
  const d = parseDate(str)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function formatFull(str) {
  const d = parseDate(str)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEKDAY_LABELS[weekdayIndex(str)]}）`
}

// 回傳月曆要畫的每一週（週一開頭），每週 7 個日期字串
export function monthWeeks(year, month) {
  const first = toDateStr(new Date(year, month, 1))
  const last = toDateStr(new Date(year, month + 1, 0))
  const weeks = []
  let start = weekStartOf(first)
  while (start <= last) {
    weeks.push(weekDates(start))
    start = addDays(start, 7)
  }
  return weeks
}
