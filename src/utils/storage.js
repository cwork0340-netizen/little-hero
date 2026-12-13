import { CHILDREN_INIT, makeChild } from '../data/tasks.js'

const KEY = 'little-hero-v1'
export const SCHEMA_VERSION = 7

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

function normalizeChild(child, index) {
  const base = makeChild(num(child?.id, index + 1), isText(child?.name) ? child.name : `孩子 ${index + 1}`, child?.line === 'boy' ? 'boy' : 'girl')
  return {
    ...base,
    jobs: {
      weekday: Array.isArray(child?.jobs?.weekday) ? child.jobs.weekday : base.jobs.weekday,
      weekend: Array.isArray(child?.jobs?.weekend) ? child.jobs.weekend : base.jobs.weekend,
    },
    days: child?.days && typeof child.days === 'object' ? child.days : {},
    payslips: Array.isArray(child?.payslips) ? child.payslips : [],
    saved: num(child?.saved),
    goal: child?.goal && isText(child.goal.label) && child.goal.amount > 0 ? child.goal : null,
    goalsDone: Array.isArray(child?.goalsDone) ? child.goalsDone : [],
  }
}

export function initialState() {
  return { version: SCHEMA_VERSION, parents: DEFAULT_PARENTS, children: CHILDREN_INIT }
}

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const state = JSON.parse(raw)
    if (!state || !Array.isArray(state.children) || !state.children.length) return null
    const isOld = Number(state.version || 0) < SCHEMA_VERSION
    const children = state.children.map(isOld ? migrateOldChild : normalizeChild)
    const legacyPin = /^\d{4}$/.test(state.parentPin) ? state.parentPin : '1234'
    const parents = Array.isArray(state.parents) && state.parents.length
      ? state.parents.map(normalizeParent)
      : [{ ...DEFAULT_PARENTS[0], pin: legacyPin }]
    return { version: SCHEMA_VERSION, parents, children }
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
