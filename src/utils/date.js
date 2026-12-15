// 日期一律用 'YYYY-MM-DD' 字串，以裝置當地時間計算。
// 一週從星期日開始，星期六是結算（發薪）日。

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

// 0 = 星期日、1 = 星期一 … 6 = 星期六
export function dayOfWeek(str) {
  return parseDate(str).getDay()
}

export function weekStartOf(str) {
  return addDays(str, -dayOfWeek(str))
}

export function weekDates(weekStart) {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
}

// 依 getDay() 順序：日、一 … 六
export const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六']

export function formatMonthDay(str) {
  const d = parseDate(str)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function formatFull(str) {
  const d = parseDate(str)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEKDAY_LABELS[dayOfWeek(str)]}）`
}

// 回傳月曆要畫的每一週（週日開頭），每週 7 個日期字串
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

// 'HH:MM' -> 從午夜起算的分鐘數；格式不對回傳 null
export function timeToMinutes(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text || '')
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}
