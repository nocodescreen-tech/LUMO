CREATE TABLE IF NOT EXISTS "BarRecipes"(id serial PRIMARY KEY,"userId" integer NOT NULL,"productId" integer NOT NULL,name varchar(120) NOT NULL,currency varchar(3) NOT NULL,price numeric(20,2) NOT NULL,ingredients jsonb NOT NULL,active boolean NOT NULL DEFAULT true,version integer NOT NULL DEFAULT 1,"createdAt" timestamptz NOT NULL DEFAULT now(),"updatedAt" timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS "BarRecipeRevisions"(id serial PRIMARY KEY,"userId" integer NOT NULL,"recipeId" integer NOT NULL,"actorId" integer NOT NULL,version integer NOT NULL,snapshot jsonb NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS bar_recipe_scope ON "BarRecipes"("userId",id);
CREATE UNIQUE INDEX IF NOT EXISTS bar_recipe_product ON "BarRecipes"("productId");
CREATE UNIQUE INDEX IF NOT EXISTS bar_recipe_revision ON "BarRecipeRevisions"("userId","recipeId",version);
ALTER TABLE "BarRecipes" ADD CONSTRAINT bar_recipe_values CHECK(price>=0 AND currency IN ('USD','CDF') AND version>0 AND jsonb_typeof(ingredients)='array' AND jsonb_array_length(ingredients)>0);
ALTER TABLE "BarRecipeRevisions" ADD CONSTRAINT bar_recipe_revision_values CHECK(version>0 AND jsonb_typeof(snapshot)='object');
ALTER TABLE "BarRecipeRevisions" ADD CONSTRAINT bar_recipe_revision_fk FOREIGN KEY("userId","recipeId") REFERENCES "BarRecipes"("userId",id) ON DELETE RESTRICT;
CREATE TRIGGER bar_recipe_revision_immutable BEFORE UPDATE OR DELETE ON "BarRecipeRevisions" FOR EACH ROW EXECUTE FUNCTION lumo_guard_support_message();
CREATE OR REPLACE FUNCTION lumo_bar_recipe_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Bar recipe cannot be deleted'; END IF;
 IF OLD."userId"<>NEW."userId" OR OLD."productId"<>NEW."productId" OR OLD.currency<>NEW.currency OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Invalid recipe revision'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER bar_recipe_guard BEFORE UPDATE OR DELETE ON "BarRecipes" FOR EACH ROW EXECUTE FUNCTION lumo_bar_recipe_guard();
CREATE OR REPLACE FUNCTION lumo_bar_virtual_product_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE recipe record;
BEGIN
 SELECT * INTO recipe FROM "BarRecipes" WHERE "productId"=OLD.id;
 IF NOT FOUND THEN
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Bar recipe product cannot be deleted'; END IF;
 IF NEW.stock IS DISTINCT FROM 0 OR NEW."prixAchat" IS DISTINCT FROM 0::numeric OR NEW."deletedAt" IS NOT NULL OR NEW."userId"<>recipe."userId" OR NEW.devise<>recipe.currency OR NEW.nom<>recipe.name OR NEW.prix<>recipe.price OR (NEW.metadata->>'barRecipe') IS DISTINCT FROM 'true' OR (NEW.metadata->>'barRecipeActive') IS DISTINCT FROM recipe.active::text OR NEW.variantes IS DISTINCT FROM '[]'::jsonb OR NEW."codeBarre" IS NOT NULL THEN RAISE EXCEPTION 'Bar recipe reference is virtual; edit through the recipe'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER bar_virtual_product_guard BEFORE UPDATE OR DELETE ON "Products" FOR EACH ROW EXECUTE FUNCTION lumo_bar_virtual_product_guard();

ALTER TABLE "BarLiquidMovements" ADD COLUMN IF NOT EXISTS "ticketId" integer, ADD COLUMN IF NOT EXISTS "recipeId" integer;
ALTER TABLE "BarLiquidMovements" ADD CONSTRAINT bar_liquid_service_ticket_fk FOREIGN KEY("userId","ticketId") REFERENCES "BarTickets"("userId",id) ON DELETE RESTRICT;
ALTER TABLE "BarLiquidMovements" ADD CONSTRAINT bar_liquid_service_recipe_fk FOREIGN KEY("userId","recipeId") REFERENCES "BarRecipes"("userId",id) ON DELETE RESTRICT;
ALTER TABLE "BarLiquidMovements" DROP CONSTRAINT bar_liquid_values;
ALTER TABLE "BarLiquidMovements" ADD CONSTRAINT bar_liquid_values CHECK("quantityMl">0 AND "beforeMl">=0 AND "afterMl">=0 AND "costMinor">=0 AND revision>0 AND ((kind='OPEN' AND revision=1 AND "beforeMl"=0 AND "afterMl"="quantityMl" AND "ticketId" IS NULL AND "recipeId" IS NULL) OR (kind='WASTE' AND revision>1 AND "beforeMl"-"afterMl"="quantityMl" AND "ticketId" IS NULL AND "recipeId" IS NULL) OR (kind='SERVICE' AND revision>1 AND "beforeMl"-"afterMl"="quantityMl" AND "ticketId" IS NOT NULL AND "recipeId" IS NOT NULL)));
