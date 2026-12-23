// 帳本：所有跟錢有關的動作都記成一行，只往下加、不改不擦。
//
// 同步時兩台裝置的帳本「合起來」（同一行只留一份），誰都蓋不掉誰。
// 畫面上看到的狀態（等確認、已確認、獎勵、結算、存錢筒）全部從帳本一行一行算出來。
//
// 每一行：
//   id       這一行的編號（全家唯一）
//   at       記下的時間（ISO 字串，裝置的時鐘）
//   type     動作，見下面 KINDS
//   childId  哪個孩子
//   date     哪一天的事（'YYYY-MM-DD'；結算、存錢筒這類沒有）
//   by       誰按的（孩子名字或家長名字）
//   role     'child' | 'parent'
//   device   '平板' | '手機' | '電腦'
//   其他欄位依動作而定
import { approvePatch, dayTotals, weekSummary } from './ledger.js'
import { weekStartOf } from './date.js'

export const KINDS = {
  tick: '打勾',        // { taskId, label, time }
  untick: '取消打勾',  // { taskId, label, tickId }  tickId：取消的是哪一次打勾
  approve: '確認',     // { taskId, label, actualTime, pay?, note? }
  reject: '退回',      // { taskId, label, tickId }
  pick: '加入自選',    // { task }
  extra: '加臨時任務', // { task }
  remove: '拿掉任務',  // { taskId, label }
  bonus: '爸媽獎勵',   // { amount, reason }
  unbonus: '取消獎勵', // { bonusId, amount, reason }
  pay: '結算',         // { weekStart, saved, fromPiggy, slip, covered }  covered：結算時算進去的那幾行
  piggy: '存錢筒',     // { amount }  直接改成這個金額
  open: '存錢筒原有',  // { amount }  舊資料轉過來時存錢筒裡原本的錢（加上去）
  goal: '完成目標',    // { label, amount }
}

let counter = 0
export function entryId() {
  counter = (counter + 1) % 1000
  return `${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 7)}`
}

// 這台裝置的名字：家長在「同步」頁取的名字（只存在這台，不會同步）
const DEVICE_KEY = 'little-hero-device'

export function savedDeviceName() {
  try {
    return (localStorage.getItem(DEVICE_KEY) || '').trim()
  } catch {
    return ''
  }
}

export function setDeviceName(name) {
  try {
    if (name) localStorage.setItem(DEVICE_KEY, name.trim().slice(0, 20))
    else localStorage.removeItem(DEVICE_KEY)
  } catch {
    // 忽略
  }
}

// 沒取名字時用猜的：先看螢幕大小（短邊 600 以上算平板），再看瀏覽器自報的身分
export function guessDevice() {
  if (typeof navigator === 'undefined') return '電腦'
  const ua = navigator.userAgent || ''
  const touch = navigator.maxTouchPoints > 0 || /iPhone|iPad|Android/i.test(ua)
  const short = typeof screen !== 'undefined' ? Math.min(screen.width, screen.height) : 0
  if (/iPad|Tablet/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 0)) return '平板'
  if (touch && short >= 600) return '平板'
  if (touch) return '手機'
  return '電腦'
}

export function deviceName() {
  return savedDeviceName() || guessDevice()
}

export function makeEntry(type, fields, who = {}) {
  return {
    id: entryId(),
    at: new Date().toISOString(),
    type,
    by: who.name || '',
    role: who.role || 'parent',
    device: deviceName(),
    ...fields,
  }
}

// 兩本帳合起來：同一行（同編號）只留一份，照時間排好
export function unionBook(a = [], b = []) {
  const seen = new Map()
  for (const entry of a) seen.set(entry.id, entry)
  for (const entry of b) if (!seen.has(entry.id)) seen.set(entry.id, entry)
  return sortBook([...seen.values()])
}

export function sortBook(entries) {
  return [...entries].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}

export function isValidEntry(entry) {
  return Boolean(entry && typeof entry === 'object' && typeof entry.id === 'string' && typeof entry.at === 'string' && KINDS[entry.type])
}

function cloneDay(day) {
  return { ...day, tasks: (day?.tasks || []).map((task) => ({ ...task, status: 'todo' })), bonuses: [] }
}

const TASK_TYPES = new Set(['tick', 'untick', 'approve', 'reject', 'pick', 'extra', 'remove', 'bonus', 'unbonus'])
const isTaskEntry = (entry) => Boolean(entry.date) && TASK_TYPES.has(entry.type)

