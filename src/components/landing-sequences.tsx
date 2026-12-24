"use client";

import {
  ArrowDown,
  Check,
  Clock,
  Eye,
  Mail,
  Paperclip,
  Pause,
  PenLine,
  Play,
  RotateCcw,
  Send,
  Sparkles
} from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import { GmailMark } from "./marketing/integration-marks";
import { useSequenceDemo } from "./use-sequence-demo";
import s from "./landing-sequences.module.css";

const steps = [
  {
    name: "Write",
    title: "Write it once.",
    accent: "Make it personal.",
    body: "Add a name or company to your template. Preview the email as Maya will see it before you send it.",
    action: "Choose a sender",
    pose: "point",
    tip: "Preview it as Maya."
  },
  {
    name: "Send",
    title: "Send from your",
    accent: "own inbox.",
    body: "Choose a connected Gmail or Google Workspace account. Replies go straight to the inbox you picked.",
    action: "Set the timing",
    pose: "envelope",
    tip: "Replies land here."
  },
  {
    name: "Follow up",
    title: "Follow up on",
    accent: "your schedule.",
    body: "Give Maya a few days to reply. Choose when to follow up, and pause the sequence if she gets back to you.",
    action: "Back to the start",
    pose: "clock",
    tip: "Give it three days."
  }
];

function Sender() {
  return (
    <div className={s.card + " " + s.from}>
      <h3>
        <Mail />
        Choose a sender
      </h3>
      <div className={s.choice}>
        <div className={s.gmail}>
          <GmailMark />
        </div>
        <div>
          Sam · Personal<small>sam.lee@example.com</small>
        </div>
        <div className={s.tick} />
      </div>
      <div className={s.choice}>
        <div className={s.gmail}>
          <GmailMark />
        </div>
        <div>
          Sam · Work<small>sam@studio.example</small>
        </div>
        <div className={s.tick}>
          <Check />
        </div>
      </div>
      <div className={s.confirm}>
        <Check />
        Work inbox selected
      </div>
    </div>
  );
}

function Timing() {
  return (
    <div className={s.card + " " + s.timeline}>
      <h3>
        <Clock />
        Send timing
      </h3>
      <div className={s.list}>
        <div className={s.event}>
          <i>
            <Send />
          </i>
          <div>
            First email<small>Monday, 9 AM</small>
          </div>
        </div>
        <div className={s.event}>
          <i>
            <Clock />
          </i>
          <div>
            Wait three days<small>Give Maya time to reply</small>
          </div>
        </div>
        <div className={s.event}>
          <i>
            <Mail />
          </i>
          <div>
            Follow-up<small>Thursday, 9 AM</small>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LandingSequences() {
  const { track, stage, active, go, playback, ready } = useSequenceDemo();
  const [preview, setPreview] = useState(false);
  const playing = playback === "Pause";
  const next = (active + 1) % steps.length;
  return (
    <div ref={track} className={s.track}>
      <div ref={stage} className={s.stage}>
        <div className={s.wrap}>
          <div className={s.heading}>
            <p className={s.kicker}>
              <b>02.</b> Sequences
            </p>
            <button className={s.play} type="button" data-play onClick={() => go(playing ? "pause" : "play")}>
              {playing ? <Pause /> : <Play />}
              {playback}
            </button>
          </div>
          <h2>
            Cold email that stays <em>measured.</em>
          </h2>
          <div className={s.grid}>
            <div className={s.scene}>
              <div className={s.blue} />
              <div className={s.purple} />
              <div className={s.dots} />
              <div className={s.face} data-demo-step="0" inert={active !== 0}>
                <div className={s.card}>
                  <h3>
                    <PenLine />
                    New message
                  </h3>
                  <div className={s.subject}>
                    <span>Subject</span>
                    {preview ? "A question for Fern" : "A question for {{company}}"}
                  </div>
                  <div className={s.message}>
                    <div>
                      Hi <span className={s.token}>{preview ? "Maya" : "{{first_name}}"}</span>,
                    </div>
                    <p>
                      I loved your hiring guide. Could I<br />
                      share a few ideas for your team?
                    </p>
                    <div>Sam</div>
                  </div>
                  <div className={s.composefoot}>
                    <button type="button" className={s.preview} onClick={() => setPreview(!preview)}>
                      <Eye />
                      {preview ? "Edit draft" : "Preview"}
                    </button>
                    <Paperclip />
                    <Sparkles />
                  </div>
                </div>
              </div>
              <div className={s.face} data-demo-step="1" inert={active !== 1}>
                <Sender />
              </div>
              <div className={s.face} data-demo-step="2" inert={active !== 2}>
                <Timing />
              </div>
              <div className={s.guide} data-left={active === 1} aria-hidden="true">
                {steps.map(({ pose }, i) => (
                  <Image
                    key={pose}
                    src={`/img/sequences/${pose}.webp`}
                    alt=""
                    fill
                    unoptimized
                    style={{ opacity: active === i ? 1 : 0 }}
                  />
                ))}
                <div className={s.say}>
                  {preview && active === 0 ? "There’s her name!" : steps[active].tip}
                </div>
              </div>
            </div>
            <div className={s.copy}>
              {steps.map((step, i) => (
                <article key={step.name} data-demo-step={i} inert={ready && active !== i}>
                  <div className={s.num}>
                    0{i + 1} / 03{" "}
                    <span aria-hidden="true">
                      {steps.map(({ name }, j) => (
                        <i key={name} className={j <= i ? s.on : undefined} />
                      ))}
                    </span>
                  </div>
                  <h3>
                    {step.title} <span>{step.accent}</span>
                  </h3>
                  <p>{step.body}</p>
                  <button type="button" className={s.action} onClick={() => go(next)}>
                    {step.action}
                    {i === 2 ? <RotateCcw /> : <ArrowDown />}
                  </button>
                </article>
              ))}
            </div>
          </div>
          <div className={s.footer}>
            <button type="button" className={s.hint} onClick={() => go(next)}>
              {active === 2 ? <RotateCcw /> : <ArrowDown />}
              {active === 2 ? "Scroll up to replay" : "Scroll to continue"}
            </button>
            <nav className={s.steps} aria-label="Jump to sequence step">
              {steps.map(({ name }, i) => (
                <button
                  key={name}
                  type="button"
                  data-jump
                  aria-current={active === i ? "step" : undefined}
                  onClick={() => go(i)}
                >
                  {name}
                </button>
              ))}
            </nav>
          </div>
          <div className={s.sr} role="status">
            Step {active + 1} of 3. {steps[active].body}
          </div>
        </div>
        <div className={s.progress} />
      </div>
    </div>
  );
}
