-- Phase 1: 열거형과 내부 스키마
-- private 스키마는 API(PostgREST)로 노출되지 않는 내부 함수 전용입니다.
create schema if not exists private;

create type public.party_role as enum ('OWNER', 'SUB_LEADER', 'MEMBER');
-- 극만신 / 영식 / 절 / 환상 / 기타
create type public.party_type as enum ('EXTREME', 'SAVAGE', 'ULTIMATE', 'UNREAL', 'OTHER');
create type public.recruit_status as enum ('OPEN', 'CLOSED');
create type public.job_role as enum ('TANK', 'HEALER', 'MELEE', 'PHYSICAL_RANGED', 'MAGICAL_RANGED');
create type public.join_request_status as enum ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');
