CREATE TABLE IF NOT EXISTS "BarBottles"(id serial PRIMARY KEY,"userId" integer NOT NULL,"productId" integer NOT NULL,"productName" varchar(255) NOT NULL,currency varchar(3) NOT NULL,"volumeMl" integer NOT NULL,"remainingMl" integer NOT NULL,"costMinor" bigint NOT NULL,rate numeric(20,8) NOT NULL,revision integer NOT NULL DEFAULT 1,"createdAt" timestamptz NOT NULL DEFAULT now(),"updatedAt" timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS "BarLiquidMovements"(id serial PRIMARY KEY,"userId" integer NOT NULL,"bottleId" integer NOT NULL,"actorId" integer NOT NULL,kind varchar(12) NOT NULL,"quantityMl" integer NOT NULL,"beforeMl" integer NOT NULL,"afterMl" integer NOT NULL,"costMinor" bigint NOT NULL,revision integer NOT NULL,reason varchar(250) NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS bar_bottle_scope ON "BarBottles"("userId",id);
CREATE UNIQUE INDEX IF NOT EXISTS bar_liquid_revision ON "BarLiquidMovements"("userId","bottleId",revision);
ALTER TABLE "BarBottles" ADD CONSTRAINT bar_bottle_values CHECK("volumeMl">0 AND "volumeMl"<=100000 AND "remainingMl">=0 AND "remainingMl"<="volumeMl" AND "costMinor">=0 AND rate>0 AND revision>0 AND currency IN ('USD','CDF'));
ALTER TABLE "BarLiquidMovements" ADD CONSTRAINT bar_liquid_bottle_fk FOREIGN KEY("userId","bottleId") REFERENCES "BarBottles"("userId",id) ON DELETE RESTRICT;
ALTER TABLE "BarLiquidMovements" ADD CONSTRAINT bar_liquid_values CHECK("quantityMl">0 AND "beforeMl">=0 AND "afterMl">=0 AND "costMinor">=0 AND revision>0 AND ((kind='OPEN' AND revision=1 AND "beforeMl"=0 AND "afterMl"="quantityMl") OR (kind='WASTE' AND revision>1 AND "beforeMl"-"afterMl"="quantityMl")));
CREATE TRIGGER bar_liquid_movement_immutable BEFORE UPDATE OR DELETE ON "BarLiquidMovements" FOR EACH ROW EXECUTE FUNCTION lumo_guard_support_message();
CREATE OR REPLACE FUNCTION lumo_bar_bottle_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Bar bottle cannot be deleted'; END IF;
 IF OLD."userId"<>NEW."userId" OR OLD."productId"<>NEW."productId" OR OLD."productName"<>NEW."productName" OR OLD.currency<>NEW.currency OR OLD."volumeMl"<>NEW."volumeMl" OR OLD."costMinor"<>NEW."costMinor" OR OLD.rate<>NEW.rate OR OLD."createdAt"<>NEW."createdAt" OR NEW.revision<>OLD.revision+1 OR NEW."remainingMl">=OLD."remainingMl" THEN RAISE EXCEPTION 'Invalid bottle movement'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER bar_bottle_guard BEFORE UPDATE OR DELETE ON "BarBottles" FOR EACH ROW EXECUTE FUNCTION lumo_bar_bottle_guard();
