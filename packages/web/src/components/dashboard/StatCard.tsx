import * as React from "react";
import { Link } from "react-router-dom";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  ArrowUpDown,
  TrendingUp,
  TrendingDown,
} from "lucide-react";

interface StatCardProps {
  title: string;
  value: string | number;
  delta?: string;
  deltaLabel?: string;
  Icon: React.ElementType;
  trend?: "up" | "down" | "neutral";
  color?: "blue" | "green" | "red" | "amber";
  to?: string;
}

export function StatCard({
  title,
  value,
  delta,
  deltaLabel,
  Icon,
  trend = "neutral",
  color = "blue",
  to,
}: StatCardProps) {
  const colorClasses: Record<string, string> = {
    blue: "bg-info-soft text-info border-info/30",
    green: "bg-success-soft text-success border-success/30",
    red: "bg-danger-soft text-danger border-danger/30",
    amber: "bg-warning-soft text-warning border-warning/30",
  };

  const trendClasses: Record<string, string> = {
    up: "text-success",
    down: "text-danger",
    neutral: "text-muted",
  };

  const trendIcon: Record<string, React.ElementType> = {
    up: TrendingUp,
    down: TrendingDown,
    neutral: ArrowUpDown,
  };
  const TrendIcon = trendIcon[trend];

  const card = (
    <Card
      className={`p-5 ${
        to
          ? "transition-all hover:border-primary/30 hover:shadow-md cursor-pointer"
          : ""
      }`}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-sm font-medium text-muted">{title}</CardTitle>
            <div className="text-2xl font-bold text-ink">{value}</div>
          </div>
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${colorClasses[color]}`}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
        {delta && (
          <div className="flex items-center gap-1">
            <TrendIcon className={`h-4 w-4 ${trendClasses[trend]}`} />
            <span className={`text-sm font-medium ${trendClasses[trend]}`}>{delta}</span>
            {deltaLabel && <span className="text-xs text-muted ml-1">{deltaLabel}</span>}
          </div>
        )}
      </div>
    </Card>
  );

  return to ? (
    <Link to={to} className="block focus:outline-none">
      {card}
    </Link>
  ) : (
    card
  );
}

interface QuickStatProps {
  label: string;
  value: number;
  status: "active" | "pending" | "completed" | "blocked";
}

export function QuickStat({ label, value, status }: QuickStatProps) {
  const statusConfig: Record<string, { badge: string; color: string }> = {
    active: { badge: "bg-success-soft text-success", color: "text-success" },
    pending: { badge: "bg-warning-soft text-warning", color: "text-warning" },
    completed: { badge: "bg-info-soft text-info", color: "text-info" },
    blocked: { badge: "bg-danger-soft text-danger", color: "text-danger" },
  };
  const config = statusConfig[status];

  return (
    <div className="flex items-center justify-between p-3 rounded-lg border border-line bg-subtle">
      <div className="flex items-center gap-2">
        <div className={`h-2 w-2 rounded-full ${config.color}`} />
        <span className="text-sm text-ink-soft">{label}</span>
      </div>
      <div className="text-right">
        <div className="font-semibold text-ink">{value}</div>
        <Badge variant="outline" className={config.badge}>
          {status.charAt(0).toUpperCase() + status.slice(1)}
        </Badge>
      </div>
    </div>
  );
}
