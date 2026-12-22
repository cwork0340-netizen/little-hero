import { useEffect, useState } from 'react'
import { AVATAR, LINE_LABELS } from '../data/avatar.js'
import { EVERY_DAY, MENU_DAILY_CAP, TASK_ICON_CHOICES, UI_ICON, makeJob, makeMenuItem } from '../data/tasks.js'
import { WEEKDAY_LABELS, formatFull, formatMonthDay, todayStr, weekStartOf } from '../utils/date.js'
import { isWeekPaid, lateResult, payableWeeks, pendingTasks, weekSummary } from '../utils/ledger.js'
import ChildSwitcher from './ChildSwitcher.jsx'
import { formatCode } from '../utils/cloud.js'
import { money } from './money.js'
import BookList from './BookList.jsx'
import { bookToCsv, guessDevice, savedDeviceName, setDeviceName } from '../utils/book.js'

function toPay(value) {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 9999) : 0
}

function toPositive(value, fallback) {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n > 0 ? Math.min(n, 999) : fallback
}

function daysText(days) {
  if (days.length === 7) return '每天'
  if (days.join() === '1,2,3,4,5') return '週一到週五'
  if (days.join() === '0,6') return '週六、週日'
  return days.map((d) => `週${WEEKDAY_LABELS[d]}`).join('、') || '沒有選日子'
}

// 檢查家長輸入的整數；不合格就跳提示並回傳 null（不偷偷改數字）
function askInt(raw, { label, min = 0, max = 9999, maxText } = {}) {
  const text = String(raw ?? '').trim()
  if (text === '') {
    window.alert(`請填${label}。`)
    return null
  }
  const n = Number(text)
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    window.alert(`${label}請填整數，例如 5。`)
    return null
  }
  if (n < min) {
    window.alert(min > 0 ? `${label}至少要 ${min} 元。` : `${label}不能是負數。`)
    return null
  }
  if (n > max) {
    window.alert(maxText || `${label}最多 ${max} 元。`)
    return null
  }
  return n
}

// 文字欄位：打字時先不存，離開欄位才存；清成空白會跳提示並還原
function TextField({ value, onCommit, label, validate, ...rest }) {
  const [text, setText] = useState(value ?? '')
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (!focused) setText(value ?? '')
  }, [value, focused])
  return (
    <input
      {...rest}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
      onBlur={() => {
        setFocused(false)
        const next = text.trim()
        if (next === value) return
        const error = !next ? `${label}不能空白。` : validate ? validate(next) : ''
        if (error) {
          window.alert(error)
          setText(value ?? '')
          return
        }
        onCommit(next)
      }}
    />
  )
}

export function ruleText(task) {
  if (!task.deadline) return ''
  return `${task.deadline} 前，每滿 ${task.lateStep} 分鐘扣 ${task.lateFine} 元`
}

function IconPicker({ value, onChange }) {
  return (
    <div className="lh-icon-picker">
      {TASK_ICON_CHOICES.map((icon) => (
        <button key={icon} className={value === icon ? 'is-active' : ''} onClick={() => onChange(icon)}>
          <img src={icon} alt="" />
        </button>
      ))}
    </div>
  )
}

// 星期幾勾選，順序照台灣習慣：一二三四五六日
function DayPicker({ value, onChange }) {
  const order = [1, 2, 3, 4, 5, 6, 0]
  function toggle(day) {
    const next = value.includes(day) ? value.filter((d) => d !== day) : [...value, day]
    onChange(next.sort())
  }
  return (
    <div className="lh-day-picker" role="group" aria-label="哪幾天出現">
      {order.map((day) => (
        <button key={day} className={value.includes(day) ? 'is-active' : ''} onClick={() => toggle(day)}>
          {WEEKDAY_LABELS[day]}
        </button>
      ))}
    </div>
  )
}

// 數字欄位：打字時允許暫時清空；只有合法數字才會存進去；
// 清空後直接離開，會恢復成開始修改前的數字
function NumberInput({ value, onCommit, min = 0, max = 9999, label = '數字', ...rest }) {
  const ok = (t) => t !== '' && Number.isInteger(Number(t)) && Number(t) >= min && Number(t) <= max
  const [text, setText] = useState(String(value ?? ''))
  const [focused, setFocused] = useState(false)
  const [original, setOriginal] = useState(String(value ?? ''))
  useEffect(() => {
    if (!focused) setText(String(value ?? ''))
  }, [value, focused])
  return (
    <input
      {...rest}
      type="number"
      inputMode="numeric"
      min={min}
      value={text}
      onFocus={() => {
        setFocused(true)
        setOriginal(String(value ?? ''))
      }}
      onChange={(e) => {
        const next = e.target.value
        setText(next)
        if (ok(next)) onCommit(next)
      }}
      onBlur={() => {
        setFocused(false)
        if (!ok(text)) {
          if (text !== '') window.alert(`${label}請填 ${min} 到 ${max} 之間的整數，已恢復成 ${original}。`)
          setText(original)
          if (original !== '') onCommit(original)
        }
      }}
    />
  )
}

