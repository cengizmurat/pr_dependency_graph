import { Tooltip } from "antd";

// A small "i" beside a heading. It holds the explanation a reader may want
// once, so the page itself does not carry it.
export default function InfoTip({ text }: { text: string }) {
  return (
    <Tooltip title={text} trigger={["hover", "focus", "click"]}>
      <button type="button" className="info-tip" aria-label={text}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
          <path d="M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM6.5 7.75A.75.75 0 0 1 7.25 7h1a.75.75 0 0 1 .75.75v2.75h.25a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1 0-1.5h.25v-2h-.25a.75.75 0 0 1-.75-.75ZM8 6a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
        </svg>
      </button>
    </Tooltip>
  );
}
