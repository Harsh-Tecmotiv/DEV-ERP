import * as React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface TableProps extends React.HTMLAttributes<HTMLTableElement> {}

const Table = React.forwardRef<HTMLTableElement, TableProps>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("w-full text-sm", className)} {...props}>
      <table className="w-full caption-bottom text-sm">
        <thead>{React.Children.toArray(props.children).filter((c: any) => c && c.type && c.displayName === "TableHeader")}</thead>
        <tbody>{React.Children.toArray(props.children).filter((c: any) => c && c.type && c.displayName === "TableBody")}</tbody>
      </table>
    </div>
  ),
);
Table.displayName = "Table";

export interface TableHeaderProps extends React.HTMLAttributes<HTMLTableSectionElement> {}
const TableHeader = React.forwardRef<HTMLTableSectionElement, TableHeaderProps>(
  ({ className, ...props }, ref) => (
    <thead ref={ref} className={cn("[&_th]:border-b [&_th]:bg-slate-50 [&_th]:text-left [&_th]:text-slate-400 [&_th]:text-xs [&_th]:font-medium [&_th]:uppercase [&_th]:px-4 [&_th]:py-3", className)} {...props} />
  ),
);
TableHeader.displayName = "TableHeader";

export interface TableBodyProps extends React.HTMLAttributes<HTMLTableSectionElement> {}
const TableBody = React.forwardRef<HTMLTableSectionElement, TableBodyProps>(
  ({ className, ...props }, ref) => (
    <tbody ref={ref} className={cn("[&_tr]:border-b", className)} {...props} />
  ),
);
TableBody.displayName = "TableBody";

export interface TableRowProps extends React.HTMLAttributes<HTMLTableRowElement> {}
const TableRow = React.forwardRef<HTMLTableRowElement, TableRowProps>(
  ({ className, ...props }, ref) => (
    <tr ref={ref} className={cn("border-b border-slate-200 hover:bg-slate-50 transition-colors", className)} {...props} />
  ),
);
TableRow.displayName = "TableRow";

export interface TableCellProps extends React.HTMLAttributes<HTMLTableCellElement> {
  colSpan?: number;
}
const TableCell = React.forwardRef<HTMLTableCellElement, TableCellProps>(
  ({ className, colSpan, ...props }, ref) => (
    <td ref={ref} colSpan={colSpan} className={cn("p-4 align-middle", className)} {...props} />
  ),
);
TableCell.displayName = "TableCell";

export interface TableHeadProps extends React.HTMLAttributes<HTMLTableCellElement> {}
const TableHead = React.forwardRef<HTMLTableCellElement, TableHeadProps>(
  ({ className, ...props }, ref) => (
    <th ref={ref} className={cn("p-4 font-medium text-slate-900", className)} {...props} />
  ),
);
TableHead.displayName = "TableHead";

export { Table, TableHeader, TableBody, TableRow, TableCell, TableHead };
