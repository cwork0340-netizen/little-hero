import { useState } from 'react'
import { AVATAR, LINE_LABELS } from '../data/avatar.js'
import { TASK_ICON_CHOICES, makeJob } from '../data/tasks.js'
import { formatFull, formatMonthDay, todayStr, weekStartOf } from '../utils/date.js'
import { payableWeeks, pendingTasks, weekSummary } from '../utils/ledger.js'
import ChildSwitcher from './ChildSwitcher.jsx'
import { money } from './money.js'

function toPay(value) {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 9999) : 0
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

function NewJobForm({ title, buttonText, onSubmit }) {
  const [form, setForm] = useState({ icon: TASK_ICON_CHOICES[0], label: '', hint: '', pay: '' })
  function submit() {
    if (!form.label.trim()) return
    onSubmit({ icon: form.icon, label: form.label.trim(), hint: form.hint.trim(), pay: toPay(form.pay) })
    setForm({ icon: form.icon, label: '', hint: '', pay: '' })
  }
  return (
    <section className="lh-admin-card">
      <h2>{title}</h2>
      <IconPicker value={form.icon} onChange={(icon) => setForm((f) => ({ ...f, icon }))} />
      <input value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} placeholder="任務名稱，例如：洗車" />
      <input value={form.hint} onChange={(e) => setForm((f) => ({ ...f, hint: e.target.value }))} placeholder="給孩子看的短提醒（可不填）" />
      <input type="number" inputMode="numeric" min="0" value={form.pay} onChange={(e) => setForm((f) => ({ ...f, pay: e.target.value }))} placeholder="價錢（元）" />
      <button className="lh-primary-button" onClick={submit}>{buttonText}</button>
    </section>
  )
}

// ── 待確認 ──
function ReviewTab({ child, onReviewTask, onApproveAll }) {
  const list = pendingTasks(child)
  return (
    <>
      <section className="lh-admin-card">
        <h2>等你確認的打工</h2>
        <p>孩子打勾後會出現在這裡，確認過的才算錢。</p>
        {list.length > 1 && (
          <button className="lh-primary-button" onClick={() => onApproveAll(child.id)}>全部確認（{list.length} 項）</button>
        )}
      </section>
      <div className="lh-admin-list">
        {list.map(({ date, task }) => (
          <article key={task.id} className="lh-admin-row">
            <img src={task.icon} alt="" />
            <div><b>{task.label}　{task.pay} 元</b><span>{formatFull(date)}</span></div>
            <div className="lh-row-actions">
              <button className="is-ok" onClick={() => onReviewTask(child.id, date, task.id, true)}>確認</button>
              <button onClick={() => onReviewTask(child.id, date, task.id, false)}>退回</button>
            </div>
          </article>
        ))}
        {list.length === 0 && <p className="lh-empty">目前沒有要確認的。</p>}
      </div>
    </>
  )
}

