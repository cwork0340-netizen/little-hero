import { useEffect, useMemo, useState } from 'react'
import { useCloudSync } from './utils/useCloudSync.js'
import SetupView from './views/SetupView.jsx'
import { makeChild } from './data/tasks.js'
import { todayStr, weekStartOf } from './utils/date.js'
import {
  approvePatch,
  canPickMenu,
  ensureDay,
  makeBonus,
  makeMenuTask,
  isWeekPaid,
  makeExtraTask,
  makePayslip,
  syncDayWithTemplate,
  updateTask,
  weekSummary,
} from './utils/ledger.js'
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
  const child = useMemo(
    () => state.children.find((item) => item.id === activeId) || state.children[0],
    [state.children, activeId],
  )

  useEffect(() => {
    saveState(state)
  }, [state])

  // 過了午夜自動換成新的一天
  useEffect(() => {
    const timer = setInterval(() => setState((current) => withToday(current)), 60000)
    return () => clearInterval(timer)
  }, [])

  function updateChild(childId, fn) {
    setState((current) => ({
      ...current,
      children: current.children.map((item) => (item.id === childId ? fn(item) : item)),
    }))
  }

  function taskIsLocked(item, date) {
    return isWeekPaid(item, weekStartOf(date))
  }

  // 孩子：打勾 → 等確認；再點一次可以取消
  // 記下「要變成什麼」而不是「切換」：網路不穩重送時，重做幾次結果都一樣
  function toggleTask(taskId) {
    const today = todayStr()
    const seen = child.days[today]?.tasks.find((t) => t.id === taskId)
    if (!seen || seen.status === 'approved') return
    const target = seen.status === 'todo' ? 'pending' : 'todo'
    const jobId = seen.jobId
    const now = new Date()
    const tickedAt = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    updateChild(child.id, (item) => {
      const tasks = item.days[today]?.tasks || []
      // 找不到同一個編號時（別台先產生了今天的清單），用「同一個常態任務」對回去
      const task = tasks.find((t) => t.id === taskId) || (jobId ? tasks.find((t) => t.jobId === jobId && !t.extra) : null)
      if (!task || task.status === target || task.status === 'approved' || taskIsLocked(item, today)) return item
      return target === 'pending'
        ? updateTask(item, today, task.id, { status: 'pending', tickedAt })
        : updateTask(item, today, task.id, { status: 'todo', tickedAt: '' })
    })
  }

  // 孩子：從自選菜單挑一項加到今天
  function pickMenu(menuId) {
    const today = todayStr()
    const menuItem = (child.menu || []).find((m) => m.id === menuId)
    if (!menuItem) return
    const newTask = makeMenuTask(menuItem)
    updateChild(child.id, (item) => {
      if (taskIsLocked(item, today)) return item
      const withDay = ensureDay(item, today)
      const day = withDay.days[today]
      if (day.tasks.some((t) => t.id === newTask.id) || !canPickMenu(day, menuItem)) return item
      return { ...withDay, days: { ...withDay.days, [today]: { ...day, tasks: [...day.tasks, newTask] } } }
    })
  }

  // 孩子：還沒打勾的自選任務可以自己拿掉
  function unpickMenu(taskId) {
    const today = todayStr()
    updateChild(child.id, (item) => {
      const day = item.days[today]
      if (!day || taskIsLocked(item, today)) return item
      const tasks = day.tasks.filter((task) => !(task.id === taskId && task.menuId && task.status === 'todo'))
      return { ...item, days: { ...item.days, [today]: { ...day, tasks } } }
    })
  }

  // 家長：確認（可帶實際完成時間、改價錢）或退回
  function reviewTask(childId, date, taskId, approve, actualTime = '', adjust = {}) {
    updateChild(childId, (item) => {
      if (taskIsLocked(item, date)) return item
      const task = item.days[date]?.tasks.find((t) => t.id === taskId)
      // 只處理還在等確認的（重送時已經確認／退回過的就不再動）
      if (!task || task.status !== 'pending') return item
      return updateTask(item, date, taskId, approve ? approvePatch(task, actualTime, adjust) : { status: 'todo', tickedAt: '' })
    })
  }

  // 家長：發獎勵（記在今天，不用再確認）
  function addBonus(childId, { amount, reason }) {
    const today = todayStr()
    const bonus = makeBonus({ amount, reason }, parent?.name)
    updateChild(childId, (item) => {
      if (taskIsLocked(item, today)) return item
      const withDay = ensureDay(item, today)
      const day = withDay.days[today]
      if ((day.bonuses || []).some((b) => b.id === bonus.id)) return item
      return { ...withDay, days: { ...withDay.days, [today]: { ...day, bonuses: [...(day.bonuses || []), bonus] } } }
    })
  }

  function removeBonus(childId, date, bonusId) {
    updateChild(childId, (item) => {
      const day = item.days[date]
      if (!day || taskIsLocked(item, date)) return item
      return { ...item, days: { ...item.days, [date]: { ...day, bonuses: (day.bonuses || []).filter((b) => b.id !== bonusId) } } }
    })
  }

  function setMenu(childId, menu) {
    updateChild(childId, (item) => ({ ...item, menu }))
  }

  function approveAll(childId, times = {}, adjusts = {}) {
    updateChild(childId, (item) => {
      const days = { ...item.days }
      for (const date of Object.keys(days)) {
        if (taskIsLocked(item, date)) continue
        days[date] = {
          ...days[date],
          tasks: days[date].tasks.map((task) => (task.status === 'pending' ? { ...task, ...approvePatch(task, times[task.id], adjusts[task.id]) } : task)),
        }
      }
      return { ...item, days }
    })
  }

  function addExtraTask(childId, task) {
    const today = todayStr()
    const newTask = makeExtraTask(task)
    updateChild(childId, (item) => {
      if (taskIsLocked(item, today)) return item
      const withDay = ensureDay(item, today)
      const day = withDay.days[today]
      if (day.tasks.some((t) => t.id === newTask.id)) return item
      return { ...withDay, days: { ...withDay.days, [today]: { ...day, tasks: [...day.tasks, newTask] } } }
    })
  }

  function removeTodayTask(childId, taskId) {
    const today = todayStr()
    updateChild(childId, (item) => {
      const day = item.days[today]
      if (!day || taskIsLocked(item, today)) return item
      const tasks = day.tasks.filter((task) => task.id !== taskId || task.status === 'approved')
      return { ...item, days: { ...item.days, [today]: { ...day, tasks } } }
    })
  }

  function setJobs(childId, jobs) {
    updateChild(childId, (item) => syncDayWithTemplate({ ...item, jobs }))
  }

  // 每週六結算：正數發薪（可存一部分），負數收罰金（可從存錢筒扣）
  function payWeek(childId, weekStart, { saved = 0, usePiggy = false } = {}) {
    updateChild(childId, (item) => {
      if (isWeekPaid(item, weekStart)) return item
      const week = weekSummary(item, weekStart)
      if (week.pendingCount > 0) return item
      const who = parent?.name || '家長'
      if (week.total >= 0) {
        const keep = Math.min(Math.max(0, Math.round(saved) || 0), week.total)
        return { ...item, saved: item.saved + keep, payslips: [...item.payslips, makePayslip(week, { saved: keep }, who)] }
      }
      const fromPiggy = usePiggy ? Math.min(item.saved, -week.total) : 0
      return { ...item, saved: item.saved - fromPiggy, payslips: [...item.payslips, makePayslip(week, { fromPiggy }, who)] }
    })
  }

  function setGoal(childId, goal) {
    updateChild(childId, (item) => ({ ...item, goal }))
  }

  function completeGoal(childId) {
    updateChild(childId, (item) => {
      if (!item.goal) return item
      return {
        ...item,
        saved: Math.max(0, item.saved - item.goal.amount),
        goalsDone: [...item.goalsDone, { ...item.goal, date: todayStr() }],
        goal: null,
      }
    })
  }

  function setSaved(childId, amount) {
    updateChild(childId, (item) => ({ ...item, saved: Math.max(0, Math.round(amount) || 0) }))
  }

  function patchChild(childId, patch) {
    updateChild(childId, (item) => ({ ...item, ...patch }))
  }

  function addChild(name, line) {
    const nextId = Math.max(0, ...state.children.map((item) => item.id)) + 1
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

      {screen === 'calendar' && <CalendarView child={child} />}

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
            childrenList={state.children}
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
          childrenList={state.children}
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
