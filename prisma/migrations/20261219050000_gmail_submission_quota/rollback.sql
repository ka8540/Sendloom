-- Manual rollback is only safe before the new code has made live attempts.
-- After live attempts, preserve this table to avoid erasing quota evidence.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "public"."GmailSubmission" WHERE "attemptId" NOT LIKE 'ledger:%') THEN
    RAISE EXCEPTION 'Live or reconciled submission evidence exists; retain GmailSubmission during rollback';
  END IF;
END $$;
DROP TABLE "public"."GmailSubmission";
