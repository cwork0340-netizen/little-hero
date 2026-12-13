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
]

let seq = 0
export function newId() {
  seq += 1
  return Date.now() * 100 + (seq % 100)
}

export function makeJob({ icon, label, hint = '', pay }) {
  return { id: newId(), icon: icon || TASK_ICON_CHOICES[0], label, hint, pay }
}

// 預設的打工清單，家長可以在家長區自行修改
function defaultWeekday() {
  return [
    makeJob({ icon: ICON('toothbrush'), label: '刷牙洗臉', hint: '照顧好自己。', pay: 2 }),
    makeJob({ icon: ICON('backpack'), label: '整理書包', hint: '明天要帶的都放進去。', pay: 3 }),
    makeJob({ icon: ICON('homework'), label: '完成作業', hint: '寫完給爸媽看一下。', pay: 10 }),
    makeJob({ icon: ICON('tidy_toys'), label: '收好玩具', hint: '玩具回家。', pay: 3 }),
    makeJob({ icon: ICON('reading'), label: '閱讀 10 分鐘', hint: '挑一本喜歡的書。', pay: 5 }),
  ]
}

function defaultWeekend() {
  return [
    makeJob({ icon: ICON('toothbrush'), label: '刷牙洗臉', hint: '照顧好自己。', pay: 2 }),
    makeJob({ icon: ICON('tidy_toys'), label: '整理房間', hint: '床上和地板清乾淨。', pay: 5 }),
    makeJob({ icon: ICON('dishes'), label: '幫忙收碗', hint: '吃完把碗盤拿到水槽。', pay: 5 }),
    makeJob({ icon: ICON('reading'), label: '閱讀 20 分鐘', hint: '挑一本喜歡的書。', pay: 8 }),
  ]
}

export function makeChild(id, name, line = 'girl') {
  return {
    id,
    name,
    line,
    jobs: { weekday: defaultWeekday(), weekend: defaultWeekend() },
    days: {},       // 'YYYY-MM-DD' -> { tasks: [...] }
    payslips: [],   // 每週發薪紀錄
    saved: 0,       // 存錢筒裡的錢（家長發薪時填）
    goal: null,     // { label, amount }
    goalsDone: [],  // 達成過的目標
  }
}

export const CHILDREN_INIT = [
  makeChild(1, '小米', 'girl'),
  makeChild(2, '小安', 'boy'),
  makeChild(3, '菲菲', 'girl'),
]
