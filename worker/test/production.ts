import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkMigrations, scope } from '../scripts/production';

test('only deploy affected services, including missed commits', () => {
  assert.deepEqual(scope(['docs/play.md','AGENTS.md','worker/test/foo.ts']), {control:false,pages:false});
  assert.deepEqual(scope(['frontend/src/help.ts','worker/pages/index.ts']), {control:false,pages:true});
  assert.deepEqual(scope(['worker/admin/index.html','backend/src/game/main.ts']), {control:true,pages:false});
  for (const files of [['shared/protocol.ts'], ['worker/migrations/0040.sql'], ['package-lock.json'],
    ['.github/workflows/pages.yml'], ['frontend/style.css','worker/src/index.ts']])
    assert.deepEqual(scope(files), {control:true,pages:true});
});

test('pending migrations block deployment and report the missing files', () => {
  assert.throws(() => checkMigrations(['001.sql','002.sql'], ['001.sql']), /002.sql/);
  checkMigrations(['001.sql','002.sql'], ['002.sql','001.sql']);
});
