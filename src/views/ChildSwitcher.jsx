import { AVATAR } from '../data/avatar.js'

export default function ChildSwitcher({ childrenList, activeId, onSelect }) {
  return (
    <div className="lh-child-switcher">
      {childrenList.map((child) => {
        const avatar = AVATAR[child.line] || AVATAR.girl
        return (
          <button
            key={child.id}
            className={child.id === activeId ? 'lh-child-chip is-active' : 'lh-child-chip'}
            onClick={() => onSelect(child.id)}
          >
            <img src={avatar.idle} alt="" />
            <span>{child.name}</span>
          </button>
        )
      })}
    </div>
  )
}
