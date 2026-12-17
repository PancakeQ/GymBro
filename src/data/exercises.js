export const EQUIPMENT_OPTIONS = [
  "槓鈴 (Barbell)",
  "啞鈴 (Dumbbell)",
  "機台 (Machine)",
  "Cable / 滑輪",
  "徒手 (Bodyweight)"
];

export function parseEquipmentState(equip, customEquip = "") {
  const rawEquip = String(equip || "").trim();
  const rawCustom = String(customEquip || "").trim();
  if (rawCustom) {
    return { base: "機台 (Machine)", code: rawCustom };
  }
  const machineCodeMatch = rawEquip.match(/^機[台臺]\s*[-－—]\s*(.+)$/);
  if (machineCodeMatch) {
    return { base: "機台 (Machine)", code: machineCodeMatch[1].trim() };
  }
  if (rawEquip === "機台" || rawEquip === "機台 (Machine)" || rawEquip === "機械" || rawEquip.startsWith("機台")) {
    return { base: "機台 (Machine)", code: "" };
  }
  if (rawEquip.includes("滑輪") || rawEquip.toLowerCase().includes("cable")) {
    return { base: "Cable / 滑輪", code: "" };
  }
  if (rawEquip.includes("啞鈴") || rawEquip.toLowerCase().includes("dumbbell")) {
    return { base: "啞鈴 (Dumbbell)", code: "" };
  }
  if (rawEquip.includes("徒手") || rawEquip.toLowerCase().includes("bodyweight")) {
    return { base: "徒手 (Bodyweight)", code: "" };
  }
  if (EQUIPMENT_OPTIONS.includes(rawEquip)) {
    return { base: rawEquip, code: "" };
  }
  return { base: "槓鈴 (Barbell)", code: "" };
}

export function formatEquipmentLabel(equip, customEquip = "") {
  const { base, code } = parseEquipmentState(equip, customEquip);
  if (base === "機台 (Machine)") {
    return code ? `機台-${code}` : "機台";
  }
  return base;
}

