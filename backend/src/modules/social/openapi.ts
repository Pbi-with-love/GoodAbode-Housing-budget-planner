import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { IMAGE_SIZES } from '../media/index.js';
import { MAX_IMAGES_PER_POST, REACTION_KEYS } from './post-media.js';

/** Registers the REST community contract; authentication is required on every route. */
export function registerSocialOpenApi(registry: OpenAPIRegistry) {
  const uuid = z.string().uuid();
  const timestamp = z.string().datetime({ offset: true });
  const role = z.enum(['owner', 'admin', 'member']);
  const group = registry.register('SocialGroup', z.object({
    id: uuid, created_by: uuid.nullable(), name: z.string(), description: z.string().nullable(),
    created_at: timestamp, updated_at: timestamp, member_count: z.number().int().nonnegative(), my_role: role.nullable(),
  }));
  const membership = registry.register('SocialMembership', z.object({
    group_id: uuid, user_id: uuid, role, joined_at: timestamp,
  }));
  const member = registry.register('SocialMember', z.object({ user_id: uuid, name: z.string(), role, joined_at: timestamp }));
  const author = z.object({ id: uuid, name: z.string() });
  const count = z.number().int().nonnegative();
  const image = registry.register('SocialPostImage', z.object({ id: uuid, urls: z.object(Object.fromEntries(Object.keys(IMAGE_SIZES).map(size => [size, z.string()]))), width: z.number().int(), height: z.number().int(), display_order: count }));
  const reaction = registry.register('SocialReactionKey', z.enum(REACTION_KEYS));
  const post = registry.register('SocialPost', z.object({ id: uuid, group_id: uuid.nullable(), author, title: z.string().nullable(), body: z.string(), comment_count: count, like_count: count, liked_by_me: z.boolean(), images: z.array(image).describe('Ordered by display_order.'), created_at: timestamp, updated_at: timestamp }));
  const comment = registry.register('SocialComment', z.object({ id: uuid, post_id: uuid, author, body: z.string(), reactions: z.record(z.string(), z.number().int().positive()).describe('Count per SocialReactionKey; only non-zero keys are listed.'), my_reaction: z.enum(REACTION_KEYS).nullable(), created_at: timestamp, updated_at: timestamp }));
  const page = (item: z.ZodTypeAny) => z.object({ items: z.array(item), page: z.number().int(), page_size: z.number().int(), total: z.number().int() });
  const cursorPage = (item: z.ZodTypeAny) => z.object({ items: z.array(item), next_cursor: z.string().nullable() });
  const pagination = { page: z.coerce.number().int().min(1).max(10000).default(1).optional(), page_size: z.coerce.number().int().min(1).max(100).default(20).optional() };
  const groupQuery = z.object({ ...pagination, q: z.string().optional().describe('Case-insensitive group name filter.') });
  const cursorQuery = (key: 'before' | 'after') => z.object({ [key]: z.string().optional().describe('Opaque cursor returned by the previous page.'), limit: z.coerce.number().int().min(1).max(100).default(20).optional() });
  const groupParams = z.object({ groupId: uuid });
  const memberParams = z.object({ groupId: uuid, userId: uuid });
  const postParams = z.object({ postId: uuid });
  const commentParams = z.object({ commentId: uuid });
  const createGroup = z.object({ name: z.string().min(1), description: z.string().nullable().optional() }).strict();
  const editGroup = z.object({ name: z.string().min(1).optional(), description: z.string().nullable().optional() }).strict().openapi({ minProperties: 1 });
  const createPost = z.object({ body: z.string().min(1), title: z.string().nullable().optional(), group_id: uuid.nullable().optional() }).strict();
  const editPost = z.object({ body: z.string().min(1).optional(), title: z.string().nullable().optional() }).strict().openapi({ minProperties: 1 });
  const commentBody = z.object({ body: z.string().min(1) }).strict();
  const body = (schema: z.ZodTypeAny) => ({ required: true, content: { 'application/json': { schema } } });
  const response = (description: string, schema: z.ZodTypeAny) => ({ description, content: { 'application/json': { schema } } });
  const errorSchema = z.object({ error: z.string(), code: z.string() });
  const error = (description: string) => response(description, errorSchema);
  const common = { 400: error('Invalid input, identifier, or pagination'), 401: error('Missing or invalid session') };
  const forbidden = { 403: error('Insufficient permissions') };
  const missing = { 404: error('Resource or membership not found') };
  const conflict = { 409: error('Membership or ownership conflict') };
  const security = [{ bearer_auth: [] }];
  const tags = ['Community'];

  registry.registerPath({ method: 'get', path: '/api/social/realtime/status', tags, security, description: 'Whether live events fan out across instances; degraded means local delivery only.', responses: { 401: common[401], 200: response('Fan-out status', z.object({ fanout: z.enum(['ready', 'degraded']) })) } });
  registry.registerPath({ method: 'get', path: '/api/groups', tags, security, description: 'Browse open groups ordered by creation time descending.', request: { query: groupQuery }, responses: { ...common, 200: response('Group page', page(group)) } });
  registry.registerPath({ method: 'get', path: '/api/me/groups', tags, security, description: 'List groups joined by the caller.', request: { query: groupQuery }, responses: { ...common, 200: response('Group page', page(group)) } });
  registry.registerPath({ method: 'post', path: '/api/groups', tags, security, description: 'Create a group; the caller becomes its owner.', request: { body: body(createGroup) }, responses: { ...common, 201: response('Created group', group) } });
  const etag = { headers: z.object({ ETag: z.string().describe('Validator for this viewer’s representation of the group.') }) };
  registry.registerPath({ method: 'get', path: '/api/groups/{groupId}', tags, security, request: { params: groupParams, headers: z.object({ 'If-None-Match': z.string().optional().describe('ETag from an earlier response.') }) }, responses: { ...common, ...missing, 200: { ...response('Group details', group), ...etag }, 304: { description: 'The group is unchanged for this viewer', ...etag } } });
  registry.registerPath({ method: 'patch', path: '/api/groups/{groupId}', tags, security, description: 'Only a group owner or admin may edit.', request: { params: groupParams, body: body(editGroup) }, responses: { ...common, ...forbidden, ...missing, 200: response('Updated group', group) } });
  registry.registerPath({ method: 'delete', path: '/api/groups/{groupId}', tags, security, description: 'Only the owner may delete; memberships, posts and comments are also deleted.', request: { params: groupParams }, responses: { ...common, ...forbidden, ...missing, 204: { description: 'Group deleted' } } });
  registry.registerPath({ method: 'get', path: '/api/groups/{groupId}/members', tags, security, description: 'List members in join order.', request: { params: groupParams, query: z.object(pagination) }, responses: { ...common, ...missing, 200: response('Member page', page(member)) } });
  registry.registerPath({ method: 'put', path: '/api/groups/{groupId}/members/me', tags, security, description: 'Join as a member; an existing membership and its role are preserved.', request: { params: groupParams }, responses: { ...common, ...missing, 200: response('Existing membership', membership), 201: response('New membership', membership) } });
  registry.registerPath({ method: 'delete', path: '/api/groups/{groupId}/members/me', tags, security, description: 'Leave the group; owners must transfer ownership first.', request: { params: groupParams }, responses: { ...common, ...missing, ...conflict, 204: { description: 'Membership removed' } } });
  registry.registerPath({ method: 'patch', path: '/api/groups/{groupId}/members/{userId}', tags, security, description: 'The owner may set another member’s role.', request: { params: memberParams, body: body(z.object({ role: z.enum(['admin', 'member']) }).strict()) }, responses: { ...common, ...forbidden, ...missing, ...conflict, 200: response('Updated membership', membership) } });
  registry.registerPath({ method: 'delete', path: '/api/groups/{groupId}/members/{userId}', tags, security, description: 'Owners may remove members or admins; admins may remove members. Use the leave route for yourself.', request: { params: memberParams }, responses: { ...common, ...forbidden, ...missing, 204: { description: 'Membership removed' } } });
  registry.registerPath({ method: 'put', path: '/api/groups/{groupId}/owner', tags, security, description: 'Transfer to an existing member; the former owner becomes an admin. Repeating an already completed transfer returns the group.', request: { params: groupParams, body: body(z.object({ user_id: uuid }).strict()) }, responses: { ...common, ...forbidden, ...missing, 200: response('Group after transfer', group) } });

  registry.registerPath({ method: 'get', path: '/api/posts', tags, security, description: 'General feed, newest first; contains posts without a group.', request: { query: cursorQuery('before') }, responses: { ...common, 200: response('Post page', cursorPage(post)) } });
  registry.registerPath({ method: 'get', path: '/api/groups/{groupId}/posts', tags, security, description: 'Group feed, newest first.', request: { params: groupParams, query: cursorQuery('before') }, responses: { ...common, ...missing, 200: response('Post page', cursorPage(post)) } });
  registry.registerPath({ method: 'get', path: '/api/me/posts', tags, security, description: 'Caller-authored posts across all feeds, newest first.', request: { query: cursorQuery('before') }, responses: { ...common, 200: response('Post page', cursorPage(post)) } });
  registry.registerPath({ method: 'post', path: '/api/posts', tags, security, description: 'Publish to the general feed or a group where the caller is a member.', request: { body: body(createPost) }, responses: { ...common, ...forbidden, ...missing, 201: response('Created post', post) } });
  registry.registerPath({ method: 'get', path: '/api/posts/{postId}', tags, security, request: { params: postParams }, responses: { ...common, ...missing, 200: response('Post', post) } });
  registry.registerPath({ method: 'patch', path: '/api/posts/{postId}', tags, security, description: 'Only the author may edit; editing group content requires current membership.', request: { params: postParams, body: body(editPost) }, responses: { ...common, ...forbidden, ...missing, 200: response('Updated post', post) } });
  registry.registerPath({ method: 'delete', path: '/api/posts/{postId}', tags, security, description: 'Authors, platform admins and group moderators may delete posts.', request: { params: postParams }, responses: { ...common, ...forbidden, ...missing, 204: { description: 'Post and comments deleted' } } });
  registry.registerPath({ method: 'get', path: '/api/posts/{postId}/comments', tags, security, description: 'Comments in ascending reading order.', request: { params: postParams, query: cursorQuery('after') }, responses: { ...common, ...missing, 200: response('Comment page', cursorPage(comment)) } });
  registry.registerPath({ method: 'post', path: '/api/posts/{postId}/comments', tags, security, description: 'Commenting on group content requires membership.', request: { params: postParams, body: body(commentBody) }, responses: { ...common, ...forbidden, ...missing, 201: response('Created comment', comment) } });
  registry.registerPath({ method: 'patch', path: '/api/comments/{commentId}', tags, security, description: 'Only the author may edit; editing group content requires current membership.', request: { params: commentParams, body: body(commentBody) }, responses: { ...common, ...forbidden, ...missing, 200: response('Updated comment', comment) } });
  registry.registerPath({ method: 'delete', path: '/api/comments/{commentId}', tags, security, description: 'Authors, platform admins and group moderators may delete comments.', request: { params: commentParams }, responses: { ...common, ...forbidden, ...missing, 204: { description: 'Comment deleted' } } });

  const likePath = '/api/posts/{postId}/like';
  const reactionPath = '/api/comments/{commentId}/reaction';
  const imageParams = z.object({ postId: uuid, imageId: uuid });
  const imageForbidden = { 403: error('Only the author, who must still be a member for a group post') };
  registry.registerPath({ method: 'put', path: likePath, tags, security, description: 'Like a post; repeating it changes nothing. Liking group content requires membership.', request: { params: postParams }, responses: { ...common, ...forbidden, ...missing, 200: response('The post', post) } });
  registry.registerPath({ method: 'delete', path: likePath, tags, security, description: 'Remove your like, also after leaving the group; succeeds when there was none.', request: { params: postParams }, responses: { ...common, ...missing, 204: { description: 'Not liked' } } });
  registry.registerPath({ method: 'put', path: reactionPath, tags, security, description: 'Set or replace your one reaction on a comment. Group content requires membership.', request: { params: commentParams, body: body(z.object({ reaction }).strict()) }, responses: { ...common, ...forbidden, ...missing, 200: response('The comment', comment) } });
  registry.registerPath({ method: 'delete', path: reactionPath, tags, security, description: 'Remove your reaction, also after leaving the group; succeeds when there was none.', request: { params: commentParams }, responses: { ...common, ...missing, 204: { description: 'No reaction' } } });
  registry.registerPath({ method: 'post', path: '/api/posts/{postId}/images', tags, security, description: `Upload one JPEG, PNG, WebP or HEIC image of at most 10 MB; a post holds ${MAX_IMAGES_PER_POST}.`, request: { params: postParams, body: { required: true, content: { 'multipart/form-data': { schema: z.object({ file: z.any().openapi({ type: 'string', format: 'binary' }) }) } } } }, responses: { ...common, 400: error('image_file_required, invalid_multipart or invalid post ID'), ...imageForbidden, ...missing, 409: error('image_limit'), 413: error('image_too_large'), 415: error('unsupported_image_type'), 201: response('The new image', image) } });
  registry.registerPath({ method: 'delete', path: '/api/posts/{postId}/images/{imageId}', tags, security, request: { params: imageParams }, responses: { ...common, ...imageForbidden, 404: error('Post not found, or image_not_found'), 204: { description: 'Image and its files deleted' } } });
  registry.registerPath({ method: 'put', path: '/api/posts/{postId}/images/order', tags, security, description: 'List every image of the post exactly once, first in the gallery first.', request: { params: postParams, body: body(z.object({ image_ids: z.array(uuid).max(MAX_IMAGES_PER_POST) }).strict()) }, responses: { ...common, 400: error('invalid_image_order or invalid post ID'), ...imageForbidden, ...missing, 200: response('Images in order', z.array(image)) } });
}
