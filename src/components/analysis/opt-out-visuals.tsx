"use client";

import { useId, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Search, X } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { AnalysisOptOutsResponse } from "@/lib/analysis-types";
import { AnalysisCard, AnalysisEmpty, analysisColors as colors, formatAnalysisNumber } from "./analysis-ui";
import styles from "./opt-outs.module.css";

type Props = { data: AnalysisOptOutsResponse };
const axis = { stroke: "var(--muted)", fontSize: 12, tickLine: false, axisLine: false };
const sources = [
  { field: "initial", label: "Initial email", color: colors.blue },
  { field: "followUp", label: "Follow-up", color: colors.purple },
  { field: "unknown", label: "Unknown", color: "var(--muted)" }
] as const;

function Key({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return <span className={styles.key}>
    <i style={dashed ? { borderTop: "2px dashed " + color, width: 16, height: 0 } : { background: color }} />
    {label}
  </span>;
}

function Trends({ data }: Props) {
  const gradient = useId();
  const delta = data.total - data.previous;
  return (
    <AnalysisCard
      title="Opt-outs over time"
      info="New opt-outs each day compared with the preceding period of the same length."
      summary={data.total + " opt-outs"}
      action={
        <span className={styles.delta} data-up={delta > 0}>
          {delta < 0 ? <ArrowDownRight /> : delta > 0 ? <ArrowUpRight /> : null}
          {delta ? Math.abs(delta) + (delta > 0 ? " more" : " fewer") : "No change"}
        </span>
      }
    >
      <div className={styles.keys}>
        <Key color={colors.green} label={data.range.label} />
        <Key color={colors.blue} dashed label={`Previous ${data.range.days} days`} />
      </div>
      {data.previous + data.total === 0 ? <AnalysisEmpty>No opt-outs recorded in either period.</AnalysisEmpty> :
        <div className={styles.plot}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.trends} margin={{ top: 12, right: 28, left: 0, bottom: 3 }}>
              <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={colors.green} stopOpacity={0.29} />
                  <stop offset="100%" stopColor={colors.green} stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 5" />
              <XAxis {...axis} dataKey="label" tickMargin={12} minTickGap={20} height={34} padding={{ left: 17, right: 8 }} />
              <YAxis {...axis} allowDecimals={false} width={35} tickMargin={10} />
              <Tooltip contentStyle={{ background: "var(--surface-strong)", border: "1px solid var(--line)", borderRadius: 12 }} />
              <Area dataKey="previous" name="Previous period" type="monotone" stroke={colors.blue} strokeWidth={2}
                strokeDasharray="5 6" fill="none" isAnimationActive={false} />
              <Area dataKey="current" name="Opt-outs" type="monotone" stroke={colors.green} strokeWidth={3}
                fill={`url(#${gradient})`} dot={data.range.days === 7 ? { r: 4, fill: "var(--surface-strong)", strokeWidth: 2 } : false}
                activeDot={{ r: 5 }} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      }
    </AnalysisCard>
  );
}

function SourceMix({ data }: Props) {
  const split = sources.filter(s => s.field !== "unknown" || data.unknown).map(s => ({ ...s, value: data[s.field] }));
  return (
    <AnalysisCard title="Where people opted out" info="The email that contained the unsubscribe link. Older links may have no message type." summary={data.total + " opt-outs"}>
      {data.total === 0 ? <AnalysisEmpty>No opt-outs in this period.</AnalysisEmpty> : <>
        <div className={styles.ring}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={split} dataKey="value" nameKey="label" startAngle={90} endAngle={-270}
                innerRadius={72} outerRadius={92} paddingAngle={3} stroke="none" cornerRadius={5} isAnimationActive={false}>
                {split.map(x => <Cell key={x.field} fill={x.color} />)}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className={styles.center}><strong>{formatAnalysisNumber(data.total)}</strong>Opt-outs</div>
        </div>
        {split.map(x => <div className={styles.leg} key={x.field}>
          <Key color={x.color} label={x.label} /><b>{formatAnalysisNumber(x.value)}</b><span>{Math.round(x.value * 100 / data.total)}%</span>
        </div>)}
      </>}
    </AnalysisCard>
  );
}

