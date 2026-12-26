import { useEffect } from "react";
import { CloseIcon } from "./icons.jsx";

export default function ImageViewer({ url, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="viewer" onClick={onClose} role="dialog" aria-modal="true" aria-label="Photo">
      <button className="icon-btn viewer-close" onClick={onClose} aria-label="Close photo">
        <CloseIcon />
      </button>
      <img src={url} alt="Shared photo" onClick={(e) => e.stopPropagation()} />
    </div>
  );
}