import { useState } from 'react'
import { formatCode } from '../utils/cloud.js'

// 第一次打開（或還沒選過）時：建立家庭／加入家庭／只存在這台
export default function SetupView({ cloud, onDone }) {
  const [mode, setMode] = useState('choose')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState('')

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

  if (created) {
    return (
      <div className="lh-page-card lh-setup">
        <div className="lh-eyebrow">建立完成</div>
        <h1>你家的家庭代碼</h1>
        <p className="lh-family-code">{created}</p>
        <p className="lh-note-copy">其他裝置第一次打開時，選「加入家庭」並輸入這組代碼，就會看到一樣的紀錄。之後在家長區的「同步」分頁也找得到這組代碼。</p>
        <button className="lh-primary-button" onClick={onDone}>開始使用</button>
      </div>
    )
  }

  return (
    <div className="lh-page-card lh-setup">
      <div className="lh-eyebrow">第一次設定</div>
      <h1>要讓家裡的裝置共用紀錄嗎？</h1>
      <p className="lh-note-copy">上雲端後，平板和爸媽的手機會看到同一份紀錄，換裝置也不會不見。</p>

      {mode === 'choose' && (
        <div className="lh-setup-actions">
          <button className="lh-primary-button" disabled={busy} onClick={() => run(async () => setCreated(await cloud.createFamily()))}>
            {busy ? '建立中…' : '建立新家庭（用這台的紀錄）'}
          </button>
          <button className="lh-secondary-button" onClick={() => setMode('join')}>我有家庭代碼，加入家庭</button>
          <button className="lh-link-button" onClick={() => { cloud.useLocalOnly(); onDone() }}>先不要，只存在這台</button>
        </div>
      )}

      {mode === 'join' && (
        <div className="lh-setup-actions">
          <input
            className="lh-code-input"
            value={code}
            onChange={(e) => setCode(formatCode(e.target.value))}
            placeholder="例如 KQ7M-3XPA"
            autoCapitalize="characters"
            autoComplete="off"
          />
          <p className="lh-note-copy">加入後，這台裝置原本的紀錄會換成家裡雲端上的紀錄。</p>
          <button className="lh-primary-button" disabled={busy || code.length !== 9} onClick={() => run(async () => { await cloud.joinFamily(code); onDone() })}>
            {busy ? '連線中…' : '加入'}
          </button>
          <button className="lh-link-button" onClick={() => setMode('choose')}>返回</button>
        </div>
      )}

      {error && <p className="lh-warn">{error}</p>}
    </div>
  )
}
