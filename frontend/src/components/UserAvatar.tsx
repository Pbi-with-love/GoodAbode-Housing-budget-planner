import { authorInitials } from "../lib/social";
import "./UserAvatar.css";

function avatarToneIndex(name: string): 0 | 1 | 2 | 3 {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return (hash % 4) as 0 | 1 | 2 | 3;
}

export default function UserAvatar({
  name,
  size = "md",
}: {
  name: string;
  size?: "sm" | "md";
}) {
  const tone = avatarToneIndex(name);
  return (
    <span
      className={`user-avatar user-avatar--${size} user-avatar--tone-${tone}`}
      aria-hidden="true"
    >
      {authorInitials(name)}
    </span>
  );
}
