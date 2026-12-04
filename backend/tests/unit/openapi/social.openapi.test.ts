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
});
