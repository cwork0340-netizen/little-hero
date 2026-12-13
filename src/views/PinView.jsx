import { useState } from 'react'

export default function PinView({ parents, onUnlock, onBack }) {
  const [value, setValue] = useState('')
  const [wrong, setWrong] = useState(false)

  function press(digit) {
    if (value.length >= 4) return
    const next = value + digit
    setValue(next)
    if (next.length < 4) return
    const parent = parents.find((item) => item.pin === next)
    if (parent) {
      setTimeout(() => onUnlock(parent), 180)
    } else {
      setWrong(true)
      setTimeout(() => {
        setWrong(false)
        setValue('')
      }, 620)
    }
  }

  return (
    <div className="lh-pin-page">
      <button className="lh-icon-button" onClick={onBack}>回</button>
      <div className="lh-pin-card">
        <div className="lh-eyebrow">家長區</div>
        <h1>輸入 PIN</h1>
        <p>{wrong ? 'PIN 不正確，請再試一次。' : '請輸入家長的 4 位數 PIN。'}</p>
        <div className={wrong ? 'lh-pin-dots is-wrong' : 'lh-pin-dots'}>
          {[0, 1, 2, 3].map((i) => <span key={i} className={i < value.length ? 'is-filled' : ''} />)}
        </div>
        <div className="lh-keypad">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, 'del'].map((key, index) => (
            <button
              key={`${key}-${index}`}
              disabled={key === ''}
              onClick={() => (key === 'del' ? setValue((current) => current.slice(0, -1)) : press(String(key)))}
            >
              {key === 'del' ? '←' : key}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
