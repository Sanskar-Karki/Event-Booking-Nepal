-- Changing a password, and an owner setting a new one for someone who forgot theirs.

-- The person themself. Their other devices are signed out; this one stays.
create function app.auth_set_password(p_token_hash text, p_password_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u bigint;
begin
  select s.user_id into u from public.sessions s where s.token_hash = p_token_hash and s.expires_at > now();
  if not found then return false; end if;
  update public.users set password_hash = p_password_hash where id = u;
  delete from public.sessions where user_id = u and token_hash <> p_token_hash;
  return true;
end $$;

-- An owner, for their staff. One login can work at several venues, so this is refused unless the owner owns
-- every venue that person works at. Otherwise one owner could take over a login and enter another's books.
-- A fellow owner is refused too: nobody should be able to act as another owner.
create function app.staff_set_password(p_actor bigint, p_user bigint, p_password_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare t bigint := app.tenant_id();
begin
  if t is null then raise exception 'No venue selected' using errcode = 'MA016'; end if;
  if not exists (select 1 from public.memberships m where m.tenant_id = t and m.user_id = p_user) then return false; end if;
  if exists (select 1 from public.memberships m where m.user_id = p_user and m.role = 'Owner') then return false; end if;
  if exists (
    select 1 from public.memberships m where m.user_id = p_user
      and not exists (select 1 from public.memberships o where o.user_id = p_actor and o.tenant_id = m.tenant_id and o.role = 'Owner')
  ) then return false; end if;
  update public.users set password_hash = p_password_hash where id = p_user;
  delete from public.sessions where user_id = p_user;
  -- forget earlier wrong attempts, so they can sign in straight away
  delete from public.login_attempts a using public.users u where u.id = p_user and a.login in (lower(u.phone), lower(u.email)) and not a.ok;
  return true;
end $$;

revoke execute on function app.auth_set_password(text, text), app.staff_set_password(bigint, bigint, text) from public;
grant execute on function app.auth_set_password(text, text), app.staff_set_password(bigint, bigint, text) to mandap_app;
