CREATE TABLE IF NOT EXISTS "BarTables"(id serial PRIMARY KEY,"userId" integer NOT NULL,name varchar(80) NOT NULL,zone varchar(80) NOT NULL,capacity integer NOT NULL,active boolean NOT NULL DEFAULT true,revision integer NOT NULL DEFAULT 1,"createdAt" timestamptz NOT NULL DEFAULT now(),"updatedAt" timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS "BarTickets"(id serial PRIMARY KEY,"userId" integer NOT NULL,"tableId" integer NOT NULL,"actorId" integer NOT NULL,status varchar(12) NOT NULL DEFAULT 'OPEN',currency varchar(3) NOT NULL,lines jsonb NOT NULL DEFAULT '[]',total numeric(20,2) NOT NULL DEFAULT 0,"saleId" integer,revision integer NOT NULL DEFAULT 1,"closeReason" varchar(250),"createdAt" timestamptz NOT NULL DEFAULT now(),"updatedAt" timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS "BarEvents"(id serial PRIMARY KEY,"userId" integer NOT NULL,"ticketId" integer NOT NULL,"actorId" integer NOT NULL,kind varchar(20) NOT NULL,revision integer NOT NULL,snapshot jsonb NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS bar_table_scope ON "BarTables"("userId",id);
CREATE UNIQUE INDEX IF NOT EXISTS bar_table_name ON "BarTables"("userId",lower(zone),lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS bar_ticket_scope ON "BarTickets"("userId",id);
CREATE UNIQUE INDEX IF NOT EXISTS bar_one_open_ticket ON "BarTickets"("userId","tableId") WHERE status='OPEN';
CREATE UNIQUE INDEX IF NOT EXISTS bar_one_sale ON "BarTickets"("saleId") WHERE "saleId" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bar_event_revision ON "BarEvents"("userId","ticketId",revision);
ALTER TABLE "BarTables" ADD CONSTRAINT bar_table_values CHECK(capacity >= 1 AND capacity <= 100 AND revision>0 AND length(btrim(name::text))>0 AND length(btrim(zone::text))>0);
ALTER TABLE "BarTickets" ADD CONSTRAINT bar_ticket_table_fk FOREIGN KEY("userId","tableId") REFERENCES "BarTables"("userId",id) ON DELETE RESTRICT;
ALTER TABLE "BarEvents" ADD CONSTRAINT bar_event_ticket_fk FOREIGN KEY("userId","ticketId") REFERENCES "BarTickets"("userId",id) ON DELETE RESTRICT;
ALTER TABLE "BarTickets" ADD CONSTRAINT bar_ticket_values CHECK(currency IN ('USD','CDF') AND total>=0 AND revision>0 AND jsonb_typeof(lines)='array' AND ((status='OPEN' AND "saleId" IS NULL AND "closeReason" IS NULL) OR (status='PAID' AND "saleId" IS NOT NULL AND "closeReason" IS NULL) OR (status='CANCELLED' AND "saleId" IS NULL AND "closeReason" IS NOT NULL)));
ALTER TABLE "BarEvents" ADD CONSTRAINT bar_event_values CHECK(kind IN ('OPEN','EDIT','CANCEL','PAY') AND revision>0);
CREATE TRIGGER bar_event_immutable BEFORE UPDATE OR DELETE ON "BarEvents" FOR EACH ROW EXECUTE FUNCTION lumo_guard_support_message();
CREATE OR REPLACE FUNCTION lumo_bar_ticket_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Bar ticket cannot be deleted'; END IF;
 IF TG_OP='UPDATE' AND (OLD.status<>'OPEN' OR OLD."userId"<>NEW."userId" OR OLD."tableId"<>NEW."tableId" OR OLD."actorId"<>NEW."actorId" OR OLD.currency<>NEW.currency OR NEW.revision<>OLD.revision+1) THEN RAISE EXCEPTION 'Invalid bar ticket revision'; END IF;
 IF NEW.status='PAID' AND NOT EXISTS (SELECT 1 FROM "Sales" WHERE id=NEW."saleId" AND "userId"=NEW."userId" AND devise=NEW.currency AND "montantTotal"=NEW.total) THEN RAISE EXCEPTION 'Bar sale does not match ticket'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER bar_ticket_guard BEFORE UPDATE OR DELETE ON "BarTickets" FOR EACH ROW EXECUTE FUNCTION lumo_bar_ticket_guard();
