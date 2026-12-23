// 薪水帳本的計算規則（不碰畫面，只算資料）
//
// 任務狀態：
//   todo     還沒做
//   pending  孩子打勾了，等家長確認
//   approved 家長確認過，算錢
//
// 有期限的任務，家長確認時填「實際完成時間」：
//   遲到分鐘 = 實際時間 − 期限
//   扣款     = 無條件進位(遲到分鐘 ÷ 每幾分鐘) × 每次扣幾元
//   實拿     = 價錢 − 扣款（可以是負數，負數就是罰金）
import { MENU_DAILY_CAP, newId } from '../data/tasks.js'
import { addDays, dayOfWeek, timeToMinutes, todayStr, weekDates, weekStartOf } from './date.js'

// 常態任務產生的當天任務，編號固定是「日期＋任務」，每台裝置算出來都一樣
function taskFromJob(job, date) {
  return {
    id: `${date}-j${job.id}`,
    jobId: job.id,
    icon: job.icon,
    label: job.label,
    hint: job.hint || '',
    pay: job.pay,
    deadline: job.deadline || '',
    lateStep: job.lateStep || 5,
    lateFine: job.lateFine || 0,
    status: 'todo',
    extra: false,
  }
}

export function makeExtraTask({ icon, label, hint = '', pay, deadline = '', lateStep = 5, lateFine = 0 }) {
  return { id: newId(), jobId: null, icon, label, hint, pay, deadline, lateStep, lateFine, status: 'todo', extra: true }
}

// 孩子從自選菜單挑的任務；menuPay 記下點的時候的原價，用來算每天 20 元上限
export function makeMenuTask(item) {
  return {
    id: newId(), jobId: null, menuId: item.id, icon: item.icon, label: item.label, hint: '',
    pay: item.pay, menuPay: item.pay, deadline: '', lateStep: 5, lateFine: 0, status: 'todo', extra: true,
  }
}

// 今天自選已經用掉多少額度、還剩多少
export function menuQuota(day) {
  const used = (day?.tasks || []).filter((task) => task.menuId).reduce((sum, task) => sum + (task.menuPay ?? task.pay), 0)
  return { used, left: Math.max(0, MENU_DAILY_CAP - used), cap: MENU_DAILY_CAP }
}

// 這項菜單今天能不能點：沒點過、而且不會超過上限
export function canPickMenu(day, item) {
  if ((day?.tasks || []).some((task) => task.menuId === item.id)) return false
  return item.pay <= menuQuota(day).left
}

export function makeBonus({ amount, reason }, by) {
  return { id: newId(), amount, reason: reason || '', by: by || '', at: new Date().toISOString() }
}

export function jobsForDate(child, date) {
  const dow = dayOfWeek(date)
  return child.jobs.filter((job) => job.days.includes(dow))
}

// 當天第一次打開時，依固定任務產生當天的清單
export function ensureDay(child, date = todayStr()) {
  if (child.days[date]) return child
  const tasks = jobsForDate(child, date).map((job) => taskFromJob(job, date))
  return { ...child, days: { ...child.days, [date]: { tasks } } }
}

// 家長改了固定任務後，讓「今天」跟著更新（孩子已經打勾的不動）
//   statusOf(taskId) 回傳帳本算出來的狀態
export function syncDayWithTemplate(child, date = todayStr(), statusOf = () => 'todo', locked = false) {
  const day = child.days[date]
  if (!day || locked) return child
  const jobs = jobsForDate(child, date)
  const jobIds = new Set(jobs.map((job) => job.id))
  const started = (task) => statusOf(task.id) !== 'todo'
  const kept = day.tasks.filter((task) => started(task) || jobIds.has(task.jobId))
  const updated = kept.map((task) => {
    if (started(task)) return task
    const job = jobs.find((item) => item.id === task.jobId)
    return job ? { ...taskFromJob(job, date), id: task.id } : task
  })
  const existing = new Set(updated.map((task) => task.jobId))
  const added = jobs.filter((job) => !existing.has(job.id)).map((job) => taskFromJob(job, date))
  const ordered = [
    ...jobs.map((job) => updated.find((task) => task.jobId === job.id) || added.find((task) => task.jobId === job.id)).filter(Boolean),
    ...updated.filter((task) => !jobIds.has(task.jobId)),
  ]
  return { ...child, days: { ...child.days, [date]: { ...day, tasks: ordered } } }
}

export function updateTask(child, date, taskId, patch) {
  const day = child.days[date]
  if (!day) return child
  const tasks = day.tasks.map((task) => (task.id === taskId ? { ...task, ...patch } : task))
  return { ...child, days: { ...child.days, [date]: { ...day, tasks } } }
}

// 依實際完成時間算遲到與扣款；沒填時間或沒有期限就當作準時
export function lateResult(task, actualTime) {
  const deadline = timeToMinutes(task.deadline)
  const actual = timeToMinutes(actualTime)
  if (deadline === null || actual === null || actual <= deadline) {
    return { lateMinutes: 0, fine: 0, earned: task.pay }
  }
  const lateMinutes = actual - deadline
  const step = Math.max(1, task.lateStep || 1)
  // 滿一格才扣：期限 07:40、每 5 分鐘 → 07:44 不扣，07:45 扣一格
  const fine = Math.floor(lateMinutes / step) * (task.lateFine || 0)
  return { lateMinutes, fine, earned: task.pay - fine }
}

