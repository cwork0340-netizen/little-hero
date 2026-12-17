import { useState } from 'react'
import { UI_ICON } from '../data/tasks.js'
import { WEEKDAY_LABELS, formatFull, monthWeeks, parseDate, todayStr } from '../utils/date.js'
import { adjustText, dayTotals, earnedOf, weekSummary } from '../utils/ledger.js'
import { money } from './money.js'
import { entriesOfDay } from '../utils/book.js'
import BookList from './BookList.jsx'

const STATUS_LABEL = { todo: '沒做', pending: '等確認', approved: '已確認' }

function level(amount, max) {
  if (amount <= 0 || max <= 0) return 0
  return Math.min(4, Math.ceil((amount / max) * 4))
}

export default function CalendarView({ child, book = [] }) {
  const today = todayStr()
  const now = parseDate(today)
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() })
  const [selected, setSelected] = useState(today)

  const weeks = monthWeeks(cursor.year, cursor.month)
  const inMonth = (date) => parseDate(date).getMonth() === cursor.month
  const amounts = weeks.flat().filter(inMonth).map((date) => dayTotals(child.days[date]).all)
  const max = Math.max(0, ...amounts)
  const monthTotal = amounts.reduce((sum, n) => sum + n, 0)

  function shift(delta) {
    setCursor((current) => {
      const d = new Date(current.year, current.month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })
  }

  const selectedDay = child.days[selected]
  const selectedTotals = dayTotals(selectedDay)

  return (
    <div className="lh-page-card lh-calendar-page">
      <header className="lh-cal-head">
        <button className="lh-icon-button" onClick={() => shift(-1)} aria-label="上個月">‹</button>
        <div>
          <div className="lh-eyebrow">{child.name} 的打工月曆</div>
          <h1>{cursor.year} 年 {cursor.month + 1} 月</h1>
          <p className="lh-note-copy">這個月合計 {money(monthTotal)}</p>
        </div>
        <button className="lh-icon-button" onClick={() => shift(1)} aria-label="下個月">›</button>
      </header>

      <div className="lh-cal-grid">
        {WEEKDAY_LABELS.map((label) => <div key={label} className="lh-cal-label">{label}</div>)}
        <div className="lh-cal-label">一週</div>

        {weeks.map((dates) => {
          const week = weekSummary(child, dates[0])
          return [
            ...dates.map((date) => {
              const totals = dayTotals(child.days[date])
              const classes = [
                'lh-cal-cell',
                `lv-${level(totals.all, max)}`,
                totals.all < 0 ? 'is-negative' : '',
                inMonth(date) ? '' : 'is-out',
                date === today ? 'is-today' : '',
                date === selected ? 'is-selected' : '',
              ].filter(Boolean).join(' ')
              return (
                <button key={date} className={classes} onClick={() => setSelected(date)}>
                  <span className="lh-cal-date">{parseDate(date).getDate()}</span>
                  {totals.all !== 0 && <b>{totals.all}</b>}
                  {totals.bonus > 0 && <img className="lh-cal-gift" src={UI_ICON.gift} alt="有爸媽獎勵" />}
                  {totals.pending > 0 && <small>+{totals.pending} 待</small>}
                  {totals.pending > 0 && <i className="lh-cal-dot" aria-label="有等確認的任務" />}
                </button>
              )
            }),
            <div key={`w-${dates[0]}`} className={['lh-cal-week', week.payslip ? 'is-paid' : '', week.total < 0 ? 'is-negative' : ''].filter(Boolean).join(' ')}>
              <b>{week.total}</b>
              {week.payslip && <span className="lh-stamp">{week.total < 0 ? '已繳罰金' : '已發薪'}</span>}
            </div>,
          ]
        })}
      </div>

      <p className="lh-cal-legend"><i className="lh-cal-dot" /> 黃點：那天有等爸媽確認的錢，點一下看明細</p>

      <section className="lh-admin-card lh-day-detail">
        <h2>{formatFull(selected)}</h2>
        {selectedDay?.tasks.length || selectedTotals.bonuses.length ? (
          <>
            <div className="lh-admin-list">
              {selectedDay.tasks.map((task) => (
                <article key={task.id} className={`lh-admin-row is-${task.status}`}>
                  <img src={task.icon} alt="" />
                  <div>
                    <b>{task.label}{task.deadline && `（${task.deadline} 前）`}</b>
                    <span>
                      {STATUS_LABEL[task.status]}
                      {task.status === 'approved' && task.actualTime && `・${task.actualTime} 完成`}
                      {task.menuId && '・自選'}
                      {task.status === 'approved' && adjustText(task) && `・${adjustText(task)}`}
                      {task.status === 'approved' && task.lateMinutes > 0 && `・遲到 ${task.lateMinutes} 分鐘，${task.pay} 元扣 ${task.fine} 元`}
                    </span>
                  </div>
                  <span className={task.status === 'approved' && earnedOf(task) < 0 ? 'lh-price is-negative' : 'lh-price'}>
                    {task.status === 'approved' ? `${earnedOf(task)} 元` : '—'}
                  </span>
                </article>
              ))}
              {selectedTotals.bonuses.map((b) => (
                <article key={b.id} className="lh-admin-row is-approved is-bonus">
                  <img src={UI_ICON.gift} alt="" />
                  <div><b>爸媽獎勵</b><span>{b.reason || '—'}</span></div>
                  <span className="lh-price">{b.amount} 元</span>
                </article>
              ))}
            </div>
            <p className="lh-day-sum">
              {selectedTotals.all < 0 ? `這天被罰 ${money(-selectedTotals.all)}` : `這天賺了 ${money(selectedTotals.all)}`}
              {selectedTotals.pending > 0 && `，還有 ${money(selectedTotals.pending)} 等確認`}
            </p>
          </>
        ) : (
          <p className="lh-note-copy">這天沒有打工紀錄。</p>
        )}
        <h3 className="lh-book-title">這天的明細</h3>
        <BookList entries={entriesOfDay(book, child.id, selected)} empty="這天還沒有人按過。" />
      </section>
    </div>
  )
}
