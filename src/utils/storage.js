import { CHILDREN_INIT, EVERY_DAY, TASK_ICON_CHOICES, makeChild } from '../data/tasks.js'
import { isValidEntry, migrateChildToBook, sortBook, unionBook } from './book.js'

const KEY = 'little-hero-v1'
// 第 9 版：跟錢有關的動作改記在帳本（state.book），孩子身上只留設定和每天的任務清單
export const SCHEMA_VERSION = 9

export const DEFAULT_PARENTS = [
  { id: 1, name: '家長 1', pin: '1234' },
]

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function num(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback
}

function normalizeParent(parent, index) {
  return {
    id: num(parent?.id, index + 1),
    name: isText(parent?.name) ? parent.name.trim() : `家長 ${index + 1}`,
    pin: /^\d{4}$/.test(parent?.pin) ? parent.pin : '1234',
  }
}

// 第 7 版以前是「星星制」，改成「薪水制」時只保留孩子的名字和角色
function migrateOldChild(child, index) {
  const line = child?.line === 'boy' || child?.line === 'girl' ? child.line : 'girl'
  const name = isText(child?.name) ? child.name.trim() : `孩子 ${index + 1}`
  return makeChild(num(child?.id, index + 1), name, line)
}

function normalizeJob(job) {
  const days = Array.isArray(job?.days) ? job.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : EVERY_DAY
  return {
    id: num(job?.id, Date.now()),
    icon: typeof job?.icon === 'string' && job.icon ? job.icon : TASK_ICON_CHOICES[0],
    label: isText(job?.label) ? job.label : '任務',
    hint: typeof job?.hint === 'string' ? job.hint : '',
    pay: num(job?.pay),
    days: [...new Set(days)].sort(),
    deadline: /^\d{2}:\d{2}$/.test(job?.deadline || '') ? job.deadline : '',
    lateStep: Math.max(1, num(job?.lateStep, 5)),
    lateFine: Math.max(0, num(job?.lateFine, 1)),
  }
}

function normalizeMenuItem(item) {
  return {
    id: num(item?.id, Date.now()),
    icon: typeof item?.icon === 'string' && item.icon ? item.icon : TASK_ICON_CHOICES[0],
    label: isText(item?.label) ? item.label : '任務',
    pay: Math.max(0, num(item?.pay)),
  }
}

// 第 7 版是「平日／假日兩套清單」，合併成一份，用星期幾區分
function mergeV7Jobs(jobs) {
  const merged = []
  const add = (list, days) => {
    for (const job of Array.isArray(list) ? list : []) {
      const same = merged.find((item) => item.label === job.label && item.pay === job.pay)
      if (same) same.days = [...new Set([...same.days, ...days])].sort()
      else merged.push({ ...job, days })
    }
  }
  add(jobs?.weekday, [1, 2, 3, 4, 5])
  add(jobs?.weekend, [0, 6])
  return merged
}

function normalizeChild(child, index, version) {
  const base = makeChild(num(child?.id, index + 1), isText(child?.name) ? child.name : `孩子 ${index + 1}`, child?.line === 'boy' ? 'boy' : 'girl')
  const fromV7 = version < 8
  const rawJobs = fromV7 ? mergeV7Jobs(child?.jobs) : child?.jobs
  return {
    ...base,
    jobs: Array.isArray(rawJobs) && rawJobs.length ? rawJobs.map(normalizeJob) : base.jobs,
    // 舊資料沒有自選菜單，就給預設的範例；家長刪光了（空陣列）就維持空的
    menu: Array.isArray(child?.menu) ? child.menu.map(normalizeMenuItem) : base.menu,
    // 第 7 版的週是「週一到週日」，跟現在的「週日到週六」對不起來，試玩紀錄直接清掉
    days: !fromV7 && child?.days && typeof child.days === 'object' ? child.days : {},
    payslips: !fromV7 && Array.isArray(child?.payslips) ? child.payslips : [],
    saved: num(child?.saved),
    goal: child?.goal && isText(child.goal.label) && child.goal.amount > 0 ? child.goal : null,
    goalsDone: Array.isArray(child?.goalsDone) ? child.goalsDone : [],
  }
}

export function initialState() {
  return { version: SCHEMA_VERSION, parents: DEFAULT_PARENTS, children: CHILDREN_INIT, book: [] }
}

// 把任何來源（本機或雲端）的資料整理成目前的格式；格式不對回傳 null
export function normalizeState(state) {
  if (!state || !Array.isArray(state.children) || !state.children.length) return null
  const version = Number(state.version || 0)
  let children = version < 7
    ? state.children.map(migrateOldChild)
    : state.children.map((child, index) => normalizeChild(child, index, version))
  // 第 8 版起只留菲菲（之後家長可以自己再新增孩子）
  if (version < 8 && children.some((child) => child.name === '菲菲')) {
    children = children.filter((child) => child.name === '菲菲')
  }
  const legacyPin = /^\d{4}$/.test(state.parentPin) ? state.parentPin : '1234'
  const parents = Array.isArray(state.parents) && state.parents.length
    ? state.parents.map(normalizeParent)
    : [{ ...DEFAULT_PARENTS[0], pin: legacyPin }]
  let book = Array.isArray(state.book) ? sortBook(state.book.filter(isValidEntry)) : []
  // 第 8 版：任務狀態、獎勵、結算記在孩子身上，轉成帳本
  if (version >= 7 && version < 9) {
    children = children.map((child) => {
      const moved = migrateChildToBook(child)
      book = unionBook(book, moved.book)
      return moved.child
    })
  }
  return { version: SCHEMA_VERSION, parents, children, book }
}

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    return normalizeState(JSON.parse(raw))
  } catch {
    return null
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...state, version: SCHEMA_VERSION }))
  } catch {
    // 忽略儲存空間不足或私密瀏覽的錯誤
  }
}
