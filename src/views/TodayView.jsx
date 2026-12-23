import { useState } from 'react'
import { AVATAR } from '../data/avatar.js'
import { UI_ICON } from '../data/tasks.js'
import { formatFull, todayStr, weekStartOf } from '../utils/date.js'
import { adjustText, canPickMenu, dayTotals, earnedOf, isWeekPaid, lateResult, lateText, menuQuota, weekSummary } from '../utils/ledger.js'
import { money } from './money.js'

const STATUS_TEXT = {
  todo: '',
  pending: '等確認',
  approved: '✓',
}

// 有期限的任務用「打卡」：孩子按下的時間就是完成時間
function punchLabel(task) {
  return task.label.includes('出門') ? '我出門了' : '打卡'
}

function taskNote(task) {
  if (task.status === 'approved') {
    const parts = []
    if (adjustText(task)) parts.push(adjustText(task))
    if (task.lateMinutes > 0) parts.push(lateText(task.lateMinutes, earnedOf(task)))
    return parts.join('・') || task.hint || ''
  }
  if (task.deadline && task.status === 'pending' && task.tickedAt) {
    const r = lateResult(task, task.tickedAt)
    return r.lateMinutes > 0
      ? `${task.tickedAt} 打卡・${lateText(r.lateMinutes, r.earned)}`
      : `${task.tickedAt} 打卡・準時！`
  }
  if (task.deadline && task.status === 'todo') return task.label.includes('出門') ? '出門時按這裡打卡' : '做完按這裡打卡'
  if (task.menuId && task.status === 'todo') return '自己選的，做完點圈圈'
  return task.hint || '做完點一下右邊的圈圈。'
}

function todayMessage(totals) {
  if (totals.total === 0) return '今天沒有排打工，好好休息。'
  if (totals.doneCount === totals.total) return '今天的打工全部做完了，辛苦了！'
  if (totals.doneCount === 0) return '從最簡單的那一件開始吧。'
  return `已經做了 ${totals.doneCount} 件，還剩 ${totals.total - totals.doneCount} 件。`
}

