"use client";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "./cn";
import { Icon } from "./Icon";

export interface Column<T> {
  key: string;
  header: ReactNode;
  /** Plain-text header for aria-sort announcements when header is a node. */
  headerText?: string;
  cell: (row: T) => ReactNode;
  sortValue?: (row: T) => number | string | null;
  align?: "left" | "right" | "center";
  className?: string;
  /** Hide below a breakpoint to keep mobile tables readable. */
  hideBelow?: "sm" | "md" | "lg" | "xl";
  width?: string;
}

const HIDE: Record<NonNullable<Column<unknown>["hideBelow"]>, string> = {
  sm: "hidden sm:table-cell",
  md: "hidden md:table-cell",
  lg: "hidden lg:table-cell",
  xl: "hidden xl:table-cell",
};

/** Sortable data table with a sticky header. Keyboard: header buttons toggle sort. */
export function Table<T>({
  columns,
  rows,
  rowKey,
  caption,
  initialSort,
  maxHeight,
  onRowClick,
  rowLabel,
  dense = false,
  empty,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  caption: string;
  initialSort?: { key: string; dir: "asc" | "desc" };
  maxHeight?: number | string;
  onRowClick?: (row: T) => void;
  rowLabel?: (row: T) => string;
  dense?: boolean;
  empty?: ReactNode;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = col.sortValue!(a);
      const vb = col.sortValue!(b);
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      return va < vb ? -dir : va > vb ? dir : 0;
    });
  }, [rows, sort, columns]);

  const toggle = (key: string) =>
    setSort((s) => (s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }));

  return (
    <div className="relative w-full overflow-auto" style={{ maxHeight }} tabIndex={maxHeight ? 0 : undefined} role={maxHeight ? "region" : undefined} aria-label={maxHeight ? caption : undefined}>
      <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              const ariaSort = active ? (sort!.dir === "asc" ? "ascending" : "descending") : c.sortValue ? "none" : undefined;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={ariaSort}
                  style={{ width: c.width }}
                  className={cn(
                    "sticky top-0 z-10 whitespace-nowrap border-b border-line bg-surface-2 px-3 py-2 font-mono text-[11px] font-medium uppercase tracking-wider text-fg-muted",
                    c.align === "right" && "text-right",
                    c.align === "center" && "text-center",
                    c.hideBelow && HIDE[c.hideBelow],
                  )}
                >
                  {c.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggle(c.key)}
                      className={cn("inline-flex items-center gap-1 uppercase hover:text-fg", active && "text-fg")}
                    >
                      {c.header}
                      <Icon
                        name={active && sort!.dir === "asc" ? "arrowUp" : "arrowDown"}
                        size={12}
                        className={active ? "opacity-100" : "opacity-30"}
                      />
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-8 text-center text-fg-muted">
                {empty ?? "Nothing to show"}
              </td>
            </tr>
          ) : (
            sorted.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onRowClick(row);
                        }
                      }
                    : undefined
                }
                tabIndex={onRowClick ? 0 : undefined}
                aria-label={onRowClick && rowLabel ? rowLabel(row) : undefined}
                className={cn(
                  "group transition-colors duration-fast",
                  onRowClick && "cursor-pointer hover:bg-surface-2 focus-visible:bg-surface-2",
                )}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      "border-b border-line/70 px-3 align-middle",
                      dense ? "py-1.5" : "py-2.5",
                      c.align === "right" && "text-right",
                      c.align === "center" && "text-center",
                      c.hideBelow && HIDE[c.hideBelow],
                      c.className,
                    )}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
