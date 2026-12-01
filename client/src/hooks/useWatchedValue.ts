import { useEffect, useRef, useState } from "react";

// Whether the reader can see the page right now: the tab is in front and the
// window has focus.
function isWatched(): boolean {
  return document.visibilityState === "visible" && document.hasFocus();
}

// The value as the reader last saw it. A new value goes on screen at once while
// the window has focus. One that arrives while it doesn't — a refresh in a
// background tab, or in a window behind another one — waits, and goes on
// screen the next time the window gets focus. So whatever changed is shown, and
// animated, when the reader is there to see it, rather than while nobody is
// looking.
export function useWatchedValue<T>(value: T): T {
  const [shown, setShown] = useState(value);
  const latest = useRef(value);

  useEffect(() => {
    latest.current = value;
    if (isWatched()) setShown(value);
  }, [value]);

  useEffect(() => {
    const catchUp = () => {
      if (isWatched()) setShown(latest.current);
    };
    window.addEventListener("focus", catchUp);
    document.addEventListener("visibilitychange", catchUp);
    return () => {
      window.removeEventListener("focus", catchUp);
      document.removeEventListener("visibilitychange", catchUp);
    };
  }, []);

  return shown;
}