export default function TodayView({ child, onToggleTask, onPickMenu, onUnpickMenu, onSwitchChild, onOpenGoal }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const today = todayStr()
  const day = child.days[today] || { tasks: [] }
  const totals = dayTotals(day)
  const week = weekSummary(child, weekStartOf(today))
  const locked = isWeekPaid(child, weekStartOf(today))
  const avatar = AVATAR[child.line] || AVATAR.girl
  const percent = totals.total ? Math.round((totals.doneCount / totals.total) * 100) : 0
  const quota = menuQuota(day)
  const menu = child.menu || []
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
            <span><img className="lh-mini-icon" src={UI_ICON.coins} alt="" />今天賺到</span>
            <b>{money(totals.approved)}</b>
          </div>
          {totals.bonus !== 0 && (
            <div className="lh-wallet-row is-bonus">
              <span><img className="lh-mini-icon" src={UI_ICON.gift} alt="" />爸媽獎勵</span>
              <b>{money(totals.bonus)}</b>
            </div>
          )}
          {totals.pending > 0 && (
            <div className="lh-wallet-row is-pending">
              <span>等爸媽確認</span>
              <b>{money(totals.pending)}</b>
            </div>
          )}
          <div className={week.total < 0 ? 'lh-wallet-row is-week is-negative' : 'lh-wallet-row is-week'}>
            <span>
              {week.total < 0 && <img className="lh-mini-icon" src={UI_ICON.fine} alt="" />}
              {week.payslip
                ? (week.total < 0 ? '這週罰金（已付）' : '這週薪水（已發）')
                : (week.total < 0 ? '這週要付罰金（週六結算）' : '這週薪水（週六結算）')}
            </span>
            <b>{money(Math.abs(week.total))}</b>
          </div>
        </section>

        <button className="lh-goal-mini" onClick={onOpenGoal}>
          {child.goal ? (
            <>
              <span><img className="lh-mini-icon" src={UI_ICON.piggy} alt="" />存錢目標：{child.goal.label}</span>
              <div className="lh-progress"><span style={{ width: `${goalPercent}%` }} /></div>
              <small>存了 {money(child.saved)} / {money(child.goal.amount)}</small>
            </>
          ) : (
            <span><img className="lh-mini-icon" src={UI_ICON.piggy} alt="" />設定一個存錢目標 →</span>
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
            <article key={task.id} className={`lh-task is-${task.status}${task.deadline ? ' has-punch' : ''}`}>
              <span className="lh-task-icon"><img src={task.icon} alt="" /></span>
              <span className="lh-task-text">
                <strong>
                  {task.label}
                  {task.menuId ? <em className="lh-extra-tag is-menu">自選</em> : task.extra && <em className="lh-extra-tag">加班</em>}
                  {task.deadline && <em className="lh-deadline-tag"><img className="lh-mini-icon" src={UI_ICON.clock} alt="" />{task.deadline} 前</em>}
                </strong>
                {task.deadline && <span className="lh-deadline-line"><img className="lh-mini-icon" src={UI_ICON.clock} alt="" />{task.deadline} 前</span>}
                <small>{taskNote(task)}</small>
              </span>
              <span className={[
                'lh-price',
                task.status === 'approved' && earnedOf(task) < task.pay ? 'is-cut' : '',
                task.status === 'approved' && task.originalPay < task.pay ? 'is-up' : '',
              ].filter(Boolean).join(' ')}>
                {task.status === 'approved' && task.originalPay < task.pay && <img className="lh-mini-icon" src={UI_ICON.raise} alt="加碼" />}
                {task.status === 'approved' ? earnedOf(task) : task.pay} 元
              </span>
              {task.deadline && task.status === 'todo' ? (
                <button className="lh-punch" onClick={() => onToggleTask(task.id)} disabled={locked}>
                  {punchLabel(task)}
                </button>
              ) : (
                <button
                  className={`lh-check is-${task.status}`}
                  onClick={() => {
                    if (task.deadline && task.status === 'pending' && !window.confirm('要取消打卡嗎？取消後要重新按一次，時間會重新記。')) return
                    onToggleTask(task.id)
                  }}
                  disabled={task.status === 'approved' || locked}
                  aria-label={`${task.label}：${task.status === 'todo' ? '標記完成' : STATUS_TEXT[task.status]}`}
                >
                  {STATUS_TEXT[task.status]}
                </button>
              )}
            </article>
          ))}
          {day.tasks.length === 0 && <p className="lh-empty">今天沒有打工。</p>}
        </div>

        {menu.length > 0 && !locked && (
          <section className="lh-menu-box">
            <div className="lh-menu-head">
              <button className="lh-secondary-button" onClick={() => setMenuOpen((v) => !v)}>
                {menuOpen ? '收起菜單' : '＋ 我想多做'}
              </button>
              <span>今天自選還能賺 <b>{quota.left}</b> 元（最多 {quota.cap} 元）</span>
            </div>
            {menuOpen && (
              <div className="lh-menu-list">
                {menu.map((item) => {
                  const picked = day.tasks.find((task) => task.menuId === item.id)
                  const ok = canPickMenu(day, item)
                  return (
                    <div key={item.id} className={picked ? 'lh-menu-item is-picked' : 'lh-menu-item'}>
                      <img src={item.icon} alt="" />
                      <span>{item.label}</span>
                      <b>{item.pay} 元</b>
                      {picked ? (
                        picked.status === 'todo'
                          ? <button onClick={() => onUnpickMenu(picked.id)}>不做了</button>
                          : <em>已選</em>
                      ) : (
                        <button className="is-add" disabled={!ok} onClick={() => onPickMenu(item.id)}>
                          {ok ? '我要做' : '超過額度'}
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        )}

        {totals.bonuses.length > 0 && (
          <section className="lh-bonus-box">
            <div className="lh-eyebrow">爸媽獎勵</div>
            {totals.bonuses.map((b) => (
              <div key={b.id} className="lh-bonus-item">
                <span><img className="lh-mini-icon is-big" src={UI_ICON.gift} alt="" />{b.reason || '爸媽獎勵'}</span>
                <b>+{b.amount} 元</b>
              </div>
            ))}
          </section>
        )}
      </main>
    </div>
  )
}
