DO $kmone$
DECLARE
  u uuid; d uuid; s uuid; target_user uuid; target_driver uuid; control_user uuid; control_driver uuid;
  n integer;
BEGIN
  IF current_database() <> 'kmone_test' THEN RAISE EXCEPTION 'kmone_test only'; END IF;
  BEGIN
    FOR i IN 1..2 LOOP
      INSERT INTO identity.users (display_name) VALUES ('KM One synthetic ' || i) RETURNING id INTO u;
      INSERT INTO identity.external_identities(user_id,issuer,subject) VALUES(u,'https://review.invalid',u::text);
      INSERT INTO identity.sessions(user_id,expires_at) VALUES(u,now()+interval '1 hour') RETURNING id INTO s;
      INSERT INTO identity.refresh_tokens(session_id,token_hash) VALUES(s,repeat(md5(s::text),2));
      INSERT INTO public.drivers(user_id) VALUES(u) RETURNING id INTO d;
      INSERT INTO public.collective_offers(driver_id,event_id,authorization_at,disclosure_version,observed_at,platform,city_ibge_code,fare_cents,payload_hash)
      VALUES(d,gen_random_uuid(),now()-interval '1 minute','synthetic',now(),'UBER','4205407',1500,repeat(md5(d::text),2));
      IF i=1 THEN target_user:=u; target_driver:=d; ELSE control_user:=u; control_driver:=d; END IF;
    END LOOP;
    UPDATE identity.sessions SET revoked_at=now() WHERE user_id=target_user AND revoked_at IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n<>1 THEN RAISE EXCEPTION 'session'; END IF;
    DELETE FROM identity.refresh_tokens WHERE session_id IN (SELECT id FROM identity.sessions WHERE user_id=target_user);
    DELETE FROM identity.sessions WHERE user_id=target_user;
    DELETE FROM public.collective_offers WHERE driver_id=target_driver;
    DELETE FROM public.drivers WHERE id=target_driver AND user_id=target_user;
    DELETE FROM identity.external_identities WHERE user_id=target_user;
    DELETE FROM identity.users WHERE id=target_user;
    IF EXISTS(SELECT 1 FROM identity.users WHERE id=target_user) OR EXISTS(SELECT 1 FROM public.collective_offers WHERE driver_id=target_driver) THEN RAISE EXCEPTION 'target'; END IF;
    SELECT count(*) INTO n FROM identity.users a JOIN identity.external_identities b ON b.user_id=a.id JOIN identity.sessions c ON c.user_id=a.id JOIN identity.refresh_tokens t ON t.session_id=c.id JOIN public.drivers e ON e.user_id=a.id JOIN public.collective_offers f ON f.driver_id=e.id WHERE a.id=control_user AND e.id=control_driver AND c.revoked_at IS NULL;
    IF n<>1 THEN RAISE EXCEPTION 'control'; END IF;
    RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='undo synthetic test';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
  END;
  IF EXISTS(SELECT 1 FROM identity.users WHERE id IN (target_user,control_user)) OR EXISTS(SELECT 1 FROM public.drivers WHERE id IN(target_driver,control_driver)) THEN RAISE EXCEPTION 'rollback'; END IF;
END
$kmone$;
