import { formatFull } from '../utils/date.js'
import { describeEntry, entryDate, entryTime, whoText } from '../utils/book.js'

// 帳本的一行一行：時間｜誰・哪台｜做了什麼
function BookRow({ entry }) {
  return (
    <li className={`lh-book-row is-${entry.role || 'parent'} is-${entry.type}`}>
      <time>{entry.role === 'system' ? (entry.time || '') : entryTime(entry)}</time>
      <span className="lh-book-who">{whoText(entry)}</span>
      <span className="lh-book-what">{describeEntry(entry)}</span>
    </li>
  )
}

// grouped：照日期分段（新的在上面）；不分段就照時間順序
export default function BookList({ entries, grouped = false, empty = '還沒有紀錄。' }) {
  if (!entries.length) return <p className="lh-note-copy">{empty}</p>
  if (!grouped) {
    return <ul className="lh-book">{entries.map((entry) => <BookRow key={entry.id} entry={entry} />)}</ul>
  }
  const groups = new Map()
  for (const entry of [...entries].reverse()) {
    const date = entryDate(entry)
    if (!groups.has(date)) groups.set(date, [])
    groups.get(date).push(entry)
  }
  return (
    <div className="lh-book-groups">
      {[...groups.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([date, list]) => (
        <section key={date} className="lh-book-day">
          <h3>{date ? formatFull(date) : '開始記帳前'}</h3>
          <ul className="lh-book">{list.reverse().map((entry) => <BookRow key={entry.id} entry={entry} />)}</ul>
        </section>
      ))}
    </div>
  )
}
