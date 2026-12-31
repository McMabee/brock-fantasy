set local lock_timeout='2s';
set local statement_timeout='30s';

-- - Remove shared points when a source line is deleted or reassigned to another game
create or replace function beta_private.january_stat_changed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and old.game_id is distinct from new.game_id then
    perform beta_private.refresh_january_scores(old.game_id);
  end if;
  perform beta_private.refresh_january_scores(coalesce(new.game_id,old.game_id));
  return coalesce(new,old);
end $$;
revoke all on function beta_private.january_stat_changed() from public,anon,authenticated,service_role;
drop trigger january_score_update on public.normalized_player_game_stats;
create trigger january_score_update after insert or update or delete on public.normalized_player_game_stats
for each row execute function beta_private.january_stat_changed();