function BySequence({ data }: Props) {
  const [byRate, setByRate] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchButton = useRef<HTMLButtonElement>(null);
  const term = query.trim().toLowerCase();
  const rows = data.sequences.filter(row => row.name.toLowerCase().includes(term));

  function closeSearch() {
    setQuery("");
    setExpanded(false);
    setSearchOpen(false);
    searchButton.current?.focus();
  }

  const ratio = (r: typeof rows[number]) => r.sent ? r.total / r.sent : -1;
  if (byRate) rows.sort((a, b) => ratio(b) - ratio(a));
  const max = data.sequences.reduce((m, r) => Math.max(m, r.total), 1);
  return (
    <AnalysisCard title="Opt-outs by sequence" info="Bars show counts. Sort by rate to compare lists of different sizes. A dash means no sends during this period."
      summary="Compare opt-out counts and rates by sequence."
      className={styles.sequenceCard}
      action={<div className={styles.controls}>
        <div className={styles.search} onKeyDown={event => {
          if (searchOpen && event.key === "Escape") {
            event.preventDefault();
            closeSearch();
          }
        }}>
          {searchOpen && <input
            autoFocus
            type="text"
            role="searchbox"
            aria-label="Sequence name"
            placeholder="Find by name…"
            value={query}
            onChange={event => {
              setQuery(event.target.value);
              setExpanded(false);
            }}
          />}
          <button type="button" ref={searchButton} aria-expanded={searchOpen}
            aria-label={searchOpen ? "Close sequence search" : "Search sequences"}
            onClick={searchOpen ? closeSearch : () => setSearchOpen(true)}>
            {searchOpen ? <X aria-hidden="true" /> : <Search aria-hidden="true" />}
          </button>
        </div>
        <div className={styles.seg}>
          {["Count", "Rate"].map((label, i) => <button type="button" key={label} aria-pressed={byRate === Boolean(i)}
            onClick={() => setByRate(Boolean(i))}>{label}</button>)}
        </div>
      </div>}>
      {!rows.length ? <AnalysisEmpty>
        {term ? "No sequences match your search." : "No sequence activity in this period."}
      </AnalysisEmpty> : <>
        <div className={styles.keys}>
          {sources.filter(s => s.field !== "unknown" || data.unknown).map(s => <Key key={s.field} {...s} />)}
        </div>
        <div className={styles.table}>
          <table>
            <thead><tr><th>Sequence</th><th>Opt-outs by message</th><th>Sent</th><th>Opt-outs</th><th>Rate</th></tr></thead>
            <tbody>{(expanded ? rows : rows.slice(0, 5)).map(r => {
              const breakdown = sources.map(s => s.label + " " + r[s.field]).join(", ");
              return (
                <tr key={r.id}>
                  <th scope="row">{r.name}</th>
                  <td><div className={styles.track} role="img" title={breakdown} aria-label={breakdown}>
                    {sources.map(s => r[s.field] > 0 ? <i key={s.field}
                      style={{width: r[s.field] / max * 100 + "%", background: s.color}} /> : null)}
                  </div></td>
                  <td data-label="Sent">{formatAnalysisNumber(r.sent)}</td>
                  <td data-label="Opt-outs"><b>{formatAnalysisNumber(r.total)}</b></td>
                  <td data-label="Rate">{r.sent ? (ratio(r) * 100).toFixed(2) + "%" : "—"}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
        {rows.length > 5 ? <button className={styles.more} type="button" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>{expanded ? "Show fewer" : `Show all ${rows.length} sequences`}</button> : null}
      </>}
    </AnalysisCard>
  );
}

export function OptOutVisuals({ data }: Props) {
  return <>
    <div className={styles.pair}><Trends data={data} /><SourceMix data={data} /></div>
    <BySequence data={data} />
  </>;
}
