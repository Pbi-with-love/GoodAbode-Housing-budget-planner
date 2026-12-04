import { openApiDocument } from '../../../src/openapi.js';

const operations = [
  ['/api/groups', 'get'], ['/api/me/groups', 'get'], ['/api/groups', 'post'],
  ['/api/groups/{groupId}', 'get'], ['/api/groups/{groupId}', 'patch'], ['/api/groups/{groupId}', 'delete'],
  ['/api/groups/{groupId}/members', 'get'], ['/api/groups/{groupId}/members/me', 'put'], ['/api/groups/{groupId}/members/me', 'delete'],
  ['/api/groups/{groupId}/members/{userId}', 'patch'], ['/api/groups/{groupId}/members/{userId}', 'delete'], ['/api/groups/{groupId}/owner', 'put'],
  ['/api/posts', 'get'], ['/api/groups/{groupId}/posts', 'get'], ['/api/me/posts', 'get'], ['/api/posts', 'post'],
  ['/api/posts/{postId}', 'get'], ['/api/posts/{postId}', 'patch'], ['/api/posts/{postId}', 'delete'],
  ['/api/posts/{postId}/comments', 'get'], ['/api/posts/{postId}/comments', 'post'], ['/api/comments/{commentId}', 'patch'], ['/api/comments/{commentId}', 'delete'],
] as const;

