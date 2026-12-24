import {
  ArrowRight,
  AtSign,
  Building2,
  Check,
  Clock3,
  FileCheck2,
  FileSpreadsheet,
  ListFilter,
  ListPlus,
  MapPin,
  ScanEye,
  Search,
  UserRound,
  Users
} from "lucide-react";

import styles from "@/app/landing.module.css";
import { SendloomLogo } from "@/components/sendloom-logo";

// Illustrative data only. Review follows the same three people selected in Discover.
const fields = [
  ["first_name", "First name", UserRound],
  ["last_name", "Last name", UserRound],
  ["email", "Email address", AtSign],
  ["company", "Company", Building2]
] as const;

const people = [
  { name: "Maya Chen", initials: "MC", role: "Product Designer", email: "maya@luma.example", state: "selected" },
  { name: "Ethan Miller", initials: "EM", role: "Design Lead", email: "ethan@luma.example", state: "selected" },
  { name: "Priya Shah", initials: "PS", role: "UX Designer", email: "priya@luma.example", state: "review" },
  { name: "Jon Bell", initials: "JB", role: "Visual Designer", email: null, state: "unselected" }
] as const;

const review = people.filter((person) => person.state !== "unselected");
const selected = review.filter((person) => person.state === "selected").length;

function Meter({ value, total }: { value: number; total: number }) {
  return (
    <span className={styles.dataMeter} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} data-filled={i < value} />
      ))}
    </span>
  );
}

const resultCount = 12;

const previews = {
  imports: {
    title: "Imports",
    MetaIcon: FileSpreadsheet,
    meta: "design_team.csv",
    Icon: FileSpreadsheet,
    count: 228,
    unit: "contacts in file",
    detail: (
      <>
        <Meter value={fields.length} total={fields.length} />
        {fields.length} of {fields.length} columns mapped
      </>
    ),
    heading: "Map your fields",
    FooterIcon: FileCheck2,
    note: "All columns matched",
    action: "Ready to import"
  },
  discover: {
    title: "Discover",
    MetaIcon: Users,
    meta: `${resultCount} results`,
    Icon: Search,
    count: resultCount,
    unit: "people found",
    detail: (
      <>
        <MapPin aria-hidden="true" />
        San Francisco
        <br />
        Design at Luma
      </>
    ),
    heading: "Find people",
    FooterIcon: ListFilter,
    note: `${review.length} people selected`,
    action: `Review ${review.length} contacts`
  },
  review: {
    title: "Add to outreach",
    MetaIcon: Search,
    meta: "From Discover",
    Icon: ListPlus,
    count: selected,
    unit: "contacts selected",
    detail: (
      <>
        <Meter value={selected} total={review.length} />
        {review.length - selected} still needs review
      </>
    ),
    heading: "Review contacts",
    FooterIcon: ScanEye,
    note: "Emails are inferred",
    action: `Add ${selected} to list`
  }
};

function FieldRows() {
  return (
    <>
      <div className={styles.mappingHead}>
        <span>From CSV</span>
        <span>Map to</span>
      </div>
      {fields.map(([column, field, Icon]) => (
        <div className={styles.mappingRow} key={column}>
          <span>{column}</span>
          <ArrowRight aria-hidden="true" />
          <span>
            <Icon aria-hidden="true" />
            {field}
          </span>
          <span className={styles.matched}>
            <Check aria-label="Matched" />
          </span>
        </div>
      ))}
    </>
  );
}

function ContactRows({ reviewing }: { reviewing: boolean }) {
  return (reviewing ? review : people).map((person) => (
    <div className={styles.contactRow} key={person.name}>
      <span className={styles.dataAvatar} aria-hidden="true">
        {person.initials}
      </span>
      <span className={styles.identity}>
        {person.name}
        <small>{reviewing ? person.email : `${person.role} · Luma`}</small>
      </span>
      {reviewing ? (
        <span className={styles.reviewState} data-selected={person.state === "selected"}>
          {person.state === "selected" ? <Check aria-hidden="true" /> : <Clock3 aria-hidden="true" />}
          {person.state === "selected" ? "Selected" : "Review"}
        </span>
      ) : (
        <span
          className={styles.selection}
          data-selected={person.state !== "unselected"}
          role="img"
          aria-label={person.state !== "unselected" ? "Selected" : "Not selected"}
        >
          {person.state !== "unselected" && <Check aria-hidden="true" />}
        </span>
      )}
    </div>
  ));
}

export function LandingDataCard({ view }: { view: keyof typeof previews }) {
  const { title, MetaIcon, meta, Icon, count, unit, detail, heading, FooterIcon, note, action } = previews[view];
  return (
    <article className={styles.dataCard} data-story-card={view} data-reveal aria-label={`${title} preview`}>
      <div className={styles.winBar}>
        <SendloomLogo className={styles.winMark} />
        {title}
        <span className={styles.winMeta}>
          <MetaIcon aria-hidden="true" />
          {meta}
        </span>
      </div>
      <div className={styles.dataSplit}>
        <div className={styles.dataSummary}>
          <span className={styles.summaryIcon}>
            <Icon aria-hidden="true" />
          </span>
          <strong>{count}</strong>
          <span>{unit}</span>
          <span className={styles.summaryDetail}>{detail}</span>
        </div>
        <div className={styles.dataDetails}>
          <h4>{heading}</h4>
          {view === "imports" ? <FieldRows /> : <ContactRows reviewing={view === "review"} />}
        </div>
      </div>
      <div className={styles.winFoot}>
        <span>
          <FooterIcon aria-hidden="true" />
          {note}
        </span>
        <span className={styles.dataAction}>
          {action}
          <ArrowRight aria-hidden="true" />
        </span>
      </div>
    </article>
  );
}
