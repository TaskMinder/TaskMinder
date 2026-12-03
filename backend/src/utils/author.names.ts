import { CACHE_KEY_PREFIXES, invalidateCache } from "../config/redis.js";

type NamedAccount = { username: string; JoinedClass: { classId: number } | null } | null;

// for Author and LastEditor relations of homework, events and uploads
export const AUTHOR_NAME = { select: { username: true, JoinedClass: { select: { classId: true } } } } as const;

// class only sees names of its current members: null after anonymous create or edit and for accounts
// that left, were kicked, banned or deleted (their ids stay stored for moderation)
export function visibleName(account: NamedAccount, classId: number): string | null {
  return account?.JoinedClass?.classId === classId ? account.username : null;
}

// replaces both relations by the names class may see
export function withAuthorNames<T extends { classId: number; Author: NamedAccount; LastEditor: NamedAccount }>(
  row: T
): Omit<T, "Author" | "LastEditor"> & { authorName: string | null; lastEditorName: string | null } {
  const { Author, LastEditor, ...item } = row;
  return {
    ...item,
    authorName: visibleName(Author, row.classId),
    lastEditorName: visibleName(LastEditor, row.classId)
  };
}

// names are part of cached lists: call after commit when member was renamed or is no longer in class
export async function invalidateAuthorNames(classId: number, accountIds: number[]): Promise<void> {
  await invalidateCache(CACHE_KEY_PREFIXES.UPLOADMETADATA, classId.toString());
  for (const prefix of [CACHE_KEY_PREFIXES.HOMEWORK, CACHE_KEY_PREFIXES.EVENT]) {
    await invalidateCache(prefix, classId.toString());
    for (const accountId of accountIds) {
      await invalidateCache(prefix, classId.toString(), accountId.toString());
    }
  }
}