// 從帳本算出孩子現在的樣子（跟以前的資料長得一樣，畫面不用改）
export function deriveChild(child, book) {
  const days = {}
  for (const [date, day] of Object.entries(child.days || {})) days[date] = cloneDay(day)
  const dayOf = (date) => {
    if (!days[date]) days[date] = { tasks: [], bonuses: [] }
    return days[date]
  }
  const payslips = []
  const goalsDone = []
  let saved = 0
  const mine = sortBook(book.filter((entry) => entry.childId === child.id))

  // 先看完整本：哪幾週結算了（每週只算第一次）、哪幾次打勾被退回或取消
  const closed = new Map()
  const cancelledTicks = new Set()
  for (const entry of mine) {
    if (entry.type === 'pay' && !closed.has(entry.weekStart)) {
      closed.set(entry.weekStart, { entry, covered: Array.isArray(entry.covered) ? new Set(entry.covered) : null })
    }
    if ((entry.type === 'reject' || entry.type === 'untick') && entry.tickId) cancelledTicks.add(entry.tickId)
  }
  // 已經結算的那一週帳就關了：只算結算時算進去的那幾行（較舊的結算沒有這份清單，就看時間）
  const countsInClosedWeek = (entry) => {
    const pay = closed.get(weekStartOf(entry.date))
    if (!pay) return true
    return pay.covered ? pay.covered.has(entry.id) : entry.at <= pay.entry.at
  }

  for (const entry of mine) {
    if (isTaskEntry(entry) && !countsInClosedWeek(entry)) continue
    const day = entry.date ? dayOf(entry.date) : null
    const task = entry.taskId && day ? day.tasks.find((t) => t.id === entry.taskId) : null
    switch (entry.type) {
      case 'tick':
        // 被退回或取消的那一次打勾不算，不管各台時鐘先後
        if (task && task.status === 'todo' && !cancelledTicks.has(entry.id)) {
          Object.assign(task, { status: 'pending', tickedAt: entry.time || '', tickedBy: entry.by, tickId: entry.id })
        }
        break
      case 'untick':
      case 'reject':
        // 有 tickId 的已經在上面處理；舊紀錄沒有，照順序退回
        if (!entry.tickId && task && task.status === 'pending') Object.assign(task, { status: 'todo', tickedAt: '' })
        break
      case 'approve':
        // 不管順序先後（各台時鐘可能差一點），確認一定算數
        if (task && task.status !== 'approved') {
          const adjust = Number.isFinite(entry.pay) ? { pay: entry.pay, note: entry.note } : {}
          const patch = approvePatch(task, entry.actualTime || '', adjust)
          // 確認當下算好的金額記在帳本裡，以後規則改了也不會動到舊紀錄
          if (Number.isFinite(entry.earned)) Object.assign(patch, { earned: entry.earned, fine: Math.max(0, (patch.pay ?? task.pay) - entry.earned) })
          Object.assign(task, patch, { approvedBy: entry.by })
        }
        break
      case 'pick':
      case 'extra':
        if (day && entry.task && !day.tasks.some((t) => t.id === entry.task.id)) day.tasks.push({ ...entry.task, status: 'todo' })
        break
      case 'remove':
        if (day) day.tasks = day.tasks.filter((t) => t.id !== entry.taskId || t.status === 'approved')
        break
      case 'bonus':
        if (day) day.bonuses.push({ id: entry.id, amount: entry.amount, reason: entry.reason || '', by: entry.by, at: entry.at })
        break
      case 'unbonus':
        if (day) day.bonuses = day.bonuses.filter((b) => b.id !== entry.bonusId)
        break
      case 'pay':
        if (closed.get(entry.weekStart).entry === entry) {
          payslips.push({ ...entry.slip, id: entry.id, saved: entry.saved || 0, fromPiggy: entry.fromPiggy || 0, paidBy: entry.by })
          saved = saved + (entry.saved || 0) - (entry.fromPiggy || 0)
        }
        break
      case 'piggy':
        saved = Math.max(0, Math.round(entry.amount) || 0)
        break
      case 'open':
        saved += Math.round(entry.amount) || 0
        break
      case 'goal':
        saved = Math.max(0, saved - (entry.amount || 0))
        goalsDone.push({ label: entry.label, amount: entry.amount, date: entry.at.slice(0, 10) })
        break
      default:
        break
    }
  }
  return { ...child, days, payslips, saved: Math.max(0, saved), goalsDone }
}

