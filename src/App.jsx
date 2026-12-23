import { useEffect, useMemo, useState } from 'react'
import { useCloudSync } from './utils/useCloudSync.js'
import SetupView from './views/SetupView.jsx'
import { makeChild, newId } from './data/tasks.js'
import { todayStr, weekStartOf } from './utils/date.js'
import {
  approvePatch,
  canPickMenu,
  ensureDay,
  makeMenuTask,
  isWeekPaid,
  makeExtraTask,
  syncDayWithTemplate,
  weekSummary,
} from './utils/ledger.js'
import { deriveState, makeEntry, makePaySlipEntry } from './utils/book.js'
import { DEFAULT_PARENTS, initialState, loadState, normalizeState, saveState } from './utils/storage.js'
import TodayView from './views/TodayView.jsx'
import CalendarView from './views/CalendarView.jsx'
import GoalView from './views/GoalView.jsx'
import PinView from './views/PinView.jsx'
import ParentView from './views/ParentView.jsx'
import ChildSwitcher from './views/ChildSwitcher.jsx'

function withToday(state) {
  const today = todayStr()
  const children = state.children.map((child) => ensureDay(child, today))
  return children.every((child, i) => child === state.children[i]) ? state : { ...state, children }
}

// 雲端下載的資料：整理成目前格式，並補上今天的清單
function prepareCloud(raw) {
  return withToday(normalizeState(raw) || initialState())
}

