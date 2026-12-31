-- - Allow eligible FLEX selections without ranking their season projections

CREATE OR REPLACE FUNCTION beta_private.validate_january_roster(p_league_id uuid, p_team_id uuid, p_entries jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare mode text; n integer; spent integer;
begin
  select league_mode into mode from public.leagues where id=p_league_id;
  if p_entries is null or jsonb_typeof(p_entries)<>'array' then raise exception 'Select your roster' using errcode='22023'; end if;
  n:=jsonb_array_length(p_entries);
  if n<1 or n>(case when mode='brock_budget' then 8 else 10 end) or
    n<>(select count(distinct e->>'athlete_id') from jsonb_array_elements(p_entries)e) then
    raise exception 'Each athlete can fill only one roster position' using errcode='22023'; end if;
  if exists(select 1 from jsonb_to_recordset(p_entries)e(athlete_id uuid,slot_code text)
    left join public.january_catalog c on c.league_id=p_league_id and c.athlete_id=e.athlete_id
    left join public.athletes a on a.id=c.athlete_id
    where c.athlete_id is null or a.status<>'active' or a.fantasy_withdrawn_at is not null or not beta_private.can_acquire_athlete(p_team_id,e.athlete_id)
      or not coalesce(case e.slot_code when 'VB_HT' then c.positions&&array['HT'] when 'VB_LS' then c.positions&&array['L','S']
        when 'HK_F' then c.positions&&array['F'] when 'HK_DG' then c.positions&&array['D','G'] when 'BB_BC' then c.positions&&array['BC']
        when 'BB_FC' then c.positions&&array['FC'] when 'FLEX_M1' then mode='brock_select' and c.division='mens'
        when 'FLEX_M2' then mode='brock_select' and c.division='mens' when 'FLEX_W1' then mode='brock_select' and c.division='womens'
        when 'FLEX_W2' then mode='brock_select' and c.division='womens' else false end,false)) then
    raise exception 'An athlete is unavailable, from your own program, or in an invalid position' using errcode='22023'; end if;
  if exists(select 1 from jsonb_to_recordset(p_entries)e(athlete_id uuid,slot_code text) group by e.slot_code
    having count(*)>case when mode='brock_budget' and e.slot_code in('VB_HT','HK_F') then 2 else 1 end) then
    raise exception 'A roster position exceeds its capacity' using errcode='22023'; end if;
  if mode='brock_budget' then
    select sum(c.price) into spent from jsonb_to_recordset(p_entries)e(athlete_id uuid) join public.january_catalog c on c.league_id=p_league_id and c.athlete_id=e.athlete_id;
    if spent is null or spent>2000 or exists(select 1 from jsonb_to_recordset(p_entries)e(athlete_id uuid)
      join public.january_catalog c on c.league_id=p_league_id and c.athlete_id=e.athlete_id where c.price is null) then
      raise exception 'Every athlete needs a verified price and your total cannot exceed 2,000 Badger Coins' using errcode='22023'; end if;
  else
    if n<>10 or (select count(distinct e->>'slot_code') from jsonb_array_elements(p_entries)e)<>10 then
      raise exception 'Fill six core positions and two men and two women FLEX positions' using errcode='22023'; end if;
    if exists(select 1 from jsonb_to_recordset(p_entries)e(athlete_id uuid) join public.january_catalog c on c.league_id=p_league_id and c.athlete_id=e.athlete_id where c.season_projection is null) then
      raise exception 'Every athlete needs a published season projection' using errcode='22023'; end if;
  end if;
end
$function$;
