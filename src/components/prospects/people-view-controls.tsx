"use client";

import { Popover } from "@base-ui/react/popover";
import {
  ArrowDown, ArrowDownUp, ArrowUp, BriefcaseBusiness, Check, ChevronDown, ChevronRight,
  ExternalLink, Mail, MapPin, ShieldCheck, SlidersHorizontal, Users, X
} from "lucide-react";
import { useState } from "react";

import {
  confidenceOrder, emptyPeopleFilters, peopleColumns, quickViews, sameValues,
  type PeopleFilters, type PeopleSort, type PeopleView
} from "@/lib/discover-people-view";
import type { CompanyEmailStatusCount, PositionNode } from "./prospect-graphql";
import { emailStatusBadge, type LocationFilterOption } from "./prospect-view";
import styles from "./people-view-controls.module.css";

type Props = {
  view: PeopleView;
  onChange: (view: PeopleView) => void;
  counts: CompanyEmailStatusCount[];
  roles: PositionNode[];
  locations: LocationFilterOption[];
  loading: boolean;
};

const fields = {
  roles: "ROLE", locations: "LOCATION", emails: "EMAIL", statuses: "CONFIDENCE", profiles: "LINKEDIN"
} as const;
const icons = {
  PERSON: Users, ROLE: BriefcaseBusiness, LOCATION: MapPin, EMAIL: Mail,
  CONFIDENCE: ShieldCheck, LINKEDIN: ExternalLink
};
type Field = keyof PeopleFilters;
const dimensions = Object.keys(fields) as Field[];
const sortKeys = Object.keys(peopleColumns) as PeopleSort[];

