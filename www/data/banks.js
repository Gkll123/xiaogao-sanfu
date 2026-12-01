/* 题库分类 + 考试规则（五科版）
 * 题库来源：易考通原始题库包 2025-11-27 导出
 *   航海学            5186 题（含 27 组气象传真图 × 10 小题 = 270 题）
 *   船舶操纵与避碰     3583 题
 *   船舶结构与货运     4279 题
 *   船舶管理          2638 题
 *   货物积载与系固     1214 题
 *
 * 【及格线规则】
 *   避碰（collision）：必碰，满分 100，90 分及格
 *   其余四科：满分 100，80 分及格
 */
window.QB_BANKS = {
  version: 5,
  groups: [
    { groupId: 'all', groupName: '全部题库' }
  ],
  objects: [
    { objectId: 'O_500', objectName: '500总吨及以上船舶二/三副', ruleId: 'R_STD' }
  ],
  banks: [
    { bankId: 'BK_NAVI', bankName: '航海学',           subjectKey: 'navigation', groupId: 'all', objectId: 'O_500', versionCode: 5, count: 5186 },
    { bankId: 'BK_COLL', bankName: '船舶操纵与避碰',   subjectKey: 'collision',  groupId: 'all', objectId: 'O_500', versionCode: 5, count: 3583 },
    { bankId: 'BK_CARG', bankName: '船舶结构与货运',   subjectKey: 'cargo',      groupId: 'all', objectId: 'O_500', versionCode: 5, count: 4279 },
    { bankId: 'BK_MGMT', bankName: '船舶管理',         subjectKey: 'management', groupId: 'all', objectId: 'O_500', versionCode: 5, count: 2638 },
    { bankId: 'BK_STOW', bankName: '货物积载与系固',   subjectKey: 'stowage',    groupId: 'all', objectId: 'O_500', versionCode: 5, count: 1214 }
  ],

  /* 及格线：满分统一 100；避碰 90，其余 80 */
  passLine: {
    collision:  90,
    navigation: 80,
    management: 80,
    cargo:      80,
    stowage:    80
  },

  rules: [
    {
      ruleId: 'R_STD', ruleName: '海事局标准考场', totalTime: 150,
      totalScore: 100, allQuestionNum: 160,
      ruleitemList: [{ questionType: 1, name: '选择题', num: 160, score: 0.625 }]
    },
    {
      ruleId: 'R_LITE', ruleName: '轻量模拟（60题）', totalTime: 60,
      totalScore: 100, allQuestionNum: 60,
      ruleitemList: [{ questionType: 1, name: '选择题', num: 60, score: 1.667 }]
    },
    {
      ruleId: 'R_FULL', ruleName: '全真模拟（全题库）', totalTime: 0,
      totalScore: 100, allQuestionNum: 0,
      ruleitemList: [{ questionType: 1, name: '选择题', num: 0, score: 0 }]
    }
  ]
};

/* 取某科及格线：避碰 90，其余 80 */
window.QB_PASS_LINE = function (subjectKey) {
  const m = (window.QB_BANKS && window.QB_BANKS.passLine) || {};
  return m[subjectKey] || 80;
};