export default function App() {
  const [initial] = useState(() => withToday(loadState() || initialState()))
  const { state, setState, cloud } = useCloudSync(initial, prepareCloud)
  const [activeId, setActiveId] = useState(() => state.children[0]?.id || 1)
  const [screen, setScreen] = useState('today')
  const [setupOpen, setSetupOpen] = useState(() => cloud.status === 'setup')
  const [parent, setParent] = useState(null)

  const parents = state.parents?.length ? state.parents : DEFAULT_PARENTS
  // 畫面看到的一切都從帳本算出來
  const view = useMemo(() => deriveState(state), [state])
  const book = view.book || []
  const child = useMemo(
    () => view.children.find((item) => item.id === activeId) || view.children[0],
    [view.children, activeId],
  )

  useEffect(() => {
    saveState(state)
  }, [state])

  // 過了午夜自動換成新的一天
  useEffect(() => {
    const timer = setInterval(() => setState((current) => withToday(current)), 60000)
    return () => clearInterval(timer)
  }, [])

  const asChild = () => ({ name: child?.name || '孩子', role: 'child' })
  const asParent = () => ({ name: parent?.name || '家長', role: 'parent' })
  const derivedChild = (childId) => view.children.find((item) => item.id === childId)
  const locked = (item, date) => isWeekPaid(item, weekStartOf(date))

  // 記帳：同一行只會記一次（網路重送也一樣）
  function record(...entries) {
    if (!entries.length) return
    setState((current) => {
      const have = new Set((current.book || []).map((e) => e.id))
      const fresh = entries.filter((e) => !have.has(e.id))
      return fresh.length ? { ...current, book: [...(current.book || []), ...fresh] } : current
    })
  }

  // 設定類的修改（任務設定、菜單、目標、家長…）
  function updateChild(childId, fn) {
    setState((current) => ({
      ...current,
      children: current.children.map((item) => (item.id === childId ? fn(item) : item)),
    }))
  }

  // 孩子：打勾 → 等確認；再點一次可以取消
  function toggleTask(taskId) {
    const today = todayStr()
    const task = child.days[today]?.tasks.find((t) => t.id === taskId)
    if (!task || task.status === 'approved' || locked(child, today)) return
    const base = { childId: child.id, date: today, taskId, label: task.label }
    if (task.status === 'todo') {
      const now = new Date()
      const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      record(makeEntry('tick', { ...base, time, punch: Boolean(task.deadline) }, asChild()))
    } else {
      record(makeEntry('untick', { ...base, tickId: task.tickId }, asChild()))
    }
  }

  // 孩子：從自選菜單挑一項加到今天
  function pickMenu(menuId) {
    const today = todayStr()
    const menuItem = (child.menu || []).find((m) => m.id === menuId)
    const day = child.days[today]
    if (!menuItem || locked(child, today) || !canPickMenu(day, menuItem)) return
    const task = makeMenuTask(menuItem)
    delete task.status
    record(makeEntry('pick', { childId: child.id, date: today, task, label: task.label }, asChild()))
  }

  // 孩子：還沒打勾的自選任務可以自己拿掉
  function unpickMenu(taskId) {
    const today = todayStr()
    const task = child.days[today]?.tasks.find((t) => t.id === taskId)
    if (!task || !task.menuId || task.status !== 'todo' || locked(child, today)) return
    record(makeEntry('remove', { childId: child.id, date: today, taskId, label: task.label }, asChild()))
  }

  function approveEntry(item, date, task, actualTime, adjust = {}) {
    const fields = { childId: item.id, date, taskId: task.id, label: task.label, actualTime: actualTime || '' }
    if (Number.isFinite(adjust.pay) && adjust.pay !== task.pay) Object.assign(fields, { pay: adjust.pay, note: (adjust.note || '').trim() })
    fields.earned = approvePatch(task, actualTime, adjust).earned
    return makeEntry('approve', fields, asParent())
  }

  // 家長：確認（可帶實際完成時間、改價錢）或退回
  function reviewTask(childId, date, taskId, approve, actualTime = '', adjust = {}) {
    const item = derivedChild(childId)
    const task = item?.days[date]?.tasks.find((t) => t.id === taskId)
    if (!task || task.status !== 'pending' || locked(item, date)) return
    record(approve
      ? approveEntry(item, date, task, actualTime, adjust)
      : makeEntry('reject', { childId, date, taskId, label: task.label, tickId: task.tickId }, asParent()))
  }

  function approveAll(childId, times = {}, adjusts = {}) {
    const item = derivedChild(childId)
    if (!item) return
    const entries = []
    for (const [date, day] of Object.entries(item.days)) {
      if (locked(item, date)) continue
      for (const task of day.tasks) {
        if (task.status === 'pending') entries.push(approveEntry(item, date, task, times[task.id], adjusts[task.id]))
      }
    }
    record(...entries)
  }

  // 家長：發獎勵（記在今天，不用再確認）
  function addBonus(childId, { amount, reason }) {
    const today = todayStr()
    const item = derivedChild(childId)
    if (!item || locked(item, today)) return
    record(makeEntry('bonus', { childId, date: today, amount, reason: reason || '' }, asParent()))
  }

  function removeBonus(childId, date, bonusId) {
    const item = derivedChild(childId)
    const bonus = item?.days[date]?.bonuses.find((b) => b.id === bonusId)
    if (!bonus || locked(item, date)) return
    record(makeEntry('unbonus', { childId, date, bonusId, amount: bonus.amount, reason: bonus.reason }, asParent()))
  }

  function setMenu(childId, menu) {
    updateChild(childId, (item) => ({ ...item, menu }))
  }

  function addExtraTask(childId, input) {
    const today = todayStr()
    const item = derivedChild(childId)
    if (!item || locked(item, today)) return
    const task = makeExtraTask(input)
    delete task.status
    record(makeEntry('extra', { childId, date: today, task, label: task.label }, asParent()))
  }

  function removeTodayTask(childId, taskId) {
    const today = todayStr()
    const item = derivedChild(childId)
    const task = item?.days[today]?.tasks.find((t) => t.id === taskId)
    if (!task || task.status === 'approved' || locked(item, today)) return
    record(makeEntry('remove', { childId, date: today, taskId, label: task.label }, asParent()))
  }

  function setJobs(childId, jobs) {
    const today = todayStr()
    const item = derivedChild(childId)
    const statusOf = (taskId) => item?.days[today]?.tasks.find((t) => t.id === taskId)?.status || 'todo'
    const isLocked = item ? locked(item, today) : false
    updateChild(childId, (raw) => syncDayWithTemplate({ ...raw, jobs }, today, statusOf, isLocked))
  }

  // 每週六結算：正數發薪（可存一部分），負數收罰金（可從存錢筒扣）
  function payWeek(childId, weekStart, { saved = 0, usePiggy = false } = {}) {
    const item = derivedChild(childId)
    if (!item || isWeekPaid(item, weekStart)) return
    const week = weekSummary(item, weekStart)
    if (week.pendingCount > 0) return
    const money = week.total >= 0
      ? { saved: Math.min(Math.max(0, Math.round(saved) || 0), week.total) }
      : { fromPiggy: usePiggy ? Math.min(item.saved, -week.total) : 0 }
    record(makePaySlipEntry(item, weekStart, money, asParent(), book))
  }

  function setGoal(childId, goal) {
    updateChild(childId, (item) => ({ ...item, goal }))
  }

  function completeGoal(childId) {
    const item = derivedChild(childId)
    if (!item?.goal) return
    record(makeEntry('goal', { childId, label: item.goal.label, amount: item.goal.amount }, asParent()))
    updateChild(childId, (raw) => ({ ...raw, goal: null }))
  }

  function setSaved(childId, amount) {
    record(makeEntry('piggy', { childId, amount: Math.max(0, Math.round(amount) || 0) }, asParent()))
  }

  function patchChild(childId, patch) {
    updateChild(childId, (item) => ({ ...item, ...patch }))
  }

  function addChild(name, line) {
    // 編號永遠不重複：刪掉的孩子留在帳本裡的紀錄不會被新孩子接走，兩台同時新增也不會撞號
    const nextId = Math.max(newId(), ...state.children.map((item) => item.id + 1))
    const next = ensureDay(makeChild(nextId, name, line))
    setState((current) => (current.children.some((item) => item.id === next.id) ? current : { ...current, children: [...current.children, next] }))
    setActiveId(next.id)
  }

  function deleteChild(childId) {
    setState((current) => {
      if (current.children.length <= 1) return current
      const children = current.children.filter((item) => item.id !== childId)
      if (childId === activeId) setActiveId(children[0].id)
      return { ...current, children }
    })
  }

  function setParents(nextParents) {
    setState((current) => ({ ...current, parents: nextParents }))
  }

  if (!child) return null

  if (setupOpen) {
    return (
      <div className="lh-app">
        <SetupView cloud={cloud} onDone={() => setSetupOpen(false)} />
      </div>
    )
  }

  const kidTabs = [
    ['today', '今天'],
    ['calendar', '月曆'],
    ['goal', '存錢'],
  ]

  return (
    <div className="lh-app">
      {screen === 'today' && (
        <TodayView
          child={child}
          onToggleTask={toggleTask}
          onPickMenu={pickMenu}
          onUnpickMenu={unpickMenu}
          onSwitchChild={() => setScreen('children')}
          onOpenGoal={() => setScreen('goal')}
        />
      )}

      {screen === 'calendar' && <CalendarView child={child} book={book} />}

      {screen === 'goal' && <GoalView child={child} onSetGoal={(goal) => setGoal(child.id, goal)} />}

      {screen === 'children' && (
        <div className="lh-page-card">
          <header className="lh-simple-head">
            <div>
              <div className="lh-eyebrow">選擇孩子</div>
              <h1>今天是誰在打工？</h1>
            </div>
          </header>
          <ChildSwitcher
            childrenList={view.children}
            activeId={child.id}
            onSelect={(id) => {
              setActiveId(id)
              setScreen('today')
            }}
          />
        </div>
      )}

      {screen === 'pin' && (
        <PinView
          parents={parents}
          onUnlock={(who) => {
            setParent(who)
            setScreen('parent')
          }}
          onBack={() => setScreen('today')}
        />
      )}

      {screen === 'parent' && (
        <ParentView
          childrenList={view.children}
          activeId={child.id}
          parents={parents}
          onBack={() => {
            setParent(null)
            setScreen('today')
          }}
          onSelectChild={setActiveId}
          onReviewTask={reviewTask}
          onApproveAll={approveAll}
          onAddExtraTask={addExtraTask}
          onRemoveTodayTask={removeTodayTask}
          onSetJobs={setJobs}
          onSetMenu={setMenu}
          onAddBonus={addBonus}
          onRemoveBonus={removeBonus}
          onPayWeek={payWeek}
          onCompleteGoal={completeGoal}
          onSetSaved={setSaved}
          onSetGoal={setGoal}
          onPatchChild={patchChild}
          onAddChild={addChild}
          onDeleteChild={deleteChild}
          onSetParents={setParents}
          cloud={cloud}
          book={book}
        />
      )}

      {screen !== 'parent' && screen !== 'pin' && (
        <nav className="lh-bottom-nav">
          {kidTabs.map(([key, label]) => (
            <button
              key={key}
              className={screen === key ? 'lh-nav-button is-active' : 'lh-nav-button'}
              onClick={() => setScreen(key)}
            >
              {label}
            </button>
          ))}
          <button className="lh-nav-button" onClick={() => setScreen('pin')}>家長</button>
        </nav>
      )}
    </div>
  )
}
