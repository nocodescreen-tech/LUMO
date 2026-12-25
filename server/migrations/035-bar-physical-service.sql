ALTER TABLE "BarTickets" ADD COLUMN IF NOT EXISTS "servedAt" timestamptz, ADD COLUMN IF NOT EXISTS "serviceSnapshot" jsonb;
ALTER TABLE "BarTickets" ADD CONSTRAINT bar_service_snapshot CHECK(
 ("servedAt" IS NULL AND "serviceSnapshot" IS NULL) OR
 ("servedAt" IS NOT NULL AND "serviceSnapshot" IS NOT NULL AND jsonb_typeof("serviceSnapshot")='object')
);
ALTER TABLE "BarEvents" DROP CONSTRAINT bar_event_values;
ALTER TABLE "BarEvents" ADD CONSTRAINT bar_event_values CHECK(kind IN ('OPEN','EDIT','SERVE','CANCEL','PAY') AND revision>0);
CREATE OR REPLACE FUNCTION lumo_bar_ticket_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Bar ticket cannot be deleted'; END IF;
 IF OLD.status<>'OPEN' OR OLD."userId"<>NEW."userId" OR OLD."tableId"<>NEW."tableId" OR OLD."actorId"<>NEW."actorId" OR OLD.currency<>NEW.currency OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Invalid bar ticket revision'; END IF;
 IF OLD."servedAt" IS NOT NULL AND (OLD."servedAt" IS DISTINCT FROM NEW."servedAt" OR OLD."serviceSnapshot" IS DISTINCT FROM NEW."serviceSnapshot" OR OLD.lines IS DISTINCT FROM NEW.lines OR OLD.total IS DISTINCT FROM NEW.total OR NEW.status='OPEN') THEN RAISE EXCEPTION 'Served ticket is immutable'; END IF;
 IF OLD."servedAt" IS NULL AND NEW."servedAt" IS NOT NULL AND (NEW.status<>'OPEN' OR OLD.lines IS DISTINCT FROM NEW.lines OR OLD.total IS DISTINCT FROM NEW.total OR jsonb_array_length(NEW.lines)=0) THEN RAISE EXCEPTION 'Invalid bar service transition'; END IF;
 IF NEW.status='PAID' AND (OLD."servedAt" IS NULL OR NOT EXISTS (SELECT 1 FROM "Sales" WHERE id=NEW."saleId" AND "userId"=NEW."userId" AND devise=NEW.currency AND "montantTotal"=NEW.total)) THEN RAISE EXCEPTION 'Bar sale does not match served ticket'; END IF;
 RETURN NEW;
END; $$;
