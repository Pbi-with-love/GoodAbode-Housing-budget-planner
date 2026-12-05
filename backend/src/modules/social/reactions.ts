import type { Db } from './posts.routes.js';

export const REACTION_KEYS = ['like', 'love', 'haha', 'wow', 'sad'] as const;
export type ReactionKey = (typeof REACTION_KEYS)[number];

const TARGETS = {
  post: { table: 'post_reactions', column: 'post_id', parent: 'p.id' },
  comment: { table: 'comment_reactions', column: 'comment_id', parent: 'c.id' },
} as const;
export type ReactionTarget = keyof typeof TARGETS;

/** The `reactions` and `my_reaction` columns for a query that aliases posts as p, or post_comments as c. */
export function reactionFields(db: Db, target: ReactionTarget, viewer: string) {
  const { table, column, parent } = TARGETS[target];
  return db`COALESCE((SELECT json_object_agg(s.reaction, s.n) FROM (SELECT reaction, count(*)::int n FROM ${db(table)}
      WHERE ${db(column)} = ${db(parent)} GROUP BY reaction) s), '{}') reactions,
    (SELECT reaction FROM ${db(table)} WHERE ${db(column)} = ${db(parent)} AND user_id = ${viewer}) my_reaction`;
}
/** One reaction per user: sets or replaces it. False when nothing changed. */
export async function setReaction(db: Db, target: ReactionTarget, id: string, user: string, reaction: ReactionKey) {
  const { table, column } = TARGETS[target];
  const written = await db`INSERT INTO ${db(table)} (${db(column)}, user_id, reaction) VALUES (${id}, ${user}, ${reaction})
    ON CONFLICT (${db(column)}, user_id) DO UPDATE SET reaction = EXCLUDED.reaction
    WHERE ${db(`${table}.reaction`)} IS DISTINCT FROM EXCLUDED.reaction RETURNING 1`;
  return written.length > 0;
}
/** False when there was no reaction to remove. */
export async function removeReaction(db: Db, target: ReactionTarget, id: string, user: string) {
  const { table, column } = TARGETS[target];
  const removed = await db`DELETE FROM ${db(table)} WHERE ${db(column)} = ${id} AND user_id = ${user} RETURNING 1`;
  return removed.length > 0;
}
