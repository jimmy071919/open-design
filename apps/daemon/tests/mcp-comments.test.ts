import { afterEach, describe, expect, it, vi } from 'vitest';

import { handleMcpToolCall } from '../src/mcp.js';
import { _resetMcpWorkspaceContextCacheForTests } from '../src/mcp-workspace-context.js';

const originalFetch = globalThis.fetch;

function withDirectory(
  fn: (url: string, init?: RequestInit) => Promise<Response>,
): (url: string, init?: RequestInit) => Promise<Response> {
  return async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/api/workspace/directory')) {
      return new Response(JSON.stringify({ items: [], activeWorkspaceId: null }), { status: 200 });
    }
    return fn(url, init);
  };
}

function firstText(result: { content: Array<{ text: string }> }): string {
  const item = result.content[0];
  if (!item) throw new Error('expected MCP text content');
  return item.text;
}

let portCounter = 18600;
function nextBaseUrl(): string {
  portCounter += 1;
  return `http://127.0.0.1:${portCounter}`;
}

const annotation = {
  id: 'cmt_1',
  projectId: 'project-1',
  conversationId: 'conv-1',
  filePath: 'index.html',
  status: 'open',
  note: 'Make the button gold',
  selector: '[data-od-id="cta"]',
  elementId: 'cta',
  label: 'div.cta',
  text: 'Enter',
  htmlHint: '<div class="cta" data-od-id="cta">',
  selectionKind: 'element',
  attachmentsJson: '[]',
};

describe('MCP annotation tools', () => {
  afterEach(() => {
    _resetMcpWorkspaceContextCacheForTests();
    vi.unstubAllGlobals();
    globalThis.fetch = originalFetch;
  });

  it('lists open annotations for a project by default', async () => {
    const base = nextBaseUrl();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/projects')) {
        return new Response(JSON.stringify({ projects: [{ id: 'project-1', name: 'Demo' }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ comments: [annotation] }), { status: 200 });
    });
    vi.stubGlobal('fetch', withDirectory(fetchMock));

    const result = await handleMcpToolCall(base, 'list_comments', { project: 'project-1' });

    expect(result.isError).toBeUndefined();
    const commentsCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/comments'));
    expect(commentsCall?.[0]).toBe(`${base}/api/projects/project-1/comments?status=open`);
    const payload = JSON.parse(firstText(result));
    expect(payload.count).toBe(1);
    expect(payload.comments[0]).toMatchObject({
      id: 'cmt_1',
      filePath: 'index.html',
      note: 'Make the button gold',
      htmlHint: '<div class="cta" data-od-id="cta">',
    });
    expect(payload.comments[0].attachmentsJson).toBeUndefined();
  });

  it('passes status=all and a file filter through to the daemon', async () => {
    const base = nextBaseUrl();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/projects')) {
        return new Response(JSON.stringify({ projects: [{ id: 'project-1', name: 'Demo' }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ comments: [] }), { status: 200 });
    });
    vi.stubGlobal('fetch', withDirectory(fetchMock));

    await handleMcpToolCall(base, 'list_comments', { project: 'project-1', status: 'all', path: 'deck/index.html' });

    const commentsCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/comments'));
    expect(commentsCall?.[0]).toBe(`${base}/api/projects/project-1/comments?path=deck%2Findex.html`);
  });

  it('resolves an annotation through its owning conversation', async () => {
    const base = nextBaseUrl();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/projects')) {
        return new Response(JSON.stringify({ projects: [{ id: 'project-1', name: 'Demo' }] }), { status: 200 });
      }
      if (init?.method === 'PATCH') {
        return new Response(JSON.stringify({ comment: { ...annotation, status: 'resolved' } }), { status: 200 });
      }
      return new Response(JSON.stringify({ comments: [annotation] }), { status: 200 });
    });
    vi.stubGlobal('fetch', withDirectory(fetchMock));

    const result = await handleMcpToolCall(base, 'update_comment', { project: 'project-1', commentId: 'cmt_1' });

    expect(result.isError).toBeUndefined();
    const patchCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(patchCall?.[0]).toBe(`${base}/api/projects/project-1/conversations/conv-1/comments/cmt_1`);
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({ status: 'resolved' });
    expect(JSON.parse(firstText(result)).comment.status).toBe('resolved');
  });

  it('reports an unknown annotation id as an error', async () => {
    const base = nextBaseUrl();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/projects')) {
        return new Response(JSON.stringify({ projects: [{ id: 'project-1', name: 'Demo' }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ comments: [annotation] }), { status: 200 });
    });
    vi.stubGlobal('fetch', withDirectory(fetchMock));

    const result = await handleMcpToolCall(base, 'update_comment', { project: 'project-1', commentId: 'missing' });

    expect(result.isError).toBe(true);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });

  it('updates several annotations in one call', async () => {
    const base = nextBaseUrl();
    const second = { ...annotation, id: 'cmt_2' };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/projects')) {
        return new Response(JSON.stringify({ projects: [{ id: 'project-1', name: 'Demo' }] }), { status: 200 });
      }
      if (init?.method === 'PATCH') {
        return new Response(JSON.stringify({ comment: { status: 'resolved' } }), { status: 200 });
      }
      return new Response(JSON.stringify({ comments: [annotation, second] }), { status: 200 });
    });
    vi.stubGlobal('fetch', withDirectory(fetchMock));

    const result = await handleMcpToolCall(base, 'update_comment', {
      project: 'project-1',
      commentIds: ['cmt_1', 'cmt_2', 'missing'],
    });

    expect(result.isError).toBeUndefined();
    const patchUrls = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH').map(([url]) => url);
    expect(patchUrls).toEqual([
      `${base}/api/projects/project-1/conversations/conv-1/comments/cmt_1`,
      `${base}/api/projects/project-1/conversations/conv-1/comments/cmt_2`,
    ]);
    const payload = JSON.parse(firstText(result));
    expect(payload.updated.map((entry: { commentId: string }) => entry.commentId)).toEqual(['cmt_1', 'cmt_2']);
    expect(payload.failed).toEqual([{ commentId: 'missing', error: 'annotation not found' }]);
  });
});
