import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AutoComplete, DatePicker, Segmented, Select } from "antd";
import dayjs from "dayjs";
import type { Dayjs } from "dayjs";
import { fetchBranches } from "../api";
import {
  CHURN_DEFAULT_PRESET,
  CHURN_DEFAULT_SERIES,
  CHURN_INTERVAL_PRESETS,
  CHURN_MAX_SERIES,
  churnSeriesColor,
} from "../constants";
import type { ChurnIntervalPreset } from "../constants";
import {
  aggregateChurn,
  dayFromParts,
  dayToDate,
  expandDirs,
  normalizeFolderPath,
  suggestFolders,
  todayDay,
  MS_PER_DAY,
} from "../folderChurn";
import type { BucketChoice, Measure } from "../folderChurn";
import { useFolderChurn } from "../hooks/useFolderChurn";
import { useIsMobile } from "../hooks/useIsMobile";
import ChurnBarChart from "./ChurnBarChart";
import ChurnTrendChart from "./ChurnTrendChart";
import FoldToggle from "./FoldToggle";
import type { ChurnSeries } from "./ChurnTrendChart";
import { styles } from "./FolderChurnView.styles";

const { RangePicker } = DatePicker;

const MEASURE_OPTIONS: { value: Measure; label: string }[] = [
  { value: "commits", label: "Commits" },
  { value: "files", label: "Files" },
  { value: "lines", label: "Lines" },
];

const BUCKET_OPTIONS: { value: BucketChoice; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
];

function isPreset(value: string | null): value is ChurnIntervalPreset {
  return CHURN_INTERVAL_PRESETS.some((p) => p.id === value);
}

function dayFromDayjs(value: Dayjs): number {
  return dayFromParts(value.year(), value.month(), value.date());
}

