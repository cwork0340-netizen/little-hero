// 薪水帳本的計算規則（不碰畫面，只算資料）
//
// 任務狀態：
//   todo     還沒做
//   pending  孩子打勾了，等家長確認
//   approved 家長確認過，算錢
import { newId } from '../data/tasks.js'
import { addDays, isWeekend, todayStr, weekDates, weekStartOf } from './date.js'

export function templateKey(date) {
  return isWeekend(date) ? 'weekend' : 'weekday'
}

function taskFromJob(job) {
  return {
    id: newId(),
    jobId: job.id,
    icon: job.icon,
    label: job.label,
    hint: job.hint || '',
    pay: job.pay,
    status: 'todo',
    extra: false,
  }
}

export function makeExtraTask({ icon, label, hint = '', pay }) {
  return { id: newId(), jobId: null, icon, label, hint, pay, status: 'todo', extra: true }
}

// 當天第一次打開時，依平日／假日清單產生當天的任務
export function ensureDay(child, date = todayStr()) {
  if (child.days[date]) return child
  const tasks = (child.jobs[templateKey(date)] || []).map(taskFromJob)
  return { ...child, days: { ...child.days, [date]: { tasks } } }
}

// 家長改了打工清單後，讓「今天」跟著更新（已打勾的任務不動）
export function syncDayWithTemplate(child, date = todayStr()) {
  const day = child.days[date]
  if (!day || isWeekPaid(child, weekStartOf(date))) return child
  const jobs = child.jobs[templateKey(date)] || []
  const jobIds = new Set(jobs.map((job) => job.id))
  const kept = day.tasks.filter((task) => task.extra || task.status !== 'todo' || jobIds.has(task.jobId))
  const updated = kept.map((task) => {
    if (task.extra || task.status !== 'todo') return task
    const job = jobs.find((item) => item.id === task.jobId)
    return job ? { ...task, icon: job.icon, label: job.label, hint: job.hint || '', pay: job.pay } : task
  })
  const existing = new Set(updated.map((task) => task.jobId))
  const added = jobs.filter((job) => !existing.has(job.id)).map(taskFromJob)
  // 依清單順序排列，臨時打工放最後
  const ordered = [
    ...jobs.map((job) => updated.find((task) => task.jobId === job.id) || added.find((task) => task.jobId === job.id)).filter(Boolean),
    ...updated.filter((task) => task.extra || !jobIds.has(task.jobId)),
  ]
  return { ...child, days: { ...child.days, [date]: { ...day, tasks: ordered } } }
}

export function updateTask(child, date, taskId, patch) {
  const day = child.days[date]
  if (!day) return child
  const tasks = day.tasks.map((task) => (task.id === taskId ? { ...task, ...patch } : task))
  return { ...child, days: { ...child.days, [date]: { ...day, tasks } } }
}

export function dayTotals(day) {
  const tasks = day?.tasks || []
  let approved = 0
  let pending = 0
  let pendingCount = 0
  let doneCount = 0
  for (const task of tasks) {
    if (task.status === 'approved') {
      approved += task.pay
      doneCount += 1
    } else if (task.status === 'pending') {
      pending += task.pay
      pendingCount += 1
      doneCount += 1
    }
  }
  return { approved, pending, pendingCount, doneCount, total: tasks.length }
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
  let pending = 0
  let pendingCount = 0
  for (const date of dates) {
    for (const task of child.days[date]?.tasks || []) {
      if (task.status === 'pending') {
        pending += task.pay
        pendingCount += 1
      }
      if (task.status !== 'approved') continue
      total += task.pay
      const key = `${task.label}|${task.pay}`
      const item = items.get(key) || { label: task.label, pay: task.pay, count: 0, subtotal: 0 }
      item.count += 1
      item.subtotal += task.pay
      items.set(key, item)
    }
  }
  return {
    weekStart,
    weekEnd: addDays(weekStart, 6),
    dates,
    total,
    pending,
    pendingCount,
    items: [...items.values()].sort((a, b) => b.subtotal - a.subtotal),
    payslip: findPayslip(child, weekStart),
  }
}

// 可以發薪的週：還沒發過、已經到了週日（或已過完），而且有賺錢或有待確認的任務
export function payableWeeks(child, today = todayStr()) {
  const thisWeek = weekStartOf(today)
  const starts = new Set(Object.keys(child.days).map(weekStartOf))
  return [...starts]
    .filter((start) => !isWeekPaid(child, start))
    .filter((start) => start < thisWeek || addDays(start, 6) === today)
    .sort()
    .map((start) => weekSummary(child, start))
    .filter((week) => week.total > 0 || week.pendingCount > 0)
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

export function makePayslip(week, saved, paidBy) {
  return {
    id: newId(),
    weekStart: week.weekStart,
    weekEnd: week.weekEnd,
    total: week.total,
    items: week.items,
    saved,
    paidAt: todayStr(),
    paidBy,
  }
}