// 期限與遲到扣款設定
function RuleFields({ value, onChange }) {
  return (
    <div className="lh-rule-fields">
      <label>
        <span>期限（可不填）</span>
        <input type="time" value={value.deadline} onChange={(e) => onChange({ deadline: e.target.value })} />
      </label>
      {value.deadline && (
        <>
          <label>
            <span>遲到每滿幾分鐘</span>
            <NumberInput min={1} max={999} label="遲到每滿幾分鐘" value={value.lateStep} onCommit={(v) => onChange({ lateStep: v })} aria-label="遲到每滿幾分鐘" />
          </label>
          <label>
            <span>扣幾元</span>
            <NumberInput min={0} label="扣幾元" value={value.lateFine} onCommit={(v) => onChange({ lateFine: v })} aria-label="扣幾元" />
          </label>
          {value.deadline && (
            <button className="lh-link-button" onClick={() => onChange({ deadline: '' })}>拿掉期限</button>
          )}
        </>
      )}
    </div>
  )
}

const EMPTY_FORM = { icon: TASK_ICON_CHOICES[0], label: '', hint: '', pay: '', days: EVERY_DAY, deadline: '', lateStep: 5, lateFine: 1 }

function NewJobForm({ title, buttonText, withDays, onSubmit }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const patch = (p) => setForm((f) => ({ ...f, ...p }))
  function submit() {
    if (!form.label.trim()) {
      window.alert('請填任務名稱。')
      return
    }
    if (withDays && form.days.length === 0) {
      window.alert('請至少選一天。')
      return
    }
    const pay = askInt(form.pay, { label: '價錢' })
    if (pay === null) return
    onSubmit({
      icon: form.icon,
      label: form.label.trim(),
      hint: form.hint.trim(),
      pay,
      days: form.days,
      deadline: form.deadline,
      lateStep: toPositive(form.lateStep, 5),
      lateFine: toPay(form.lateFine),
    })
    setForm({ ...EMPTY_FORM, icon: form.icon })
  }
  return (
    <section className="lh-admin-card">
      <h2>{title}</h2>
      <IconPicker value={form.icon} onChange={(icon) => patch({ icon })} />
      <input value={form.label} onChange={(e) => patch({ label: e.target.value })} placeholder="任務名稱，例如：出門上課" />
      <input value={form.hint} onChange={(e) => patch({ hint: e.target.value })} placeholder="給孩子看的短提醒（可不填）" />
      <input type="number" inputMode="numeric" min="0" value={form.pay} onChange={(e) => patch({ pay: e.target.value })} placeholder="價錢（元）" />
      {withDays && <DayPicker value={form.days} onChange={(days) => patch({ days })} />}
      <RuleFields value={form} onChange={patch} />
      <button className="lh-primary-button" onClick={submit}>{buttonText}</button>
    </section>
  )
}

// ── 待確認 ──
// 價錢欄可以直接改（加碼或調整），改了會多一格寫原因
function ReviewRow({ date, task, time, price, note, onTime, onPrice, onNote, onApprove, onReject }) {
  const valid = price === '' || (Number.isInteger(Number(price)) && Number(price) >= 0 && Number(price) <= 9999)
  const pay = price === '' || !valid ? task.pay : Number(price)
  const changed = pay !== task.pay
  const result = lateResult({ ...task, pay }, time)
  return (
    <article className="lh-admin-row lh-review-row">
      <img src={task.icon} alt="" />
      <div>
        <b>{task.label}{task.menuId && <em className="lh-extra-tag is-menu">自選</em>}</b>
        <span>{formatFull(date)}{task.tickedAt && `・孩子 ${task.tickedAt} ${task.deadline ? '打卡' : '打勾'}`}</span>
        <div className="lh-review-price">
          <label className="lh-pay-input">
            <span>這次給</span>
            <input type="number" inputMode="numeric" min="0" value={price} placeholder={String(task.pay)} onChange={(e) => onPrice(e.target.value)} aria-label="這次給多少元" />
            <span>元</span>
          </label>
          {!valid && <em className="is-late">請填 0 到 9999 的整數</em>}
          {changed && <em className={pay > task.pay ? 'is-up' : ''}>原本 {task.pay} 元 → {pay} 元</em>}
        </div>
        {changed && (
          <input className="lh-review-note" value={note} onChange={(e) => onNote(e.target.value)} placeholder="原因（可不填）" aria-label="改價錢的原因" />
        )}
        {task.deadline && (
          <div className="lh-review-time">
            <span>{ruleText(task)}。已自動填入孩子打卡的時間，如果孩子忘了按、事後才補，請改成實際時間。</span>
            <input type="time" value={time || ''} onChange={(e) => onTime(e.target.value)} aria-label="實際完成時間" />
            <em className={result.fine > 0 ? 'is-late' : ''}>
              {result.fine > 0
                ? `遲到 ${result.lateMinutes} 分鐘，扣 ${result.fine} 元，實拿 ${result.earned} 元`
                : '準時，全額'}
            </em>
          </div>
        )}
      </div>
      <div className="lh-row-actions">
        <button className="is-ok" onClick={onApprove}>確認</button>
        <button onClick={onReject}>退回</button>
      </div>
    </article>
  )
}

