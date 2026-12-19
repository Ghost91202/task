import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const repoRoot = path.resolve(import.meta.dirname, '..');

test('unified community reactions remain visible to the existing feed readers', () => {
  const migration = fs.readFileSync(
    path.join(repoRoot, 'supabase/migrations/20261220000100_sync_community_reaction_sources.sql'),
    'utf8'
  );
  const repository = fs.readFileSync(
    path.join(repoRoot, 'repositories/communityRepository.ts'),
    'utf8'
  );
  const feedPage = fs.readFileSync(
    path.join(repoRoot, 'supabase/migrations/20261213000700_performance_pages.sql'),
    'utf8'
  );

  assert.match(repository, /p_reaction_type:\s*reactionType,\s*p_emoji:\s*emoji/);
  assert.match(migration, /INSERT INTO public\.post_likes/);
  assert.match(migration, /INSERT INTO public\.post_reactions/);
  assert.match(migration, /DELETE FROM public\.post_likes/);
  assert.match(migration, /DELETE FROM public\.post_reactions/);
  assert.match(feedPage, /FROM public\.post_likes/);
  assert.match(feedPage, /FROM public\.post_reactions/);
});
