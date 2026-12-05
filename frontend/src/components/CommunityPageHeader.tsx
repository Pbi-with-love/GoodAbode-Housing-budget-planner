import type { ReactNode } from "react";
import "./CommunityPageHeader.css";

export default function CommunityPageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <header className="community-page-header">
      <h1>{title}</h1>
      <div className="community-page-header__action">{action}</div>
      {subtitle && <p>{subtitle}</p>}
    </header>
  );
}