export function deriveState(state) {
  const book = state.book || []
  return { ...state, children: state.children.map((child) => deriveChild(child, book)) }
}

// ── 給畫面用：把一行帳翻成一句話 ──
const money = (n) => `${n} 元`

export function describeEntry(entry) {
  const label = entry.label || entry.task?.label || ''
  switch (entry.type) {
    case 'tick':
      return `${entry.punch ? '打卡' : '做完打勾'}：${label}`
    case 'untick':
      return `取消打勾：${label}`
    case 'approve': {
      const parts = [`確認：${label}`]
      if (entry.actualTime) parts.push(`實際 ${entry.actualTime}`)
      if (Number.isFinite(entry.pay)) parts.push(`這次給 ${money(entry.pay)}${entry.note ? `（${entry.note}）` : ''}`)
      if (Number.isFinite(entry.earned)) parts.push(`實拿 ${money(entry.earned)}`)
      return parts.join('，')
    }
    case 'reject':
      return `退回：${label}`
    case 'pick':
      return `加入自選：${label}（${money(entry.task?.pay ?? 0)}）`
    case 'extra':
      return `加臨時任務：${label}（${money(entry.task?.pay ?? 0)}）`
    case 'remove':
      return `拿掉任務：${label}`
    case 'bonus':
      return `爸媽獎勵 +${money(entry.amount)}${entry.reason ? `：${entry.reason}` : ''}`
    case 'unbonus':
      return `取消獎勵 ${money(entry.amount)}${entry.reason ? `：${entry.reason}` : ''}`
    case 'pay': {
      const total = entry.slip?.total ?? 0
      const head = total >= 0 ? `結算發薪 ${money(total)}` : `結算罰金 ${money(-total)}`
      const tail = entry.saved ? `，存進存錢筒 ${money(entry.saved)}` : entry.fromPiggy ? `，從存錢筒扣 ${money(entry.fromPiggy)}` : ''
      return head + tail
    }
    case 'piggy':
      return `存錢筒改成 ${money(entry.amount)}`
    case 'open':
      return `存錢筒原有 ${money(entry.amount)}`
    case 'goal':
      return `完成存錢目標：${entry.label}（花掉 ${money(entry.amount)}）`
    default:
      return KINDS[entry.type] || entry.type
  }
}

export function whoText(entry) {
  if (entry.role === 'system') return '舊紀錄'
  return [entry.by || (entry.role === 'child' ? '孩子' : '家長'), entry.device].filter(Boolean).join('・')
}

