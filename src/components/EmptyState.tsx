import type { ReactNode } from "react";
import { Boxes } from "lucide-react";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  desc?: string;
  action?: ReactNode;
}

export default function EmptyState({ icon, title, desc, action }: EmptyStateProps) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden="true">
        {icon ?? <Boxes size={20} />}
      </div>
      <h3 className="empty-title">{title}</h3>
      {desc ? <p className="empty-desc">{desc}</p> : null}
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}
