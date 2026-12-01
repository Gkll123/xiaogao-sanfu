/* ============================================================
 * autobak.js v3 —— 不覆盖 / 不降级 / 轮转历史 / 卸载重装自动找回
 * 关键：Android 11+ 上 listBackups 只返回「本应用拥有」的 MediaStore 行，
 *       卸载重装后旧文件 owner 变 NULL → 查不到。所以这里改成
 *       「按候选文件名逐个 readText 探测」（File 直读，需 MANAGE_EXTERNAL_STORAGE）
 *       + listBackups 双路，任何一路命中都能合并恢复。
 * ============================================================ */
(function () {
  'use strict';
/* [SEED] 打包时内置的最全快照，Download 全读不到时兵底 */
window.__SEED_JSON = "{\"app\": \"小高学三副\", \"v\": 7, \"user\": {\"navigation\": {\"answers\": {\"e83967c5f185463ab252076d39d16210\": {\"p\": \"D\", \"ok\": true, \"t\": 1795886269512, \"ch\": \"\", \"sec\": \"\"}, \"a9755a7905e74c0d8056d355109dc621\": {\"p\": \"C\", \"ok\": true, \"t\": 1795886271470, \"ch\": \"\", \"sec\": \"\"}, \"0e226b30e4be4539bd9401898eae5d27\": {\"p\": \"A\", \"ok\": true, \"t\": 1795886283539, \"ch\": \"\", \"sec\": \"\"}, \"3024816e93cc43e4b7b42a1e46a7c9e9\": {\"p\": \"A\", \"ok\": true, \"t\": 1795886285282, \"ch\": \"\", \"sec\": \"\"}, \"57fd4dcdc01547f2ba3a66e5ae0ab829\": {\"p\": \"B\", \"ok\": true, \"t\": 1795886296865, \"ch\": \"\", \"sec\": \"\"}, \"461486341ff34f5e98897d58bf16e43f\": {\"p\": \"D\", \"ok\": true, \"t\": 1795959402052, \"ch\": \"\", \"sec\": \"\"}, \"ab5d153a61ee433ebeac88783b4ca50a\": {\"p\": \"A\", \"ok\": true, \"t\": 1795959416228, \"ch\": \"\", \"sec\": \"\"}, \"454f0d0e93334c6d859299c1e2fb543e\": {\"p\": \"B\", \"ok\": true, \"t\": 1795959425489, \"ch\": \"\", \"sec\": \"\"}, \"f841614672ae4d4599c50d9a905e13c3\": {\"p\": \"C\", \"ok\": true, \"t\": 1795959463407, \"ch\": \"\", \"sec\": \"\"}, \"30bdc1bf7f8641a4882534b4fb23332d\": {\"p\": \"D\", \"ok\": true, \"t\": 1795959472521, \"ch\": \"\", \"sec\": \"\"}, \"a87b408370ea4fed9a16bfff3e28a7d0\": {\"p\": \"B\", \"ok\": true, \"t\": 1795959576179, \"ch\": \"\", \"sec\": \"\"}, \"b4551db9e50f43d99461d5d6f540e99e\": {\"p\": \"D\", \"ok\": true, \"t\": 1795959764053, \"ch\": \"\", \"sec\": \"\"}, \"176f87620f914a33a7947456689e5ac9\": {\"p\": \"C\", \"ok\": true, \"t\": 1795959768915, \"ch\": \"\", \"sec\": \"\"}, \"63f1c62934fc46b4a09f9ee8b085ee76\": {\"p\": \"B\", \"ok\": false, \"t\": 1795960200510, \"ch\": \"\", \"sec\": \"\"}, \"de4f838e93b44e6387a8be8a86386772\": {\"p\": \"A\", \"ok\": true, \"t\": 1795929849805, \"ch\": \"\", \"sec\": \"\"}, \"21cb7a103e3d43d1_01\": {\"p\": \"A\", \"ok\": false, \"t\": 1795935454971, \"ch\": \"\", \"sec\": \"\"}, \"7bc1c0eccacf411d91945a2c07f6a9fa\": {\"p\": \"D\", \"ok\": true, \"t\": 1795959549122, \"ch\": \"\", \"sec\": \"\"}, \"13952c45205a4f4299711af6ea051794\": {\"p\": \"B\", \"ok\": false, \"t\": 1795960048997, \"ch\": \"\", \"sec\": \"\"}, \"14a57b307db2473e9705f53a482e74a7\": {\"p\": \"D\", \"ok\": true, \"t\": 1795960193573, \"ch\": \"\", \"sec\": \"\"}, \"bc519819aede47889850a44ab50631c9\": {\"p\": \"B\", \"ok\": true, \"t\": 1795960222535, \"ch\": \"\", \"sec\": \"\"}, \"b3dcf6c0992f498f841909428bfb6ceb\": {\"p\": \"C\", \"ok\": false, \"t\": 1795960229594, \"ch\": \"\", \"sec\": \"\"}, \"184ac241bf6a47c682987d335d4a9869\": {\"p\": \"D\", \"ok\": true, \"t\": 1795990516438, \"ch\": \"\", \"sec\": \"\"}}, \"wrong\": {\"f7d435c7d41e4c7c_01\": {\"c\": 1, \"t\": 1795886351115}, \"7bc1c0eccacf411d91945a2c07f6a9fa\": {\"c\": 1, \"t\": 1795907350883}, \"13952c45205a4f4299711af6ea051794\": {\"c\": 1, \"t\": 1795960048997}, \"14a57b307db2473e9705f53a482e74a7\": {\"c\": 1, \"t\": 1795915899790}, \"bc519819aede47889850a44ab50631c9\": {\"c\": 1, \"t\": 1795916323080}, \"21cb7a103e3d43d1_01\": {\"c\": 1, \"t\": 1795935454971}, \"63f1c62934fc46b4a09f9ee8b085ee76\": {\"c\": 1, \"t\": 1795960200510}, \"b3dcf6c0992f498f841909428bfb6ceb\": {\"c\": 1, \"t\": 1795960229594}}, \"fav\": [], \"notes\": {}}, \"collision\": {\"answers\": {\"f8d0e82db0ff45c8828270bf60f0cbe1\": {\"p\": \"A\", \"ok\": true, \"t\": 1795924724406, \"ch\": \"\", \"sec\": \"\"}, \"0b32270ec5dc4d52897dfed9c6599bb7\": {\"p\": \"A\", \"ok\": true, \"t\": 1795924726118, \"ch\": \"\", \"sec\": \"\"}, \"8e71afb9efc24d21ab57ff9155c76470\": {\"p\": \"A\", \"ok\": false, \"t\": 1795924726803, \"ch\": \"\", \"sec\": \"\"}, \"3b5aaac79f5d4acb8f4240cde8136ab7\": {\"p\": \"A\", \"ok\": true, \"t\": 1795997810606, \"ch\": \"\", \"sec\": \"\"}, \"55e0a1426b134a09b658d144474de6e9\": {\"p\": \"C\", \"ok\": true, \"t\": 1795997837405, \"ch\": \"\", \"sec\": \"\"}, \"8fa9bbb25d3e4d36911dff80559b2681\": {\"p\": \"C\", \"ok\": false, \"t\": 1795997874603, \"ch\": \"\", \"sec\": \"\"}, \"ef746c96785a456fbd7a27b6163300a0\": {\"p\": \"D\", \"ok\": true, \"t\": 1795997988612, \"ch\": \"\", \"sec\": \"\"}, \"045b2f212ab44ddb99b4448cba3cf323\": {\"p\": \"A\", \"ok\": true, \"t\": 1795998086045, \"ch\": \"\", \"sec\": \"\"}, \"c54128c61541454bb75fe3f02460db61\": {\"p\": \"A\", \"ok\": true, \"t\": 1795998138042, \"ch\": \"\", \"sec\": \"\"}, \"e04caa7e24a84eefb4df5f983556fc0b\": {\"p\": \"B\", \"ok\": false, \"t\": 1795998180404, \"ch\": \"\", \"sec\": \"\"}, \"22a2b72d3bd648c1b2086449f46ece09\": {\"p\": \"C\", \"ok\": true, \"t\": 1795998248313, \"ch\": \"\", \"sec\": \"\"}, \"d87bdad81b864800b7c5842feaccf36c\": {\"p\": \"C\", \"ok\": true, \"t\": 1795998298212, \"ch\": \"\", \"sec\": \"\"}, \"8290e31e37ad4306a4e24bea4bedbd53\": {\"p\": \"A\", \"ok\": true, \"t\": 1795998375051, \"ch\": \"\", \"sec\": \"\"}, \"69323732aa3546b0af3cf9d95de42aea\": {\"p\": \"A\", \"ok\": true, \"t\": 1795998482470, \"ch\": \"\", \"sec\": \"\"}, \"4e3b6a38d42f4ab0aa59e2843d7fa04e\": {\"p\": \"A\", \"ok\": false, \"t\": 1795998522014, \"ch\": \"\", \"sec\": \"\"}, \"4a2fcbddff06469995ccb6ab2ac0e5d0\": {\"p\": \"C\", \"ok\": false, \"t\": 1795998561389, \"ch\": \"\", \"sec\": \"\"}, \"c30a1573b8bd46b792cb2ccf7e3d4602\": {\"p\": \"A\", \"ok\": true, \"t\": 1795998686432, \"ch\": \"\", \"sec\": \"\"}, \"4677ac125ba9412396eb701d4085243f\": {\"p\": \"A\", \"ok\": false, \"t\": 1795998686687, \"ch\": \"\", \"sec\": \"\"}, \"5af608ecb5de42259f6b2240f5a1a0ae\": {\"p\": \"C\", \"ok\": false, \"t\": 1795998722777, \"ch\": \"\", \"sec\": \"\"}, \"ea733afbbe5b416f8d440f5b53500486\": {\"p\": \"C\", \"ok\": true, \"t\": 1796000233318, \"ch\": \"\", \"sec\": \"\"}, \"b9e630a64f1e4a36b4a2bd5ded296df6\": {\"p\": \"B\", \"ok\": true, \"t\": 1796000352822, \"ch\": \"\", \"sec\": \"\"}, \"14c4c1c25db24a4d9ea1553f5cc84a48\": {\"p\": \"C\", \"ok\": true, \"t\": 1796000559874, \"ch\": \"\", \"sec\": \"\"}, \"5cde81c7c8e94be4931f057469e2a9e9\": {\"p\": \"B\", \"ok\": true, \"t\": 1796001753035, \"ch\": \"\", \"sec\": \"\"}, \"a4f7744d2c4b4abd930bdf2ce025bc1a\": {\"p\": \"C\", \"ok\": true, \"t\": 1796001754928, \"ch\": \"\", \"sec\": \"\"}, \"203bd985fda34ac185024242145220ef\": {\"p\": \"C\", \"ok\": true, \"t\": 1796001768689, \"ch\": \"\", \"sec\": \"\"}, \"0f658898feff4d129a381e47850c0cf3\": {\"p\": \"A\", \"ok\": true, \"t\": 1796001832346, \"ch\": \"\", \"sec\": \"\"}, \"db5bf190808440c0ada8f66fed1ea6fb\": {\"p\": \"B\", \"ok\": true, \"t\": 1796001842878, \"ch\": \"\", \"sec\": \"\"}, \"67e2c5efb1cc46cb9f027f071dcba460\": {\"p\": \"A\", \"ok\": true, \"t\": 1796001877910, \"ch\": \"\", \"sec\": \"\"}, \"b84376c949db4dd4b5858c19ae7184f1\": {\"p\": \"C\", \"ok\": true, \"t\": 1796001940494, \"ch\": \"\", \"sec\": \"\"}, \"b48ad7f04cb74dceac88d418dc0fc70b\": {\"p\": \"B\", \"ok\": true, \"t\": 1796001961240, \"ch\": \"\", \"sec\": \"\"}, \"1d66e21fcf1f4db48ea35959dedfc0cd\": {\"p\": \"B\", \"ok\": true, \"t\": 1796002056831, \"ch\": \"\", \"sec\": \"\"}, \"9abf4660c2f444ecb24388d671e01b32\": {\"p\": \"C\", \"ok\": true, \"t\": 1796002269517, \"ch\": \"\", \"sec\": \"\"}, \"3d92ce44390549aeb31734e86f3f6dbd\": {\"p\": \"B\", \"ok\": true, \"t\": 1796002320647, \"ch\": \"\", \"sec\": \"\"}, \"98dcc5fdd9884fd8b081dc8f64f0ffb1\": {\"p\": \"B\", \"ok\": true, \"t\": 1796002386316, \"ch\": \"\", \"sec\": \"\"}, \"c4b92139b4e4489cbeb96e81a5c08725\": {\"p\": \"D\", \"ok\": true, \"t\": 1796002398088, \"ch\": \"\", \"sec\": \"\"}, \"23717e6f311f4951852e35bb8cc58967\": {\"p\": \"B\", \"ok\": false, \"t\": 1796002432105, \"ch\": \"\", \"sec\": \"\"}, \"89b3ed076fce45ab8e3e254f68426afa\": {\"p\": \"B\", \"ok\": true, \"t\": 1796003187017, \"ch\": \"\", \"sec\": \"\"}, \"5f01e857c9a54372a91cc42103500fe6\": {\"p\": \"C\", \"ok\": true, \"t\": 1796003233973, \"ch\": \"\", \"sec\": \"\"}, \"35731a7aa5b84e1892d46ee90fbb9247\": {\"p\": \"B\", \"ok\": true, \"t\": 1796003245901, \"ch\": \"\", \"sec\": \"\"}, \"a5907824c48f4710984129fb7c870a8c\": {\"p\": \"D\", \"ok\": true, \"t\": 1796003278377, \"ch\": \"\", \"sec\": \"\"}, \"c259078a990247e3bcb7607e7cdc1a73\": {\"p\": \"B\", \"ok\": true, \"t\": 1796003383925, \"ch\": \"\", \"sec\": \"\"}, \"b9592c1d0163401e8b4f20ef8eefdc45\": {\"p\": \"A\", \"ok\": false, \"t\": 1796003402078, \"ch\": \"\", \"sec\": \"\"}, \"4babd36bbf6b4f418003fb6d7bf18ddf\": {\"p\": \"A\", \"ok\": true, \"t\": 1796003738519, \"ch\": \"\", \"sec\": \"\"}, \"a2282a42d1b447479108373d2cf437cf\": {\"p\": \"C\", \"ok\": true, \"t\": 1796003754933, \"ch\": \"\", \"sec\": \"\"}, \"a97fd67fe2454f6b8a9218a45bbad7b3\": {\"p\": \"A\", \"ok\": false, \"t\": 1796004087301, \"ch\": \"\", \"sec\": \"\"}, \"11b3ee53337b4e298eab5889645f5149\": {\"p\": \"B\", \"ok\": true, \"t\": 1796004580571, \"ch\": \"\", \"sec\": \"\"}, \"3f1482ae79894d29a0bfc7c2e029ba36\": {\"p\": \"D\", \"ok\": false, \"t\": 1796004768322, \"ch\": \"\", \"sec\": \"\"}, \"c4ab9cf781cb4056852d18a380ed6c6c\": {\"p\": \"B\", \"ok\": true, \"t\": 1796005219950, \"ch\": \"\", \"sec\": \"\"}, \"ebacbe1f4c5f422998f0f2254b9388cb\": {\"p\": \"B\", \"ok\": true, \"t\": 1796005233188, \"ch\": \"\", \"sec\": \"\"}, \"7701e8c02ff64af48276accf6ecceb4e\": {\"p\": \"A\", \"ok\": true, \"t\": 1796005279178, \"ch\": \"\", \"sec\": \"\"}, \"a5bee60bd65742af8214da029bdf4550\": {\"p\": \"B\", \"ok\": true, \"t\": 1796005424402, \"ch\": \"\", \"sec\": \"\"}, \"be21c70d53614c2eb576f8c5bae98bb6\": {\"p\": \"D\", \"ok\": true, \"t\": 1796005518153, \"ch\": \"\", \"sec\": \"\"}, \"993296301e6b4e609f18b812bbfd3ee9\": {\"p\": \"D\", \"ok\": false, \"t\": 1796005625476, \"ch\": \"\", \"sec\": \"\"}, \"38d8ba1337384163a77a86bc9874ff27\": {\"p\": \"A\", \"ok\": true, \"t\": 1796005779404, \"ch\": \"\", \"sec\": \"\"}, \"ba38f0732c1045a38784f876719830e1\": {\"p\": \"A\", \"ok\": true, \"t\": 1796005787908, \"ch\": \"\", \"sec\": \"\"}, \"eb0e1a3065c242759740c19d25cdcf09\": {\"p\": \"D\", \"ok\": true, \"t\": 1796005838816, \"ch\": \"\", \"sec\": \"\"}, \"d47a9ea16b5d41779b23c827b7acd313\": {\"p\": \"C\", \"ok\": true, \"t\": 1796005988518, \"ch\": \"\", \"sec\": \"\"}, \"a8857ce7de8e47558afac89fb99fb17e\": {\"p\": \"D\", \"ok\": true, \"t\": 1796006015683, \"ch\": \"\", \"sec\": \"\"}, \"a303effcb261461f9f28a6f1cce62141\": {\"p\": \"B\", \"ok\": true, \"t\": 1796006041137, \"ch\": \"\", \"sec\": \"\"}, \"e050c4077a9e421aa49fba4d0ed4f0ea\": {\"p\": \"B\", \"ok\": true, \"t\": 1796006142617, \"ch\": \"\", \"sec\": \"\"}, \"8419e5d4e53d4588bbd7d3999eaf6ac6\": {\"p\": \"D\", \"ok\": true, \"t\": 1796006166656, \"ch\": \"\", \"sec\": \"\"}, \"576e5a031e394876a075beec24d26d7e\": {\"p\": \"D\", \"ok\": true, \"t\": 1796006215183, \"ch\": \"\", \"sec\": \"\"}, \"a98bcd5d808e42f69a1fd8d1c126d488\": {\"p\": \"A\", \"ok\": true, \"t\": 1796006373799, \"ch\": \"\", \"sec\": \"\"}, \"bf7cc8cafd1940c89ba710799ed32b55\": {\"p\": \"B\", \"ok\": true, \"t\": 1796006705093, \"ch\": \"\", \"sec\": \"\"}, \"beece351b4b64bda98b0632c44c46016\": {\"p\": \"B\", \"ok\": false, \"t\": 1796006718055, \"ch\": \"\", \"sec\": \"\"}, \"0b273af4491049ebb670b8e6c5ec5fbf\": {\"p\": \"C\", \"ok\": true, \"t\": 1796008386989, \"ch\": \"\", \"sec\": \"\"}}, \"wrong\": {\"8e71afb9efc24d21ab57ff9155c76470\": {\"c\": 1, \"t\": 1795924726803}, \"8fa9bbb25d3e4d36911dff80559b2681\": {\"c\": 1, \"t\": 1795997874603}, \"e04caa7e24a84eefb4df5f983556fc0b\": {\"c\": 1, \"t\": 1795998180404}, \"4e3b6a38d42f4ab0aa59e2843d7fa04e\": {\"c\": 1, \"t\": 1795998522014}, \"4a2fcbddff06469995ccb6ab2ac0e5d0\": {\"c\": 1, \"t\": 1795998561389}, \"4677ac125ba9412396eb701d4085243f\": {\"c\": 1, \"t\": 1795998686687}, \"5af608ecb5de42259f6b2240f5a1a0ae\": {\"c\": 1, \"t\": 1795998722777}, \"23717e6f311f4951852e35bb8cc58967\": {\"c\": 1, \"t\": 1796002432105}, \"b9592c1d0163401e8b4f20ef8eefdc45\": {\"c\": 1, \"t\": 1796003402079}, \"a97fd67fe2454f6b8a9218a45bbad7b3\": {\"c\": 1, \"t\": 1796004087301}, \"3f1482ae79894d29a0bfc7c2e029ba36\": {\"c\": 1, \"t\": 1796004768322}, \"993296301e6b4e609f18b812bbfd3ee9\": {\"c\": 1, \"t\": 1796005625476}, \"beece351b4b64bda98b0632c44c46016\": {\"c\": 1, \"t\": 1796006718055}}, \"fav\": [], \"notes\": {}}, \"cargo\": {\"answers\": {}, \"wrong\": {}, \"fav\": [], \"notes\": {}}, \"management\": {\"answers\": {}, \"wrong\": {}, \"fav\": [], \"notes\": {}}, \"stowage\": {\"answers\": {}, \"wrong\": {}, \"fav\": [], \"notes\": {}}}, \"history\": [{\"t\": 1795999473279, \"scope\": \"cur\", \"name\": \"船舶管理\", \"right\": 0, \"total\": 160, \"used\": 38}, {\"t\": 1796000634894, \"scope\": \"real\", \"name\": \"真实考场 · 500总吨及以上船舶二/三副\", \"right\": 0, \"total\": 160, \"used\": 18, \"score\": 0, \"pass\": false, \"ruleId\": \"R_STD\"}], \"log\": {\"2026-11-29\": 23, \"2026-11-30\": 44}, \"settings\": {\"dark\": true, \"eye\": false, \"autoNext\": true, \"examAutoNext\": true, \"shuffleOpt\": false, \"autoRemove\": true, \"hideWrong\": false, \"crossWrong\": false, \"autoTts\": false, \"fs\": 18, \"rate\": 1, \"voice\": \"phone\", \"dailyGoal\": 5000, \"examDays\": 0, \"examBase\": \"\", \"xt\": {\"bankId\": null, \"objectId\": \"O_500\", \"ruleId\": \"R_STD\", \"studyMode\": \"exercise\"}, \"theme\": \"jade\", \"_goal10\": true}, \"blocked\": {\"navigation\": []}, \"sets\": [], \"subj\": \"collision\", \"lastPractice\": {\"key\": \"navigation\", \"mode\": \"sequence\", \"items\": [{\"k\": \"navigation\", \"i\": \"ec2924588e8744129eefb075b29710ff\"}, {\"k\": \"navigation\", \"i\": \"1498cca5b64a4d469494f1c573c54e80\"}, {\"k\": \"navigation\", \"i\": \"fa6e5daf0bf543ab93d3a2d9bf4acb52\"}, {\"k\": \"navigation\", \"i\": \"61e9a534c17d47b7ad14a26cabf506d5\"}, {\"k\": \"navigation\", \"i\": \"6eac50f6370c4f3890a41105fdf3c162\"}, {\"k\": \"navigation\", \"i\": \"262722816f1949af91585e381211cb85\"}, {\"k\": \"navigation\", \"i\": \"21dbcd4c4bd5423db85290a84a7e6a3d\"}, {\"k\": \"navigation\", \"i\": \"6a5df03dfbca40fa8e51ae6bb71decdf\"}, {\"k\": \"navigation\", \"i\": \"f2968d8ca38e4588b924eeb96b091852\"}, {\"k\": \"navigation\", \"i\": \"3a5b0ad4ce6e496388348e1e05e76e8e\"}, {\"k\": \"navigation\", \"i\": \"11dfd41e90314c1281953b14230daa28\"}, {\"k\": \"navigation\", \"i\": \"3dbf765cc9104185b1940c06b1e084ec\"}, {\"k\": \"navigation\", \"i\": \"341e8fa204c8465c835acaef758b6ea5\"}, {\"k\": \"navigation\", \"i\": \"092f2691a1944772b0d2d4be4a2c4cc0\"}, {\"k\": \"navigation\", \"i\": \"7eab238a93034513802e4367644983fc\"}, {\"k\": \"navigation\", \"i\": \"04390024016c4fd1bb314dbc5819f360\"}, {\"k\": \"navigation\", \"i\": \"9e8de2e6fbf64294bc1305e2f8f39ba2\"}, {\"k\": \"navigation\", \"i\": \"8b745a9b37ea42b69283ded5502f762b\"}, {\"k\": \"navigation\", \"i\": \"007bbd6dba24462eaa493f38e145c509\"}, {\"k\": \"navigation\", \"i\": \"ceecac8b82ee41ba83abac174da53b6e\"}, {\"k\": \"navigation\", \"i\": \"2221ee65b6f54e688dc3b234bd81811d\"}, {\"k\": \"navigation\", \"i\": \"ce9f59b374504ca891aba10874e05dcc\"}, {\"k\": \"navigation\", \"i\": \"5bb7b38c764048d4b67dd56ac363615c\"}, {\"k\": \"navigation\", \"i\": \"9acf1419a1914b7493b0ef4e73acdef8\"}, {\"k\": \"navigation\", \"i\": \"17c9c3a34495469da54eebefa14964e9\"}, {\"k\": \"navigation\", \"i\": \"9c518d7f553e4f7a951e8b24f6597c94\"}, {\"k\": \"navigation\", \"i\": \"bfe77fb468084473bb9b23cec2ab9238\"}, {\"k\": \"navigation\", \"i\": \"310b4fb3dbce474786c15031821d9b0d\"}, {\"k\": \"navigation\", \"i\": \"993c978c5c0749e4bcb2b49d85815100\"}, {\"k\": \"navigation\", \"i\": \"189611920b6141009559f2f2a99358eb\"}, {\"k\": \"navigation\", \"i\": \"959c8aab66924764bc3f052e08773fdd\"}, {\"k\": \"navigation\", \"i\": \"4b72473df52244c5966ebd925081e65c\"}, {\"k\": \"navigation\", \"i\": \"0fdd2d2793854a41ab3187cdbb726520\"}, {\"k\": \"navigation\", \"i\": \"2a71c57d4ac64d5cad42e09ab4cb05cd\"}, {\"k\": \"navigation\", \"i\": \"a9a5e51b04674dd4b10da6441e626e38\"}, {\"k\": \"navigation\", \"i\": \"a7e4809b5996480c804318669d0fb047\"}, {\"k\": \"navigation\", \"i\": \"22156e72a5d44ecf90bb892c071c4108\"}, {\"k\": \"navigation\", \"i\": \"092e4485c99144debef8e123090256ae\"}, {\"k\": \"navigation\", \"i\": \"e54b357aded041f9ba48d5505121e41f\"}, {\"k\": \"navigation\", \"i\": \"fdc8e5c4bcc24f619a8f7d6ee049d911\"}, {\"k\": \"navigation\", \"i\": \"075ad3c2cb654fdabd57fefd69f1f789\"}, {\"k\": \"navigation\", \"i\": \"7c4618c600854a958e29e195c67accb1\"}, {\"k\": \"navigation\", \"i\": \"c9445733262d4c60a9d32f7140d73d63\"}, {\"k\": \"navigation\", \"i\": \"ce602605b02f4eeab99e4e454d6e0504\"}, {\"k\": \"navigation\", \"i\": \"4666f7d88ea640c5892f2857cba68c63\"}, {\"k\": \"navigation\", \"i\": \"3957d0d73edc44f7a8560b917ebc636f\"}, {\"k\": \"navigation\", \"i\": \"7c5ed6aca38c485f91bd56b69479fbfb\"}, {\"k\": \"navigation\", \"i\": \"68e84c94cee74c19aa71c60cf155d247\"}, {\"k\": \"navigation\", \"i\": \"070e8ca4271945c09e227265ee8cdbd0\"}, {\"k\": \"navigation\", \"i\": \"daf40c80d0bc4b60a0598cd8f5eb20f5\"}, {\"k\": \"navigation\", \"i\": \"3ac9b27f36294bea997a1bac8851a414\"}, {\"k\": \"navigation\", \"i\": \"9e4e09bed784475e87314c02b4feaac7\"}, {\"k\": \"navigation\", \"i\": \"98b67a72a70047f79a8c96575150e8b8\"}, {\"k\": \"navigation\", \"i\": \"2454caa1de714f5cb0cec69916e58a95\"}, {\"k\": \"navigation\", \"i\": \"3974f6f1d5154ae0997a8cbfe161328a\"}, {\"k\": \"navigation\", \"i\": \"0f006672164d40d59955658482e765f7\"}, {\"k\": \"navigation\", \"i\": \"34596ea0c9a041dcbaf34dfe7e5cb06a\"}, {\"k\": \"navigation\", \"i\": \"41b6d93d5c7545babdd60b37b360f6d2\"}, {\"k\": \"navigation\", \"i\": \"37408ad0aeb14f1da3c8a4cda35b4cc2\"}, {\"k\": \"navigation\", \"i\": \"81ea80d7843f4eff8cd5c4f6fafc3ebe\"}, {\"k\": \"navigation\", \"i\": \"eebda583446e449c858baf3b11f38df5\"}, {\"k\": \"navigation\", \"i\": \"b296c00c1ffc46eca266581b961a8bd4\"}, {\"k\": \"navigation\", \"i\": \"9add0539069b4d43a8f06f4be85cab99\"}, {\"k\": \"navigation\", \"i\": \"c82293c6f88b4ba6a12389128aa2a97c\"}, {\"k\": \"navigation\", \"i\": \"b29b2e0bc3e8431b9d6f758bc4d6954c\"}, {\"k\": \"navigation\", \"i\": \"faf24f7061de4a7c83b790f4f6ac4770\"}, {\"k\": \"navigation\", \"i\": \"fe9727c1ed524b1e88b63ff15b6549f5\"}], \"index\": 0}, \"at\": \"2026-11-30T03:20:00.000Z\", \"auto\": true, \"why\": \"seed\", \"stats\": {\"answers\": 88, \"wrong\": 21, \"notes\": 0, \"fav\": 0, \"exams\": 2}}";


  var MAIN  = '小高学三副_存档1.json';
  var SPRE  = '小高学三副_存档';
  var SLOTS = 3;
  var CFG   = '__autobak_cfg';
  var CACHE = '__autobak_fw';
  var DIR   = '/storage/emulated/0/Download/';
  var DIR2  = '/sdcard/Download/';
  /* 游戏存档模式：3 个固定槽位轮转覆盖，文件名永远不变，永远只有 3 个文件 */
  function slotNames() { var a = []; for (var i = 1; i <= SLOTS; i++) a.push(SPRE + i + '.json'); return a; }
  var lastJson = null, writing = false;

  function cfg() { try { return JSON.parse(localStorage.getItem(CFG) || '{}') || {}; } catch (e) { return {}; } }
  function setCfg(o) { try { localStorage.setItem(CFG, JSON.stringify(o || {})); } catch (e) {} }
  function fcache() { try { return JSON.parse(localStorage.getItem(CACHE) || '{}') || {}; } catch (e) { return {}; } }
  function setFcache(o) { try { localStorage.setItem(CACHE, JSON.stringify(o || {})); } catch (e) {} }
  function enabled() { return cfg().on !== false; }

  var AF = function () { try { return window.AndroidFile || null; } catch (e) { return null; } };

  function writeFile(name, json) {
    var b = AF(); if (!b) return false;
    try {
      if (typeof b.saveTextOverwrite === 'function') return !!b.saveTextOverwrite(name, json);
      return !!b.saveText(name, json);
    } catch (e) { return false; }
  }

  function readPath(p) {
    var b = AF(); if (!b || typeof b.readText !== 'function') return null;
    try { return b.readText(p); } catch (e) { return null; }
  }

  function listAll() {
    var b = AF(); if (!b || typeof b.listBackups !== 'function') return [];
    try {
      var arr = JSON.parse(b.listBackups() || '[]') || [];
      return arr.filter(function (f) {
        var n = String((f && f.name) || '');
        return n.indexOf('小高学三副') === 0 && /\.json$/i.test(n);
      }).sort(function (a, b2) { return (a.time || 0) - (b2.time || 0); });
    } catch (e) { return []; }
  }

  function candidates() {
    var out = slotNames();
    /* 兼容旧命名（历史遗留、迁移后仍可合并） */
    out.push('小高学三副.json');
    for (var j = 1; j <= 10; j++) out.push('小高学三副_h' + j + '.json');
    for (var i = 1; i <= 30; i++) out.push('小高学三副 (' + i + ').json');
    return out;
  }

  /* ---------------- 权重 ---------------- */
  function weightOfUser(user) {
    var ans = 0, wr = 0, nt = 0, fv = 0;
    Object.keys(user || {}).forEach(function (k) {
      var u = user[k] || {};
      ans += Object.keys(u.answers || {}).length;
      wr  += Object.keys(u.wrong   || {}).length;
      nt  += Object.keys(u.notes   || {}).length;
      fv  += (u.fav || []).length;
    });
    return { ans: ans, wr: wr, nt: nt, fv: fv };
  }
  function weightOfPayload(d) {
    if (!d || !d.user) return 0;
    var c = weightOfUser(d.user);
    return c.ans + c.wr + c.nt + c.fv + ((d.history || []).length * 5);
  }
  function weightOfState(S) {
    var c = weightOfUser(S.user);
    return c.ans + c.wr + c.nt + c.fv + ((S.history || []).length * 5);
  }

  /* 收集：listBackups 路 + 文件名直读路，按 name|at 去重 */
  function collectAll() {
    var items = [], seen = {};

    function push(name, text, mtime) {
      if (!text) return;
      var d = null;
      try { d = JSON.parse(text); } catch (e) { return; }
      if (!d || !d.user) return;
      var at = Date.parse(d.at) || mtime || 0;
      var k = name + '|' + at;
      if (seen[k]) return;
      seen[k] = 1;
      items.push({ name: name, d: d, at: at, w: weightOfPayload(d) });
    }

    listAll().forEach(function (f) {
      if (f.path) push(f.name, readPath(f.path), f.time || 0);
    });
    candidates().forEach(function (n) {
      push(n, readPath(DIR + n), 0);
      push(n, readPath(DIR2 + n), 0);
    });

    items.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    return items;
  }

  function canReadDir() {
    var cs = candidates();
    for (var i = 0; i < cs.length; i++) {
      if (readPath(DIR + cs[i]) || readPath(DIR2 + cs[i])) return true;
    }
    return false;
  }

  function bestWeight(files) {
    var cache = fcache(), best = 0, dirty = false;
    files.forEach(function (f) {
      var n = f.name, key = n + '|' + f.size + '|' + f.time;
      if (cache[n] && cache[n].key === key) { if (cache[n].w > best) best = cache[n].w; return; }
      var t = f.path ? readPath(f.path) : null;
      if (!t) return;
      var w = 0;
      try { w = weightOfPayload(JSON.parse(t)); } catch (e) {}
      cache[n] = { key: key, w: w }; dirty = true;
      if (w > best) best = w;
    });
    if (dirty) setFcache(cache);
    return best;
  }

  function buildPayload(A, why) {
    var S = A.S;
    var c = weightOfUser(S.user);
    return {
      app: '小高学三副', v: 7, auto: true, why: why || '',
      at: new Date().toISOString(),
      subj: S.subj, user: S.user, history: S.history, log: S.log,
      settings: S.settings, lastPractice: S.lastPractice,
      blocked: S.blocked, sets: S.sets,
      stats: { answers: c.ans, wrong: c.wr, notes: c.nt, fav: c.fv, exams: (S.history || []).length }
    };
  }

/* 游戏存档模型：永远只有 SLOTS 个文件。
     选槽规则：不存在的槽优先 → 否则写「最旧」的那一槽（按 mtime）。
     每次都是覆盖写，文件名固定，数量恒定。 */
  function pickSlot() {
    /* 不使用 listBackups：它优先走 MediaStore，而我们的写入走 File 直写，
       MediaStore 里查不到行 → 永远是空 → 槽位判断失效。这里直接读文件探测。 */
    var best = null, bestT = Infinity;
    slotNames().forEach(function (n) {
      var t = -1;                                  /* 读不到 → 不存在 → 最优先 */
      var txt = readPath(DIR + n) || readPath(DIR2 + n);
      if (txt) {
        try { t = Date.parse(JSON.parse(txt).at) || 0; } catch (e) { t = 0; }
      } else {
        t = -1;
      }
      if (t < bestT) { bestT = t; best = n; }
    });
    return best || MAIN;
  }
  /* ============================================================
   * autosave —— 游戏存档模式
   *  1  本机 weight 为 0 且盘上已有非空备份 → 拒写（防止清库后把存档洗白）
   *  2  否则一律写「最旧槽」，覆盖。永远不新增文件。
   * ============================================================ */
  function autosave(why) {
    if (writing) return false;
    if (!enabled()) return false;
    var A = window.__APP; if (!A || !A.S) return false;
    var json;
    try { json = JSON.stringify(buildPayload(A, why)); } catch (e) { return false; }
    if (json === lastJson) return true;
    var me = weightOfState(A.S);
    var files = listAll();
    var best = bestWeight(files);
    if (best === 0) {
      collectAll().forEach(function (it) { if (it.w > best) best = it.w; });
    }
    if (me === 0 && best > 0) {
      var c0 = cfg(); c0.blockedAt = Date.now(); setCfg(c0);
      lastJson = json;
      return true;
    }
    writing = true;
    var ok = false;
    try {
      var slot = pickSlot();
      ok = writeFile(slot, json);
      if (ok) {
        lastJson = json; setFcache({});
        var c = cfg(); c.lastSlot = slot; c.lastWriteAt = Date.now(); c.lastWriteW = me; setCfg(c);
      }
    } finally { writing = false; }
    return ok;
  }

  /* ---------------- 合并 ---------------- */
  function hkey(h) {
    try { return JSON.stringify([h && h.k, h && h.i, h && h.at, h && h.score]); } catch (e) { return 'r' + Math.random(); }
  }
  function mergeInto(base, d) {
    if (!base) base = { app: '小高学三副', v: 7, user: {}, history: [], log: {}, settings: {}, blocked: {}, sets: [] };
    if (!d) return base;

    base.user = base.user || {};
    Object.keys(d.user || {}).forEach(function (k) {
      var nu = d.user[k] || {};
      var u = base.user[k] || (base.user[k] = { answers: {}, wrong: {}, fav: [], notes: {} });
      u.answers = Object.assign({}, u.answers || {}, nu.answers || {});
      u.wrong   = Object.assign({}, u.wrong   || {}, nu.wrong   || {});
      u.notes   = Object.assign({}, u.notes   || {}, nu.notes   || {});
      var fav = (u.fav || []).slice();
      (nu.fav || []).forEach(function (id) { if (fav.indexOf(id) < 0) fav.push(id); });
      u.fav = fav;
    });

    var seen = {}, hh = [];
    (base.history || []).forEach(function (h) { var k = hkey(h); if (!seen[k]) { seen[k] = 1; hh.push(h); } });
    (d.history || []).forEach(function (h) { var k = hkey(h); if (!seen[k]) { seen[k] = 1; hh.push(h); } });
    hh.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
    base.history = hh;

    base.log = base.log || {};
    Object.keys(d.log || {}).forEach(function (k) {
      var v = d.log[k], o = base.log[k];
      if (typeof v === 'number') base.log[k] = Math.max(typeof o === 'number' ? o : 0, v);
      else if (o == null) base.log[k] = v;
    });

    base.settings = Object.assign({}, base.settings || {}, d.settings || {});
    base.blocked  = Object.assign({}, base.blocked  || {}, d.blocked  || {});

    var ss = (base.sets || []).slice(), sn = {};
    ss.forEach(function (x) { if (x && x.name) sn[x.name] = 1; });
    (d.sets || []).forEach(function (x) {
      if (x && Array.isArray(x.items) && !sn[x.name]) { sn[x.name] = 1; ss.push(x); }
    });
    base.sets = ss;

    if (d.subj) base.subj = d.subj;
    if (d.lastPractice && (!base.lastPractice || (d.lastPractice.at || 0) > (base.lastPractice.at || 0)))
      base.lastPractice = d.lastPractice;
    return base;
  }

  function mergedFrom(items) {
    var m = null, used = [];
    items.forEach(function (it) { if (it.w > 0) { m = mergeInto(m, it.d); used.push(it.name); } });
    return { data: m, used: used };
  }
  function applyMerged(m) {
    var A = window.__APP; if (!A || !A.applyBackup) return false;
    try { A.applyBackup(JSON.stringify(m)); return true; } catch (e) { console.warn('restore fail', e); return false; }
  }

  function restoreNow() {
    var items = collectAll();
    if (!items.length) {
      return {
        ok: false,
        msg: canReadDir()
          ? 'Download 里没有备份文件'
          : '没读到备份：设置→应用→小高学三副→权限→所有文件访问权限→允许'
      };
    }
    var r = mergedFrom(items);
    if (!r.data) return { ok: false, msg: '备份都是空的' };
    var ok = applyMerged(r.data);
    return { ok: ok, msg: ok ? ('已合并 ' + r.used.length + ' 份备份恢复') : '恢复失败' };
  }

  function autoRestore() {
    if (!enabled()) return;
    var c = cfg();
    if (c.autoRestore === false) return;
    var A = window.__APP; if (!A || !A.S) return;
    if (weightOfState(A.S) > 0) return;

    var items = collectAll();
    if (items.length) {
      var r = mergedFrom(items);
      if (r.data && applyMerged(r.data)) {
        var cc = cfg(); cc.restoredAt = Date.now(); cc.restoredFrom = r.used.slice(-3).join(','); setCfg(cc);
        try { A.toast('已从备份自动恢复：' + r.used.length + ' 份合并'); } catch (e) {}
        return;
      }
    }
    /* 兜底：Download 一个都读不到时，读 APK 内置 seed（打包那一刻的最全快照） */
    trySeed(A);
  }

  var seedTried = false;
  function trySeed(A) {
    if (seedTried) return;
    seedTried = true;
    try {
      var inline = window.__SEED_JSON;
      if (inline) {
        try {
          if (applyMerged(JSON.parse(inline))) {
            var c0 = cfg(); c0.restoredAt = Date.now(); c0.restoredFrom = 'APK内置seed'; setCfg(c0);
            try { A.toast('已从内置备份恢复'); } catch (e) {}
            return;
          }
        } catch (e) {}
      }
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'seed.json', true);
      xhr.onload = function () {
        if (xhr.status !== 200 && xhr.status !== 0) return;
        var t = xhr.responseText;
        if (!t || t.length < 100) return;
        if (!applyMerged(JSON.parse(t))) return;
        var cc = cfg(); cc.restoredAt = Date.now(); cc.restoredFrom = 'APK内置seed'; setCfg(cc);
        try { A.toast('已从内置备份恢复'); } catch (e) {}
      };
      xhr.onerror = function () {
        /* file:// 协议下 status 可能是 0，改用 fetch 兜底 */
        try {
          fetch('seed.json').then(function (r) { return r.text(); }).then(function (t) {
            if (!t || t.length < 100) return;
            if (!applyMerged(JSON.parse(t))) return;
            var cc = cfg(); cc.restoredAt = Date.now(); cc.restoredFrom = 'APK内置seed'; setCfg(cc);
            try { A.toast('已从内置备份恢复'); } catch (e) {}
          }).catch(function () {});
        } catch (e) {}
      };
      xhr.send();
    } catch (e) {}
  }

  /* ---------------- 面板 ---------------- */
  function statusText() {
    var c = cfg();
    var t = c.lastWriteAt || c.histAt || 0;
    if (!t) return '还没备份过';
    var d = new Date(t), p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
           p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) +
           (c.lastSlot ? ' → ' + c.lastSlot : '');
  }

  function bindMine() {
    var A = window.__APP;
    var btn = document.getElementById('m-autobak');
    if (!btn || !A) return;
    btn.onclick = function () {
      var c = cfg(), on = c.on !== false, ar = c.autoRestore !== false;
      A.sheet('自动备份', function (card, mask) {
        var items = collectAll();
        var totalW = 0, sum = weightOfUser(A.S.user);
        items.forEach(function (it) { if (it.w > totalW) totalW = it.w; });

        var tip = document.createElement('div');
        tip.style.cssText = 'font-size:12.5px;line-height:1.9;color:var(--sub);margin-bottom:14px';
        tip.innerHTML =
          '备份落在 <b style="color:var(--text)">Download/</b>，卸载 App 不会删。<br>' +
          '游戏存档模式：固定 <b style="color:var(--brand)">3 个存档位</b>轮转覆盖，永远只有 3 个文件。<br>' +
          '本机数据为 0 时<b style="color:var(--brand)">不会覆盖</b>已有存档。<br><br>' +
          '现有存档：<b style="color:var(--brand)">' + items.length + ' / ' + SLOTS + ' 位</b>　最胖一份权重：<b>' + totalW + '</b><br>' +
          '本机当前：答题 <b>' + sum.ans + '</b> · 错题 <b>' + sum.wr + '</b> · 笔记 <b>' + sum.nt + '</b> · 收藏 <b>' + sum.fv + '</b><br>' +
          '上次写入：<b style="color:var(--brand)">' + statusText() + '</b>' +
          (c.restoredAt ? ('<br>上次自动恢复：' + new Date(c.restoredAt).toLocaleString() + '（' + (c.restoredFrom || '') + '）') : '');

        var row = document.createElement('div');
        row.className = 'pfoot';

        var b1 = document.createElement('button');
        b1.className = 'btn ' + (on ? 'btn-primary' : 'btn-default');
        b1.textContent = on ? '自动备份：开' : '自动备份：关';
        b1.onclick = function () {
          var cc = cfg(); cc.on = !(cc.on !== false); setCfg(cc);
          b1.textContent = cc.on ? '自动备份：开' : '自动备份：关';
          b1.className = 'btn ' + (cc.on ? 'btn-primary' : 'btn-default');
          A.toast(cc.on ? '已开启自动备份' : '已关闭自动备份');
        };

        var b2 = document.createElement('button');
        b2.className = 'btn btn-default';
        b2.textContent = '启动自动恢复：' + (ar ? '开' : '关');
        b2.onclick = function () {
          var cc = cfg(); cc.autoRestore = !(cc.autoRestore !== false); setCfg(cc);
          b2.textContent = '启动自动恢复：' + (cc.autoRestore !== false ? '开' : '关');
          A.toast(cc.autoRestore !== false ? '重装后会自动找回' : '重装后不自动找回');
        };

        var b3 = document.createElement('button');
        b3.className = 'btn btn-primary';
        b3.textContent = '立即备份';
        b3.onclick = function () {
          lastJson = null;
          var ok = autosave('manual');
          A.toast(ok ? '已写入备份' : '写入失败（检查存储权限）');
        };

        var b4 = document.createElement('button');
        b4.className = 'btn btn-default';
        b4.textContent = '从备份恢复（合并）';
        b4.onclick = function () {
          var r = restoreNow();
          A.toast(r.msg);
          if (r.ok) mask.remove();
        };

        row.appendChild(b1); row.appendChild(b2);
        var row2 = document.createElement('div');
        row2.className = 'pfoot'; row2.style.marginTop = '8px';
        row2.appendChild(b3); row2.appendChild(b4);

        card.appendChild(tip); card.appendChild(row); card.appendChild(row2);
      });
    };
  }

  window.__AUTOBAK = {
    autosave: autosave,
    now: autosave,
    forceSave: function (why) {
      var A = window.__APP; if (!A || !A.S) return false;
      if (weightOfState(A.S) === 0) return false;
      var json;
      try { json = JSON.stringify(buildPayload(A, why || 'force')); } catch (e) { return false; }
      var ok = writeFile(pickSlot(), json);
      if (ok) { lastJson = json; setFcache({}); }
      return ok;
    },
    snapshot: function (why) { setTimeout(function () { try { autosave(why); } catch (e) {} }, 60); },
    write: function (A, why) { return autosave(why || 'manual'); },
    restore: restoreNow,
    collectAll: collectAll,
    statusText: statusText,
    file: MAIN
  };

  function waitApp(fn, n) {
    if (window.__APP && window.__APP.META) return fn(window.__APP);
    if ((n || 0) > 300) return;
    setTimeout(function () { waitApp(fn, (n || 0) + 1); }, 50);
  }
  waitApp(function () {
    bindMine();
    setTimeout(function () { try { autoRestore(); } catch (e) { console.warn(e); } }, 900);
  });
  setInterval(bindMine, 1500);
})();