export const BASE_EXERCISE_LIBRARY = [
  // 下肢 (Legs)
  { id: "squat", name: "Squat 深蹲", cat: "下肢", equip: "槓鈴 (Barbell)", weight: 60, unit: "kg", reps: 8, sets: 4, weightTier: "large", cue: "核心繃緊、膝蓋對齊腳尖，穩定控制離心" },
  { id: "front_squat", name: "Front Squat 前蹲舉", cat: "下肢", equip: "槓鈴 (Barbell)", weight: 50, unit: "kg", reps: 8, sets: 4, weightTier: "large", cue: "手肘抬高維持軀幹直立" },
  { id: "deadlift", name: "Deadlift 傳統硬舉", cat: "下肢", equip: "槓鈴 (Barbell)", weight: 80, unit: "kg", reps: 6, sets: 4, weightTier: "large", cue: "槓鈴貼近脛骨，臀腿同時發力啟動" },
  { id: "rdl", name: "Romanian Deadlift (RDL)", cat: "下肢", equip: "槓鈴 (Barbell)", weight: 60, unit: "kg", reps: 10, sets: 4, weightTier: "large", cue: "髖關節後推，感受膕繩肌拉伸" },
  { id: "db_rdl", name: "DB RDL 啞鈴羅馬尼亞硬舉", cat: "下肢", equip: "啞鈴 (Dumbbell)", weight: 20, unit: "kg", reps: 12, sets: 4, weightTier: "medium", cue: "啞鈴貼腿下放，背部保持中立" },
  { id: "leg_press", name: "Leg Press 腿推", cat: "下肢", equip: "機台 (Machine)", weight: 100, unit: "kg", reps: 12, sets: 4, weightTier: "large", cue: "下放時尾椎不離椅墊，雙腳均勻推蹬" },
  { id: "hack_squat", name: "Hack Squat 哈克深蹲", cat: "下肢", equip: "機台 (Machine)", weight: 60, unit: "kg", reps: 10, sets: 4, weightTier: "large", cue: "下背貼緊靠墊，深蹲至大腿平行以上" },
  { id: "bulgarian_split_squat", name: "Bulgarian Split Squat 保加利亞分腿蹲", cat: "下肢", equip: "啞鈴 (Dumbbell)", weight: 12, unit: "kg", reps: 10, sets: 3, weightTier: "medium", cue: "重心微前傾強化臀肌或直立強化股四頭" },
  { id: "leg_extension", name: "Leg Extension 坐姿腿伸張", cat: "下肢", equip: "機台 (Machine)", weight: 35, unit: "kg", reps: 12, sets: 4, weightTier: "medium", cue: "頂峰停頓 1 秒，離心慢放" },
  { id: "leg_curl", name: "Leg Curl 腿後勾", cat: "下肢", equip: "機台 (Machine)", weight: 35, unit: "kg", reps: 12, sets: 4, weightTier: "medium", cue: "骨盆貼緊椅墊不借力" },
  { id: "calf_raise", name: "Standing Calf Raise 站姿提踵", cat: "下肢", equip: "機台 (Machine)", weight: 40, unit: "kg", reps: 15, sets: 4, weightTier: "medium", cue: "底部充分拉伸 1 秒，頂峰完全墊高" },

  // 胸 (Chest)
  { id: "bench", name: "Bench Press 槓鈴臥推", cat: "胸", equip: "槓鈴 (Barbell)", weight: 50, unit: "kg", reps: 8, sets: 4, weightTier: "large", cue: "肩胛後收下壓、腳踩穩地面" },
  { id: "incline_bench", name: "Incline Bench Press 上斜槓鈴臥推", cat: "胸", equip: "槓鈴 (Barbell)", weight: 40, unit: "kg", reps: 10, sets: 4, weightTier: "large", cue: "集中上胸發力，手肘微內收" },
  { id: "db_bench", name: "DB Bench Press 啞鈴臥推", cat: "胸", equip: "啞鈴 (Dumbbell)", weight: 18, unit: "kg", reps: 10, sets: 4, weightTier: "medium", cue: "啞鈴軌跡微向內收，控制下放幅度" },
  { id: "incline_db_bench", name: "Incline DB Press 上斜啞鈴臥推", cat: "胸", equip: "啞鈴 (Dumbbell)", weight: 16, unit: "kg", reps: 12, sets: 4, weightTier: "medium", cue: "椅背約 30 度，穩定肩胛骨" },
  { id: "machine_chest_press", name: "Machine Chest Press 機械胸推", cat: "胸", equip: "機台 (Machine)", weight: 40, unit: "kg", reps: 12, sets: 4, weightTier: "large", cue: "吐氣推起，保持胸肌張力" },
  { id: "pec_fly", name: "Pec Deck Fly 蝴蝶機夾胸", cat: "胸", equip: "機台 (Machine)", weight: 30, unit: "kg", reps: 15, sets: 4, weightTier: "medium", cue: "頂峰夾緊停頓 1 秒，控制離心" },
  { id: "cable_fly", name: "Cable Fly 滑輪夾胸", cat: "胸", equip: "Cable / 滑輪", weight: 10, unit: "kg", reps: 15, sets: 3, weightTier: "small", cue: "軀幹穩定，感受胸肌中縫擠壓" },
  { id: "dips", name: "Chest Dips 雙槓撐體", cat: "胸", equip: "徒手 (Bodyweight)", weight: 0, unit: "kg", reps: 10, sets: 3, weightTier: "small", cue: "軀幹微前傾針對下胸與三頭" },

  // 背 (Back)
  { id: "pull_up", name: "Pull-Up 引體向上", cat: "背", equip: "徒手 (Bodyweight)", weight: 0, unit: "kg", reps: 8, sets: 4, weightTier: "small", cue: "沉肩啟動，胸口找單槓" },
  { id: "lat_pulldown", name: "Lat Pulldown 滑輪下拉", cat: "背", equip: "Cable / 滑輪", weight: 45, unit: "kg", reps: 12, sets: 4, weightTier: "medium", cue: "手肘往兩側下方帶，避免聳肩" },
  { id: "barbell_row", name: "Barbell Row 槓鈴划船", cat: "背", equip: "槓鈴 (Barbell)", weight: 50, unit: "kg", reps: 10, sets: 4, weightTier: "large", cue: "維持軀幹角度，拉向下腹位置" },
  { id: "seated_cable_row", name: "Seated Cable Row 坐姿滑輪划船", cat: "背", equip: "Cable / 滑輪", weight: 45, unit: "kg", reps: 12, sets: 4, weightTier: "medium", cue: "挺胸不駝背，肩胛骨後夾" },
  { id: "machine_row", name: "Machine Row 機械水平划船", cat: "背", equip: "機台 (Machine)", weight: 45, unit: "kg", reps: 12, sets: 4, weightTier: "large", cue: "手肘帶動背肌收縮，不甩身體" },
  { id: "machine_pulldown", name: "Vertical Row 機械垂直拉", cat: "背", equip: "機台 (Machine)", weight: 50, unit: "kg", reps: 12, sets: 4, weightTier: "large", cue: "全程控制離心，感受闊背肌拉伸" },
  { id: "db_row", name: "Single-Arm DB Row 單臂啞鈴划船", cat: "背", equip: "啞鈴 (Dumbbell)", weight: 20, unit: "kg", reps: 12, sets: 3, weightTier: "medium", cue: "弧線拉向髖部，避免過度轉體" },

  // 肩 (Shoulders)
  { id: "ohp", name: "Overhead Press 槓鈴肩推", cat: "肩", equip: "槓鈴 (Barbell)", weight: 30, unit: "kg", reps: 8, sets: 4, weightTier: "large", cue: "臀腹收緊，槓鈴直線通過頭頂" },
  { id: "db_shoulder_press", name: "DB Shoulder Press 啞鈴肩推", cat: "肩", equip: "啞鈴 (Dumbbell)", weight: 14, unit: "kg", reps: 10, sets: 4, weightTier: "medium", cue: "手肘略微前傾約 30 度保護肩關節" },
  { id: "machine_shoulder_press", name: "Machine Shoulder Press 機械肩推", cat: "肩", equip: "機台 (Machine)", weight: 30, unit: "kg", reps: 12, sets: 4, weightTier: "medium", cue: "慢下控制，不在底部完全放鬆" },
  { id: "db_lateral_raise", name: "Lateral Raise 啞鈴側平舉", cat: "肩", equip: "啞鈴 (Dumbbell)", weight: 7, unit: "kg", reps: 15, sets: 4, weightTier: "small", cue: "微前傾以三角肌中束帶起，不聳肩" },
  { id: "cable_lateral_raise", name: "Cable Lateral Raise 滑輪側平舉", cat: "肩", equip: "Cable / 滑輪", weight: 5, unit: "kg", reps: 15, sets: 3, weightTier: "small", cue: "保持持續張力，控制回放" },
  { id: "facepull", name: "Face Pull 臉拉", cat: "肩", equip: "Cable / 滑輪", weight: 12, unit: "kg", reps: 15, sets: 4, weightTier: "small", cue: "拉向眉心兩側並做外旋，強化後三角" },
  { id: "rear_delt_fly", name: "Reverse Pec Deck 反向飛鳥", cat: "肩", equip: "機台 (Machine)", weight: 25, unit: "kg", reps: 15, sets: 3, weightTier: "small", cue: "水平外展，避免斜方肌過度代償" },

  // 手臂 (Arms)
  { id: "db_bicep_curl", name: "DB Bicep Curl 啞鈴二頭彎舉", cat: "手臂", equip: "啞鈴 (Dumbbell)", weight: 10, unit: "kg", reps: 12, sets: 3, weightTier: "small", cue: "手肘貼緊身體兩側，離心慢放" },
  { id: "hammer_curl", name: "Hammer Curl 錘式彎舉", cat: "手臂", equip: "啞鈴 (Dumbbell)", weight: 12, unit: "kg", reps: 12, sets: 3, weightTier: "small", cue: "掌心相對，強化肱肌與前臂" },
  { id: "cable_curl", name: "Cable Bicep Curl 滑輪二頭彎舉", cat: "手臂", equip: "Cable / 滑輪", weight: 15, unit: "kg", reps: 12, sets: 3, weightTier: "small", cue: "頂峰擠壓 1 秒，不前後晃動" },
  { id: "tricep_pushdown", name: "Tricep Pushdown 滑輪三頭下壓", cat: "手臂", equip: "Cable / 滑輪", weight: 17.5, unit: "kg", reps: 12, sets: 3, weightTier: "small", cue: "大臂固定貼身，前臂完整伸直" },
  { id: "overhead_tricep_ext", name: "Overhead Tricep Extension 過頭三頭伸展", cat: "手臂", equip: "Cable / 滑輪", weight: 15, unit: "kg", reps: 12, sets: 3, weightTier: "small", cue: "充分拉伸三頭肌長頭" },

  // 核心 (Core)
  { id: "hanging_leg_raise", name: "Hanging Leg Raise 懸垂舉腿", cat: "核心", equip: "徒手 (Bodyweight)", weight: 0, unit: "kg", reps: 12, sets: 3, weightTier: "small", cue: "捲動骨盆向上，避免單純靠髖屈肌甩腿" },
  { id: "cable_crunch", name: "Cable Crunch 跪姿滑輪捲腹", cat: "核心", equip: "Cable / 滑輪", weight: 25, unit: "kg", reps: 15, sets: 3, weightTier: "medium", cue: "固定髖部，以胸椎捲曲帶動腹肌收縮" },
  { id: "plank", name: "Plank 平板支撐（秒）", cat: "核心", equip: "徒手 (Bodyweight)", weight: 0, unit: "kg", reps: 60, sets: 3, weightTier: "small", cue: "骨盆微後傾、臀腹夾緊，每組計秒數" }
];
