"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useGet } from "@/lib/api";
import { formatADLong, formatBS } from "@/lib/format";
import type { CalendarData } from "@/lib/types";
import { addDays, FIRST_DAY, LAST_DAY } from "@/shared/dates";
import { IconButton } from "@/ui/button";
import { DayHalls, DayMarks } from "../booking";
import { Failed, Loading } from "../kit";
import { Frame } from "./frame";
import { usePanel } from "./panel";

/** One day in the panel: every hall, morning and evening */
export function DayView({ day }: { day: string }) {
  const panel = usePanel();
  const { data, error, refetch } = useGet<CalendarData>(`/calendar?from=${day}&to=${day}`, { keep: false });
  return (
    <Frame
      title={formatBS(day)}
      subtitle={formatADLong(day)}
      tools={
        <>
          <IconButton small label="Day before" disabled={day <= FIRST_DAY} onClick={() => panel.day(addDays(day, -1))}><ChevronLeft size={18} /></IconButton>
          <IconButton small label="Day after" disabled={day >= LAST_DAY} onClick={() => panel.day(addDays(day, 1))}><ChevronRight size={18} /></IconButton>
        </>
      }
    >
      {error && !data ? (
        <Failed error={error} retry={() => void refetch()} />
      ) : !data ? (
        <Loading rows={5} />
      ) : (
        <div className="col gap-24">
          <DayHalls data={data} day={day} />
          <DayMarks key={day} data={data} day={day} />
        </div>
      )}
    </Frame>
  );
}
