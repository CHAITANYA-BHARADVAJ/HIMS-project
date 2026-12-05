import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { PaginationMeta } from '@/types/hims';
import { Button } from './Button';

export function Pagination({
  pagination,
  onPageChange,
}: {
  pagination?: PaginationMeta;
  onPageChange: (page: number) => void;
}) {
  if (!pagination || pagination.total_pages <= 1) return null;
  const { page, total_pages, total, limit } = pagination;
  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
      <span className="tabular-nums">
        Showing <strong className="font-medium text-[var(--text-primary)]">{start}–{end}</strong> of{' '}
        <strong className="font-medium text-[var(--text-primary)]">{total}</strong> records
      </span>
      <div className="flex items-center gap-1.5">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <CaretLeft className="h-3.5 w-3.5" weight="bold" />
          Prev
        </Button>
        <span className="px-2 tabular-nums">
          Page {page} / {total_pages}
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= total_pages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <CaretRight className="h-3.5 w-3.5" weight="bold" />
        </Button>
      </div>
    </div>
  );
}
