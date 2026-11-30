/**
 * @license
 * Copyright (c) 2016 The Polymer Project Authors. All rights reserved.
 * This code may only be used under the BSD style license found at
 * http://polymer.github.io/LICENSE.txt
 * The complete set of authors may be found at
 * http://polymer.github.io/AUTHORS.txt
 * The complete set of contributors may be found at
 * http://polymer.github.io/CONTRIBUTORS.txt
 * Code distributed by Google as part of the polymer project is also
 * subject to an additional IP rights grant found at
 * http://polymer.github.io/PATENTS.txt
 */

import {assert} from 'chai';
import * as fs from 'fs';
import * as path from 'path';
import * as supertest from 'supertest';
import * as tmp from 'tmp';

import {makeApp} from '../make_app';

const root = path.join(__dirname, '..', '..', 'test');
const componentDir = path.join(root, 'components');
const packageName = 'polyserve-test';

suite('makeApp', () => {
  test('returns an app', () => {
    const app = makeApp({root, componentDir, packageName});
    assert.isOk(app);
    assert.equal(app.packageName, 'polyserve-test');
  });

  test('serves package files', async () => {
    const app = makeApp({root, componentDir, packageName});
    await supertest(app)
        .get('/polyserve-test/test-file.txt')
        .expect(200, 'PASS\n');
  });

  test('supports relative roots', async () => {
    const app = makeApp({root: './test', componentDir, packageName});
    await supertest(app)
        .get('/polyserve-test/test-file.txt')
        .expect(200, 'PASS\n');
  });

  test('serves component files', async () => {
    const app = makeApp({
      root,
      componentDir: path.join(root, 'bower_components'),
      packageName,
    });
    await supertest(app)
        .get('/test-component/test-file.txt')
        .expect(200, 'TEST COMPONENT\n');
  });

  test('serves component indices', async () => {
    const app = makeApp({
      root,
      componentDir: path.join(root, 'bower_components'),
      packageName,
    });
    await supertest(app).get('/test-component/').expect(200, 'INDEX\n');
  });

  test('redirects directories without trailing slashes', async () => {
    const app = makeApp({
      root,
      componentDir: path.join(root, 'bower_components'),
      packageName,
    });
    await supertest(app)
        .get('/test-component')
        .expect(301)
        .expect('Location', '/test-component/');
  });

  test('serves scoped package files', async () => {
    const app = makeApp({
      root,
      componentDir,
      packageName: '@polymer/polyserve-test',
    });
    await supertest(app)
        .get('/@polymer/polyserve-test/test-file.txt')
        .expect(200, 'PASS\n');
  });

  test('serves scoped component files', async () => {
    const app = makeApp({
      root,
      componentDir: path.join(root, 'npm-package/node_modules'),
      packageName: '@polymer/polyserve-test',
    });
    await supertest(app)
        .get('/@polymer/test-component/test-file.txt')
        .expect(200, 'TEST COMPONENT\n');
  });

  test(
      'redirects package root without trailing slash and serves index',
      async () => {
        const app = makeApp({root, componentDir, packageName});
        await supertest(app)
            .get('/polyserve-test')
            .expect(301)
            .expect('Location', '/polyserve-test/');
        const res = await supertest(app).get('/polyserve-test/').expect(200);
        assert.include(res.text, 'INDEX');
      });

  test('denies dotfiles, dot-directories, and path traversal', async () => {
    const tmpDir = tmp.dirSync({unsafeCleanup: true});
    try {
      const parentSecret = path.join(tmpDir.name, 'outside.txt');
      fs.writeFileSync(parentSecret, 'OUTSIDE');
      // Place the served root under a dot-directory to ensure dot segments in
      // ancestor paths outside root do not block normal files.
      const projRoot = path.join(tmpDir.name, '.hidden-parent', 'project');
      const compDir = path.join(projRoot, 'bower_components');
      fs.mkdirSync(path.join(projRoot, '.git'), {recursive: true});
      fs.mkdirSync(path.join(compDir, 'dep', '.git'), {recursive: true});
      fs.writeFileSync(path.join(projRoot, 'ok.txt'), 'OK');
      fs.writeFileSync(path.join(projRoot, '.env'), 'SECRET');
      fs.writeFileSync(path.join(projRoot, '.git', 'config'), 'GIT_SECRET');
      fs.writeFileSync(path.join(compDir, 'dep', 'ok.txt'), 'DEP_OK');
      fs.writeFileSync(
          path.join(compDir, 'dep', '.git', 'config'), 'DEP_GIT_SECRET');

      const app = makeApp({
        root: projRoot,
        componentDir: compDir,
        packageName,
      });

      await supertest(app).get('/polyserve-test/ok.txt').expect(200, 'OK');
      await supertest(app).get('/dep/ok.txt').expect(200, 'DEP_OK');
      await supertest(app).get('/polyserve-test/.env').expect(403);
      await supertest(app).get('/polyserve-test/.git/config').expect(403);
      await supertest(app)
          .get('/polyserve-test/%2e%67%69%74/config')
          .expect(403);
      await supertest(app).get('/polyserve-test/.git').expect(403);
      await supertest(app).get('/dep/.git/config').expect(403);
      await supertest(app)
          .get('/polyserve-test/%2e%2e/%2e%2e/outside.txt')
          .expect(403);
      await supertest(app).get('/%2e%2e/ok.txt').expect(403);
    } finally {
      tmpDir.removeCallback();
    }
  });
});
