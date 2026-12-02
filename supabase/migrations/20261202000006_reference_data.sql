-- Phase 1: 참조 데이터 (직업, 활동 시간대)
-- 직업은 이후 XIVAPI 동기화(job-sync)로 icon_url 등을 채웁니다. 코드에 직업 목록을 두지 않기 위한 기본 시드입니다.
insert into public.jobs (code, name_ko, role, sort_order) values
  ('PLD', '나이트',       'TANK',            10),
  ('WAR', '전사',         'TANK',            11),
  ('DRK', '암흑기사',     'TANK',            12),
  ('GNB', '건브레이커',   'TANK',            13),
  ('WHM', '백마도사',     'HEALER',          20),
  ('SCH', '학자',         'HEALER',          21),
  ('AST', '점성술사',     'HEALER',          22),
  ('SGE', '현자',         'HEALER',          23),
  ('MNK', '몽크',         'MELEE',           30),
  ('DRG', '용기사',       'MELEE',           31),
  ('NIN', '닌자',         'MELEE',           32),
  ('SAM', '사무라이',     'MELEE',           33),
  ('RPR', '리퍼',         'MELEE',           34),
  ('VPR', '바이퍼',       'MELEE',           35),
  ('BRD', '음유시인',     'PHYSICAL_RANGED', 40),
  ('MCH', '기공사',       'PHYSICAL_RANGED', 41),
  ('DNC', '무도가',       'PHYSICAL_RANGED', 42),
  ('BLM', '흑마도사',     'MAGICAL_RANGED',  50),
  ('SMN', '소환사',       'MAGICAL_RANGED',  51),
  ('RDM', '적마도사',     'MAGICAL_RANGED',  52),
  ('PCT', '픽토맨서',     'MAGICAL_RANGED',  53)
on conflict (code) do nothing;

-- 서울(KST) 기준. end_hour 24 초과는 다음 날 새벽을 뜻합니다.
insert into public.time_slots (code, label_ko, start_hour, end_hour, sort_order) values
  ('WEEKDAY_EVENING', '평일 저녁', 18, 22, 1),
  ('WEEKDAY_LATE',    '평일 심야', 22, 26, 2),
  ('WEEKEND_DAY',     '주말 낮',   10, 18, 3),
  ('WEEKEND_EVENING', '주말 저녁', 18, 24, 4)
on conflict (code) do nothing;