function ReviewTab({ child, onReviewTask, onApproveAll }) {
  const [edited, setEdited] = useState({})
  const [prices, setPrices] = useState({})
  const [notes, setNotes] = useState({})
  const list = pendingTasks(child)
  // 「這次給」有填的話先檢查，不合格就跳提示、不確認
  function priceOk(task) {
    const raw = prices[task.id]
    if (raw === undefined || raw === '') return true
    return askInt(raw, { label: `「${task.label}」這次給的金額` }) !== null
  }
  // 有期限的任務：沒改過就用孩子打卡的時間
  const times = {}
  const adjusts = {}
  for (const { task } of list) {
    if (task.deadline) times[task.id] = edited[task.id] ?? task.tickedAt ?? ''
    const raw = prices[task.id]
    if (raw !== undefined && raw !== '' && Number.isInteger(Number(raw)) && Number(raw) >= 0 && Number(raw) <= 9999) {
      adjusts[task.id] = { pay: Number(raw), note: notes[task.id] || '' }
    }
  }
  return (
    <>
      <section className="lh-admin-card">
        <h2>等你確認的任務</h2>
        <p>孩子打勾後會出現在這裡，確認過的才算錢。今天做得特別多，可以直接改「這次給」的金額，孩子會看到加碼和原因。有期限的任務會自動帶入孩子打卡的時間，時間欄清空就當作準時。</p>
        {list.length > 1 && (
          <button className="lh-primary-button" onClick={() => list.every(({ task }) => priceOk(task)) && onApproveAll(child.id, times, adjusts)}>全部確認（{list.length} 項）</button>
        )}
      </section>
      <div className="lh-admin-list">
        {list.map(({ date, task }) => (
          <ReviewRow
            key={task.id}
            date={date}
            task={task}
            time={times[task.id]}
            price={prices[task.id] ?? ''}
            note={notes[task.id] ?? ''}
            onTime={(value) => setEdited((t) => ({ ...t, [task.id]: value }))}
            onPrice={(value) => setPrices((t) => ({ ...t, [task.id]: value }))}
            onNote={(value) => setNotes((t) => ({ ...t, [task.id]: value }))}
            onApprove={() => priceOk(task) && onReviewTask(child.id, date, task.id, true, times[task.id], adjusts[task.id])}
            onReject={() => onReviewTask(child.id, date, task.id, false)}
          />
        ))}
        {list.length === 0 && <p className="lh-empty">目前沒有要確認的。</p>}
      </div>
    </>
  )
}

