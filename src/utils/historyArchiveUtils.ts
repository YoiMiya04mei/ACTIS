export interface ArchiveDocFingerprintInput {
  id?: string;
  updatedAt?: string;
  createdAt?: string;
  editHistory?: unknown[];
}

/**
 * Generates a lightweight O(N) structural signature for an array of archive documents
 * so silent background sync checks skip React state updates when nothing changed.
 */
export function buildDocsSignature(docs: readonly ArchiveDocFingerprintInput[]): string {
  if (!Array.isArray(docs) || docs.length === 0) return '0';
  return `${docs.length}:${docs
    .map(
      (d) =>
        `${d?.id || ''}|${d?.updatedAt || d?.createdAt || ''}|${
          Array.isArray(d?.editHistory) ? d.editHistory.length : 0
        }`
    )
    .join(';')}`;
}

export function getArchiveDocKey(type: string, id: string): string {
  return `${type}::${id}`;
}

export function paginateArchiveItems<T>(
  items: readonly T[],
  currentPage: number,
  pageSize: number
): {
  pageItems: T[];
  totalPages: number;
  safeCurrentPage: number;
} {
  const normalizedSize = Math.max(1, Math.floor(pageSize) || 10);
  const totalPages = Math.ceil(items.length / normalizedSize) || 1;
  const safeCurrentPage = Math.min(Math.max(1, Math.floor(currentPage) || 1), totalPages);
  const start = (safeCurrentPage - 1) * normalizedSize;
  return {
    pageItems: items.slice(start, start + normalizedSize),
    totalPages,
    safeCurrentPage,
  };
}
