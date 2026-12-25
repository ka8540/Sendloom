import { History, MailX, RefreshCw, Reply, ShieldCheck, Timer } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { Fragment } from "react";
import Link from "next/link";

import { BrandText } from "@/components/brand-text";
import { LandingCommandCenter } from "@/components/landing-command-center";
import { LandingDataCard } from "@/components/landing-data-card";
import { LandingHeroFlow } from "@/components/landing-hero-flow";
import { LandingSequences } from "@/components/landing-sequences";
import { LandingMotion } from "@/components/landing-motion";
import { LandingNav } from "@/components/landing-nav";
import { LandingPointerFX } from "@/components/landing-pointer-fx";
import { LandingProductPreview } from "@/components/landing-product-preview";
import { integrations } from "@/components/marketing/integration-marks";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";

import styles from "@/app/landing.module.css";

/*
 * Landing page.
 *
 * Structure follows a chaptered marketing narrative: a centred hero, an honest
 * integration strip, then four numbered chapters (Data / Sequences / Control / Product)
 * that each open with a headline carrying one italicised emphasis phrase.
 *
 * Two deliberate constraints govern this file:
 *
 *   1. Layout families do not repeat. Hero (split copy/visual), integration strip
 *      (inline row), chapter 01 (sticky-scroll story), chapter 02 (guided demo),
 *      chapter 03 (full-bleed visual), chapter 04 (video-led split),
 *      safety (illustrated timeline), CTA (panel). Eight distinct compositions.
 *   2. Exactly four chapter labels exist on the page. They are the only
 *      small-caps labels above headlines; the hero deliberately has none.
 */

/* The site answers on both the apex and the www host, so the home page names
   one of them as canonical rather than letting the two compete as duplicates.
   Resolved against the metadataBase set in the root layout. */
export const metadata: Metadata = {
  alternates: {
    canonical: "/"
  }
};

type Chapter = {
  index: string;
  label: string;
  /* Headline is split so the emphasis run can be italicised in the same
     family. Faux-oblique or a second font family would read as a mistake. */
  headline: { lead: string; emphasis: string; trail?: string };
  intro: string;
};

const chapters: Record<"data" | "control" | "product", Chapter> = {
  data: {
    index: "01",
    label: "Data",
    headline: { lead: "Find the people worth writing to.", emphasis: "In minutes." },
    intro:
      "Bring your own list or use Discover to find relevant people. Review suggested work contacts before adding them to outreach."
  },
  control: {
    index: "03",
    label: "Control",
    headline: { lead: "Know what happened.", emphasis: "And why." },
    intro:
      "Delivery, opens, clicks, replies, and retries stay attached to the run that produced them, on the same screen that launched it."
  },
  product: {
    index: "04",
    label: "Product",
    headline: { lead: "See the whole workflow", emphasis: "in action." },
    intro:
      "Watch how Sendloom takes you from finding the right people to importing contacts, creating templates, and launching structured sequences."
  }
};

/*
 * Feature cells carry no CTA of their own. Every one of them would have
 * pointed at /signup, and three different labels for a single destination is
 * duplicate intent dressed up as variety. The page has one primary action,
 * worded identically in the hero and the closing panel.
 */
/*
 * Data chapter stories. DOM order is the mobile/screen-reader order:
 * headline, then each story's copy immediately followed by its product
 * visual. On desktop with motion allowed, LandingMotion sets
 * [data-story="enhanced"] and CSS overlaps the three copies into one cell
 * and the three visuals into a second sticky column.
 */
const dataStories = [
  {
    index: "01",
    view: "imports",
    title: "Imports",
    body: "Upload a CSV or XLSX, map your fields once, and keep every column intact for the sends that follow.",
    meta: "CSV, XLSX, field mapping"
  },
  {
    index: "02",
    view: "discover",
    title: "Discover",
    body: "Search by company, role, and location, then review inferred work contacts before they enter a run.",
    meta: "Company, role, location"
  },
  {
    index: "03",
    view: "review",
    title: "Build your outreach list",
    body: "Review the people and inferred work contacts you find, then add selected results to a list for your next sequence.",
    meta: "Review, select, add"
  }
] as const;

