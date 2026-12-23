export const styles: Record<string, React.CSSProperties> = {
  container: {
    height: "100%",
    overflowY: "auto" as const,
    padding: "16px 20px 40px",
  },

  // --- Controls ---

  controls: {
    display: "flex",
    flexWrap: "wrap" as const,
    alignItems: "flex-end",
    gap: 14,
  },
  // The phone's folded state: the chip that unfolds the card above, and a
  // one-line summary of what is set so the card need not be opened to know.
  paramsRowMobile: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
    minWidth: 0,
  },
  paramsSummary: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
    fontSize: 12,
    color: "var(--color-text-secondary)",
  },
  paramsSummaryItem: {
    marginRight: 10,
  },
  control: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 5,
    minWidth: 0,
  },
  controlGrow: {
    flex: "1 1 200px",
    maxWidth: 340,
  },
  rangePicker: {
    width: 230,
  },
  controlPair: {
    display: "flex",
    flexWrap: "wrap" as const,
    alignItems: "flex-end",
    gap: 14,
    minWidth: 0,
  },
  controlLabel: {
    fontSize: 12,
    fontWeight: 600,
    color: "var(--color-text-secondary)",
  },
  presetRow: {
    display: "flex",
    flexWrap: "wrap" as const,
    alignItems: "center",
    gap: 8,
    maxWidth: "100%",
  },
  // A segmented control is as wide as its options, which is wider than a phone.
  // Letting the group scroll keeps every option reachable instead of clipping
  // the last one against the edge of the card.
  segmentedScroll: {
    maxWidth: "100%",
    overflowX: "auto" as const,
  },

  // --- The fetch action bar ---

  // Deliberately loud and directly under the controls: nothing is read from
  // GitHub until this is pressed, so it has to be the obvious next move.
  actionBar: {
    display: "flex",
    flexWrap: "wrap" as const,
    alignItems: "center",
    gap: 16,
    marginTop: 20,
  },
  fetchBtn: {
    padding: "7px 14px",
    borderRadius: 6,
    border: "1px solid transparent",
    background: "var(--color-button-bg)",
    color: "var(--color-button-text)",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    whiteSpace: "nowrap" as const,
    flexShrink: 0,
  },
  fetchBtnDisabled: {
    opacity: 0.55,
    cursor: "default",
  },
  // Once a window has been read the button is still there to re-read it, but
  // it stops competing with the charts for attention.
  fetchBtnDone: {
    background: "transparent",
    color: "var(--color-link)",
    border: "1px solid var(--color-border)",
  },


  // --- Notes ---

  note: {
    margin: "10px 2px 0",
    fontSize: 12,
    lineHeight: 1.5,
    color: "var(--color-text-secondary)",
  },
  noteCode: {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: 11,
  },



  // --- Chart sections ---

  card: {
    marginTop: 28,
  },
  cardHeader: {
    paddingBottom: 8,
  },
  cardTitle: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    margin: 0,
    fontSize: 14,
    fontWeight: 600,
    color: "var(--color-text)",
  },
  chartBody: {
    paddingBottom: 8,
  },
  barBody: {
    minWidth: 0,
  },
  showMoreBtn: {
    marginTop: 6,
    padding: "6px 4px",
    fontSize: 12.5,
    fontWeight: 500,
    border: "none",
    background: "transparent",
    color: "var(--color-link)",
    cursor: "pointer",
  },
  emptyChart: {
    margin: 0,
    padding: "28px 0",
    textAlign: "center" as const,
    fontSize: 13,
    color: "var(--color-text-secondary)",
  },

  // --- Legend ---

  legend: {
    display: "flex",
    flexWrap: "wrap" as const,
    gap: "6px 16px",
    listStyle: "none",
    margin: 0,
    padding: "4px 0 0",
  },
  legendItem: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12,
    color: "var(--color-text)",
    fontFamily: "inherit",
  },
  legendSwatch: {
    width: 10,
    height: 10,
    flexShrink: 0,
  },
  legendLabel: {
    maxWidth: 220,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  },
  legendRemove: {
    flexShrink: 0,
    color: "var(--color-text-secondary)",
  },
  legendMuted: {
    fontSize: 11,
    color: "var(--color-text-secondary)",
  },



  // --- Status, errors and the unknown-folder panel ---

  panel: {
    margin: "16px 0 0",
    padding: "12px 14px",
    borderRadius: 8,
    fontSize: 13,
    lineHeight: 1.5,
    color: "var(--color-text)",
    background: "var(--churn-tile-bg)",
  },
  panelTitle: {
    margin: 0,
    fontSize: 14,
    fontWeight: 600,
    color: "var(--color-text)",
  },
  panelText: {
    margin: "6px 0 0",
    fontSize: 13,
    lineHeight: 1.5,
    color: "var(--color-text-secondary)",
  },
  suggestions: {
    display: "flex",
    flexWrap: "wrap" as const,
    gap: 8,
    marginTop: 12,
  },
  suggestion: {
    padding: "4px 10px",
    borderRadius: 14,
    border: "1px solid var(--color-border)",
    background: "var(--color-page-bg)",
    color: "var(--color-link)",
    fontSize: 12,
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    cursor: "pointer",
  },
  suggestionRoot: {
    fontFamily: "inherit",
    fontWeight: 500,
  },
  errorText: {
    color: "var(--color-error)",
  },
  primaryBtn: {
    marginTop: 12,
    padding: "6px 14px",
    borderRadius: 6,
    border: "none",
    background: "var(--color-button-bg)",
    color: "var(--color-button-text)",
    fontSize: 13,
    fontWeight: 500,
    cursor: "pointer",
  },
  panelWarning: {
    background: "var(--churn-warn-bg)",
  },

  progress: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    flex: "1 1 200px",
    minWidth: 0,
  },
  progressTrack: {
    flex: 1,
    height: 4,
    background: "var(--color-border)",
    overflow: "hidden",
  },
  progressText: {
    flexShrink: 0,
    fontSize: 12,
    color: "var(--color-text-secondary)",
    fontVariantNumeric: "tabular-nums",
  },
  progressFill: {
    height: "100%",
    background: "var(--color-link)",
    transition: "width 0.2s",
  },
};