export function entryTime(entry) {
  const d = new Date(entry.at)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function entryDate(entry) {
  if (entry.date) return entry.date
  if (entry.type === 'open') return ''
  const d = new Date(entry.at)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// 某個孩子某一天的帳（月曆點那天用）
export function entriesOfDay(book, childId, date) {
  return book.filter((entry) => entry.childId === childId && entryDate(entry) === date)
}

// ── 舊資料（第 8 版）轉成帳本 ──
// 每一行的編號用固定規則產生，兩台裝置各自轉換，合起來也不會重複
const localIso = (date, hhmm) => {
  const d = new Date(`${date}T${hhmm}:00`)
  return Number.isNaN(d.getTime()) ? `${date}T12:00:00.000Z` : d.toISOString()
}

export function migrateChildToBook(child) {
  const book = []
  const sys = (id, at, type, fields) => book.push({ id, at, type, childId: child.id, by: '', role: 'system', device: '', ...fields })
  const days = {}
  for (const [date, day] of Object.entries(child.days || {})) {
    const skeleton = []
    for (const task of day?.tasks || []) {
      const base = { ...task }
      if (Number.isFinite(task.originalPay)) base.pay = task.originalPay
      for (const key of ['status', 'tickedAt', 'actualTime', 'lateMinutes', 'fine', 'earned', 'originalPay', 'adjustNote']) delete base[key]
      const start = localIso(date, '00:00')
      const atTime = (hhmm) => localIso(date, /^\d{2}:\d{2}$/.test(hhmm || '') ? hhmm : '12:00')
      if (task.extra) sys(`m-add-${task.id}`, start, task.menuId ? 'pick' : 'extra', { date, task: base })
      else skeleton.push(base)
      if (task.status === 'pending' || task.status === 'approved') {
        sys(`m-tick-${task.id}`, atTime(task.tickedAt), 'tick', { date, taskId: task.id, label: task.label, time: task.tickedAt || '', punch: Boolean(task.deadline) })
      }
      if (task.status === 'approved') {
        const fields = { date, taskId: task.id, label: task.label, actualTime: task.actualTime || '', earned: task.earned }
        if (Number.isFinite(task.originalPay) && task.originalPay !== task.pay) Object.assign(fields, { pay: task.pay, note: task.adjustNote || '' })
        sys(`m-ok-${task.id}`, localIso(date, '23:58'), 'approve', fields)
      }
    }
    days[date] = { tasks: skeleton }
    for (const bonus of day?.bonuses || []) {
      sys(`m-bonus-${bonus.id}`, bonus.at || localIso(date, '12:00'), 'bonus', { date, amount: bonus.amount, reason: bonus.reason || '', by: bonus.by || '' })
    }
  }
  for (const slip of child.payslips || []) {
    sys(`m-pay-${child.id}-${slip.weekStart}`, localIso(slip.weekEnd || slip.weekStart, '23:59'), 'pay', {
      weekStart: slip.weekStart, saved: slip.saved || 0, fromPiggy: slip.fromPiggy || 0, slip, by: slip.paidBy || '',
    })
  }
  ;(child.goalsDone || []).forEach((goal, i) => {
    sys(`m-goal-${child.id}-${i}`, localIso(goal.date || '2000-01-01', '23:59'), 'goal', { label: goal.label, amount: goal.amount })
  })
  // 存錢筒：舊資料的金額 = 原有 + 各週存進去 − 從存錢筒扣 − 完成目標花掉
  const moved = (child.payslips || []).reduce((sum, slip) => sum + (slip.saved || 0) - (slip.fromPiggy || 0), 0)
  const spent = (child.goalsDone || []).reduce((sum, goal) => sum + (goal.amount || 0), 0)
  const opening = (child.saved || 0) - moved + spent
  if (opening) sys(`m-open-${child.id}`, '2000-01-01T00:00:00.000Z', 'open', { amount: opening })
  return { child: { ...child, days, payslips: [], saved: 0, goalsDone: [] }, book }
}

// 結算時存下當週的明細（之後就算改了任務設定，薪水單也不會變）
export function makePaySlipEntry(child, weekStart, { saved = 0, fromPiggy = 0 }, who, book = []) {
  const week = weekSummary(child, weekStart)
  const covered = book
    .filter((entry) => entry.childId === child.id && isTaskEntry(entry) && weekStartOf(entry.date) === weekStart)
    .map((entry) => entry.id)
  const slip = {
    weekStart: week.weekStart, weekEnd: week.weekEnd, total: week.total, base: week.base, fines: week.fines,
    bonus: week.bonus, bonuses: week.bonuses, items: week.items, paidAt: new Date().toISOString().slice(0, 10),
  }
  return makeEntry('pay', { childId: child.id, weekStart, saved, fromPiggy, slip, covered }, who)
}

export { dayTotals }

// ── 匯出成表格檔（CSV，Google 試算表、Excel 都能直接打開）──
function amountOf(entry) {
  switch (entry.type) {
    case 'approve': return Number.isFinite(entry.earned) ? entry.earned : ''
    case 'bonus': return entry.amount
    case 'unbonus': return -entry.amount
    case 'pay': return entry.slip?.total ?? ''
    case 'piggy': case 'open': return entry.amount
    case 'goal': return -entry.amount
    default: return ''
  }
}

export function bookToCsv(entries) {
  const cell = (v) => {
    const text = String(v ?? '')
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const rows = [['日期', '時間', '誰', '裝置', '動作', '內容', '金額（元）']]
  for (const entry of sortBook(entries)) {
    rows.push([
      entryDate(entry),
      entry.role === 'system' ? (entry.time || '') : entryTime(entry),
      entry.role === 'system' ? '舊紀錄' : entry.by,
      entry.device || '',
      KINDS[entry.type] || entry.type,
      describeEntry(entry),
      amountOf(entry),
    ])
  }
  // 開頭加 BOM，中文才不會變亂碼
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n')
}