// ── 結算 ──
function PayslipItems({ items, bonuses = [] }) {
  if (!items.length && !bonuses.length) return <p className="lh-note-copy">這週沒有確認過的任務。</p>
  return (
    <table className="lh-slip">
      <tbody>
        {bonuses.map((b) => (
          <tr key={b.id} className="is-bonus">
            <td>爸媽獎勵</td>
            <td>{b.reason || '—'}</td>
            <td>{money(b.amount)}</td>
          </tr>
        ))}
        {items.map((item) => (
          <tr key={`${item.label}-${item.pay}`}>
            <td>{item.label}</td>
            <td>
              {item.pay} 元 × {item.count}
              {item.fine > 0 && <small className="lh-fine">遲到 {item.lateCount} 次，扣 {item.fine} 元</small>}
            </td>
            <td className={item.subtotal < 0 ? 'is-negative' : ''}>{money(item.subtotal)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function SlipTotal({ week }) {
  return (
    <div className="lh-slip-total">
      {week.fines > 0 && <p>應得 {money(week.base)}，遲到扣 {money(week.fines)}</p>}
      {week.bonus ? <p>打工 {money(week.taskTotal ?? week.total - week.bonus)}，爸媽獎勵 {money(week.bonus)}</p> : null}
      {week.total >= 0
        ? <p>實發 <b>{money(week.total)}</b></p>
        : <p className="is-negative">要付罰金 <b>{money(-week.total)}</b></p>}
    </div>
  )
}

function PayCard({ child, week, onPayWeek }) {
  const [saved, setSaved] = useState('')
  const [usePiggy, setUsePiggy] = useState(false)
  const blocked = week.pendingCount > 0
  const fine = -week.total
  const piggyPart = usePiggy ? Math.min(child.saved, fine) : 0

  function settle() {
    if (week.total >= 0) {
      const keep = saved === '' ? 0 : askInt(saved, { label: '放進存錢筒的金額', max: week.total, maxText: `這週只有 ${week.total} 元，最多放 ${week.total} 元進存錢筒。` })
      if (keep === null) return
      if (window.confirm(`確定已發給${child.name} ${week.total} 元現金，其中 ${keep} 元放進存錢筒？`)) {
        onPayWeek(child.id, week.weekStart, { saved: keep })
      }
    } else {
      const cash = fine - piggyPart
      const text = piggyPart > 0
        ? `確定${child.name}這週罰金 ${fine} 元：從存錢筒扣 ${piggyPart} 元${cash > 0 ? `，另付現金 ${cash} 元` : ''}？`
        : `確定${child.name}已付現金罰金 ${fine} 元？`
      if (window.confirm(text)) onPayWeek(child.id, week.weekStart, { usePiggy })
    }
  }

  return (
    <section className="lh-admin-card lh-pay-card">
      <h2>{formatMonthDay(week.weekStart)} – {formatMonthDay(week.weekEnd)} 結算單</h2>
      <PayslipItems items={week.items} bonuses={week.bonuses} />
      <SlipTotal week={week} />
      {blocked ? (
        <p className="lh-warn">還有 {week.pendingCount} 項待確認，先到「待確認」處理完才能結算。</p>
      ) : (
        <>
          {week.weekEnd === todayStr() && (
            <p className="lh-note-copy">結算後這一週（包含今天）就不能再打勾，建議今天的任務都做完、確認完再結算。</p>
          )}
          {week.total >= 0 ? (
            <label className="lh-field">
              <span>這週放進存錢筒多少？</span>
              <input type="number" inputMode="numeric" min="0" max={week.total} value={saved} onChange={(e) => setSaved(e.target.value)} placeholder="0" />
            </label>
          ) : (
            <label className="lh-check-field">
              <input type="checkbox" checked={usePiggy} onChange={(e) => setUsePiggy(e.target.checked)} disabled={child.saved <= 0} />
              <span>
                從存錢筒扣（存錢筒有 {money(child.saved)}）
                {usePiggy && `：扣 ${piggyPart} 元${fine - piggyPart > 0 ? `，另付現金 ${fine - piggyPart} 元` : ''}`}
              </span>
            </label>
          )}
          <button className={week.total >= 0 ? 'lh-primary-button' : 'lh-primary-button is-fine'} onClick={settle}>
            {week.total >= 0 ? `已發放 ${money(week.total)} 現金` : `已收到罰金 ${money(fine)}`}
          </button>
        </>
      )}
    </section>
  )
}

function slipText(slip) {
  if (slip.total >= 0) return `發 ${money(slip.total)}（存 ${slip.saved || 0}）`
  const fine = -slip.total
  return slip.fromPiggy ? `罰 ${money(fine)}（存錢筒扣 ${slip.fromPiggy}）` : `罰 ${money(fine)}（付現金）`
}

function PayTab({ child, onPayWeek }) {
  const today = todayStr()
  const thisWeek = weekSummary(child, weekStartOf(today))
  const weeks = payableWeeks(child, today)
  const showRunning = !thisWeek.payslip && !weeks.some((w) => w.weekStart === thisWeek.weekStart)
  return (
    <>
      {weeks.map((week) => <PayCard key={week.weekStart} child={child} week={week} onPayWeek={onPayWeek} />)}
      {weeks.length === 0 && (
        <section className="lh-admin-card"><h2>每週六結算</h2><p>週六可以結算這一週（週日到週六），目前沒有要結算的。</p></section>
      )}
      {showRunning && (
        <section className="lh-admin-card">
          <h2>這週到目前（週六結算）</h2>
          <PayslipItems items={thisWeek.items} bonuses={thisWeek.bonuses} />
          <SlipTotal week={thisWeek} />
          {thisWeek.pendingCount > 0 && <p className="lh-note-copy">另有 {thisWeek.pendingCount} 項待確認。</p>}
        </section>
      )}
      {child.payslips.length > 0 && (
        <section className="lh-admin-card">
          <h2>結算紀錄</h2>
          <div className="lh-history">
            {[...child.payslips].reverse().map((slip) => (
              <div key={slip.id}>
                <span>{formatMonthDay(slip.weekStart)} – {formatMonthDay(slip.weekEnd)}</span>
                <b>{slipText(slip)}・{slip.paidBy} {slip.paidAt}</b>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

// ── 固定任務 ──
function JobCard({ job, first, last, onChange, onMove, onRemove }) {
  const [open, setOpen] = useState(false)
  return (
    <article className="lh-admin-card lh-job-card">
      <div className="lh-job-head">
        <img src={job.icon} alt="" />
        <div>
          <b>{job.label}　{job.pay} 元</b>
          <span>{daysText(job.days)}{job.deadline && `・${ruleText(job)}`}</span>
        </div>
        <div className="lh-row-actions">
          <button onClick={() => onMove(-1)} disabled={first} aria-label="往上">↑</button>
          <button onClick={() => onMove(1)} disabled={last} aria-label="往下">↓</button>
          <button onClick={() => setOpen((v) => !v)}>{open ? '收起' : '修改'}</button>
        </div>
      </div>
      {open && (
        <div className="lh-job-edit">
          <IconPicker value={job.icon} onChange={(icon) => onChange({ icon })} />
          <TextField value={job.label} label="任務名稱" onCommit={(label) => onChange({ label })} aria-label="任務名稱" />
          <input value={job.hint} onChange={(e) => onChange({ hint: e.target.value })} placeholder="給孩子看的短提醒" aria-label="提醒" />
          <label className="lh-pay-input">
            <NumberInput min={0} label="價錢" value={job.pay} onCommit={(v) => onChange({ pay: toPay(v) })} aria-label="價錢" />
            <span>元</span>
          </label>
          <DayPicker value={job.days} onChange={(days) => onChange({ days })} />
          <RuleFields
            value={job}
            onChange={(p) => onChange({
              ...p,
              ...(p.lateStep !== undefined ? { lateStep: toPositive(p.lateStep, 1) } : {}),
              ...(p.lateFine !== undefined ? { lateFine: toPay(p.lateFine) } : {}),
            })}
          />
          <button className="lh-secondary-button" onClick={() => window.confirm(`確定刪除「${job.label}」？`) && onRemove()}>刪除這項任務</button>
        </div>
      )}
    </article>
  )
}

function JobsTab({ child, onSetJobs, onAddExtraTask, onRemoveTodayTask }) {
  const jobs = child.jobs
  const today = todayStr()
  const locked = isWeekPaid(child, weekStartOf(today))
  const todayTasks = child.days[today]?.tasks || []

  function update(index, patch) {
    onSetJobs(child.id, jobs.map((job, i) => (i === index ? { ...job, ...patch } : job)))
  }
  function move(index, delta) {
    const next = [...jobs]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    onSetJobs(child.id, next)
  }

  return (
    <>
      <section className="lh-admin-card">
        <h2>常態任務</h2>
        <p>每項任務可以選星期幾出現、設定期限和遲到扣多少。遲到扣款可以扣到負數，負的就是罰金。改了之後，今天還沒打勾的項目會跟著改。</p>
      </section>

      {jobs.map((job, index) => (
        <JobCard
          key={job.id}
          job={job}
          first={index === 0}
          last={index === jobs.length - 1}
          onChange={(patch) => update(index, patch)}
          onMove={(delta) => move(index, delta)}
          onRemove={() => onSetJobs(child.id, jobs.filter((_, i) => i !== index))}
        />
      ))}
      {jobs.length === 0 && <p className="lh-empty">還沒有常態任務。</p>}

      <NewJobForm
        title="新增常態任務"
        buttonText="加入常態任務"
        withDays
        onSubmit={(job) => onSetJobs(child.id, [...jobs, makeJob(job)])}
      />

      {locked ? (
        <section className="lh-admin-card"><h2>今天臨時加一份任務</h2><p className="lh-warn">這週已經結算了，今天不能再加或移除任務。</p></section>
      ) : (
        <NewJobForm
          title="今天臨時加一份任務"
          buttonText="加到今天"
          onSubmit={(task) => onAddExtraTask(child.id, task)}
        />
      )}

      <section className="lh-admin-card">
        <h2>今天的清單</h2>
        <div className="lh-admin-list">
          {todayTasks.map((task) => (
            <article key={task.id} className="lh-admin-row">
              <img src={task.icon} alt="" />
              <div><b>{task.label}　{task.pay} 元</b><span>{task.menuId ? '自選' : task.extra ? '臨時' : '常態'}・{{ todo: '還沒做', pending: '等確認', approved: '已確認' }[task.status]}{task.deadline && `・${task.deadline} 前`}</span></div>
              {task.status !== 'approved' && !locked && (
                <button
                  onClick={() => {
                    const text = task.status === 'pending'
                      ? `${child.name}已經打勾了，確定把「${task.label}」從今天移除？移除後這項不算錢。`
                      : `確定把「${task.label}」從今天移除？`
                    if (window.confirm(text)) onRemoveTodayTask(child.id, task.id)
                  }}
                >
                  從今天移除
                </button>
              )}
            </article>
          ))}
          {todayTasks.length === 0 && <p className="lh-empty">今天沒有任務。</p>}
        </div>
      </section>
    </>
  )
}

// ── 自選菜單 ──
function MenuItemCard({ item, onChange, onRemove }) {
  const [open, setOpen] = useState(false)
  return (
    <article className="lh-admin-card lh-job-card">
      <div className="lh-job-head">
        <img src={item.icon} alt="" />
        <div>
          <b>{item.label}　{item.pay} 元</b>
          {item.pay > MENU_DAILY_CAP && <span className="lh-warn">超過每天上限 {MENU_DAILY_CAP} 元，孩子點不了</span>}
        </div>
        <div className="lh-row-actions">
          <button onClick={() => setOpen((v) => !v)}>{open ? '收起' : '修改'}</button>
        </div>
      </div>
      {open && (
        <div className="lh-job-edit">
          <IconPicker value={item.icon} onChange={(icon) => onChange({ icon })} />
          <TextField value={item.label} label="項目名稱" onCommit={(label) => onChange({ label })} aria-label="項目名稱" />
          <label className="lh-pay-input">
            <NumberInput min={0} label="價錢" value={item.pay} onCommit={(v) => onChange({ pay: toPay(v) })} aria-label="價錢" />
            <span>元</span>
          </label>
          <button className="lh-secondary-button" onClick={() => window.confirm(`確定從菜單刪除「${item.label}」？`) && onRemove()}>從菜單刪除</button>
        </div>
      )}
    </article>
  )
}

function MenuTab({ child, onSetMenu }) {
  const menu = child.menu || []
  const [form, setForm] = useState({ icon: TASK_ICON_CHOICES[0], label: '', pay: '' })
  const update = (id, patch) => onSetMenu(child.id, menu.map((m) => (m.id === id ? { ...m, ...patch } : m)))
  return (
    <>
      <section className="lh-admin-card">
        <h2>自選菜單</h2>
        <p>這些不會自動出現，孩子在「今天」頁按「＋ 我想多做」自己挑。每項一天只能選一次，一天靠自選最多賺 {MENU_DAILY_CAP} 元（照原價算，你確認時加碼不受這個限制）。</p>
      </section>
      {menu.map((item) => (
        <MenuItemCard
          key={item.id}
          item={item}
          onChange={(patch) => update(item.id, patch)}
          onRemove={() => onSetMenu(child.id, menu.filter((m) => m.id !== item.id))}
        />
      ))}
      {menu.length === 0 && <p className="lh-empty">菜單是空的，孩子今天頁不會出現「我想多做」。</p>}
      <section className="lh-admin-card">
        <h2>加到菜單</h2>
        <IconPicker value={form.icon} onChange={(icon) => setForm((f) => ({ ...f, icon }))} />
        <input value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} placeholder="名稱，例如：跳繩 100 下" />
        <input type="number" inputMode="numeric" min="0" value={form.pay} onChange={(e) => setForm((f) => ({ ...f, pay: e.target.value }))} placeholder="價錢（元）" />
        <button
          className="lh-primary-button"
          onClick={() => {
            if (!form.label.trim()) {
              window.alert('請填項目名稱。')
              return
            }
            const pay = askInt(form.pay, { label: '價錢' })
            if (pay === null) return
            if (pay > MENU_DAILY_CAP && !window.confirm(`${pay} 元超過每天自選上限 ${MENU_DAILY_CAP} 元，孩子會點不了。還是要加嗎？`)) return
            onSetMenu(child.id, [...menu, makeMenuItem({ icon: form.icon, label: form.label.trim(), pay })])
            setForm((f) => ({ ...f, label: '', pay: '' }))
          }}
        >
          加到菜單
        </button>
      </section>
    </>
  )
}

// ── 爸媽獎勵 ──
function BonusTab({ child, onAddBonus, onRemoveBonus }) {
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const today = todayStr()
  const locked = isWeekPaid(child, weekStartOf(today))
  // 所有還沒結算的週的獎勵（包含上週沒結算的）
  const unsettled = Object.keys(child.days)
    .filter((date) => !isWeekPaid(child, weekStartOf(date)))
    .sort()
    .reverse()
    .flatMap((date) => (child.days[date].bonuses || []).map((b) => ({ ...b, date })))
  return (
    <>
      <section className="lh-admin-card">
        <h2>發獎勵給{child.name}</h2>
        <p>不用綁任務，按下去就算數，週六跟薪水一起結算。結算單上會單獨列「爸媽獎勵」。</p>
        {locked ? (
          <p className="lh-warn">這週已經結算了，今天不能再發。</p>
        ) : (
          <>
            <input type="number" inputMode="numeric" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="金額（元）" />
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="原因，例如：主動幫阿嬤提東西" />
            <button
              className="lh-primary-button"
              onClick={() => {
                const n = askInt(amount, { label: '獎勵金額', min: 1 })
                if (n === null) return
                if (!window.confirm(`確定發給${child.name} ${n} 元獎勵${reason.trim() ? `（${reason.trim()}）` : ''}？`)) return
                onAddBonus(child.id, { amount: n, reason: reason.trim() })
                setAmount('')
                setReason('')
              }}
            >
              發獎勵
            </button>
          </>
        )}
      </section>
      <section className="lh-admin-card">
        <h2>還沒結算的獎勵</h2>
        <p>結算前發錯都可以刪。</p>
        <div className="lh-admin-list">
          {unsettled.map((b) => (
            <article key={b.id} className="lh-admin-row">
              <img src={UI_ICON.gift} alt="" />
              <div><b>{b.amount} 元　{b.reason || '爸媽獎勵'}</b><span>{formatFull(b.date)}{b.by && `・${b.by}`}</span></div>
              <button onClick={() => window.confirm(`確定刪掉這筆 ${b.amount} 元獎勵${b.reason ? `（${b.reason}）` : ''}？`) && onRemoveBonus(child.id, b.date, b.id)}>刪除</button>
            </article>
          ))}
          {unsettled.length === 0 && <p className="lh-empty">目前沒有還沒結算的獎勵。</p>}
        </div>
      </section>
    </>
  )
}

// ── 存錢筒 ──
function SavingsTab({ child, onSetSaved, onCompleteGoal, onSetGoal }) {
  const [value, setValue] = useState('')
  return (
    <>
      <section className="lh-admin-card">
        <h2>存錢筒：{money(child.saved)}</h2>
        <p>結算時填的金額會自動加進來，用存錢筒付罰金也會自動扣掉。孩子從存錢筒拿錢出來花，或金額對不上時，可以在這裡改成實際的數字。</p>
        <input type="number" inputMode="numeric" min="0" value={value} onChange={(e) => setValue(e.target.value)} placeholder="存錢筒實際金額" />
        <button
          className="lh-primary-button"
          onClick={() => {
            const n = askInt(value, { label: '存錢筒金額', max: 999999 })
            if (n === null) return
            if (!window.confirm(`確定把存錢筒改成 ${n} 元？（目前 ${child.saved} 元）`)) return
            onSetSaved(child.id, n)
            setValue('')
          }}
        >
          更新金額
        </button>
      </section>

      <section className="lh-admin-card">
        <h2>存錢目標</h2>
        {child.goal ? (
          <>
            <p>{child.goal.label}，目標 {money(child.goal.amount)}，目前 {money(child.saved)}。</p>
            <button
              className="lh-primary-button"
              onClick={() => {
                const { label, amount } = child.goal
                const text = child.saved >= amount
                  ? `確定已經買了「${label}」？存錢筒會扣掉 ${amount} 元，剩 ${child.saved - amount} 元。`
                  : `存錢筒只有 ${child.saved} 元，離目標 ${amount} 元還差 ${amount - child.saved} 元。確定已經買了「${label}」？存錢筒會扣到 0 元。`
                if (window.confirm(text)) onCompleteGoal(child.id)
              }}
            >
              目標達成，已經買了
            </button>
            <button className="lh-secondary-button" onClick={() => onSetGoal(child.id, null)}>取消這個目標</button>
          </>
        ) : (
          <p>還沒有設定。孩子可以在「存錢」頁自己設。</p>
        )}
      </section>
    </>
  )
}

// ── 孩子 ──
function KidsTab({ childrenList, onPatchChild, onAddChild, onDeleteChild }) {
  const [form, setForm] = useState({ name: '', line: 'girl' })
  return (
    <>
      <section className="lh-admin-card">
        <h2>新增孩子</h2>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="孩子名字" />
        <div className="lh-segmented">
          {Object.entries(LINE_LABELS).map(([line, label]) => (
            <button key={line} className={form.line === line ? 'is-active' : ''} onClick={() => setForm((f) => ({ ...f, line }))}>{label}</button>
          ))}
        </div>
        <button
          className="lh-primary-button"
          onClick={() => {
            if (!form.name.trim()) {
              window.alert('請填孩子名字。')
              return
            }
            onAddChild(form.name.trim(), form.line)
            setForm({ name: '', line: 'girl' })
          }}
        >
          新增孩子
        </button>
      </section>
      <div className="lh-admin-list">
        {childrenList.map((item) => (
          <article key={item.id} className="lh-admin-row">
            <img src={(AVATAR[item.line] || AVATAR.girl).idle} alt="" />
            <div className="lh-inline-fields">
              <TextField value={item.name} label="孩子名字" onCommit={(name) => onPatchChild(item.id, { name })} aria-label="孩子名稱" />
              <span>{LINE_LABELS[item.line]}</span>
            </div>
            <div className="lh-row-actions">
              <button onClick={() => onPatchChild(item.id, { line: item.line === 'girl' ? 'boy' : 'girl' })}>換角色</button>
              <button
                disabled={childrenList.length <= 1}
                onClick={() => window.confirm(`確定刪除${item.name}？${item.name}的所有紀錄都會一起刪掉。`) && onDeleteChild(item.id)}
              >
                刪除
              </button>
            </div>
          </article>
        ))}
      </div>
    </>
  )
}

// ── 家長 ──
function ParentsTab({ parents, onSetParents }) {
  const [form, setForm] = useState({ name: '', pin: '' })
  const update = (id, patch) => onSetParents(parents.map((p) => (p.id === id ? { ...p, ...patch } : p)))
  const pinError = (pin, selfId) => {
    if (!/^\d{4}$/.test(pin)) return 'PIN 要剛好 4 個數字。'
    if (parents.some((p) => p.id !== selfId && p.pin === pin)) return '這個 PIN 已經有其他家長在用，請換一個。'
    return ''
  }
  return (
    <>
      <section className="lh-admin-card">
        <h2>家長與 PIN</h2>
        <p>預設 PIN 是 1234，孩子很容易猜到，建議改掉。輸入任一位家長的 PIN 都能進家長區，結算紀錄會記下是誰處理的。</p>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="家長名稱，例如：媽媽" />
        <input type="password" inputMode="numeric" maxLength={4} value={form.pin} onChange={(e) => setForm((f) => ({ ...f, pin: e.target.value.replace(/\D/g, '') }))} placeholder="4 位數 PIN" />
        <button
          className="lh-primary-button"
          onClick={() => {
            if (!form.name.trim()) {
              window.alert('請填家長名稱。')
              return
            }
            const error = pinError(form.pin, null)
            if (error) {
              window.alert(error)
              return
            }
            const id = Math.max(0, ...parents.map((p) => p.id)) + 1
            onSetParents([...parents, { id, name: form.name.trim(), pin: form.pin }])
            setForm({ name: '', pin: '' })
          }}
        >
          新增家長
        </button>
      </section>
      <div className="lh-admin-list">
        {parents.map((p) => (
          <article key={p.id} className="lh-admin-row">
            <div className="lh-parent-avatar">{p.name.slice(0, 1) || '家'}</div>
            <div className="lh-inline-fields">
              <TextField value={p.name} label="家長名稱" onCommit={(name) => update(p.id, { name })} aria-label="家長名稱" />
              <TextField
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={p.pin}
                label="PIN"
                validate={(pin) => pinError(pin, p.id)}
                onCommit={(pin) => {
                  update(p.id, { pin })
                  window.alert(`${p.name}的 PIN 已改成新的 4 位數，下次進家長區請用新 PIN。`)
                }}
                aria-label="家長 PIN"
              />
            </div>
            <button onClick={() => window.confirm(`確定刪除家長「${p.name}」？刪除後這組 PIN 就不能進家長區。`) && onSetParents(parents.filter((x) => x.id !== p.id))} disabled={parents.length <= 1}>刪除</button>
          </article>
        ))}
      </div>
    </>
  )
}

// ── 同步 ──
const STATUS_TEXT = {
  local: '只存在這台裝置，沒有上雲端',
  syncing: '同步中…',
  synced: '已同步',
  offline: '暫時連不上雲端，網路恢復後會自動補上傳',
  missing: '雲端找不到這個家庭，請確認代碼',
}

// 這台裝置的名字：帳本上記「誰・哪台」的「哪台」
function DeviceNameCard() {
  const [name, setName] = useState(savedDeviceName())
  const [saved, setSaved] = useState(false)
  const guess = guessDevice()
  function save(next) {
    const clean = next.trim().slice(0, 20)
    setDeviceName(clean)
    setName(clean)
    setSaved(true)
  }
  return (
    <section className="lh-admin-card">
      <h2>這台裝置叫什麼</h2>
      <p>帳本會記下每個動作是哪台裝置按的。每台各設一次，例如「客廳平板」「爸爸手機」「媽媽手機」。這個名字只存在這台，不會影響其他裝置。</p>
      <div className="lh-device-name">
        <input
          value={name}
          maxLength={20}
          placeholder={`沒填就自動判斷（目前判斷是：${guess}）`}
          onChange={(e) => { setName(e.target.value); setSaved(false) }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
          aria-label="這台裝置的名字"
        />
        <button className="lh-primary-button" onClick={() => save(name)}>儲存</button>
      </div>
      <div className="lh-device-quick">
        {['客廳平板', '爸爸手機', '媽媽手機'].map((label) => (
          <button key={label} className="lh-secondary-button" onClick={() => save(label)}>{label}</button>
        ))}
      </div>
      {saved && <p className="lh-ok">已儲存：這台之後在帳本上會顯示「{name || guess}」。</p>}
    </section>
  )
}

function SyncTab({ cloud }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [code, setCode] = useState('')
  const inCloud = cloud.code && cloud.code !== 'local'

  async function run(fn) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e.message || '暫時連不上雲端，請稍後再試。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <DeviceNameCard />
      <section className="lh-admin-card">
        <h2>雲端同步</h2>
        <p className={cloud.status === 'offline' || cloud.status === 'missing' ? 'lh-warn' : ''}>
          {STATUS_TEXT[cloud.status] || ''}
          {cloud.status === 'synced' && cloud.lastSynced && `（${cloud.lastSynced.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })}）`}
        </p>
        {inCloud && (
          <>
            <p>家庭代碼</p>
            <p className="lh-family-code">{cloud.code}</p>
            <p>其他裝置第一次打開時選「加入家庭」，輸入這組代碼就會看到一樣的紀錄。這組代碼等於你家的鑰匙，只給家人。</p>
            <button className="lh-primary-button" disabled={busy} onClick={() => run(cloud.syncNow)}>立即同步</button>
            <button
              className="lh-secondary-button"
              onClick={() => window.confirm('確定讓這台裝置離開家庭？這台會改成只存在本機，雲端上的紀錄不會刪除。') && cloud.leaveFamily()}
            >
              這台裝置離開家庭
            </button>
          </>
        )}
      </section>

      {!inCloud && (
        <>
          <section className="lh-admin-card">
            <h2>建立新家庭</h2>
            <p>把這台裝置現在的紀錄上傳到雲端，並產生一組家庭代碼。</p>
            <button className="lh-primary-button" disabled={busy} onClick={() => run(cloud.createFamily)}>建立新家庭</button>
          </section>
          <section className="lh-admin-card">
            <h2>加入家庭</h2>
            <input className="lh-code-input" value={code} onChange={(e) => setCode(formatCode(e.target.value))} placeholder="例如 KQ7M-3XPA" autoCapitalize="characters" autoComplete="off" />
            <p>加入後，這台裝置原本的紀錄會換成雲端上的紀錄。</p>
            <button className="lh-primary-button" disabled={busy || code.length !== 9} onClick={() => run(() => cloud.joinFamily(code))}>加入</button>
          </section>
        </>
      )}
      {error && <p className="lh-warn">{error}</p>}
    </>
  )
}

// ── 帳本：每個動作一行，誰、哪台、幾點做了什麼 ──
function BookTab({ child, book }) {
  const [limit, setLimit] = useState(150)
  const mine = book.filter((entry) => entry.childId === child.id)
  const shown = mine.slice(-limit)
  function exportCsv() {
    const blob = new Blob([bookToCsv(mine)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${child.name}的帳本-${todayStr()}.csv`
    document.body.appendChild(a)
    a.click()
    setTimeout(() => {
      a.remove()
      URL.revokeObjectURL(url)
    }, 1000)
  }
  return (
    <section className="lh-admin-card">
      <h2>{child.name}的帳本</h2>
      <p>每個動作都記一行，只會往下加，不會被改掉或蓋掉。幾台裝置同步時，帳本會合在一起。</p>
      <button className="lh-secondary-button lh-book-export" onClick={exportCsv} disabled={!mine.length}>匯出表格（Google 試算表可開）</button>
      <BookList entries={shown} grouped />
      {mine.length > shown.length && (
        <button className="lh-secondary-button" onClick={() => setLimit((n) => n + 300)}>看更早的紀錄</button>
      )}
    </section>
  )
}

export default function ParentView(props) {
  const { childrenList, activeId, parents, onBack, onSelectChild } = props
  const [tab, setTab] = useState('review')
  const child = childrenList.find((item) => item.id === activeId) || childrenList[0]
  const pendingCount = pendingTasks(child).length
  const payCount = payableWeeks(child).length

  const tabs = [
    ['review', pendingCount ? `待確認 ${pendingCount}` : '待確認'],
    ['pay', payCount ? `結算 ${payCount}` : '結算'],
    ['jobs', '常態任務'],
    ['menu', '自選菜單'],
    ['bonus', '爸媽獎勵'],
    ['savings', '存錢筒'],
    ['book', '帳本'],
    ['kids', '孩子'],
    ['parents', '家長'],
    ['sync', '同步'],
  ]

  return (
    <div className="lh-parent-layout">
      <aside className="lh-parent-side">
        <header className="lh-simple-head">
          <button className="lh-icon-button" onClick={onBack}>回</button>
          <div>
            <div className="lh-eyebrow">家長區</div>
            <h1>薪水管理</h1>
          </div>
        </header>
        <ChildSwitcher childrenList={childrenList} activeId={child.id} onSelect={onSelectChild} />
        <nav className="lh-parent-tabs">
          {tabs.map(([key, label]) => (
            <button key={key} className={tab === key ? 'is-active' : ''} onClick={() => setTab(key)}>{label}</button>
          ))}
        </nav>
      </aside>

      <main className="lh-parent-main" key={child.id}>
        {tab === 'review' && <ReviewTab child={child} {...props} />}
        {tab === 'pay' && <PayTab child={child} {...props} />}
        {tab === 'jobs' && <JobsTab key={child.id} child={child} {...props} />}
        {tab === 'menu' && <MenuTab child={child} {...props} />}
        {tab === 'bonus' && <BonusTab child={child} {...props} />}
        {tab === 'savings' && <SavingsTab child={child} {...props} />}
        {tab === 'book' && <BookTab child={child} book={props.book || []} />}
        {tab === 'kids' && <KidsTab {...props} />}
        {tab === 'parents' && <ParentsTab parents={parents} onSetParents={props.onSetParents} />}
        {tab === 'sync' && <SyncTab cloud={props.cloud} />}
      </main>
    </div>
  )
}