const safetyStages = [
  {
    title: "Before launch",
    image: "/img/outreach/checklist.webp",
    checks: [
      {
        icon: ShieldCheck,
        title: "Preflight checks",
        body: "Sendloom checks your list, sender and template before the first email goes out."
      },
      {
        icon: MailX,
        title: "Hard bounces blocked",
        body: "Sendloom skips addresses that rejected mail permanently."
      }
    ]
  },
  {
    title: "During sending",
    image: "/img/outreach/plane.webp",
    checks: [
      {
        icon: Timer,
        title: "Paced by default",
        body: "Sendloom spaces out emails and sets a daily limit for each Gmail inbox."
      },
      {
        icon: RefreshCw,
        title: "Failures stay visible",
        body: "See which sends failed and whether another attempt is scheduled."
      }
    ]
  },
  {
    title: "After sending",
    image: "/img/outreach/mailbox.webp",
    checks: [
      {
        icon: Reply,
        title: "Replies pause follow-ups",
        body: "When someone replies, you can stop their remaining follow-ups."
      },
      {
        icon: History,
        title: "Run history",
        body: "Review the list, template and sender behind any run in one place."
      }
    ]
  }
] as const;

export default function LandingPage() {
  // Anchor contract for the nav and footer. Every in-page link on the public
  // surface resolves to one of these, and they appear in document order so the
  // nav's active-section indicator advances left to right as you scroll:
  //
  //   #home          hero              nav "Home"
  //   #why-sendloom  chapter 01, Data  nav "Why Sendloom"
  //   #workflow      chapter 02, Seq.  nav "Workflow"
  //   #contact       footer            nav "Contact"
  //
  // `id="top"` stays for any saved link to the old target, and the skip link
  // in the root layout targets #main-content, hence the extra anchors.
  return (
    <main id="top" className={styles.page}>
      <span id="main-content" />
      <LandingMotion />
      <LandingPointerFX />
      {/* Kept outside .frame so no animated/transformed ancestor can capture
          the fixed nav or interfere with its backdrop-filter. */}
      <LandingNav />

      {/* ============================ HERO ============================
          Four text elements only: headline, subtext, actions, micro-note.
          No eyebrow, so the three chapter labels below stay the page's
          entire budget of small-caps labels. */}
      <section className={styles.hero} id="home">
        <div className={styles.heroInner}>
          {/* Words rise in one by one on load (GSAP, motion permitting);
              without JS they render as plain text. */}
          <h1 className={styles.heroHeadline}>
            <span data-hero-word>Cold</span> <span data-hero-word>outreach</span>
            <br />
            <span data-hero-word>that</span> <span data-hero-word>feels</span>
            <br />
            <em className={styles.emphasis}>
              <span data-hero-word>crafted,</span>
            </em>
            <br />
            <span data-hero-word>not</span> <span data-hero-word>sprayed.</span>
          </h1>
          <p className={styles.heroLede} data-reveal>
            Import a list or use Discover to find relevant people. Review inferred work contacts,
            add selected people to outreach, then send a paced sequence through Gmail and track results.
          </p>
          <div className={styles.heroActions} data-reveal>
            <Link className={styles.buttonPrimary} href="/signup">
              Get started for free
            </Link>
            <a className={styles.buttonGhost} href="#why-sendloom">
              See how it works
            </a>
          </div>
          <p className={styles.heroNote} data-reveal>
            No credit card required. Connect the mailbox you already send from.
          </p>
        </div>

        <div className={styles.heroVisual} data-reveal>
          <LandingHeroFlow />
        </div>
      </section>

      {/* ====================== INTEGRATION STRIP ======================
          Inline row. Real integrations, not invented customer logos. Marks are
          the vendors' own multi-colour artwork, inlined — see
          components/marketing/integration-marks. */}
      <section className={styles.strip} aria-label="Supported integrations">
        <p className={styles.stripLabel}>Works with the tools you already send from</p>
        <ul className={styles.stripList}>
          {integrations.map(({ Mark, name, slug }) => (
            <li key={slug} className={styles.stripItem}>
              <Mark className={styles.stripMark} />
              <span className={styles.stripName}>{name}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* ==================== CHAPTER 01 - DATA ====================
          Sticky-scroll product story. Left: stable editorial copy with one
          active story swapping under it. Right: a deck of product visuals
          dealt through by scroll position. Without JS (or with reduced
          motion) desktop keeps each story beside its visual, while mobile
          stacks each pair — see the fallback rules in the stylesheet. */}
      <section className={`${styles.chapter} ${styles.dataStory}`} id="why-sendloom" data-story>
        <div className={styles.dataStage}>
          <header className={styles.dataHead} data-reveal>
            <p className={styles.chapterLabel}>
              <span className={styles.chapterIndex}>{chapters.data.index}</span>
              {chapters.data.label}
            </p>
            <h2 className={styles.chapterTitle}>
              {chapters.data.headline.lead}{" "}
              <em className={styles.emphasis}>{chapters.data.headline.emphasis}</em>
            </h2>
            <p className={styles.chapterIntro}>{chapters.data.intro}</p>
          </header>

          {/* Copy and visuals interleave so the unenhanced flow reads as
              story → demo on mobile and story | demo on desktop. The enhanced
              desktop grid lifts every step into one left-hand cell and every
              card into the right-hand deck. */}
          {dataStories.map((story) => (
            <Fragment key={story.title}>
              <div className={styles.dataStep} data-story-step data-reveal>
                <p className={styles.dataStepIndex}>{story.index}</p>
                <h3 className={styles.dataStepTitle}>{story.title}</h3>
                <p className={styles.dataStepBody}>{story.body}</p>
                <p className={styles.cellMeta}>{story.meta}</p>
              </div>
              <LandingDataCard view={story.view} />
            </Fragment>
          ))}

          <div className={styles.dataProgress} aria-hidden="true">
            {dataStories.map((story) => (
              <span key={story.index} className={styles.dataProgSeg}>
                <span className={styles.dataProgFill} data-story-fill />
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Chapter 02 is the destination of the Workflow links. */}
      <section className={styles.workflow} id="workflow" aria-label="Sequences">
        <LandingSequences />
      </section>

      {/* =================== CHAPTER 03 - CONTROL ===================
          Full-bleed product visual under a centred head. */}
      <section className={styles.chapter}>
        <ChapterHead chapter={chapters.control} centered />
        <div className={styles.showcase} data-reveal>
          <LandingCommandCenter />
        </div>
      </section>

      {/* =================== CHAPTER 04 - PRODUCT ===================
          One real preview links this landing story to the complete tour. */}
      <section className={`${styles.chapter} ${styles.productChapter}`} aria-labelledby="product-chapter-title">
        <div className={styles.productCopy}>
          <ChapterHead chapter={chapters.product} titleId="product-chapter-title" />
          <Link className={styles.buttonPrimary} href="/product" data-reveal>
            See product tour
          </Link>
        </div>
        <div className={styles.productVisual} data-reveal>
          <LandingProductPreview />
        </div>
      </section>

      <section className={styles.safety} aria-labelledby="outreach-safeguards">
        <h2 className={styles.safetyTitle} id="outreach-safeguards">
          Built for <em className={styles.emphasis}>deliberate</em> outreach.
        </h2>
        <div className={styles.safetyGrid}>
          <svg className={styles.safetyTrail} aria-hidden="true" viewBox="0 0 1000 145">
            <path
              d="M202 76 C286 140 343 -4 344 53 C345 104 278 60 324 51 S396 69 435 77
                 M548 61 C612 20 697 37 667 78 S608 34 680 65 S738 78 803 60"
              stroke="currentColor"
              strokeDasharray="4 6"
              strokeLinecap="round"
              strokeWidth="1.55"
              fill="none"
            />
          </svg>
          {safetyStages.map((stage) => (
            <div className={styles.safetyStage} key={stage.title}>
              <div className={styles.safetyArt}>
                <Image src={stage.image} alt="" fill unoptimized />
              </div>
              <h3>{stage.title}</h3>
              <dl>
                {stage.checks.map(({ icon: Icon, title, body }) => (
                  <div className={styles.safetyFeature} key={title}>
                    <dt>
                      <Icon aria-hidden="true" strokeWidth={1.7} />
                      {title}
                    </dt>
                    <dd>{body}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>

      {/* ============================ CTA ============================
          Single action. The secondary "see how it works" intent already
          fired in the hero, so repeating it here would be duplicate intent. */}
      <section className={styles.closing}>
        <div className={styles.closingPanel} data-reveal>
          <h2 className={styles.closingTitle}>
            Put your own list through <BrandText>Sendloom</BrandText>.
          </h2>
          <p className={styles.closingBody}>
            Connect Gmail, import a list, write the template, and launch the sequence from a
            single login.
          </p>
          <Link className={styles.buttonPrimary} href="/signup">
            Get started for free
          </Link>
        </div>
      </section>

      <MarketingFooter />
    </main>
  );
}

/*
 * Chapter head. The numbered label is the page's only recurring small-caps
 * device and appears exactly four times, once per chapter.
 */
function ChapterHead({ chapter, centered = false, titleId }: { chapter: Chapter; centered?: boolean; titleId?: string }) {
  return (
    <header
      className={centered ? `${styles.chapterHead} ${styles.chapterHeadCentered}` : styles.chapterHead}
      data-reveal
    >
      <p className={styles.chapterLabel}>
        <span className={styles.chapterIndex}>{chapter.index}</span>
        {chapter.label}
      </p>
      <h2 id={titleId} className={styles.chapterTitle}>
        {chapter.headline.lead} <em className={styles.emphasis}>{chapter.headline.emphasis}</em>
        {chapter.headline.trail}
      </h2>
      <p className={styles.chapterIntro}>{chapter.intro}</p>
    </header>
  );
}
