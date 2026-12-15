const V4 = '/assets/little-hero-v4'
const ICON = (name) => `${V4}/icons/tasks/${name}.webp`

export const TASK_ICON_CHOICES = [
  ICON('toothbrush'),
  ICON('backpack'),
  ICON('homework'),
  ICON('tidy_toys'),
  ICON('reading'),
  ICON('shower'),
  ICON('dishes'),
  ICON('breakfast'),
  ICON('folded_clothes'),
  ICON('water_cup'),
  ICON('water_flowers'),
  ICON('pet_bowl'),
  ICON('shoes'),
  ICON('recorder'),
  ICON('jump_rope'),
  ICON('bicycle'),
  ICON('ball'),
  ICON('swimming'),
  ICON('trash'),
  ICON('broom'),
  ICON('make_bed'),
  ICON('cooking'),
]

// 畫面上的小圖示（取代表情符號，平板和手機看起來一樣）
const UI = (name) => `${V4}/ui/${name}.webp`
export const UI_ICON = {
  gift: UI('gift'),
  clock: UI('alarm_clock'),
  piggy: UI('piggy_bank'),
  coins: UI('coins'),
  fine: UI('fine'),
  raise: UI('raise'),
}

let seq = 0
export function newId() {
  seq += 1
  return Date.now() * 100 + (seq % 100)
}

export const SCHOOL_DAYS = [1, 2, 3, 4, 5]
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]
export const WEEKEND = [0, 6]

// 一項固定任務（打工）
//   days      哪幾天出現，0 = 星期日 … 6 = 星期六
//   deadline  期限 'HH:MM'，空字串表示沒有期限
//   lateStep  每遲幾分鐘扣一次
//   lateFine  每次扣幾元（可以扣到負數，變成罰金）
export function makeJob({ icon, label, hint = '', pay, days = EVERY_DAY, deadline = '', lateStep = 5, lateFine = 1 }) {
  return {
    id: newId(),
    icon: icon || TASK_ICON_CHOICES[0],
    label,
    hint,
    pay,
    days: [...days].sort(),
    deadline,
    lateStep,
    lateFine,
  }
}

// 預設的固定任務，家長可以在家長區自行修改
export function defaultJobs() {
  return [
    makeJob({ icon: ICON('shoes'), label: '出門上課', hint: '準時出門不遲到。', pay: 5, days: SCHOOL_DAYS, deadline: '07:40', lateStep: 5, lateFine: 1 }),
    makeJob({ icon: ICON('toothbrush'), label: '刷牙洗臉', hint: '照顧好自己。', pay: 2, days: EVERY_DAY }),
    makeJob({ icon: ICON('backpack'), label: '整理書包', hint: '明天要帶的都放進去。', pay: 3, days: [0, 1, 2, 3, 4] }),
    makeJob({ icon: ICON('homework'), label: '完成作業', hint: '寫完給爸媽看一下。', pay: 10, days: SCHOOL_DAYS }),
    makeJob({ icon: ICON('tidy_toys'), label: '整理房間', hint: '床上和地板清乾淨。', pay: 5, days: WEEKEND }),
    makeJob({ icon: ICON('reading'), label: '閱讀 10 分鐘', hint: '挑一本喜歡的書。', pay: 5, days: EVERY_DAY }),
  ]
}

// 自選任務菜單：不會自動出現，孩子自己挑當天要做哪幾項
//   一天靠自選最多賺 MENU_DAILY_CAP 元（算孩子點的時候的原價，爸媽事後加碼不算在內）
export const MENU_DAILY_CAP = 20

export function makeMenuItem({ icon, label, pay }) {
  return { id: newId(), icon: icon || TASK_ICON_CHOICES[0], label, pay }
}

export function defaultMenu() {
  return [
    makeMenuItem({ icon: ICON('jump_rope'), label: '跳繩 100 下', pay: 5 }),
    makeMenuItem({ icon: ICON('bicycle'), label: '騎腳踏車', pay: 8 }),
    makeMenuItem({ icon: ICON('dishes'), label: '洗碗', pay: 5 }),
    makeMenuItem({ icon: ICON('folded_clothes'), label: '摺衣服', pay: 3 }),
    makeMenuItem({ icon: ICON('water_flowers'), label: '澆花', pay: 2 }),
  ]
}

export function makeChild(id, name, line = 'girl') {
  return {
    id,
    name,
    line,
    jobs: defaultJobs(),
    menu: defaultMenu(),
    days: {},       // 'YYYY-MM-DD' -> { tasks: [...], bonuses: [...] }
    payslips: [],   // 每週結算紀錄
    saved: 0,       // 存錢筒裡的錢（家長結算時填）
    goal: null,     // { label, amount }
    goalsDone: [],  // 達成過的目標
  }
}

export const CHILDREN_INIT = [
  makeChild(1, '菲菲', 'girl'),
]
