import { Link } from "react-router-dom";
import type { SocialGroup } from "../lib/social";
import UserAvatar from "./UserAvatar";
import "./JoinedGroupsRail.css";

function memberCountLabel(count: number): string {
  return count === 1 ? "1 member" : `${count} members`;
}

export default function JoinedGroupsRail({
  groups,
}: {
  groups: SocialGroup[];
}) {
  // Always rendered so feed pages keep the same two-column width as the tab bar.
  if (groups.length === 0) {
    return (
      <aside className="joined-groups-rail" aria-label="Groups you joined">
        <h2>Groups you joined</h2>
        <p className="joined-groups-rail__empty">
          You have not joined any groups yet.
        </p>
        <Link className="joined-groups-rail__all-link" to="/community/groups">
          Find a group
        </Link>
      </aside>
    );
  }

  return (
    <aside className="joined-groups-rail" aria-label="Groups you joined">
      <h2>Groups you joined</h2>
      <ul className="joined-groups-rail__list">
        {groups.map((group) => (
          <li key={group.id} className="joined-groups-rail__item">
            <Link
              className="joined-groups-rail__link"
              to={`/community/groups/${group.id}`}
            >
              <UserAvatar name={group.name} size="sm" />
              <span className="joined-groups-rail__meta">
                <span className="joined-groups-rail__name">{group.name}</span>
                <span className="joined-groups-rail__count">
                  {memberCountLabel(group.member_count)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link className="joined-groups-rail__all-link" to="/community/my-groups">
        See all my groups
      </Link>
    </aside>
  );
}