export function PeopleViewControls({ view, onChange, counts, roles, locations, loading }: Props) {
  const [field, setField] = useState<Field>("statuses");
  const { filters, sort, descending } = view;
  const choices = {
    roles: roles.map(({ category, displayName }) => ({ key: category, label: displayName })),
    locations,
    emails: [
      { key: "HAS_EMAIL", label: "Has email" },
      { key: "NO_EMAIL", label: "No email" },
      { key: "INFERRED", label: "Inferred only" }
    ],
    statuses: confidenceOrder.map((key) => ({ key, label: emailStatusBadge(key).label })),
    profiles: [{ key: "DIRECT", label: "Direct profile" }, { key: "SEARCH", label: "Find via search" }]
  } satisfies { [K in Field]: { key: PeopleFilters[K][number]; label: string }[] };

  const activeView = quickViews.find(({ statuses }) => sameValues(filters.statuses, statuses));
  const chips = dimensions.filter((key) => filters[key].length && !(key === "statuses" && activeView));
  const countFor = (values: string[]) => counts.reduce(
    (total, row) => total + (!values.length || values.includes(row.status) ? row.count : 0), 0
  );
  const total = countFor(filters.statuses);
  const update = (changes: Partial<PeopleFilters>) => onChange({ ...view, filters: { ...filters, ...changes } });
  const reset = () => onChange({ ...view, filters: emptyPeopleFilters });
  const directionLabels = sort === "CONFIDENCE" ? ["Highest first", "Lowest first"]
    : sort === "LINKEDIN" ? ["Direct first", "Search first"] : ["A to Z", "Z to A"];
  const SortIcon = !sort ? ArrowDownUp : descending ? ArrowDown : ArrowUp;
  const selected: string[] = filters[field];

  return (
    <div className={styles.root}>
      <div className={styles.bar}>
        <div className={styles.views} role="group" aria-label="People views">
          {quickViews.map(({ label, statuses }) => (
            <button type="button" key={label} aria-pressed={sameValues(filters.statuses, statuses)}
              onClick={() => update({ statuses })}>
              {statuses.length > 0 && <i className={styles.dot} data-status={statuses[0]} />}
              {label}
              <span className={styles.count}>{countFor(statuses)}</span>
            </button>
          ))}
        </div>
        <div className={styles.actions} data-discover-tour="location-filters">
          <Popover.Root>
            <Popover.Trigger className={styles.trigger} data-active={chips.length > 0}>
              <SlidersHorizontal /> Filters {chips.length > 0 && <span className={styles.count}>{chips.length}</span>}
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner className={styles.position} align="end" sideOffset={8} collisionPadding={12}>
                <Popover.Popup className={styles.popup}>
                  <div className={styles.heading}>
                    <Popover.Title>Filter people</Popover.Title>
                    <Popover.Close aria-label="Close filters"><X /></Popover.Close>
                  </div>
                  <div className={styles.split}>
                    <div className={styles.categories} role="group" aria-label="Filter by">
                      {dimensions.map((key) => {
                        const Icon = icons[fields[key]];
                        return (
                          <button type="button" key={key} aria-pressed={field === key} onClick={() => setField(key)}>
                            <Icon />{peopleColumns[fields[key]]}
                            <span className={styles.end}>{filters[key].length || null}<ChevronRight /></span>
                          </button>
                        );
                      })}
                    </div>
                    <div className={styles.list} role="group" aria-label={peopleColumns[fields[field]]} key={field}>
                      {!choices[field].length && <p>No options for this search.</p>}
                      {choices[field].map(({ key, label }) => {
                        const checked = selected.includes(key);
                        return (
                          <button type="button" key={key} aria-pressed={checked}
                            onClick={() => update({ [field]: checked ? selected.filter((value) => value !== key) : [...selected, key] })}>
                            <span className={styles.box}>{checked && <Check />}</span>
                            {field === "statuses" && <i className={styles.dot} data-status={key} />}
                            {label}
                            {field === "statuses" && <span className={styles.end}>{countFor([key])}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className={styles.footer}>
                    <button type="button" onClick={reset}>Reset filters</button>
                    <Popover.Close className={styles.done}>{loading ? "Done" : "Show " + total + (total === 1 ? " person" : " people")}</Popover.Close>
                  </div>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
          <Popover.Root>
            <Popover.Trigger className={styles.trigger} data-active={!!sort}>
              <SortIcon />{sort ? peopleColumns[sort] : "Sort"}<ChevronDown />
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner className={styles.position} align="end" sideOffset={8} collisionPadding={12}>
                <Popover.Popup className={styles.popup + " " + styles.sort}>
                  <div className={styles.heading}>
                    <Popover.Title>Sort by</Popover.Title>
                    <Popover.Close aria-label="Close sorting"><X /></Popover.Close>
                  </div>
                  <div className={styles.list}>
                    {sortKeys.map((key) => {
                      const Icon = icons[key];
                      return (
                        <button key={key} type="button" aria-pressed={sort === key}
                          onClick={() => onChange({ filters, sort: key, descending: key === sort && !!descending })}>
                          <Icon />{peopleColumns[key]}{sort === key && <Check className={styles.end} />}
                        </button>
                      );
                    })}
                  </div>
                  <div className={styles.directions}>
                    {directionLabels.map((label, i) => (
                      <button key={label} type="button" aria-pressed={!!sort && !!descending === !!i}
                        onClick={() => onChange({ filters, sort: sort ?? "PERSON", descending: !!i })}>
                        {i ? <ArrowDown /> : <ArrowUp />}{label}
                      </button>
                    ))}
                  </div>
                  {sort && <div className={styles.footer}>
                    <Popover.Close onClick={() => onChange({ filters })}>Clear sorting</Popover.Close>
                    <Popover.Close className={styles.done}>Done</Popover.Close>
                  </div>}
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </div>
      {chips.length > 0 && <div className={styles.chips}>
        {chips.map((key) => {
          const Icon = icons[fields[key]];
          const values = filters[key];
          const label = values.length === 1
            ? choices[key].find((item) => item.key === values[0])?.label ?? values[0]
            : peopleColumns[fields[key]] + " · " + values.length;
          return (
            <button key={key} type="button" aria-label={"Clear " + peopleColumns[fields[key]] + " filter, " + label}
              onClick={() => update({ [key]: [] })}>
              <Icon />{label}<X />
            </button>
          );
        })}
        <button type="button" onClick={reset}>Clear filters</button>
      </div>}
    </div>
  );
}
