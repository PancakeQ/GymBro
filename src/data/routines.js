export const ROUTINE_PRESET_PACKS = [
  {
    id: "ppl",
    name: "推拉腿 (Push / Pull / Legs)",
    badge: "3 天循環",
    desc: "經典三分化，推、拉、下肢分日專攻",
    routines: [
      {
        key: "ppl_push",
        short: "Push 推",
        title: "Push 推日：胸 / 肩 / 三頭",
        visibleInToday: true,
        ids: ["bench", "incline_db_bench", "ohp", "pec_fly", "db_lateral_raise", "tricep_pushdown"]
      },
      {
        key: "ppl_pull",
        short: "Pull 拉",
        title: "Pull 拉日：背 / 後三角 / 二頭",
        visibleInToday: true,
        ids: ["lat_pulldown", "barbell_row", "seated_cable_row", "facepull", "db_bicep_curl", "hammer_curl"]
      },
      {
        key: "ppl_legs",
        short: "Legs 腿",
        title: "Legs 腿日：下肢 / 核心",
        visibleInToday: true,
        ids: ["squat", "rdl", "leg_press", "leg_curl", "calf_raise", "hanging_leg_raise"]
      }
    ]
  },
  {
    id: "upper_lower",
    name: "上下半身 (Upper / Lower)",
    badge: "4 天循環",
    desc: "上肢與下肢交替訓練，頻率與恢復兼顧",
    routines: [
      {
        key: "ul_upper_a",
        short: "Upper A",
        title: "Upper A：上肢主推拉",
        visibleInToday: true,
        ids: ["bench", "barbell_row", "db_shoulder_press", "lat_pulldown", "db_lateral_raise", "tricep_pushdown"]
      },
      {
        key: "ul_lower_a",
        short: "Lower A",
        title: "Lower A：深蹲主導下肢",
        visibleInToday: true,
        ids: ["squat", "db_rdl", "leg_press", "leg_curl", "calf_raise", "cable_crunch"]
      },
      {
        key: "ul_upper_b",
        short: "Upper B",
        title: "Upper B：上肢肌肥大補強",
        visibleInToday: true,
        ids: ["incline_db_bench", "seated_cable_row", "ohp", "pec_fly", "facepull", "db_bicep_curl"]
      },
      {
        key: "ul_lower_b",
        short: "Lower B",
        title: "Lower B：硬舉主導下肢",
        visibleInToday: true,
        ids: ["deadlift", "bulgarian_split_squat", "leg_extension", "leg_curl", "calf_raise", "hanging_leg_raise"]
      }
    ]
  },
  {
    id: "full_body",
    name: "全身訓練 (Full Body A/B/C)",
    badge: "3 天全身",
    desc: "每次涵蓋全身大肌群，適合一週 2–3 練",
    routines: [
      {
        key: "fb_a",
        short: "全身 A",
        title: "Full Body A：深蹲 + 臥推 + 划船",
        visibleInToday: true,
        ids: ["squat", "bench", "seated_cable_row", "db_lateral_raise", "tricep_pushdown"]
      },
      {
        key: "fb_b",
        short: "全身 B",
        title: "Full Body B：硬舉 + 肩推 + 下拉",
        visibleInToday: true,
        ids: ["deadlift", "ohp", "lat_pulldown", "pec_fly", "db_bicep_curl"]
      },
      {
        key: "fb_c",
        short: "全身 C",
        title: "Full Body C：RDL + 上斜推 + 補強",
        visibleInToday: true,
        ids: ["rdl", "incline_db_bench", "machine_row", "facepull", "hanging_leg_raise"]
      }
    ]
  }
];

export const DEFAULT_ROUTINES = JSON.parse(JSON.stringify(ROUTINE_PRESET_PACKS[0].routines));

export const DEFAULT_ROUTINE_TEMPLATES = ROUTINE_PRESET_PACKS.flatMap((pack) =>
  pack.routines.map((r) => ({
    ...JSON.parse(JSON.stringify(r)),
    packId: pack.id,
    packName: pack.name
  }))
);