// 確認任務：寫入實際時間與實拿金額
//   pay  家長確認時改的價錢（不填就用原價）；遲到扣款會用新價錢去扣
//   note 改價錢的原因
export function approvePatch(task, actualTime = '', { pay, note } = {}) {
  const changed = Number.isFinite(pay) && pay !== task.pay
  const priced = changed ? { ...task, pay } : task
  const patch = { status: 'approved', actualTime: actualTime || '', ...lateResult(priced, actualTime) }
  if (changed) {
    patch.pay = pay
    patch.originalPay = task.pay
    patch.adjustNote = (note || '').trim()
  }
  return patch
}

// 家長改過價錢的說明，例如「爸媽加碼：原本 5 元・今天跑了兩圈」
export function adjustText(task) {
  if (!Number.isFinite(task.originalPay) || task.originalPay === task.pay) return ''
  const head = task.pay > task.originalPay ? '爸媽加碼' : '爸媽調整'
  return `${head}：原本 ${task.originalPay} 元${task.adjustNote ? `・${task.adjustNote}` : ''}`
}

// 遲到的說明一律寫「實拿」，跟真正算進去的錢一致
export function lateText(lateMinutes, earned) {
  return `遲到 ${lateMinutes} 分鐘，實拿 ${earned} 元`
}

export function earnedOf(task) {
  return Number.isFinite(task.earned) ? task.earned : task.pay
}

export function dayTotals(day) {
  const tasks = day?.tasks || []
  let approved = 0
  let pending = 0
  let pendingCount = 0
  let doneCount = 0
  for (const task of tasks) {
    if (task.status === 'approved') {
      approved += earnedOf(task)
      doneCount += 1
    } else if (task.status === 'pending') {
      pending += task.pay
      pendingCount += 1
      doneCount += 1
    }
  }
  const bonuses = day?.bonuses || []
  const bonus = bonuses.reduce((sum, b) => sum + b.amount, 0)
  // approved 只算任務；all 是任務加爸媽獎勵
  return { approved, pending, pendingCount, doneCount, total: tasks.length, bonus, bonuses, all: approved + bonus }
}

export function findPayslip(child, weekStart) {
  return child.payslips.find((slip) => slip.weekStart === weekStart) || null
}

export function isWeekPaid(child, weekStart) {
  return Boolean(findPayslip(child, weekStart))
}

export function weekSummary(child, weekStart) {
  const dates = weekDates(weekStart)
  const items = new Map()
  let total = 0
  let base = 0
  let fines = 0
  let pending = 0
  let pendingCount = 0
  let bonus = 0
  const bonuses = []
  for (const date of dates) {
    for (const b of child.days[date]?.bonuses || []) {
      bonus += b.amount
      bonuses.push({ ...b, date })
    }
    for (const task of child.days[date]?.tasks || []) {
      if (task.status === 'pending') {
        pending += task.pay
        pendingCount += 1
      }
      if (task.status !== 'approved') continue
      const earned = earnedOf(task)
      const fine = task.fine || 0
      total += earned
      base += task.pay
      fines += fine
      const key = `${task.label}|${task.pay}`
      const item = items.get(key) || { label: task.label, pay: task.pay, count: 0, base: 0, fine: 0, lateCount: 0, subtotal: 0 }
      item.count += 1
      item.base += task.pay
      item.fine += fine
      if (fine > 0) item.lateCount += 1
      item.subtotal += earned
      items.set(key, item)
    }
  }
  return {
    weekStart,
    weekEnd: addDays(weekStart, 6),
    dates,
    total: total + bonus,
    taskTotal: total,
    bonus,
    bonuses,
    base,
    fines,
    pending,
    pendingCount,
    items: [...items.values()].sort((a, b) => b.subtotal - a.subtotal),
    payslip: findPayslip(child, weekStart),
  }
}

// 可以結算的週：還沒結算、已經到了週六（或已過完），而且有紀錄
export function payableWeeks(child, today = todayStr()) {
  const thisWeek = weekStartOf(today)
  const starts = new Set(Object.keys(child.days).map(weekStartOf))
  return [...starts]
    .filter((start) => !isWeekPaid(child, start))
    .filter((start) => start < thisWeek || addDays(start, 6) === today)
    .sort()
    .map((start) => weekSummary(child, start))
    .filter((week) => week.total !== 0 || week.pendingCount > 0 || week.items.length > 0)
}

export function pendingTasks(child) {
  const list = []
  for (const date of Object.keys(child.days).sort()) {
    for (const task of child.days[date].tasks) {
      if (task.status === 'pending') list.push({ date, task })
    }
  }
  return list
}

// 結算紀錄
//   total > 0：發薪，saved 是放進存錢筒的錢
//   total < 0：孩子付罰金，fromPiggy 是從存錢筒扣的錢，其餘付現金
export function makePayslip(week, { saved = 0, fromPiggy = 0 }, paidBy) {
  return {
    id: newId(),
    weekStart: week.weekStart,
    weekEnd: week.weekEnd,
    total: week.total,
    base: week.base,
    fines: week.fines,
    bonus: week.bonus,
    bonuses: week.bonuses,
    items: week.items,
    saved,
    fromPiggy,
    paidAt: todayStr(),
    paidBy,
  }
}
