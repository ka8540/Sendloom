-- Null on both fields preserves elapsed-day scheduling for existing plans.
ALTER TABLE "SequenceFollowUp"
  ADD COLUMN "sendTime" TEXT,
  ADD COLUMN "timeZone" TEXT,
  ADD CONSTRAINT "SequenceFollowUp_clock_pair" CHECK (
    ("sendTime" IS NULL AND "timeZone" IS NULL) OR
    ("delayMinutes" IS NOT NULL AND "sendTime" IS NOT NULL AND "timeZone" IS NOT NULL
      AND "sendTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$' AND "timeZone" <> '')
  );
