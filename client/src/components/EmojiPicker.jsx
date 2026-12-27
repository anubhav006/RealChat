import { useEffect, useRef, useState } from "react";
import { EMOJI_CATEGORIES } from "../emojis.js";

export default function EmojiPicker({ onPick, onClose }) {
  const [tab, setTab] = useState(0);
  const ref = useRef(null);

  useEffect(() => {
    const onDown = (e) => {
      if (ref.current?.contains(e.target)) return;
      if (e.target.closest?.(".emoji-toggle")) return; // the toggle button handles itself
      onClose();
    };
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const category = EMOJI_CATEGORIES[tab];

  return (
    <div className="emoji-pop" ref={ref} role="dialog" aria-label="Emoji picker">
      <div className="emoji-tabs" role="tablist">
        {EMOJI_CATEGORIES.map((c, i) => (
          <button
            key={c.name}
            type="button"
            role="tab"
            aria-selected={i === tab}
            aria-label={c.name}
            title={c.name}
            className={i === tab ? "active" : ""}
            onClick={() => setTab(i)}
          >
            {c.icon}
          </button>
        ))}
      </div>
      <div className="emoji-grid">
        {category.emojis.map((e) => (
          <button key={e} type="button" onClick={() => onPick(e)} aria-label={e}>
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}