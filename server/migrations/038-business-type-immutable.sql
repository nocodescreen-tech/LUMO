-- Preserve every existing business type. Forbid changing it after insertion.
CREATE OR REPLACE FUNCTION lumo_business_type_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."typeActivite" IS DISTINCT FROM NEW."typeActivite" THEN
  RAISE EXCEPTION 'Business type is immutable after account creation';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER lumo_business_type_immutable BEFORE UPDATE OF "typeActivite" ON "Users" FOR EACH ROW EXECUTE FUNCTION lumo_business_type_immutable();
