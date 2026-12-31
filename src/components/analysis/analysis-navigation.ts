import type { Route } from "next";
import type { AnalysisPage } from "@/lib/analysis";

// The workspace tabs and sidebar share labels, routes and display order.
export const analysisNavigation: Record<AnalysisPage, { label: string; subtitle: string; href: Route }> = {
  overview: { label: "Summary", subtitle: "A quick view of outreach performance.", href: "/analysis" as Route },
  engagement: { label: "Engagement", subtitle: "Track engagement across your outreach.", href: "/analysis/engagement" as Route },
  sequences: { label: "Sequences", subtitle: "Compare sequence and template performance.", href: "/analysis/sequences" as Route },
  reliability: { label: "Reliability", subtitle: "Understand failures, pauses, and sending health.", href: "/analysis/reliability" as Route },
  senders: { label: "Senders", subtitle: "Compare connected Gmail senders and capacity.", href: "/analysis/senders" as Route },
  "opt-outs": { label: "Opt-outs", subtitle: "See when people opt out and which emails were skipped.", href: "/analysis/opt-outs" as Route }
};
