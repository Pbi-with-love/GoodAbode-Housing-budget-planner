export interface Collection {
  id: string;
  name: string;
  created_at: string;
  /** Number of housing options currently saved in this collection. */
  item_count: number;
}
