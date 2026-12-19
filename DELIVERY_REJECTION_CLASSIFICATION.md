# Delivery rejection classification and rollout

## Contract

The shared classifier in `src/lib/delivery-classification.ts` separates the
diagnostic reason, ownership, user-facing outcome, retry eligibility, and
evidence of recipient invalidity. Only a confirmed invalid address may create
an invalid-address suppression. A terminal policy rejection does not prove
the mailbox is nonexistent. The legacy persisted statuses remain compatible;
read-time projection corrects known historic misclassifications even before
the broader backfill runs. Gmail API success means acceptance, not confirmed
delivery. A durable submission claim avoids automatically retrying an
uncertain, non-idempotent Gmail submission.

## Evidence and outcome matrix

| Evidence | Classified disposition | Recipient validity | Suppression and retry behavior |
| --- | --- | --- | --- |
| Confirmed nonexistent mailbox, invalid recipient syntax/domain, or a directory rejection with its identifying diagnostic | `Invalid` | `INVALID` | Suppress the exact address and show **Skipped**. Never retry that address automatically. |
| Final policy, spam, content, attachment, relay, reputation, or generic provider rejection without address-specific proof | `Invalid` | `UNKNOWN` | Show a neutral rejected/Invalid delivery outcome. Do not create an invalid-address suppression or retry the terminal attempt. |
| DSN `Action: delayed`, temporary 4.x.x response, or transient mailbox-full response | `Deferred` | `UNKNOWN` | Do not suppress. A delayed DSN is provider-managed; the original Gmail submission is not repeated. A truly safe pre-send transient may be retried through the normal bounded policy. |
| Expired/revoked Gmail token, missing permission, or sender quota | `Paused` | `UNKNOWN` | Do not suppress. Reconnect the sender or wait for capacity before an eligible retry. |
| Queue, database, or other internal processing failure before Gmail submission | `Needs attention` | `UNKNOWN` | Do not suppress. Retry only with positive evidence that no message was submitted. |
| Timeout, socket reset, HTTP gateway error, or other ambiguous result after submission may have started | `Delivery unconfirmed` | `UNKNOWN` | Do not suppress or automatically resubmit. Check provider and DSN evidence first. |

An SMTP reply code alone identifies neither the failing party nor mailbox validity. The classifier considers enhanced code, multiline diagnostic text, provider, stage, DSN action, and whether a remote host is known. It checks sender/authentication and quota signals before recipient invalidity. `DeliveryReason` and `FailureOwnership` preserve a diagnostic explanation without conflating external rejection with a Sendloom defect.

The classifier returns `NEVER`, `SAFE`, `AFTER_ACCOUNT_RECOVERY`, or `PROVIDER_MANAGED` retry eligibility. The **Retry failed recipients** control additionally requires a finished run, a connected sender, no active send/pause/daily-limit block, and at least one failed job whose stored evidence permits retry. A terminal external rejection is not made retryable merely because the address is not suppressed. `src/lib/recipient-activity.ts`, `src/lib/recipient-overview-disposition.ts`, `src/lib/analysis.ts`, and the sequence dashboard consume the same stored classification so UI counts follow the same outcome.

## Sources reviewed

