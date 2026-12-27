"use client";

/*
MIT License
Copyright (c) 2025 Keenthemes Inc

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
*/

import { Popover } from "@base-ui/react/popover";
import { Clock3 } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { formatFollowUpTime } from "@/lib/follow-up-delay";
import styles from "./reui-time-picker-4.module.css";

const pad = (value: number) => String(value).padStart(2, "0");
const units = Array.from({ length: 60 }, (_, n) => pad(n));
const columns = [
  { title: "Hour", labels: ["12", ...units.slice(1, 12)] },
  { title: "Minute", labels: units },
  { title: "Second", labels: units },
  { title: "AM/PM", labels: ["AM", "PM"] }
];

function splitTime(time: string) {
  const [hour, minute, second] = time.split(":").map(Number);
  return [hour % 12, minute, second, hour >= 12 ? 1 : 0];
}

type WheelProps = {
  column: (typeof columns)[number];
  selected: number;
  onSelect: (value: number) => void;
  onConfirm: () => void;
};

function Wheel({ column: { title, labels }, selected, onSelect, onConfirm }: WheelProps) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const scrollable = labels.length > 2;
  useLayoutEffect(() => {
    const node = list.current;
    if (node && scrollable) node.scrollTop = selected * node.children[0].clientHeight;
  }, [selected, scrollable]);

  return (
    <div className={styles.timeCol}>
      <span>{title}</span>
      <div
        className={styles.timeScroll}
        role="listbox"
        aria-label={title}
        ref={list}
        tabIndex={0}
        aria-activedescendant={id + "-" + selected}
        onScrollEnd={(event) => {
          if (!scrollable) return;
          const node = event.currentTarget;
          const index = Math.round(node.scrollTop / node.children[0].clientHeight);
          if (index !== selected && labels[index]) onSelect(index);
        }}
        onKeyDown={(event) => {
          const changes: Record<string, number> = {
            ArrowDown: selected + 1,
            ArrowUp: selected - 1,
            Home: 0,
            End: labels.length - 1,
            PageDown: selected + 5,
            PageUp: selected - 5
          };
          if (event.key === "Enter") {
            event.preventDefault();
            onConfirm();
          } else if (Object.hasOwn(changes, event.key)) {
            event.preventDefault();
            onSelect(Math.max(0, Math.min(changes[event.key], labels.length - 1)));
          }
        }}
      >
        {labels.map((label, index) => (
          <div
            id={id + "-" + index}
            key={label}
            role="option"
            aria-selected={selected === index}
            onClick={() => {
              onSelect(index);
              list.current?.focus({ preventScroll: true });
            }}
          >
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ReUI's four-column 12-hour display with a controlled HH:mm:ss value.
// Dismissing the popover discards edits until the next explicit confirmation.
export function TimePicker({
  value,
  onChange,
  timeZone
}: {
  value: string;
  onChange: (time: string) => void;
  timeZone: string;
}) {
  const [open, setOpen] = useState(false);
  const [parts, setParts] = useState(() => splitTime(value || "09:00:00"));
  function apply() {
    const [hour, minute, second, pm] = parts;
    onChange([hour + pm * 12, minute, second].map(pad).join(":"));
    setOpen(false);
  }
  function selectNow() {
    const now = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    }).format(new Date());
    setParts(splitTime(now));
  }
  const label = value ? formatFollowUpTime(value) : "Original time";
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setParts(splitTime(value || "09:00:00"));
        setOpen(next);
      }}
    >
      <Popover.Trigger
        type="button"
        className={styles.clockTrigger}
        title={timeZone}
        aria-label={"Follow-up time, " + label}
      >
        {label}
        <Clock3 size={16} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className={styles.positioner} sideOffset={8} align="end" collisionPadding={8}>
          <Popover.Popup className={styles.clockPop} aria-label="Follow-up time">
            <div className={styles.clockCols}>
              {columns.map((column, i) => (
                <Wheel
                  key={column.title}
                  column={column}
                  selected={parts[i]}
                  onConfirm={apply}
                  onSelect={(n) => setParts((prev) => prev.map((old, index) => (index === i ? n : old)))}
                />
              ))}
            </div>
            <div className={styles.clockFooter}>
              <button type="button" onClick={selectNow}>
                Now
              </button>
              <button
                type="button"
                title="Use the original send time"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
              >
                Clear
              </button>
              <button type="button" onClick={apply}>
                OK
              </button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
