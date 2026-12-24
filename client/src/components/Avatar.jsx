import { colorFor } from "../utils.js";

export default function Avatar({ name = "?", online = false, size = 44 }) {
  return (
    <div
      className="avatar"
      style={{ width: size, height: size, background: colorFor(name), fontSize: size * 0.4 }}
    >
      {name[0]?.toUpperCase()}
      {online && <span className="presence" title="Online" />}
    </div>
  );
}