describe('community OpenAPI contract', () => {
  it.each(operations)('documents authenticated %s %s', (path, method) => {
    const operation = (openApiDocument.paths as Record<string, Record<string, any>>)[path]?.[method];
    expect(operation).toBeDefined();
    expect(operation.security).toContainEqual({ bearer_auth: [] });
    expect(operation.responses['401']).toBeDefined();
  });
  it('documents the authenticated realtime status route', () => {
    const op = (openApiDocument.paths as Record<string, Record<string, any>>)['/api/social/realtime/status']?.get;
    expect(op?.security).toContainEqual({ bearer_auth: [] });
    expect(op.responses['200'].content['application/json'].schema.properties.fanout.enum).toEqual(['ready', 'degraded']);
    expect(op.responses['401']).toBeDefined();
  });
  it('documents all success responses and JSON errors', () => {
    const success = ['200', '200', '201', '200', '200', '204', '200', '201', '204', '200', '204', '200', '200', '200', '200', '201', '200', '200', '204', '200', '201', '200', '204'];
    operations.forEach(([path, method], index) => {
      const op = (openApiDocument.paths as Record<string, Record<string, any>>)[path]![method];
      expect(op.responses[success[index]!], `${method} ${path}`).toBeDefined();
      expect(op.responses['400'].content['application/json'].schema).toBeDefined();
      expect(op.responses['401'].content['application/json'].schema).toBeDefined();
      if (success[index] !== '204') expect(op.responses[success[index]!].content['application/json'].schema).toBeDefined();
    });
    const join = (openApiDocument.paths['/api/groups/{groupId}/members/me'] as any).put;
    expect(join.responses['200'].content['application/json'].schema).toBeDefined();
    expect((openApiDocument.paths['/api/groups/{groupId}/members/me'] as any).delete.responses['409']).toBeDefined();
  });
  it('documents the conditional group read and a nullable creator', () => {
    const op = (openApiDocument.paths as Record<string, Record<string, any>>)['/api/groups/{groupId}']!.get;
    expect(op.parameters).toContainEqual(expect.objectContaining({ name: 'If-None-Match', in: 'header', required: false }));
    expect(op.responses['200'].headers.ETag).toBeDefined();
    expect(op.responses['304'].headers.ETag).toBeDefined();
    expect(op.responses['304'].content).toBeUndefined();
    expect((openApiDocument.components!.schemas as Record<string, any>).SocialGroup.properties.created_by).toMatchObject({ nullable: true });
  });
  it('describes strict write bodies and path parameters', () => {
    const paths = openApiDocument.paths as Record<string, Record<string, any>>;
    const writes = [ ['/api/groups', 'post'], ['/api/groups/{groupId}', 'patch'], ['/api/groups/{groupId}/members/{userId}', 'patch'], ['/api/groups/{groupId}/owner', 'put'], ['/api/posts', 'post'], ['/api/posts/{postId}', 'patch'], ['/api/posts/{postId}/comments', 'post'], ['/api/comments/{commentId}', 'patch'] ];
    for (const [path, method] of writes) {
      const op = paths[path!]![method!];
      expect(op.requestBody.required).toBe(true);
      expect(op.requestBody.content['application/json'].schema.additionalProperties).toBe(false);
    }
    for (const [path, method] of operations) {
      const op = paths[path]![method];
      for (const [, param] of path.matchAll(/\{([^}]+)\}/g)) expect(op.parameters).toContainEqual(expect.objectContaining({ name: param, in: 'path', required: true, schema: expect.objectContaining({ format: 'uuid' }) }));
    }
  });
  it('describes paging and resource fields', () => {
    const paths = openApiDocument.paths as Record<string, Record<string, any>>;
    expect(paths['/api/posts']!.get.parameters.map((p: any) => p.name)).toEqual(expect.arrayContaining(['before', 'limit']));
    expect(paths['/api/posts/{postId}/comments']!.get.parameters.map((p: any) => p.name)).toEqual(expect.arrayContaining(['after', 'limit']));
    expect(paths['/api/groups']!.get.parameters.map((p: any) => p.name)).toEqual(expect.arrayContaining(['page', 'page_size', 'q']));
    const schemas = openApiDocument.components!.schemas as Record<string, any>;
    expect(schemas.SocialGroup.required).toEqual(expect.arrayContaining(['id', 'created_by', 'name', 'description', 'created_at', 'updated_at', 'member_count', 'my_role']));
    expect(schemas.SocialPost.required).toEqual(expect.arrayContaining(['id', 'group_id', 'author', 'title', 'body', 'comment_count', 'created_at', 'updated_at']));
    expect(schemas.SocialComment.required).toEqual(expect.arrayContaining(['id', 'post_id', 'author', 'body', 'created_at', 'updated_at']));
  });
  it('documents reactions and post images', () => {
    const paths = openApiDocument.paths as Record<string, Record<string, any>>;
    const added: [string, string, string[]][] = [
      ['/api/posts/{postId}/reaction', 'put', ['200', '400', '401', '403', '404']],
      ['/api/posts/{postId}/reaction', 'delete', ['204', '400', '401', '404']],
      ['/api/comments/{commentId}/reaction', 'put', ['200', '400', '401', '403', '404']],
      ['/api/comments/{commentId}/reaction', 'delete', ['204', '400', '401', '404']],
      ['/api/posts/{postId}/images', 'post', ['201', '400', '401', '403', '404', '409', '413', '415']],
      ['/api/posts/{postId}/images/{imageId}', 'delete', ['204', '400', '401', '403', '404']],
      ['/api/posts/{postId}/images/order', 'put', ['200', '400', '401', '403', '404']],
    ];
    for (const [path, method, statuses] of added) {
      const op = paths[path]?.[method];
      expect(op, `${method} ${path}`).toBeDefined();
      expect(op.security).toContainEqual({ bearer_auth: [] });
      expect(Object.keys(op.responses).sort()).toEqual(statuses);
      for (const [, param] of path.matchAll(/\{([^}]+)\}/g)) expect(op.parameters).toContainEqual(expect.objectContaining({ name: param, in: 'path', required: true }));
    }
    expect(paths['/api/posts/{postId}/images']!.post.requestBody.content['multipart/form-data'].schema.properties.file.format).toBe('binary');
    expect(paths['/api/comments/{commentId}/reaction']!.put.requestBody.content['application/json'].schema.additionalProperties).toBe(false);
    expect(paths['/api/posts/{postId}/like']).toBeUndefined();
    const postBody = paths['/api/posts/{postId}/reaction']!.put.requestBody.content['application/json'].schema;
    expect(postBody.additionalProperties).toBe(false);
    expect(postBody.properties.reaction.$ref).toBe('#/components/schemas/SocialReactionKey');
    const order = paths['/api/posts/{postId}/images/order']!.put.requestBody.content['application/json'].schema;
    expect(order.properties.image_ids.maxItems).toBe(4);
    const schemas = openApiDocument.components!.schemas as Record<string, any>;
    expect(schemas.SocialPost.required).toEqual(expect.arrayContaining(['reactions', 'my_reaction', 'images']));
    expect(schemas.SocialPost.properties).not.toHaveProperty('like_count');
    expect(schemas.SocialPost.properties).not.toHaveProperty('liked_by_me');
    for (const key of ['reactions', 'my_reaction']) expect(schemas.SocialPost.properties[key]).toEqual(schemas.SocialComment.properties[key]);
    expect(schemas.SocialComment.required).toEqual(expect.arrayContaining(['reactions', 'my_reaction']));
    expect(schemas.SocialReactionKey.enum).toEqual(['like', 'love', 'haha', 'wow', 'sad']);
    expect(schemas.SocialPostImage.required).toEqual(expect.arrayContaining(['id', 'urls', 'width', 'height', 'display_order']));
  });
  it('adds preview_comments to list posts only', () => {
    const paths = openApiDocument.paths as Record<string, Record<string, any>>;
    const schemas = openApiDocument.components!.schemas as Record<string, any>;
    const ok = (path: string) => paths[path]!.get.responses['200'].content['application/json'].schema;
    for (const path of ['/api/posts', '/api/groups/{groupId}/posts', '/api/me/posts']) expect(ok(path).properties.items.items.$ref).toBe('#/components/schemas/SocialListPost');
    expect(ok('/api/posts/{postId}').$ref).toBe('#/components/schemas/SocialPost');
    expect(schemas.SocialPost.properties).not.toHaveProperty('preview_comments');
    const list = JSON.stringify(schemas.SocialListPost);
    expect(list).toContain('"preview_comments"');
    expect(list).toContain('"maxItems":2');
    expect(list).toContain('#/components/schemas/SocialComment');
  });
  it('describes listing-only, legacy and direct messaging forms and errors', () => {
    const op = (openApiDocument.paths['/api/messages/conversations'] as any).post;
    const variants = op.requestBody.content['application/json'].schema.anyOf;
    expect(variants.map((v: any) => v.required.sort().join(','))).toEqual(expect.arrayContaining(['listing_id', 'listing_id,recipient_id', 'listing_id,recipient_email', 'recipient_id', 'recipient_email']));
    expect(variants.every((v: any) => v.additionalProperties === false)).toBe(true);
    expect(op.responses['400'].description).toContain('recipient_mismatch');
    expect(op.responses['404']).toBeDefined();
    expect(op.responses['409'].description).toContain('listing_owner_missing');
    expect(op.security).toContainEqual({ bearer_auth: [] });
  });
});
