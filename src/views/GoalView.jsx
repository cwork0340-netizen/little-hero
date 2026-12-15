import { useState } from 'react'
import { money } from './money.js'
import { UI_ICON } from '../data/tasks.js'

export default function GoalView({ child, onSetGoal }) {
  const [editing, setEditing] = useState(!child.goal)
  const [label, setLabel] = useState(child.goal?.label || '')
  const [amount, setAmount] = useState(child.goal?.amount || '')

  const goal = child.goal
  const percent = goal ? Math.min(100, Math.round((child.saved / goal.amount) * 100)) : 0
  const left = goal ? Math.max(0, goal.amount - child.saved) : 0

  function submit() {
    const value = Number(amount)
    if (!label.trim()) {
      window.alert('先寫你想買什麼喔！')
      return
    }
    if (!Number.isInteger(value) || value <= 0) {
      window.alert('要多少錢？請寫 1 元以上的整數。')
      return
    }
    onSetGoal({ label: label.trim(), amount: value })
    setEditing(false)
  }

  return (
    <div className="lh-page-card">
      <header className="lh-simple-head">
        <div>
          <div className="lh-eyebrow">{child.name} 的存錢筒</div>
          <h1>存錢目標</h1>
        </div>
      </header>

      <section className="lh-piggy">
        <img className="lh-piggy-img" src={UI_ICON.piggy} alt="" />
        <span>存錢筒裡有</span>
        <b>{money(child.saved)}</b>
        <small>每週六結算時，爸媽會記下你放進存錢筒多少錢。</small>
      </section>

      {goal && !editing && (
        <section className="lh-admin-card lh-goal-card">
          <h2>想買：{goal.label}</h2>
          <div className="lh-progress is-big"><span style={{ width: `${percent}%` }} /></div>
          <p className="lh-note-title">
            {left === 0 ? '存夠了！去跟爸媽說吧。' : `已經存到 ${percent}%，還差 ${money(left)}。`}
          </p>
          <p className="lh-note-copy">目標金額 {money(goal.amount)}</p>
          <button className="lh-secondary-button" onClick={() => setEditing(true)}>換一個目標</button>
        </section>
      )}

      {editing && (
        <section className="lh-admin-card">
          <h2>{goal ? '換一個目標' : '我想存錢買…'}</h2>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="例如：樂高" />
          <input
            type="number"
            inputMode="numeric"
            min="1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="要多少錢？"
          />
          <button className="lh-primary-button" onClick={submit}>就是它了</button>
          {goal && <button className="lh-secondary-button" onClick={() => setEditing(false)}>先不換</button>}
        </section>
      )}

      {child.goalsDone.length > 0 && (
        <section className="lh-admin-card">
          <h2>已經達成的目標</h2>
          <div className="lh-history">
            {[...child.goalsDone].reverse().map((item, index) => (
              <div key={`${item.date}-${index}`}><span>{item.date}</span><b>{item.label}（{money(item.amount)}）</b></div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
