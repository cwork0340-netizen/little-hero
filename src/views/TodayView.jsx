import { AVATAR } from '../data/avatar.js'
import { formatFull, todayStr, weekStartOf } from '../utils/date.js'
import { dayTotals, earnedOf, isWeekPaid, weekSummary } from '../utils/ledger.js'
import { money } from './money.js'

const STATUS_TEXT = {
  todo: '',
  pending: '等確認',
  approved: '✓',
}

function todayMessage(totals) {
  if (totals.total === 0) return '今天沒有排打工，好好休息。'
  if (totals.doneCount === totals.total) return '今天的打工全部做完了，辛苦了！'
  if (totals.doneCount === 0) return '從最簡單的那一件開始吧。'
  return `已經做了 ${totals.doneCount} 件，還剩 ${totals.total - totals.doneCount} 件。`
}

export default function TodayView({ child, onToggleTask, onSwitchChild, onOpenGoal }) {
  const today = todayStr()
  const day = child.days[today] || { tasks: [] }
  const totals = dayTotals(day)
  const week = weekSummary(child, weekStartOf(today))
  const locked = isWeekPaid(child, weekStartOf(today))
  const avatar = AVATAR[child.line] || AVATAR.girl
  const percent = totals.total ? Math.round((totals.doneCount / totals.total) * 100) : 0
  const goalPercent = child.goal ? Math.min(100, Math.round((child.saved / child.goal.amount) * 100)) : 0

  return (
    <div className="lh-daily-grid">
      <aside className="lh-summary-panel">
        <div className="lh-topbar">
          <button className="lh-avatar-button" onClick={onSwitchChild} aria-label="切換孩子">
            <img src={avatar.idle} alt="" />
          </button>
          <div>
            <div className="lh-eyebrow">{formatFull(today)}</div>
            <h1>{child.name}</h1>
          </div>
        </div>

        <section className="lh-note-card">
          <p className="lh-note-title">{todayMessage(totals)}</p>
          <div className="lh-progress" aria-label={`今日進度 ${percent}%`}>
            <span style={{ width: `${percent}%` }} />
          </div>
          <div className="lh-progress-label">{totals.doneCount} / {totals.total} 完成</div>
        </section>

        <section className="lh-wallet">
          <div className="lh-wallet-row">
            <span>今天賺到</span>
            <b>{money(totals.approved)}</b>
          </div>
          {totals.pending > 0 && (
            <div className="lh-wallet-row is-pending">
              <span>等爸媽確認</span>
              <b>{money(totals.pending)}</b>
            </div>
          )}
          <div className={week.total < 0 ? 'lh-wallet-row is-week is-negative' : 'lh-wallet-row is-week'}>
            <span>{week.total < 0 ? '這週要付罰金（週六結算）' : '這週薪水（週六結算）'}</span>
            <b>{money(Math.abs(week.total))}</b>
          </div>
        </section>

        <button className="lh-goal-mini" onClick={onOpenGoal}>
          {child.goal ? (
            <>
              <span>存錢目標：{child.goal.label}</span>
              <div className="lh-progress"><span style={{ width: `${goalPercent}%` }} /></div>
              <small>存了 {money(child.saved)} / {money(child.goal.amount)}</small>
            </>
          ) : (
            <span>設定一個存錢目標 →</span>
          )}
        </button>
      </aside>

      <main className="lh-task-panel">
        <div className="lh-section-head">
          <div>
            <div className="lh-eyebrow">今天的打工</div>
            <h2>做完點右邊的圈圈</h2>
          </div>
          <span className={percent === 100 ? 'lh-status is-done' : 'lh-status'}>{percent}%</span>
        </div>

        {locked && <p className="lh-note-copy">這週已經結算了，今天的打工不能再改。</p>}

        <div className="lh-task-list">
          {day.tasks.map((task) => (
            <article key={task.id} className={`lh-task is-${task.status}`}>
              <span className="lh-task-icon"><img src={task.icon} alt="" /></span>
              <span className="lh-task-text">
                <strong>
                  {task.label}
                  {task.extra && <em className="lh-extra-tag">加班</em>}
                  {task.deadline && <em className="lh-deadline-tag">{task.deadline} 前</em>}
                </strong>
                <small>
                  {task.status === 'approved' && task.lateMinutes > 0
                    ? `遲到 ${task.lateMinutes} 分鐘，扣 ${task.fine} 元`
                    : task.hint || '做完點一下右邊的圈圈。'}
                </small>
              </span>
              <span className={task.status === 'approved' && earnedOf(task) < task.pay ? 'lh-price is-cut' : 'lh-price'}>
                {task.status === 'approved' ? earnedOf(task) : task.pay} 元
              </span>
              <button
                className={`lh-check is-${task.status}`}
                onClick={() => onToggleTask(task.id)}
                disabled={task.status === 'approved' || locked}
                aria-label={`${task.label}：${task.status === 'todo' ? '標記完成' : STATUS_TEXT[task.status]}`}
              >
                {STATUS_TEXT[task.status]}
              </button>
            </article>
          ))}
          {day.tasks.length === 0 && <p className="lh-empty">今天沒有打工。</p>}
        </div>
      </main>
    </div>
  )
}
