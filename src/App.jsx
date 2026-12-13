import { useEffect, useMemo, useState } from 'react'
import { makeChild } from './data/tasks.js'
import { todayStr, weekStartOf } from './utils/date.js'
import {
  ensureDay,
  isWeekPaid,
  makeExtraTask,
  makePayslip,
  syncDayWithTemplate,
  updateTask,
  weekSummary,
} from './utils/ledger.js'
import { DEFAULT_PARENTS, initialState, loadState, saveState } from './utils/storage.js'
import TodayView from './views/TodayView.jsx'
import CalendarView from './views/CalendarView.jsx'
import GoalView from './views/GoalView.jsx'
import PinView from './views/PinView.jsx'
import ParentView from './views/ParentView.jsx'
import ChildSwitcher from './views/ChildSwitcher.jsx'

function withToday(state) {
  const today = todayStr()
  return { ...state, children: state.children.map((child) => ensureDay(child, today)) }
}

export default function App() {
  const [state, setState] = useState(() => withToday(loadState() || initialState()))
  const [activeId, setActiveId] = useState(() => state.children[0]?.id || 1)
  const [screen, setScreen] = useState('today')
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
  function toggleTask(taskId) {
    const today = todayStr()
    updateChild(child.id, (item) => {
      const task = item.days[today]?.tasks.find((t) => t.id === taskId)
      if (!task || task.status === 'approved' || taskIsLocked(item, today)) return item
      return updateTask(item, today, taskId, { status: task.status === 'todo' ? 'pending' : 'todo' })
    })
  }

  // 家長：確認或退回
  function reviewTask(childId, date, taskId, approve) {
    updateChild(childId, (item) => {
      if (taskIsLocked(item, date)) return item
      return updateTask(item, date, taskId, { status: approve ? 'approved' : 'todo' })
    })
  }

  function approveAll(childId) {
    updateChild(childId, (item) => {
      const days = { ...item.days }
      for (const date of Object.keys(days)) {
        if (taskIsLocked(item, date)) continue
        days[date] = {
          ...days[date],
          tasks: days[date].tasks.map((task) => (task.status === 'pending' ? { ...task, status: 'approved' } : task)),
        }
      }
      return { ...item, days }
    })
  }

  function addExtraTask(childId, task) {
    const today = todayStr()
    updateChild(childId, (item) => {
      const withDay = ensureDay(item, today)
      const day = withDay.days[today]
      return { ...withDay, days: { ...withDay.days, [today]: { ...day, tasks: [...day.tasks, makeExtraTask(task)] } } }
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

  function setJobs(childId, key, jobs) {
    updateChild(childId, (item) => syncDayWithTemplate({ ...item, jobs: { ...item.jobs, [key]: jobs } }))
  }

  function payWeek(childId, weekStart, saved) {
    updateChild(childId, (item) => {
      if (isWeekPaid(item, weekStart)) return item
      const week = weekSummary(item, weekStart)
      if (week.pendingCount > 0) return item
      const keep = Math.min(Math.max(0, Math.round(saved) || 0), week.total)
      return {
        ...item,
        saved: item.saved + keep,
        payslips: [...item.payslips, makePayslip(week, keep, parent?.name || '家長')],
      }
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
    setState((current) => ({ ...current, children: [...current.children, next] }))
    setActiveId(next.id)
  }

  function setParents(nextParents) {
    setState((current) => ({ ...current, parents: nextParents }))
  }

  if (!child) return null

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
          onPayWeek={payWeek}
          onCompleteGoal={completeGoal}
          onSetSaved={setSaved}
          onSetGoal={setGoal}
          onPatchChild={patchChild}
          onAddChild={addChild}
          onSetParents={setParents}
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