function dayjsFromDay(day: number): Dayjs {
  const date = dayToDate(day);
  return dayjs(new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function isoFromDayStart(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString();
}

function isoFromDayEnd(day: number): string {
  return new Date((day + 1) * MS_PER_DAY - 1).toISOString();
}

function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function FolderChurnView({
  token,
  owner,
  repo,
}: {
  token: string;
  owner: string;
  repo: string;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const isMobile = useIsMobile();
  // On a phone the parameter card is folded away until asked for; the chip
  // that unfolds it carries a one-line summary of what is set.
  const [paramsOpen, setParamsOpen] = useState(false);

  // Folder, branch, interval, measure and bucket size live in the URL so a
  // view can be bookmarked and shared, the way the other tabs keep their
  // state. Chart selection stays local: it is interaction, not a view.
  const setParam = useCallback(
    (updates: Record<string, string | null>) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(updates)) {
            if (value === null) params.delete(key);
            else params.set(key, value);
          }
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const rawPath = searchParams.get("path") ?? "";
  const prefix = useMemo(() => normalizeFolderPath(rawPath), [rawPath]);

  const measure = (searchParams.get("measure") as Measure) ?? "commits";
  const bucketChoice = (searchParams.get("bucket") as BucketChoice) ?? "auto";
  const presetParam = searchParams.get("range");
  const preset: ChurnIntervalPreset | "custom" = isPreset(presetParam)
    ? presetParam
    : presetParam === "custom"
      ? "custom"
      : CHURN_DEFAULT_PRESET;

  const branchesQuery = useQuery({
    queryKey: ["branches", owner, repo],
    queryFn: () => fetchBranches(token, owner, repo),
    enabled: !!token,
    staleTime: 5 * 60 * 1000,
  });

  // "Defaulting to main" in practice means the repository's own default
  // branch, which is what a viewer means by main; the literal name is the
  // fallback while the branch list is still loading.
  const branch =
    searchParams.get("branch") ?? branchesQuery.data?.defaultBranch ?? null;

  // --- Interval -----------------------------------------------------------

  const today = useMemo(() => todayDay(), []);
  const customFrom = searchParams.get("from");
  const customTo = searchParams.get("to");

  // `fromDay` is null for all time: the history query is then unbounded, and
  // the aggregation's lower bound becomes whatever the oldest commit turns
  // out to be.
  const { fromDay, toDay } = useMemo(() => {
    if (preset === "custom" && customFrom && customTo) {
      const from = Number(customFrom);
      const to = Number(customTo);
      if (Number.isFinite(from) && Number.isFinite(to) && to >= from) {
        return { fromDay: from, toDay: to };
      }
    }
    const days = CHURN_INTERVAL_PRESETS.find((p) => p.id === preset)?.days ?? null;
    if (days === null) return { fromDay: null, toDay: today };
    return { fromDay: today - days + 1, toDay: today };
  }, [preset, customFrom, customTo, today]);

  // The typed folder scopes the history query itself, so drilling into an area
  // costs a request per commit that touched *it* rather than one per commit in
  // the repository.
  const churn = useFolderChurn({
    token,
    owner,
    repo,
    branch,
    since: fromDay === null ? null : isoFromDayStart(fromDay),
    until: isoFromDayEnd(toDay),
    path: prefix === "" ? null : prefix,
    active: true,
  });

  const data = churn.data;

  // All time has no lower bound until the commits are in hand, at which point
  // the first commit is the bound.
  const effectiveFrom = useMemo(() => {
    if (fromDay !== null) return fromDay;
    if (!data || data.commits.length === 0) return toDay;
    return data.commits.reduce((min, c) => Math.min(min, c.day), Infinity);
  }, [fromDay, data, toDay]);

  // --- Aggregation --------------------------------------------------------

  const aggregate = useMemo(() => {
    if (!data) return null;
    return aggregateChurn({
      dirs: data.dirs,
      commits: data.commits,
      prefix,
      fromDay: effectiveFrom,
      toDay,
      measure,
      bucketChoice,
      tipDirs: churn.tipDirs,
    });
  }, [data, prefix, effectiveFrom, toDay, measure, bucketChoice, churn.tipDirs]);

  // Every directory the history knows about, plus the ones standing at the
  // branch tip. The union is what decides whether a typed path is real: a
  // folder that exists but saw no change in this interval is a different
  // situation from one that never existed at all.
  const historyDirs = useMemo(
    () => (data ? expandDirs(data.dirs) : new Set<string>()),
    [data],
  );
  const knownDirs = useMemo(() => {
    const all = new Set(historyDirs);
    if (churn.tipDirs) for (const dir of churn.tipDirs) if (dir !== "") all.add(dir);
    return all;
  }, [historyDirs, churn.tipDirs]);

  // Ordered so the list reads top-down rather than as one flat alphabet:
  // shallowest folders first, then the ones still at the branch tip ahead of
  // the ones that only live in the history, then alphabetically. A folder that
  // is gone is labelled as such but still offered — it was real churn at the
  // time, and typing its path is a legitimate thing to want.
  const autocompleteOptions = useMemo(() => {
    const tip = churn.tipDirs;
    return [...knownDirs]
      .map((dir) => ({
        dir,
        depth: dir.split("/").length,
        // Unknowable when the branch tree was too large to read, in which case
        // nothing is marked rather than everything being guessed at.
        gone: tip !== null && !tip.has(dir),
      }))
      .sort(
        (a, b) =>
          a.depth - b.depth ||
          Number(a.gone) - Number(b.gone) ||
          a.dir.localeCompare(b.dir),
      )
      .map(({ dir, gone }) => ({
        // The label is what the list shows; the value is what typing it fills
        // in, and what the filter matches, so the marker never has to be typed.
        value: dir,
        label: gone ? `${dir} (deleted)` : dir,
      }));
  }, [knownDirs, churn.tipDirs]);

  const pathExists = prefix === "" || knownDirs.has(prefix);
  const pathHadChurn = prefix === "" || historyDirs.has(prefix);

  // --- Charted folders and their colour slots -----------------------------

  // A charted folder and the colour slot it holds. The slot is claimed when
  // the folder joins the chart and released only when it leaves, so
  // re-sorting the bars, changing the measure, the interval, the bucket size
  // or the branch never repaints a series that is already drawn. Keeping the
  // pair in one piece of state is what makes that guarantee hold: nothing can
  // reassign a colour without the folder list changing too.
  const [charted, setCharted] = useState<{ folder: string; slot: number }[]>([]);
  const seededPrefixRef = useRef<string | null>(null);
  // Once the viewer has picked folders themselves, the automatic fill stops
  // interfering with the selection.
  const pickedByHandRef = useRef(false);
  const [capNotice, setCapNotice] = useState(false);

  const toggleFolder = useCallback((folder: string) => {
    setCapNotice(false);
    pickedByHandRef.current = true;
    setCharted((prev) => {
      if (prev.some((c) => c.folder === folder)) {
        return prev.filter((c) => c.folder !== folder);
      }
      const taken = new Set(prev.map((c) => c.slot));
      for (let slot = 0; slot < CHURN_MAX_SERIES; slot++) {
        if (!taken.has(slot)) return [...prev, { folder, slot }];
      }
      setCapNotice(true);
      return prev;
    });
  }, []);

  // A different folder prefix is a different set of folders, so the selection
  // starts again, filled with the busiest few. While commits are still coming
  // in the fill tops up as new folders appear rather than waiting for the end
  // — but it only ever claims free slots, never moves a folder already drawn,
  // so a line's colour is fixed from the moment it is first drawn.
  useEffect(() => {
    if (!aggregate) return;
    const isNewPrefix = seededPrefixRef.current !== prefix;
    if (isNewPrefix) {
      seededPrefixRef.current = prefix;
      pickedByHandRef.current = false;
      setCapNotice(false);
      setCharted(
        aggregate.folders
          .slice(0, CHURN_DEFAULT_SERIES)
          .map((f, slot) => ({ folder: f.folder, slot })),
      );
      return;
    }
    // The top-up keeps running rather than stopping when the stream ends: the
    // last folders to appear arrive in the same update that ends it, and would
    // otherwise never be offered a slot. It only ever claims free ones, so
    // running again costs nothing once there is nothing left to add.
    if (pickedByHandRef.current) return;

    setCharted((prev) => {
      if (prev.length >= CHURN_DEFAULT_SERIES) return prev;
      const already = new Set(prev.map((c) => c.folder));
      const taken = new Set(prev.map((c) => c.slot));
      const next = [...prev];
      for (const folder of aggregate.folders) {
        if (next.length >= CHURN_DEFAULT_SERIES) break;
        if (already.has(folder.folder)) continue;
        const slot = [...Array(CHURN_MAX_SERIES).keys()].find((s) => !taken.has(s));
        if (slot === undefined) break;
        taken.add(slot);
        next.push({ folder: folder.folder, slot });
      }
      return next.length === prev.length ? prev : next;
    });
  }, [prefix, aggregate]);

  const colorFor = useCallback(
    (folder: string) => {
      const entry = charted.find((c) => c.folder === folder);
      return entry ? churnSeriesColor(entry.slot) : null;
    },
    [charted],
  );

  const series: ChurnSeries[] = useMemo(() => {
    if (!aggregate) return [];
    return charted.map(({ folder, slot }) => {
      const values = aggregate.series.get(folder);
      return {
        folder,
        color: churnSeriesColor(slot),
        values: values ?? new Array(aggregate.buckets.length).fill(0),
        dormant: !values,
      };
    });
  }, [charted, aggregate]);

  // --- Rendering ----------------------------------------------------------

  const suggestions = useMemo(
    () => (pathExists ? null : suggestFolders(prefix, knownDirs)),
    [pathExists, prefix, knownDirs],
  );

  const progress =
    data && data.needed > 0 ? Math.round((data.resolved / data.needed) * 100) : 0;

  // --- The fetch button ---------------------------------------------------

  const estimate = churn.estimate;
  const rateLimit = churn.rateLimit;
  const nothingToFetch = estimate?.totalCommits === 0 && !churn.isCounting;
  const counting = churn.isCounting || estimate === null;
  const fetchDisabled = counting || churn.isStreaming;
  const finished = churn.started && !churn.isStreaming;

  // With a history too long to check against the cache, the count is the most
  // the fetch can cost.
  const fetchCount = estimate?.toFetch ?? estimate?.totalCommits ?? 0;
  const commitWord = fetchCount === 1 ? "commit" : "commits";
  const fetchButtonLabel = counting
    ? "Counting commits"
    : churn.isStreaming
      ? "Loading commits"
      : finished && data
        ? data.rateLimited
          ? "Load remaining commits"
          : "Reload commits"
        : `Fetch ${estimate?.toFetch == null ? "up to " : ""}${fetchCount.toLocaleString()} ${commitWord}`;

  // The scoped history costing nothing means the folder saw no commits in this
  // window — which is answered without fetching anything. Whether the folder is
  // unknown or merely quiet is decided by the branch tip, which the tree query
  // already has.
  const emptyScope =
    prefix !== "" &&
    estimate !== null &&
    estimate.totalCommits === 0 &&
    !churn.isCounting &&
    !pathExists;
  const emptyInInterval =
    prefix !== "" &&
    estimate !== null &&
    estimate.totalCommits === 0 &&
    !churn.isCounting &&
    pathExists;

  const intervalLabel =
    preset === "custom"
      ? fromDay === null
        ? "Custom range"
        : `${dayjsFromDay(fromDay).format("MMM D")} to ${dayjsFromDay(toDay).format("MMM D")}`
      : (CHURN_INTERVAL_PRESETS.find((p) => p.id === preset)?.label ?? "");
  const paramsSummary = [
    prefix === "" ? "root" : `${prefix}/`,
    branch ?? "",
    intervalLabel,
    MEASURE_OPTIONS.find((o) => o.value === measure)?.label ?? measure,
  ].filter(Boolean);

  return (
    <div style={styles.container}>
      {isMobile && (
        <div style={styles.paramsRowMobile}>
          <FoldToggle
            open={paramsOpen}
            onToggle={() => setParamsOpen((open) => !open)}
            label="Filters"
            controls="churn-parameters"
            icon={
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path d="M1.5 4h13M1.5 8h13M1.5 12h13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="5.5" cy="4" r="2" fill="currentColor" />
                <circle cx="10.5" cy="8" r="2" fill="currentColor" />
                <circle cx="6.5" cy="12" r="2" fill="currentColor" />
              </svg>
            }
          />
          {!paramsOpen && (
            <span style={styles.paramsSummary}>
              {paramsSummary.map((value) => (
                <span key={value} style={styles.paramsSummaryItem}>
                  {value}
                </span>
              ))}
            </span>
          )}
        </div>
      )}
      {(!isMobile || paramsOpen) && (
      <div id="churn-parameters" style={styles.controls}>
        <div style={{ ...styles.control, ...styles.controlGrow }}>
          <label style={styles.controlLabel} htmlFor="churn-folder">
            Folder
          </label>
          <AutoComplete
            id="churn-folder"
            value={rawPath}
            options={autocompleteOptions}
            onChange={(value) => setParam({ path: value || null })}
            placeholder="Repository root"
            allowClear
            filterOption={(input, option) => {
              const needle = normalizeFolderPath(input).toLowerCase();
              return needle === "" || (option?.value ?? "").toLowerCase().includes(needle);
            }}
          />
        </div>

        <div style={styles.control}>
          <label style={styles.controlLabel} htmlFor="churn-branch">
            Branch
          </label>
          <Select
            id="churn-branch"
            style={{ minWidth: 180 }}
            showSearch
            value={branch ?? undefined}
            loading={branchesQuery.isLoading}
            placeholder="Select a branch"
            options={(branchesQuery.data?.names ?? []).map((name) => ({
              value: name,
              label: name,
            }))}
            onChange={(value) => setParam({ branch: value })}
          />
        </div>

        <div style={styles.control}>
          <span style={styles.controlLabel}>Interval</span>
          <div style={styles.presetRow}>
            <div style={styles.segmentedScroll}>
              <Segmented
                value={preset}
                options={CHURN_INTERVAL_PRESETS.map((p) => ({
                  value: p.id,
                  label: p.label,
                }))}
                onChange={(value) =>
                  setParam({ range: String(value), from: null, to: null })
                }
              />
            </div>
            <RangePicker
              style={styles.rangePicker}
              allowClear
              value={
                preset === "custom" && fromDay !== null
                  ? [dayjsFromDay(fromDay), dayjsFromDay(toDay)]
                  : null
              }
              onChange={(range) => {
                if (!range?.[0] || !range?.[1]) {
                  setParam({ range: CHURN_DEFAULT_PRESET, from: null, to: null });
                  return;
                }
                setParam({
                  range: "custom",
                  from: String(dayFromDayjs(range[0])),
                  to: String(dayFromDayjs(range[1])),
                });
              }}
            />
          </div>
        </div>

        {/* Measure and buckets wrap together rather than splitting across
            rows, so a narrow window gives two tidy rows instead of one
            control stranded under the rest. */}
        <div style={styles.controlPair}>
          <div style={styles.control}>
            <span style={styles.controlLabel}>Measure</span>
            <div style={styles.segmentedScroll}>
              <Segmented
                value={measure}
                options={MEASURE_OPTIONS}
                onChange={(value) => setParam({ measure: String(value) })}
              />
            </div>
          </div>

          <div style={styles.control}>
            <span style={styles.controlLabel}>Group by</span>
            <div style={styles.segmentedScroll}>
              <Segmented
                value={bucketChoice}
                options={BUCKET_OPTIONS}
                onChange={(value) => setParam({ bucket: String(value) })}
              />
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Nothing is read until this is pressed. */}
      {!churn.error && !nothingToFetch && (
        <div style={styles.actionBar}>
          <button
            style={{
              ...styles.fetchBtn,
              ...(fetchDisabled ? styles.fetchBtnDisabled : {}),
              ...(finished ? styles.fetchBtnDone : {}),
            }}
            disabled={fetchDisabled}
            title={
              rateLimit
                ? `${rateLimit.remaining.toLocaleString()} of ${rateLimit.limit.toLocaleString()} GitHub API requests left until ${clockTime(rateLimit.resetAt)}`
                : undefined
            }
            onClick={finished ? churn.refetch : churn.start}
          >
            {fetchButtonLabel}
          </button>
          {churn.isStreaming && data && (
            <div style={styles.progress}>
              <div style={styles.progressTrack}>
                <div style={{ ...styles.progressFill, width: `${progress}%` }} />
              </div>
              <span style={styles.progressText}>
                {data.resolved.toLocaleString()} of {data.needed.toLocaleString()}
              </span>
            </div>
          )}
        </div>
      )}

      {churn.error && (
        <div style={styles.panel}>
          <h3 style={{ ...styles.panelTitle, ...styles.errorText }}>
            Could not load commit history
          </h3>
          <p style={styles.panelText}>{churn.error}</p>
          <button style={styles.primaryBtn} onClick={churn.refetch}>
            Reload commits
          </button>
        </div>
      )}

      {/* A warning, not a gate: the fetch can start either way. */}
      {!churn.error && churn.mayExceedRateLimit && !data?.rateLimited && rateLimit && (
        <p style={{ ...styles.panel, ...styles.panelWarning }}>
          This needs about {churn.requiredRequests?.toLocaleString()} GitHub API
          requests. You have {rateLimit.remaining.toLocaleString()} left until{" "}
          {clockTime(rateLimit.resetAt)}. Pick a shorter interval to load it all now.
        </p>
      )}

      {!churn.error && data?.rateLimited && (
        <p style={{ ...styles.panel, ...styles.panelWarning }}>
          GitHub's hourly request limit is used up. The charts show{" "}
          {data.resolved.toLocaleString()} of {data.needed.toLocaleString()} commits.
          {rateLimit
            ? ` You can load the rest after ${clockTime(rateLimit.resetAt)}.`
            : " You can load the rest in an hour."}
        </p>
      )}

      {!churn.error && nothingToFetch && prefix === "" && (
        <p style={styles.note}>No commits in this interval</p>
      )}

      {!churn.error && emptyScope && suggestions && (
        <div style={styles.panel}>
          <h3 style={styles.panelTitle}>
            No folder <code style={styles.noteCode}>{prefix}</code> on {branch}
          </h3>
          <div style={styles.suggestions}>
            {suggestions.paths.map((path) => (
              <button
                key={path}
                className="churn-suggestion"
                style={styles.suggestion}
                onClick={() => setParam({ path })}
              >
                {path}/
              </button>
            ))}
            <button
              className="churn-suggestion"
              style={{ ...styles.suggestion, ...styles.suggestionRoot }}
              onClick={() => setParam({ path: null })}
            >
              Repository root
            </button>
          </div>
        </div>
      )}

      {!churn.error && emptyInInterval && (
        <p style={styles.note}>
          No commits changed <code style={styles.noteCode}>{prefix}/</code> in this
          interval
        </p>
      )}

      {!churn.error && aggregate && pathExists && pathHadChurn && (
        <>
          {!churn.isStreaming && data && data.failed > 0 && (
            <p style={styles.note}>
              {data.failed.toLocaleString()} commit
              {data.failed === 1 ? "" : "s"} could not be loaded
            </p>
          )}

          {capNotice && (
            <p style={styles.note}>
              The chart holds {CHURN_MAX_SERIES} folders. Remove one to add another.
            </p>
          )}

          <ChurnTrendChart
            buckets={aggregate.buckets}
            series={series}
            measure={measure}
            onRemoveSeries={toggleFolder}
          />

          <ChurnBarChart
            folders={aggregate.folders}
            measure={measure}
            colorFor={colorFor}
            onToggle={toggleFolder}
          />
        </>
      )}
    </div>
  );
}
