-- Namaz Poro Jamate — run once in Supabase SQL Editor.
-- Enable Anonymous Sign-Ins in Authentication > Providers before using the app.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'নতুন সদস্য' check (char_length(display_name) between 2 and 24),
  username_changed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.prayer_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  prayer_date date not null,
  prayer text not null check (prayer in ('fajr','dhuhr','asr','maghrib','isha')),
  status text not null check (status in ('completed','missed')),
  mosque boolean not null default false,
  photo_path text,
  points integer not null,
  created_at timestamptz not null default now(),
  unique(user_id, prayer_date, prayer),
  check (not mosque or (status='completed' and photo_path is not null))
);

create table if not exists public.jummah_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  prayer_date date not null,
  points integer not null default 50 check(points=50),
  created_at timestamptz not null default now(),
  unique(user_id, prayer_date)
);

alter table public.profiles enable row level security;
alter table public.prayer_logs enable row level security;
alter table public.jummah_logs enable row level security;

drop policy if exists "profiles are publicly readable" on public.profiles;
create policy "profiles are publicly readable" on public.profiles for select using (true);
drop policy if exists "users read own prayer logs" on public.prayer_logs;
create policy "users read own prayer logs" on public.prayer_logs for select using (auth.uid() = user_id);
drop policy if exists "users read own jummah logs" on public.jummah_logs;
create policy "users read own jummah logs" on public.jummah_logs for select using (auth.uid() = user_id);

-- No direct insert/update/delete policies: score-changing writes go through RPC only.

create or replace function public.new_profile_for_user()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
  insert into public.profiles(id, display_name)
  values (new.id, 'সদস্য-' || upper(substr(new.id::text,1,5)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users
for each row execute procedure public.new_profile_for_user();

create or replace function public.complete_prayer(p_prayer text, p_mosque boolean default false, p_photo_path text default null)
returns jsonb language plpgsql security definer set search_path=public,storage
as $$
declare uid uuid := auth.uid(); d date := (now() at time zone 'Asia/Dhaka')::date; pts integer := 10;
begin
  if uid is null then raise exception 'অনুগ্রহ করে আবার শুরু করুন।'; end if;
  if p_prayer not in ('fajr','dhuhr','asr','maghrib','isha') then raise exception 'নামাজের তথ্য সঠিক নয়।'; end if;
  if p_mosque then
    if p_photo_path is null or split_part(p_photo_path,'/',1) <> uid::text then raise exception 'মসজিদের ছবির পথ সঠিক নয়।'; end if;
    if not exists(select 1 from storage.objects where bucket_id='mosque-evidence' and name=p_photo_path and owner_id=uid::text) then
      raise exception 'ছবি আপলোড পাওয়া যায়নি। আবার চেষ্টা করুন।';
    end if;
    pts := 15;
  end if;
  insert into public.prayer_logs(user_id,prayer_date,prayer,status,mosque,photo_path,points)
  values(uid,d,p_prayer,'completed',p_mosque,p_photo_path,pts);
  return jsonb_build_object('ok',true,'points',pts);
exception when unique_violation then
  raise exception 'এই ওয়াক্তের তথ্য আজ আগেই জমা হয়েছে।';
end;
$$;

create or replace function public.miss_prayer(p_prayer text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare uid uuid := auth.uid(); d date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if uid is null then raise exception 'অনুগ্রহ করে আবার শুরু করুন।'; end if;
  if p_prayer not in ('fajr','dhuhr','asr','maghrib','isha') then raise exception 'নামাজের তথ্য সঠিক নয়।'; end if;
  insert into public.prayer_logs(user_id,prayer_date,prayer,status,mosque,points)
  values(uid,d,p_prayer,'missed',false,-10);
  return jsonb_build_object('ok',true,'points',-10);
exception when unique_violation then
  raise exception 'এই ওয়াক্তের তথ্য আজ আগেই জমা হয়েছে।';
end;
$$;

create or replace function public.complete_jummah()
returns jsonb language plpgsql security definer set search_path=public
as $$
declare uid uuid := auth.uid(); d date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if uid is null then raise exception 'অনুগ্রহ করে আবার শুরু করুন।'; end if;
  if extract(dow from d) <> 5 then raise exception 'জুমার তথ্য শুধু শুক্রবারে যোগ করা যাবে।'; end if;
  insert into public.jummah_logs(user_id,prayer_date,points) values(uid,d,50);
  return jsonb_build_object('ok',true,'points',50);
exception when unique_violation then
  raise exception 'এই শুক্রবারের জুমার তথ্য আগেই জমা হয়েছে।';
end;
$$;

create or replace function public.change_display_name(p_name text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare uid uuid := auth.uid(); last_change timestamptz;
begin
  if uid is null then raise exception 'অনুগ্রহ করে আবার শুরু করুন।'; end if;
  if char_length(trim(p_name)) < 2 or char_length(trim(p_name)) > 24 then raise exception 'নাম ২ থেকে ২৪ অক্ষরের মধ্যে হতে হবে।'; end if;
  select username_changed_at into last_change from public.profiles where id=uid for update;
  if last_change is not null and last_change > now()-interval '7 days' then raise exception 'নাম ৭ দিনে একবার পরিবর্তন করা যাবে।'; end if;
  update public.profiles set display_name=trim(p_name), username_changed_at=now() where id=uid;
  return jsonb_build_object('ok',true);
end;
$$;

create or replace function public.get_weekly_leaderboard()
returns table(user_id uuid, display_name text, points bigint)
language sql stable security definer set search_path=public
as $$
  select p.id, p.display_name,
    coalesce((select sum(l.points)::bigint from public.prayer_logs l
      where l.user_id=p.id
      and l.prayer_date >= (now() at time zone 'Asia/Dhaka')::date - ((extract(dow from (now() at time zone 'Asia/Dhaka')::date)::int + 6) % 7)
      and l.prayer_date <= (now() at time zone 'Asia/Dhaka')::date),0)
    + coalesce((select sum(j.points)::bigint from public.jummah_logs j
      where j.user_id=p.id
      and j.prayer_date >= (now() at time zone 'Asia/Dhaka')::date - ((extract(dow from (now() at time zone 'Asia/Dhaka')::date)::int + 6) % 7)
      and j.prayer_date <= (now() at time zone 'Asia/Dhaka')::date),0) as total
  from public.profiles p
  order by total desc, p.created_at asc
  limit 20;
$$;

grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.prayer_logs, public.jummah_logs to authenticated;
grant execute on function public.complete_prayer(text,boolean,text) to authenticated;
grant execute on function public.miss_prayer(text) to authenticated;
grant execute on function public.complete_jummah() to authenticated;
grant execute on function public.change_display_name(text) to authenticated;
grant execute on function public.get_weekly_leaderboard() to anon, authenticated;

-- Create private bucket and policies for each user's own evidence folder.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('mosque-evidence','mosque-evidence',false,6291456,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false, file_size_limit=6291456;

drop policy if exists "upload own evidence" on storage.objects;
create policy "upload own evidence" on storage.objects for insert to authenticated
with check (bucket_id='mosque-evidence' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "read own evidence" on storage.objects;
create policy "read own evidence" on storage.objects for select to authenticated
using (bucket_id='mosque-evidence' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "delete own evidence" on storage.objects;
create policy "delete own evidence" on storage.objects for delete to authenticated
using (bucket_id='mosque-evidence' and (storage.foldername(name))[1]=auth.uid()::text);
