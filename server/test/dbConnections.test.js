const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const mongoose = require('mongoose');
const db = require('../config/db');

function fakeClient(uri, options, fail = false) {
  const conn = new EventEmitter();
  conn.readyState = 1;
  conn.name = new URL(uri).pathname.slice(1);
  conn.options = options;
  conn.destroyed = 0;
  conn.asPromise = async () => { if (fail) throw Error('test connect failure'); return conn; };
  conn.destroy = async () => { conn.destroyed++; conn.readyState = 0; };
  conn.useDb = name => { const child = new EventEmitter(); child.name = name; child.readyState=1; conn.child = child; return child; };
  return conn;
}

test('1000 concurrent callers share one physical pool and reconnect without a replacement', async t => {
  process.env.VERCEL='1';
  process.env.MONGODB_URI='mongodb+srv://demo:fake@sample.invalid/';
  delete process.env.MONGODB_ADMIN_URI; delete process.env.MONGODB_USER_URI;
  const roots=[];
  t.mock.method(mongoose,'createConnection',(uri, options)=>{const root=fakeClient(uri,options);roots.push(root);return root;});
  try {
    const results=await Promise.all(Array.from({length:1000},()=>db.connectDatabases()));
    assert.equal(roots.length,1);
    assert.ok(results.every(result=>result.adminDb===roots[0] && result.userDb===roots[0].child));
    assert.equal(roots[0].options.maxPoolSize,5);
    assert.equal(roots[0].options.serverSelectionTimeoutMS,15000);
    assert.equal(roots[0].options.minPoolSize,0);
    assert.equal(roots[0].options.maxIdleTimeMS,30000);
    assert.equal(roots[0].options.waitQueueTimeoutMS,10000);
    assert.equal(db.getDbHealthStats().activeConnections,1);
    assert.equal(db.getDbHealthStats().sharedConnection,true);
    const root=roots[0];root.readyState=0;root.child.readyState=0;
    const reconnect=db.connectDatabases();
    root.readyState=1;root.child.readyState=1;root.emit('connected');root.child.emit('connected');
    await reconnect;
    assert.equal(roots.length,1);

    // A serverless freeze can make readyState stale, and the next driver
    // heartbeat restores it without a Mongoose connected/reconnected event.
    root.readyState=0;root.child.readyState=0;
    const heartbeatRecovery=Promise.all(Array.from({length:1000},()=>db.connectDatabases()));
    setTimeout(()=>{root.readyState=1;root.child.readyState=1;},30);
    const recovered=await heartbeatRecovery;
    assert.ok(recovered.every(pair=>pair.adminDb===root && pair.userDb===root.child));
    assert.equal(roots.length,1);
    assert.equal(root.listenerCount('connected'),0);
    assert.equal(root.child.listenerCount('reconnected'),0);
  } finally { await db.closeDatabases(); }
  assert.equal(roots[0].destroyed,1);
});

test('failed initial pool creation cleans up both roots before a retry', async t => {
  process.env.VERCEL='1';
  process.env.MONGODB_ADMIN_URI='mongodb+srv://demo:fake@admin.invalid/admin';
  process.env.MONGODB_USER_URI='mongodb+srv://demo:fake@user.invalid/user';
  const roots=[]; let shouldFail=true;
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  t.mock.method(mongoose,'createConnection',(uri,options)=>{const conn=fakeClient(uri,options,shouldFail && uri.includes('user.invalid'));roots.push(conn);return conn;});
  try {
    await assert.rejects(db.connectDatabases(),/test connect failure/);
    assert.deepEqual(roots.map(r=>r.destroyed),[1,1]);
    assert.equal(db.getDbHealthStats().connectionPools,0);
    shouldFail=false;
    await assert.rejects(db.connectDatabases(),/temporarily delayed/);
    assert.equal(roots.length,2);
    now+=2100;
    await db.connectDatabases();
    assert.equal(roots.length,4);
    assert.equal(db.getDbHealthStats().connectionPools,2);
  } finally { await db.closeDatabases(); }
  assert.deepEqual(roots.map(r=>r.destroyed),[1,1,1,1]);
});

test('recovery deadline is bounded and removes all listeners on timeout', async () => {
  const root=new EventEmitter(); root.readyState=0;
  await assert.rejects(db.waitForReady([root,root],25),/temporarily unavailable/);
  assert.equal(root.listenerCount('connected'),0);
  assert.equal(root.listenerCount('reconnected'),0);
});