// ── 發薪 ──
function PayslipItems({ items }) {
  if (!items.length) return <p className="lh-note-copy">這週沒有確認過的打工。</p>
  return (
    <table className="lh-slip">
      <tbody>
        {items.map((item) => (
          <tr key={`${item.label}-${item.pay}`}>
            <td>{item.label}</td>
            <td>{item.pay} 元 × {item.count}</td>
            <td>{money(item.subtotal)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function PayCard({ child, week, onPayWeek }) {
  const [saved, setSaved] = useState('')
  const blocked = week.pendingCount > 0
  return (
    <section className="lh-admin-card lh-pay-card">
      <h2>{formatMonthDay(week.weekStart)} – {formatMonthDay(week.weekEnd)} 薪水單</h2>
      <PayslipItems items={week.items} />
      <p className="lh-slip-total">合計 <b>{money(week.total)}</b></p>
      {blocked ? (
        <p className="lh-warn">還有 {week.pendingCount} 項待確認，先到「待確認」處理完才能發薪。</p>
      ) : (
        <>
          {week.weekEnd === todayStr() && (
            <p className="lh-note-copy">發薪後這一週（包含今天）就不能再打勾，建議今天的打工都做完、確認完再發。</p>
          )}
          <label className="lh-field">
            <span>這週放進存錢筒多少？</span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max={week.total}
              value={saved}
              onChange={(e) => setSaved(e.target.value)}
              placeholder="0"
            />
          </label>
          <button
            className="lh-primary-button"
            onClick={() => {
              const keep = Math.min(toPay(saved), week.total)
              if (window.confirm(`確定已發給${child.name} ${week.total} 元現金，其中 ${keep} 元放進存錢筒？`)) {
                onPayWeek(child.id, week.weekStart, keep)
              }
            }}
          >
            已發放 {money(week.total)} 現金
          </button>
        </>
      )}
    </section>
  )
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
        <section className="lh-admin-card"><h2>發薪日</h2><p>每週日可以發這一週的薪水，目前沒有要發的。</p></section>
      )}
      {showRunning && (
        <section className="lh-admin-card">
          <h2>這週到目前（週日發）</h2>
          <PayslipItems items={thisWeek.items} />
          <p className="lh-slip-total">目前 <b>{money(thisWeek.total)}</b>{thisWeek.pendingCount > 0 && `，另有 ${thisWeek.pendingCount} 項待確認`}</p>
        </section>
      )}
      {child.payslips.length > 0 && (
        <section className="lh-admin-card">
          <h2>發薪紀錄</h2>
          <div className="lh-history">
            {[...child.payslips].reverse().map((slip) => (
              <div key={slip.id}>
                <span>{formatMonthDay(slip.weekStart)} – {formatMonthDay(slip.weekEnd)}</span>
                <b>{money(slip.total)}（存 {slip.saved}）・{slip.paidBy} {slip.paidAt} 發</b>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

// ── 打工清單 ──
function JobsTab({ child, onSetJobs, onAddExtraTask, onRemoveTodayTask }) {
  const [key, setKey] = useState('weekday')
  const jobs = child.jobs[key]
  const today = todayStr()
  const todayTasks = child.days[today]?.tasks || []

  function update(index, patch) {
    onSetJobs(child.id, key, jobs.map((job, i) => (i === index ? { ...job, ...patch } : job)))
  }
  function move(index, delta) {
    const next = [...jobs]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    onSetJobs(child.id, key, next)
  }
  function remove(index) {
    onSetJobs(child.id, key, jobs.filter((_, i) => i !== index))
  }

  return (
    <>
      <section className="lh-admin-card">
        <h2>每天固定的打工</h2>
        <p>平日（週一到週五）和假日（週六、週日）各一套，每天會自動出現。改了之後，今天還沒打勾的項目也會跟著改。</p>
        <div className="lh-segmented">
          <button className={key === 'weekday' ? 'is-active' : ''} onClick={() => setKey('weekday')}>平日</button>
          <button className={key === 'weekend' ? 'is-active' : ''} onClick={() => setKey('weekend')}>假日</button>
        </div>
      </section>

      <div className="lh-admin-list">
        {jobs.map((job, index) => (
          <article key={job.id} className="lh-admin-row lh-job-row">
            <img src={job.icon} alt="" />
            <div className="lh-inline-fields">
              <input value={job.label} onChange={(e) => update(index, { label: e.target.value })} aria-label="任務名稱" />
              <label className="lh-pay-input">
                <input type="number" inputMode="numeric" min="0" value={job.pay} onChange={(e) => update(index, { pay: toPay(e.target.value) })} aria-label="價錢" />
                <span>元</span>
              </label>
            </div>
            <div className="lh-row-actions">
              <button onClick={() => move(index, -1)} disabled={index === 0} aria-label="往上">↑</button>
              <button onClick={() => move(index, 1)} disabled={index === jobs.length - 1} aria-label="往下">↓</button>
              <button onClick={() => remove(index)}>刪除</button>
            </div>
          </article>
        ))}
        {jobs.length === 0 && <p className="lh-empty">這套清單還是空的。</p>}
      </div>

      <NewJobForm
        title={`新增${key === 'weekday' ? '平日' : '假日'}固定打工`}
        buttonText="加入清單"
        onSubmit={(job) => onSetJobs(child.id, key, [...jobs, makeJob(job)])}
      />

      <NewJobForm
        title="今天臨時加一份打工"
        buttonText="加到今天"
        onSubmit={(task) => onAddExtraTask(child.id, task)}
      />

      <section className="lh-admin-card">
        <h2>今天的清單</h2>
        <div className="lh-admin-list">
          {todayTasks.map((task) => (
            <article key={task.id} className="lh-admin-row">
              <img src={task.icon} alt="" />
              <div><b>{task.label}　{task.pay} 元</b><span>{task.extra ? '臨時' : '固定'}・{{ todo: '還沒做', pending: '等確認', approved: '已確認' }[task.status]}</span></div>
              {task.status !== 'approved' && <button onClick={() => onRemoveTodayTask(child.id, task.id)}>從今天移除</button>}
            </article>
          ))}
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
        <p>發薪時填的金額會自動加進來。孩子從存錢筒拿錢出來花，或金額對不上時，可以在這裡改成實際的數字。</p>
        <input type="number" inputMode="numeric" min="0" value={value} onChange={(e) => setValue(e.target.value)} placeholder="存錢筒實際金額" />
        <button
          className="lh-primary-button"
          onClick={() => {
            if (value === '') return
            onSetSaved(child.id, toPay(value))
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
                if (window.confirm(`確定已經買了「${child.goal.label}」？存錢筒會扣掉 ${child.goal.amount} 元。`)) onCompleteGoal(child.id)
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
function KidsTab({ childrenList, onPatchChild, onAddChild }) {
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
            if (!form.name.trim()) return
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
              <input value={item.name} onChange={(e) => onPatchChild(item.id, { name: e.target.value })} aria-label="孩子名稱" />
              <span>{LINE_LABELS[item.line]}</span>
            </div>
            <button onClick={() => onPatchChild(item.id, { line: item.line === 'girl' ? 'boy' : 'girl' })}>換角色</button>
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
  return (
    <>
      <section className="lh-admin-card">
        <h2>家長與 PIN</h2>
        <p>預設 PIN 是 1234，孩子很容易猜到，建議改掉。輸入任一位家長的 PIN 都能進家長區，發薪紀錄會記下是誰發的。</p>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="家長名稱，例如：媽媽" />
        <input type="password" inputMode="numeric" maxLength={4} value={form.pin} onChange={(e) => setForm((f) => ({ ...f, pin: e.target.value.replace(/\D/g, '') }))} placeholder="4 位數 PIN" />
        <button
          className="lh-primary-button"
          onClick={() => {
            if (!form.name.trim() || !/^\d{4}$/.test(form.pin)) return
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
              <input value={p.name} onChange={(e) => update(p.id, { name: e.target.value })} aria-label="家長名稱" />
              <input type="password" inputMode="numeric" maxLength={4} value={p.pin} onChange={(e) => update(p.id, { pin: e.target.value.replace(/\D/g, '') })} aria-label="家長 PIN" />
            </div>
            <button onClick={() => onSetParents(parents.filter((x) => x.id !== p.id))} disabled={parents.length <= 1}>刪除</button>
          </article>
        ))}
      </div>
    </>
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
    ['pay', payCount ? `發薪 ${payCount}` : '發薪'],
    ['jobs', '打工清單'],
    ['savings', '存錢筒'],
    ['kids', '孩子'],
    ['parents', '家長'],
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

      <main className="lh-parent-main">
        {tab === 'review' && <ReviewTab child={child} {...props} />}
        {tab === 'pay' && <PayTab child={child} {...props} />}
        {tab === 'jobs' && <JobsTab key={child.id} child={child} {...props} />}
        {tab === 'savings' && <SavingsTab child={child} {...props} />}
        {tab === 'kids' && <KidsTab {...props} />}
        {tab === 'parents' && <ParentsTab parents={parents} onSetParents={props.onSetParents} />}
      </main>
    </div>
  )
}
