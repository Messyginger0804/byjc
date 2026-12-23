import { describe, expect, it } from 'vitest';
import { buildComments, buildJokes, buildPosts, countFences, LONG_POST_SLUG, SHORT_POST_SLUG } from './dataset.mjs';

describe('performance dataset', () => {
  it('is the same on every run', () => {
    expect(buildPosts()).toEqual(buildPosts());
  });

  it('matches the measured size and fence count of the long and short posts', () => {
    const posts = Object.fromEntries(buildPosts().map((post) => [post.slug, post]));
    expect(Object.keys(posts)).toHaveLength(18);
    expect(Buffer.byteLength(posts[LONG_POST_SLUG].content)).toBe(18977);
    expect(countFences(posts[LONG_POST_SLUG].content)).toBe(21);
    expect(Buffer.byteLength(posts[SHORT_POST_SLUG].content)).toBe(4048);
    expect(countFences(posts[SHORT_POST_SLUG].content)).toBe(4);
  });

  it('keeps slugs, featured slots and top-ten ranks unique when scaled up', () => {
    const posts = buildPosts({ posts: 60 });
    expect(new Set(posts.map((post) => post.slug)).size).toBe(60);
    const slots = posts.map((post) => post.featuredSlot).filter(Boolean);
    expect(new Set(slots).size).toBe(slots.length);
    expect(buildJokes(300).filter((joke) => joke.rank).map((joke) => joke.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(buildComments(18).map((comments) => comments.length))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
  });
});