- [Google SMTP errors](https://support.google.com/mail/answer/3726730),
  [Gmail API errors](https://developers.google.com/workspace/gmail/api/guides/handle-errors),
  [bounces](https://support.google.com/mail/answer/6596), and
  [quotas](https://developers.google.com/workspace/gmail/api/guides/quotas):
  distinguish recipient SMTP failures, API authorization, quotas, and transport
  uncertainty. API backoff guidance does not establish that a particular send
  request with an ambiguous outcome is safe to repeat.
- [Microsoft Exchange NDRs](https://learn.microsoft.com/en-us/troubleshoot/exchange/email-delivery/ndr/non-delivery-reports-in-exchange-online),
  [5.4.1](https://learn.microsoft.com/en-us/exchange/mail-flow-best-practices/non-delivery-reports-in-exchange-online/fix-error-code-550-5-4-1-in-exchange-online),
  and [Outlook postmaster](https://substrate.office.com/ip-domain-management-snds/Postmaster/Troubleshooting):
  directory rejection versus relay/access denial; 5.1.10 missing recipient;
  SC and RP diagnostics distinguish policy and throttling.
- [Yahoo SMTP errors](https://senders.yahooinc.com/smtp-error-codes/),
  [Mimecast SMTP errors](https://mimecastsupport.zendesk.com/hc/en-us/articles/34000709564691-Policies-Mimecast-SMTP-Error-Codes),
  [Proofpoint reference via Vircom](https://support.vircom.com/support/solutions/articles/48000949497-proofpoint-essentials-error-codes),
  [Barracuda](https://documentation.campus.barracuda.com/wiki/spaces/BSFv51/pages/6685118),
  [Proton](https://proton.me/support/smtp-errors),
  [iCloud](https://support.apple.com/en-us/102322), and
  [GMX](https://postmaster.gmx.com/en/error-messages): provider text matters;
  identical SMTP codes can describe distinct outcomes, including reputation,
  policy, and nonexistent recipients. Preserve multiline diagnostics.
- [IANA enhanced SMTP codes](https://www.iana.org/assignments/smtp-enhanced-status-codes)
  and [RFC 3464 DSN](https://www.rfc-editor.org/rfc/rfc3464.html):
  distinguish temporary/final status and DSN action. A delayed DSN means
  downstream retry is already underway; do not resubmit the original message.
- [Resend suppressions](https://resend.com/docs/dashboard/emails/email-suppressions)
  and [SES notifications](https://docs.aws.amazon.com/ses/latest/dg/notification-contents.html):
  provider suppression and delivery-notification semantics. This change does
  not introduce an SES transport or notification endpoint.

## Historical cleanup

1. Review the migration and run the SQL fixture in a disposable PostgreSQL
   environment. The deploy migration handles the explicit generic Gmail
   rejection without creating suppression records and retains original
   metadata, error, and timestamp. The companion rollback SQL is intended
   for a reviewed rollback while writes are paused.
2. After backup and approval, dry-run the broader classifier-driven repair:
   `npx tsx scripts/reclassify-invalid-recipient-bounces.ts --dry-run`.
   Scope with `--user` or `--campaign`; `--limit` is batch size.
3. Apply only after reviewing candidate counts:
   `npx tsx scripts/reclassify-invalid-recipient-bounces.ts --apply`.
   The script keyset-pages through the eligible rows, preserves prior
   evidence in metadata, and recomputes affected rollups. Conflicting
   concurrent updates are skipped. An existing suppression alone does not
   establish that a previously sent message bounced. Old suppressions
   lacking specific address-invalidity evidence should be audited rather
   than automatically deleted. The broad repair records a per-row snapshot;
   reverting any resulting suppression requires separate provenance review.
4. Compare invalid, accepted-send, application error, deferred and unknown
   totals, and confirm no rejected job has been promoted to SENT.

## Bounce ingestion and OAuth

The existing Gmail delivery-status ingestion correlates known DSNs with
recipient jobs and applies the shared disposition. Existing Gmail connect
configuration includes `gmail.readonly` and `gmail.send`; sender profiles
without an approved mailbox-read grant cannot ingest asynchronous bounces.
This change adds no OAuth scopes. Gmail mailbox reading is subject to
Google's restricted-scope verification and any applicable security assessment.
Existing Resend bounce webhook evidence is also classified. Unsupported or
uncorrelated bounce information does not establish delivery or invalidity.

## Safe fallback

Unknown outcomes remain delivery unconfirmed without automatic retry. A
future provider diagnostic may require a new mapping; no finite catalog
can guarantee recognition of every undocumented error. Never infer permanent
invalidity from a bare SMTP reply code, provider name, or timeout.
