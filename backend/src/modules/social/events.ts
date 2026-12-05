export type SocialPublish = (rooms: string[], event: {
  resource: 'group' | 'membership' | 'post' | 'comment' | 'conversation' | 'message';
  action: 'created' | 'updated' | 'deleted';
  id: string;
  group_id?: string | null;
  post_id?: string;
  conversation_id?: string;
}) => void;
