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
    blue: "bg-blue-50 text-blue-600 border-blue-200",
    green: "bg-green-50 text-green-600 border-green-200",
    red: "bg-red-50 text-red-600 border-red-200",
    amber: "bg-amber-50 text-amber-600 border-amber-200",
  };

  const trendClasses: Record<string, string> = {
    up: "text-green-600",
    down: "text-red-600",
    neutral: "text-slate-500",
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
          ? "transition-all hover:border-primary-300 hover:shadow-md cursor-pointer"
          : ""
      }`}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-sm font-medium text-slate-500">{title}</CardTitle>
            <div className="text-2xl font-bold text-slate-900">{value}</div>
          </div>
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${colorClasses[color]}`}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
        {delta && (
          <div className="flex items-center gap-1">
            <TrendIcon className={`h-4 w-4 ${trendClasses[trend]}`} />
            <span className={`text-sm font-medium ${trendClasses[trend]}`}>{delta}</span>
            {deltaLabel && <span className="text-xs text-slate-400 ml-1">{deltaLabel}</span>}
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
    active: { badge: "bg-green-100 text-green-700", color: "text-green-600" },
    pending: { badge: "bg-amber-100 text-amber-700", color: "text-amber-600" },
    completed: { badge: "bg-blue-100 text-blue-700", color: "text-blue-600" },
    blocked: { badge: "bg-red-100 text-red-700", color: "text-red-600" },
  };
  const config = statusConfig[status];

  return (
    <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50">
      <div className="flex items-center gap-2">
        <div className={`h-2 w-2 rounded-full ${config.color}`} />
        <span className="text-sm text-slate-600">{label}</span>
      </div>
      <div className="text-right">
        <div className="font-semibold text-slate-900">{value}</div>
        <Badge variant="outline" className={config.badge}>
          {status.charAt(0).toUpperCase() + status.slice(1)}
        </Badge>
      </div>
    </div>
  );
}
